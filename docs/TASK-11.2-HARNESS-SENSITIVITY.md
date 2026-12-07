# Task 11.2 — Does the `ch` bench see the harness? (sensitivity spec)

**Status:** specified, not implemented
**Written:** 2026-12-07 · **Depends on:** Task 11.1 (`820169e`)
**Bench:** `ch` · **Substrate:** `oc` · **Judge:** deterministic · **Model calls:** none
**Numbering note:** development tooling, not a product phase. No product file changes.

---

## 1. The question 11.1 left open

11.1 proved the score is *correct*: the gold change passes, an unrelated change scores low, an
empty rollout is a zero, a broken environment is `None`. It did not prove the score is
**sensitive** — that a difference in harness quality is visible in the number at all.

There are two independent reasons it might not be, and both are cheap to test:

1. **The harness never reached the rollout.** `execute(task_id, harness_dir, run_id)` accepted
   `harness_dir` and then ignored it. Two different harnesses produced byte-identical
   workspaces, so no measurement could distinguish them. This is a defect in 11.1, found while
   designing this task (§3).
2. **The criteria could be coarse.** If every task's score is decided by a single assertion,
   then "one more criterion met" — the only shape a harness improvement can take — is invisible
   or, worse, indistinguishable from noise.

11.2 measures both. It answers one question: **can this bench tell two harnesses apart?**
It does not answer "is harness A better than B", because that needs a model.

## 2. Non-goals

- No model call, no LM Studio, no OpenCode executor, no Vertex.
- No harness improvement and no proposal loop.
- No claim that a harness change *would* raise a model's score. That is Task 11.3, and it stays
  blocked on tool-call reliability.
- No new task, no new spec, no product file, no repository dependency.

## 3. The seam that was missing

Upstream's `workspace_agents_md` install mode means: the harness tree is rendered into the
rollout workspace as `AGENTS.md` plus `.opencode/{skills,agent,plugin}` plus `scripts/`, and the
repository's own `AGENTS.md` is replaced. `benchmarks/jobbench.py` implements exactly that in
`render_opencode_tree()`; 11.1 never called it.

11.2 calls it, with two ClientHub-specific decisions:

| Rendered artifact | Destination | Why |
| :--- | :--- | :--- |
| `AGENTS.md` | replaces `AGENTS.md` at the workspace root | the mode's contract: the harness, not the repo, is authoritative |
| `.opencode/skills/<n>/` | copied whole | skills carry their own `scripts/` |
| `.opencode/agent/<n>.md` | copied | subagents |
| `scripts/<n>.py` | **merged** into the repo's existing `scripts/` | the repo already has `scripts/quantize-recognition-model.py`; the renderer must add, never replace, and never delete a repo file |
| `plugin/*.ts` | `.opencode/plugin/` | empty in the seed harness |

If the renderer produces no `AGENTS.md` (every always-on component empty), the workspace must
have **no** `AGENTS.md` at all — leaving the repository's copy in place would silently hand a
rollout the project's real instructions and make a degraded harness look functional.

Each rollout records `harness_fingerprint` (`core.runmark.fingerprint`), so two rollouts can be
compared without trusting the run id.

## 4. Method

### 4.1 Single-hunk ablation

The gold diff for a task is split into hunks. A unified diff's hunks are positioned against the
**original** file, so deleting one hunk leaves a valid patch: the remaining hunks still apply.
That gives, per task, one variant per hunk with exactly one piece of the accepted change
missing, and nothing else changed.

This measures the instrument's resolution directly:

- a **core hunk** (the behaviour the request describes) must cost at least one criterion;
- a **doc hunk** (`DESIGN.md`, `README.md`) must cost none — otherwise the bench is punishing
  prose and every harness would score the same low value.

Both directions matter. A bench that fails on everything is as uninformative as one that passes
on everything.

### 4.2 Harness install probe

Two harness trees, one rollout each:

- **base** — the generated c1..c8 tree;
- **degraded** — the same tree with the system prompt reduced to one line, no skills, no
  scripts, no subagents.

Assertions: the base workspace has exactly one `AGENTS.md` carrying the mission text, the
`cache-bump` skill, and `scripts/cache_name.py`; the degraded workspace has no skill directory
and an `AGENTS.md` without the mission text; the two fingerprints differ; the developer's
checkout is untouched by both.

