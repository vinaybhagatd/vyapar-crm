# Task 10.9 — OCR init budgets and first-run loading feedback

**Status:** Implemented (gate 73/73). Measured at 550 KB/s: `READY` with real models at 140.4 s.
**Depends on:** Task 10.1 (model wiring), Task 10.8 (workspace tabs) — gate 68/68
**Touches:** `ocr.worker.js`, `index.html`, `sw.js`, three guard literals, one new spec
**Does not touch:** model assets, `ocr-character-dict.js`, `ocr-image-preprocess.js`,
recognition/detection geometry, IndexedDB, CRM schema, `manifest.json`

---

## 1. Problem

On a first visit to the deployed site the OCR engine silently degrades: the worker logs
`Model init fallback to READY: Model init timeout` and every later `RUN_OCR` fails with
`Models not initialized. Run INIT first.` A warm reload works and returns a correct lead.

### Measured evidence

| Fact | Value | Source |
| :--- | :--- | :--- |
| Detector budget | 30,000 ms | `ocr.worker.js:99` |
| Recogniser budget | 120,000 ms | `ocr.worker.js:100` |
| ORT runtime fetched lazily on the **first** `InferenceSession.create` | `ort-wasm-simd-threaded.jsep.wasm` = 29,520,971 B | `vendor/ort/` sizes + `ocr.worker.js:117` |
| Detector model | 4,745,517 B | `models/det_ppocr_v4.onnx` |
| Recogniser model (INT8) | 37,634,772 B | `models/rec_ppocr_v4_int8.onnx` |
| Measured GitHub Pages throughput (2026-12-05) | ~550 KB/s | probe against the live site |
| Resulting fallback | ~31 s, i.e. the 30 s detector budget | live worker log |

## 2. Root cause

The budgets were sized for **one model each**, but the detector phase also carries the entire ORT
WASM runtime download:

```text
detector phase payload = 29,520,971 (jsep.wasm) + 4,745,517 (det model) = 34,266,488 B
recogniser phase payload                                        = 37,634,772 B
cold scan total                                                 = 71,901,260 B
```

At 550 KB/s the detector phase needs ≈ **62 s** but is given **30 s**, so the phase always loses the
race on a slow link. The recogniser's 120 s budget would have covered its ≈68 s.

Second, smaller contributor: `sw.js` precaches **four** ORT WASM variants during install —

| Variant | Bytes |
| :--- | :--- |
| `ort-wasm-simd-threaded.jsep.wasm` (**the one actually used**) | 29,520,971 |
| `ort-wasm-simd-threaded.asyncify.wasm` | 28,747,738 |
| `ort-wasm-simd-threaded.jspi.wasm` | 17,920,659 |
| `ort-wasm-simd-threaded.wasm` | 14,848,852 |
| **Total** | **91,038,220** |

That is 61.4 MB of never-used traffic competing for the same bandwidth as the worker's own fetches
while the user waits. `sw.js` installs on `load`, which is exactly when the worker starts `INIT`.

## 3. Options

| Option | Effect | Verdict |
| :--- | :--- | :--- |
| **A. Phase-accurate budgets + progress feedback + trim `HEAVY_ASSETS`** | Slow links succeed instead of falling back; a long wait explains itself; 61.4 MB of dead traffic removed | **Chosen** |
| B. Defer `INIT` until the first scan | First paint is faster, but the first scan then waits the same 2 minutes with no benefit | Rejected — moves the wait, does not remove it |
| C. Shrink the payload further (smaller wasm build, quantise both models) | Genuinely helps, but needs model/toolchain work and re-verification | Out of scope for 10.9; candidate follow-up |
| D. Leave as-is | Slow links keep failing silently | Rejected |

## 4. Design

### 4.1 Budgets that account for what the phase actually downloads

In `ocr.worker.js`, replace the two uncommented constants with explicit, documented budgets:

