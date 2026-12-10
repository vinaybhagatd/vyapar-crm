# Harness² — self-improving harness dev loop for ClientHub

**Status:** installed and verified 2026-12-07 (credential-free demo green)
**Adapter:** implemented and accepted — `--bench ch`, runbook in `docs/bench/README.md`,
spec in `docs/TASK-11.1-HARNESS2-CLIENTHUB-ADAPTER.md`
**Sensitivity:** measured 2026-12-08 — all four tasks are informative, 0 doc false positives;
spec in `docs/TASK-11.2-HARNESS-SENSITIVITY.md`, matrix in `docs/bench/SENSITIVITY-REPORT.md`
**Loop smoke:** passed 2026-12-08 — evidence → harness → rollout → score, no model;
spec in `docs/TASK-11.3-LOOP-SMOKE.md`, record in `docs/bench/LOOP-REPORT.md`
**Owner:** ClientHubDevAgent
**Upstream:** `google-research/harness2` @ `6868817`, Apache-2.0, paper `arXiv:2610.14224`

> This is **development tooling**, not product code. Nothing here runs in the browser, is
> precached by the service worker, or is loaded by `index.html`. The ClientHub repo gains
> **zero runtime dependencies** and **zero build steps**.

---

## Why it lives outside the repository

Harness² needs **Linux, Python 3.12, `uv`**, and (for real runs) benchmark checkouts, Bun and
either Vertex AI credentials or Docker. ClientHub is a no-build static PWA whose `.gitignore`
and release checklist assume exactly that. Installing Harness² inside the repo would:

- add Python/Bun/Docker toolchains to a repo whose only tooling is Playwright + `node --check`;
- put multi-gigabyte `dependencies/` and 13 MB `runs/` trees next to `vendor/`, where the service
  worker precache walk and the 10.6/10.7 asset guards would have to reason about them;
- risk a `CACHE_NAME` bump for files that are never served.

So it is installed in **WSL2 distro `rea-noble`** at `/root/harness2`, a separate filesystem
from `/mnt/c/...`. The ClientHub tree is untouched.

---

## Verified install (measured on this machine)

| Fact | Value |
| :--- | :--- |
| Host | WSL2 `rea-noble`, Ubuntu 24.04.5 LTS, 4 cores, 954 GB free |
| Python | 3.12.3 (system) — satisfies `requires-python >=3.12,<3.14` |
| uv | 0.13.13, installed to `/root/.local/bin` |
| Node | `/usr/local/bin/node` (Windows-side Node 26.14.0 is not used) |
| Clone | `git clone --depth 1 https://github.com/google-research/harness2 /root/harness2` |
| Env | `uv venv --python 3.12 .venv` |
| Install | `uv pip install -e '.[render]'` → `harness2==0.1.0` + openpyxl, python-pptx, lxml, pillow, xlsxwriter |
| Console scripts | `harness2`, `harness2-demo`, `harness2-setup`, `harness2-check`, `harness2-judge`, `harness2-report`, `harness2-bridge` |

`harness2-demo --output runs/demo --k 2` result:

```text
  [accounting] 1/2 ok           ledger-1
  [accounting] 2/2 ok           ledger-2
Local demo: 2 tasks completed; 0 failed. /root/harness2/runs/demo/demo.json
```

`demo.json` reports `execution_count: 28`, `editor_calls: 32`, `done: 2`, `failed: 0`.
Artifacts produced (13 MB):

```text
runs/demo/base/{systemprompt.md,guardrails.md,LongTermMEMORY.md,tool_descriptions/,scripts/}
runs/demo/runs/demo-oc-{seq2,agg2}/<task>/reflection
runs/demo/library/k2/{seq,agg}/accounting/INDEX.md
runs/demo/library/k2/seq/accounting/harnesses/<task>/{EXPERIENCE.md,harness/...}
```

Both recursion modes ran: sequential (`seq`) and parallel/aggregated (`agg`), each producing a
persistent `library/k2` entry with a per-task `EXPERIENCE.md`. The demo uses **deterministic
editors and real Python executions, with no model credentials** — which is why it is the honest
verification step.

---

## What is *not* wired yet, and why

Pointing Harness² at OpenCode + LM Studio for ClientHub is **not** a configuration value. Three
verified blockers:

