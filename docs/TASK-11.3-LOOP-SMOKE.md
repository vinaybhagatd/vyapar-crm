# Task 11.3 — the improvement loop, with a scripted proposer

**Status:** accepted 2026-12-08
**Owner:** ClientHubDevAgent
**Depends on:** Task 11.1 (adapter, `ch` bench), Task 11.2 (sensitivity ladder)
**Cost:** zero model calls, zero network, zero new dependency

## Why this task exists

Task 11.2 proved the instrument moves when a product hunk is removed. It did not prove
anything about the loop that is supposed to *produce* harness edits: nothing had ever run
`run_task`, taken the evidence, edited the harness, rolled it out again, and shown the score
move. Without that, "recursive self-improvement" is an assumption, not a wired path.

Task 11.3 runs that path end to end with a scripted proposer instead of a model. It answers
one question only: **does an edit made from evidence reach the next rollout and change what
the bench measures?**

## What the scripted stand-in is, and is not

A model-backed sweep is still blocked (LM Studio is unreachable from WSL and the local 7B
does not return reliable `tool_calls`). So the loop is driven by two scripted stand-ins:

- **Scripted solver** — a patch policy, not a model. It replays an accepted change, but it
  withholds the hunks of any *capability* the installed harness does not document. A hunk no
  capability claims is always applied, so the policy only subtracts where the harness is
  silent.
- **Scripted proposer** — a `Proposer` subclass whose `call()` reads the evidence the loop
  built (`context/rollouts/`, `context/library/`, `context/pool/`), decides which documented
  capability is missing, and writes the fixed lesson for it into `context/harness/`.

The *lesson text* is fixed in a table. The loop still decides **whether** to write it, **in
which form** (always-on rule, skill, or both), and **which task's** evidence justifies it.
That is enough to test the plumbing; it is not evidence that a model would learn. Nobody
should read a green 11.3 as a model result, and the report says so.

### Capability table

| Key | Owns | Cue the harness must carry | Base harness |
| :--- | :--- | :--- | :--- |
| `workspace-tabs` | `index.html` hunks of `ui/10.8` | `role="tablist"` **and** `aria-selected` | absent |
| `cache-bump` | `sw.js` hunks | `CACHE_NAME` | present (`guardrails.md`, `skills/cache-bump`) |

So the scripted solver's base rollout on `ui/10.8-workspace-tabs` bumps the cache but leaves
`index.html` alone: it has no documented tab pattern to follow. That is the gap the loop has
to close from the run's own trajectory.

## Run shape

One `run_domain("ui", ...)` pass, sequential mode (`seq`, the depth recursion), so round 2
starts from round 1's composed harness:

1. `ui/10.8-workspace-tabs`, `k=2`, `seq`, with a domain library.
   - `base1`, `base2` — scripted solver, base harness. Expect a low score.
   - round 1: `inv1` adds the always-on rule, `dom1` adds the skill, `c1` composes both.
   - round 2: the same gaps are still in the base evidence, but `context/harness` already
     documents them, so the proposer must decline to edit. `c2` should equal `c1`.
2. `ui/7.5.1-header`, `k=1`, `seq`, with the same library.
   - No capability owns its `index.html` hunks, so it scores gold from the base harness.
   - Its proposer sees task 1's library entry and adopts the lesson into the harness. This
     is the reflection → library → next-task link; it is checked structurally, not by score.

Grade `base1`, `c1`, `c2` for task 1 and `base1`, `c1` for task 2. Nothing else is graded.

## Result (2026-12-08, `09c87da`)

`docs/bench/LOOP-REPORT.md` is generated from `/root/harness2-clienthub/loop.json`:

| Rollout | Score | Gaps recorded | What it shows |
| :--- | ---: | :--- | :--- |
| `ui/10.8` base | 7/11 | `workspace-tabs` | the harness is silent, so the solver leaves `index.html` alone |
| `ui/10.8` round 1 | 11/11 | — | the proposer read the gap and documented the pattern |
| `ui/10.8` round 2 | 11/11 | — | the harness already documents it; the proposer declines to re-edit |
| `ui/7.5.1` base | 9/9 | — | no withheld capability for this task |
| `ui/7.5.1` round 1 | 9/9 | — | task 1's library entry reached this harness; score unchanged |

Round 2 keeps `c1`'s harness fingerprint, so the second pass is idempotent. The carry
task's harness fingerprint after round 1 equals the task-1 final, which is the same lesson
re-applied from the library, not from that task's evidence.

The 7/11 base is worth reading carefully: dropping the whole `index.html` section is less
damaging than some single-hunk ablations (which can leave unclosed markup), so the ladder's
worst cell is not the same as the loop's base. The comparison that matters here is within
one policy, not across the two measurements.

## Acceptance outcomes

Tests 1–12 unchanged. New:

| # | Detail |
| :--- | :--- |
| 13 | `ui/10.8` 7/11 → 11/11 → 11/11; harness fingerprint moved |
| 14 | base recorded the gap and withheld `index.html`; round 1 applied it; the cue is in the installed `AGENTS.md` |
| 15 | task-1 library entry present; the cue is absent from the carry base and present after round 1; stage notes cite the library |
| 16 | `c1` graded twice with the same numbers; the proposer reproduced the same harness hash; `git status` unchanged after the loop |

## Limits

The lesson text, the cue, and the capability table are authored, not learned. A green run
says the loop wires evidence to an edit to a rollout to a score; it does not say a model
would write the same edit. The model-backed sweep remains a separate, blocked decision.

## Acceptance tests

| # | Test | Pass condition |
| :--- | :--- | :--- |
| 13 | the loop improves | task 1: base `n_passed` < `c1` `n_passed`; `c2` ≥ `c1`; all three share `n_criteria` where the report compares them; final fingerprint ≠ base |
| 14 | the edit moved it | `base1` records the `workspace-tabs` gap and its diff has no `index.html`; `c1`'s diff has `index.html`; `c1`'s `done.json` records the final harness fingerprint |
| 15 | the library carries it | task 1 has a library entry; task 2's final harness contains the lesson and its base harness does not; task 2's stage notes cite the library |
| 16 | determinism and isolation | re-grading `c1` returns the same `n_passed`; re-running the proposer on the recorded evidence reproduces the same harness hash; repo `git status --porcelain` unchanged |

## Non-goals

- No model, no judge model, no network.
- No product file, no `tests/` edit, no new task, no new dependency.
- No change to the recorded matrix in `docs/bench/SENSITIVITY-REPORT.md`; 11.3 adds its own
  `docs/bench/LOOP-REPORT.md`.
- No claim about what a real model would do. The blocked model sweep stays blocked.

## Files

- `docs/bench/adapter/loop.py` — solver policy, proposer, run, report.
- `docs/bench/adapter/clienthub.py` — a `planner` seam in `execute()`; additive only.
- `docs/bench/adapter/acceptance.py` — tests 13–16.
- `docs/bench/LOOP-REPORT.md` — generated by `loop.py`, never edited by hand.
- `docs/bench/install.ps1`, `docs/bench/README.md`, `docs/HARNESS2-DEV-LOOP.md` — copy and
  runbook.

## Stop rule

If any acceptance test fails, stop and report. The ladder and the 73-test Playwright gate
must stay green; a red gate is a product regression, not a 11.3 result.
