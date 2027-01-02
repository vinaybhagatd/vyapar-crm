# ClientHub PWA — Software Design Specification (SDS)

**Version:** 1.3 (implemented MVP — photo conditioning, 2026-12-04)
**Architecture:** Local-First Offline PWA with Client-Side Neural Inference (PP-OCRv4 + ONNX Runtime Web)
**Target Agent Context:** ClientHubDevAgent (`docs/ClientHubDevAgent.md`)

> v1.0 described the intended blueprint. v1.1 documented what actually runs. v1.2 recorded the INT8
> recognition model (Task 10.4) and v1.3 adds deterministic photo conditioning plus the non-Latin
> (CJK) evidence (Task 10.5). Where spec and code differed (ORT loading, canvas cap, recognition
> geometry, dictionary size, cache name, CRM schema), the code was treated as authoritative and the
> spec was corrected. Facts here are verifiable in the repository and in
> `tests/phase10.task10.1.ocr-model-wiring.spec.js` and
> `tests/phase10.task10.5.ocr-accuracy-breadth.spec.js`.

---

## 1. Executive Summary & System Goals

**ClientHub** is an offline-first Progressive Web App (PWA) that digitizes physical business cards
and manages customer leads without cloud connectivity or paid OCR APIs.

- **Zero-Server Inference:** all OCR runs locally in the user's browser via WebAssembly (WASM)
  using ONNX Runtime Web.
- **Data Privacy & Zero Cost:** contact imagery never leaves the device; no API latency, no recurring
  server cost, no third-party data processor.
- **Human-in-the-Loop (HITL) Accuracy:** neural recognition is combined with deterministic regex
  parsing, field validation, confidence scoring and a review tier, so the CRM only auto-accepts
  records that meet a verified bar.

---

## 2. Technology Stack

| Layer | Technology / Library | Purpose & Rationale |
| :--- | :--- | :--- |
| **Frontend UI & Reactivity** | **Alpine.js 3** (`./vendor/alpine.min.js`) + prebuilt Tailwind (`./vendor/tailwind.css`) | Zero-build-step reactive state and mobile-first UI. Both are vendored locally — no CDN at runtime. |
| **OCR Models** | **PaddleOCR (PP-OCRv4)** exported to ONNX | `./models/det_ppocr_v4.onnx` (≈4.7 MB) and the INT8 QDQ build `./models/rec_ppocr_v4_int8.onnx` (≈37.6 MB, from the 111.6 MB float model). |
| **Inference Engine** | **ONNX Runtime Web** (`./vendor/ort/ort.wasm.min.js`) | Plain WASM build (not the JSEP/WebGPU bundle) to keep iOS memory use below jetsam limits. `numThreads = 1`, `executionProviders: ['wasm']`. |
| **Concurrency** | **Classic Web Worker** (`ocr.worker.js`) | Keeps tensor math and session execution off the main thread. |
| **Image Conditioning** | `ocr-image-preprocess.js` | DOM-free, deterministic deskew and percentile contrast lift for photographed cards before detection. |
| **Character Set** | `ocr-character-dict.js` | 6,625 classes: `blank` (0) + 6,623 `ppocr_keys_v1` entries + space (last). |
| **Local Storage** | **IndexedDB** `clienthub_crm_db` → store `leads` (`keyPath: 'ID'`) | Persists CRM records offline. `localStorage` holds only `clienthub_last_backup_at`. |
| **OCR Script Coverage** | `ocr-character-dict.js` + conditioning | Chinese (CJK) classes are present in `ppocr_keys_v1` and verified end to end; Cyrillic/Greek coverage is incidental and only a handful of glyphs exist, so it is not claimed. |
| **Offline Caching** | **Service Worker** (`sw.js`) + `manifest.json` | Cache `clienthub-v14-cache`; core assets precached with `addAll`, heavy WASM/ONNX best-effort. |
| **Hosting** | Static files from any path; `npx serve .` locally; `.github/workflows/deploy.yml` publishes to GitHub Pages on push to `main`; `netlify.toml` adds `no-store` for `/sw.js` | Every UI asset is referenced deployment-relative (`vendor/…`, `manifest.json`, `register('./sw.js')`), so the app boots from the origin root *and* from a subpath such as `/vyapar-crm/` with no rewrites. The worker resolves its own assets relative to its URL. GitHub Pages ignores custom headers, so SW updates rely on `skipWaiting()` + `clients.claim()`. |

