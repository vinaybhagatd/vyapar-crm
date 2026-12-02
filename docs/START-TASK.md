Read:

docs\ClientHubDevAgent.md

docs\CLIENTHUB-PROJECT-CONTEXT.md  ← start with the "Resume Brief" section

docs\LESSONS-LEARNED.md

Current Task:

[PASTE TASK]

Follow the ClientHub Golden Workflow.

Implement only the current task.

---

## Where we left off (2026-12-02, Task 10.3)

- Last code commit: `72bde6c` (Task 10.1 — OCR model wiring). Docs/hygiene followed in 10.2 and 10.3
  (`DESIGN.md` v1.1, `README.md`, all `docs/PHASE-*.md`, stale files removed).
- Working tree: clean. Gate: `npx playwright test` → 44 passed / 0 failed (~1.1–1.4 min).
- Real inference is live: `INIT` reports `READY — Models loaded and sessions created successfully`.
- Next task requires a **decision**, not code: **10.4 — recognition model size / offline strategy**
  for the 111 MB `rec_ppocr_v4.onnx`. Options: (A) quantised/mobile model, (B) load on first scan
  instead of precaching, (C) accept the 111 MB download. Do not implement before choosing.
- After 10.4: **10.5 — OCR accuracy breadth** (photographed cards, rotation/skew, non-Latin).

If the task above is still `[PASTE TASK]`, ask which 10.4 option to take before writing code.
