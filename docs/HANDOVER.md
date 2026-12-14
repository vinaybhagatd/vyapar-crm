# ClientHub Handover

**Updated:** 2026-12-11
**Repository:** `main`
**Latest commit:** `c1cc97d` — `feat(clienthub): add Google Reviews and fix voice capture`
**Follow-up commit:** `ec721c1` — `fix(clienthub): rebuild styles and stabilize voice capture`
**Remote:** `origin/main`
**Netlify project:** `clienthub-crm`

## Delivered

- Added a Google Reviews panel to the CRM for business/place configuration, direct review links,
  manual review entry, rating summaries, and review response status.
- Added WhatsApp review-request links and linked review-request status/rating fields to CRM leads.
- Added Google Reviews persistence in IndexedDB/CRM schema and a local/offline helper module.
- Fixed Save Lead and Reset Lead behavior in the Alpine capture form.
- Fixed Voice Capture start, permission errors, microphone teardown, transcript merging, repeated
  name cleanup, and fragmented spoken-number assembly.
- Bumped the PWA cache through `clienthub-v25-cache`.
- Added targeted Playwright coverage for Google Reviews and Voice Capture.

## Verified

Local ClientHub suite: **112 Playwright tests passed**.

Key verification commands:

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"
node --check google-reviews.js
node --check voice-capture.js
npx playwright test tests/phase8.voice-capture.spec.js tests/phase10.task10.8.workspace-tabs.spec.js
```

## Deployment

Netlify production deploy completed successfully.

- Public alias: `https://clienthub-crm.netlify.app/`
- Unique deploy: `https://6b1c30324718de1e9b465d28--clienthub-crm.netlify.app/`
- Netlify deploy ID: `6b1c30324718de1e9b465d28`
- Deploy title: `Deploy ClientHub Google Reviews and Voice Capture fixes`
- Follow-up unique deploy: `https://6b2007a74e3bdf1ce843068a--clienthub-crm.netlify.app/`
- Follow-up Netlify deploy ID: `6b2007a74e3bdf1ce843068a`
- Follow-up deploy title: `Deploy ClientHub voice and stylesheet follow-up fixes ec721c1`

The site remains private by MABS Team SSO policy:

- Team `site_sso_login_context` is `all`.
- Team `site_sso_login` is `true`.
- The public/SSO access setting was intentionally retained after the user selected **Keep private**.

Do not report the protected site as anonymously accessible.

## Git State

- Commit `c1cc97d` is pushed to `origin/main`.
- Commit `ec721c1` is pushed to `origin/main`.
- `main` tracks `origin/main`.
- Unrelated pre-existing files remain uncommitted:
  - `New Text Document.txt`
  - `index.html.bak-ocr-sync`
  - `index.html.bak-step1`
  - `index.html.bak-step4`
  - `run-card-accuracy.mjs`

## Resume Guidance

Continue by protecting the delivered behavior with the repository's full Playwright gate.
Before changing Voice Capture, preserve fragment merging and the stable 800 ms field apply window.
Before changing Google Reviews, preserve the offline/manual workflow; it is not a live Google API
integration and should not claim verified public-review synchronization.
