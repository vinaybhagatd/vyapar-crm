# ClientHub v2 Redesign — Test Migration Notes

The mobile-first redesign replaced the pre-v2 shell in `index.html`
(`#clienthub-lead-panel`, workspace tabs, HubSpot scanner markup, old 5-tab
navigation, Tailwind-driven markup and the `clienthub-v38-cache` cache name).

## Active coverage

- `npm run test:unit` — pure parser, dedupe, template, backup/restore and date
  helpers (`tests/unit-v2-core.test.js`).
- `npm run test:v2` — v2 functional smoke tests and the mandatory overlap gate:
  - `tests/v2-redesign.spec.js`
  - `tests/ui-overlap-detection.spec.js`
- `npm test` — all active Playwright specs: v2 UI tests plus unchanged
  module/worker/storage/deployment specs (subpath portability, PWA manifest,
  OCR worker contracts, OCR corpus, landing page, pure CRM modules).

## Superseded legacy UI specs

The specs listed in `SUPERSEDED_LEGACY_UI_SPECS` in `playwright.config.js` pin
the removed pre-v2 DOM/UI contracts and are excluded from the default run.
Their files are kept for history; equivalent behavior is covered by
`tests/v2-redesign.spec.js` and `tests/ui-overlap-detection.spec.js`:

| Legacy area | v2 coverage |
| --- | --- |
| Capture/scan/review/workspace tabs/HubSpot scanner | Scan view, Upload card OCR worker protocol, raw paste parse, review fields & duplicate banner in `v2-redesign.spec.js`; review overlap gate in `ui-overlap-detection.spec.js` |
| 5-tab bottom nav, header modernization, capture hierarchy, mobile responsiveness | 54px top bar, 3-tab bottom nav with live badge, overlap gate at phone/desktop widths |
| WhatsApp presets/outreach UI, voice capture bridge | Shared Follow-Ups/WhatsApp templates manager, 1-Tap WhatsApp sheet, copy/open/stamp flow, source guard against native dialogs; dedicated Voice Capture on Scan with spoken lead/context parsing; Outreach Template Strength (scenario packs, Day 0/3/7 cadence, context tokens/fallbacks, reply readiness, compliance footers, sticky event context) in `v2-redesign.spec.js` and context parser/fallback tests in `tests/unit-v2-core.test.js` |
| CRM dedupe/UI wiring, Google review picker | Duplicate banner Merge & Update / Save as New, Leads search/chips/detail/delete modal |
| v38 cache/Tailwind build assertions | Cache bumped to `clienthub-v57-cache`; OCR worker restored to the plain WASM ORT runtime (`vendor/ort/ort.wasm.min.js`) for iOS memory safety, with worker disposal on tab leave/review/reset and an iPhone WebKit OCR regression (`tests/ios-webkit-ocr.spec.js`, skipped when WebKit is unavailable); v2 CSS is local (`src/styles/v2.css`) with no inline `<style>`; deployment-relative asset guard updated in `phase10.task10.7.subpath-portability.spec.js` |
| Google Reviews reputation sheet & lead review requests | Settings `Reputation` entry opens layered `#google-reviews-sheet` with 2x2 summary, Open Review Page link, Reviews/Setup tabs, collapsible add form, status updates, and setup save; Lead Details shows `Request Google Review` with WhatsApp request URL and persisted request metadata; covered in `tests/v2-redesign.spec.js` and legacy field mapping in `tests/unit-v2-core.test.js` |
| WhatsApp outreach queue & batch progress | Leads Outreach Queue launcher and `#queue-sheet`: filters, template select/preview, visible 6px progressbar, Open Next, Batch Open (5), auto-mark Contacted, session contacted list and reset; covered in `tests/v2-redesign.spec.js` |
| Follow-Up review-request pill | Follow-Up rows show a compact `Request review` pill only when a Google review URL is configured, flip to a `Review requested` status pill after using the existing WhatsApp/fallback request flow, and hide when irrelevant; covered in `tests/v2-redesign.spec.js` at phone/desktop widths |
| Outreach Queue contacted-row review pill | `#queue-contacted-list` rows show the same conditional `Request review` / `Review requested` pill under the name/`Opened` line, reuse the existing request flow while keeping the queue sheet open, and persist lead review metadata across session reset; covered in `tests/v2-redesign.spec.js` at phone/desktop widths |
| V38 scanner accuracy parity | Worker `lead` name/email/phone/company merged over parser output; strict address-line extraction keeps non-address details out of Address; full-resolution upload pixels preserved; unit + v2 regression coverage in `tests/unit-v2-core.test.js` and `tests/v2-redesign.spec.js` |
| Scanner upload + clean review reset | Upload card stops the live camera, shows the uploaded image inside the viewfinder scan frame while OCR runs, and resets scanner state after save/merge so a previous card never leaks into the next review or triggers a false duplicate; Review Contact shows form fields/OCR status only (no scanned card previews) |
| High-conversion outreach templates | Seed templates rewritten with proven pitch frameworks (Pat Flynn permission-first opener, Hormozi outcome + proof, Seth Godin relevant value, Chris Voss no-oriented close) and kept under 50 words; untouched legacy defaults auto-upgrade while user-edited templates are preserved |
