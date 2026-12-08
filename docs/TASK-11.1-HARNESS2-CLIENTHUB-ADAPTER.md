# Task 11.1 — ClientHub task adapter for Harness² (design spec)

**Status:** implemented and accepted 2026-12-07 — acceptance tests 1–8 pass
**Written:** 2026-12-07, against `google-research/harness2` @ `6868817`
**Bench name:** `ch` (CLIENTHUB) · **Substrate:** `oc` (OpenCode) · **Judge:** deterministic
**Runbook:** `docs/bench/README.md` · **Installer:** `docs/bench/install.ps1`
**Numbering note:** `11.1` is a *development-tooling* task, not a product phase. No product
behaviour changes. If the roadmap keeps Phase 10 as the last product phase, this can be
renumbered without touching the design.

**Measured on implementation** (2026-12-07, WSL2 `rea-noble`, Playwright 1.65.1):

| # | Check | Result |
| :-- | :--- | :--- |
| 1 | dry run, four tasks, no model calls | exit 0, 0.1 s |
| 2 | leak check | hidden spec absent, 0 probe hits, heavy specs removed, 19 sibling specs kept |
| 3 | base harness valid | 5 848 / 24 000 always-on chars, 9 files, no disallowed paths (at `820169e`; `0634943` re-distils to 6 121 — see Task 11.2) |
| 4 | unrelated edit scores low | 6/8, `playwright+node-check` |
| 5 | empty rollout is a zero | 0/8 |
| 6 | broken environment is `None` | `None` |
| 7 | gold patch on all four tasks | 11/11, 9/9, 9/9, 13/13 |
| 8 | determinism, no repo side effects | 9/9 twice, `git status` identical |

Three things the implementation learned that this spec got wrong, now corrected in place:
the installer is PowerShell (`install.ps1`, per project policy); the adapter sources must be
tracked under `docs/bench/adapter/` or a fresh clone cannot reproduce the bench; and
`git archive` leaves the `.onnx` models as 130-byte LFS pointers, so they are copied from the
checkout — otherwise the OCR budget spec fails for reasons unrelated to the change.

---

## 1. Purpose

Harness² keeps model weights fixed and optimises the **harness** around them — system prompt,
guardrails, memory, tool guidance, subagents, skills, scripts, plugins — using contrastive
Propose–Probe–Compose with **no ground-truth feedback during refinement**.

For ClientHub the question worth answering is narrow and measurable:

> Does a refined harness let a **local** model reproduce an already-accepted ClientHub task
> (code + spec green) with fewer failed attempts than today's `AGENTS.md` + `docs/` harness?

The deliverable of the effort is that measurement plus the adapter that produces it. It is **not**
new product code, and it must not change any shipped file.

## 2. Non-goals

- No Vertex AI, `gcloud`, Docker, Pandoc or HuggingFace data. Nothing leaves this machine.
- No change to `index.html`, `ocr.worker.js`, `sw.js`, `manifest.json`, `crm-*.js`,
  `tests/**`, or `CACHE_NAME`. The 73-test gate must stay 73/73 throughout.
- No new runtime dependency in the repository. Adapter code lives **outside** the repo (§10).
- No committing of `runs/` output. Refinement artifacts stay in WSL.
- No publishing of the ClientHub "benchmark" as a product artefact.

## 3. The seam, verified against the clone

Everything below was read from `/root/harness2`, not assumed from the README.

