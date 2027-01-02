# ClientHub — Project Context

**Last updated:** 2026-12-19
**Repository HEAD:** `main` at `91add56` (`fix(crm): prevent duplicate Google review IDs`; docs follow-up on top)
**Remote:** `origin/main`
**Working tree at last audit:** Task 15.4 implementation committed; unrelated pre-existing untracked/modified files remain
**Latest verification:** 145 passed / 0 failed local Playwright gate (`npx playwright test tests/ --reporter=line`)
**Resume point:** Task 15.4 (Google review ID collision fix) is complete.
No task is open; choose the next UI/UX slice before writing code. See §Current Task.

> This file is persistent project memory for ClientHubDevAgent. Update the "Current Phase",
> "Current Task", "Playwright Status" and "Known Issues" sections whenever they change.
> Facts here are verified against the repository, not assumed from DESIGN.md.

---

## Resume Brief (read this first)

State at session close, 2026-12-19:

- **Confirmed on physical iPhone and Simulated WebKit (2027-01-02):** Commit `6c6ba4d`
  (`fix(v2): restore plain WASM OCR runtime for iOS memory safety`), tag `v2.17.12`:
  **"ClientHub worked on iPhone and WebKit is terminating and reloading the page repeatedly issue is fixed."**
  The plain WASM ORT runtime (`vendor/ort/ort.wasm.min.js`, `ort-wasm-simd-threaded.wasm`),
  worker disposal on lifecycle/review/reset, and `clienthub-v57-cache` resolved the iOS reload loop.
  Deployed to GitHub Pages and Netlify production (`https://clienthub-crm.netlify.app/`,
  deploy `6b38d9758b3b66c3c7514689`, state `ready`).
- **Latest shipped:** Task 15.4 Google review ID collision fix: generated IDs now combine a
  17-digit millisecond timestamp, a monotonic base-36 sequence and 6 random base-36 characters
  (`review_<stamp>_<seq>_<entropy>`), so rapid same-second adds and batch imports can never
  collide in Alpine's keyed `x-for`; explicit IDs and stored legacy IDs stay untouched. Before
  that: Task 15.3 saved-lead / Google Reviews hierarchy refinement (compact 2 x 2 lead actions,
  shared desktop setup/summary band, paired review form, row status rails), Task 15.2 CRM /
  WhatsApp design-system alignment (tokens and helpers replaced every legacy palette class;
  cache was `clienthub-v30-cache`), Task 15.1 capture-first mobile hierarchy (`7fd4280`),
  Task 14.3 mobile responsiveness follow-up (`2690a7f`), Task 14.2 HubSpot scanner UI refinement
  (`61c4c20`), Task 14.1 three-stage scanner (`6119b8b`), Netlify docs follow-up (`49b954c`),
  Tailwind rebuild / voice stabilization (`ec721c1`), Google Reviews + voice capture repair
  (`c1cc97d`).
- **Gate:** `npx playwright test tests/ --reporter=line` → **145 passed / 0 failed** (local suite).
  Plain `npx playwright test` also picks up `verify-authenticated-pwa.spec.js` (3 production Netlify
  checks behind MABS Team SSO) and is not the local gate. On a loaded machine the heavy OCR specs
  can time out once; re-run a failure in isolation before treating it as a regression.
- **Deployment:** Netlify `https://clienthub-crm.netlify.app/` stays private under MABS Team SSO
  (do not claim anonymous access). GitHub Pages serves the app at
  `https://vinaybhagatd.github.io/vyapar-crm/` with real ONNX inference (`READY — Models loaded and
  sessions created successfully`, ~2.7 s on the INT8 recognition model).
- **Scanner guardrails to keep:** `index.html` may contain no `<style>`; every static class must
  resolve from `vendor/tailwind.css` or `src/styles/tokens.css` (Phase 12.4); `#scan-card-btn` is
  pinned blue `.ch-btn-primary` "Scan Card" and sits above the fixed bottom nav at 320/390 px with
  scanner height >= 400 px; compact phone header stays <= 64 px with subtitle hidden; the Phase 6.4
  review buttons "Save Lead to CRM" and "Save & Queue WhatsApp" remain alongside the sticky header's
  "Save Contact"; scanner text colors stay AA (coral-strong `#C7431F`, teal-ink `#00748C`,
  emerald-ink `#006B5B`, warning-ink `#B45309`).
  Full deviations from the HubSpot brief are recorded in `docs/TASK-14.1-HUBSPOT-SCANNER.md` §3 and
  the refinement rationale in `docs/TASK-14.2-HUBSPOT-SCANNER-REFINEMENT.md`.
- **Do not regress:** the 180 s / 300 s OCR init budgets at the 0.25 MB/s floor, model-derived
  recognition height (32 px), the 6,625-class dictionary, and `padRecognitionBox`. Photo
  conditioning must stay identity-preserving for straight, well-lit cards — asserted in
  `tests/phase10.task10.5.ocr-accuracy-breadth.spec.js`.
- **Next action:** no task is open. Pick the next UI/UX slice (candidates: Voice Capture alignment
  with the token system, capture-form density polish) before writing code; nothing is blocked.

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
| Offline cache | `sw.js`, cache name `clienthub-v29-cache` | Core assets `addAll` (must succeed), heavy assets `Promise.allSettled` (best effort); precaches `ocr-character-dict.js`, `ocr-image-preprocess.js` and `models/rec_ppocr_v4_int8.onnx` |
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
| Init | `handleInit`, `withInitTimeout` | Loads `./models/det_ppocr_v4.onnx` (30 s budget) then `./models/rec_ppocr_v4_int8.onnx` (120 s); any failure is caught and reported as `READY` (fallback mode) |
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

**Phase 10 — Release hardening: COMPLETE (Tasks 10.1–10.5 shipped).**

Phase 5 — Deterministic Lead Entity Extraction & Validation: **CLOSED** (2026-12-01).

| Task | Scope | State |
| :--- | :--- | :--- |
| 10.1 | OCR model wiring, dictionary, geometry, capture UI, live dispatch | **Complete — `72bde6c`, guarded by `tests/phase10.task10.1.ocr-model-wiring.spec.js`** |
| 10.2 | Documentation reality refresh (`DESIGN.md`, `README.md`, phase docs) | **Complete — `67de306`, docs only** |
| 10.3 | Repository hygiene (superseded workers, `.bak`, empty text files) | **Complete — `a116b7b`, no behaviour change** |
| 10.4 | Recognition model size / offline-cache strategy | **Complete — INT8 QDQ model, 111.6 MB → 37.6 MB, text-identical** |
| 10.5 | OCR accuracy breadth (photos, rotation, non-Latin) | **Complete — deskew + contrast conditioning, CJK asserted, `clienthub-v12-cache`** |
| 10.6–10.9 | Pages deploy, subpath portability, workspace tabs, OCR init budgets, header modernization | **Complete (all on `main`; `clienthub-v16-cache` era)** |

**Phase 14 — HubSpot-style business card scanner + mobile polish: Tasks 14.1–14.3 complete (2026-12-18).**

| Task | Scope | State |
| :--- | :--- | :--- |
| 14.1 | Three-stage business card scanner (capture / scanning / review) | **Complete — `6119b8b`, guarded by `tests/phase14.task14.1.hubspot-scanner.spec.js`** |
| 14.2 | Scanner UI refinement (vignette, contrast, error state, desktop composition, mobile polish) | **Complete — `61c4c20`, guarded by `tests/phase14.task14.2.hubspot-scanner-refinement.spec.js`** |
| 14.3 | Remaining mobile gaps: 44 px CRM/WhatsApp targets, compact scanner density, 320 px dock | **Complete - `2690a7f`, guarded by `tests/phase14.task14.3.mobile-responsiveness.spec.js`** |

**Phase 15 - UI/UX superiority: Tasks 15.1-15.4 complete (2026-12-18 / 2026-12-19).**

| Task | Scope | State |
| :--- | :--- | :--- |
| 15.1 | Capture-first mobile hierarchy (scanner above the fold, compact header/density) | **Complete - `7fd4280`, guarded by `tests/phase15.task15.1.capture-hierarchy.spec.js`** |
| 15.2 | CRM / WhatsApp design-system alignment (token surfaces, semantic state, flat actions) | **Complete - `b5a82ab`, guarded by `tests/phase15.task15.2.crm-whatsapp-alignment.spec.js`** |
| 15.3 | Saved-lead + Google Reviews hierarchy (2 x 2 compact row actions, shared desktop setup/summary band, paired review form, row status rails) | **Complete - `b5b5372`, guarded by `tests/phase15.task15.3.lead-review-hierarchy.spec.js`** |
| 15.4 | Google review ID collision fix (millisecond stamp + monotonic base-36 sequence + random entropy; explicit and legacy IDs stable) | **Complete - `91add56`, guarded by `tests/phase15.task15.4.google-review-id-collisions.spec.js`** |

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

**None open.** Task 15.4 (Google review ID collision fix) shipped 2026-12-19 (`91add56`).
Task 15.3 (saved-lead / Google Reviews hierarchy refinement) shipped 2026-12-19
(`b5b5372`). Task 15.2 (CRM / WhatsApp design-system alignment) shipped 2026-12-19 (`b5a82ab`).
Task 15.1 (capture-first mobile hierarchy) shipped 2026-12-18 (`7fd4280`).
Task 14.3 (mobile responsiveness follow-up) shipped 2026-12-18 (`2690a7f`).
Task 14.2 (scanner UI refinement) shipped 2026-12-18 (`61c4c20`);
Task 14.1 (HubSpot-style business card scanner) shipped 2026-12-16 (`6119b8b`).
Task 10.9 (OCR init budgets) shipped 2026-12-06; Task 10.8 (workspace tabs) shipped
2026-12-06; Task 10.7 (subpath portability) and Task 10.6 (Pages deploy) shipped 2026-12-05;
Tasks 10.1-10.3 shipped 2026-12-02; Phase 5 closed 2026-12-01.

**Task 15.4 - Google review ID collision fix - COMPLETE (gate 145/145).**