---

## 3. System Architecture & Data Flow

```text
┌──────────────────────────────────────────────────────────────────────┐
│                       MAIN UI THREAD (Alpine.js)                     │
│  [1. File input / paste / live camera]                               │
│  [2. createImageBitmap → canvas downscale (max side 1280) → RGBA]    │
└─────────────────────────────────────────┬────────────────────────────┘
                                          │ postMessage({ type: 'RUN_OCR', payload: { imageData } })
                                          ▼
┌──────────────────────────────────────────────────────────────────────┐
│                     WEB WORKER THREAD (ocr.worker.js)                │
│  [3. Det preprocessing] → 32-multiples, ≤960 long side, ImageNet     │
│             │                                                        │
│             ▼                                                        │
│  [4. det_ppocr_v4.onnx] → probability map                            │
│             │                                                        │
│             ▼                                                        │
│  [5. DB post-process] → binarize → components → unclip → pad boxes   │
│             │                                                        │
│             ▼                                                        │
│  [6. Crop + rec preprocessing] → height from metadata (32), NHWC→CHW │
│             │                                                        │
│             ▼                                                        │
│  [7. rec_ppocr_v4_int8.onnx] → [1, T, 6625] logits                   │
│             │                                                        │
│             ▼                                                        │
│  [8. CTC greedy decode] → argmax → drop blank → collapse → dictionary│
└─────────────────────────────────────────┬────────────────────────────┘
                                          │ { status: 'COMPLETE', text, boxes, lead, validation }
                                          ▼
┌──────────────────────────────────────────────────────────────────────┐
│                  MAIN UI THREAD (Heuristics & Review)                │
│  [9. Lead extraction]  → name / company / phone / email              │
│  [10. Validation + confidence] → 25 points per valid field           │
│  [11. Review tier] → AUTO_READY / REVIEW_RECOMMENDED / MANUAL_REQUIRED│
│  [12. CRM save] → IndexedDB, dedup by email/phone, CSV/JSON export   │
└──────────────────────────────────────────────────────────────────────┘
```

Message contract (worker → UI): `{ status, message, ...extra }`, where `status` is one of
`READY`, `COMPLETE`, `ERROR`. The UI dispatches on `status` and unwraps an optional `payload`, so
both the flat and wrapped shapes are accepted.

---

## 4. Component Specifications

### 4.1 Frontend Image Capture & Preprocessing (`index.html`)

- **Input Handling:** a hidden `<input id="ocr-image-input" type="file" accept="image/*">` triggered
  by the visible `#ocr-pick-image-btn`; the OS/browser decides whether to offer the camera or the
  gallery (no `capture` attribute is forced). Screenshots can also be pasted — `@paste` on
  `#clienthub-lead-panel` routes clipboard images through `handlePasteImage`. A live-camera path
  exists behind `getUserMedia` when the context is secure.
- **Downscaling:** `decodeSourceToOcr` uses `createImageBitmap`, then draws to an offscreen canvas
  capped at a **maximum side of 1,280 px** (aspect preserved, never upscaled) to bound WASM memory
  and latency.
- **Transfer:** the resulting `ImageData` is posted as
  `postMessage({ type: 'RUN_OCR', payload: { imageData } })`. `ImageData` is **not** a transferable
  object, so there is no zero-copy `ArrayBuffer` hand-off; the clone cost is accepted because the
  payload is already capped at 1,280 px.
