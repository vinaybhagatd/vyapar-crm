Read:

docs\ClientHubDevAgent.md

docs\CLIENTHUB-PROJECT-CONTEXT.md  ← start with the "Resume Brief" section

docs\LESSONS-LEARNED.md

Current Task:

[PASTE TASK]

Follow the ClientHub Golden Workflow.

Implement only the current task.

---

## Where we left off (2026-12-19, Task 16.3)

- **Task 16.3 is complete: landing page Razorpay Pro payment.**
  - `landing.html` adds a one-time ClientHub Pro pricing section (`₹999` placeholder), desktop
    header Pricing link, hero pricing note and footer Pro CTA.
  - Hosted **Razorpay Payment Link** integration with a single `CLIENTHUB_PAYMENT` config block
    (`gateway`, `planName`, `priceInr`, `paymentLink`). No backend, no Razorpay Key Secret, only
    HTTPS links accepted. `window.ClientHubPayment` exposes resolved config.
  - Empty placeholder keeps the visitor on-page and reveals `#razorpay-payment-status` (native
    `hidden` attribute, `role="status"`, `aria-live="polite"`). A configured link navigates to the
    hosted Razorpay checkout. Price text syncs across pricing card, button, hero and footer via
    `data-pro-price`.
  - `index.html` / `sw.js` unchanged (no cache bump). New
    `tests/phase16.task16.3.landing-razorpay-payment.spec.js` (3 tests).
- **Gate:** `npx playwright test tests/ --reporter=line` -> **161 passed / 0 failed** (one flaky
  parallel run of Phase 15.1 passed isolated and on rerun).
- **Placeholder to replace before real payments:** set `paymentLink` to the Razorpay Payment Link
  URL in `landing.html`; set `priceInr` (and static no-JS fallback text) to the final price.
- **Next action:** no task is open. Pick the next UI/UX slice before writing code; nothing blocked.

## Earlier baseline (2026-12-19, Task 16.2)

- **Task 16.2 is complete and ready to commit (not pushed): Voice Capture -> WhatsApp outreach context bridge.**
  - `voice-capture.js` exports `parseVoiceOutreachContext` and enriches
    `parseVoiceLeadTranscript` with `company`, `jobTitle`, `event`, `hook`, `proof` from labelled
    speech (`company ...`, `role ...`, `event ...`, `hook ...`, `proof ...`, plus `met at`,
    `works at`, `job title`, `note`, `quick result` aliases). Values cap at 160 chars; trailing
    filler (`WhatsApp`, `number`, `and`, etc.) is trimmed; the spoken phone span is removed
    without losing labels after it. Legacy unlabelled name + number transcripts return empty
    context fields and the same `name` / `whatsapp` split.
  - `index.html`: mocked voice results apply `name`, `whatsapp`, `company` to the capture form
    (`lead.company` + `markDirty('company')`) and `jobTitle`, `event` (sticky via
    `rememberWhatsAppEventContext`), `hook`, `proof` to the WhatsApp composer. Empty fields never
    overwrite existing context. New `#whatsapp-job-title` input sits in the 2x2 `.ch-wa-context`
    grid (Event, Role, Hook, Proof) and `whatsappJobTitle` is passed through preview,
    `getLeadWhatsAppUrl` and queue options so `{{jobTitle}}` resolves. `#voice-capture-hint`
    documents the spoken format. Reset Lead still clears only capture fields.
  - `sw.js` bumped `clienthub-v33-cache` -> `clienthub-v34-cache`; all 16 existing cache pins
    updated; `voice-capture.js` already precached. New
    `tests/phase16.task16.2.voice-outreach-context-bridge.spec.js` (5 tests).
- **Gate:** `npx playwright test tests/ --reporter=line` -> **158 passed / 0 failed**. Plain
  `npx playwright test` still also picks up the 3 SSO-protected `verify-authenticated-pwa.spec.js`
  checks; not part of the local gate.
- **Still true:** composer keeps 5 `.ch-tap.font-mono` token chips, 2 `.ch-check` rows, 4 saved-lead
  actions, 44 px mobile targets, flat token surfaces and no legacy palette classes; new `.ch-*`
  rules stay at column 0 in `tokens.css`; `index.html` has no `<style>` or external assets.
- **Next action:** no task is open. Pick the next UI/UX slice before writing code; nothing blocked.

