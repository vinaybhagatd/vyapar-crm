---
description: Persistent ClientHub implementation and release learnings
applyTo: "**/*.{js,html,md,toml}"
---

# ClientHub Learnings

- Voice Capture is a two-stage UI: interim speech is status-only, while final fragments are merged
  and applied after a stable delay. Reset/Stop must cancel the pending apply timer. Wrong pattern:
  writing every `onInterim` or `onResult` fragment directly into `lead.name` or `lead.phone`.
- Voice Capture must translate browser recognition failures into user-actionable status text.
  Request microphone permission explicitly and handle unsupported recognition, denied permission,
  no speech and unavailable audio.
- Google Reviews remains an offline/manual CRM reputation workflow unless a real Google Business
  Profile API integration is implemented and verified. Do not claim live public-review sync.
- Netlify `Deploy is live` means the deploy succeeded, not that the public URL is anonymous.
  Check team/site SSO and password protection, and verify with an HTTP/public browser probe.
- Bump `sw.js` `CACHE_NAME` whenever a precached UI asset changes. Returning browsers otherwise
  continue serving stale HTML or JavaScript.
- Before launching or testing ClientHub, ensure `tests/ui-overlap-detection.spec.js` is present and
  implements the Playwright/DOM overlap checks; implement or repair it if needed, then run
  `npm run test:ui-overlap` before launching the app or running other tests.
- Treat existing untracked files and unrelated worktree edits as user-owned. Inventory and preserve
  them; do not stage, commit, or clean them up without explicit user direction.
