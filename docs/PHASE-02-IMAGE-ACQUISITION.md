# PHASE 02 — IMAGE ACQUISITION

**Status:** Delivered.
**Reconstruction note:** this file was a 0-byte placeholder. It was written on 2026-12-02 from the
implemented code and the Playwright specs. It records what ships, not an original plan.

---

## Deliverables (as built)

- **File / camera picker.** Hidden `<input id="ocr-image-input" type="file" accept="image/*">`
  opened by the visible `#ocr-pick-image-btn`. No `capture` attribute is forced, so the OS/browser
  decides whether to offer the camera or the gallery.
- **Clipboard paste.** `@paste="handlePasteImage($event)"` on `#clienthub-lead-panel`; the first
  `image/*` clipboard item is decoded and processed.
- **Live camera.** `toggleLiveCamera` / `stopLiveCamera` via `getUserMedia`, with tracks stopped on
  `pagehide`. Requires a secure context; otherwise the UI shows a clear error and points at the
  picker or paste path.
- **Decode and downscale.** `decodeSourceToOcr` uses `createImageBitmap`, draws to an offscreen
  canvas capped at **1,280 px on the longest side** (aspect preserved, never upscaled), then reads
  back `ImageData`.
- **Worker hand-off.** `runOcr(imageData)` posts `{ type: 'RUN_OCR', payload: { imageData } }`.
  Decode failures set `ocrStatus = 'ERROR'` and surface `errorMessage`.

## Artifacts

| File | Role |
| :--- | :--- |
| `index.html` | `triggerFilePicker`, `handleImageFile`, `handlePasteImage`, `decodeSourceToOcr`, `runOcr`, `toggleLiveCamera`, `stopLiveCamera` |
| `ocr.worker.js` | Consumes `RUN_OCR` payloads |
| `styles` (Tailwind) | 44 px minimum touch targets, `sr-only` file input |

## Verification

```bash
npx playwright test tests/phase10.task10.1.ocr-model-wiring.spec.js
```

- `capture controls exist and flat worker messages are applied live` asserts both controls exist.
- `scanned card flows from the file input through the worker into the lead form` drives the real
  file input with a generated card.

## Known deviations

- `ImageData` is **not** transferable, so DESIGN v1.0's "zero-copy `ArrayBuffer` transfer" does not
  apply. The payload is already capped at 1,280 px, so the clone cost is acceptable.
- The live-camera block is not covered by an automated test (it needs a device camera); it is
  exercised manually only.