## Earlier baseline (2026-12-19, Task 16.1)

- **Task 16.1 is complete (`0efe97a`, docs `280818e`, not pushed): WhatsApp outreach presets, 3-touch cadence, reply readiness and local outcome tracking.**
  - `crm-whatsapp-link.js` exports `WHATSAPP_OUTREACH_PACKS` (`event`, `founder`, `msme`,
    `custom`), `WHATSAPP_OUTREACH_PRESETS` (exact Event / Founder / MSME Day 0 + Day 3 copy plus
    Day 7 graceful-close touches and legacy `INTRO_FOLLOW_UP`), `getWhatsAppPresetById`,
    `getWhatsAppPresetsByPack` and `evaluateWhatsAppReplyReadiness`. Token aliases now include
    `{{name}}`, `{{company}}`, `{{jobTitle}}`, `{{event}}`, `{{hook}}`, `{{proof}}`; unfilled
    optional tokens collapse cleanly (no raw `{{...}}`, double spaces or dangling separators in
    preview or `wa.me` URL).
  - New `crm-whatsapp-presets.js`: IndexedDB `clienthub_whatsapp_presets_db` (v1) with
    `custom_presets` + `outcomes` stores and memory fallback; custom presets save Pack/Category +
    Touch Stage (`Day 0` / `Day 3` / `Day 7`), legacy partial records default cleanly on read.
  - `index.html` WhatsApp panel: compact pack filter pills, `#whatsapp-touch-stage`, inline
    Event/Context (`#whatsapp-event-context`, sticky in `localStorage`
    `clienthub_whatsapp_event_context`), 1-Line Hook/Note, Proof, live word badge + readiness pill
    (green <= 50 / amber 51-80 / red > 80), soft spam hint, `+ Reply YES CTA` / `+ Polite Opt-out`
    footer toggles, timing chip, custom preset save/delete, `#whatsapp-contacted-list` with
    `Replied` / `Won / Meeting` actions and active-preset `Opened / Replied / Meetings` readout.
    Existing five token chips, two checkbox rows and four saved-lead row actions unchanged.
  - Column-0 `.ch-wa-*` helpers in `src/styles/tokens.css`; `sw.js` bumped to
    `clienthub-v33-cache` + `crm-whatsapp-presets.js` precached; 16 cache-pin refs updated across
    15 specs. New `tests/phase16.task16.1.whatsapp-outreach-presets.spec.js` (8 tests).
- **Gate:** `npx playwright test tests/ --reporter=line` -> **153 passed / 0 failed**. Plain
  `npx playwright test` also picks up `verify-authenticated-pwa.spec.js` (3 SSO-protected Netlify
  production checks that time out unauthenticated; not part of the local gate).
- **Still true:** `index.html` may contain no `<style>`; every static class must resolve from
  `vendor/tailwind.css` or `src/styles/tokens.css`; new `.ch-*` rules stay at column 0 in
  `tokens.css`; no legacy palette classes in CRM/WhatsApp; saved-lead rows keep exactly four
  `.ch-action` controls; WhatsApp keeps five `.ch-tap.font-mono` chips and two `.ch-check` rows;
  Pages serves from `/vyapar-crm/` so no root-absolute asset refs.
- **Next action:** no task is open. Pick the next UI/UX slice before writing code; nothing blocked.

## Earlier baseline (2026-12-19, Task 15.4)

- **Task 15.4 is complete (`91add56`, not pushed): Google review ID collision fix.**
  - `google-reviews.js` adds a monotonic `reviewIdSequence` + `buildReviewId(nowIso)`, generating
    `review_<17-digit millisecond stamp>_<base36 sequence>_<6 random base36 chars>` when no
    explicit `ID` / `id` is supplied; explicit IDs and stored legacy `review_YYYYMMDDHHMMSS` IDs
    stay unchanged (no migration).
  - Rapid same-second `addGoogleReview()` calls and batch `parseReviewImport` entries now get
    unique IDs; Alpine keyed `x-for` rows render with zero page errors and per-ID status updates
    affect only the targeted review. UI, copy, layout, storage keys and summary semantics
    unchanged.
  - `sw.js` cache `clienthub-v31-cache` -> `clienthub-v32-cache`; 15 existing references across
    14 specs updated in the implementation commit.
  - New `tests/phase15.task15.4.google-review-id-collisions.spec.js` (4 tests): generator
    uniqueness across 200 same-timestamp calls, import/save/load + legacy ID preservation, browser
    rapid same-second adds + status isolation + reload, v32 cache/source guard.