```js
// The detector phase also bootstraps the ORT WASM runtime: ORT fetches
// ort-wasm-simd-threaded.jsep.wasm (~29.5 MB) on the first InferenceSession.create.
// Phase payload = 29.5 MB wasm + 4.7 MB detector model = 34.3 MB.
const DET_INIT_TIMEOUT_MS = 180000;   // 34.3 MB at 0.25 MB/s ≈ 137 s
const REC_INIT_TIMEOUT_MS = 300000;   // 37.6 MB at 0.25 MB/s ≈ 150 s
const INIT_BUDGET_FLOOR_BYTES_PER_SEC = 250000; // documented design floor
```

**Documented rule:** each phase budget must cover its payload at a floor of **0.25 MB/s**
(a 2 Mbit/s connection). That is the property the spec asserts, computed from the real file sizes —
not a magic number.

Headroom check:

| Link | Detector phase | Budget 180 s | Recogniser phase | Budget 300 s |
| :--- | :--- | :--- | :--- | :--- |
| 550 KB/s (measured worst case) | 62 s | 2.9× | 68 s | 4.4× |
| 0.25 MB/s (design floor) | 137 s | 1.3× | 150 s | 2.0× |
| 1 MB/s | 34 s | 5.3× | 38 s | 7.9× |

`withInitTimeout` and the `catch → READY (fallback)` path stay exactly as they are. A hard failure
(404, bad graph, `ErrorDeviceOutOfMemory`) still rejects immediately — the timeout only governs
genuinely slow transfers, so a broken deployment does not wait 3 minutes to fall back.

### 4.2 Phase progress messages (new, additive)

`handleInit` posts progress before each phase so a long wait is explainable:

```js
{ status: 'INIT_PROGRESS', phase: 'detector',    message: 'Loading OCR engine (first run ~34 MB)…' }
{ status: 'INIT_PROGRESS', phase: 'recogniser',  message: 'Loading text recogniser (~38 MB)…' }
```

Rules:

- `INIT_PROGRESS` is **additive**. `READY` / `COMPLETE` / `ERROR` and their exact message strings are
  unchanged — `phase10.task10.1` asserts `#ocr-status` equals `'Status: READY'` and
  `'Status: COMPLETE'`, and `ready.message` contains `'Models loaded'`.
- Granularity is **per phase**, not per byte: ORT exposes no byte-progress hook, and instrumenting
  `fetch` inside the worker would be invasive. The spec says so instead of implying byte accuracy.

### 4.3 UI feedback without touching the status badge

`#ocr-status` must keep rendering `Status: <STATUS>`, because three specs compare it exactly. So the
hint gets its own element next to it:

```html
<p id="ocr-loading-hint" x-show="ocrStatus === 'LOADING' && initHintMessage"
   x-text="initHintMessage" class="text-[11px] text-slate-500"></p>
```

- New state field `initHintMessage: ''`.
- `handleWorkerMessage` gains one branch: `status === 'INIT_PROGRESS'` → `this.initHintMessage =
  payload.message` and leave `ocrStatus` untouched (it stays `LOADING`).
- Hidden once `READY`/`ERROR` arrives.

Classes are from the verified stylesheet (`text-[11px]`, `text-slate-500`); no `<style>` block, since
`index.html` may not contain one (7.5.1 guard).

### 4.4 Stop precaching unused ORT variants

`sw.js` `HEAVY_ASSETS` keeps only what the runtime uses:

```js
"./vendor/ort/ort-wasm-simd-threaded.jsep.wasm",  // the only variant ORT loads
"./models/det_ppocr_v4.onnx",
"./models/rec_ppocr_v4_int8.onnx"
```

The three unused variants are removed from the precache list but stay in the repository and the
deployed artifact, so an online runtime fetch still works for them — this is a bandwidth change, not
a capability change. Saves **61.4 MB** of install traffic that currently competes with worker `INIT`.

`CACHE_NAME` → **`clienthub-v16-cache`** (the precache list changed; `index.html` changes too).

