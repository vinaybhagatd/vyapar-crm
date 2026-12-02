# PHASE 10 — HARDENING

**Status:** In progress. Tasks 10.0–10.3 delivered; 10.4 needs a decision; 10.5 outstanding.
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

## Task 10.2 — Documentation reality refresh (this pass)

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
deployment. No behaviour change; gate 44/44.

## Remaining

| Task | Scope |
| :--- | :--- |
| 10.4 | Recognition model size / offline-cache strategy (111 MB) — needs a product decision first |
| 10.5 | OCR accuracy breadth: photographed cards, rotation/skew, non-Latin scripts |
