# ClientHub — Project Context

**Last updated:** 2026-12-02 (session close)
**Repository HEAD:** `main` at the session-close memory commit — last code commit `d7da562`
(`docs(memory): record Task 10.1 OCR wiring fixes and remaining issues`); code shipped in `72bde6c`
**Working tree at last audit:** clean (44/44 Playwright green)
**Resume point:** Task 10.1 shipped; start at **Task 10.2 — Documentation reality refresh** (§Current Task).

> This file is persistent project memory for ClientHubDevAgent. Update the "Current Phase",
> "Current Task", "Playwright Status" and "Known Issues" sections whenever they change.
> Facts here are verified against the repository, not assumed from DESIGN.md.

---

## Resume Brief (read this first)

State at session close, 2026-12-02:

- **Shipped:** `72bde6c fix(ocr): load shipped ONNX models and restore live inference` +
  `d7da562 docs(memory): record Task 10.1 OCR wiring fixes and remaining issues`. Both on `main`.
- **Gate:** `npx playwright test` → 44 passed / 0 failed, ~1.1 min. Tree clean.
- **Real inference is live.** `INIT` reports `READY — Models loaded and sessions created
  successfully` in ~5 s (was `READY — Initialized in offline fallback mode` in ~2 s). The 111 MB
  recognition model loads over `npx serve .`; a synthetic business card returns
  `Rahul Sharma / Sharma Retail & Logistics / +9198765 43210 / rahul@sharmatraders.in`
  at 100 confidence with zero page errors.
- **Do not regress:** the 30 s / 120 s init budgets, model-derived recognition height (32 px),
  the 6,625-class dictionary, and `padRecognitionBox` are all load-bearing. Each was required to
  get correct text; removing any one returns garbled output.
- **Verification harness is a spec, not a script.** Re-run
  `npx playwright test tests/phase10.task10.1.ocr-model-wiring.spec.js` for the end-to-end
  scan → lead path. It starts its own server on an ephemeral port and needs no manual setup.
  Scratch probes from this session lived in `%TEMP%\opencode\` and are disposable.
- **Next action:** open `DESIGN.md`, `README.md` and `docs/PHASE-*.md` and reconcile them with the
  verified facts in this file. No code changes are expected in Task 10.2.

---

## Product Vision

ClientHub (formerly Vyapar Partner) is an **offline-first, local-first CRM and WhatsApp outreach
suite** for solo founders, consultants, freelancers, sales reps and small agencies.

Hard constraints from `docs/ClientHubDevAgent.md`:

- No backend, no SaaS lock-in, no recurring infrastructure cost.
- Normal operation must never require cloud connectivity.
- Everything works locally first.

Core pipeline:

```text
PWA → IndexedDB → OCR → Lead Extraction → Lead Validation → CRM → WhatsApp Outreach
```

Highest-priority concerns, in order: OCR accuracy, deterministic lead extraction, lead
validation, local-first CRM, WhatsApp outreach, offline reliability, release stability.

The repository already contains substantial working functionality. **Protect working behaviour.**

---

## Architecture

### Runtime layers

| Layer | Implementation | Notes |
| :--- | :--- | :--- |
| UI shell | `index.html` (~1,414 lines), Alpine.js 3 | `x-data="leadBindingApp()"` on `#clienthub-lead-panel` |
| Styling | `vendor/tailwind.css` (prebuilt) | No build step; Tailwind CDN is not used |
| OCR worker | `ocr.worker.js` (classic Web Worker) | Instantiated as `new Worker('./ocr.worker.js')` |
| Inference | `vendor/ort/ort.min.js` (local ONNX Runtime Web build) | `numThreads = 1`, `proxy = false` |
| CRM modules | `crm-lead-*.js`, `crm-whatsapp-*.js` | Classic scripts, loaded before the Alpine app |
| Review workflow | `ocr-review-workflow.js` | Exposes `window.ClientHubReviewWorkflow` |
| Voice capture | `voice-capture.js` | **ES module**, imported in `index.html`, exposes `window.ClientHubVoice` |
| Persistence | IndexedDB `clienthub_crm_db` → store `leads` (`keyPath: 'ID'`) | `localStorage` used only for `clienthub_last_backup_at` |
| Offline cache | `sw.js`, cache name `clienthub-v10-cache` | Core assets `addAll` (must succeed), heavy assets `Promise.allSettled` (best effort); precaches `ocr-character-dict.js` |
| Hosting | Static; `npx serve .` on port 3000; `netlify.toml` sends `no-store` for `/sw.js` | Manifest + icons under `/icons/` |

