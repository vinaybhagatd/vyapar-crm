#!/usr/bin/env python3
"""Resolve the `ch` task manifest from git history and extract the withheld specs.

`base_rev` is derived, never typed: it is the parent of the commit that introduced the
acceptance spec. The spec version used for grading is the one from that same commit, because
later tasks legitimately change pinned literals (CACHE_NAME) inside those specs.

Outputs:
  manifest.json                     tasks + regression subset + leak probes
  specs/<slug>/*.spec.js            hidden + regression specs, extracted at spec_rev
  sources/<slug>/prompt.md          what to build (no criteria)
  sources/<slug>/meta.json          provenance
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path("/root/harness2-clienthub")
REPO = Path("/mnt/c/Users/LMTest/promotional/WhatsApp Marketing and Automation Suite")

TASKS = (
    {
        "id": "ui/10.8-workspace-tabs",
        "hidden_spec": "tests/phase10.task10.8.workspace-tabs.spec.js",
        "prompt": "10.8-workspace-tabs.md",
    },
    {
        "id": "infra/10.7-subpath-portability",
        "hidden_spec": "tests/phase10.task10.7.subpath-portability.spec.js",
        "prompt": "10.7-subpath-portability.md",
    },
    {
        "id": "ui/7.5.1-header",
        "hidden_spec": "tests/phase7.task7.5.1.header-modernization.spec.js",
        "prompt": "7.5.1-header.md",
    },
    {
        "id": "ocr/10.9-init-budgets",
        "hidden_spec": "tests/phase10.task10.9.ocr-init-budgets.spec.js",
        "prompt": "10.9-init-budgets.md",
    },
)

REGRESSION = (
    "tests/phase6.task6.4.crm-ui-wiring.spec.js",
    "tests/phase7.task7.1.whatsapp-ui-outreach.spec.js",
    "tests/phase9.mobile-pwa.spec.js",
)


def git(repo: Path, *args: str) -> str:
    """git over a Windows mount, as root: safe.directory is passed per call."""
    return subprocess.check_output(
        ["git", "-c", "safe.directory=*", "-C", str(repo), *args], text=True
    ).strip()


def spec_rev(repo: Path, path: str) -> str:
    out = git(repo, "log", "-1", "--diff-filter=A", "--format=%H", "--", path)
    if not out:
        raise SystemExit(f"no commit introduces {path}")
    return out


def first_test_title(text: str) -> str:
    for pattern in (r"test\('([^']{10,})'", r'test\("([^"]{10,})"'):
        m = re.search(pattern, text)
        if m:
            return m.group(1)
    raise SystemExit("cannot find a test title to use as a leak probe")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--root", type=Path, default=ROOT)
    ap.add_argument("--repo", type=Path, default=REPO)
    args = ap.parse_args()
    root, repo = args.root, args.repo
    prompts_src = Path(__file__).resolve().parent / "prompts"

    tasks = []
    for task in TASKS:
        rev = spec_rev(repo, task["hidden_spec"])
        base = git(repo, "rev-parse", f"{rev}^")
        slug = task["id"].replace("/", "__")
        spec_text = git(repo, "show", f"{rev}:{task['hidden_spec']}")

        spec_dir = root / "specs" / slug
        spec_dir.mkdir(parents=True, exist_ok=True)
        for old in spec_dir.glob("*.spec.js"):
            old.unlink()
        (spec_dir / Path(task["hidden_spec"]).name).write_text(
            spec_text + "\n", encoding="utf-8"
        )

        for reg in REGRESSION:
            try:
                text = git(repo, "show", f"{rev}:{reg}")
            except subprocess.CalledProcessError:
                print(f"  ! {reg} absent at {rev[:8]}, skipping", file=sys.stderr)
                continue
            (spec_dir / Path(reg).name).write_text(text + "\n", encoding="utf-8")

        src_dir = root / "sources" / slug
        src_dir.mkdir(parents=True, exist_ok=True)
        prompt_file = prompts_src / task["prompt"]
        if not prompt_file.is_file():
            raise SystemExit(f"missing prompt {prompt_file}")
        (src_dir / "prompt.md").write_text(
            prompt_file.read_text(encoding="utf-8").strip() + "\n", encoding="utf-8"
        )
        (src_dir / "meta.json").write_text(
            json.dumps(
                {
                    "task": task["id"],
                    "base_rev": base,
                    "spec_rev": rev,
                    "hidden_spec": task["hidden_spec"],
                },
                indent=1,
            ),
            encoding="utf-8",
        )

        tasks.append(
            {
                "id": task["id"],
                "domain": task["id"].split("/", 1)[0],
                "base_rev": base,
                "spec_rev": rev,
                "hidden_spec": task["hidden_spec"],
                "leak_probe": first_test_title(spec_text),
            }
        )
        print(f"  {task['id']:34s} base {base[:8]}  spec {rev[:8]}")

    manifest = {
        "bench": "ch",
        "root": str(root),
        "repo": str(repo),
        "regression": list(REGRESSION),
        "removed_in_workspace": [
            "tests/phase10.task10.1.ocr-model-wiring.spec.js",
            "tests/phase10.task10.5.ocr-accuracy-breadth.spec.js",
        ],
        "tasks": tasks,
        "note": (
            "Replay tasks: base_rev is the parent of the commit that introduced the spec. "
            "The hidden spec and the regression subset are injected at grading time only."
        ),
    }
    (root / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")
    print(f"wrote {root / 'manifest.json'} with {len(tasks)} tasks")
    return 0


if __name__ == "__main__":
    sys.exit(main())
