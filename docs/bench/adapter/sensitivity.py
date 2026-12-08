#!/usr/bin/env python3
"""Task 11.2: does the `ch` bench see the harness?

Builds a single-hunk ablation ladder for all four replay tasks, grades every rung, and writes

  * `/root/harness2-clienthub/sensitivity.json`      -- the machine-readable matrix
  * `docs/bench/SENSITIVITY-REPORT.md`               -- the same matrix, for humans

The ladder answers the instrument question, not the product question: for each accepted
change, how much of the score does one missing piece cost? A task with no resolution cannot
be used to compare harnesses, and a doc-only hunk that costs anything means the instrument is
punishing prose.

Run with the Harness2 interpreter:

    /root/harness2/.venv/bin/python /root/harness2-clienthub/sensitivity.py

It calls no model: the "change" under test is a patch taken from the repository's own history.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path("/root/harness2-clienthub")
H2 = Path("/root/harness2")
REPO = Path("/mnt/c/Users/LMTest/promotional/WhatsApp Marketing and Automation Suite")
REPORT = REPO / "docs" / "bench" / "SENSITIVITY-REPORT.md"
JSON_OUT = ROOT / "sensitivity.json"

sys.path.insert(0, str(H2))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness2.benchmarks.clienthub import ClientHubAdapter  # noqa: E402

import ladder as L  # noqa: E402


def _slug(task_id: str) -> str:
    return task_id.replace("/", "__")


def _head() -> str:
    out = subprocess.run(
        ["git", "-c", "safe.directory=*", "-C", str(REPO), "rev-parse", "--short", "HEAD"],
        capture_output=True,
        text=True,
    )
    return out.stdout.strip() or "unknown"


def _row(task_id: str, variant: str, file: str, doc: bool, score: dict | None) -> dict:
    row = {
        "task": task_id,
        "variant": variant,
        "file": file,
        "doc": doc,
        "status": "graded" if score is not None else "grading-failed",
    }
    if score is not None:
        row.update(
            {
                "n_passed": score["n_passed"],
                "n_criteria": score["n_criteria"],
                "all_pass": score["all_pass"],
                "metric": score["metric"],
                "failed_titles": list(score.get("failed_titles") or []),
            }
        )
    return row


def _grade(adapter: ClientHubAdapter, task_id: str, patch: Path, run_id: str) -> dict | None:
    """One rollout and one grade, with the planned change and nothing else."""
    planner = ClientHubAdapter(patch_plan={task_id: str(patch)})
    run = planner.execute(task_id, None, run_id)
    return planner.score(run, task_id)


def build(*, quiet: bool = False) -> dict:
    adapter = ClientHubAdapter()
    tasks = {t["id"]: t for t in adapter.manifest["tasks"]}
    # A cached rollout would silently outlive an edited patch, so the ladder always starts clean.
    shutil.rmtree(ROOT / "runs" / "rollouts" / "sens", ignore_errors=True)

    rows: list[dict] = []
    summary: dict[str, dict] = {}
    for tid, task in tasks.items():
        slug = _slug(tid)
        pdir = ROOT / "runs" / "sensitivity" / slug
        pdir.mkdir(parents=True, exist_ok=True)
        full = L.diff_patch(REPO, task, pdir / "gold.patch")
        text = full.read_text(encoding="utf-8")

        gold = _grade(adapter, tid, full, f"sens/{slug}/gold")
        rows.append(_row(tid, "gold", "(all hunks)", False, gold))
        gold_n = gold["n_passed"] if gold else 0

        for n, file, k in L.hunk_index(text):
            variant = f"h{n + 1:02d}"
            patch = pdir / f"{variant}.patch"
            patch.write_text(L.ablate(text, n), encoding="utf-8")
            try:
                score = _grade(adapter, tid, patch, f"sens/{slug}/{variant}")
            except RuntimeError as exc:
                rows.append(
                    {
                        "task": tid,
                        "variant": variant,
                        "file": file,
                        "doc": L.is_doc(file),
                        "status": "n/a",
                        "note": str(exc),
                    }
                )
                continue
            rows.append(_row(tid, variant, file, L.is_doc(file), score))
            if not quiet:
                print(f"  {tid:32s} {variant:4s} {file:28s} {rows[-1].get('status')}")

        graded = [r for r in rows if r["task"] == tid and r["variant"] != "gold"]
        product = [r for r in graded if r["status"] == "graded" and not r["doc"]]
        docs = [r for r in graded if r["status"] == "graded" and r["doc"]]
        worst = min((r["n_passed"] for r in product), default=gold_n)
        summary[tid] = {
            "gold": gold_n,
            "n_criteria": gold["n_criteria"] if gold else 0,
            "points_at_stake": gold_n - worst,
            "false_positives": sum(1 for r in docs if r["n_passed"] < gold_n),
            "informative": any(r["n_passed"] < gold_n for r in product),
            "hunks": len(product),
            "doc_hunks": len(docs),
        }

    data = {
        "generated_by": "docs/bench/adapter/sensitivity.py",
        "repo_head": _head(),
        "tasks": {
            tid: {
                "base_rev": t["base_rev"],
                "spec_rev": t["spec_rev"],
                "hidden_spec": t["hidden_spec"],
            }
            for tid, t in tasks.items()
        },
        "rows": rows,
        "summary": summary,
    }
    JSON_OUT.write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(render_report(data), encoding="utf-8")
    return data


def _result(row: dict) -> str:
    if row["status"] == "n/a":
        return "n/a"
    if row["status"] == "grading-failed":
        return "None"
    return f"{row['n_passed']}/{row['n_criteria']}"


def render_report(data: dict) -> str:
    lines = [
        "# `ch` sensitivity report — does the bench see the harness?",
        "",
        "Generated by `docs/bench/adapter/sensitivity.py`; do not edit by hand.",
        f"Repository `HEAD` when generated: `{data['repo_head']}`.",
        "",
        "Each row removes exactly one hunk from a change this repository already accepted, then",
        "grades the result. A hunk's unified-diff positions are relative to the original file, so",
        "the remaining hunks still apply.",
        "",
        "## Summary",
        "",
        "| Task | Gold | Points at stake | Doc hunks losing points | Informative |",
        "| :--- | ---: | ---: | ---: | :--- |",
    ]
    for tid, s in data["summary"].items():
        lines.append(
            f"| `{tid}` | {s['gold']}/{s['n_criteria']} | {s['points_at_stake']} | "
            f"{s['false_positives']} | {'yes' if s['informative'] else '**no**'} |"
        )
    lines += [
        "",
        "- **points at stake** = gold `n_passed` − the worst product-hunk ablation. Zero means the",
        "  task cannot detect a harness improvement.",
        "- **doc hunks losing points** must be 0: prose is not a criterion.",
        "",
        "## Matrix",
        "",
        "| Task | Variant | File | Kind | Result | Failed |",
        "| :--- | :--- | :--- | :--- | ---: | :--- |",
    ]
    for row in data["rows"]:
        kind = "gold" if row["variant"] == "gold" else ("doc" if row["doc"] else "product")
        failed = ", ".join(row.get("failed_titles") or []) or "—"
        if row["status"] == "n/a":
            failed = f"patch did not apply: {row.get('note', '')}"
        elif row["status"] == "grading-failed":
            failed = "grading failed (None)"
        lines.append(
            f"| `{row['task']}` | `{row['variant']}` | `{row['file']}` | {kind} | "
            f"{_result(row)} | {failed} |"
        )
    lines += [
        "",
        "## How to read it",
        "",
        "This measures the instrument on four pinned changes. It says nothing about product",
        "quality, and nothing about whether a particular model would do better with a different",
        "harness — that requires a model-backed sweep (Task 11.3), which stays blocked on",
        "tool-call reliability.",
        "",
    ]
    return "\n".join(lines)


def main() -> int:
    print("building the sensitivity ladder (no model calls)")
    data = build()
    for tid, s in data["summary"].items():
        print(
            f"  {tid:32s} gold={s['gold']}/{s['n_criteria']} "
            f"stake={s['points_at_stake']} false-positives={s['false_positives']} "
            f"informative={s['informative']}"
        )
    print(f"wrote {JSON_OUT}")
    print(f"wrote {REPORT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
