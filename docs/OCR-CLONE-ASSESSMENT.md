# OCR Card-Scanning Feasibility Report

**Date:** 2026-12-10
**Subject:** Cloning Snap2CRM's business-card scanning experience into ClientHub
**Scope:** Analysis only — no implementation

---

## Verdict

**Yes for the capability, no for a copy — and ClientHub is further along than the question implies.**

ClientHub is not starting from zero. It ships a real on-device OCR pipeline: PP-OCRv4 detection
(`det_ppocr_v4.onnx`, 4.7 MB) plus int8 recognition (`rec_ppocr_v4_int8.onnx`, 37.6 MB) running
through onnxruntime-web inside a classic Web Worker, with a 6,623-class dictionary covering Latin
and CJK, so Chinese cards already decode. Before inference, `ocr-image-preprocess.js` lifts
under-exposed photos with a 1–99 percentile contrast stretch and corrects skew up to ±15° using
projection-profile scoring. After inference, `ocr.worker.js` extracts name, phone, email and
company, scores confidence, and the app adds validation, a manual-review workflow, email/phone
deduplication, IndexedDB storage, CSV/JSON export and a WhatsApp outreach queue. Ninety-eight
tracked Playwright tests pin all of it, including an end-to-end rotated, shadowed, CJK card. That is
the "extract a card into a CRM record" loop, working offline, today.

## What is actually missing

The gaps against Snap2CRM's marketed flow are narrower than they look:

1. **The in-app scanner is unreachable.** `toggleLiveCamera()`, `captureCameraFrame()` and a
   1280 px frame grab exist in `index.html`, but no `<video x-ref="cameraVideo">` or button uses
   them. Users get the OS camera via `accept="image/*"` or a pasted screenshot. Wiring the existing
   methods into a proper viewfinder is a small, self-contained task.
2. **No quad detection or perspective warp.** ClientHub rotates a slightly crooked photo; it cannot
   find the card's four corners and flatten a card shot at an angle on a desk. This is the one
   genuinely new piece of engineering: edge/contour detection, corner ordering, homography, then a
   crop before OCR. It is well-trodden image processing, but it is days, not hours, and needs its own
   fixtures.
3. **Field breadth.** Only name, phone, email, company and raw text are parsed. Snap2CRM also
   surfaces job title, website and address, which means three new extractors plus schema, UI and
   export changes.
4. **No batch/multi-card capture and no CRM sync.** ClientHub intentionally avoids a cloud; there is
   no HubSpot connector, and adding one would break the offline-first promise rather than extend it.

## Constraints

- The offline bundle already precaches roughly 43 MB of models with 120 s / 240 s cold-init budgets,
  so adding a second vision model for corners would be expensive. Better to detect quads with plain
  pixel maths, as the preprocessor already does.
- Do not reuse Snap2CRM's app, assets or stylesheets, and keep the Apache-licensed PP-OCR models
  already vendored.
- Respect the parked `hubspot-tokens.css` work — nothing from that listing should enter the tree.

## Realistic plan

Three tasks:

1. **Live camera overlay** — wire the existing methods to a `<video>` viewfinder and shutter (≈ 1.5).
2. **Quad detection and perspective crop** — corners, homography, flatten, with synthetic fixtures
   (≈ 3–5).
3. **Title / website / address extraction** — parsers plus schema, UI and export updates (≈ 2).

A faithful *behavioural* clone of the scanning experience is achievable without touching the model
stack; a visual clone is neither necessary nor lawful.
