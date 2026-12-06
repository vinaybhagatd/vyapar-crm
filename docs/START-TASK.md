Read:

docs\ClientHubDevAgent.md

docs\CLIENTHUB-PROJECT-CONTEXT.md  ← start with the "Resume Brief" section

docs\LESSONS-LEARNED.md

Current Task:

[PASTE TASK]

Follow the ClientHub Golden Workflow.

Implement only the current task.

---

## Where we left off (2026-12-06, Task 10.8)

- Phase 10 is complete (Tasks 10.1–10.8).
- **Task 10.8** restructured the workspace into an ARIA tab list (Capture / Leads / WhatsApp
  Outreach) over three `role="tabpanel"` regions. Phones (`max-width: 639px`) show one panel at a
  time; wide viewports keep all three visible and the tab list acts as a section switcher. Global
  feedback (status/confidence, review summary, backup reminder, notices) stays outside the panels.
  `sw.js` → `clienthub-v15-cache`.
- Gate: `npx playwright test --reporter=line` → 68 passed / 0 failed.
- Constraints that shaped 10.8 and will shape anything similar: `index.html` may contain **no
  `<style>`** (7.5.1 guard), and `vendor/tailwind.css` has no `hidden`, `sm:block`, `sticky` or
  `min-h-[44px]`. See the "UI, layout and tabs" section of `LESSONS-LEARNED.md`.
- Still open and unspecced: **cold-start OCR on slow links.** `ocr.worker.js` gives the detector 30 s,
  but that budget also has to cover the ~28 MB ORT WASM runtime, so links slower than ~1.1 MB/s fall
  back on a first visit. Measured here: ~33 s to a real `READY`, i.e. very little headroom.
- Older context still true: Pages must stay on `build_type: workflow`; `.onnx` files are LFS objects
  (`lfs: true` required on any checkout); runtime uses `models/rec_ppocr_v4_int8.onnx`, and
  `models/rec_ppocr_v4.onnx` is the provenance/parity reference only.
- No next task is specified. Choose the next roadmap item before writing code.

  **Update 2026-12-06:** Task 10.9 (OCR init budgets) is now specified in
  `docs/TASK-10.9-OCR-INIT-BUDGETS.md` and awaits approval. Do not implement it until approved.

If the task above is still `[PASTE TASK]`, ask which roadmap item to take next; do not invent one.
