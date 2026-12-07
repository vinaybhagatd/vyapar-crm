#!/usr/bin/env python3
"""Acceptance tests 1-8 for the ClientHub bench (Task 11.1).

Runs in order and stops at the first failure, printing the measured numbers each test
produced. Invoke with the Harness2 virtualenv interpreter:

    /root/harness2/.venv/bin/python /root/harness2-clienthub/acceptance.py
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path("/root/harness2-clienthub")
H2 = Path("/root/harness2")
REPO = Path("/mnt/c/Users/LMTest/promotional/WhatsApp Marketing and Automation Suite")
H2BIN = H2 / ".venv" / "bin" / "harness2"

sys.path.insert(0, str(H2))
from harness2.benchmarks import grade as G  # noqa: E402
from harness2.benchmarks.clienthub import HEAVY_SPECS, ClientHubAdapter  # noqa: E402
from harness2.core import tree as HT  # noqa: E402

GIT = ["git", "-c", "safe.directory=*", "-C", str(REPO)]
RESULTS: list[tuple[int, str, str]] = []


def check(num: int, name: str, cond: bool, detail: str) -> None:
    RESULTS.append((num, name, detail))
    print(f"  [{'PASS' if cond else 'FAIL'}] {num}. {name} -- {detail}")
    if not cond:
        raise SystemExit(f"acceptance test {num} failed: {name} ({detail})")


def load_base() -> dict[str, str]:
    base = ROOT / "base"
    return {
        str(p.relative_to(base)).replace("\\", "/"): p.read_text(encoding="utf-8")
        for p in sorted(base.rglob("*"))
        if p.is_file()
    }


def grep_tree(root: Path, needle: str, limit_bytes: int = 2_000_000) -> list[str]:
    hits: list[str] = []
    for p in root.rglob("*"):
        if not p.is_file() or p.stat().st_size > limit_bytes:
            continue
        try:
            if needle in p.read_text(encoding="utf-8", errors="ignore"):
                hits.append(str(p.relative_to(root)))
        except OSError:
            continue
    return hits


def gold_patch(task: dict, dest: Path) -> Path:
    """The original implementation, product files only (no docs, no criteria)."""
    out = subprocess.run(
        [
            *GIT,
            "diff",
            task["base_rev"],
            task["spec_rev"],
            "--",
            ".",
            ":(exclude)tests",
            ":(exclude)docs",
        ],
        capture_output=True,
        text=True,
    )
    if out.returncode != 0 or not out.stdout.strip():
        raise SystemExit(f"no gold diff for {task['id']}: {out.stderr.strip()}")
    dest.write_text(out.stdout, encoding="utf-8")
    return dest


def trivial_patch(work: Path, dest: Path) -> Path:
    """A change that touches a real file but addresses none of the request.

    Always `index.html`: it exists at every base_rev, and an appended HTML comment cannot
    satisfy any spec, so the rollout is a genuine miss rather than an accidental pass.
    """
    scratch = Path(tempfile.mkdtemp(prefix="ch-trivial-"))
    try:
        target = work / "index.html"
        if not target.is_file():
            raise SystemExit(f"no index.html in {work}")
        shutil.copyfile(target, scratch / target.name)
        g = ["git", "-c", "user.email=ch@local", "-c", "user.name=ch", "-C", str(scratch)]
        subprocess.run([*g, "init", "-q"], check=True)
        subprocess.run([*g, "add", target.name], check=True)
        subprocess.run([*g, "commit", "-qm", "base"], check=True)
        with (scratch / target.name).open("a", encoding="utf-8") as fh:
            fh.write("\n<!-- unrelated comment added by the broken rollout -->\n")
        subprocess.run([*g, "commit", "-qam", "broken"], check=True)
        out = subprocess.run([*g, "diff", "HEAD~1", "HEAD"], capture_output=True, text=True)
        dest.write_text(out.stdout, encoding="utf-8")
        return dest
    finally:
        shutil.rmtree(scratch, ignore_errors=True)


def main() -> int:
    adapter = ClientHubAdapter()
    tasks = {t["id"]: t for t in adapter.manifest["tasks"]}
    status_before = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(REPO), "status", "--porcelain"],
        capture_output=True,
        text=True,
    ).stdout

    # Every measurement below must be produced now, not read from a cached rollout.
    shutil.rmtree(ROOT / "runs" / "rollouts", ignore_errors=True)

    # 1 ---------------------------------------------------------------- dry run
    env = {
        **os.environ,
        "HARNESS2_SOLVER_MODEL": "lmstudio/qwen2.5-coder-7b-instruct",
        "HARNESS2_JUDGE_MODEL": "deterministic",
    }
    t0 = time.time()
    dry = subprocess.run(
        [str(H2BIN), "--bench", "ch", "--k", "1", "--mode", "parallel",
         "--max-tasks", "4", "--dry-run"],
        capture_output=True,
        text=True,
        env=env,
        timeout=180,
    )
    elapsed = time.time() - t0
    text = dry.stdout + dry.stderr
    ids = adapter.tasks()
    check(
        1,
        "dry run, no models",
        dry.returncode == 0 and all(t in text for t in ids) and "library root" in text,
        f"exit={dry.returncode} {len(ids)} tasks, {elapsed:.1f}s, "
        f"namespaces printed={'library root' in text}",
    )

    # 2 ---------------------------------------------------------------- leak
    run = adapter.execute("ui/7.5.1-header", None, "accept/leak")
    work = run / "work"
    hidden = tasks["ui/7.5.1-header"]["hidden_spec"]
    probe = tasks["ui/7.5.1-header"]["leak_probe"]
    hits = grep_tree(work, probe)
    heavy = [p for p in HEAVY_SPECS if (work / p).exists()]
    kept = len(list((work / "tests").glob("*.spec.js"))) if (work / "tests").is_dir() else 0
    check(
        2,
        "leak check",
        not (work / hidden).exists() and not hits and not heavy and kept > 0,
        f"hidden absent={not (work / hidden).exists()} probe hits={len(hits)} "
        f"heavy present={len(heavy)} sibling specs kept={kept}",
    )

    # 3 ---------------------------------------------------------------- base harness
    base = load_base()
    surface = adapter.substrate.surface()
    always_on = sum(len(base.get(rel, "")) for rel in surface.always_on)
    disallowed = [rel for rel in base if not HT.is_allowed(surface, rel)]
    rejected = False
    try:
        adapter.validate_tree({**base, "random/notes.txt": "x"})
    except ValueError:
        rejected = True
    adapter.validate_tree(base)
    check(
        3,
        "base harness is valid",
        always_on <= surface.always_on_max and not disallowed and rejected,
        f"always-on {always_on}/{surface.always_on_max} chars, {len(base)} files, "
        f"disallowed={disallowed}, bad path rejected={rejected}",
    )

    # 4 ---------------------------------------------------------------- broken patch scores low
    broken = trivial_patch(work, run.parent / "broken.patch")
    bad = ClientHubAdapter(patch_plan={"ui/7.5.1-header": str(broken)})
    bad_run = bad.execute("ui/7.5.1-header", None, "accept/broken")
    bad_score = bad.score(bad_run, "ui/7.5.1-header")
    check(
        4,
        "broken patch scores low, not None",
        bad_score is not None
        and bad_score["n_passed"] < bad_score["n_criteria"]
        and "playwright" in bad_score["metric"],
        f"{bad_score['n_passed']}/{bad_score['n_criteria']} metric={bad_score['metric']} "
        f"failed={len(bad_score.get('failed_titles') or [])}",
    )

    # 5 ---------------------------------------------------------------- empty rollout is a zero
    empty = adapter.execute("ui/7.5.1-header", None, "accept/empty")
    zero = adapter.score(empty, "ui/7.5.1-header")
    check(
        5,
        "empty rollout is a zero",
        zero is not None and zero["n_passed"] == 0 and zero["n_criteria"] > 0,
        f"{zero['n_passed']}/{zero['n_criteria']} reason={zero.get('reason', '')}",
    )

    # 6 ---------------------------------------------------------------- grading failure is None
    saved = os.environ.get("PLAYWRIGHT_BROWSERS_PATH")
    os.environ["PLAYWRIGHT_BROWSERS_PATH"] = tempfile.mkdtemp(prefix="ch-nobrowser-")
    try:
        failed = G.grade(
            work,
            [f"tests/{Path(hidden).name}"],
            js_files=[],
            out_dir=run.parent / "pw-nobrowser",
        )
    finally:
        if saved is None:
            os.environ.pop("PLAYWRIGHT_BROWSERS_PATH", None)
        else:
            os.environ["PLAYWRIGHT_BROWSERS_PATH"] = saved
    check(6, "grading failure is None", failed is None, f"score={failed!r} (browser cache emptied)")

    # 7 ---------------------------------------------------------------- gold patch passes
    plan: dict[str, str] = {}
    for tid, task in tasks.items():
        dest = ROOT / "runs" / "patches" / f"{tid.replace('/', '__')}.patch"
        dest.parent.mkdir(parents=True, exist_ok=True)
        plan[tid] = str(gold_patch(task, dest))
    gold = ClientHubAdapter(patch_plan=plan)
    measured = []
    all_green = True
    lfs = 0
    for tid in tasks:
        g_run = gold.execute(tid, None, f"accept/gold/{tid.replace('/', '__')}")
        g_score = gold.score(g_run, tid)
        all_green = all_green and bool(g_score and g_score["all_pass"])
        lfs += len(json.loads((g_run / "done.json").read_text(encoding="utf-8"))["lfs_filled"])
        measured.append(
            f"{tid}: {g_score['n_passed']}/{g_score['n_criteria']}"
            if g_score
            else f"{tid}: None"
        )
    check(
        7,
        "gold patch passes on all four tasks",
        all_green,
        "; ".join(measured) + f" (lfs models materialised: {lfs})",
    )

    # 8 ---------------------------------------------------------------- determinism + isolation
    run_dir = gold.execute("ui/7.5.1-header", None, "accept/gold/ui__7.5.1-header")
    first = gold.score(run_dir, "ui/7.5.1-header")
    second = gold.score(run_dir, "ui/7.5.1-header")
    leftover = (run_dir / "work" / tasks["ui/7.5.1-header"]["hidden_spec"]).exists()
    status_after = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(REPO), "status", "--porcelain"],
        capture_output=True,
        text=True,
    ).stdout
    check(
        8,
        "determinism and non-interference",
        first["n_passed"] == second["n_passed"]
        and first["n_criteria"] == second["n_criteria"]
        and not leftover
        and status_before == status_after,
        f"{first['n_passed']}/{first['n_criteria']} twice; "
        f"spec removed after grading={not leftover}; "
        f"repo status identical={status_before == status_after}",
    )

    print(f"\nall {len(RESULTS)} acceptance tests passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
