# PHASE 03 — OCR PIPELINE (DETECTION & PRE-PROCESSING)

**Status:** Delivered.
**Reconstruction note:** this file was a 0-byte placeholder. It was written on 2026-12-02 from
`ocr.worker.js` and the Playwright specs. It records what ships, not an original plan.

---

## Deliverables (as built)

### Runtime bootstrap (`INIT`)

- `importScripts(new URL('./vendor/ort/ort.wasm.min.js', workerBaseUrl).href)` - the plain WASM
  ONNX Runtime build is vendored locally; no CDN is used at runtime and the heavy JSEP/WebGPU
  runtime is not loaded on iOS.
- `ort.env.wasm.wasmPaths` points at `./vendor/ort/`, `ort.env.wasm.numThreads = 1`.
- Sessions are created with `{ executionProviders: ['wasm'] }`:
  `./models/det_ppocr_v4.onnx` (30 s budget) and `./models/rec_ppocr_v4_int8.onnx` (120 s budget).
- Failure is contained: the worker still reports `READY`, with the message
  `Initialized in offline fallback mode`. Success reports
  `Models loaded and sessions created successfully`.

### Detection preprocessing

| Function | Behaviour |
| :--- | :--- |
| `calculateTargetDimensions` | Rounds width/height up to multiples of 32; longest side capped at 960 |
| `preprocessImage` | ImageNet normalization (mean `[0.485, 0.456, 0.406]`, std `[0.229, 0.224, 0.225]`), HWC → NCHW `[1, 3, H, W]` |

### DB post-processing

1. `binarizeProbabilityMap` at `thresh = 0.3`.
2. `extractComponents` (connected components, `minArea = 9`).
3. Mean probability per component must be ≥ `boxThresh = 0.5`.
4. `unclipQuad` expands the kernel by `unclipRatio = 1.6`.
5. Scale map coordinates back to source coordinates.
6. `padRecognitionBox` expands each box by **+50 % height / +4 % width** (clamped to the image).

Step 6 is required because DB predicts a shrunk text kernel: without it, crops are roughly half the
glyph height and recognition loses ascenders, descenders and inter-word spaces.

### Status contract

Worker → UI messages are `{ status, message, ...extra }` with `status ∈ { READY, COMPLETE, ERROR }`.
Detection results reach the UI as `boxes: [{ points: [[x,y]…], score }]`.

## Artifacts

| File | Role |
| :--- | :--- |
| `ocr.worker.js` | `handleInit`, `withInitTimeout`, `calculateTargetDimensions`, `preprocessImage`, `postProcessDbOutput`, `padRecognitionBox` |
| `models/det_ppocr_v4.onnx` | PP-OCRv4 text detection graph (≈4.7 MB) |

## Verification

```bash
npx playwright test tests/phase10.task10.1.ocr-model-wiring.spec.js
```

- `worker INIT loads the shipped ONNX models instead of falling back`
- End-to-end scan: 4 boxes detected on a synthetic 900 × 320 card, `COMPLETE` in ~7–10 s.

## Known deviations

- The 2,000 ms init timeout of the original design guaranteed fallback; it was replaced by the
  30 s / 120 s budgets in Task 10.1.
- Lowering `thresh` to 0.15 was tested and changed nothing; the real defect was the shrunk box.