- `google-reviews.js` `normalizeReview` now generates IDs from a new module-level
  `reviewIdSequence` counter and `buildReviewId(nowIso)`:
  `review_<17-digit millisecond stamp>_<base36 sequence>_<6 random base36 chars>` (stamp padded
  if short, `Date.now()` fallback when no digits exist). Explicit `ID` / `id` values remain
  untouched; legacy stored IDs stay valid with no migration.
- Rapid same-second `addGoogleReview()` calls and batch `parseReviewImport` rows now get distinct
  IDs, so Alpine's keyed `x-for` no longer sees duplicate keys and per-ID status updates affect
  only the targeted review. Count / average / pending / negative summary semantics unchanged.
- `sw.js` cache `clienthub-v31-cache` -> `clienthub-v32-cache` (helper is precached); 15 existing
  references across 14 specs updated in the implementation commit. New
  `tests/phase15.task15.4.google-review-id-collisions.spec.js` (4 tests); full local gate
  145 passed / 0 failed. Details: `docs/TASK-15.4-GOOGLE-REVIEW-ID-COLLISIONS.md`.

**Task 15.3 - Saved-lead and Google Reviews hierarchy refinement - COMPLETE (gate 141/141).**

- Saved-lead rows use `.ch-lead-row` / `__head` / `__meta` / `__actions`; compact <= 639 px
  actions form a 2 x 2 grid (WhatsApp + Request Review, Edit + Delete) with 44 px buttons and a
  hairline divider; desktop keeps actions on one right rail, rows 79 px.
- Row status `<select>`s (saved leads + reviews) use `.ch-row-status`: 32 px desktop fine-pointer
  rhythm, 44 px compact / coarse, 8 px control radius, unchanged bindings.
- Google Reviews wraps setup + Save row in `.ch-google-setup`, setup + 2 x 2 `#google-review-summary`
  share one desktop band (`.ch-google-top`), stack on phones; panel 461 px desktop (was 549).
- Add-review form keeps the desktop four-column row, pairs rating + reviewer from 360 px (text +
  Add Review span full width), and stays single column at 320 px; compact rating right padding
  4 px keeps "5 - Excellent" legible.
- Review rows use `.ch-review-row` grid: compact puts status beside author/rating on the top line
  and full-width text below (rows 79 / 95 px), desktop puts status in a right rail (rows 59 px).
- `sw.js` cache `clienthub-v30-cache` -> `clienthub-v31-cache`; 14 existing references across 13
  specs updated in the implementation commit. New
  `tests/phase15.task15.3.lead-review-hierarchy.spec.js` (4 tests); full local gate 141 passed /
  0 failed. Details: `docs/TASK-15.3-LEAD-REVIEW-HIERARCHY.md`.
- Pre-existing bug noted for follow-up: Google review IDs are generated from second-resolution
  timestamps, so adding two reviews in the same second yields duplicate `:key` values and an
  Alpine `x-for` page error.

**Task 15.2 - CRM / WhatsApp design-system alignment - COMPLETE (gate 137/137).**

- Replaced every legacy `slate` / `amber` / `emerald` / `rose` / `white` palette class in
  `#tab-panel-crm` and `#tab-panel-whatsapp` with ClientHub tokens; CRM root gains `space-y-3`.
- Added column-0 token helpers in `src/styles/tokens.css`: `.ch-text-muted`,
  `.ch-text-warning`, `.ch-list`, `.ch-stat--warning` / `--danger` / `--success` /
  `--action` / `.ch-stat__detail`, `.ch-action` + `--success` / `--warning` / `--danger` /
  `--accent` / `--ghost` / `--chip`, `.ch-file`, `.ch-check` checkbox accent, and compact
  <= 639 px `.ch-btn` / `.ch-action.ch-tap` 44 px minimums (including fine pointers).
- Google Reviews is a neutral `.ch-panel` with `.ch-btn--accent` Open Review; Google tiles and
  CRM counters are neutral `.ch-stat` tiles with semantic borders / labels only; saved leads and
  reviews use `.ch-list`; row actions use white `.ch-action` variants with semantic ink; WhatsApp
  preset / queue use `.ch-panel`; Open Next uses `.ch-btn-whatsapp`; session pill keeps
  `.ch-pill--success`; token chips remain five `.ch-tap.font-mono` 24 px desktop / 44 px compact.
- Existing ID theme overrides moved from raw `#fbfcff` / `#f8fafc` / `#f7faff` to
  `var(--ch-surface-subtle)`; `#crm-summary-counters > *` now sets only `min-height: 76px` so
  `.ch-stat--*` borders apply.
- `sw.js` cache `clienthub-v29-cache` -> `clienthub-v30-cache`; 13 existing references across
  12 specs updated in the implementation commit.
- Five new Playwright tests in `tests/phase15.task15.2.crm-whatsapp-alignment.spec.js`; full local
  suite 137 passed / 0 failed. Details: `docs/TASK-15.2-CRM-WHATSAPP-ALIGNMENT.md`.

**Task 15.1 - Capture-first mobile hierarchy - COMPLETE (gate 132/132).**

- Reordered `#clienthub-lead-panel` so the DOM and visual order is: status bar -> scanner -> error /
  save / dedup feedback -> review summary -> backup reminder -> workspace tabs. Global feedback
  stays outside the tab panels; the primary Scan Card action now sits above the fixed bottom nav on
  390 x 844 and 320 x 720 phones.
- Compact <= 479 px header: `min-height: 0`, `10px 12px` padding, 32 px logo, subtitle hidden so
  the row is 54 px tall; desktop keeps the subtitle and original header.
- Compact <= 639 px density: 10 px panel child spacing via `#clienthub-lead-panel > ...` override of
  `space-y-5`, trimmed status/review/backup paddings and type, full-width backup action row with
  three 44 px single-row buttons, backup buttons use 8 px inline padding at <= 359 px.
- `.ch-hs-viewfinder` minimum drops from `clamp(420px, 62vh, 560px)` to 400 px on phones with stage
  gap 8 px and padding `12px 0 8px`; scanner stays >= 400 px at 320 and 390 px, 72 px shutter and
  one-line "Scan Card" preserved.
- `sw.js` cache `clienthub-v28-cache` -> `clienthub-v29-cache`; 11 existing cache pins updated.
- Four new Playwright tests in `tests/phase15.task15.1.capture-hierarchy.spec.js`; full local suite
  132 passed / 0 failed. Details: `docs/TASK-15.1-CAPTURE-HIERARCHY.md`.

**Task 14.3 — Mobile responsiveness follow-up — COMPLETE (gate 128/128).**

- `#ch-card-scanner` gained `x-show="!isCompactViewport || activeTab === 'capture'"`; compact CRM and
  WhatsApp tabs no longer reserve the 448-525 px scanner above the workspace, while Capture and
  desktop (>= 640 px) keep it visible with state preserved.
- Added top-level `.ch-tap` and `.ch-check` helpers in `src/styles/tokens.css`, sized only under
  `@media (max-width: 639px), (pointer: coarse)`: `.ch-tap` gets 44 x 44 minimums, `.ch-check`
  becomes a 44 px label row with a 20 px checkbox. Applied to CRM exports/refresh/Open Review/Clear
  Filters, saved-lead row actions, five WhatsApp token chips, Open Next/Batch Open/Reset session, and
  both queue checkbox labels; CRM action rows wrap at 320 px.
- `@media (max-width: 359px)` tightens the dock to 6 px gaps / 10 px padding and renders
  `.ch-hs-dock__primary` at 12 px / 8 px inline padding with `white-space: nowrap`, so "Scan Card"
  stays one line at 74 x 44 px beside the unchanged 72 px shutter.
- `sw.js` cache `clienthub-v27-cache` -> `clienthub-v28-cache`; 10 existing cache pins updated.
- Four new Playwright tests in `tests/phase14.task14.3.mobile-responsiveness.spec.js`; full local
  suite 128 passed / 0 failed. Details: `docs/TASK-14.3-MOBILE-RESPONSIVENESS.md`.

**Task 14.2 — HubSpot scanner UI refinement — COMPLETE (gate 124/124).**

- Replaced `.ch-hs-card-frame`'s 9999 px box-shadow with a clipped `.ch-hs-viewfinder__stage::before`
  vignette (z-index 0, stage isolated); frame z-index 1 opaque `#0B1623`; helper/progress/error/engine
  badge z-index 2; dock and bar z-index 3.
- Added AA tokens and visible confidence labels ("High confidence" / "Needs review" / "Missing")
  beside each dot, plus `jobTitle` confidence tracking; slim 28 px painted disc inside 44 px coarse
  clear hit targets.
- Added `workerFailed` state, `role="alert"` error panel with "Retry OCR" / "Choose another photo",
  `retryWorker()`, capture-stage failure handling with preview kept, "OCR unavailable" engine badge,
  and "No text detected" thumbnail badge; `startScanner()` prevents unhandled init rejections.
- Review header switched to flex for 320 px fit; actions single-column full width below 480 px;
  snippet helper/target row tint and ARIA labels; dock locked and `aria-busy` while scanning.
- Desktop: capture centered max 680 px, review max 960 px two-column at >= 960 px via
  `.ch-hs-review__layout` media/details wrappers.
- `sw.js` cache `clienthub-v26-cache` -> `clienthub-v27-cache`; eight existing cache pins plus the
  Task 14.1 cache/contrast pins updated in the same commit.
- Seven new Playwright tests in `tests/phase14.task14.2.hubspot-scanner-refinement.spec.js`; full
  local suite 124 passed / 0 failed. Details: `docs/TASK-14.2-HUBSPOT-SCANNER-REFINEMENT.md`.

**Task 14.1 — HubSpot-style business card scanner — COMPLETE (gate 117/117).**

- Restyled the inline scanner in `#ch-card-scanner` as `capture` → `scanning` → `review`:
  dark `#0B1623` viewfinder with CR80 1.75:1 reticle, four white corner brackets turning emerald
  when aligned, helper/progress pills, `#0F1E2E` dock with 72 px shutter and blue `#scan-card-btn`;
  review uses a sticky white Retake / Review Contact / Save Contact header, collapsible thumbnail,
  five property rows (`ch-hs-field`, 16 px inputs, confidence dots, clear buttons, 44 px taps),
  snippet chips with an assign-to-field selector, and the existing footer save actions.
