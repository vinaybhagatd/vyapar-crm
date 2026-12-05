# PHASE 10 — HARDENING

**Status:** Complete. Tasks 10.0–10.5 delivered.
**Reconstruction note:** this file was a 0-byte placeholder. It was written on 2026-12-02 from the
implemented code, the specs and `docs/CLIENTHUB-PROJECT-CONTEXT.md`.

---

## Task 10.0 — Pause-tolerant voice & reset

Delivered before the numbering above was fixed.

- Voice capture keeps listening across short pauses (4,500 ms silence hold) so name and phone can be
  spoken in one go.
- "Reset Lead" clears the form, OCR text, boxes, validation, review state and saved-lead context.
- Verification: `tests/phase10.voice-pause-and-reset.spec.js`.

## Task 10.1 — OCR model wiring (delivered 2026-12-02)

The build previously reported `READY` but never ran neural OCR: the worker requested
`./vendor/ort/ch_PP-OCRv4_*_infer.onnx` (absent) with a 2 s timeout and always fell back.

| Change | Detail |
| :--- | :--- |
| Model paths | `./models/det_ppocr_v4.onnx`, `./models/rec_ppocr_v4.onnx` |
| Init budgets | det 30 s, rec 120 s (fallback path preserved) |
| Recognition geometry | height from `recSession.inputMetadata` (32), width aspect-preserving, ×8, clamped 32–640 |
| Dictionary | full 6,625-class `ocr-character-dict.js` (blank + 6,623 `ppocr_keys_v1` + space) |
| Crop padding | `padRecognitionBox` +50 % height / +4 % width (DB emits a shrunk kernel) |
| Resampling | area averaging instead of nearest-neighbour |
| Capture UI | restored `#ocr-pick-image-btn` + hidden `#ocr-image-input`, panel `@paste`, orphan `</div>` removed |
| Message dispatch | `handleWorkerMessage` uses `status \|\| type` and unwraps `payload` |
| Voice wiring | single `attachVoiceDefaultsToLeadBindingApp` wrapper, single silence constant |
| Offline cache | dictionary precached, `CACHE_NAME` → `clienthub-v10-cache` |

Result: `READY — Models loaded and sessions created successfully` in ~5 s; a synthetic 900 × 320
card yields 4 boxes and `Rahul Sharma / Sharma Retail & Logistics / +9198765 43210 /
rahul@sharmatraders.in` at 100 confidence.

Verification: `tests/phase10.task10.1.ocr-model-wiring.spec.js` (4 tests — dictionary contract, live
dispatch, real model load, end-to-end scan through the file input).

## Task 10.2 — Documentation reality refresh (delivered)

- `DESIGN.md` rewritten against the code (v1.1): local ORT, 1,280 px cap, model-derived recognition
  geometry, 6,625-class dictionary, cache `clienthub-v10-cache`, real CRM schema, review tiers.
- `README.md` rewritten as ClientHub documentation (was "Vyapar Partner v3.16" with Tesseract.js).
- Empty phase specs filled: 02, 03, 05, 06, 07, 08, 09, 10. Files whose names contradicted the
  delivered scope were renamed (05 review workflow, 07 WhatsApp outreach, 08 voice capture,
  09 mobile PWA) and the double extension on Phase 04 was fixed.

## Task 10.3 — Repository hygiene (delivered 2026-12-02)

Deleted after a repo-wide reference check:

```text
ocr.worker-v1.js, ocr.worker-original.js, index.html.bak.phase7, verify-task-02.js,
New Text Document.txt (root, docs/, tests/, .github/workflows/)
```

Kept deliberately: the git-ignored `archive/` scratch area, content assets (podcast `.m4a`, user-guide
PDF, icon PNG, `import_vyapar_leads.csv`), and the live `.github/workflows/deploy.yml` Pages
deployment. No behaviour change; gate 48/48.

## Task 10.4 — Quantised recognition model (delivered 2026-12-03)

The 111.6 MB float recognition graph was the dominant offline cost. Decision: quantise it rather than
weaken offline-first behaviour, using only the shipped model as the source.

