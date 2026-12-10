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
sys.path.insert(0, str(ROOT))
from harness2.benchmarks import grade as G  # noqa: E402
from harness2.benchmarks.clienthub import HEAVY_SPECS, ClientHubAdapter  # noqa: E402
from harness2.core import tree as HT  # noqa: E402

import ladder as L  # noqa: E402
import loop as LP  # noqa: E402
import sensitivity as S  # noqa: E402

GIT = ["git", "-c", "safe.directory=*", "-C", str(REPO)]
RESULTS: list[tuple[int, str, str]] = []


def check(num: int, name: str, cond: bool, detail: str) -> None:
    RESULTS.append((num, name, detail))
    print(f"  [{'PASS' if cond else 'FAIL'}] {num}. {name} -- {detail}", flush=True)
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


def find_files(root: Path, name: str) -> list[Path]:
    """Every file called `name` under `root`, without descending into node_modules or links.

    `Path.rglob` would follow the workspace's `node_modules` symlink, so it is not used here.
    """
    hits: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        dirnames[:] = [d for d in dirnames if d not in ("node_modules", ".git")]
        if name in filenames:
            hits.append(Path(dirpath) / name)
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

    # Every measurement below must be produced now, not read from a cached rollout. The loop
    # smoke run is the exception: it owns its recorded evidence, test 16 re-grades one of its
    # cells live, and rebuilding it here would add ten minutes to every acceptance pass.
    rollouts = ROOT / "runs" / "rollouts"
    if rollouts.is_dir():
        for p in rollouts.iterdir():
            if "-loop" in p.name:
                continue
            shutil.rmtree(p, ignore_errors=True)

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

    # 9 ---------------------------------------------------------------- harness install
    mission = "offline-first, local-first"
    base_run = adapter.execute("ui/7.5.1-header", None, "accept/harness-base")
    base_work = base_run / "work"
    base_done = json.loads((base_run / "done.json").read_text(encoding="utf-8"))
    agents = find_files(base_work, "AGENTS.md")
    agents_text = agents[0].read_text(encoding="utf-8", errors="replace") if agents else ""
    skill = base_work / ".opencode" / "skills" / "cache-bump" / "SKILL.md"
    helper = base_work / "scripts" / "cache_name.py"
    repo_helper = base_work / "scripts" / "quantize-recognition-model.py"
    check(
        9,
        "harness install",
        len(agents) == 1
        and mission in agents_text
        and skill.is_file()
        and helper.is_file()
        and repo_helper.is_file()
        and bool(base_done.get("harness_fingerprint")),
        f"AGENTS.md={len(agents)} mission={mission in agents_text} skill={skill.is_file()} "
        f"helper={helper.is_file()} repo script kept={repo_helper.is_file()} "
        f"fingerprint={base_done.get('harness_fingerprint')}",
    )

    # 10 --------------------------------------------------------------- degraded harness
    degraded = L.degraded_tree(adapter.base_harness(), ROOT / "runs" / "sensitivity" / "degraded")
    deg_run = adapter.execute("ui/7.5.1-header", degraded, "accept/harness-degraded")
    deg_work = deg_run / "work"
    deg_done = json.loads((deg_run / "done.json").read_text(encoding="utf-8"))
    deg_agents = find_files(deg_work, "AGENTS.md")
    deg_text = deg_agents[0].read_text(encoding="utf-8", errors="replace") if deg_agents else ""
    no_skills = not (deg_work / ".opencode" / "skills").exists()
    status_now = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(REPO), "status", "--porcelain"],
        capture_output=True,
        text=True,
    ).stdout
    different_fp = deg_done["harness_fingerprint"] != base_done["harness_fingerprint"]
    check(
        10,
        "degraded harness",
        len(deg_agents) == 1
        and mission not in deg_text
        and no_skills
        and different_fp
        and status_now == status_before,
        f"AGENTS.md={len(deg_agents)} mission absent={mission not in deg_text} "
        f"skills absent={no_skills} fingerprint differs={different_fp} "
        f"repo status identical={status_now == status_before}",
    )

    # 11 --------------------------------------------------------------- sensitivity floor
    if not S.JSON_OUT.is_file():
        print("  (building the sensitivity ladder; first run only)", flush=True)
        S.build(quiet=True)
    data = json.loads(S.JSON_OUT.read_text(encoding="utf-8"))
    gold = {tid: s["gold"] for tid, s in data["summary"].items()}
    informative = all(s["points_at_stake"] > 0 for s in data["summary"].values())
    no_gain = all(
        r.get("n_passed", 0) <= gold[r["task"]]
        for r in data["rows"]
        if r["status"] == "graded"
    )
    false_pos = sum(s["false_positives"] for s in data["summary"].values())
    report_ok = S.REPORT.is_file() and "sensitivity report" in S.REPORT.read_text(encoding="utf-8")

    cell = None
    for tid, s in data["summary"].items():
        if s["points_at_stake"] <= 0:
            continue
        rows = [
            r
            for r in data["rows"]
            if r["task"] == tid
            and r["status"] == "graded"
            and not r["doc"]
            and r["n_passed"] < s["gold"]
        ]
        if rows:
            # The cheapest cell that still loses a criterion: fewest failing tests first, so
            # the live re-grade costs one timeout rather than nine. Which cell it is does not
            # matter to the claim; that it matches the report does.
            cell = min(
                rows,
                key=lambda r: (
                    len(r.get("failed_titles") or []),
                    -r["n_passed"],
                    r["variant"],
                ),
            )
            break
    if cell is None:
        raise SystemExit("sensitivity ladder has no product hunk that loses a criterion")

    slug = cell["task"].replace("/", "__")
    patch = ROOT / "runs" / "sensitivity" / slug / f"{cell['variant']}.patch"
    planner = ClientHubAdapter(patch_plan={cell["task"]: str(patch)})
    live_run = planner.execute(cell["task"], None, f"accept/sens/{slug}-{cell['variant']}")
    live = planner.score(live_run, cell["task"])
    matches = (
        live is not None
        and live["n_passed"] == cell["n_passed"]
        and live["n_criteria"] == cell["n_criteria"]
    )
    stakes = ", ".join(f"{tid}:{s['points_at_stake']}" for tid, s in data["summary"].items())
    live_txt = f"{live['n_passed']}/{live['n_criteria']}" if live else "None"
    check(
        11,
        "sensitivity floor and specificity",
        informative and no_gain and false_pos == 0 and report_ok and matches,
        f"informative={informative} no ablation above gold={no_gain} "
        f"doc false-positives={false_pos} report={report_ok} "
        f"re-graded {cell['task']} {cell['variant']} {live_txt} == "
        f"{cell['n_passed']}/{cell['n_criteria']} ({matches}); stakes {stakes}",
    )

    # 12 --------------------------------------------------------------- ablation determinism
    again = planner.score(live_run, cell["task"])
    check(
        12,
        "determinism of an ablation",
        again is not None
        and again["n_passed"] == live["n_passed"]
        and again["n_criteria"] == live["n_criteria"],
        f"{live['n_passed']}/{live['n_criteria']} twice "
        f"(second {again['n_passed']}/{again['n_criteria']})" if again else "second grade is None",
    )

    # 13 --------------------------------------------------------------- the loop improves
    if LP.main([]) != 0:
        raise SystemExit("loop run failed")
    # The loop writes its own generated report under docs/; snapshot the tree *after* that, so
    # test 16 measures the re-grade and the re-proposal, not the expected generated write.
    status_after_loop = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(REPO), "status", "--porcelain"],
        capture_output=True,
        text=True,
    ).stdout
    loop_data = json.loads(LP.JSON_OUT.read_text(encoding="utf-8"))
    first, carry = loop_data["first"], loop_data["carry"]
    base, round1, round2 = first["base"], first["round1"], first["round2"]

    def _score(item: dict) -> str:
        return f"{item['n_passed']}/{item['n_criteria']}"

    grew = base["n_passed"] < round1["n_passed"]
    held = (
        round2["n_passed"] >= round1["n_passed"]
        and round2["n_criteria"] == round1["n_criteria"]
    )
    moved = base["harness_fingerprint"] != round1["harness_fingerprint"]
    check(
        13,
        "the loop improves",
        first["status"] == "ok"
        and carry["status"] == "ok"
        and grew
        and held
        and moved,
        f"{first['task']}: base {_score(base)} -> round 1 {_score(round1)} -> "
        f"round 2 {_score(round2)}; harness moved={moved}; "
        f"{carry['task']}: base {_score(carry['base'])} -> round 1 {_score(carry['round1'])}",
    )

    # 14 --------------------------------------------------------------- the edit moved it
    cue = 'role="tablist"'
    base_agents = (Path(base["run_dir"]) / "work" / "AGENTS.md").read_text(
        encoding="utf-8", errors="replace"
    )
    round1_agents = (Path(round1["run_dir"]) / "work" / "AGENTS.md").read_text(
        encoding="utf-8", errors="replace"
    )
    recorded = "workspace-tabs" in base["gaps"]
    withheld = "index.html" not in base["changed_files"]
    applied = "index.html" in round1["changed_files"]
    reached = cue.lower() not in base_agents.lower() and cue.lower() in round1_agents.lower()
    check(
        14,
        "the edit reaches the rollout",
        recorded and withheld and applied and reached,
        f"base recorded the gap={recorded}, withheld index.html={withheld}; "
        f"round 1 applied index.html={applied}; cue absent from base AGENTS.md and "
        f"present in round 1={reached}",
    )

    # 15 --------------------------------------------------------------- the library carries it
    entries = loop_data["library"]["entries"]
    carry_base = (Path(carry["base"]["run_dir"]) / "work" / "AGENTS.md").read_text(
        encoding="utf-8", errors="replace"
    )
    carry_round1 = (Path(carry["round1"]["run_dir"]) / "work" / "AGENTS.md").read_text(
        encoding="utf-8", errors="replace"
    )
    notes = " ".join(str(s.get("notes") or "") for s in carry.get("stages") or [])
    carried = (
        "ui__10.8-workspace-tabs" in entries
        and cue.lower() not in carry_base.lower()
        and cue.lower() in carry_round1.lower()
        and "library:ui__10.8-workspace-tabs:workspace-tabs" in notes
    )
    check(
        15,
        "the library carries the lesson",
        carried,
        f"entries={len(entries)}; task-1 entry={('ui__10.8-workspace-tabs' in entries)}; "
        f"cue absent from carry base and present after='{cue in carry_round1}' "
        f"(base present={cue in carry_base}); stage notes cite library="
        f"{'library:ui__10.8-workspace-tabs:workspace-tabs' in notes}",
    )

    # 16 --------------------------------------------------------------- determinism and isolation
    regrade = ClientHubAdapter().score(Path(round1["run_dir"]), first["task"])
    stable = (
        regrade is not None
        and regrade["n_passed"] == round1["n_passed"]
        and regrade["n_criteria"] == round1["n_criteria"]
    )
    evidence = Path(loop_data["evidence"]["c1"])
    scratch = Path(tempfile.mkdtemp(prefix="ch-loop-check-"))
    try:
        copied = scratch / "ctx"
        shutil.copytree(evidence, copied)
        LP.ScriptedProposer(capabilities=LP.CAPABILITIES).call("", copied, "c1.a1")
        re_sha = LP._tree_sha(copied / "_proposal")
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    same_proposal = re_sha == loop_data["harness"]["c1_proposal_sha"] and bool(re_sha)
    status_now = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(REPO), "status", "--porcelain"],
        capture_output=True,
        text=True,
    ).stdout
    check(
        16,
        "determinism and isolation",
        stable and same_proposal and status_now == status_after_loop,
        f"re-graded {_score(round1)} twice={stable}; proposal {re_sha[:12]} reproduced="
        f"{same_proposal}; repo status identical={status_now == status_after_loop}",
    )

    print(f"\nall {len(RESULTS)} acceptance tests passed", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