### 1. The OpenCode executor is a pinned source checkout, not a binary

`harness2/substrate/opencode.py` states it plainly: *"there is no `opencode` binary in the
contract"*. The launcher shells out to:

```text
dependencies/tools/node_modules/.bin/bun run --cwd dependencies/opencode/packages/opencode \
  --conditions=browser src/index.ts run <prompt> --dir <workspace> --model <provider/model>
    --title adapt --format json
```

`preflight()` raises unless `dependencies/opencode/packages/opencode/src/index.ts` and that exact
Bun path exist. Both are created only by `harness2-setup <jb|lab|wb>` (`DEPENDENCY_PINS["opencode"]
= 23fb5e0…`, v1.14.18). So "use OpenCode" means **install a benchmark**, not run `opencode`.

### 2. Every shipped benchmark judges with Vertex AI

`harness2/config.py` builds `JB_JUDGE_MODEL = "google/" + JUDGE_MODEL`,
`LAB_JUDGE_MODEL = "vertex/" + ...`, and `VERTEX_OPENAI_URL` from `GOOGLE_CLOUD_PROJECT` +
`gcloud auth application-default login`. JobBench additionally wants HuggingFace data, LAB wants
Pandoc + Poppler, WorkBuddy wants Docker. There is **no local-model benchmark** upstream.

`provider_keys()` returns `()` for an unknown provider prefix, so `lmstudio/…` is not rejected —
it simply receives no credentials, which is correct for LM Studio but does not remove blocker 1
or 2.

### 3. LM Studio on this machine cannot drive an agent loop

- `lms status` → **Server: OFF**; only `qwen2.5-coder-1.5b-instruct` and
  `qwen2.5-coder-7b-instruct` are installed.
- `opencode.jsonc` already records that the 7B *"does not emit structured `tool_calls` reliably;
  keep tools disabled to avoid stalled agent loops."* Harness²'s OpenCode executor is nothing
  **but** a tool loop, and the improver is a second model session.
- WSL2 → Windows host needs the LM Studio endpoint addressed explicitly (host IP or mirrored
  networking); `127.0.0.1:1234` inside `rea-noble` is the distro, not the Windows host.
- Harness² also assumes a **task suite** with a deliverable and a rubric. None of ClientHub's
  tasks are in that form — `tests/phase*.spec.js` assert behaviour, they are not benchmark tasks.

---

## How to resume

Session-level (WSL):

```bash
wsl -d rea-noble
cd /root/harness2 && source .venv/bin/activate
harness2-demo --output runs/demo2 --k 2      # re-verify install, no credentials
harness2 --bench jb --k 1 --mode parallel --max-tasks 1 --dry-run   # task stream, no model calls
```

To go further you must choose one of:

1. **Local-only, custom task set.** Write a ClientHub task adapter (task dir + deliverable +
   rubric) and drive it with `HARNESS2_SOLVER_MODEL=lmstudio/<model>`; needs the pinned OpenCode
   checkout + Bun, and a tool-calling-capable local model. Highest value for ClientHub, most work,
   and it is a *new task*, not an install. **Done: Task 11.1 — `--bench ch`, see
   `docs/bench/README.md`.** What remains is the first model-backed sweep, which the 7B
   tool-call limitation still blocks.
2. **Upstream benchmark, cloud judge.** `harness2-setup jb` + Vertex ADC. Proves the framework on
   a supported benchmark, tells us nothing about ClientHub.
3. **Stop at the demo.** Keep the harness available for evaluation; no further wiring.

---

## The `ch` bench (implemented)

`--bench ch` replays four changes this repository already accepted. Each task is pinned to the
parent of the commit that introduced its acceptance spec; that spec is withheld from the
workspace and injected at grading time. Grading is Playwright + `node --check`, so no judge
model and no cloud credential are involved.

The harness tree is rendered into each rollout workspace the way OpenCode reads it —
`AGENTS.md` authoritative, `.opencode/{skills,agent,plugin}`, helper scripts merged into the
repository's existing `scripts/` — and each rollout records a `harness_fingerprint`, so two
harnesses cannot quietly produce the same workspace.