- **Gate:** `npx playwright test tests/ --reporter=line` -> **145 passed / 0 failed** (previously
  141 + 4 new tests). Plain `npx playwright test` also picks up `verify-authenticated-pwa.spec.js`
  (3 SSO-protected Netlify production checks that time out unauthenticated; not part of the local
  gate).
- **Still true:** `index.html` may contain no `<style>` (7.5.1 guard); every static class must
  resolve from `vendor/tailwind.css` or `src/styles/tokens.css` (12.4 guard); new `.ch-*` rules
  stay at column 0 in `tokens.css`; `#scan-card-btn` stays `.ch-btn-primary` blue (12.2 pin),
  above the fixed nav and >= 400 px scanner height at 320/390; compact phone header <= 64 px with
  subtitle hidden; Phase 6.4 review buttons remain in the footer; global status/review/backup
  feedback stays outside tab panels (10.8 guard); no legacy palette classes in CRM/WhatsApp
  (15.2 guard); Pages serves from `/vyapar-crm/` so no root-absolute asset refs.
- **Next action:** no task is open. Pick the next UI/UX slice before writing code (candidates:
  Voice Capture alignment with the token system, capture-form density polish); nothing is blocked.

## Earlier baseline (2026-12-19, Task 15.3)

- **Task 15.3 is complete (`b5b5372`, not pushed): saved-lead + Google Reviews hierarchy refinement**
  on top of Task 15.2's design-system alignment:
  - saved-lead rows use `.ch-lead-row` / `__head` / `__meta` / `__actions`; compact <= 639 px
    actions form a balanced 2 x 2 grid (WhatsApp + Request Review / Edit + Delete) with 44 px
    buttons above a hairline divider; desktop keeps actions on one right rail (rows 79 px);
  - row status selects use `.ch-row-status`: 32 px desktop fine-pointer rhythm, 44 px compact /
    coarse, 8 px radius, unchanged bindings;
  - Google Reviews wraps setup + Save row in `.ch-google-setup`; `.ch-google-top` places it beside
    the 2 x 2 `#google-review-summary` on desktop (panel 461 px vs 549 px before) and stacks on
    phones; add-review form pairs rating + reviewer from 360 px (132 + 138 px at 390 px) while
    text / Add Review span full width, single column at 320 px;
  - review rows use `.ch-review-row`: compact puts status beside author/rating on the top line
    with full-width text below (79 / 95 px rows), desktop puts status in a right rail (59 px rows);
  - `sw.js` uses `clienthub-v31-cache`; 14 existing references across 13 specs were updated in the
    implementation commit; new `tests/phase15.task15.3.lead-review-hierarchy.spec.js` (4 tests);
  - probe at 390 / 1280: zero overflow, zero box-shadow, all compact controls >= 44 px, desktop
    `.ch-btn` 36 px / `.ch-action` 32 px; screenshots `t15-3-after-*` in temp evidence folder.
- **Gate:** `npx playwright test tests/ --reporter=line` -> **141 passed / 0 failed** (new 4-test
  `phase15.task15.3.lead-review-hierarchy.spec.js`). Plain `npx playwright test` also picks up
  `verify-authenticated-pwa.spec.js` (3 SSO-protected Netlify production checks that time out
  unauthenticated; not part of the local gate).
- **Still true:** `index.html` may contain no `<style>` (7.5.1 guard); every static class must
  resolve from `vendor/tailwind.css` or `src/styles/tokens.css` (12.4 guard); new `.ch-*` rules
  stay at column 0 in `tokens.css`; `#scan-card-btn` stays `.ch-btn-primary` blue (12.2 pin),
  above the fixed nav and >= 400 px scanner height at 320/390; compact phone header <= 64 px with
  subtitle hidden; Phase 6.4 review buttons remain in the footer; global status/review/backup
  feedback stays outside tab panels (10.8 guard); no legacy palette classes in CRM/WhatsApp
  (15.2 guard); Pages serves from `/vyapar-crm/` so no root-absolute asset refs.
