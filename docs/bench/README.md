# ClientHub on Harness² — runbook

`--bench ch` runs ClientHub **replay tasks**: each task is a change this repository already
accepted, pinned to the commit before its implementation. The acceptance spec that proved the
change is withheld while the work is done and injected only at grading time, so a run cannot
copy the answer out of the test file.

Grading is deterministic — Playwright's JSON report plus `node --check` — so no judge model,
no Vertex AI and no cloud credential is involved.

> These four scores describe **how a harness performs** on a pinned model. They are not a
> measure of ClientHub quality, and they are not comparable to upstream JobBench/WorkBuddy
> numbers.

## What lives where

| Path | Role |
| :--- | :--- |
| `docs/bench/install.ps1` | one-shot installer (idempotent) |
| `docs/bench/clienthub-adapter.patch` | the upstream registration diff this bench needs |
| `docs/bench/adapter/*.py` | adapter, grader, manifest resolver, base-harness generator, ladder, sensitivity run, loop smoke, acceptance tests |
| `docs/bench/adapter/prompts/*.md` | the task prompts an agent receives |
| `docs/bench/adapter/acceptance.py` | acceptance tests 1–16, run in order |
| `docs/bench/SENSITIVITY-REPORT.md` | generated ablation matrix (do not edit by hand) |
| `docs/bench/LOOP-REPORT.md` | generated loop smoke report (do not edit by hand) |
| `/root/harness2` | pinned Harness² clone (`6868817`), patched by the installer |
| `/root/harness2-clienthub` | generated bench root: `manifest.json`, `base/`, `specs/`, `sources/`, `template/`, `runs/` |

Nothing is added to the ClientHub product tree and no repository dependency is added: the
bench lives in WSL, the repository carries the sources.

## Prerequisites

- WSL2 distro with the Harness² install from `docs/HARNESS2-DEV-LOOP.md`
  (`/root/harness2/.venv` present).
- Node ≥ 20 and `npm` inside WSL (the grading template is installed there).
- ~900 MB of disk: `node_modules` (190 MB) and Playwright's Chromium (700 MB).

## Install

```
pwsh -NoProfile -File docs\bench\install.ps1
```

From `C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite`. Options:
`-Distro rea-noble -Harness2 /root/harness2 -BenchRoot /root/harness2-clienthub`.

The installer:

1. creates the bench root and copies the adapter sources in;
2. builds the grading template **once** — `npm ci` from this repository's
   `package.json`/`package-lock.json`, then `playwright install --with-deps chromium`;
3. registers the bench in the pinned clone (copies `clienthub.py` + `grade.py` into
   `harness2/benchmarks/`, applies `clienthub-adapter.patch`);
4. resolves `manifest.json` from git history and regenerates `base/`.

Re-running is safe: each step checks before acting, and the patch is skipped when already
applied.

## Verify

Dry run — no model, no substrate, no network:

```
wsl -d rea-noble -- bash -lc "cd /root/harness2 && HARNESS2_SOLVER_MODEL=lmstudio/qwen2.5-coder-7b-instruct HARNESS2_JUDGE_MODEL=deterministic .venv/bin/harness2 --bench ch --k 1 --mode parallel --max-tasks 4 --dry-run"
```

