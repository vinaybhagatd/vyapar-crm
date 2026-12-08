#!/usr/bin/env python3
"""Deterministic building blocks for the sensitivity ladder (Task 11.2).

A unified diff's hunks are positioned against the *original* file, so deleting one hunk
leaves a valid patch: the remaining hunks still apply, and the workspace differs from the
gold state in exactly one place. That is the whole idea behind the ablation matrix.

Nothing here grades or runs a rollout; `sensitivity.py` does that. Keeping the pure
diff/transform helpers separate makes them cheap to unit-check and impossible to confuse
with a measurement.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import tempfile
from pathlib import Path

GIT = ["git", "-c", "safe.directory=*"]


def _git(repo: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(
        [*GIT, "-C", str(repo), *args], capture_output=True, text=True, check=check
    )


def diff_patch(
    repo: Path, task: dict, dest: Path, *, exclude: tuple[str, ...] = ("tests", "docs")
) -> Path:
    """The change under test: everything between `base_rev` and `spec_rev` but `exclude`.

    Tests are excluded because they are the criteria, not the change. The `docs/` directory
    is excluded because it is narrative; root-level `DESIGN.md` and `README.md` stay, so a
    doc hunk can be shown to cost nothing without inflating the ladder with prose.
    """
    args = [
        *GIT,
        "-C",
        str(repo),
        "diff",
        task["base_rev"],
        task["spec_rev"],
        "--",
        ".",
    ]
    args.extend(f":(exclude){e}" for e in exclude)
    out = subprocess.run(args, capture_output=True, text=True)
    if out.returncode != 0 or not out.stdout.strip():
        raise SystemExit(f"no diff for {task['id']}: {out.stderr.strip()}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(out.stdout, encoding="utf-8")
    return dest


def trivial_patch(repo: Path, task: dict, dest: Path) -> Path:
    """A change that touches a real file but addresses none of the request."""
    scratch = Path(tempfile.mkdtemp(prefix="ch-trivial-"))
    try:
        text = _git(repo, "show", f"{task['base_rev']}:index.html").stdout
        target = scratch / "index.html"
        target.write_text(text, encoding="utf-8")
        g = [*GIT, "-c", "user.email=ch@local", "-c", "user.name=ch", "-C", str(scratch)]
        subprocess.run([*g, "init", "-q"], check=True)
        subprocess.run([*g, "add", target.name], check=True)
        subprocess.run([*g, "commit", "-qm", "base"], check=True)
        with target.open("a", encoding="utf-8") as fh:
            fh.write("\n<!-- unrelated comment added by the broken rollout -->\n")
        subprocess.run([*g, "commit", "-qam", "broken"], check=True)
        out = subprocess.run([*g, "diff", "HEAD~1", "HEAD"], capture_output=True, text=True)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(out.stdout, encoding="utf-8")
        return dest
    finally:
        shutil.rmtree(scratch, ignore_errors=True)


def split_diff(text: str) -> list[tuple[list[str], list[list[str]]]]:
    """[(file header lines, [hunk lines...])] in patch order."""
    lines = text.splitlines(keepends=True)
    sections: list[tuple[list[str], list[list[str]]]] = []
    head: list[str] | None = None
    hunks: list[list[str]] = []
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith("diff --git "):
            if head is not None:
                sections.append((head, hunks))
            head, hunks = [line], []
            i += 1
            while (
                i < len(lines)
                and not lines[i].startswith("@@ ")
                and not lines[i].startswith("diff --git ")
            ):
                head.append(lines[i])
                i += 1
            continue
        if head is not None and line.startswith("@@ "):
            hunk = [line]
            i += 1
            while (
                i < len(lines)
                and not lines[i].startswith("@@ ")
                and not lines[i].startswith("diff --git ")
            ):
                hunk.append(lines[i])
                i += 1
            hunks.append(hunk)
            continue
        i += 1
    if head is not None:
        sections.append((head, hunks))
    return sections


def section_file(head: list[str]) -> str:
    for line in head:
        if line.startswith("+++ b/"):
            return line[len("+++ b/") :].strip()
    return "(unknown)"


def hunk_index(text: str) -> list[tuple[int, str, int]]:
    """[(global 0-based index, file, 1-based index within that file)] for every hunk."""
    out: list[tuple[int, str, int]] = []
    n = 0
    for head, hunks in split_diff(text):
        name = section_file(head)
        for k, _ in enumerate(hunks, 1):
            out.append((n, name, k))
            n += 1
    return out


def ablate(text: str, index: int) -> str:
    """The same patch with hunk `index` (global, 0-based) removed."""
    out: list[str] = []
    n = 0
    for head, hunks in split_diff(text):
        kept: list[list[str]] = []
        for hunk in hunks:
            if n == index:
                n += 1
                continue
            kept.append(hunk)
            n += 1
        if kept:  # a file whose every hunk was removed drops out entirely
            out.extend(head)
            for hunk in kept:
                out.extend(hunk)
    return "".join(out)


def is_doc(path: str) -> bool:
    return path.lower().endswith((".md", ".txt", ".rst"))


def degraded_tree(base: Path, dest: Path) -> Path:
    """A harness that keeps the prose but loses the mission, skills, scripts and subagents.

    Used to prove the install path is live: the same rollout run against this tree must not
    carry the mission line, must have no skill directory, and must fingerprint differently.
    """
    if dest.exists():
        shutil.rmtree(dest)
    dest.mkdir(parents=True)
    for rel in ("guardrails.md", "LongTermMEMORY.md", "tool_descriptions/tool_guidance.md"):
        src = Path(base) / rel
        if src.is_file():
            (dest / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dest / rel)
    (dest / "systemprompt.md").write_text(
        "# Assistant\n\nYou are a coding assistant. Make the requested change.\n",
        encoding="utf-8",
    )
    return dest