| Aspect | Before | After |
| :--- | :--- | :--- |
| Recognition asset | `models/rec_ppocr_v4.onnx`, 111.6 MB | `models/rec_ppocr_v4_int8.onnx`, 37.6 MB |
| Worker path | `./models/rec_ppocr_v4.onnx` | `./models/rec_ppocr_v4_int8.onnx` |
| Offline cache | `clienthub-v10-cache` | `clienthub-v11-cache` |
| `INIT` → `READY` | ~5.0–5.5 s | ~2.7 s (warm) |
| `RUN_OCR`, 900 × 320 card | ~7–10 s | ~3.6 s |
| Recognised text | exact | exact (same values, confidence 100) |

Build: `scripts/quantize-recognition-model.py` (build-time only). It lifts the model's `Constant`
weights into initializers, calibrates at `1 × 3 × 32 × 320` on synthetic card text, runs QDQ
quantisation (`Conv`/`MatMul`/`Gemm`, per-channel INT8 weights, QUInt8 activations), upgrades the
graph to opset 13 for per-channel `DequantizeLinear`, restores dynamic batch/width, and strips the
calibration `value_info` that would otherwise log a stale-shape warning on every inference.

Verification (`--verify`): on realistic Arial renderings at the worker's own geometry, decoded text is
identical to the float model on 8/8 lines; mean per-timestep argmax agreement 0.988. The browser
end-to-end spec asserts the exact name, company, phone, email and confidence 100. Full gate 48/48.

The 111.6 MB float model is kept in `models/` as the provenance for the quantised asset and the parity
reference. It is never fetched at runtime.

## Task 10.5 — OCR accuracy breadth (delivered 2026-12-04)

Photographed cards failed in two predictable ways: a few degrees of camera roll broke the detector's
axis-aligned boxes, and under-exposure compressed glyphs into the paper. Both are now handled by a
pure module before detection, and the CJK coverage of the existing 6,625-class dictionary is proven.

| Aspect | Before | After |
| :--- | :--- | :--- |
| Rotation | ±8° card produced partial/garbled lines | estimated and corrected (coarse 2°, fine 0.5°, ±15°) |
| Uneven light | low-contrast photo lost glyphs | 1 %/99 % percentile stretch when the range is compressed |
| Straight, well-lit card | unchanged | unchanged (same `ImageData` reference, no rotation, no contrast change) |
| CJK card | decoded but untested | `王小明` / `上海贸易有限公司` asserted end to end |
| Offline cache | `clienthub-v11-cache` | `clienthub-v12-cache` (new `CORE_ASSETS` entry) |

Implementation:

- `ocr-image-preprocess.js` — DOM-free helpers: `estimateSkewAngle` (Sobel edge magnitude +
  projection-profile search), `rotateImageData` (bilinear, white letterbox), `normalizeIllumination`
  (percentile stretch, skipped when already full-range or flat) and `preprocessImageData`.
- `ocr.worker.js` imports it via `importScripts` and applies conditioning before
  `calculateTargetDimensions`; detection, box scaling and cropping all use the conditioned image, and
  the `COMPLETE` payload carries `{ skewAngle, rotationApplied, contrastNormalized }`.
- `sw.js` precaches the module and bumps `CACHE_NAME` to `clienthub-v12-cache`.
- `tests/phase5.task5.2.9.no-ui.spec.js` import-count guard moved from 2 to 3 (the new import is the
  only reason); the DOM-free assertion still applies.

Verification: `tests/phase10.task10.5.ocr-accuracy-breadth.spec.js` (6 tests) covers the pure helpers
(identity path, ±3/5/7/9/12° estimation and correction, blank input, one-shot contrast stretch), the
CJK dictionary/CTC decode, the worker/cache/DOM-free wiring, and a single end-to-end run with a
rotated card, a low-contrast noisy photo and a Chinese card. Measured on the real models: 8° skew
estimated at 7.5°, rotated card and noisy photo both yield confidence 100, CJK text decoded verbatim.
Full gate **58/58**.

## Remaining

None. Phase 10 is complete (Tasks 10.1–10.5).