Acceptance tests 1–16 (eight to fifteen minutes; the long parts are the gold-patch pass over
all four tasks, the OCR task's ~150 MB of model copies, and the loop smoke run). Test 11 reads
the sensitivity report and re-grades one cell live; test 13 builds the loop record if it is
missing or stale. On a fresh bench, run the two measurements below first:

```
wsl -d rea-noble -- /root/harness2/.venv/bin/python /root/harness2-clienthub/sensitivity.py
wsl -d rea-noble -- /root/harness2/.venv/bin/python /root/harness2-clienthub/loop.py
wsl -d rea-noble -- /root/harness2/.venv/bin/python /root/harness2-clienthub/acceptance.py
```

## Does the bench see the harness?

Before trusting any harness comparison, measure the instrument. `sensitivity.py` removes one
hunk at a time from each accepted change, grades the result, and writes
`docs/bench/SENSITIVITY-REPORT.md` plus `/root/harness2-clienthub/sensitivity.json`:

```
wsl -d rea-noble -- /root/harness2/.venv/bin/python /root/harness2-clienthub/sensitivity.py
```

28 hunks, no model calls, ~20 minutes. Per task it reports **points at stake** (gold minus the
worst product-hunk ablation) and **false positives** (doc hunks that cost a criterion, must be
0). A task with zero points at stake cannot distinguish two harnesses and must not be used for
a harness comparison.

## Does the loop move the score?

`loop.py` runs one sequential recursion pass with a scripted solver and a scripted proposer.
The solver withholds a hunk when the installed harness does not document the capability behind
it; the proposer reads the run's own trajectory and the domain library, and writes the fixed
lesson into `context/harness/`. It calls no model and adds no task:

```
wsl -d rea-noble -- /root/harness2/.venv/bin/python /root/harness2-clienthub/loop.py
```

It writes `/root/harness2-clienthub/loop.json` and `docs/bench/LOOP-REPORT.md`. A passing run
means evidence → harness → rollout → score is wired. It is **not** a model result: the lesson
text is fixed, and the report says so. `--fresh` discards the recorded runs.

## Run one task

A single replay, graded, with the base harness:

```
wsl -d rea-noble -- bash -lc "cd /root/harness2 && HARNESS2_SOLVER_MODEL=lmstudio/qwen2.5-coder-7b-instruct HARNESS2_JUDGE_MODEL=deterministic .venv/bin/harness2 --bench ch --k 1 --only-tasks ui/7.5.1-header"
```

`--k 1` keeps it cheap; results land under `/root/harness2-clienthub/runs/library/ch/`.
Before trusting any number, read `docs/TASK-11.1-HARNESS2-CLIENTHUB-ADAPTER.md` §13: the local
7B model's tool-call reliability is the known blocker for a model-backed sweep.

## Regenerate after a task lands in the repository

The manifest is derived, never typed. `base_rev` is the parent of the commit that introduced
the acceptance spec; the spec version used for grading comes from that same commit, because
later tasks legitimately change pinned literals inside earlier specs.

```
wsl -d rea-noble -- /root/harness2/.venv/bin/python /root/harness2-clienthub/resolve_manifest.py
wsl -d rea-noble -- /root/harness2/.venv/bin/python /root/harness2-clienthub/build_base_harness.py
```

Then re-run the acceptance script. Adding a task means adding one `TASKS` entry and one
`prompts/*.md` file, then regenerating.

## Teardown

The bench never touches the repository, so teardown is deleting WSL state and reverting the
pinned clone:

```
wsl -d rea-noble -- rm -rf /root/harness2-clienthub
wsl -d rea-noble -- bash -lc "cd /root/harness2 && git checkout -- harness2/cli/_common.py harness2/preflight.py && rm -f harness2/benchmarks/clienthub.py harness2/benchmarks/grade.py"
```

`runs/` is written only inside the bench root; nothing under the repository's `test-results/`
or `runs/` is created by a bench run.

## Invariants worth not breaking

- **`None` is not zero.** A missing browser or an unparsable report returns `None` and is
  excluded from the denominator. An empty rollout is a real zero, with its denominator from
  `playwright test --list`.
- **The hidden spec is absent while the work is done.** Sibling specs that predate the task
  stay, so the agent can run the suite; the heavy OCR specs (10.1, 10.5) are removed because
  they need 42 MB of LFS models and would report an environment failure as a product failure.
- **No criteria text reaches the agent.** `BenchPrompts` rejects `benchmark`, `evaluation`,
  `grader`, `rubric` and `score`; the task prompts describe the work only.
- **Every spec starts its own server on an ephemeral port**, so parallel grading cannot
  collide on port 3000 — nothing in `tests/` references it.
- **LFS models are copied from the checkout into each workspace**, never symlinked: the OCR
  budget spec measures real model sizes, and a rollout must not be able to modify the
  developer's working tree. `git archive` alone leaves 130-byte pointers.
