# ClientHub — Project Context

**Last updated:** 2026-12-01
**Repository HEAD:** `37039b3` — `test(ocr): complete Phase 5 Task 5.2.7 lead normalization verification`
**Working tree at last audit:** clean

> This file is persistent project memory for ClientHubDevAgent. Update the "Current Phase",
> "Current Task", "Playwright Status" and "Known Issues" sections whenever they change.
> Facts here are verified against the repository, not assumed from DESIGN.md.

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
| Offline cache | `sw.js`, cache name `clienthub-v9-cache` | Core assets `addAll` (must succeed), heavy assets `Promise.allSettled` (best effort) |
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
| Init | `handleInit`, `withInitTimeout` | Loads det/rec sessions with 2,000 ms timeout; any failure is caught and reported as `READY` (fallback mode) |
| Det prep | `calculateTargetDimensions`, `preprocessImage` | 32-pixel multiples, longest side ≤ 960, ImageNet mean/std, NCHW `[1,3,H,W]` |
| Det post | `postProcessDbOutput` | binarize → connected components → score ≥ 0.5 → unclip 1.6 → scale to source |
| Crop | `cropTextRegion` | Axis-aligned crop from quad bounds, bounds-clamped |
| Rec prep | `preprocessForRecognition` | Fixed `[1,3,48,320]`, `(p/255 - 0.5)/0.5`, CHW with `destIdx = y * targetW + x` |
| Decode | `logitsToClassIndices`, `ctcGreedyDecode`, `charactersToText` | Argmax → drop index 0 → collapse repeats → map via `CHARACTER_DICT` |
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

> See Known Issue #4: the UI currently dispatches on `msg.type`, not `msg.status`.

### UI responsibilities (`index.html`)

Image acquisition (`decodeSourceToOcr`, `handleImageFile`, `handlePasteImage`, live camera),
zero-copy-ish transfer (`postMessage` of `ImageData`), dirty-field protection, review-workflow
summary (`reviewState`), CRM save/dedup/list/edit/delete, JSON import, CSV/JSON export,
backup reminder banner, WhatsApp preset + token template, outreach queue with batch-open,
bottom mobile nav, and `window.clienthubResetLead`.

---

## Current Phase

**Phase 5 — Deterministic Lead Entity Extraction & Validation: CLOSED.**

| Task | Scope | State |
| :--- | :--- | :--- |
| 5.1 | Deterministic lead entity extraction | Implemented (`ocr.worker.js:434-612`) |
| 5.2.1–5.2.4 | Email / phone / name / company validators | Implemented (`ocr.worker.js:614-803`) |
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

---

## Current Task

**None open.** Phase 5 was closed on 2026-12-01 by verifying Task 5.3 and passing the full
suite as the Playwright gate.

Candidate next tasks, in recommended order:

1. **Fix model loading so real OCR runs** (Known Issue #1/#2) — highest product impact.
2. **Repair `index.html` markup + worker message dispatch** (Known Issues #3/#4).
3. **Refresh stale documentation** — 0-byte phase docs, `README.md` v3.16 text, `DESIGN.md` drift.
4. **Repository hygiene** — remove superseded worker copies and `.bak` files.

Do not start a later item while an earlier one is unfinished.

---

## Playwright Status

**GREEN — 40 passed / 0 failed (49.4 s, 2 workers), 2026-12-01.**

```bash
npx playwright test                                  # full suite (gate)
npx playwright test tests/phase5.task5.3.review-workflow.spec.js
npm run test:worker                                  # 5.2.5 + 5.2.6 + 5.2.7
```

Config (`playwright.config.js`): `webServer: npx serve .` on port 3000,
`reuseExistingServer: true`, no `projects` block → default Chromium.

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

`test-results/.last-run.json` is the authoritative last-run record.
`test-logs/regression-145-passed.log` is **stale** — it references specs deleted in `31c759c`.

---

## Known Issues

Ordered by impact. None are currently failing a test, because the suite exercises the
fallback path rather than live inference.

1. **[High] Real OCR never initializes.** `ocr.worker.js:76-77` requests
   `./vendor/ort/ch_PP-OCRv4_det_infer.onnx` and `./vendor/ort/ch_PP-OCRv4_rec_infer.onnx`.
   Those files do not exist. The real ONNX models are `./models/det_ppocr_v4.onnx` (4.7 MB) and
   `./models/rec_ppocr_v4.onnx` (111 MB). Both `InferenceSession.create` calls reject, are caught
   at `ocr.worker.js:89-92`, and the worker reports `READY — Initialized in offline fallback mode`.
   Net effect: the app runs the fallback path and produces no neural OCR text.
2. **[High] Recognition model is 111 MB.** Not viable for a mobile PWA offline cache; also the
   largest single asset in the repository.
3. **[Medium] `index.html` markup damage.** `index.html:100` contains an orphan `</div>` left by
   `44a5d98` (card-scan/live-camera blocks removed). The capture controls the JS expects
   (`$refs.ocrImageInput`, `#ocr-image-input`) are absent from the DOM, so `triggerFilePicker`
   has no reachable target.
4. **[Medium] Worker/UI message-shape mismatch.** Worker posts `{ status, ... }`; `handleWorkerMessage`
   (`index.html:1201`) branches on `msg.type`, falling through to `else if (msg.type)`. Live
   `COMPLETE` payloads therefore never reach `applyWorkerCompletePayload`. Tests bypass this by
   calling `window.applyWorkerCompletePayload` directly.
5. **[Low] Duplicated voice wrapper.** `attachVoiceDefaultsToLeadBindingApp` IIFE appears twice
   (`index.html:1232-1281` and `1292-1341`), wrapping `toggleVoiceCapture` twice.
6. **[Low] Duplicate silence-hold constant.** `voice-capture.js` defines `VOICE_SILENCE_HOLD_MS`
   twice (3,500 ms at line 147, 4,500 ms at line 156); the second wins.
7. **[Low] ASCII-only recognition dictionary.** `CHARACTER_DICT` has 63 entries (blank + 0-9 +
   a-z + A-Z) versus PP-OCRv4's ~6,625-class dictionary. Non-Latin glyphs are silently dropped.
8. **[Low] DESIGN.md drift.** DESIGN.md still specifies a CDN `importScripts`, models under
   `./models`, a 1,000 px canvas cap, and cache `clienthub-v1`; the implementation uses local
   `vendor/ort`, a 1,280 px `maxSide` cap, and cache `clienthub-v9-cache`.
9. **[Low] Stale README.** `README.md` still describes "Vyapar Partner … v3.16", Tesseract.js OCR
   and GitHub Pages hosting.
10. **[Docs] Empty specs.** `PHASE-02`, `PHASE-03`, `PHASE-05`, `PHASE-06`, `PHASE-07`, `PHASE-08`,
    `PHASE-09`, `PHASE-10` are 0 bytes; `PHASE-04-TEXT-RECOGNITION.md.md` has a doubled extension.
11. **[Hygiene] Superseded files at root.** `ocr.worker-v1.js`, `ocr.worker-original.js`,
    `index.html.bak.phase7`, `verify-task-02.js`, `New Text Document.txt` (root, `docs/`, `tests/`).
12. **[Infra] Service-worker precache references unused models** (`./models/det_ppocr_v4.onnx`,
    `./models/rec_ppocr_v4.onnx`), which no code loads. Changing `CORE_ASSETS` requires a
    `CACHE_NAME` bump.

---

## Release Checklist

Run in order; stop at the first failure.

- [ ] Scope review: diff touches only the current task; no future-phase code; no new dependencies.
- [ ] Syntax: `node --check <file>.js` for every changed JS file. **Never** `node --check index.html`.
- [ ] Targeted spec green: `npx playwright test tests/<current>.spec.js`.
- [ ] Full gate green: `npx playwright test` → expect 40/40 (update this count when specs change).
- [ ] If `sw.js` `CORE_ASSETS` or any precached file changed → bump `CACHE_NAME` (`clienthub-v9-cache`).
- [ ] If `ocr.worker.js` model URLs changed → confirm they resolve over `npx serve .`, and state
      explicitly whether the run used real inference or fallback mode.
- [ ] If `index.html` Alpine state changed → re-check `applyWorkerCompletePayload`, dirty-field
      protection, and `window.clienthubResetLead`.
- [ ] Manual smoke: serve, load app, reload offline, save a lead, reload (IndexedDB persistence),
      export CSV/JSON, import JSON, open a `wa.me` link, trigger Voice Capture.
- [ ] `manifest.json` icons resolve (`/icons/icon-192.png`, `/icons/icon-512.png`).
- [ ] Commit message: `feat|fix|test|chore|docs(scope): imperative summary`.
- [ ] Update this file: Current Phase, Current Task, Playwright Status, Known Issues.