- **Photo conditioning:** before detection the worker calls
  `ClientHubImagePreprocess.preprocessImageData(imageData)` (Section 4.2). The UI stays unchanged;
  the `COMPLETE` payload gains a `preprocessing` object
  (`{ skewAngle, rotationApplied, contrastNormalized }`) for diagnostics.

### 4.2 OCR Web Worker (`ocr.worker.js`)

- **Logging:** standard `console.log` / `console.error` / `console.warn` only.
- **Initialization (`INIT`):**
  - `importScripts(new URL('./vendor/ort/ort.wasm.min.js', workerBaseUrl).href)` - the plain WASM
    runtime is vendored, never fetched from a CDN. `ort.env.wasm.wasmPaths` points at the same
    local directory and `ort.env.wasm.numThreads = 1`.
  - Loads `./ocr-character-dict.js` when present and exposes `self.PPOCR_CHARACTER_DICT`; the worker
    keeps a 63-entry ASCII dictionary as a last-resort fallback so unit specs that source-eval the
    worker still run.
  - Creates both sessions with `{ executionProviders: ['wasm'] }`:
    `./models/det_ppocr_v4.onnx` under a **30 s** budget and `./models/rec_ppocr_v4_int8.onnx` under a
    **120 s** budget.
  - Any failure is caught and reported as `READY` with
    `Initialized in offline fallback mode`, so the UI stays usable; the success message is
    `Models loaded and sessions created successfully`. **Only the latter proves inference is live.**
- **Image conditioning (`ocr-image-preprocess.js`, `importScripts`):** a pure, DOM-free module that
  runs before detection. It percentile-stretches under-exposed photos (1 %/99 % luminance, skipped
  when the image is already full-range or flat) and estimates **skew** with a Sobel-edge projection
  profile (coarse 2° search over ±15°, 0.5° refinement). Any estimate ≥ 1° that improves the
  projection score by ≥ 6 % triggers a bilinear rotation to deskew, with white letterboxing. Straight,
  well-lit cards are returned untouched (same `ImageData` reference). Rotated boxes are reported in
  the conditioned image's coordinate space; the UI currently counts boxes rather than overlaying them.
  The estimator is gradient-based so a large shadow gradient is not mistaken for ink.
- **Detection preprocessing:** dimensions rounded up to multiples of 32 with the longest side capped
  at 960; ImageNet normalization (mean `[0.485, 0.456, 0.406]`, std `[0.229, 0.224, 0.225]`) in
  `NCHW` `[1, 3, H, W]`.
- **Detection post-processing:** binarize the probability map at `thresh = 0.3`, extract connected
  components (`minArea = 9`), keep components scoring ≥ `0.5`, unclip by `1.6`, then scale to source
  coordinates.
- **Box padding:** DB predicts a *shrunk* text kernel, so raw boxes are roughly half the glyph
  height. `padRecognitionBox` expands each box by **+50 % vertically and +4 % horizontally**
  (clamped to the image) before cropping. Without this, ascenders/descenders and inter-word spaces
  are lost.
- **Recognition preprocessing:** the input height is read from `recSession.inputMetadata` (32 px for
  the shipped model, not the 48 px of the v1.0 spec); width is aspect-preserving, rounded to a
  multiple of 8, clamped to 32–640. Crops are resampled with **area averaging**, normalized as
  `(pixel / 255 - 0.5) / 0.5`, and transposed from interleaved HWC to planar CHW
  (`destIdx = y * targetW + x`).
- **CTC greedy decoding:** for each timestep take the argmax over the 6,625 classes, **drop index 0
  (blank) before collapsing consecutive duplicates**, then map the survivor through
  `ocr-character-dict.js`.

### 4.3 Lead Extraction, Validation & Review