### Module contract

Every helper module is UMD-ish:

```js
if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
globalScope.ClientHubX = api;
```

Cross-module dependencies are resolved **lazily at call time** through `globalScope`
(e.g. `crm-lead-import.js` looks up `ClientHubLeadStore` when it runs, not when it loads).
Consequence: script order in `index.html` is forgiving, but **all** modules must be present.

Public globals: `ClientHubLeadSchema`, `ClientHubLeadStore`, `ClientHubLeadDedup`,
`ClientHubLeadExport`, `ClientHubLeadImport`, `ClientHubWhatsAppLink`,
`ClientHubWhatsAppQueue`, `ClientHubReviewWorkflow`, `ClientHubVoice`.

### CRM record shape (`crm-lead-schema.js`)

`Name, Business, Phone, Email, City, Niche, Status, FollowUpDate, Notes, CreatedAt, UpdatedAt, Source`

- `Status` ∈ `NEW | CONTACTED | FOLLOW_UP | QUALIFIED | WON | LOST` (invalid values normalize to `NEW`).
- `Email` lowercased; `Phone` normalized; `Notes` keeps line breaks; `Source` defaults to `MANUAL`
  (`OCR_SCAN` when OCR text is present).
- `CreatedAt` / `UpdatedAt` are ISO strings; `UpdatedAt` defaults to `CreatedAt`.

### OCR pipeline (`ocr.worker.js`, 1,104 lines)

| Stage | Functions | Detail |
| :--- | :--- | :--- |
| Init | `handleInit`, `withInitTimeout` | Loads `./models/det_ppocr_v4.onnx` (30 s budget) then `./models/rec_ppocr_v4.onnx` (120 s); any failure is caught and reported as `READY` (fallback mode) |
| Det prep | `calculateTargetDimensions`, `preprocessImage` | 32-pixel multiples, longest side ≤ 960, ImageNet mean/std, NCHW `[1,3,H,W]` |
| Det post | `postProcessDbOutput`, `padRecognitionBox` | binarize → connected components → score ≥ 0.5 → unclip 1.6 → scale to source → pad (DB predicts a shrunk kernel, so boxes are ~half glyph height; +50 % vertical, +4 % horizontal) |
| Crop | `cropTextRegion` | Axis-aligned crop from quad bounds, bounds-clamped |
| Rec prep | `preprocessForRecognition`, `resolveRecognitionInputHeight`, `calculateRecognitionWidth` | Height read from session metadata (32 for this model), aspect-preserving width rounded to 8 (32–640), area-averaged resampling, `(p/255 - 0.5)/0.5`, CHW with `destIdx = y * targetW + x` |
| Decode | `logitsToClassIndices`, `ctcGreedyDecode`, `charactersToText` | Argmax → drop index 0 → collapse repeats → map via `CHARACTER_DICT` (6,625 classes from `ocr-character-dict.js`) |
| Extract | `extractLeadFromText` | Email regex, phone candidates (7–15 digits), name/company heuristics |
| Validate | `validateEmail/Phone/Name/Company`, `calculateLeadConfidence`, `buildLeadValidationResult` | 25 points per valid field, total 0–100 |
| Normalize | `normalizeLead` | Trim + collapse whitespace, lowercase email, canonical 5-field shape |
| Respond | `sendStatus` | Posts `{ status, message, ...extra }` |

### Worker → UI message contract (as implemented)

```js
{ status: 'READY' | 'COMPLETE' | 'ERROR', message: string, ...extra }
```