This proves the plumbing (the harness is where a model would read it). It does **not** prove
that a model would behave differently — only 11.3 can.

### 4.3 What gets reported

A matrix, one row per variant: `task · variant · n_passed/n_criteria · failed test titles`.
Written to `docs/bench/SENSITIVITY-REPORT.md` by the script, never by hand, plus
`sensitivity.json` next to the manifest for later comparison.

The two numbers that matter per task:

- **points at stake** = gold − (worst core-hunk ablation): how much score a single missing piece
  can cost. If this is 0, the task cannot detect a harness improvement.
- **false-positive count** = doc-hunk ablations that lose points. Must be 0.

## 5. Acceptance tests 9–12

Added to `docs/bench/adapter/acceptance.py`, after the existing eight.

9. **Harness install.** A base rollout has exactly one `AGENTS.md`; it contains a distinctive
   string from `systemprompt.md`; `.opencode/skills/cache-bump/SKILL.md` and
   `scripts/cache_name.py` exist; the repository's own `scripts/quantize-recognition-model.py`
   still exists; `done.json` carries a `harness_fingerprint`.
10. **Degraded harness.** The degraded tree yields no `.opencode/skills`, an `AGENTS.md` without
    the mission text, and a different fingerprint — and the developer's checkout is unchanged.
11. **Sensitivity floor and specificity.** From the measured report: every task has at least one
    hunk ablation that loses at least one criterion, no ablation scores above gold, and no
    doc-only hunk (`DESIGN.md`, `README.md`) loses a criterion. One cell is re-graded live and
    must equal the report, so a stale report cannot pass.
12. **Determinism of an ablation.** The same ablation graded twice returns identical
    `n_passed` and `n_criteria`.

Tests 1–8 must keep passing unchanged; 11.1's numbers are the regression baseline.

## 6. Scope review

- **In:** harness rendering in `clienthub.py`, `harness_fingerprint`, the ablation runner, the
  generated report, acceptance tests 9–12, this spec, a status line in
  `docs/HARNESS2-DEV-LOOP.md`.
- **Out:** any product file, any `tests/` edit, any new dependency, any model call, any change to
  the base harness content (that is what the bench is supposed to measure, not tune).
- **Gate:** `npx playwright test` 73/73; repo diff is `docs/` only; acceptance 1–12 green.

## 7. Risks

| Risk | Assessment | Mitigation |
| :--- | :--- | :--- |
| A hunk ablation does not apply (overlapping hunks) | Low | recorded as `n/a` with the `git apply` message, never silently skipped |
| The matrix takes longer than a gate run | Medium — 28 hunks ≈ 10–15 min | it is a one-off measurement, not part of the gate; acceptance re-grades one cell |
| A task turns out to have no resolution (every ablation ties gold) | **Real, and worth knowing** | that task is reported as uninformative and 11.3 must not use it for harness comparison |
| Rendering `AGENTS.md` changes 11.1's scores | Low | specs do not read `AGENTS.md`; tests 4, 5, 7 are the regression proof |
| Someone reads the matrix as a product-quality number | Medium | the report states it measures the instrument, on four pinned changes |

## 8. Build prompt (next task, one task only)

> Implement Task 11.2. Render the harness into each rollout workspace using upstream's
> `render_opencode_tree` (`AGENTS.md` authoritative, `.opencode/skills|agent|plugin`, helper
> scripts merged into the existing `scripts/`), record `harness_fingerprint`, and write
> `docs/bench/adapter/sensitivity.py` that builds a single-hunk ablation ladder for all four
> tasks and generates `docs/bench/SENSITIVITY-REPORT.md`. Add acceptance tests 9–12 and make
> 1–12 pass in order. Do not call a model, do not change the base harness, do not touch a
> product file, and stop at the first failing test.

---

**Verified against:** `harness2/substrate/opencode.py` (`OPENCODE_SURFACE`,
`workspace_agents_md`), `harness2/benchmarks/jobbench.py` (`render_opencode_tree`,
`compose_agent_body`, `_render_ctx`), `harness2/core/runmark.py` (`fingerprint`) in
`/root/harness2` @ `6868817`; `docs/bench/adapter/clienthub.py` @ `820169e`.
