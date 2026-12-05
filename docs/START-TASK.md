Read:

docs\ClientHubDevAgent.md

docs\CLIENTHUB-PROJECT-CONTEXT.md  ← start with the "Resume Brief" section

docs\LESSONS-LEARNED.md

Current Task:

[PASTE TASK]

Follow the ClientHub Golden Workflow.

Implement only the current task.

---

## Where we left off (2026-12-04, Task 10.5)

- Phase 10 is complete. Task 10.5 added `ocr-image-preprocess.js` (deterministic deskew +
  percentile contrast lift), wired it into `ocr.worker.js`, precached it under
  `clienthub-v12-cache`, and proved CJK recognition end to end.
- Working tree: clean. Gate: `npx playwright test` → 58 passed / 0 failed.
- Real inference is live: `INIT` reports `READY — Models loaded and sessions created successfully`
  in ~2.7 s; `RUN_OCR` on the 900 × 320 probe card takes ~3.6 s. An 8° rotated card is deskewed and
  returns a 100-confidence lead; a low-contrast photo is normalised; Chinese text decodes.
- No next task is specified. Phase 10 has no remaining items — choose the next roadmap item before
  writing code.
- Do not re-enable the 111.6 MB float recogniser: `models/rec_ppocr_v4.onnx` is the provenance and
  parity reference only. Runtime uses `models/rec_ppocr_v4_int8.onnx`.

If the task above is still `[PASTE TASK]`, ask which roadmap item to take next; do not invent one.
