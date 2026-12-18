Read:

docs\ClientHubDevAgent.md

docs\CLIENTHUB-PROJECT-CONTEXT.md  ← start with the "Resume Brief" section

docs\LESSONS-LEARNED.md

Current Task:

[PASTE TASK]

Follow the ClientHub Golden Workflow.

Implement only the current task.

---

## Where we left off (2026-12-18, Task 14.2)

- **Task 14.2 is complete (`61c4c20`, not pushed): HubSpot scanner UI refinement** on top of Task
  14.1's three-stage scanner in `#ch-card-scanner`:
  - capture: clipped stage `::before` vignette replacing the 9999 px frame shadow, opaque frame and
    z-indexed helper/error/engine badge; dock controls disabled + `aria-busy` while scanning;
  - contrast: AA tokens (`#C7431F` Save Contact, `#00748C` teal ink, `#006B5B` emerald ink,
    `#B45309` warning ink, `#7C8FA5` empty dot), visible confidence labels and `jobTitle` tracking,
    28 px painted clear disc inside a 44 px hit target;
  - errors: `workerFailed`, `role="alert"` panel with Retry OCR / Choose another photo, `retryWorker()`,
    capture-stage failure handling with preview kept, "OCR unavailable" engine badge, "No text
    detected" thumbnail badge; `startScanner()` prevents unhandled init rejections;
  - layout: 320 px flex review header, full-width stacked actions below 480 px, snippet helper +
    active-target row tint + ARIA labels, centered 680 px desktop capture, 960 px two-column review
    at >= 960 px.
- Scanner CSS remains appended to `src/styles/tokens.css` as `ch-hs-*` classes (no `<style>` in
  `index.html`, no separate asset, no external URL). `sw.js` uses `clienthub-v27-cache`; nine
  existing cache-literal pins plus Task 14.1's retake/save contrast pins were updated in the same
  commit. Details: `docs/TASK-14.2-HUBSPOT-SCANNER-REFINEMENT.md`.
- **Gate:** `npx playwright test tests/ --reporter=line` → **124 passed / 0 failed** (new 7-test
  `phase14.task14.2.hubspot-scanner-refinement.spec.js`). Plain `npx playwright test` also picks up
  `verify-authenticated-pwa.spec.js` (3 SSO-protected Netlify production checks that time out
  unauthenticated; not part of the local gate).
- **Still true:** `index.html` may contain no `<style>` (7.5.1 guard); every static class must
  resolve from `vendor/tailwind.css` or `src/styles/tokens.css` (12.4 guard); `#scan-card-btn` stays
  `.ch-btn-primary` blue (12.2 pin); Phase 6.4 review buttons remain in the footer; Pages serves
  from `/vyapar-crm/` so no root-absolute asset refs.
- **Next action:** no task is open. Pick the next roadmap item before writing code; nothing is
  blocked.

## Earlier baseline (2026-12-16, Task 14.1)

- **Task 14.1 is complete (`6119b8b`): HubSpot-style business card scanner** in
  `#ch-card-scanner` across `capture` → `scanning` → `review`: dark `#0B1623` viewfinder, CR80
  1.75:1 reticle with four corner brackets, `#0F1E2E` dock with 72 px white shutter and blue
  `#scan-card-btn`, coral→teal scan line, sticky review header, five field rows, snippet chips and
  the existing footer save buttons. Cache was `clienthub-v26-cache`, gate **117 passed / 0 failed**.

## Earlier baseline (2026-12-06, Task 10.9)

- Phase 10 is complete (Tasks 10.1–10.9).
- **Task 10.9** fixed cold-start OCR on slow links (180 s / 300 s budgets at the 0.25 MB/s floor);
  `sw.js` `HEAVY_ASSETS` precaches only the jsep WASM variant.
- **Task 10.8** restructured the workspace into an ARIA tab list (Capture / Leads / WhatsApp
  Outreach): one panel at a time under 640 px, all three visible on wide viewports.
- Older context still true: Pages must stay on `build_type: workflow`; `.onnx` files are LFS objects
  (`lfs: true` required on any checkout); runtime uses `models/rec_ppocr_v4_int8.onnx`, and
  `models/rec_ppocr_v4.onnx` is the provenance/parity reference only.
- Gate at that time was 73 passing; historical details remain in `docs/CLIENTHUB-PROJECT-CONTEXT.md`.

If the task above is still `[PASTE TASK]`, ask which roadmap item to take next; do not invent one.
