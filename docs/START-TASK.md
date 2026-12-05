Read:

docs\ClientHubDevAgent.md

docs\CLIENTHUB-PROJECT-CONTEXT.md  ← start with the "Resume Brief" section

docs\LESSONS-LEARNED.md

Current Task:

[PASTE TASK]

Follow the ClientHub Golden Workflow.

Implement only the current task.

---

## Where we left off (2026-12-05, Tasks 10.6 + 10.7)

- Phase 10 is complete (Tasks 10.1–10.7).
- **Task 10.6** fixed deployment: `actions/checkout@v4` now sets `lfs: true` (the `.onnx` files are
  LFS objects, so the Pages artifact had been shipping 132-byte pointers), a `Verify LFS models were
  fetched` step fails the job on pointers, and the Pages site source was switched from
  `build_type: legacy` (a Jekyll build of the branch tree) to `workflow`.
- **Task 10.7** made the app path-portable: all 14 root-absolute asset references in `index.html` are
  now deployment-relative (`register('./sw.js')` included), `manifest.json` uses `./` and relative
  icon paths, and `sw.js` is on `clienthub-v14-cache`.
- The live site at `https://vinaybhagatd.github.io/vyapar-crm/` now serves the real models (4.7 MB
  detection, 37.6 MB INT8 recognition), mounts Alpine, applies Tailwind and reaches `Status: READY`.
- Working tree: clean. Gate: `npx playwright test` → 64 passed / 0 failed.
- No next task is specified. Choose the next roadmap item before writing code.
- Do not re-enable the 111.6 MB float recogniser: `models/rec_ppocr_v4.onnx` is the provenance and
  parity reference only. Runtime uses `models/rec_ppocr_v4_int8.onnx`.

If the task above is still `[PASTE TASK]`, ask which roadmap item to take next; do not invent one.