- **Extraction (`ocr.worker.js`):** decodes lines and applies deterministic regexes and rules:
  - Email: `/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/`
  - Phone candidates: `/(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){1,4}\d{2,5}/g`, filtered by
    digit count
  - URL detection: `/(?:https?:\/\/|www\.)\S+/i`
  - Company hints: legal suffixes (`pvt ltd`, `limited`, `llc`, `inc`, …) and email-domain derivation;
    job titles are treated as noise for the name field.
- **Validation & confidence:** name, email, phone and company are validated independently;
  **confidence is 25 points per valid field** (0/25/50/75/100). It is deterministic and field-based,
  not a model probability.
- **Review tiers (`ocr-review-workflow.js`):** thresholds are `highConfidenceThreshold = 85` and
  `minConfidenceThreshold = 60`.
  - `MANUAL_REQUIRED` — no contact anchor (neither a valid phone nor a valid email), confidence
    below 60, or an invalid email/phone format.
  - `REVIEW_RECOMMENDED` — confidence below 85, a record that is not fully valid, or any failed
    field not serious enough to force manual review.
  - `AUTO_READY` — everything above passes.
  The UI shows an inline review summary plus a manual-review flag; there is no separate modal.

### 4.4 Offline Data Model (CRM Schema)

Records are stored as **PascalCase** objects in IndexedDB `clienthub_crm_db`, store `leads`,
`keyPath: 'ID'`:

```json
{
  "ID": "lead_20261202102400_k3f9qz",
  "Name": "Rahul Sharma",
  "Business": "Sharma Retail & Logistics",
  "Phone": "+9198765 43210",
  "Email": "rahul@sharmatraders.in",
  "City": "",
  "Niche": "",
  "Status": "NEW",
  "Notes": "",
  "FollowUpDate": "",
  "CreatedAt": "2026-12-02T10:24:00.000Z",
  "UpdatedAt": "2026-12-02T10:24:00.000Z",
  "Source": "OCR",
  "Confidence": 100
}
```

`crm-lead-schema.js` normalizes every record: single-line fields are trimmed, emails lowercased,
phones normalized, `Status` restricted to `NEW | CONTACTED | FOLLOW_UP | QUALIFIED | WON | LOST`
(`NEW` fallback), `Notes` kept multiline, and a missing `ID` generated as
`lead_<YYYYMMDDHHmmss>_<random>`. Deduplication matches on normalized email or phone; exports are
CSV (formula-injection escaped) and JSON.

---

## 5. PWA & Deployment Architecture

### 5.1 Directory Structure

```text
/clienthub/
├── DESIGN.md                  # This specification
├── AGENTS.md                  # Agent entry point
├── index.html                 # Alpine.js UI, capture controls, review summary, CRM panel
├── manifest.json              # PWA metadata and icons
├── sw.js                      # Service worker (clienthub-v14-cache)
├── ocr.worker.js              # ONNX inference, DB post-processing, CTC decoder, extraction
├── ocr-image-preprocess.js    # DOM-free deskew + percentile contrast conditioning
├── ocr-character-dict.js      # 6,625-class PP-OCRv4 dictionary
├── ocr-review-workflow.js     # Review tiers and thresholds
├── crm-lead-schema.js         # Record normalization and validation
├── crm-lead-store.js          # IndexedDB persistence
├── crm-lead-dedup.js          # Email/phone deduplication
├── crm-lead-export.js         # CSV/JSON export
├── crm-lead-import.js         # JSON import
├── crm-whatsapp-link.js       # wa.me URL + template tokens
├── crm-whatsapp-queue.js      # Outreach queue
├── voice-capture.js           # Speech-to-text lead capture (ES module)
├── models/
│   ├── det_ppocr_v4.onnx      # PP-OCRv4 text detection (~4.7 MB)
│   ├── rec_ppocr_v4_int8.onnx # PP-OCRv4 recognition, INT8 QDQ (~37.6 MB)
│   └── rec_ppocr_v4.onnx      # float source for the quantised build (~111.6 MB, not fetched at runtime)
└── vendor/
    ├── alpine.min.js
    ├── tailwind.css
    └── ort/                   # ort.wasm.min.js + plain WASM runtime (.mjs/.wasm)
```

