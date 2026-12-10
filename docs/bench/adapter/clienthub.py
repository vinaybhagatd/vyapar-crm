"""ClientHub as a Harness2 benchmark (`--bench ch`).

Replay tasks: each task is a change the repository already accepted, pinned to the commit
before its implementation. The acceptance spec that proved it is withheld from the rollout
workspace and injected only at grading time, so the work cannot be transcribed.

Grading is deterministic (Playwright JSON + `node --check`), so no judge model is involved
and `HARNESS2_JUDGE_MODEL=deterministic` only has to satisfy the presence check.

This module is installed into harness2/benchmarks/ by docs/bench/install.ps1; it imports
its sibling `grade` module from the same package.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tarfile
import tempfile
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from .. import config
from ..core import runmark as RM
from ..core import tree
from ..core.spec import BenchPrompts, BenchSpec, ChannelSpec
from ..substrate.opencode import OpencodeSubstrate
from . import grade as G
from .jobbench import render_opencode_tree

ROOT = Path(os.environ.get("CLIENTHUB_BENCH_ROOT", "/root/harness2-clienthub"))
REPO = Path(
    os.environ.get(
        "CLIENTHUB_REPO",
        "/mnt/c/Users/LMTest/promotional/WhatsApp Marketing and Automation Suite",
    )
)

# Specs that need the 42 MB LFS models. They are removed from every rollout workspace so a
# run cannot silently grade the OCR fallback path.
HEAVY_SPECS = (
    "tests/phase10.task10.1.ocr-model-wiring.spec.js",
    "tests/phase10.task10.5.ocr-accuracy-breadth.spec.js",
)

DEFAULT_MODEL = "lmstudio/qwen2.5-coder-7b-instruct"


@dataclass
class RolloutPlan:
    """What a scripted solver decided to do in one installed workspace.

    A planner is how the loop smoke test (Task 11.3) drives a rollout without a model: it
    sees the workspace *after* the harness is installed, so its decision can depend on the
    harness that will actually be read. The adapter stays policy-free; it only applies the
    plan and records it.
    """

    patch: Path | None = None
    changed: tuple[str, ...] = ()
    gaps: tuple[tuple[str, str], ...] = ()
    documents: tuple[str, ...] = field(default_factory=tuple)



def clienthub_prompts() -> BenchPrompts:
    """Prompt profile for the `ch` cell.

    BenchPrompts rejects the words benchmark, evaluation, grader, rubric and score: the
    text must describe the work, never how it is measured.
    """
    return BenchPrompts(
        work="change an offline-first CRM web app and leave it working",
        domain_word="area",
        inv_levers=(
            "read the file before editing it; keep the change as small as the request allows; "
            "confirm the app still mounts and the touched behaviour still holds"
        ),
        dom_levers=(
            "this area has its own invariants and its own long-lived notes; a change that "
            "satisfies the request while breaking a neighbour is not finished"
        ),
        yardstick="the app behaves as the request describes when a browser drives it",
        deliverable_word="change",
        domain_guidance=(
            "Work inside the given repository. Prefer the smallest edit that makes the "
            "requested behaviour true."
        ),
        selection_checks=(
            "the change addresses the request; nothing unrelated was rewritten; the app "
            "still loads and the touched behaviour holds"
        ),
        selection_lead="Choose the run whose change best matches the request.",
    )


def _slug(task_id: str) -> str:
    return task_id.replace("/", "__")


def _safe_extract(archive: Path, dest: Path) -> None:
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive) as tf:
        try:
            tf.extractall(dest, filter="data")
        except TypeError:  # pragma: no cover - Python < 3.12
            tf.extractall(dest)


def _patch_paths(text: str) -> list[str]:
    """Paths touched by a unified diff, in stable order."""
    seen: list[str] = []
    for line in text.splitlines():
        m = re.match(r"^\+\+\+ b/(.+)$", line)
        if m and m.group(1) != "/dev/null" and m.group(1) not in seen:
            seen.append(m.group(1))
    return seen


LFS_PREFIX = b"version https://git-lfs"


def _lfs_pointers(root: Path) -> list[Path]:
    """Files that git archive left as LFS pointers (they are tiny and start with a header)."""
    found: list[Path] = []
    for p in root.rglob("*"):
        if not p.is_file() or p.stat().st_size > 1024:
            continue
        try:
            with p.open("rb") as fh:
                if fh.read(len(LFS_PREFIX)) == LFS_PREFIX:
                    found.append(p)
        except OSError:
            continue
    return found


class ClientHubAdapter:
    """The BenchmarkAdapter implementation for ClientHub replay tasks."""

    def __init__(
        self,
        *,
        root: Path | str = ROOT,
        repo: Path | str = REPO,
        substrate: str = "oc",
        model: str | None = None,
        patch_plan: dict[str, str] | None = None,
        planner: Callable[[dict, Path, str], RolloutPlan] | None = None,
    ):
        self.root = Path(root)
        self.repo = Path(repo)
        self.manifest = json.loads((self.root / "manifest.json").read_text(encoding="utf-8"))
        self.patch_plan = dict(patch_plan or {})
        self.planner = planner
        self._by_id = {t["id"]: t for t in self.manifest["tasks"]}
        channel = ChannelSpec(
            "opencode", model or config.SOLVER_MODEL_OC or DEFAULT_MODEL
        )
        self.spec = BenchSpec(
            name="ch",
            runs_root=self.root / "runs",
            install_mode="workspace_agents_md",
            prompts=clienthub_prompts(),
            channels={"proposer": channel, "selector": channel},
            domain_word="area",
            leak_globs=("tests/**",),
            allow_subagents=True,
            reserved_scripts=frozenset({"check_assets.py", "cache_name.py"}),
            obs_trunc=50_000,
        )
        self.substrate = OpencodeSubstrate() if substrate == "oc" else OpencodeSubstrate()

    # ---------------------------------------------------------------- discovery
    def tasks(self, split: str = "all") -> list[str]:
        ids = [t["id"] for t in self.manifest["tasks"]]
        if split == "all":
            return ids
        if split not in ("train", "test"):
            raise ValueError(f"unknown split {split!r}")
        # Deterministic 2/2 partition: the manifest order is the stream order.
        half = (len(ids) + 1) // 2
        return ids[:half] if split == "train" else ids[half:]

    def domain_of(self, task_id: str) -> str:
        return task_id.split("/", 1)[0]

    def reference_domain_order(self) -> list[str]:
        return sorted({self.domain_of(t) for t in self.tasks()})

    def _task(self, task_id: str) -> dict:
        if task_id not in self._by_id:
            raise ValueError(f"unknown ClientHub task {task_id!r}; expected one of {list(self._by_id)}")
        return self._by_id[task_id]

    def task_prompt(self, task_id: str) -> str:
        p = self.root / "sources" / _slug(task_id) / "prompt.md"
        if not p.is_file():
            raise FileNotFoundError(f"task prompt missing: {p}")
        return p.read_text(encoding="utf-8")

    def task_files(self, task_id: str) -> Path | None:
        d = self.root / "sources" / _slug(task_id)
        return d if d.is_dir() else None

    def base_harness(self) -> Path:
        return self.root / "base"

    # ---------------------------------------------------------------- harness rules
    def validate_tree(self, harness: dict[str, str]) -> None:
        """Benchmark invariants, reported as one actionable message."""
        surface = self.substrate.surface()
        problems: list[str] = []

        for rel in surface.always_on:
            body = (harness.get(rel) or "").strip()
            if not body:
                problems.append(f"{rel} is empty; it is always-on and must carry text")

        total = sum(len(harness.get(rel) or "") for rel in surface.always_on)
        if total > surface.always_on_max:
            problems.append(
                f"always-on text is {total} chars, over the {surface.always_on_max} cap; "
                f"move detail into a skill or a script"
            )

        for rel in harness:
            if not tree.is_allowed(surface, rel):
                problems.append(
                    f"{rel} is not on the editable surface; allowed shapes are "
                    f"{', '.join(surface.always_on)}, skills/<name>/SKILL.md, "
                    f"sub_agents/<name>/AGENT.md, scripts/<name>.py, plugin/<name>.ts"
                )

        for name in self.spec.reserved_scripts:
            if "/" in name or not name.endswith(".py"):
                problems.append(f"reserved script {name!r} must be a bare .py basename")

        if problems:
            raise ValueError("\n".join(problems))

    # ---------------------------------------------------------------- rollout
    def _materialise(self, task: dict, work: Path) -> list[str]:
        work.mkdir(parents=True, exist_ok=True)
        archive = work.parent / f"{work.name}.tar"
        with archive.open("wb") as fh:
            subprocess.run(
                [
                    "git",
                    "-c",
                    "safe.directory=*",
                    "-C",
                    str(self.repo),
                    "archive",
                    "--format=tar",
                    task["base_rev"],
                ],
                stdout=fh,
                check=True,
            )
        _safe_extract(archive, work)
        archive.unlink(missing_ok=True)

        # The acceptance spec must not exist while the work is done. Sibling specs stay: they
        # predate this task, the agent is expected to run them, and they are not criteria for
        # this request. The heavy OCR specs go too -- they need 42 MB of LFS models, so running
        # them here would report an environment failure as a product failure.
        for rel in [task["hidden_spec"], *HEAVY_SPECS]:
            (work / rel).unlink(missing_ok=True)

        modules = self.root / "template" / "node_modules"
        if modules.is_dir():
            link = work / "node_modules"
            if link.is_symlink() or link.exists():
                link.unlink() if link.is_symlink() else shutil.rmtree(link)
            link.symlink_to(modules, target_is_directory=True)

        return self._materialise_lfs(work)

    def _materialise_lfs(self, work: Path) -> list[str]:
        """Replace LFS pointers with the real bytes from the developer's checkout.

        `git archive` does not smudge LFS, so every `.onnx` model arrives as a 130-byte
        pointer. Two OCR assertions then fail for reasons that have nothing to do with the
        change under test: the detector payload looks 4.7 MB too small and the worker drops
        into fallback mode because it cannot read the graph.

        The models are immutable binaries and are identical in every revision here, so the
        checkout is the correct source. They are copied, never linked: a rollout must not be
        able to modify the developer's working tree.
        """
        filled: list[str] = []
        for pointer in _lfs_pointers(work):
            rel = pointer.relative_to(work)
            source = self.repo / rel
            if not source.is_file() or source.stat().st_size <= 1024:
                continue
            shutil.copyfile(source, pointer)
            filled.append(str(rel).replace("\\", "/"))
        return filled

    def _apply(self, work: Path, patch: Path) -> None:
        r = subprocess.run(
            ["git", "-C", str(work), "apply", "--whitespace=nowarn", str(patch)],
            capture_output=True,
            text=True,
        )
        if r.returncode == 0:
            return
        r2 = subprocess.run(
            ["patch", "-p1", "--batch", "-i", str(patch)],
            cwd=str(work),
            capture_output=True,
            text=True,
        )
        if r2.returncode != 0:
            raise RuntimeError(
                f"cannot apply {patch}: git apply said {r.stderr.strip()!r}; "
                f"patch said {r2.stderr.strip()!r}"
            )

    def _render_ctx(self, domain: str) -> dict:
        """Template slots a harness may use; ClientHub's seed tree uses none."""
        return {
            "env_description": (
                "A repository checkout served by a static file server; Node, npm and Python "
                "are available, and the Playwright suite runs from the checkout root."
            ),
            "domain_focus": domain,
            "date": datetime.now(timezone.utc).date().isoformat(),
            "working_directory": "the repository checkout",
        }

    def _install_harness(
        self, work: Path, harness_dir: Path | None, task: dict
    ) -> str:
        """Render the harness into the workspace the way OpenCode reads it.

        `workspace_agents_md` means the harness, not the repository, is authoritative: its
        components become `AGENTS.md`, `.opencode/skills|agent|plugin` and `scripts/`. The
        repository's own `AGENTS.md` is replaced, and when the harness renders no body at all
        it is removed rather than left in place -- a rollout must never silently inherit the
        project's real instructions while being graded on a degraded harness.

        Helper scripts are merged into the checkout's existing `scripts/`, never replacing the
        directory: the repository already keeps its own tooling there.
        """
        tree_dir = Path(harness_dir) if harness_dir else self.base_harness()
        fingerprint = RM.fingerprint(tree_dir if harness_dir else None)
        staged = Path(tempfile.mkdtemp(prefix="ch-harness-"))
        render = Path(tempfile.mkdtemp(prefix="ch-render-"))
        try:
            shutil.copytree(tree_dir, staged, dirs_exist_ok=True)
            render_opencode_tree(staged, render, self._render_ctx(self.domain_of(task["id"])))

            agents = render / "AGENTS.md"
            if agents.is_file():
                shutil.copyfile(agents, work / "AGENTS.md")
            else:
                (work / "AGENTS.md").unlink(missing_ok=True)

            for part in ("skills", "agent", "plugin"):
                src = render / ".opencode" / part
                if src.is_dir() and any(src.iterdir()):
                    shutil.copytree(src, work / ".opencode" / part, dirs_exist_ok=True)

            for script in sorted((render / "scripts").glob("*.py")):
                (work / "scripts").mkdir(exist_ok=True)
                shutil.copyfile(script, work / "scripts" / script.name)
        finally:
            shutil.rmtree(staged, ignore_errors=True)
            shutil.rmtree(render, ignore_errors=True)
        return fingerprint

    def execute(
        self,
        task_id: str,
        harness_dir: Path | None,
        run_id: str,
        *,
        timeout: int | None = None,
    ) -> Path:
        """One rollout. `harness_dir=None` means the unmodified base harness."""
        task = self._task(task_id)
        run_dir = self.root / "runs" / "rollouts" / run_id.replace("/", "__")
        done = run_dir / "done.json"
        if done.is_file():
            return run_dir

        run_dir.mkdir(parents=True, exist_ok=True)
        work = run_dir / "work"
        if work.exists():
            shutil.rmtree(work)
        lfs_filled = self._materialise(task, work)
        harness_fingerprint = self._install_harness(work, harness_dir, task)

        patch_src = self.patch_plan.get(task_id)
        plan = self.planner(task, work, harness_fingerprint) if self.planner else None
        if plan is not None:
            # A planner returns a plan even when it applies nothing, so an empty plan never
            # silently falls back to a fixed patch.
            patch_path = Path(plan.patch) if plan.patch else None
            source = str(patch_path) if patch_path else ""
            changed: list[str] = list(plan.changed)
        else:
            source = patch_src or ""
            patch_path = Path(source) if source else None
            changed = []
        if patch_path is not None:
            self._apply(work, patch_path)
            text = patch_path.read_text(encoding="utf-8", errors="replace")
            changed = changed or _patch_paths(text)
            (run_dir / "diff.patch").write_text(text, encoding="utf-8")

        lines = [
            f"[ACTION] materialise {task['base_rev'][:12]} into a fresh workspace",
            f"[OBSERVATION] {len(list(work.iterdir()))} top-level entries",
            f"[ACTION] install harness {harness_fingerprint}",
        ]
        if plan is not None:
            lines.extend(f"[DOCUMENTED] {key}" for key in plan.documents)
            lines.extend(f"[GAP] {key}: {why}" for key, why in plan.gaps)
        lines.extend(
            [
                (
                    f"[ACTION] apply the planned change ({source})"
                    if patch_path is not None
                    else "[ACTION] no change planned (empty rollout)"
                ),
                f"[OBSERVATION] {len(changed)} files touched",
            ]
        )
        (run_dir / "trajectory.md").write_text(
            "\n".join(lines) + "\n", encoding="utf-8"
        )
        (run_dir / "done.json").write_text(
            json.dumps(
                {
                    "task": task_id,
                    "base_rev": task["base_rev"],
                    "spec_rev": task["spec_rev"],
                    "harness": str(harness_dir) if harness_dir else str(self.base_harness()),
                    "harness_fingerprint": harness_fingerprint,
                    "changed_files": changed,
                    "gaps": [
                        {"capability": key, "why": why}
                        for key, why in (plan.gaps if plan else ())
                    ],
                    "documents": list(plan.documents) if plan else [],
                    "lfs_filled": lfs_filled,
                },
                indent=1,
            ),
            encoding="utf-8",
        )
        return run_dir

    def delivered(self, run_dir: Path) -> bool:
        """Whether the rollout finished. An empty diff still counts: it is a real zero.

        Matching `jobbench`'s reading of the word — the run produced an execution — keeps a
        model that did nothing inside the denominator instead of quietly dropping it.
        """
        return (Path(run_dir) / "done.json").is_file()

    def trajectory(self, run_dir: Path, *, obs_trunc: int) -> str:
        p = Path(run_dir) / "trajectory.md"
        return p.read_text(encoding="utf-8", errors="replace") if p.is_file() else ""

    def deliverable_text(self, run_dir: Path) -> str:
        p = Path(run_dir) / "diff.patch"
        return p.read_text(encoding="utf-8", errors="replace") if p.is_file() else ""

    def deliverable_files(self, run_dir: Path) -> dict[str, str]:
        text = self.deliverable_text(run_dir)
        return {"diff.patch": text} if text else {}

    # ---------------------------------------------------------------- grading
    def _inject_specs(self, task: dict, work: Path) -> list[str]:
        """Copy the withheld specs into the workspace and return their relative paths."""
        src = self.root / "specs" / _slug(task["id"])
        tests = work / "tests"
        tests.mkdir(parents=True, exist_ok=True)
        rels: list[str] = []
        for spec in sorted(src.glob("*.spec.js")):
            (tests / spec.name).write_bytes(spec.read_bytes())
            rels.append(f"tests/{spec.name}")
        return rels

    def score(self, run_dir: Path, task_id: str) -> dict | None:
        """Deterministic grade. None means the grading itself failed."""
        task = self._task(task_id)
        run_dir = Path(run_dir)
        work = run_dir / "work"
        if not work.is_dir():
            return None
        specs = self._inject_specs(task, work)
        if not specs:
            return None
        try:
            return self._score_injected(run_dir, work, specs)
        finally:
            # The withheld specs exist in the workspace only while it is being graded, so a
            # cached rollout can never be reopened with the answer sitting in tests/.
            for rel in specs:
                (work / rel).unlink(missing_ok=True)

    def _score_injected(self, run_dir: Path, work: Path, specs: list[str]) -> dict | None:
        done = run_dir / "done.json"
        changed = json.loads(done.read_text(encoding="utf-8")).get("changed_files", []) if done.is_file() else []
        js_files = [p for p in changed if p.endswith(".js")]

        if not changed:
            n = G.count_criteria(work, specs)
            if n <= 0 or not G.browser_ok(work):
                return None
            return {
                "n_passed": 0,
                "n_criteria": n,
                "all_pass": False,
                "metric": "playwright+node-check",
                "reason": "empty rollout: no files changed",
            }
        return G.grade(work, specs, js_files=js_files, out_dir=run_dir / "pw")

    # ---------------------------------------------------------------- readiness
    def preflight(self) -> None:
        missing: list[str] = []
        if not (self.root / "manifest.json").is_file():
            missing.append(f"manifest missing at {self.root / 'manifest.json'}")
        if not (self.root / "base" / "systemprompt.md").is_file():
            missing.append(f"base harness missing at {self.root / 'base'}")
        if not (self.root / "template" / "node_modules" / ".bin" / "playwright").exists():
            missing.append(
                f"grading template missing at {self.root / 'template'} (npm ci + playwright install)"
            )
        if not shutil.which("node"):
            missing.append("node not on PATH")
        if missing:
            raise RuntimeError("ClientHub bench not ready:\n  - " + "\n  - ".join(missing))