| Fact | Source |
| :--- | :--- |
| `BenchmarkAdapter` protocol: `spec`, `substrate`, `tasks`, `domain_of`, `task_prompt`, `task_files`, `execute`, `delivered`, `trajectory`, `deliverable_files`, `deliverable_text`, `base_harness`, `validate_tree`, `score` | `core/spec.py:200-250` |
| `BenchSpec` fields: `name`, `runs_root`, `install_mode`, `prompts`, `channels`, `domain_word`, `leak_globs`, `allow_subagents`, `reserved_scripts`, `proposer_deliverables`, `state_deliverable`, `obs_trunc` | `core/spec.py:112-155` |
| `obs_trunc` must be ≥ 10 000; `channels` must define `proposer` **and** `selector`; `reserved_scripts` are bare `.py` basenames | `core/spec.py:141-155` |
| `BenchPrompts` **rejects** the words `benchmark`, `evaluation`, `grader`, `rubric`, `score` in six visible fields — harness text must describe the work, never its measurement | `core/spec.py:82-105` |
| `score()` returns `dict | None`; `None` means *judge failed*, is never cached as a zero, and is excluded from the denominator; a score needs `n_criteria > 0` | `core/judge.py:30-36`, `benchmarks/jobbench.py:597-624` |
| Consumed score keys: `n_passed`, `n_criteria`, `all_pass`, `metric` (+ free-form extras) | `benchmarks/jobbench.py:610-624` |
| `install_mode` ∈ `workspace_agents_md | home_dir_jinja | workspace_config | codex_root`; OpenCode uses `workspace_agents_md` | `core/spec.py:107`, `benchmarks/jobbench.py:497` |
| OpenCode surface `always_on` = `systemprompt.md`, `guardrails.md`, `LongTermMEMORY.md`, `tool_descriptions/tool_guidance.md`, capped at **24 000 chars** | `substrate/opencode.py:43-52` |
| Editable shapes: `skills/<name>/SKILL.md`, `sub_agents/<name>/AGENT.md`, `scripts/[a-z0-9_]*.py`, `plugin/<name>.ts` | `core/tree.py:63-75` |
| Renderer writes AGENTS.md **fresh** into a render dir (not appended to the repo's own) | `benchmarks/jobbench.py:457-494` |
| The OpenCode executor is a pinned checkout run through Bun — there is no `opencode` binary in the contract | `substrate/opencode.py:235-260`, `:310-322` |
| Bench registration is a hard-coded tuple + dispatch, not a plugin hook | `cli/_common.py:45-67`, `:97-108` |
| `preflight.check()` hard-codes `{"jb":…, "lab":…, "wb":…}` and `KeyError`s on any other name | `preflight.py:52-55` |
| `validate_models(judge=True)` demands a `HARNESS2_JUDGE_MODEL` string; a `deterministic` token satisfies the *presence* check | `config.py:182-190` |
| `--dry-run` touches no Proposer, no substrate, no model setting | `cli/run_sweep.py:20-24` |
| `provider_keys()` returns `()` for an unknown provider prefix, so `lmstudio/…` passes with no credentials | `config.py:245-247` |

Two consequences shape the whole design: **grading must be `None`-safe and numerator/denominator
shaped**, and **harness text must never mention tests, rubrics or scores** — which for this repo
is a real constraint, because `AGENTS.md` is *about* protecting tests.

## 4. Registration is a patch, not a plugin

Upstream exposes no registration seam. A `ch` bench therefore ships as one tracked patch applied
to the pinned clone:

| File | Change | Why |
| :--- | :--- | :--- |
| `harness2/cli/_common.py` | `BENCHES` += `"ch"`; `make_adapter` branch importing `benchmarks.clienthub.ClientHubAdapter` | dispatch |
| `harness2/cli/{run_sweep,judge,report,setup,check}.py` | `--bench` choices += `"ch"` | argparse rejects otherwise |
| `harness2/preflight.py` | dependency map gains `"ch": "clienthub"`; `ch` branch probes `node`, `npx playwright --version`, the browser cache, and skips `gcloud`/Docker | otherwise `KeyError` |
| `harness2/config.py` | `DEPENDENCY_PINS`/`ORIGINS` += the ClientHub checkout pin | reproducibility |

Rejected alternative: reuse `--bench jb` and swap the adapter. It makes every report claim
JobBench, collides with `preflight`'s dependency map, and defeats reproducibility.

The patch lives at `docs/bench/clienthub-adapter.patch` (repo, text only) and is applied by
`docs/bench/install.sh`. Re-applying after `git pull` in the clone is expected; the patch must
fail loudly rather than drift silently.

## 5. Task model: replay tasks

A ClientHub task is a **replay of work the repository already accepted**, so the acceptance
criteria are real and already written.

```text
task_id      <domain>/<short-name>        ui/10.8-workspace-tabs
domain       ocr | crm | whatsapp | ui | infra
base_rev     commit immediately before the original implementation commit
task_prompt  distilled from docs/TASK-*.md: what to build, constraints, definition of done
hidden       the task's own tests/*.spec.js — deleted from the rollout workspace, listed in leak_globs
deliverable  the worktree diff, with the hidden spec green
```

`base_rev` is **resolved, never hard-coded**:
`git log -1 --diff-filter=A --format=%H -- tests/<spec>` gives the commit that introduced the
spec; the implementation commit is the next one that touches the product files;
`base_rev = git rev-parse <impl>^`. Verified example: the tabs work is `c057135`, so its
`base_rev` is `c487c6a`.

If the grading spec already exists at `base_rev` (it does for 10.9, whose spec was written in the
docs commit), the adapter **deletes it** from the workspace and asserts its absence before the
agent starts. A visible acceptance spec turns the task into transcription.

### 5.1 Seed set (four tasks, all DOM/CSS/constants — no ONNX, no Python)

| domain | task | original work | hidden spec | why this one |
| :--- | :--- | :--- | :--- | :--- |
| `ui` | `ui/10.8-workspace-tabs` | tabs over three panels, phone single-panel | `tests/phase10.task10.8.workspace-tabs.spec.js` | ARIA + viewport + 44 px; fully deterministic |
| `infra` | `infra/10.7-subpath-portability` | 14 root-absolute asset refs → relative | `tests/phase10.task10.7.subpath-portability.spec.js` | mechanical, self-serving server, zero model |
| `ui` | `ui/7.5.1-header` | dark slate header inside existing `<main>` | `tests/phase7.task7.5.1.header-modernization.spec.js` | fast; pins the no-`<style>` guard |
| `ocr` | `ocr/10.9-init-budgets` | 180 s / 300 s budgets + `INIT_PROGRESS` | `tests/phase10.task10.9.ocr-init-budgets.spec.js` | constants + SW + one UI hint |

Deliberately excluded: `10.1` and `10.5` (real ONNX sessions, 42 MB of LFS models, ~90 s each,
and they are the two flaky-under-load specs).

## 6. Grading: deterministic, no judge model

`score(run_dir, task_id)` executes, inside the rollout worktree:

```text
npx playwright test --reporter=json --workers=2 <hidden spec> <regression subset>
```

- `n_criteria` = tests collected plus changed `.js` files; `n_passed` = tests passed plus files
  that pass `node --check`; `all_pass` = both equal and > 0;
  `metric = "playwright+node-check"`; extras `duration_ms`, `failed_titles[]`, `syntax{}`.
- The **regression subset** is fixed and small — `phase6.task6.4`, `phase7.task7.1`,
  `phase9.mobile-pwa` — so collateral damage is visible without paying for the whole gate.
- A rollout with **no diff** scores `0 / n_criteria`, not `None` (`--list` supplies the
  denominator), and `delivered()` reports "the rollout ran", not "the model changed something",
  so an empty diff stays in the denominator. `None` is reserved for "grading itself failed"
  (missing browser, missing shared library, unparsable report), which must never be cached as a
  zero. The browser binary is probed before any spec runs, because a broken environment and a
  broken change both look like "all tests failed" in the report.
- `HARNESS2_JUDGE_MODEL=deterministic` satisfies the presence check; cost is `0`.
- Every changed `.js` also passes `node --check` as an extra criterion (the repo's own rule,
  and it catches the class of error a model makes most often here).

**Measured budget** (Windows host, this repo): full gate 73 tests in 1.5 min. A four-spec subset
is ~45 s. At `k=1` (R = 4 rollouts) that is ~3 min of grading per task.

No server is shared, verified across the 26 specs: the 15 that open a page each start their own
`http.createServer` on an ephemeral port, and the remaining 11 are module-level specs that never
call `page.goto` and need no server at all. No spec references port 3000, so
`playwright.config.js`'s `webServer` block is vestigial during grading, `reuseExistingServer:
true` is inert, and parallel rollouts cannot collide on a port.

## 7. Harness surface: what gets improved

`install_mode="workspace_agents_md"`; the renderer writes a fresh `AGENTS.md`, so in the rollout
workspace the harness — not the repo's own `AGENTS.md` — is authoritative. The adapter asserts
exactly one `AGENTS.md` exists in the workspace.

| c | File | ClientHub content | Budget |
| :--- | :--- | :--- | :--- |
| c1 | `systemprompt.md` | mission, local-first constraints, golden workflow order | ≤ 4 000 |
| c2 | `guardrails.md` | no future tasks; preserve passing tests; no `<style>`; relative asset paths; `CACHE_NAME` bump rule; `node --check` only on `.js` | ≤ 6 000 |
| c3 | `LongTermMEMORY.md` | **distillation** of `docs/CLIENTHUB-PROJECT-CONTEXT.md` + `docs/LESSONS-LEARNED.md` — cache name, measured facts, known traps | ≤ 8 000 |
| c4 | `tool_descriptions/tool_guidance.md` | how to run one spec, how to read `test-results/.last-run.json`, `git status` discipline | ≤ 4 000 |
| c5 | `sub_agents/<name>/AGENT.md` | `spec-auditor` (reads the failing assertion only), `playwright-debugger` | on demand |
| c6 | `skills/<name>/SKILL.md` | `ocr-pipeline`, `crm-schema`, `cache-bump`, `subpath-safety` | on demand |
| c7 | `scripts/<name>.py` | `check_assets.py` (root-absolute refs), `cache_name.py` (reports `CACHE_NAME` vs precached files) | on demand |
| c8 | `plugin/<name>.ts` | `guard-writes.ts` — deny writes under `tests/` and to `.onnx`; the only lever the model cannot skip | on demand |

**The seed tree ships a deliberately small subset**: c1–c4 full, two skills (`cache-bump`,
`ocr-pipeline`), one subagent (`spec-auditor`), two scripts (`check_assets.py`,
`cache_name.py`) and no plugin. The rest of the table is a menu of levers, not a checklist —
the improver is supposed to discover which ones earn their always-on cost, and a seed harness
that already contains every lever gives it nothing to find. The plugin lever is left out
because it needs an OpenCode plugin-load test that does not exist yet; adding it blind could
break every rollout in a way the score would blame on the model.

**The 24 000-char always-on cap is the binding constraint**, because `CLIENTHUB-PROJECT-CONTEXT.md`
alone is ~1 100 lines. The base harness is therefore *generated* by `build_base_harness.py`, which
distils by section and fails if the sum exceeds the cap. Duplicating the docs verbatim is not an
option; neither is letting the harness drift from them, hence generation with a provenance header
(source file + commit) in each distilled file. The distiller reads each source with
`git show HEAD:<path>` rather than the working tree, so the commit named in that header is the
commit the content came from, and two machines at the same revision start from an identical
tree.

## 8. Isolation and environment

```text
/root/harness2-clienthub/
  adapter/clienthub.py        BenchmarkAdapter implementation
  adapter/grade.py            Playwright runner -> score dict, None-safe
  manifest.json               the four tasks: id, domain, base_rev, spec_rev, hidden spec
  specs/<task>/               hidden spec + regression subset, extracted at spec_rev
  sources/<task>/             prompt.md + meta.json (provenance)
  base/                       c1..c8 starting tree (generated)
  template/                   node_modules + Playwright chromium, built once
  runs/rollouts/<run_id>/     one rollout: git archive of base_rev, extracted
```

- Workspace comes from `git archive <base_rev>` → tar into `work/<run_id>`; no `.git`, no
  `worktree` bookkeeping, no interference with the developer's checkout.
- `node_modules` and the Playwright browser are installed **once** in `template/` and symlinked
  into each workspace (`@playwright/test` 1.65.1, chromium only, `install --with-deps` so
  Chromium's shared libraries exist — a missing `libatk` otherwise looks like "all tests
  failed").
- `models/*.onnx` are LFS pointers in a fresh archive. They are **copied** from the developer's
  checkout into each workspace (never linked: a rollout must not be able to modify the working
  tree), because the OCR budget spec measures the real detector and recogniser payload and the
  worker drops into fallback mode when it cannot read the graph. The two heavy OCR specs stay
  excluded: they need accuracy fixtures, not just the models.
- Each rollout gets `config.scrub_env()` (all provider/host tokens removed), `CI=1`, a private
  `HOME`, and `TMPDIR` under its own run dir.
- Total disk: template ~900 MB (node_modules + browsers) + ~15 MB per rollout, ~170 MB for the
  one OCR rollout that needs the three model files.

## 9. What the improver may see

`sources/<task>/` = the task's distilled prompt, the repo tree at `base_rev` **minus** `tests/`
and minus the hidden spec. `candidates/` = probe outputs. No score, no rubric, no spec text ever
enters the improver context — matching upstream's `BenchSpec`/`BenchPrompts` contract, where the
rubric words are rejected outright.

## 10. Deliverables of the implementation task

**Outside the repo (WSL, not committed):**

| Path | Content |
| :--- | :--- |
| `/root/harness2-clienthub/adapter/clienthub.py` | `ClientHubAdapter` + `clienthub_prompts()` |
| `/root/harness2-clienthub/adapter/grade.py` | deterministic Playwright grader |
| `/root/harness2-clienthub/manifest.json` | four seed tasks, resolved from git history |
| `/root/harness2-clienthub/base/` | generated c1..c8 base harness |
| `/root/harness2-clienthub/build_base_harness.py` | doc → harness distiller with the 24 k check |
| `/root/harness2-clienthub/template/` | grading template: `node_modules` + Chromium |

**Inside the repo (docs only):**

| Path | Content |
| :--- | :--- |
| `docs/TASK-11.1-HARNESS2-CLIENTHUB-ADAPTER.md` | this spec |
| `docs/HARNESS2-DEV-LOOP.md` | already written; gains a "Status: adapter implemented" line |
| `docs/bench/clienthub-adapter.patch` | the upstream patch (§4) |
| `docs/bench/adapter/*.py` | adapter, grader, manifest resolver, base-harness generator, acceptance tests |
| `docs/bench/adapter/prompts/*.md` | the four task prompts, one per seed task |
| `docs/bench/install.ps1` | applies the patch, builds the template, resolves the manifest |
| `docs/bench/README.md` | the runbook: install, dry-run, one task, teardown |

The installer is PowerShell, not shell: the project policy added mid-task prefers `.ps1` with
full paths and no nested quoting. The adapter sources live in the repository because a fresh
clone must be able to reproduce the bench; they are documentation of the bench, not product
code, and the patch alone cannot carry them (they are new files, not edits to existing ones).

No product file is modified. The only repo-side risk is prose drift in `docs/`, which the
release checklist already covers.

## 11. Acceptance tests for the adapter itself

Each is runnable and deterministic; all eight must pass before any refinement run is called real.

1. **Dry run, no models.** `harness2 --bench ch --k 1 --mode parallel --max-tasks 4 --dry-run`
   prints all four `(domain, task)` pairs and both namespaces, and makes no network call.
2. **Leak check.** After staging, the hidden spec is absent from the workspace, its
   distinctive assertion strings appear nowhere in it, and the two heavy OCR specs are gone.
   Sibling specs that predate the task stay: the agent is expected to run the suite, and they
   are not criteria for the request.
3. **Base harness is valid.** `validate_tree(base)` accepts it; the four always-on files sum to
   ≤ 24 000 chars; every `skill`/`subagent`/`script`/`plugin` path matches `core/tree.py`'s
   regexes; `reserved_scripts` are bare basenames.
4. **Broken patch scores low, not `None`.** Replaying `ui/7.5.1-header` with an unrelated
   edit yields `n_passed < n_criteria` and `metric == "playwright+node-check"`.
5. **Empty rollout is a zero.** A rollout that produces no diff returns
   `n_passed == 0` with `n_criteria > 0` — never `None`.
6. **Grading failure is `None`.** With the Playwright browser cache removed, `score()` returns
   `None` and the run is excluded from the denominator. The grader probes the browser binary
   before it runs any spec, because a missing shared library also produces "all tests failed".
7. **Gold patch passes.** Applying the original implementation commit's product-file diff to the
   workspace makes the hidden spec and the regression subset fully green, on all four tasks.
8. **Determinism and non-interference.** Two consecutive gradings of the same worktree return
   identical `n_passed`; and `git status` in the developer's ClientHub checkout is byte-identical
   before and after the whole adapter run.

## 12. Scope review

- **In:** adapter, patch, manifests, base-harness generator, runbook, this spec.
- **Out:** any product file; any `tests/` edit; `sw.js`/`CACHE_NAME`; a new npm or pip dependency
  inside the repo; Vertex/Docker; committing `runs/`.
- **Gate:** `npx playwright test` must remain 73/73 after the task, and the diff must contain only
  `docs/` paths plus the two untracked adapter directories that live outside the repo.

## 13. Risks and open questions

| Risk | Assessment | Mitigation |
| :--- | :--- | :--- |
| Local 7B lacks reliable `tool_calls` (per `opencode.jsonc`) | **High** — the executor is a tool loop | Grade the *base harness* first with a scripted proposer; a model-backed run is a separate decision |
| Upstream patch drift | Medium | Pin `6868817`; patch fails loudly; re-verify §3 on upgrade |
| Distilled c3 memory drifts from `docs/` | Medium | Generation carries a source-commit header; regenerate per release |
| Replaying a task whose spec is visible at `base_rev` | Low | Removal + assertion is acceptance test 2 |
| Grading cost at `k>1` | Low | ~45 s/subset; four tasks × 4 rollouts ≈ 12 min per `k` step |
| Someone reads the four replay scores as a product quality metric | Medium | They measure *harness* behaviour on a pinned model, not ClientHub correctness — state it in every report |

Open questions for the implementer: which OpenCode model id to target
(`lmstudio/qwen2.5-coder-7b-instruct` vs `1.5b`), and whether `allow_subagents` should start
`False` to keep the first sweep cheap.

## 14. Build prompt (next task, one task only)

> Implement Task 11.1. Create `/root/harness2-clienthub/` with `clienthub.py`, `grade.py`,
> `manifest.json`, `build_base_harness.py` and a generated `base/`; write
> `docs/bench/clienthub-adapter.patch`, `docs/bench/install.sh` and `docs/bench/README.md`; then
> make acceptance tests 1–8 pass in order, reporting the measured numbers for 4, 5, 7 and 8.
> Do not modify any ClientHub product file, do not add a repo dependency, do not run a
> model-backed sweep, and stop at the first failing acceptance test.

---

**Verified against:** `core/spec.py`, `core/judge.py`, `core/tree.py`, `cli/_common.py`,
`cli/run_sweep.py`, `preflight.py`, `config.py`, `benchmarks/jobbench.py`,
`substrate/opencode.py` in `/root/harness2` @ `6868817`; `package.json`,
`playwright.config.js`, `tests/phase6.task6.4.crm-ui-wiring.spec.js` and the 26-spec inventory in
this repository. Local gate at time of writing: **73 passed**.
