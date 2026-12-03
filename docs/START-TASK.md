Read:

docs\ClientHubDevAgent.md

docs\CLIENTHUB-PROJECT-CONTEXT.md  ← start with the "Resume Brief" section

docs\LESSONS-LEARNED.md

Current Task:

[PASTE TASK]

Follow the ClientHub Golden Workflow.

Implement only the current task.

---

## Where we left off (2026-12-03, Task 10.4)

- Last code commit: `72bde6c` (Task 10.1 — OCR model wiring). Docs/hygiene followed in 10.2 and 10.3;
  Task 10.4 replaced the runtime recogniser with the INT8 QDQ build (`DESIGN.md` v1.2).
- Working tree: clean. Gate: `npx playwright test` → 48 passed / 0 failed.
- Real inference is live: `INIT` reports `READY — Models loaded and sessions created successfully`
  in ~2.7 s; `RUN_OCR` on the 900 × 320 probe card takes ~3.6 s.
- Next task: **10.5 — OCR accuracy breadth** (photographed cards, rotation/skew, non-Latin scripts).
- Do not re-enable the 111.6 MB float recogniser: `models/rec_ppocr_v4.onnx` is the provenance and
  parity reference only. Runtime uses `models/rec_ppocr_v4_int8.onnx`.

If the task above is still `[PASTE TASK]`, treat Task 10.5 as the current task.