- **Follow-up noted (not done):** Google review IDs are second-resolution
  (`review_YYYYMMDDHHMMSS`), so adding two reviews in the same second collides Alpine `x-for`
  keys and raises a page error; fix ID generation in a separate task.
- **Next action:** no task is open. Pick the next UI/UX slice before writing code (candidates: the
  review-ID collision fix, Voice Capture alignment with the token system, capture-form density
  polish); nothing is blocked.

## Earlier baseline (2026-12-19, Task 15.2)

- **Task 15.2 is complete (`b5a82ab`, not pushed): CRM / WhatsApp design-system alignment** on top of Task
  15.1's capture hierarchy:
  - every legacy `slate` / `amber` / `emerald` / `rose` / `white` palette class in the CRM and
    WhatsApp panels is replaced with `ch-*` tokens and new column-0 helpers (`.ch-list`,
    `.ch-stat--warning/--danger/--success/--action`, `.ch-stat__detail`, `.ch-action` +
    `--success/--warning/--danger/--accent/--ghost/--chip`, `.ch-file`, `.ch-text-muted`,
    `.ch-text-warning`); CRM root gains `space-y-3`;
  - Google Reviews is a neutral `.ch-panel` with `.ch-btn--accent` Open Review; Google tiles and
    CRM counters are neutral `.ch-stat` tiles with semantic borders / labels only; saved leads
    and reviews use `.ch-list`; row and toolbar actions are flat `.ch-action` variants; WhatsApp
    preset / queue use `.ch-panel`, Open Next uses `.ch-btn-whatsapp`, session pill keeps
    `.ch-pill--success`, token chips stay five `.ch-tap.font-mono` chips (24 px desktop / 44 px
    compact);
  - compact <= 639 px keeps `.ch-btn` in both panels and `.ch-action.ch-tap` at 44 px even on
    fine pointers; desktop fine-pointer `.ch-btn` stays 36 px, `.ch-action` 32 px;
  - `sw.js` uses `clienthub-v30-cache`; 13 existing references across 12 specs were updated in
    the implementation commit;
  - new `tests/phase15.task15.2.crm-whatsapp-alignment.spec.js` (5 tests). Details:
    `docs/TASK-15.2-CRM-WHATSAPP-ALIGNMENT.md`.
- **Gate:** `npx playwright test tests/ --reporter=line` -> **137 passed / 0 failed** (new 5-test
  `phase15.task15.2.crm-whatsapp-alignment.spec.js`). Plain `npx playwright test` also picks up
  `verify-authenticated-pwa.spec.js` (3 SSO-protected Netlify production checks that time out
  unauthenticated; not part of the local gate).
- **Still true:** `index.html` may contain no `<style>` (7.5.1 guard); every static class must
  resolve from `vendor/tailwind.css` or `src/styles/tokens.css` (12.4 guard); new `.ch-*` rules
  stay at column 0 in `tokens.css`; `#scan-card-btn` stays `.ch-btn-primary` blue (12.2 pin),
  above the fixed nav and >= 400 px scanner height at 320/390; compact phone header <= 64 px with
  subtitle hidden; Phase 6.4 review buttons remain in the footer; global status/review/backup
  feedback stays outside tab panels (10.8 guard); no legacy palette classes in CRM/WhatsApp
  (15.2 guard); Pages serves from `/vyapar-crm/` so no root-absolute asset refs.
- **Next action:** no task is open. Pick the next UI/UX slice before writing code (candidates:
  saved-lead card / Google Reviews hierarchy, Voice Capture alignment with the token system);
  nothing is blocked.

## Earlier baseline (2026-12-18, Task 15.1)

- **Task 15.1 is complete (`7fd4280`, not pushed): capture-first mobile hierarchy** on top of
  Task 14.3's mobile responsiveness:
  - `#clienthub-lead-panel` order is status bar -> scanner -> error/save/dedup feedback -> review
    summary -> backup reminder -> workspace tabs; global feedback stays outside panels and the
    blue "Scan Card" action sits above the fixed bottom nav at 390 x 844 and 320 x 720;
  - compact <= 479 px header hides the subtitle (54 px tall, 32 px logo); desktop keeps it;
  - compact <= 639 px density trims status/review/backup spacing and type, keeps all three 44 px
    backup buttons on one row (8 px inline padding at <= 359 px), sets viewfinder min-height
    400 px with stage padding `12px 0 8px`;
  - `sw.js` uses `clienthub-v29-cache`; 11 existing cache pins updated in the same commit;
  - new `tests/phase15.task15.1.capture-hierarchy.spec.js` (4 tests). Details:
    `docs/TASK-15.1-CAPTURE-HIERARCHY.md`.