- Scanner CSS is appended to `src/styles/tokens.css` as `ch-hs-*` (no `<style>`, no new file, no
  external URL); `sw.js` bumps `clienthub-v26-cache` and eight cache-literal pins updated together.
- `window.cardScannerComponent` moves `stage` from `"idle"` to `"capture"` and adds `cardAligned`,
  `thumbExpanded`, `openCamera()`, `openGallery()`, `clearField()`, `fieldState()`,
  `assignChipToField()`. The dead duplicate `cardScannerComponent()` block was removed.
- Five new Playwright tests in `tests/phase14.task14.1.hubspot-scanner.spec.js`; full local suite
  117 passed / 0 failed. Details and guard-driven deviations: `docs/TASK-14.1-HUBSPOT-SCANNER.md`.

**Task 10.9 — OCR init budgets and first-run loading feedback — COMPLETE (gate 73/73).**

Cold first visits used to fall back on slow links. Root cause, measured: the 30 s **detector** budget
also had to carry the ORT WASM runtime that ORT fetches lazily inside the first
`InferenceSession.create`, so that phase transferred 29,520,971 (jsep.wasm) + 4,745,517 (det model)
= 34.3 MB and needed ~62 s at the ~550 KB/s measured from Pages.

| File | Change |
| :--- | :--- |
| `ocr.worker.js` | `DET_INIT_TIMEOUT_MS` 30 s → **180 s**, `REC_INIT_TIMEOUT_MS` 120 s → **300 s**, plus `INIT_BUDGET_FLOOR_BYTES_PER_SEC = 250000` as the documented design floor; two additive `INIT_PROGRESS` messages (`detector` before det create, `recogniser` before rec create) |
| `index.html` | `initHintMessage` state + `INIT_PROGRESS` branch (does not touch `ocrStatus`) + `#ocr-loading-hint` element beside `#ocr-status` |
| `sw.js` | `HEAVY_ASSETS` keeps only `ort-wasm-simd-threaded.jsep.wasm` + the two models (three never-used WASM variants dropped from precache, −61.4 MB of install traffic competing with worker INIT; files stay in the artifact); `CACHE_NAME` → `clienthub-v16-cache` |
| `tests/phase10.task10.9.ocr-init-budgets.spec.js` | New, 5 tests |
| 7.5.1 / 10.7 / 10.8 specs | One cache literal each, `v15` → `v16` |

Verification is **measured, not just structural**. With the project served at 550 KB/s (throttled
streaming server, the failing case): `INIT_PROGRESS detector` at 1.3 s, `recogniser` at 68.1 s,
`READY — Models loaded and sessions created successfully` at **140.4 s**, no fallback. The old 30 s
budget aborted at 31 s, which is exactly the reported symptom. Under the new budgets the detector
phase (66.8 s actual) and recogniser phase (72.3 s actual) both fit.

**Task 10.8 — Workspace tabs — COMPLETE (gate 68/68).**

`#clienthub-lead-panel` was one continuous column (~1,379 lines): capture, CRM and outreach controls
stacked, with only anchor links between them. It is now an ARIA tab list
(`#workspace-tablist`: Capture / Leads / CRM / WhatsApp Outreach) over three `role="tabpanel"`
regions, with **visibility governed by viewport**:

| Viewport | Behaviour |
| :--- | :--- |
| `max-width: 639px` | One panel at a time, default *Capture*; tab click hides the other two |
| `≥ 640px` | All three panels stay visible; the tab list selects and scrolls (progressive focus) |

Two constraints shaped that decision. `index.html` may contain **no `<style`** (7.5.1 guard), and
`vendor/tailwind.css` has no `hidden`, `sm:block`, `sticky` or `min-h-[44px]` — so responsive hiding
is impossible in CSS and tab buttons carry `style="min-height:44px"` inline. Hiding panels at all
viewports would have broken `phase6.task6.3b`, `phase6.task6.4` and `phase7.task7.1`, which click
`#saved-leads-list` buttons without touching a tab.

| File | Change |
| :--- | :--- |
| `index.html` | Tab list + 3 tab panels; WhatsApp block moved after the lead list so panels are contiguous; `activeTab` / `isCompactViewport` / `setActiveTab` / `isTabVisible` / `syncViewportMode` added; `initApp` subscribes to `matchMedia`; bottom nav calls `window.clienthubSetTab`; always-visible status, review, backup and notice bars kept outside the panels |
| `sw.js` | `CACHE_NAME` → `clienthub-v15-cache` (`index.html` is a precached core asset) |
| `tests/phase10.task10.8.workspace-tabs.spec.js` | New, 4 tests: ARIA wiring + desktop all-visible + 44 px targets; phone single-panel focus + bottom nav; save/persistence/delete across tabs; markup hygiene + cache bump |
| `tests/phase10.task10.7…` and `tests/phase7.task7.5.1…` | One literal each, `v14` → `v15`; every other assertion untouched |
| `docs/TASK-10.8-WORKSPACE-TABS.md` | New spec, written before the code |

Measured: gate **68/68** (64 previous + 4 new), 1.4 min. No change to `ocr.worker.js`, IndexedDB,
the CRM schema, `manifest.json` or any helper module.

**Task 10.7 — Subpath-portable asset paths — COMPLETE (gate 64/64).**

Once Task 10.6 made Pages serve the artifact, the live site was still unusable: `index.html`
referenced 14 assets with **root-absolute** paths (`/vendor/alpine.min.js`, `/crm-*.js`,
`register('/sw.js')`, `/manifest.json`). A GitHub Pages project site is served from `/vyapar-crm/`,
so every one of those resolved to the domain root and 404'd — `window.Alpine` was `undefined`, the
panel never mounted, the header rendered transparent and `#ocr-status` stayed `IDLE`, while the
worker (already relative) reported `READY`. Measured, then fixed:

| File | Change |
| :--- | :--- |
| `index.html` | 13 `href`/`src` values → relative; `register('./sw.js')` so the SW scope is the deployment directory |
| `manifest.json` | `start_url: "./index.html"`, `scope: "./"`, relative icon sources |
| `sw.js` | `CACHE_NAME` → `clienthub-v14-cache` (two precached core assets changed) |
| `DESIGN.md`, `README.md` | Hosting rows corrected: no longer claims root-absolute paths or that subpath hosting needs rewrites |

