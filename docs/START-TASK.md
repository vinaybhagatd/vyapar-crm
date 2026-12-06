Read:

docs\ClientHubDevAgent.md

docs\CLIENTHUB-PROJECT-CONTEXT.md  ← start with the "Resume Brief" section

docs\LESSONS-LEARNED.md

Current Task:

[PASTE TASK]

Follow the ClientHub Golden Workflow.

Implement only the current task.

---

## Where we left off (2026-12-06, Task 10.9)

- Phase 10 is complete (Tasks 10.1–10.9).
- **Task 10.9** fixed cold-start OCR on slow links. The 30 s detector budget also had to carry the
  ~29.5 MB ORT WASM runtime, so that phase was 34.3 MB and aborted at ~31 s on a ~550 KB/s link.
  Budgets are now 180 s / 300 s against a documented `INIT_BUDGET_FLOOR_BYTES_PER_SEC = 250000`;
  the worker emits additive `INIT_PROGRESS` phases shown by `#ocr-loading-hint`; `sw.js`
  `HEAVY_ASSETS` precaches only the jsep WASM variant (−61.4 MB of competing install traffic).
  Measured at 550 KB/s: `READY — Models loaded and sessions created successfully` at 140.4 s.
  `sw.js` → `clienthub-v16-cache`.
- Gate: `npx playwright test --reporter=line` → 73 passed / 0 failed.
- **Task 10.8** restructured the workspace into an ARIA tab list (Capture / Leads / WhatsApp
  Outreach): one panel at a time under 640 px, all three visible on wide viewports. Constraints that
  still apply: `index.html` may contain **no `<style>`** (7.5.1 guard), and `vendor/tailwind.css` has
  no `hidden`, `sm:block`, `sticky` or `min-h-[44px]` (see "UI, layout and tabs" in
  `LESSONS-LEARNED.md`).
- Older context still true: Pages must stay on `build_type: workflow`; `.onnx` files are LFS objects
  (`lfs: true` required on any checkout); runtime uses `models/rec_ppocr_v4_int8.onnx`, and
  `models/rec_ppocr_v4.onnx` is the provenance/parity reference only.
- No next task is specified. Choose the next roadmap item before writing code.

If the task above is still `[PASTE TASK]`, ask which roadmap item to take next; do not invent one.