- **Gate:** `npx playwright test tests/ --reporter=line` -> **132 passed / 0 failed** (new 4-test
  `phase15.task15.1.capture-hierarchy.spec.js`). Plain `npx playwright test` also picks up
  `verify-authenticated-pwa.spec.js` (3 SSO-protected Netlify production checks that time out
  unauthenticated; not part of the local gate).
- **Still true:** `index.html` may contain no `<style>` (7.5.1 guard); every static class must
  resolve from `vendor/tailwind.css` or `src/styles/tokens.css` (12.4 guard); `#scan-card-btn` stays
  `.ch-btn-primary` blue (12.2 pin), above the fixed nav and >= 400 px scanner height at 320/390;
  compact phone header stays <= 64 px with subtitle hidden; Phase 6.4 review buttons remain in the
  footer; global status/review/backup feedback stays outside the tab panels (10.8 guard); Pages
  serves from `/vyapar-crm/` so no root-absolute asset refs.
- **Next action:** no task is open. Pick the next UI/UX slice (candidates: CRM/WhatsApp design
  system alignment, saved-lead card / Google Reviews hierarchy) before writing code; nothing is
  blocked.

## Earlier baseline (2026-12-18, Task 14.3)

- **Task 14.3 is complete (`2690a7f`, not pushed): mobile responsiveness follow-up** on top of
  Task 14.2's scanner refinement:
  - compact density: `#ch-card-scanner` uses `x-show="!isCompactViewport || activeTab === 'capture'"`
    so CRM / WhatsApp on phones no longer reserve the 448-525 px scanner block; Capture and desktop
    keep it visible and state survives while hidden;
  - touch targets: `.ch-tap` and `.ch-check` in `src/styles/tokens.css` (applied under
    `@media (max-width: 639px), (pointer: coarse)`) give CRM exports/refresh/Open Review/Clear
    Filters, saved-lead row actions, five WhatsApp token chips, Open Next/Batch Open/Reset session
    44 x 44 minimums; `.ch-check` makes both queue checkbox labels a 44 px row with a 20 px box;
    CRM action rows wrap at 320 px;
  - 320 px dock: tighter <= 359 px dock gap/padding and primary inline padding/font with
    `white-space: nowrap` keeps "Scan Card" one line at 74 x 44 px; 72 px shutter unchanged.
- `sw.js` uses `clienthub-v28-cache`; 10 existing cache pins updated in the same commit. Details:
  `docs/TASK-14.3-MOBILE-RESPONSIVENESS.md`.
- **Gate:** `npx playwright test tests/ --reporter=line` → **128 passed / 0 failed** (new 4-test
  `phase14.task14.3.mobile-responsiveness.spec.js`). Plain `npx playwright test` also picks up
  `verify-authenticated-pwa.spec.js` (3 SSO-protected Netlify production checks that time out
  unauthenticated; not part of the local gate).
- **Still true:** `index.html` may contain no `<style>` (7.5.1 guard); every static class must
  resolve from `vendor/tailwind.css` or `src/styles/tokens.css` (12.4 guard); `#scan-card-btn` stays
  `.ch-btn-primary` blue (12.2 pin); Phase 6.4 review buttons remain in the footer; global
  status/review/backup feedback stays outside the tab panels (10.8 guard); Pages serves from
  `/vyapar-crm/` so no root-absolute asset refs.
- **Next action:** no task is open. Pick the next roadmap item before writing code; nothing is
  blocked.

## Earlier baseline (2026-12-18, Task 14.2)

- **Task 14.2 is complete (`61c4c20`): HubSpot scanner UI refinement** — clipped `::before`
  vignette, AA contrast tokens and visible confidence labels, `jobTitle` confidence, 28 px painted
  clear disc inside 44 px hit target, `workerFailed` / `role="alert"` error panel with Retry OCR /
  Choose another photo, 320 px flex review header, stacked actions below 480 px, snippet target
  hints, scanning dock lock, centered 680 px desktop capture, 960 px two-column review. Cache was
  `clienthub-v27-cache`, gate **124 passed / 0 failed**.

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