`COMPLETE` extras: `boxes`, `text`, `ocrResult`, `lead`, `validation`.

Inbound messages: `{ type: 'INIT', payload }` and `{ type: 'RUN_OCR', payload: { imageData } }`.

The UI (`handleWorkerMessage`) accepts both contracts: it dispatches on `msg.status || msg.type`
and unwraps `msg.payload` when present.

### UI responsibilities (`index.html`)

Image acquisition (`#ocr-pick-image-btn` → hidden `#ocr-image-input` → `handleImageFile`,
`decodeSourceToOcr`, `handlePasteImage` on the panel's `@paste`, live camera helpers),
dirty-field protection, review-workflow summary (`reviewState`), CRM save/dedup/list/edit/delete,
JSON import, CSV/JSON export, backup reminder banner, WhatsApp preset + token template,
outreach queue with batch-open, bottom mobile nav, and `window.clienthubResetLead`.

---

## Current Phase

**Phase 10 — Release hardening: IN PROGRESS (Task 10.1 complete, Task 10.2 next).**

Phase 5 — Deterministic Lead Entity Extraction & Validation: **CLOSED** (2026-12-01).

| Task | Scope | State |
| :--- | :--- | :--- |
| 10.1 | OCR model wiring, dictionary, geometry, capture UI, live dispatch | **Complete — `72bde6c`, guarded by `tests/phase10.task10.1.ocr-model-wiring.spec.js`** |
| 10.2 | Documentation reality refresh (`DESIGN.md`, `README.md`, 0-byte phase docs) | **Next — not started** |
| 10.3 | Repository hygiene (superseded workers, `.bak`, stray text files) | Not started |
| 10.4 | Recognition model size / offline-cache strategy (111 MB) | Blocked on a product decision |
| 10.5 | OCR accuracy breadth (photos, rotation, non-Latin) | Not started |

Phase 5 detail, for reference:

| Task | Scope | State |
| :--- | :--- | :--- |
| 5.1 | Deterministic lead entity extraction | Implemented (`ocr.worker.js`) |
| 5.2.1–5.2.4 | Email / phone / name / company validators | Implemented (`ocr.worker.js`) |
| 5.2.5 | Confidence scoring (25 × 4 fields) | Verified — `1d71971` |
| 5.2.6 | Validation result object | Verified — `ddf221f` |
| 5.2.7 | Lead normalization | Verified — `37039b3` |
| 5.3 | Review workflow, thresholds, manual-review flags | Implemented `35aff0b`; **verified 2026-12-01, 2/2 passed** |

Earlier phases are complete: 1 (OCR foundation), 2 (image acquisition), 3 (DB post-processing),
4 (recognition, dictionary, CTC, text output).

Later phases are implemented and green, committed before the Phase 5 acceptance series:
6 (local CRM: schema, store, dedup, UI wiring, export, import, WhatsApp link/queue),
7 (WhatsApp outreach UI + backup reminder), 8 (voice capture), 9 (mobile PWA shell),
10 (pause-tolerant voice + reset).

**Phase 10.1 — OCR model wiring (2026-12-02).** Repaired the inference path end to end:
real model URLs, model-derived recognition geometry, full 6,625-class dictionary, box padding,
capture controls, live worker dispatch, and single voice wiring. Guarded by
`tests/phase10.task10.1.ocr-model-wiring.spec.js`. Real OCR now returns a 100 % confidence lead
for a synthetic card; the previous build produced no text at all.

---

## Current Task

**None open.** Task 10.1 (OCR model wiring) shipped on 2026-12-02; Phase 5 closed 2026-12-01.

**Next task to start — Task 10.2: Documentation reality refresh.** Scope, in order:

1. `DESIGN.md` — replace the CDN `importScripts`, the 1,000 px canvas cap and cache `clienthub-v1`
   with the verified values: local `vendor/ort`, 1,280 px `maxSide`, `clienthub-v10-cache`, models
   under `./models/`, 32 px recognition height, 6,625-class dictionary.
2. `README.md` — drop "Vyapar Partner … v3.16", Tesseract.js and GitHub Pages; describe the actual
   PP-OCRv4 pipeline, `npx serve .`, and the offline-first constraints.
3. `docs/PHASE-*.md` — fill or delete the eight 0-byte files and fix
   `PHASE-04-TEXT-RECOGNITION.md.md` (doubled extension). Do not invent history; summarise what the
   code and git log actually show.
4. No JS/HTML changes, no new dependencies, no test changes. Gate must stay 44/44.

Remaining candidates after 10.2, in recommended order:

1. **Repository hygiene** — remove `ocr.worker-v1.js`, `ocr.worker-original.js`,
   `index.html.bak.phase7`, `verify-task-02.js`, and the `New Text Document.txt` files.
2. **Recognition model size** — the 111 MB ONNX dominates offline cost; needs a decision between a
   quantised replacement and on-demand caching before any code is written.
3. **OCR accuracy breadth** — real photographed cards, rotated/skewed text, non-Latin scripts.

Do not start a later item while an earlier one is unfinished.

---

## Playwright Status

**GREEN — 44 passed / 0 failed (1.1 min, 2 workers), 2026-12-02, on HEAD `d7da562`.**

```bash
npx playwright test                                  # full suite (gate)
npx playwright test tests/phase10.task10.1.ocr-model-wiring.spec.js
npx playwright test tests/phase5.task5.3.review-workflow.spec.js
npm run test:worker                                  # 5.2.5 + 5.2.6 + 5.2.7
```

Config (`playwright.config.js`): `webServer: npx serve .` on port 3000,
`reuseExistingServer: true`, no `projects` block → default Chromium.

Suite runtime rose from 49 s to ~70 s because the model-wiring spec now loads the real
ONNX sessions; every other spec still exercises the fallback path.

> If a hand-rolled spec server is added, it **must** map `.mjs → text/javascript` and
> `.onnx → application/octet-stream` and send `Content-Length`. Without the `.mjs` type, ORT
> cannot import its WASM glue and silently falls back; without `Content-Length`, the 111 MB
> model fetch stalls. Both failure modes were hit and fixed while writing the 10.1 spec.

| Spec | Coverage |
| :--- | :--- |
| `phase5.mvp.ocr-autofill-smoke.spec.js` | COMPLETE autofill, dirty-field protection, reset |
| `phase5.task5.2.5.lead-confidence.spec.js` | 0/25/50/75/100 scoring, bounded, worker purity |
| `phase5.task5.2.6.lead-validation.spec.js` | Validation result object, clamping, determinism |
| `phase5.task5.2.7.lead-normalization.spec.js` | Trimming, coercion, hostile getters, COMPLETE payload |
| `phase5.task5.3.review-workflow.spec.js` | AUTO_READY / REVIEW_RECOMMENDED / MANUAL_REQUIRED |
| `phase6.task6.1…6.7` (7 specs) | Schema, IndexedDB store, dedup + dedup UI, UI wiring, export, import, WhatsApp link/queue |
| `phase7.task7.1.whatsapp-ui-outreach.spec.js` | Presets/tokens, queue filters, single/batch open, backup reminder, progress |
| `phase8.voice-capture.spec.js` | Transcript parsing → Name + phone autofill |
| `phase9.mobile-pwa.spec.js` | No horizontal overflow, manifest exposure |
| `phase10.voice-pause-and-reset.spec.js` | Pause-tolerant capture, reset clears fields |
| `phase10.task10.1.ocr-model-wiring.spec.js` | Dictionary contract, live dispatch, real model load, end-to-end scan → 100 % lead |

`test-results/.last-run.json` is the authoritative last-run record.
`test-logs/regression-145-passed.log` is **stale** — it references specs deleted in `31c759c`.

---

## Known Issues

Ordered by impact. Items under "Resolved" were fixed by Task 10.1 (2026-12-02) and are kept as
regression context; the guard is `tests/phase10.task10.1.ocr-model-wiring.spec.js`.

### Resolved — 2026-12-02 (Task 10.1)

1. **Model paths and init timeout.** The worker requested `./vendor/ort/ch_PP-OCRv4_*_infer.onnx`
   (absent) with a 2 s timeout, so `INIT` always fell back. It now loads
   `./models/det_ppocr_v4.onnx` (30 s budget) and `./models/rec_ppocr_v4.onnx` (120 s budget).
   Verified: `READY — Models loaded and sessions created successfully` in ~5 s.
2. **Recognition input height.** `rec_ppocr_v4.onnx` declares `[batch, 3, 32, dynamic width]`;
   the hard-coded 48 px height made ORT reject every `RUN_OCR`. Height is now read from
   `recSession.inputMetadata`, with aspect-preserving width rounded to a multiple of 8.
3. **Dictionary/class mismatch.** The 63-entry ASCII dictionary was replaced by the full
   6,625-class `ocr-character-dict.js` (blank + 6,623 `ppocr_keys_v1` entries + space).
4. **Crops sliced glyphs in half.** DB predicts a shrunk text kernel, so boxes were ~half glyph
   height. `padRecognitionBox` pads +50 % vertically and +4 % horizontally before cropping, and
   recognition resampling is now area-averaged instead of nearest-neighbour.
5. **Orphan `</div>` and missing capture UI.** Removed the stray close tag and restored
   `#ocr-pick-image-btn` + hidden `#ocr-image-input`, plus panel-level `@paste` handling, so the
   existing `triggerFilePicker`/`handleImageFile`/`handlePasteImage` code is reachable.
6. **Worker/UI message-shape mismatch.** `handleWorkerMessage` now dispatches on `status || type`
   and unwraps `payload`, so live `COMPLETE` results reach `applyWorkerCompletePayload`.
7. **Duplicated voice wiring.** Single `attachVoiceDefaultsToLeadBindingApp` wrapper and a single
   4,500 ms silence-hold constant.

### Open

1. **[High] Recognition model is 111 MB.** Dominant offline-cache and mobile-memory cost; a mobile
   quantised model would cut this by roughly an order of magnitude.
2. **[Low] DESIGN.md drift.** Models now match DESIGN's `./models` paths, but DESIGN still specifies
   a CDN `importScripts`, a 1,000 px canvas cap, and cache `clienthub-v1` (actual: local
   `vendor/ort`, 1,280 px `maxSide`, `clienthub-v10-cache`).
3. **[Low] Stale README.** `README.md` still describes "Vyapar Partner … v3.16", Tesseract.js OCR
   and GitHub Pages hosting.
4. **[Docs] Empty specs.** `PHASE-02`, `PHASE-03`, `PHASE-05`, `PHASE-06`, `PHASE-07`, `PHASE-08`,
   `PHASE-09`, `PHASE-10` are 0 bytes; `PHASE-04-TEXT-RECOGNITION.md.md` has a doubled extension.
5. **[Hygiene] Superseded files at root.** `ocr.worker-v1.js`, `ocr.worker-original.js`,
   `index.html.bak.phase7`, `verify-task-02.js`, `New Text Document.txt` (root, `docs/`, `tests/`).
6. **[Deployment] `.mjs` must be served as JavaScript.** ORT dynamically imports
   `ort-wasm-simd-threaded.jsep.mjs`; a host returning `application/octet-stream` makes the WASM
   backend unavailable and inference silently falls back. `npx serve` and Netlify are correct;
   hand-rolled test servers need an explicit `.mjs` MIME entry.
7. **[Infra] Service-worker caching.** `clienthub-v10-cache` precaches core assets with `addAll`
   (must succeed) and heavy WASM/ONNX with `Promise.allSettled` (best effort, no retry until next
   fetch). Any `CORE_ASSETS` change requires a `CACHE_NAME` bump.

---

## Session Log

### 2026-12-02 — Task 10.1: OCR model wiring

Commits (both on `main`):

| Commit | Contents |
| :--- | :--- |
| `72bde6c` | `ocr.worker.js`, `ocr-character-dict.js` (new), `sw.js`, `index.html`, `voice-capture.js`, `tests/phase10.task10.1.ocr-model-wiring.spec.js` (new) — 6 files, +400/−84 |
| `d7da562` | `docs/CLIENTHUB-PROJECT-CONTEXT.md`, `docs/LESSONS-LEARNED.md` — 2 files, +138/−76 |

`ocr.worker.js` changes, in pipeline order:

1. `DET_MODEL_PATH = './models/det_ppocr_v4.onnx'`, `REC_MODEL_PATH = './models/rec_ppocr_v4.onnx'`.
2. `withInitTimeout` default raised to `DET_INIT_TIMEOUT_MS = 30_000`; rec uses
   `REC_INIT_TIMEOUT_MS = 120_000`. The catch → `READY (fallback)` path is unchanged.
3. `CHARACTER_DICT` = `self.PPOCR_CHARACTER_DICT` when it has > 100 entries, else `ASCII_FALLBACK_DICT`
   (so specs that source-eval the worker in page context still work, because `importScripts` fails there).
4. `resolveRecognitionInputHeight` / `calculateRecognitionWidth` derive geometry from
   `recSession.inputMetadata`; height 32, width aspect-preserving, multiple of 8, clamped 32–640.
5. `preprocessForRecognition` uses area averaging (box filter) instead of nearest-neighbour.
6. `padRecognitionBox` added and applied in `postProcessDbOutput` (+50 % height, +4 % width,
   clamped to source bounds).

Measured on this machine (Chromium, `npx serve .`):

| Step | Before | After |
| :--- | :--- | :--- |
| `INIT` → `READY` | ~2.0 s, fallback mode | ~5.0–5.5 s, models loaded |
| `RUN_OCR`, 900 × 320 card | ORT error (`Got: 48 Expected: 32`) | ~7–10 s, 4 boxes |
| Recognised text | none | `Rahul Sharma / Sharma Retail & Logistics / +9198765 43210 / rahul@sharmatraders.in` |
| Lead confidence | 0 | 100 (`Lead Ready`) |

Known cosmetic gap: the phone line renders as `+9198765 43210` (space lost after the country code).
The validator strips non-digits, so autofill and confidence are unaffected; fixing it would mean
touching recognition spacing heuristics and was deliberately left out of scope.

Discarded experiments (do not redo blindly): lowering the DB `thresh` from 0.3 to 0.15 changed
nothing; the real defect was the shrunk box, not the binarisation threshold. Detection output is
`896 × 320` for a `900 × 320` source, i.e. the map is near source resolution, so `scaleX/scaleY`
are close to 1.

---

## Release Checklist

Run in order; stop at the first failure.

- [ ] Scope review: diff touches only the current task; no future-phase code; no new dependencies.
- [ ] Syntax: `node --check <file>.js` for every changed JS file. **Never** `node --check index.html`.
- [ ] Targeted spec green: `npx playwright test tests/<current>.spec.js`.
- [ ] Full gate green: `npx playwright test` → expect 44/44 (update this count when specs change).
- [ ] If `sw.js` `CORE_ASSETS` or any precached file changed → bump `CACHE_NAME`
      (currently `clienthub-v10-cache`).
- [ ] If `ocr.worker.js` model wiring changed → run the model-wiring spec and state explicitly
      whether the run used real inference or fallback mode.
- [ ] If `ocr-character-dict.js` is regenerated → confirm 6,625 classes, `blank` at 0, space last,
      and that it matches the recognition model's output width.
- [ ] If `index.html` Alpine state changed → re-check `applyWorkerCompletePayload`, dirty-field
      protection, `handleWorkerMessage`, and `window.clienthubResetLead`.
- [ ] Manual smoke: serve, load app, reload offline, scan a card, save a lead, reload (IndexedDB
      persistence), export CSV/JSON, import JSON, open a `wa.me` link, trigger Voice Capture.
- [ ] `manifest.json` icons resolve (`/icons/icon-192.png`, `/icons/icon-512.png`).
- [ ] Commit message: `feat|fix|test|chore|docs(scope): imperative summary`.
- [ ] Update this file: Current Phase, Current Task, Playwright Status, Known Issues.