| Task | Base | Hidden spec |
| :--- | :--- | :--- |
| `ui/10.8-workspace-tabs` | `1e8c8ca` | `phase10.task10.8` |
| `infra/10.7-subpath-portability` | `57a12a7` | `phase10.task10.7` |
| `ui/7.5.1-header` | `62282dc` | `phase7.task7.5.1` |
| `ocr/10.9-init-budgets` | `c487c6a` | `phase10.task10.9` |

Install and run: `docs/bench/README.md`. Acceptance tests 1–16 pass, measured on 2026-12-08:

| # | Check | Measured |
| :-- | :--- | :--- |
| 4 | unrelated edit scores low | 6/8, `playwright+node-check` |
| 5 | empty rollout is a zero | 0/8, reason recorded |
| 7 | gold patch, all four tasks | 11/11, 9/9, 9/9, 13/13 |
| 8 | determinism, no repo side effects | 9/9 twice, `git status` identical |
| 9 | harness install | one `AGENTS.md`, `cache-bump` skill, helper script |
| 10 | degraded harness | no skill dir, mission absent, different fingerprint |
| 11 | sensitivity floor | every task informative, 0 doc false positives |
| 12 | ablation determinism | same ablation graded twice, identical |
| 13 | the loop improves | `ui/10.8`: 7/11 → 11/11 → 11/11 |
| 14 | the edit reaches the rollout | base withheld `index.html`; round 1 applied it, cue in `AGENTS.md` |
| 15 | the library carries the lesson | task-1 entry present in `ui/7.5.1`'s harness, absent from its base |
| 16 | determinism and isolation | same grade twice, same proposal hash, clean repo |

### Does the score move when the harness does?

`docs/bench/SENSITIVITY-REPORT.md` removes one hunk at a time from each accepted change and
grades the result. 28 hunks, no model calls:

| Task | Gold | Points at stake | Doc hunks losing points |
| :--- | ---: | ---: | ---: |
| `ui/10.8-workspace-tabs` | 11/11 | 9 | 0 |
| `infra/10.7-subpath-portability` | 9/9 | 2 | 0 |
| `ui/7.5.1-header` | 9/9 | 2 | 0 |
| `ocr/10.9-init-budgets` | 13/13 | 2 | 0 |

Every task loses points when a product hunk is removed, so the bench can see a harness
difference in all four; none of the `DESIGN.md`/`README.md` hunks cost anything, so prose is
not a criterion. One caveat for later: `n_criteria` itself varies with the rollout (10 vs 11
on `ui/10.8`), so harness comparisons must use `n_passed`, not a fixed denominator.

These numbers describe **harness behaviour on a pinned model**, not ClientHub quality. The
first model-backed sweep is a separate decision: LM Studio's server is off and the local 7B
model lacks reliable `tool_calls` (see `opencode.jsonc`).

### Does the loop move the score?

The ladder shows the instrument moves when a hunk is removed. `docs/bench/LOOP-REPORT.md`
shows the loop that is supposed to *produce* harness edits: a sequential recursion pass with
a scripted solver and a scripted proposer, no model call.

| Rollout | Score | What changed |
| :--- | ---: | :--- |
| `ui/10.8` base | 7/11 | harness silent on the tab pattern; solver withheld `index.html` |
| `ui/10.8` round 1 | 11/11 | evidence recorded the gap; proposer added the rule and the skill |
| `ui/10.8` round 2 | 11/11 | harness already documented it; proposer declined to edit |
| `ui/7.5.1` base | 9/9 | no withheld capability |
| `ui/7.5.1` round 1 | 9/9 | adopted the task-1 lesson from the domain library |

Two limits are load-bearing. The lesson text is fixed in the policy table — the loop decides
whether and where to write it, not what it says — so this proves the plumbing, not learning.
And the carry task's score does not move: it shows the library entry reached the next
harness, not that the entry helped there.

---

## Guards (do not regress)

- Nothing in this install may enter the ClientHub repo, `sw.js` `CORE_ASSETS`, or
  `CACHE_NAME`. Current cache is `clienthub-v16-cache`.
- `npx playwright test` must stay 73/73; this document and the WSL install cannot affect it.
- Do not run Harness² with executor network access unrestricted against a benchmark whose rubric
  is public (`docs/EXPERIMENTS.md#web-access`).
- Codex substrate runs with its sandbox disabled — irrelevant to the OpenCode path, but do not
  copy that assumption into ClientHub tooling.