### 4.5 Deliberately out of scope

Deferring the SW's heavy precache until after `READY` would remove the remaining contention
(~67 MB). It needs a page→SW message channel, which is a separate change with its own failure modes.
Noted as a follow-up, not smuggled in here.

## 5. Preserved contracts

- `READY` / `COMPLETE` / `ERROR` message strings and the `{ status, message, ...extra }` shape.
- `#ocr-status` text format; `#confidence`, `#is-valid`, `#ocr-text`, `#ocr-pick-image-btn`,
  `#ocr-image-input`, `#clienthub-lead-panel`, tab panels and all CRM/queue ids.
- Detection preprocessing, recognition geometry, dictionary, CTC decode, extraction and validation.
- IndexedDB, CRM schema, backup reminder, WhatsApp queue, `manifest.json`.
- Fallback mode remains a passing behaviour, not a failure.

## 6. Acceptance tests — `tests/phase10.task10.9.ocr-init-budgets.spec.js`

1. **Budgets cover the payload at the documented floor.** Parse `DET_INIT_TIMEOUT_MS` /
   `REC_INIT_TIMEOUT_MS` from `ocr.worker.js`, stat the real `jsep.wasm` + detector model and the
   recogniser model, and assert `budget_ms / 1000 * FLOOR_BYTES_PER_SEC ≥ payload_bytes`, with the
   floor read from the worker constant (250,000 B/s). Fails on the old 30 s budget.
2. **`INIT_PROGRESS` is emitted before `READY`.** Instantiate the real worker, collect messages until
   `READY`, assert at least one `INIT_PROGRESS` with a `phase` arrived first and that `READY` still
   carries `'Models loaded and sessions created successfully'`.
3. **UI hint behaviour.** With the worker stubbed to stay `LOADING`, `#ocr-loading-hint` is visible and
   mentions a first-run download; after a `READY` message it is hidden. `#ocr-status` still reads
   `Status: LOADING` / `Status: READY` exactly.
4. **Precache trim + cache bump.** `sw.js` lists `jsep.wasm`, both models, and none of the three
   unused variants; `CACHE_NAME` is `clienthub-v16-cache`; the variants still exist on disk.
5. **No `<style>`**, nothing after `</html>`, every script source still deployment-relative.

Guard literals updated in the same commit (documented rule): `tests/phase7.task7.5.1…:116`,
`tests/phase10.task10.7…:95`, `tests/phase10.task10.8…` (v15 → v16). Every other assertion untouched.

Expected gate: **73 passed** (68 + 5).

## 7. Risks

| Risk | Mitigation |
| :--- | :--- |
| A genuinely broken deployment now shows `LOADING` for up to 180 s before falling back | HTTP/graph errors reject immediately; only slow transfers consume the budget. Hint text explains the wait |
| `INIT_PROGRESS` confuses the UI state machine | Additive branch only; `READY`/`COMPLETE`/`ERROR` handling is not modified |
| Dropping three WASM variants from precache loses offline coverage for them | None is ever requested by the shipped build; they remain in the artifact for online fetch |
| Raising budgets masks a real regression in init speed | Spec 10.9 test 1 pins the *payload/budget* relationship, and 10.1/10.5 still assert real inference in a few seconds on localhost |
| Slow-link success is not observable in CI | Acceptance is structural (payload vs budget), stated as such; the 550 KB/s case is arithmetic, not simulated |

## 8. Manual verification after implementation

1. Throttle the network to ~500 KB/s (DevTools "Slow 4G"), hard-reload a clean profile, confirm
   `Status: READY` with `Models loaded and sessions created successfully` and a scan that produces a
   lead — the case that fails today.
2. Confirm the hint text appears during the wait and disappears on `READY`.
3. Confirm `sw.js` install no longer requests the three unused WASM variants.
4. Re-run `npx playwright test --reporter=line` and expect 73/73.