Guard: `tests/phase10.task10.7.subpath-portability.spec.js` — asserts no root-absolute asset
references, and boots the app from a `/vyapar-crm/` prefix asserting Alpine mounts, `slate-900`
header computes, both CRM globals exist, the SW registers at `/vyapar-crm/`, `#ocr-status` reaches
`READY`, and zero requests 404 inside the deployment directory. Two existing assertions were
updated deliberately (the header spec's absolute icon `src`, and its pinned cache name); every other
assertion in that spec is untouched.

**Task 10.6 — GitHub Pages LFS deploy fix — COMPLETE (CI only, gate 62/62).**

The deployed site had never scanned: `https://vinaybhagatd.github.io/vyapar-crm/models/*.onnx`
returned **132/134-byte Git LFS pointers**, because `.gitattributes` routes `*.onnx` to LFS and
`actions/checkout@v4` does not fetch LFS by default. ORT received text instead of a graph, the worker
fell back, and the UI still said `READY`. Fixed with `lfs: true` on checkout plus a
`Verify LFS models were fetched` step that fails the job when either model is ≤ 1 MB. Guarded by
`tests/phase10.task10.6.pages-lfs-deploy.spec.js`. The branch was reconciled with `origin/main`
(`2937d37`, a superseded 2026-12-02 docs snapshot) via `git merge -s ours` so the newer state was
not regressed.

**The LFS fix was necessary but not sufficient.** After `ecf6cdd` deployed, the live `.onnx` files
were still 132/134-byte pointers. The repository setting `build_type` was `legacy`
(`source: {branch: main, path: /}`), so Pages published a **Jekyll v3.10.0 build of the branch tree**
— which stores LFS pointers — and the `pages-build-deployment` run that GitHub creates for every push
finished *after* our artifact deploy and won. Evidence: `/docs/START-TASK.html` returns Jekyll output
for a file that is not tracked, and two runs exist per push. Fixed by
`PUT /repos/…/pages {"build_type":"workflow"}` (now `workflow`) plus a `workflow_dispatch:` trigger.
This is why scanning had never worked on the live site at *any* commit.

**Task 7.5.1 — Header modernization — COMPLETE (presentation only, gate 60/60).**

Spec: `docs/TASK-7.5.1-HEADER-MODERNIZATION.md` (written before the code because no 7.5.1 document
existed). The header is now a dark slate identity card (`bg-slate-900`, white title, `slate-400`
subtitle, `rounded-xl`, `p-4`, `shadow-sm`) inside the existing `<main>`; the emerald "Offline Ready"
pill is unchanged. No DOM restructuring, no JS, no new dependency, no `<style>` block.

Hard constraint discovered while implementing: `vendor/tailwind.css` is prebuilt with only **154
selectors**. `max-w-4xl`, `max-w-7xl`, `sticky`, `top-0`, `z-50`, `backdrop-blur`, `rounded-2xl`,
`shadow-xs`, `py-3` and `py-4` do **not** exist there, so they render as no-ops. The new header uses
only verified classes (`bg-slate-900`, `text-white`, `text-slate-400`, `rounded-xl`, `p-4`,
`shadow-sm`, `flex-wrap`, `gap-3`).

`sw.js` `CACHE_NAME` → `clienthub-v13-cache` because `index.html` is a precached core asset.
Guarded by `tests/phase7.task7.5.1.header-modernization.spec.js` (2 tests): dark background + white
title computed, structure and ids intact, no overflow at 390 × 844, no `<style>` after `</html>`,
and cache name bumped.

**Task 10.3 — Repository hygiene — COMPLETE (no behaviour change, gate 44/44).**

Each candidate was grepped across `.js`, `.html`, `.json`, `.md`, `tests/` and `docs/` first; the only
matches were this file's own Known-Issues list. Deleted with `git rm`:

| File | Why it was stale |
| :--- | :--- |
| `ocr.worker-v1.js` | Superseded worker copy (pre-Phase-4 wiring) |
| `ocr.worker-original.js` | Pre-refactor worker copy |
| `index.html.bak.phase7` | Editor backup of the UI; recoverable from git history |
| `verify-task-02.js` | One-off `content.includes(...)` string check, superseded by the Playwright suite |
| `New Text Document.txt` × 4 | Empty placeholders in root, `docs/`, `tests/`, `.github/workflows/` |

Deliberately **kept**:

- `archive/` — git-ignored local scratch (retired tests, one-off verifiers). Never served.
- Content assets: `Podcast-1-Turn_Business_Cards_Into_Instant_Deals.m4a`,
  `Vyapar Partner Suite User Guide.pdf`, `Icon-ClientHub-v1.1.png`, `import_vyapar_leads.csv`.
- `.github/workflows/deploy.yml` — **live** GitHub Pages deployment on push to `main`. This corrected
  a 10.2 inaccuracy: README/DESIGN now state that Pages deployment exists rather than claiming it
  was removed.

**Task 10.4 — quantised recognition model — COMPLETE (Option A).**

| Option | Effect | Outcome |
| :--- | :--- | :--- |
| **A. Quantised recognition model** | Smaller asset, keeps full offline-first behaviour | **Chosen and shipped** |
| B. Stop precaching the recogniser; load on first scan | Fast install; OCR needs one online scan per device | Rejected — breaks offline-first |
| C. Leave as-is | No work | Rejected — 111 MB on every device |

Implementation:

- `scripts/quantize-recognition-model.py` (build-time only; needs `onnx`, `onnxruntime`, `numpy`,
  `Pillow`). Lifts the model's `Constant` weights into initializers, calibrates at `1×3×32×320`,
  QDQ-quantises `Conv`/`MatMul`/`Gemm` (per-channel INT8 weights, QUInt8 activations), upgrades to
  opset 13 for per-channel `DequantizeLinear`, restores dynamic batch/width, and strips the
  calibration `value_info` that otherwise logs a stale-shape warning per inference.
- `models/rec_ppocr_v4_int8.onnx` — 37.6 MB (from 111.6 MB). The float source stays in the repository
  for provenance and parity checks but is never fetched by the client.
- `ocr.worker.js` `REC_MODEL_PATH` → `./models/rec_ppocr_v4_int8.onnx`; `sw.js` `HEAVY_ASSETS` and
  `CACHE_NAME` (`clienthub-v11-cache`) updated.
- Verified: `--verify` shows identical decoded text on 8/8 realistic lines (mean per-timestep argmax
  agreement 0.988); the browser end-to-end spec still asserts exact name/company/phone/email and
  confidence 100. Measured warm: `INIT` ~2.7 s, `RUN_OCR` ~3.6 s, zero console errors.

**Task 10.5 — OCR accuracy breadth — COMPLETE.**

Two failure modes were addressed, both before detection, with no new dependency:

1. **Camera roll.** `estimateSkewAngle` builds a ≤320 px grayscale copy, extracts Sobel edge
   magnitudes (gradient-based, so a broad shadow gradient is not mistaken for ink), and searches
   projection-profile scores over ±15° (2° coarse, 0.5° fine). An estimate ≥ 1° that improves the
   score by ≥ 6 % triggers `rotateImageData` (bilinear, white letterbox).
2. **Under-exposure.** `normalizeIllumination` stretches the 1 %/99 % luminance range when it is
   compressed, and returns the input untouched when the image is already full-range or nearly flat.

`ocr-image-preprocess.js` is DOM-free and shared by the worker (`importScripts`) and the specs
(`require`). The worker conditions the image once, then runs detection, box scaling and cropping in
the conditioned coordinate space; `COMPLETE` carries
`preprocessing: { skewAngle, rotationApplied, contrastNormalized }`. Straight, well-lit cards keep
the identical `ImageData` reference, so the existing 10.1 path is unchanged.

`sw.js` precaches the module and bumps `CACHE_NAME` to `clienthub-v12-cache`. The Phase 5.2.9 guard
now expects three `importScripts` calls (ORT, dictionary, conditioning) instead of two — the only
reason that spec changed.

Non-Latin: the 6,625-class `ppocr_keys_v1` dictionary already contains CJK, so the work was evidence
rather than new decoding. The end-to-end spec asserts `王小明` and `上海贸易有限公司` survive CTC
decoding and appear in `lead.rawText`; email and phone extraction still work. Name/company
heuristics remain Latin-oriented and that limitation is documented, not hidden.

Measured on the real models: an 8° card estimates 7.5° and yields confidence 100; a low-contrast
noisy photo normalises and yields confidence 100; the Chinese card decodes verbatim. Full gate
**58/58**.

---

## Playwright Status

**Local suite green - 145 passed / 0 failed, 2026-12-19.**
The authenticated production-only Netlify spec is excluded from the local `tests/` gate because the
MABS Team site remains intentionally private under SSO.

```bash
npx playwright test tests/ --reporter=line           # local gate (145 tests)
npx playwright test tests/phase10.task10.1.ocr-model-wiring.spec.js
npx playwright test tests/phase10.task10.5.ocr-accuracy-breadth.spec.js
npx playwright test tests/phase5.task5.3.review-workflow.spec.js
npm run test:worker                                  # 5.2.5 + 5.2.6 + 5.2.7
```

Config (`playwright.config.js`): `webServer: npx serve .` on port 3000,
`reuseExistingServer: true`, no `projects` block → default Chromium.

Suite runtime is ~2–3 min (quiet machine) with two specs loading live ONNX sessions (10.1 and 10.5);
every other spec still exercises the fallback path. On a loaded machine the heavy specs can hit
their timeouts, so re-run a failure in isolation before treating it as a regression. The count
includes the Phase 5.2.8/5.2.9 no-storage/no-UI specs (`e9eecfd`, `d5663cf`).

> If a hand-rolled spec server is added, it **must** map `.mjs → text/javascript` and
> `.onnx → application/octet-stream` and send `Content-Length`. Without the `.mjs` type, ORT
> cannot import its WASM glue and silently falls back; without `Content-Length`, the model fetch
> stalls. Both failure modes were hit and fixed while writing the 10.1 spec.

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
| `phase10.task10.5.ocr-accuracy-breadth.spec.js` | Skew estimate/rotation, contrast stretch, identity path, CJK decode, worker/cache wiring, rotated + noisy + CJK end to end |
| `phase7.task7.5.1.header-modernization.spec.js` | Dark header applied, structure/ids intact, no overflow, clean markup, cache bump |
| `phase10.task10.6.pages-lfs-deploy.spec.js` | Workflow checks out LFS + guards pointers; local models are real binaries |
| `phase10.task10.7.subpath-portability.spec.js` | No root-absolute asset refs; app boots, styles, mounts and registers its SW from a `/vyapar-crm/` prefix with zero 404s |
| `phase10.task10.8.workspace-tabs.spec.js` | Accessible 3-tab workspace: ARIA wiring, 44 px tab targets, all panels visible on desktop, one panel at a time on a phone, bottom-nav tab switching, save/persistence/delete across tabs, markup hygiene |
| `phase10.task10.9.ocr-init-budgets.spec.js` | Init budgets cover the real phase payload at the 0.25 MB/s floor; `INIT_PROGRESS` arrives before `READY`; first-run hint shows/hides without changing `#ocr-status`; SW precaches only the jsep variant and bumps to `v16`; markup hygiene |
| `google-reviews.spec.js` | Google Reviews panel setup, review entry, summary and Place-ID review link |
| `phase8.voice-capture.spec.js` | Unsupported browser status, voice transcript autofill, fragmented transcript cleanup, Save Lead persistence and Reset Lead clearing |
| `phase14.task14.1.hubspot-scanner.spec.js` | Three-stage scanner: local CSS/cache, capture viewfinder geometry + 72 px shutter, scanning reticle/scan line, review sticky header + fields + snippets + lead save, 44 px taps / no overflow |
| `phase14.task14.2.hubspot-scanner-refinement.spec.js` | Clipped vignette stacking, AA contrast / status labels / `jobTitle` / no-text badge, 320 px header + stacked actions + clear disc, failure alert/retry/capture stay, snippet target + scanning lock, desktop 680/960 px two-column |
| `phase14.task14.3.mobile-responsiveness.spec.js` | `.ch-tap` / `.ch-check` static contract + cache pin, compact scanner hidden outside Capture and restored on Capture/desktop, >= 44 px CRM/WhatsApp controls at 320/390 px across seeded states, 320 px dock one-line Scan Card with 72 px shutter and no overflow |
| `phase15.task15.1.capture-hierarchy.spec.js` | Capture-first shell order, scanner/Scan Card above the fixed bottom nav at 390 and 320 px with <= 64 px header, >= 400 px scanner, single-row 44 px backup actions, outside-panel feedback, desktop 680 x 560 scanner and 36 px fine-pointer controls |
| `phase15.task15.2.crm-whatsapp-alignment.spec.js` | CRM / WhatsApp token-only markup, column-0 helpers, semantic surfaces, flat zero-shadow panels, 44 px compact controls, desktop 36 px buttons |
| `phase15.task15.3.lead-review-hierarchy.spec.js` | Saved-lead row 2 x 2 compact actions / desktop action rail, 32 px desktop / 44 px compact row status, Google setup + 2 x 2 summary band, paired review form from 360 px, compact top-line review status + full-width text, flows and cache v31 |
| `phase15.task15.4.google-review-id-collisions.spec.js` | Unique generated review IDs across same-timestamp calls / imports / reloads, explicit and legacy ID preservation, rapid same-second UI adds with zero page errors + targeted status update, v32 cache pin |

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

1. **[Deployment] `.mjs` must be served as JavaScript.** ORT dynamically imports
   `ort-wasm-simd-threaded.jsep.mjs`; a host returning `application/octet-stream` makes the WASM
   backend unavailable and inference silently falls back. `npx serve`, Netlify and GitHub Pages are
   correct; hand-rolled test servers need an explicit `.mjs` MIME entry.
2. **[Infra] Service-worker caching.** `clienthub-v32-cache` precaches core assets with `addAll`
   (must succeed) and heavy WASM/ONNX with `Promise.allSettled` (best effort, no retry until next
   fetch). Any `CORE_ASSETS` change requires a `CACHE_NAME` bump.
3. **[Low] Placeholder icons.** `icons/icon-192.png` (546 B) and `icons/icon-512.png` (1.9 KB) are
   functional placeholders, not designed artwork.
4. **[Low] OCR spacing edge case.** Country-code + number can lose a space
   (`+91 98765 43210` → `+9198765 43210`). Digit-only validation absorbs it, so autofill and
   confidence are unaffected; documented rather than fixed to avoid destabilising recognition.
5. **[Low] Duplicate upload entry points.** The capture top bar keeps its 44 px upload icon alongside
   the dock "Upload from gallery" action for symmetry and the Task 14.1 tap-target guard; both call
   `openGallery()`. Deliberately kept in Task 14.2.
6. **[Low] Duplicate upload entry points.** The capture top bar keeps its 44 px upload icon alongside
   the dock "Upload from gallery" action for symmetry and the Task 14.1 tap-target guard; both call
   `openGallery()`. Deliberately kept in Task 14.2.

### Resolved - 2026-12-19 (Task 15.4, Google review ID collisions)

- **Generated Google review IDs collided within one second.** `normalizeReview` derived IDs from
  `nowIso` with second resolution (`review_YYYYMMDDHHMMSS`), so adding two reviews in the same
  second produced duplicate Alpine `x-for :key` values and a page error
  (`Cannot read properties of undefined (reading 'after')`). Fixed by generating
  `review_<17-digit stamp>_<base36 seq>_<6 random base36 chars>` via `buildReviewId` with a
  monotonic sequence counter; explicit and stored legacy IDs are preserved unchanged. Guarded by
  `tests/phase15.task15.4.google-review-id-collisions.spec.js`.

### Resolved — 2026-12-05 (Task 10.7, subpath deployment)

- **Every UI asset 404'd under `/vyapar-crm/`.** `index.html` referenced 14 assets root-absolutely
  (`/vendor/alpine.min.js`, `/crm-*.js`, `register('/sw.js')`, `/manifest.json`) and `manifest.json`
  used `start_url: "/index.html"` / `scope: "/"`. A Pages project site is served from a subpath, so
  Alpine never loaded, the panel never mounted and the header stayed transparent while OCR still
  reported `READY`. All references are now deployment-relative and the SW scope follows the
  deployment directory. Guard: `tests/phase10.task10.7.subpath-portability.spec.js`.

### Resolved — 2026-12-05 (Task 10.6, GitHub Pages deployment)

- **The deployed site never scanned.** `https://vinaybhagatd.github.io/vyapar-crm/models/*.onnx`
  served 132/134-byte Git LFS pointers, so ORT failed and the worker fell back while the UI still
  said `READY`. Two causes, both required: (1) `.gitattributes` routes `*.onnx` to LFS and
  `actions/checkout@v4` does not fetch LFS by default; (2) Pages `build_type` was `legacy`, so the
  served site was a **Jekyll build of the `main` tree** (LFS pointers) and the artifact was never
  published. Fix: `lfs: true` on checkout, a size guard that fails the job on pointer files, and
  `build_type: workflow` on the Pages site. Guard: `tests/phase10.task10.6.pages-lfs-deploy.spec.js`.

### Resolved — 2026-12-04 (Task 10.5, photographed and non-Latin cards)

- **Camera roll broke detection.** An 8° rotated card produced partial or garbled lines because DB
  boxes are axis-aligned. Fixed with a gradient-based skew estimate and bilinear deskew (±15°);
  an 8° card is estimated at 7.5° and yields a complete lead at confidence 100.
- **Under-exposure lost glyphs.** A low-contrast noisy photo now gets a 1 %/99 % percentile stretch;
  straight, full-range cards keep the identical `ImageData` reference.
- **Non-Latin was untested.** CJK was already in the 6,625-class dictionary; the end-to-end spec now
  asserts `王小明` / `上海贸易有限公司` survive CTC decoding. Lead name/company heuristics remain
  Latin-oriented by design.

### Resolved — 2026-12-03 (Task 10.4, quantised recognition model)

- **111.6 MB recognition model** — replaced at runtime by the INT8 QDQ build
  `models/rec_ppocr_v4_int8.onnx` (37.6 MB). Decoded text is identical to float on realistic
  renderings; `INIT` dropped to ~2.7 s and `RUN_OCR` to ~3.6 s. Root cause of the old cost was the
  float graph; the remaining ~12.8 MB is LSTM gate weights outside Conv/MatMul quantisation.

### Resolved — 2026-12-02 (Task 10.3, hygiene)

- **Superseded files at root** — removed `ocr.worker-v1.js`, `ocr.worker-original.js`,
  `index.html.bak.phase7`, `verify-task-02.js` and the four empty `New Text Document.txt` files after
  grepping every code, test and doc path for references. `archive/` (git-ignored) and content assets
  were intentionally kept, as was the live Pages workflow.

### Resolved — 2026-12-02 (Task 10.2, documentation)

- **`DESIGN.md` drift** — rewritten as v1.1 against the code (local ORT, 1,280 px cap, session-derived
  recognition geometry, 6,625-class dictionary, `clienthub-v10-cache`, real CRM schema, review tiers).
- **Stale `README.md`** — rewritten as ClientHub documentation; the "Vyapar Partner v3.16" and
  Tesseract.js claims are gone, and it now documents the live GitHub Pages workflow (which 10.2 had
  wrongly implied was removed).
- **Empty phase specs** — all eight 0-byte files filled with delivered-scope summaries; four
  misleading filenames renamed (05 review workflow, 07 WhatsApp outreach, 08 voice capture,
  09 mobile PWA) and the Phase 04 double extension fixed.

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

### 2026-12-02 — Task 10.2: Documentation reality refresh

Docs only; no JS/HTML, no tests, no dependencies. Gate stayed 44/44.

| File | Change |
| :--- | :--- |
| `DESIGN.md` | Rewritten as v1.1 from the code. Corrected: local `vendor/ort` (not CDN), 1,280 px capture cap (not 1,000), session-derived `[1,3,32,W]` (not `[1,3,48,320]`), 6,625-class dictionary, DB box padding + area-averaged resampling, cache `clienthub-v10-cache`, 14-field PascalCase CRM schema, review tiers 85/60, `.mjs`/`Content-Length` host requirements |
| `README.md` | Rewritten as ClientHub documentation: features, requirements, `npx serve .`, host MIME rules, test commands, layout table, privacy, known limitations |
| `docs/PHASE-02` | Image acquisition: picker, paste, live camera, 1,280 px downscale, `ImageData` hand-off |
| `docs/PHASE-03` | Detection pipeline: local ORT bootstrap, budgets, 32-multiple/≤960 preprocessing, DB post-processing constants, box padding |
| `docs/PHASE-04` | Renamed off `.md.md`; `48 × 320` corrected to session-derived geometry |
| `docs/PHASE-05` | Review workflow: thresholds, tier conditions, inline summary (no modal) |
| `docs/PHASE-06` | Local CRM: schema fields, IndexedDB API names, dedup, export escaping, import merge |
| `docs/PHASE-07` | WhatsApp outreach: token list, `wa.me` builder, queue filters, 24 h backup reminder |
| `docs/PHASE-08` | Voice capture: SpeechRecognition wrapper, 4,500 ms hold, digit normalization, Alpine wiring |
| `docs/PHASE-09` | Mobile PWA: manifest fields, cache split, bottom nav, 44 px targets |
| `docs/PHASE-10` | Hardening: 10.0 voice pause/reset, 10.1 OCR wiring, 10.2 docs, remaining 10.3–10.5 |

Renames (via `git mv`, so history follows):

```text
PHASE-04-TEXT-RECOGNITION.md.md → PHASE-04-TEXT-RECOGNITION.md
PHASE-05-REVIEW-MODAL.md        → PHASE-05-REVIEW-WORKFLOW.md
PHASE-07-LEAD-MANAGEMENT.md     → PHASE-07-WHATSAPP-OUTREACH.md
PHASE-08-PWA.md                 → PHASE-08-VOICE-CAPTURE.md
PHASE-09-TESTING.md             → PHASE-09-MOBILE-PWA.md
```

Every reconstructed file carries a note saying it was written from the code, not from a surviving
original spec, so no history was invented.

### 2026-12-02 — Task 10.3: Repository hygiene

Deletions only; no behaviour change, no dependency change. Gate 44/44.

Reference check first: `Select-String` across `*.js`, `*.html`, `*.json`, `*.md`, `tests/`, `docs/`
found the stale filenames only in this file's own Known-Issues/Current-Task text.

```text
removed: ocr.worker-v1.js
removed: ocr.worker-original.js
removed: index.html.bak.phase7
removed: verify-task-02.js
removed: New Text Document.txt            (root)
removed: docs/New Text Document.txt
removed: tests/New Text Document.txt
removed: .github/workflows/New Text Document.txt
```

Kept on purpose:

- `archive/` — git-ignored local scratch (retired OCR tests, one-off verifiers). Not served, not
  built, not tested.
- `Podcast-1-Turn_Business_Cards_Into_Instant_Deals.m4a`, `Vyapar Partner Suite User Guide.pdf`,
  `Icon-ClientHub-v1.1.png`, `import_vyapar_leads.csv` — content assets, not stale code.
- `.github/workflows/deploy.yml` — live GitHub Pages deployment. Its existence corrected a Task 10.2
  overstatement; README and DESIGN now describe the Pages deployment and its `no-store` limitation.

Follow-up: `archive/` still contains a `New Text Document.txt`; it is untracked and git-ignored, so
it was left alone (deleting local scratch is the user's call).

### 2026-12-03 — Task 10.4: INT8 recognition model

Decision: Option A (quantise) over B (load on first scan) and C (accept 111 MB), to keep the
offline-first promise intact.

| File | Change |
| :--- | :--- |
| `scripts/quantize-recognition-model.py` | New build tool: lift `Constant` weights → initializers, calibrate `1×3×32×320`, QDQ INT8 (`Conv`/`MatMul`/`Gemm`), upgrade to opset 13 for per-channel `DequantizeLinear`, restore dynamic dims, strip calibration `value_info`, optional `--verify` |
| `models/rec_ppocr_v4_int8.onnx` | New asset, 37.6 MB (was 111.6 MB) |
| `ocr.worker.js` | `REC_MODEL_PATH` → `./models/rec_ppocr_v4_int8.onnx` |
| `sw.js` | `HEAVY_ASSETS` → int8 model; `CACHE_NAME` → `clienthub-v11-cache` |
| `tests/phase10.task10.1.ocr-model-wiring.spec.js` | Asserts the int8 path exists, is < 50 MB and smaller than the float source, and that the worker does not point at the float model |

Build notes worth keeping:

1. The shipped model stores weights as `Constant` nodes, so `quantize_static` sees no initializers
   until they are lifted.
2. ORT's QDQ output uses per-channel `DequantizeLinear`, which is only valid at opset ≥ 13; the model
   is opset 11 and has one attribute-form `Squeeze` that must be rewritten to an axes input.
3. The quantiser writes `value_info` with the calibration width (320 → 4× downsampled 80). That makes
   ORT log `Expected shape from model of {1,80,6625}` on every inference at any other width. Deleting
   `graph.value_info` fixes it; shapes are re-inferred at load.
4. Calibration is deterministic (seeded RNG), so the asset is reproducible: re-running the script
   produced an identical file before and after the `value_info` change.

Measured (Chromium, `npx serve .`, warm):

| Step | Float model | INT8 model |
| :--- | :--- | :--- |
| `INIT` → `READY` | ~5.0–5.5 s | ~2.7 s |
| `RUN_OCR`, 900 × 320 card | ~7–10 s | ~3.6 s |
| Console errors | none | none |
| Lead | name/company/phone/email, confidence 100 | identical |

Parity (Python ORT, CPU): identical decoded text on 8/8 realistic Arial lines; mean per-timestep
argmax agreement 0.988 (differences are blank/label flips that CTC collapses). The browser end-to-end
spec remains the authoritative check and passes with exact field values.

### 2026-12-04 — Task 10.5: photographed cards and non-Latin text

| File | Change |
| :--- | :--- |
| `ocr-image-preprocess.js` | New DOM-free module: `estimateSkewAngle`, `rotateImageData`, `normalizeIllumination`, `preprocessImageData` |
| `ocr.worker.js` | Imports the module; conditions the image before detection and reports `preprocessing` |
| `sw.js` | `CORE_ASSETS` + conditioning module; `CACHE_NAME` → `clienthub-v12-cache` |
| `tests/phase10.task10.5.ocr-accuracy-breadth.spec.js` | 6 tests: pure helpers, CJK CTC decode, wiring, end-to-end rotated/noisy/CJK |
| `tests/phase5.task5.2.9.no-ui.spec.js` | Import-count guard 2 → 3 (ORT + dictionary + conditioning) |

Design notes worth keeping:

1. Skew is estimated from Sobel edge magnitudes, not dark-pixel masks: a photographed card usually
   has a strong shadow gradient that an Otsu threshold would classify as ink and that would drag the
   baseline estimate away from the text rows.
2. The estimator runs on a ≤320 px copy, so cost is independent of camera resolution; the coarse
   pass is ±15° in 2° steps and a 0.5° refinement follows.
3. Conditioning must be identity-preserving for a clean card. `preprocessImageData` returns the same
   `ImageData` reference when no rotation and no contrast change are needed, which is asserted.
4. Detection, box scaling and cropping all use the conditioned image; mixing coordinates would put
   boxes back at the un-rotated positions.
5. The 5.2.9 spec counted `importScripts` calls to keep the worker UI-free. Adding a module is a
   legitimate reason to move 2 → 3; the DOM-free assertions still guard the actual rule.

Measured (Chromium, real models, `npx serve .`): 8° card → skew 7.5°, confidence 100; low-contrast
noisy photo → `contrastNormalized: true`, confidence 100; Chinese card → `王小明` and
`上海贸易有限公司` decoded verbatim. Full gate 58/58.

---

### 2026-12-05 — Task 7.5.1: header modernization

No 7.5.1 document existed, so the spec was written first
(`docs/TASK-7.5.1-HEADER-MODERNIZATION.md`). The 136 lines an earlier local-model attempt had
appended to `index.html` were ten duplicate `<style>` blocks after `</html>` — including a global
`button { background-color: #4CAF50 }` — and the header itself had never been touched. That was
reverted along with the `@tailwindcss/postcss` / `postcss-loader` additions to `package.json`.

| File | Change |
| :--- | :--- |
| `index.html` | `<header>` → `flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 p-4 shadow-sm`; `h1` white, subtitle `slate-400`; pill unchanged |
| `sw.js` | `CACHE_NAME` → `clienthub-v13-cache` (`index.html` is a core precached asset) |
| `tests/phase7.task7.5.1.header-modernization.spec.js` | New, 2 tests |
| `docs/TASK-7.5.1-HEADER-MODERNIZATION.md` | New spec |
| `docs/CLIENTHUB-PROJECT-CONTEXT.md` | Status, cache name, gate count |

Lesson that mattered: `vendor/tailwind.css` is prebuilt with only 154 selectors. `max-w-4xl`,
`sticky`, `top-0`, `z-50`, `py-3` and `py-4` are absent, so they silently do nothing. The new header
was built from a verified class list. The spec also asserts there is no `<style>` block and nothing
after `</html>`, so the corruption cannot silently return.

Gate: **60/60** (58 previous + 2 new).

---

### 2026-12-05 — Task 10.6: GitHub Pages LFS deploy

The live site had never produced OCR text. Fetching its model URLs showed 132/134-byte
`version https://git-lfs.github.com/spec/v1` pointers. The repo tree has never contained the real
ONNX binaries — they live in LFS — and the Pages workflow checked out without LFS.

| File | Change |
| :--- | :--- |
| `.github/workflows/deploy.yml` | `actions/checkout@v4` now has `with: lfs: true`; new `Verify LFS models were fetched` step fails on files ≤ 1 MB |
| `tests/phase10.task10.6.pages-lfs-deploy.spec.js` | New, 2 tests |
| `docs/TASK-10.6-PAGES-LFS-DEPLOY.md` | New spec |

Branch reconciliation: `origin/main` was one commit ahead (`2937d37`, a 2026-12-02 docs snapshot
saying "gate 44/44, Task 10.2 next"). It contained no unique content, so `git merge -s ours` recorded
the merge without regressing the newer state. Push now fast-forwards cleanly.

Follow-up in the same task: the LFS fix alone did not change what the live site served. The Pages
site was `build_type: legacy` (branch `main`, path `/`), so GitHub published a Jekyll v3.10.0 build
of the branch tree — pointers — and its `pages-build-deployment` run beat our artifact deploy. The
setting was switched to `workflow` via the API, and `workflow_dispatch:` was added so the site can be
republished on demand.

Gate: **62/62**.

---

### 2026-12-05 — Task 10.7: subpath-portable asset paths

Task 10.6 made Pages serve the real models, but the live page was unstyled and inert. Measured in
headless Chromium against `https://vinaybhagatd.github.io/vyapar-crm/`:

| Observation | Value |
| :--- | :--- |
| `typeof window.Alpine` | `undefined` |
| Panel mounted (`__x`) | `false` |
| Header computed background | `rgba(0, 0, 0, 0)` (expected `rgb(15, 23, 42)`) |
| `#ocr-status` | `Status: IDLE` |
| Failed requests | `https://vinaybhagatd.github.io/vendor/tailwind.css`, `…/vendor/alpine.min.js`, `…/crm-lead-*.js`, `…/ocr-review-workflow.js` |

`index.html` used **root-absolute** asset paths; a project Pages site lives at `/vyapar-crm/`, so they
resolved to the domain root. The worker was already relative, which is why OCR said `READY` while the
UI never existed.

| File | Change |
| :--- | :--- |
| `index.html` | 13 `href`/`src` → relative; `register('./sw.js')` |
| `manifest.json` | `start_url: "./index.html"`, `scope: "./"`, relative icon `src` values |
| `sw.js` | `CACHE_NAME` → `clienthub-v14-cache` |
| `DESIGN.md`, `README.md` | Hosting claims corrected (no root-absolute paths, no rewrite requirement) |
| `tests/phase10.task10.7.subpath-portability.spec.js` | New, 2 tests |
| `tests/phase7.task7.5.1.header-modernization.spec.js` | 2 assertions updated deliberately: the absolute icon `src`, and the pinned cache name (`v13` → `v14`) |

The new spec serves the project under a `/vyapar-crm/` prefix with a hand-rolled server (correct
`.mjs`/`.onnx` MIME and `Content-Length`) and asserts Alpine mounts, the `slate-900` header computes,
`ClientHubLeadStore`/`ClientHubWhatsAppQueue` exist, the SW registers at `/vyapar-crm/`, `#ocr-status`
reaches `READY`, and no request inside the deployment directory 404s. It fails on the old markup.

Gate: **64/64**.

---

## 2026-12-11 — Google Reviews, Voice Capture repair, commit and Netlify deploy

- Google Reviews integration was added across `google-reviews.js`, `crm-lead-schema.js`,
  `crm-lead-store.js`, `index.html`, `sw.js`, and `tests/google-reviews.spec.js`.
- Voice Capture was repaired for microphone permission preflight, clear errors, safe recognition
  teardown, fragment merging, repeated-name cleanup, spoken digit expansion and a stable field
  apply window.
- Save Lead and Reset Lead were repaired and added to focused Playwright coverage.
- Targeted Voice Capture/workspace/cache validation passed: **8 tests / 0 failures**.
- PWA cache advanced to `clienthub-v25-cache`.
- Commit `c1cc97d` (`feat(clienthub): add Google Reviews and fix voice capture`) was pushed to
  `origin/main`; `main` tracks `origin/main`.
- Follow-up commit `ec721c1` (`fix(clienthub): rebuild styles and stabilize voice capture`) was pushed
  to `origin/main`, rebuilding the Tailwind artefact and stabilizing voice/microphone behavior.
- Netlify production deploy `6b1c30324718de1e9b465d28` completed live for project
  `clienthub-crm`. Public URL: `https://clienthub-crm.netlify.app/`.
- Netlify public access remained disabled by MABS Team SSO policy at the user's explicit request
  (`Keep private`). Public verification must not claim anonymous access.
- Persistent handover: `docs/HANDOVER.md`.

---

### 2026-12-16 — Task 14.1: HubSpot-style business card scanner

- Redesigned the inline scanner in `#ch-card-scanner` as three stages:
  - **capture** — dark `#0B1623` viewfinder, top bar (close / "Scan Business Card" / upload),
    CR80 `1.75:1` card reticle with four corner brackets, helper pill, OCR engine badge, and the
    `#0F1E2E` dock with 72 px shutter and blue `#scan-card-btn`.
  - **scanning** — emerald aligned brackets, coral→teal scan line (`chHsScanSweep`), pulsing
    progress pill "Extracting contact details..." (`role="status"`).
  - **review** — sticky white Retake / Review Contact / Save Contact header, collapsible
    `OCR Extracted` thumbnail, five labelled fields (`ch-hs-field`, 16 px inputs, confidence dots,
    clear `×`, 44 px taps), snippet chips with assign-to-field selector, and the existing
    "Save Lead to CRM" / "Save & Queue WhatsApp" footer actions.
- Scanner CSS was appended to `src/styles/tokens.css` as `ch-hs-*` with HubSpot-inspired variables
  on `#ch-card-scanner`; `index.html` still has no `<style>` and no external URLs, and every static
  class still resolves under the Phase 12.4 Tailwind-build guard.
- `window.cardScannerComponent` now starts at `stage: "capture"`, exposes `cardAligned`,
  `thumbExpanded`, `openCamera()`, `openGallery()`, `clearField()`, `fieldState()` and
  `assignChipToField()`, and keeps OCR worker/lead persistence paths intact. Removed the dead
  duplicate `function cardScannerComponent()` script block that was overwritten by
  `window.cardScannerComponent`.
- `sw.js` `CACHE_NAME` advanced `clienthub-v25-cache` → `clienthub-v26-cache`; the eight cache
  literal pins in existing specs were updated in the same commit.
- New `tests/phase14.task14.1.hubspot-scanner.spec.js` (5 tests); local gate
  `npx playwright test tests/ --reporter=line` → **117 passed / 0 failed**. (One isolated
  `phase12.6` timeout in an overloaded first run passed in isolation and in the rerun.)
- Commit `6119b8b` (`feat(scanner): redesign business card scanner with HubSpot-style stages`).
  Not pushed yet.
- Guard-driven deviations from the original HubSpot brief (no `<style>`, blue `#scan-card-btn`,
  footer save buttons retained, inline rather than modal, native capture input kept) are recorded
  in `docs/TASK-14.1-HUBSPOT-SCANNER.md` §3.

---

### 2026-12-18 — Task 14.2: HubSpot scanner UI refinement

- Replaced the 9999 px `.ch-hs-card-frame` box-shadow vignette (which painted over helper/badge/dock)
  with a clipped isolated stage `::before` layer; helper, progress, error and engine badge sit above
  the frame, and bar/dock keep z-index 3.
- Added AA tokens (`#C7431F` Save Contact, `#00748C` teal ink, `#006B5B` emerald ink, `#B45309`
  warning ink, `#7C8FA5` empty dot), visible confidence labels beside each dot, and `jobTitle`
  confidence tracking in OCR/reset/clear flows.
- Added `workerFailed`, `retryWorker()` and a `role="alert"` `.ch-hs-error` panel with retry and
  choose-another-photo actions; failed scans stay in capture with preview, engine badge reads
  "OCR unavailable", and empty OCR text shows "No text detected" on the thumbnail.
- `startScanner()` wraps initial `initScanner()` so Alpine does not surface a worker init failure as
  an unhandled rejection; `handleCardFile` only moves to review on success.
- Mobile: 320 px flex review header with truncated title, stacked full-width actions below 480 px,
  snippet helper/active-target highlight/ARIA labels, compact thumbnail below 360 px, 28 px painted
  clear disc inside 44 px hit area, disabled dock controls + `aria-busy` while scanning.
- Desktop: capture centered max 680 px; review max 960 px with `.ch-hs-review__layout` two-column
  (media 320 px left, fields/actions right) at >= 960 px.
- `sw.js` `CACHE_NAME` advanced `clienthub-v26-cache` → `clienthub-v27-cache`; nine existing spec
  cache pins plus Task 14.1's retake/save contrast pins were updated in the same commit.
- New `tests/phase14.task14.2.hubspot-scanner-refinement.spec.js` (7 tests); full local gate
  `npx playwright test tests/ --reporter=line` → **124 passed / 0 failed**.
- Commit `61c4c20` (`feat(scanner): refine business card scanner UI and error states`).
  Not pushed/deployed by this task; site remains private under MABS Team SSO.

---

### 2026-12-18 - Task 14.3: mobile responsiveness follow-up

- Closed the three gaps from the 320 / 390 / 768 / 1280 audit without adding a stylesheet,
  dependency, backend, or capture/CRM/WhatsApp business-logic change.
- `#ch-card-scanner` now uses `x-show="!isCompactViewport || activeTab === 'capture'"`, so compact
  CRM and WhatsApp tabs no longer carry the 448-525 px scanner block above the workspace; Capture
  and desktop keep it visible and state is preserved while hidden. Global status/review/backup
  feedback remains outside the panels per Task 10.8.
- `.ch-tap` / `.ch-check` top-level classes in `src/styles/tokens.css` apply 44 x 44 minimums only
  under `@media (max-width: 639px), (pointer: coarse)`. Applied to CRM header exports/refresh, Open
  Review Page, Clear Filters, saved-lead row actions, five WhatsApp token chips, Open Next/Batch
  Open/Reset session; both queue checkboxes sit in 44 px `.ch-check` label rows with 20 px boxes.
  CRM action rows gained `flex-wrap`.
- 320 px dock: `@media (max-width: 359px)` tightens dock gap/padding and primary button inline
  padding/font; `white-space: nowrap` keeps "Scan Card" one line at 74 x 44 px; 72 px shutter
  unchanged.
- `sw.js` `CACHE_NAME` advanced `clienthub-v27-cache` → `clienthub-v28-cache`; 10 existing spec pins
  updated in the same commit.
- New `tests/phase14.task14.3.mobile-responsiveness.spec.js` (4 tests); full local gate
  `npx playwright test tests/ --reporter=line` → **128 passed / 0 failed**.
- Commit `7fd4280` (`feat(mobile): prioritise scanner above the fold on phones`).
  Not pushed/deployed by this task; site remains private under MABS Team SSO.

---

### 2026-12-18 - Task 15.1: capture-first mobile hierarchy

- Made the scanner the first task on the Capture screen: moved `#ch-card-scanner` directly after
  the status bar, followed by error/save/dedup feedback, review summary and backup reminder, then
  workspace tabs. Global feedback stays outside panels per Task 10.8.
- Compact phone header (<= 479 px): `min-height: 0`, `10px 12px` padding, 32 px logo, subtitle
  hidden (54 px header vs 122 px before); desktop keeps subtitle.
- Compact density (<= 639 px): 10 px spacing between `#clienthub-lead-panel` children, trimmed
  status/review/backup type and padding, full-width backup action row with three 44 px buttons on
  one row (8 px inline padding at <= 359 px), viewfinder min-height 400 px with tighter stage
  gap/padding.
- Verified at 390 x 844: scanner top 174 px (was 610), Scan Card dock inside 421 px scanner above
  bottom nav top 791 px; 320 x 720: scanner top 174 px, 402 px tall, Scan Card one line above nav
  top 667 px, 72 px shutter; 1280 x 900 keeps 680 x 560 scanner, visible subtitle and 36 px
  fine-pointer buttons.
- `sw.js` `CACHE_NAME` advanced `clienthub-v28-cache` -> `clienthub-v29-cache`; 11 existing spec
  pins updated in the implementation commit.
- New `tests/phase15.task15.1.capture-hierarchy.spec.js` (4 tests); full local gate
  `npx playwright test tests/ --reporter=line` -> **132 passed / 0 failed**.
- Commit `7fd4280` (`feat(mobile): prioritise scanner above the fold on phones`).
  Not pushed/deployed by this task; site remains private under MABS Team SSO.

---

### 2026-12-19 - Task 15.2: CRM / WhatsApp design-system alignment

- Migrated all CRM and WhatsApp markup off the legacy `slate` / `amber` / `emerald` / `rose` /
  `white` palette to existing `ch-*` tokens and new column-0 helpers (`.ch-list`, `.ch-stat--*`,
  `.ch-action*`, `.ch-file`, `.ch-text-muted`, `.ch-text-warning`); CRM root gained `space-y-3`.
- Google Reviews became a neutral `.ch-panel` with `.ch-btn--accent` Open Review; Google tiles and
  CRM counters became neutral `.ch-stat` tiles with semantic borders / labels only; saved leads
  and reviews use `.ch-list`; row / toolbar actions are flat `.ch-action` variants; WhatsApp preset
  and queue use `.ch-panel`, Open Next uses `.ch-btn-whatsapp`, session pill `.ch-pill--success`,
  token chips stay five `.ch-tap.font-mono` chips (24 px desktop / 44 px compact).
- Existing ID theme overrides moved to `var(--ch-surface-subtle)`; compact <= 639 px keeps
  `.ch-btn` and `.ch-action.ch-tap` at 44 px even on fine pointers.
- Verified at 390 x 844: CRM panel 336 x 1476 px, Google block 306 x 905 px, tiles 56 px,
  counters 68 px, Open Review / Save Config / search / token chips / checkbox rows 44 px;
  WhatsApp panel 336 x 772 px; zero overflow. Desktop 1280 x 900: Open Review / Save Config 36 px,
  `.ch-action` 32 px, counters 76 px, zero box-shadow and zero legacy palette computed values.
- `sw.js` `CACHE_NAME` advanced `clienthub-v29-cache` -> `clienthub-v30-cache`; 13 existing
  references across 12 specs updated in the implementation commit.
- New `tests/phase15.task15.2.crm-whatsapp-alignment.spec.js` (5 tests); full local gate
  `npx playwright test tests/ --reporter=line` -> **137 passed / 0 failed**.
- Commit `b5a82ab` (`feat(ui): align CRM and WhatsApp panels with design tokens`).
  Not pushed/deployed by this task; site remains private under MABS Team SSO.

### 2026-12-19 - Task 15.3: saved-lead and Google Reviews hierarchy refinement

- Saved-lead rows got `.ch-lead-row` / `__head` / `__meta` / `__actions`; compact <= 639 px
  actions pair 2 x 2 (WhatsApp + Request Review / Edit + Delete) with 44 px buttons above a
  hairline divider; desktop keeps actions on one right rail and rows 79 px.
- Added `.ch-row-status` to saved-lead and review status selects: 32 px desktop fine-pointer
  rhythm, 44 px compact / coarse, 8 px radius.
- Google Reviews wraps setup + Save row in `.ch-google-setup`; `.ch-google-top` places setup and the
  2 x 2 summary side-by-side at >= 640 px (panel 461 px vs 549 px before) and stacks them on phones.
- Add-review form pairs rating + reviewer from 360 px (132 + 138 px at 390 px), text / Add Review
  span the form width; 320 px stays single column; compact select right padding 4 px.
- Review rows use `.ch-review-row` grid; compact puts status beside author/rating with full-width
  text below (79 / 95 px rows), desktop puts status in a right rail (59 px rows).
- `sw.js` cache `clienthub-v30-cache` -> `clienthub-v31-cache`; 14 existing references across 13
  specs updated in the implementation commit.
- Verified with probe `t15-3-probe-after.cjs` at 390 x 844 and 1280 x 1000 (zero overflow, zero
  box-shadow); screenshots `t15-3-after-{390,1280}-{crm,google}.png` in temp evidence folder.
- New `tests/phase15.task15.3.lead-review-hierarchy.spec.js` (4 tests); full local gate
  `npx playwright test tests/ --reporter=line` -> **141 passed / 0 failed**.
- Commit `b5b5372` (`feat(ui): refine saved-lead and Google Reviews hierarchy`). Not pushed or
  deployed; site remains private under MABS Team SSO. Follow-up noted: second-resolution review IDs.

### 2026-12-19 - Task 15.4: Google review ID collision fix

- `google-reviews.js` adds a module-level monotonic `reviewIdSequence` and `buildReviewId(nowIso)`
  producing `review_<17-digit millisecond stamp>_<base36 sequence>_<6 random base36 chars>`;
  `normalizeReview` uses it only when no explicit `ID` / `id` is supplied.
- Rapid same-second UI additions and batch imports now get unique IDs; Alpine keyed `x-for` rows
  render without errors and status updates by ID affect only the selected review. Count / average /
  pending / negative semantics and all storage keys / DOM IDs / copy are unchanged; legacy stored
  IDs (`review_YYYYMMDDHHMMSS`) stay valid without migration.
- `sw.js` cache `clienthub-v31-cache` -> `clienthub-v32-cache`; 15 existing references across 14
  specs updated in the implementation commit.
- New `tests/phase15.task15.4.google-review-id-collisions.spec.js` (4 tests): generator uniqueness
  (200 same-timestamp calls), import / save / load round-trip + legacy preservation, browser rapid
  same-second adds + status isolation + reload, v32 cache/source guard.
- Targeted run (new spec + `google-reviews.spec.js`): 5 passed / 0 failed. Full local gate
  `npx playwright test tests/ --reporter=line` -> **145 passed / 0 failed**.
- Commit `91add56` (`fix(crm): prevent duplicate Google review IDs`). Not pushed or deployed; site
  remains private under MABS Team SSO.

### 2027-01-02 - iOS WebKit reload loop fixed and confirmed on iPhone

- Commit `6c6ba4d` (`fix(v2): restore plain WASM OCR runtime for iOS memory safety`), tag
  `v2.17.12`, confirmed working on physical iPhone and simulated WebKit:
  **"ClientHub worked on iPhone and WebKit is terminating and reloading the page repeatedly issue is fixed."**
- Root cause: the JSEP/WebGPU ORT bundle loaded the ~29.5 MB JSEP WASM and peaked near 975 MB
  during OCR session creation on WebKit. `ocr.worker.js` now loads plain `ort.wasm.min.js`
  (14.8 MB WASM), and `sw.js` precaches the plain runtime under `clienthub-v57-cache`.
- Worker lifecycle additionally disposes OCR on tab leave, review handoff, and reset; idle memory
  drops and repeated scans do not accumulate WASM heaps.
- Verification: `npm test` 104 passed, real corpus 7/7 (18/18 fields); iPhone 13 WebKit local and
  live upload extracted `9403892313`, `9650186182`, `8700695618` with no reload loop, errors, or
  JSEP requests.
- GitHub Pages deploy succeeded (run `53285140726`); Netlify production deploy
  `6b38d9758b3b66c3c7514689` published from the `6c6ba4d` archive and verified serving
  `clienthub-v57-cache` / plain WASM on `https://clienthub-crm.netlify.app/`.

---

## Release Checklist

- [ ] Task 16.3 (2026-12-19) is complete: landing page Razorpay Pro payment. `landing.html` adds
      a one-time ClientHub Pro pricing section (`₹999` placeholder), `#razorpay-pay-btn` hosted
      Payment Link integration and a single `CLIENTHUB_PAYMENT` config block (`gateway`, `planName`,
      `priceInr`, `paymentLink`). No backend, no Razorpay Key Secret, only HTTPS links accepted.
      Empty placeholder reveals the accessible `#razorpay-payment-status` setup message instead of
      navigating; a configured link navigates to Razorpay hosted checkout. Price text syncs across
      pricing card, pay button, hero note and footer CTA via `data-pro-price`. New
      `tests/phase16.task16.3.landing-razorpay-payment.spec.js` (3 tests). `index.html` and `sw.js`
      unchanged (no cache bump). Full local gate -> **161 passed / 0 failed**. Deploy target is the
      GitHub Pages `landing.html`; replace `paymentLink` + optional `priceInr` before accepting real
      payments.
- [ ] Task 16.2 (2026-12-19) is complete: Voice Capture outreach context bridge. Labelled
      speech (`company`, `role`, `event`, `hook`, `proof` + legacy name/WhatsApp) parses in
      `voice-capture.js` via `parseVoiceOutreachContext` / enriched `parseVoiceLeadTranscript`
      (160-char value cap; spoken phone span removed without losing trailing labels). Mocked voice
      results populate `lead.company` plus composer `whatsappJobTitle`, sticky
      `whatsappEventContext`, `whatsappHookNote` and `whatsappProofPoint`; a new
      `#whatsapp-job-title` field in the 2x2 `.ch-wa-context` grid makes `{{jobTitle}}` usable in
      preview and `wa.me` URLs. Empty later results never overwrite existing context; Reset Lead
      clears only capture fields. `sw.js` bumped to `clienthub-v34-cache`; cache pins updated.
      New `tests/phase16.task16.2.voice-outreach-context-bridge.spec.js` (5 tests). Full local gate
      -> **158 passed / 0 failed**. Not pushed or deployed.
- [ ] Task 16.1 (`0efe97a`, docs `280818e`, 2026-12-19) is complete: WhatsApp outreach preset packs
      (`event` / `founder` / `msme` / `custom`), Day 0 / Day 3 / Day 7 cadence, context tokens
      (`{{name}}`, `{{company}}`, `{{jobTitle}}`, `{{event}}`, `{{hook}}`, `{{proof}}`) with clean
      optional fallbacks, live Reply-Readiness (word count green <= 50 / amber 51-80 / red > 80),
      soft spam hint, `+ Reply YES CTA` / `+ Polite Opt-out` toggles, timing chip, sticky
      `clienthub_whatsapp_event_context`, and local `clienthub_whatsapp_presets_db` (v1) custom
      presets + outcomes with preset performance readout. `sw.js` bumped to
      `clienthub-v33-cache`; new `crm-whatsapp-presets.js` precached. Full local gate ->
      **153 passed / 0 failed** (new `tests/phase16.task16.1.whatsapp-outreach-presets.spec.js`
      has 8 tests). Not pushed or deployed.
Run in order; stop at the first failure.
- [ ] Syntax: `node --check <file>.js` for every changed JS file. **Never** `node --check index.html`.
- [ ] Targeted spec green: `npx playwright test tests/<current>.spec.js`.
- [ ] Full gate green: `npx playwright test tests/ --reporter=line` → expect 161/161 (update this count when specs change).
- [ ] If `sw.js` `CORE_ASSETS` or any precached file changed → bump `CACHE_NAME`
      (currently `clienthub-v36-cache`).
- [ ] If `index.html` asset references or `manifest.json` changed → run
      `npx playwright test tests/phase10.task10.7.subpath-portability.spec.js`; no `href="/` or
      `src="/` asset reference may exist, because Pages serves the app from `/vyapar-crm/`.
- [ ] If `ocr.worker.js` model wiring changed → run the model-wiring spec and state explicitly
      whether the run used real inference or fallback mode.
- [ ] If a model asset changed → re-run `python scripts/quantize-recognition-model.py --verify` and
      confirm decoded text still matches the float source.
- [ ] If `ocr-character-dict.js` is regenerated → confirm 6,625 classes, `blank` at 0, space last,
      and that it matches the recognition model's output width.
- [ ] If documentation changed → confirm `DESIGN.md`, `README.md` and `docs/PHASE-*.md` still match
      the code (no CDN ORT, no 1,000 px cap, no `[1,3,48,320]`, no `clienthub-v1`).
- [ ] If `index.html` Alpine state changed → re-check `applyWorkerCompletePayload`, dirty-field
      protection, `handleWorkerMessage`, and `window.clienthubResetLead`.
- [ ] Manual smoke: serve, load app, reload offline, scan a card, save a lead, reload (IndexedDB
      persistence), export CSV/JSON, import JSON, open a `wa.me` link, trigger Voice Capture.
- [ ] `manifest.json` icons resolve (`/icons/icon-192.png`, `/icons/icon-512.png`).
- [ ] Commit message: `feat|fix|test|chore|docs(scope): imperative summary`.
- [ ] Update this file: Current Phase, Current Task, Playwright Status, Known Issues.
