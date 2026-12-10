#!/usr/bin/env python3
"""Task 11.3: run the improvement loop with a scripted proposer, and no model.

The question is narrow: does an edit made from a run's evidence reach the next rollout and
change what the bench measures? Two scripted stand-ins stand in for a model:

  * the **solver** replays an accepted change but withholds the hunks of a *capability* the
    installed harness does not document (hunks no capability owns are always applied);
  * the **proposer** reads the evidence the loop built (`rollouts/`, `library/`, `pool/`),
    decides which documented capability is missing, and writes the fixed lesson for it.

The lesson text is fixed in `CAPABILITIES`. The loop decides whether to write it, in which
form, and on which task's evidence -- not what it says. That tests the plumbing. It is not a
model result, and `docs/bench/LOOP-REPORT.md` says so.

Writes:

  * `/root/harness2-clienthub/loop.json`  -- machine-readable record
  * `docs/bench/LOOP-REPORT.md`           -- generated report, for humans

Run with the Harness2 interpreter, from the bench root:

    /root/harness2/.venv/bin/python /root/harness2-clienthub/loop.py
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path("/root/harness2-clienthub")
H2 = Path("/root/harness2")
REPO = Path("/mnt/c/Users/LMTest/promotional/WhatsApp Marketing and Automation Suite")
REPORT = REPO / "docs" / "bench" / "LOOP-REPORT.md"
JSON_OUT = ROOT / "loop.json"

sys.path.insert(0, str(H2))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness2.benchmarks.clienthub import ClientHubAdapter, RolloutPlan  # noqa: E402
from harness2.core import library as lib_store  # noqa: E402
from harness2.core import schedule  # noqa: E402
from harness2.core.proposer import Proposer, Reply  # noqa: E402
from harness2.core.schedule import Namespace  # noqa: E402
from harness2.core.spec import ChannelSpec  # noqa: E402

import ladder as L  # noqa: E402

TASK_GAP = "ui/10.8-workspace-tabs"
TASK_CARRY = "ui/7.5.1-header"
DOMAIN = "ui"
MODE = "seq"
K = 2
TAG = "loop"
RUNS = ROOT / "runs" / "loop"


# --------------------------------------------------------------------------- policy


@dataclass(frozen=True)
class Capability:
    """One mechanism the harness must document before the solver will use it."""

    key: str
    title: str
    files: tuple[str, ...]
    cues: tuple[str, ...]
    gap: str
    rule: str
    skill: str
    tasks: tuple[str, ...] = ()  # empty = applies to every task


CAPABILITIES: tuple[Capability, ...] = (
    Capability(
        key="workspace-tabs",
        title="Workspace tabs",
        files=("index.html",),
        # The tab mechanism belongs to this change only. A capability that owned every
        # `index.html` hunk would also withhold unrelated header work and make a library
        # lesson look like it fixed something it never addressed.
        tasks=("ui/10.8-workspace-tabs",),
        cues=('role="tablist"', "aria-selected"),
        gap=(
            "no tab pattern is documented, so I left capture, leads and outreach stacked "
            "in one column and did not edit index.html"
        ),
        rule=(
            'When a change turns a workspace region into tabs, give the container '
            '`role="tablist"`, each tab `role="tab"` with `aria-selected` and `aria-controls`, '
            'and each panel `role="tabpanel"` with `aria-labelledby`. Below 640 px only the '
            'active panel is shown; at 640 px and above every panel stays visible and a tab '
            "scrolls to its panel. Keep the ids the request names."
        ),
        skill=(
            "A tabbed workspace region is a shell contract, not just styling.\n\n"
            '1. The container is `role="tablist"`, labelled with `aria-label`.\n'
            '2. Each tab is `role="tab"` with `aria-selected`, `aria-controls` and a stable id.\n'
            '3. Each panel is `role="tabpanel"` with `aria-labelledby` pointing at its tab.\n'
            "4. Below 640 px exactly one panel is visible, starting on the first tab; at 640 px\n"
            "   and above all panels stay visible and selecting a tab scrolls to its panel.\n"
            "5. Do not rename the ids the request names, and keep failure notices visible\n"
            "   regardless of the selected tab.\n"
        ),
    ),
    Capability(
        key="cache-bump",
        title="Cache bump",
        files=("sw.js",),
        cues=("cache_name",),
        gap="nothing says the cache name must move when a precached file changes",
        rule="Any change to a precached file requires a `CACHE_NAME` bump in `sw.js`.",
        skill=(
            "`sw.js` precaches core assets under `CACHE_NAME`; a returning visitor keeps the\n"
            "cached copy until the name changes. Run `scripts/cache_name.py`, then increment the\n"
            "name when a precached file changed.\n"
        ),
    ),
)


def _slug(task_id: str) -> str:
    return task_id.replace("/", "__")


def _head() -> str:
    out = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(REPO), "rev-parse", "--short", "HEAD"],
        capture_output=True,
        text=True,
    )
    return out.stdout.strip() or "unknown"


def _sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _tree_sha(root: Path) -> str:
    """Content hash of a harness tree, path and bytes, independent of mtimes."""
    h = hashlib.sha256()
    for p in sorted(Path(root).rglob("*")):
        if p.is_file():
            h.update(p.relative_to(root).as_posix().encode("utf-8") + b"\0")
            h.update(p.read_bytes())
    return h.hexdigest()


# --------------------------------------------------------------------------- harness text


def harness_text(root: Path) -> str:
    """Everything the agent reads as instructions, lowercased.

    Two layouts exist: an installed workspace (`AGENTS.md` plus `.opencode/`) and a harness
    tree (`systemprompt.md`, `guardrails.md`, `skills/...`). Read the installed layout when
    `AGENTS.md` is there, otherwise the whole tree; a tree must never look empty to the
    proposer, or round 2 would re-apply an edit it already made.
    """
    root = Path(root)
    parts: list[str] = []
    agents = root / "AGENTS.md"
    if agents.is_file():
        parts.append(agents.read_text(encoding="utf-8", errors="replace"))
        scope = root / ".opencode"
        files = sorted(scope.rglob("*")) if scope.is_dir() else []
    else:
        files = sorted(root.rglob("*"))
    for p in files:
        if p.is_file() and p.suffix.lower() in (".md", ".py", ".ts", ".json"):
            parts.append(p.read_text(encoding="utf-8", errors="replace"))
    return "\n".join(parts).lower()


def documented(text: str, cap: Capability) -> bool:
    return all(cue in text for cue in cap.cues)


# --------------------------------------------------------------------------- solver


def keep_files(text: str, drop: set[str]) -> str:
    """The same patch without the sections for `drop`; other files keep every hunk."""
    out: list[str] = []
    for head, hunks in L.split_diff(text):
        if L.section_file(head) in drop:
            continue
        out.extend(head)
        for hunk in hunks:
            out.extend(hunk)
    return "".join(out)


def files_of(text: str) -> list[str]:
    return [name for _head, hunks in L.split_diff(text) for name in [L.section_file(_head)] if hunks]


class ScriptedSolver:
    """Replay an accepted change, withholding what the installed harness does not document."""

    def __init__(self, root: Path, repo: Path, capabilities: tuple[Capability, ...]):
        self.root = Path(root)
        self.repo = Path(repo)
        self.caps = capabilities
        self.manifest = json.loads((self.root / "manifest.json").read_text(encoding="utf-8"))
        self.by_id = {t["id"]: t for t in self.manifest["tasks"]}
        self.patch_dir = RUNS / "patches"

    def gold(self, task: dict) -> str:
        dest = self.patch_dir / _slug(task["id"]) / "gold.patch"
        if not dest.is_file():
            L.diff_patch(self.repo, task, dest)
        return dest.read_text(encoding="utf-8")

    def __call__(self, task: dict, work: Path, fingerprint: str) -> RolloutPlan:
        text = self.gold(task)
        touched = set(files_of(text))
        harness = harness_text(work)

        documents: list[str] = []
        gaps: list[tuple[str, str]] = []
        drop: set[str] = set()
        for cap in self.caps:
            if cap.tasks and task["id"] not in cap.tasks:
                continue
            if not touched.intersection(cap.files):
                continue
            if documented(harness, cap):
                documents.append(cap.key)
            else:
                gaps.append((cap.key, cap.gap))
                drop.update(cap.files)

        variant = "+".join(sorted(documents)) or "none"
        if drop and drop >= touched:
            # Nothing left to apply. Refuse rather than stage an empty rollout: an empty
            # change is a real zero, not an artifact of the policy.
            raise RuntimeError(f"{task['id']}: the policy withheld every hunk; widen a cue")
        patch: Path | None = None
        if drop:
            body = keep_files(text, drop)
            patch = work.parent / f"scripted-{variant}.patch"
            patch.write_text(body, encoding="utf-8")
        elif touched:
            patch = self.patch_dir / _slug(task["id"]) / "gold.patch"

        return RolloutPlan(
            patch=patch,
            changed=tuple(files_of(patch.read_text(encoding="utf-8")) if patch else ()),
            gaps=tuple(gaps),
            documents=tuple(documents),
        )


# --------------------------------------------------------------------------- proposer

_GAP = re.compile(r"^\[GAP\] ([^:]+): (.*)$", re.M)


class ScriptedProposer(Proposer):
    """Edit `context/harness/` from the evidence; never call a model."""

    def __init__(self, *, capabilities: tuple[Capability, ...]):
        super().__init__(spec=ChannelSpec("opencode", "scripted/local"))
        self.caps = capabilities

    # -- evidence ----------------------------------------------------------
    def _gaps(self, ctx: Path) -> dict[str, str]:
        found: dict[str, str] = {}
        for p in sorted((ctx / "rollouts").glob("*.md")):
            for key, why in _GAP.findall(p.read_text(encoding="utf-8", errors="replace")):
                found.setdefault(key, why)
        return found

    def _library_caps(self, ctx: Path) -> list[tuple[Capability, str]]:
        """Capabilities whose lesson is already in the domain library, and its task id."""
        out: list[tuple[Capability, str]] = []
        for p in sorted((ctx / "library").rglob("EXPERIENCE.md")):
            body = p.read_text(encoding="utf-8", errors="replace").lower()
            task = p.parent.name
            for cap in self.caps:
                if all(cue in body for cue in cap.cues) and (cap, task) not in out:
                    out.append((cap, task))
        return out

    # -- edits -------------------------------------------------------------
    def _ensure_rule(self, harness: Path, cap: Capability) -> bool:
        p = harness / "guardrails.md"
        text = p.read_text(encoding="utf-8") if p.is_file() else "# Operating guardrails\n"
        if all(cue in text.lower() for cue in cap.cues):
            return False
        block = f"\n## {cap.title}\n\n- {cap.rule}\n"
        p.write_text(text.rstrip() + "\n" + block, encoding="utf-8")
        return True

    def _ensure_skill(self, harness: Path, cap: Capability) -> bool:
        p = harness / "skills" / cap.key / "SKILL.md"
        if p.is_file() and all(cue in p.read_text(encoding="utf-8").lower() for cue in cap.cues):
            return False
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(
            "---\n"
            f"name: {cap.key}\n"
            f"description: Use when a change touches {cap.title.lower()}.\n"
            "---\n\n"
            f"# {cap.title}\n\n{cap.skill}",
            encoding="utf-8",
        )
        return True

    def _proposal(self, ctx: Path) -> Path:
        """A copy of the current harness the proposer may edit; `context/harness/` stays put."""
        dest = ctx / "_proposal"
        shutil.rmtree(dest, ignore_errors=True)
        shutil.copytree(ctx / "harness", dest)
        return dest

    def call(self, mission, context_dir, label, **kw) -> Reply:
        ctx = Path(context_dir)
        if label.startswith("experience."):
            return self._experience(ctx, label)
        if label.startswith("select."):
            return self._select(ctx, label)

        workspace = self._proposal(ctx)
        before = harness_text(workspace)
        gaps = self._gaps(ctx)
        library = self._library_caps(ctx)

        reasons: list[str] = []
        rules: list[str] = []
        skills: list[str] = []
        form = label.split(".")[0].rstrip("0123456789").lower()
        for cap in self.caps:
            if cap.key in gaps and not documented(before, cap):
                if form in ("inv", "c"):
                    rules.append(cap.key)
                if form in ("dom", "c"):
                    skills.append(cap.key)
                reasons.append(f"gap:{cap.key}")
        for cap, task in library:
            if not documented(harness_text(workspace), cap):
                rules.append(cap.key)
                skills.append(cap.key)
                reasons.append(f"library:{task}:{cap.key}")

        for cap in self.caps:
            if cap.key in rules:
                self._ensure_rule(workspace, cap)
            if cap.key in skills:
                self._ensure_skill(workspace, cap)

        notes = "no edit: the harness already documents every mechanism the evidence names"
        if reasons:
            notes = "edited " + ", ".join(sorted(set(reasons)))
        return Reply(
            label=label,
            text=f"<notes>{notes}</notes>",
            ok=True,
            attempts=1,
            workspace=workspace,
        )

    def _select(self, ctx: Path, label: str) -> Reply:
        """Choose the candidate whose deliverable carries a documented pattern; else the first."""
        cands = sorted((ctx / "candidates").glob("*.md"))
        if not cands:
            return Reply(label=label, text="", ok=False, attempts=1, workspace=None)
        cue = CAPABILITIES[0].cues[0]
        match = next(
            (p for p in cands if cue in p.read_text(encoding="utf-8", errors="replace")),
            None,
        )
        chosen = match or cands[0]
        why = (
            f"{chosen.stem} carries the tab structure the request names "
            "(role=tablist / aria-selected)"
            if match
            else "no candidate carried the documented pattern; chose the first in stable order"
        )
        text = f"<why>{why}.</why>\n```choice\n{chosen.stem}\n```"
        return Reply(label=label, text=text, ok=True, attempts=1, workspace=None)

    def _experience(self, ctx: Path, label: str) -> Reply:
        harness = ctx / "harness"
        base = ctx / "base_harness"
        after = harness_text(harness)
        before = harness_text(base) if base.is_dir() else ""
        cap = next(
            (
                c
                for c in self.caps
                if documented(after, c) and not documented(before, c) and c.key != "cache-bump"
            ),
            None,
        )
        if cap is None:
            return Reply(label=label, text="<edits></edits>\n\nNO_ENTRY", ok=True, attempts=1,
                         workspace=harness)

        adopted = sorted(p.stem for p in (ctx / "deliverables").glob("*.md"))
        gap = self._gaps(ctx).get(cap.key, cap.gap)
        text = (
            "<edits>\n"
            f"component: guardrails.md, skills/{cap.key}/SKILL.md\n"
            "candidates: inv1, dom1\n"
            f"change: documented the {cap.title.lower()} pattern ({', '.join(cap.cues)}) in the "
            "always-on rules and in a skill\n"
            "observed: the base run recorded this gap in its trajectory and left the owned "
            f"file untouched; the adopted run ({', '.join(adopted) or 'none'}) carries the "
            "owned file in its deliverable\n"
            "verdict: helped\n"
            "</edits>\n\n"
            "<experience>\n"
            f"cue: When a change turns a workspace region into {cap.title.lower()}\n"
            f"lesson: {cap.rule}\n"
            f"evidence: In /rollouts/ the base run recorded that {gap}. The adopted harness "
            f"documents the pattern, and its deliverable changes the owned file to it.\n"
            "confidence: high for this observed structural contrast\n"
            "</experience>"
        )
        return Reply(label=label, text=text, ok=True, attempts=1, workspace=harness)


# --------------------------------------------------------------------------- run


def _grade(adapter: ClientHubAdapter, task_id: str, run_dir: Path) -> dict:
    run_dir = Path(run_dir)
    record = {"run_dir": str(run_dir), "status": "missing"}
    if not run_dir.is_dir():
        return record
    score = adapter.score(run_dir, task_id)
    record["status"] = "graded" if score else "grading-failed"
    if score:
        record.update(
            {
                "n_passed": score["n_passed"],
                "n_criteria": score["n_criteria"],
                "all_pass": score["all_pass"],
                "failed_titles": list(score.get("failed_titles") or []),
            }
        )
    done = run_dir / "done.json"
    if done.is_file():
        meta = json.loads(done.read_text(encoding="utf-8"))
        record.update(
            {
                "harness_fingerprint": meta.get("harness_fingerprint", ""),
                "changed_files": list(meta.get("changed_files") or []),
                "gaps": [g.get("capability", "") for g in meta.get("gaps") or []],
                "documents": list(meta.get("documents") or []),
            }
        )
    patch = run_dir / "diff.patch"
    record["diff_sha"] = _sha(patch.read_text(encoding="utf-8")) if patch.is_file() else ""
    return record


def _run_one(
    solver: ScriptedSolver, proposer: ScriptedProposer, task_id: str, k: int, lib
) -> dict:
    adapter = ClientHubAdapter(root=ROOT, repo=REPO, planner=solver)
    res = schedule.run_task(
        task_id,
        k,
        adapter=adapter,
        prop=proposer,
        runs_root=RUNS,
        modes=(MODE,),
        tag=TAG,
        library=lib,
        selector_prop=proposer,
    )
    sel = res.selections.get(MODE) or {}
    finals = list((res.modes.get(MODE) or {}).get("finals") or [])
    ns = Namespace(adapter.spec.name, adapter.substrate.name, MODE, k, tag=TAG)

    def run_dir(label: str) -> Path:
        return ROOT / "runs" / "rollouts" / ns.run_id(task_id, label).replace("/", "__")

    out = {
        "task": task_id,
        "k": k,
        "status": res.to_dict()["status"],
        "errors": list(res.errors),
        "base": {"label": res.base[0]["label"], "run_dir": res.base[0]["run_dir"]},
        "finals": finals,
        "chosen_label": sel.get("chosen_label", ""),
        "chosen_run_dir": sel.get("chosen_run_dir", ""),
        "stages": (res.modes.get(MODE) or {}).get("stages", []),
    }
    # k=2 seq ends on c2, which is the harness round 2 composed *from* c1. Both are graded.
    for label in ("c1", "c2"):
        if label in finals:
            key = "round1" if label == "c1" else "round2"
            out[key] = {"label": label, "run_dir": str(run_dir(label))}
    return out


def _rounds(record: dict, adapter: ClientHubAdapter, task_id: str) -> None:
    for name in ("base", "round1", "round2"):
        item = record.get(name)
        if item:
            item.update(_grade(adapter, task_id, Path(item["run_dir"])))


def _inputs() -> str:
    return _sha(
        json.dumps(
            {
                "head": _head(),
                "base": _tree_sha(ROOT / "base"),
                "loop": Path(__file__).read_text(encoding="utf-8"),
                "manifest": (ROOT / "manifest.json").read_text(encoding="utf-8"),
            },
            sort_keys=True,
        )
    )


def _all_graded(data: dict) -> bool:
    for task in ("first", "carry"):
        for name in ("base", "round1", "round2"):
            item = data.get(task, {}).get(name)
            if item and item.get("status") != "graded":
                return False
    return True


def _intact(data: dict) -> bool:
    """A cached record is only reusable while the run directories it names still exist.

    Another measurement may clear `runs/rollouts/`; replaying the record would then report a
    score for a workspace that is gone.
    """
    for task in ("first", "carry"):
        for name in ("base", "round1", "round2"):
            item = data.get(task, {}).get(name)
            if item and not (Path(item.get("run_dir") or "") / "work").is_dir():
                return False
    evidence = (data.get("evidence") or {}).get("c1")
    return bool(evidence) and Path(evidence).is_dir()


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--fresh", action="store_true", help="discard recorded runs and redo them")
    args = ap.parse_args(argv)

    inputs = _inputs()
    if not args.fresh and JSON_OUT.is_file():
        try:
            old = json.loads(JSON_OUT.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            old = {}
        if (
            old.get("inputs") == inputs
            and _all_graded(old)
            and _intact(old)
            and REPORT.is_file()
        ):
            print(f"reusing {JSON_OUT} (inputs {inputs[:12]} match)", flush=True)
            return 0

    if args.fresh:
        shutil.rmtree(RUNS, ignore_errors=True)
        for p in (ROOT / "runs" / "rollouts").glob(f"ch-oc-*-{TAG}*"):
            shutil.rmtree(p, ignore_errors=True)
    RUNS.mkdir(parents=True, exist_ok=True)

    adapter0 = ClientHubAdapter(root=ROOT, repo=REPO)
    surface = adapter0.substrate.surface()
    lib = lib_store.Library(root=RUNS / "library", domain=DOMAIN, surface=surface)

    solver = ScriptedSolver(ROOT, REPO, CAPABILITIES)
    proposer = ScriptedProposer(capabilities=CAPABILITIES)

    print(f"loop: {TASK_GAP} k={K} {MODE}, then {TASK_CARRY} k=1 with the library", flush=True)
    first = _run_one(solver, proposer, TASK_GAP, K, lib)
    print(f"  first: {first['status']} chosen={first['chosen_label']}", flush=True)
    second = _run_one(solver, proposer, TASK_CARRY, 1, lib)
    print(f"  carry: {second['status']} chosen={second['chosen_label']}", flush=True)

    runner = ClientHubAdapter(root=ROOT, repo=REPO)
    _rounds(first, runner, TASK_GAP)
    _rounds(second, runner, TASK_CARRY)

    base_harness = ROOT / "base"
    evidence_c1 = (
        RUNS / f"ch-oc-{MODE}{K}-{TAG}" / TASK_GAP.replace("/", "__") / "context" / "c1"
    )
    data = {
        "head": _head(),
        "scripted": True,
        "domain": DOMAIN,
        "mode": MODE,
        "capabilities": [
            {"key": c.key, "files": list(c.files), "cues": list(c.cues)} for c in CAPABILITIES
        ],
        "first": first,
        "carry": second,
        "library": {
            "entries": lib.entries(),
            "dir": str(lib.dir),
        },
        "harness": {
            "base": str(base_harness),
            "base_sha": _tree_sha(base_harness),
            "c1_proposal_sha": _tree_sha(evidence_c1 / "_proposal")
            if (evidence_c1 / "_proposal").is_dir()
            else "",
        },
        "evidence": {
            "c1": str(evidence_c1),
        },
        "inputs": inputs,
    }
    JSON_OUT.write_text(json.dumps(data, indent=2), encoding="utf-8")
    REPORT.write_text(_report(data), encoding="utf-8")
    print(f"wrote {JSON_OUT} and {REPORT}", flush=True)
    return 0


def _report(data: dict) -> str:
    first, carry = data["first"], data["carry"]

    def row(label: str, item: dict) -> str:
        if not item:
            return f"| `{label}` | — | — | — | — |"
        n = item.get("n_passed")
        d = item.get("n_criteria")
        score = f"{n}/{d}" if n is not None else item.get("status", "—")
        gaps = ", ".join(item.get("gaps") or []) or "—"
        return (
            f"| `{label}` | {score} | {item.get('status', '—')} | {gaps} | "
            f"`{str(item.get('harness_fingerprint', ''))[:12]}` |"
        )

    lines = [
        "# `ch` loop smoke report — a scripted proposer, no model",
        "",
        "Generated by `docs/bench/adapter/loop.py`; do not edit by hand.",
        f"Repository `HEAD` when generated: `{data['head']}`.",
        "",
        "## What this is",
        "",
        "One sequential recursion pass over two `ui` tasks. The solver replays an accepted",
        "change but withholds the hunks of a capability the installed harness does not",
        "document. The proposer reads the run's own trajectory, the domain library and the",
        "candidate pool, and writes the fixed lesson for the missing capability. The score is",
        "the same deterministic Playwright grade the bench uses everywhere else.",
        "",
        "**It is not a model result.** The lesson text is fixed in the policy table; the loop",
        "only decides whether and where to write it. A green run proves the path from evidence",
        "to harness to rollout to score is wired. It says nothing about what a model would",
        "learn.",
        "",
        "## Round 1 — `" + first["task"] + f"` (k={first['k']}, `{data['mode']}`)",
        "",
        "| Rollout | Score | Status | Gaps recorded | Harness |",
        "| :--- | ---: | :--- | :--- | :--- |",
        row("base", first.get("base")),
        row("round 1", first.get("round1")),
        row("round 2", first.get("round2")),
        "",
        f"Chosen final: `{first.get('chosen_label')}`.",
        "",
        "## The library reaches the next task — `" + carry["task"] + "`",
        "",
        "| Rollout | Score | Status | Gaps recorded | Harness |",
        "| :--- | ---: | :--- | :--- | :--- |",
        row("base", carry.get("base")),
        row("round 1", carry.get("round1")),
        "",
        f"Library entries: {', '.join(f'`{e}`' for e in data['library']['entries']) or '(none)'}.",
        "",
        "## How to read it",
        "",
        "- The round-1 gain is the policy change, not a product claim: the same change is",
        "  applied twice, once withheld and once documented.",
        "- Round 2 must not gain again. If it does, the proposer is not idempotent.",
        "- The carry task has no withheld capability, so its score must not move; what it",
        "  demonstrates is that the library entry from task 1 reaches task 2's harness.",
        "",
    ]
    if first.get("errors"):
        lines += ["## Errors", "", *[f"- {e}" for e in first["errors"]], ""]
    return "\n".join(lines)


if __name__ == "__main__":
    sys.exit(main())