### 5.2 Offline Caching Strategy (`sw.js`)

- **Install:** `CORE_ASSETS` (shell, CRM modules, worker, image-conditioning helpers, dictionary,
  ORT JS, ORT `.mjs` glue) are
  cached with `addAll` — a failure aborts install. `HEAVY_ASSETS` (WASM binaries and both `.onnx`
  models) are cached best-effort with `Promise.allSettled`, so a slow model download never blocks
  install and is retried on the next fetch.
- **Fetch:** cache-first with background revalidation — a cached response is returned immediately
  while a successful 200 response refreshes the entry; on network failure the cached copy is served.
  `/sw.js` itself bypasses the cache.
- **Activation:** `skipWaiting()` + `clients.claim()`; every cache other than the current
  `CACHE_NAME` is deleted. **Any change to a precached file requires a `CACHE_NAME` bump**, otherwise
  returning users keep stale assets.
- **Model choice:** only `models/rec_ppocr_v4_int8.onnx` is precached; the 111.6 MB float source stays
  in the repository for provenance but is never requested by the client.

---

## 6. Performance & Implementation Constraints

- **Memory:** exactly one `ort.InferenceSession` pair per worker lifetime, reused across scans.
- **Threads:** `numThreads = 1`. Multi-threaded WASM needs cross-origin isolation (`COOP`/`COEP` +
  `SharedArrayBuffer`), which `npx serve` and Netlify do not provide by default.
- **No build step, no CDN:** vanilla JS + vendored Alpine/Tailwind/ORT; files run directly from
  `npx serve .`.
- **Model weight:** the INT8 recognition graph (~37.6 MB) dominates download and WASM memory and is
  precached best-effort only. It is the quantised build of the 111.6 MB float model; see
  `scripts/quantize-recognition-model.py`.
- **MIME correctness:** hosts must serve `.mjs` as JavaScript and `.wasm` as `application/wasm`;
  otherwise ORT cannot import its WASM glue and the worker silently degrades to fallback mode.
- **Graceful degradation:** missing models, empty detections or unsupported images never crash the
  UI — the worker reports `READY (fallback)` or `COMPLETE` with empty text and the user can type the
  lead manually.

---

## 7. Implementation Status & Verification

| Area | State | Evidence |
| :--- | :--- | :--- |
| Detection + recognition inference | Working with the shipped models | `READY — Models loaded and sessions created successfully` |
| Quantised recognition model (37.6 MB) | Working, text-identical to float | `scripts/quantize-recognition-model.py --verify` |
| Lead extraction, validation, confidence | Working | `tests/phase5.task5.2.5/5.2.6/5.2.7.*` |
| Review tiers | Working | `tests/phase5.task5.3.review-workflow.spec.js` |
| Local CRM (store, dedup, export, import) | Working | `tests/phase6.*` |
| WhatsApp outreach + backup reminder | Working | `tests/phase7.task7.1.*` |
| Voice capture | Working | `tests/phase8.*`, `tests/phase10.voice-pause-and-reset.spec.js` |
| Mobile PWA shell | Working | `tests/phase9.mobile-pwa.spec.js` |
| Model wiring + live dispatch | Working | `tests/phase10.task10.1.ocr-model-wiring.spec.js` |
| Photo conditioning (deskew + contrast) | Working; straight cards untouched | `tests/phase10.task10.5.ocr-accuracy-breadth.spec.js` |
| Non-Latin (CJK) recognition | Working; lead extraction stays Latin-oriented | `tests/phase10.task10.5.ocr-accuracy-breadth.spec.js` |

Verification:

```bash
node --check ocr.worker.js
npx playwright test                      # full gate
npx serve .                              # manual smoke on http://localhost:3000
```
