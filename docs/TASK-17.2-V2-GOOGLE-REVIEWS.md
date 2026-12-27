# TASK 17.2 — Google Reviews in v2: Settings Entry, Secondary Sheet & Lead Review Request

**Status:** Implemented - verification passed, ready for commit review
**Depends on:** v2 redesign shell, `google-reviews.js` (Google Reviews helper, Task 11 / 15.4), v2 Settings sheet, v2 Lead Details drawer, Outreach Queue task 17.1
**Touches (planned):** `index.html`, `clienthub-v2-ui.js`, `clienthub-v2-core.js`, `src/styles/v2.css`, `sw.js`, `tests/v2-redesign.spec.js`, `tests/unit-v2-core.test.js`, `tests/phase10.task10.7.subpath-portability.spec.js`, `docs/V2-REDESIGN-TEST-MIGRATION.md`, this doc

---

## 1. Design Spec

### 1.1 Goal and UX principles

Restore Google Reviews feature parity without adding a fourth bottom-nav tab, a permanent inline panel on Leads/Follow-ups, or dashboard clutter. The v2 surface stays focused on **Leads → Scan → Follow-Ups**.

Principles:

1. **Secondary surface, not primary workflow.** Google Reviews lives behind one compact row in the existing Settings sheet and opens as a secondary bottom sheet.
2. **Progressive disclosure.** Summary metrics and the primary review link are always visible; setup fields and the add-review form are only shown when needed.
3. **Honest local tracker.** Copy states this is manual, on-device reputation tracking, not a live Google Business Profile sync.
4. **Preserve existing data.** Reuse the helper module and the same localStorage keys (`clienthub_google_reviews_config`, `clienthub_google_reviews`) so existing config/reviews survive.
5. **No cramped controls.** All new controls use existing v2 tokens/touch targets and must pass the overlap gate at 320 / 390 / 1280 px.

### 1.2 Placement and navigation flow

- **Settings sheet entry:** add one compact row under a new `Reputation` section between `Local Backup & Export` and `PWA Health Check`:
  - Button `#open-google-reviews-btn` (`.v2-settings-entry`).
  - Left: title **Google Reviews**, dynamic subtitle `googleReviewsEntrySub`.
    - Unconfigured: `Set up a review link`
    - Configured: `${average} avg · ${pendingCount} pending` (or `Review link ready` when no tracked reviews yet).
  - Right: small pill `Open`.
- Tapping the row opens `#google-reviews-sheet` layered above Settings using the existing `v2-overlay v2-overlay--top` + `v2-sheet v2-sheet--high` pattern (same as the template editor over the WhatsApp sheet). Closing Reviews returns to the still-open Settings sheet.
- **No new bottom-nav item. No inline Google Reviews panel in Leads or Follow-ups.** The only change outside Settings/sheet is one contextual button inside the existing Lead Details drawer (§1.6).

### 1.3 Google Reviews sheet layout

`#google-reviews-sheet` (`role="dialog" aria-modal="true" aria-label="Google Reviews"`, `.v2-sheet v2-sheet--high`, max-height 88vh, scrolls vertically).

```
┌──────────────────────────────────────────────┐
│                 ─── grip ───                 │
│ Google Reviews                          [×]  │
│ Local reputation tracker · manual, no live sync │
│                                              │
│ ┌──────────┐ ┌──────────┐                    │
│ │ Average  │ │ Reviews  │                    │
│ │ 4.5      │ │ 3        │                    │
│ └──────────┘ └──────────┘                    │
│ ┌──────────┐ ┌──────────┐                    │
│ │ Pending  │ │ Needs    │                    │
│ │ 2        │ │ response │                    │
│ └──────────┘ └──────────┘                    │
│                                              │
│ [ Open Review Page ]  (only when URL exists) │
│                                              │
│ ( Reviews ) ( Setup )   ← two compact pills  │
│                                              │
│ Reviews tab                                  │
│   [ + Add Review ]                           │
│   ┌ collapsed until tapped ────────────────┐ │
│   │ Rating [5 - Excellent v] Reviewer [__] │ │
│   │ Review text [________________________] │ │
│   │ [ Add Review ]                         │ │
│   └────────────────────────────────────────┘ │
│   Review list (newest first)                 │
│   ┌────────────────────────────────────────┐ │
│   │ Asha Kapoor · 5/5                      │ │
│   │ Excellent follow-up and clear pricing. │ │
│   │ Status [ PENDING v ]                   │ │
│   └────────────────────────────────────────┘ │
│                                              │
│ Setup tab                                    │
│   Business Name [_________________________]  │
│   Google Place ID [ChIJ...________________]  │
│   Google Maps / Review URL [https://______]  │
│   [ Save Google Reviews Setup ]              │
│   status text · manual-only note             │
└──────────────────────────────────────────────┘
```

### 1.4 Sheet contents and behaviour

| Area | Element / id | Behaviour |
| :--- | :--- | :--- |
| Header | `#google-reviews-sheet`, `#google-reviews-close-btn` | Title "Google Reviews", subtitle "Local reputation tracker · manual, no live sync". Close returns to Settings. |
| Summary | `#google-review-summary`, `#google-review-average`, `#google-review-count`, `#google-review-pending`, `#google-review-negative` | 2×2 grid using existing `.v2-stats-grid` / `.v2-stat`; average shows `0.0` when unrated; pending = `PENDING` reviews; needs response = 1–2 star count (helper `calculateReviewSummary` semantics). |
| Direct link | `#open-google-review-link` | Anchor shown only when `googleReviewUrl` is non-empty; `target="_blank" rel="noopener noreferrer"`; styled `.v2-btn v2-btn--primary v2-btn--block`; opens the helper-built Google review URL. |
| Sub-tabs | `#google-reviews-tab-reviews`, `#google-reviews-tab-setup` | Two `.v2-step-pill` buttons in a `.v2-step-pills` group; state `googleReviewsTab` (`'reviews'` / `'setup'`); `aria-pressed` reflects active state. Default on open: `'setup'` when no review URL exists yet, otherwise `'reviews'`. |
| Reviews tab | `#google-reviews-reviews-view` | Contains add toggle, optional add form, notice line, and review list. |
| Add toggle | `#google-review-add-toggle` | Secondary small button `+ Add Review`; toggles `googleReviewAddOpen`; form is hidden by default to keep the sheet compact. |
| Add form | `#google-review-add-form` | `#google-review-rating` (5..1 options), `#google-review-author`, `#google-review-text`, `#add-google-review`. Rating + reviewer pair in two columns from 360 px, single column below 360 px; text and submit full-width. On add: normalize with helper (`Status: 'PENDING'`), prepend to `googleReviews`, persist via helper, reset author/text, collapse form, update summary, show notice/toast. |
| Review list | `#google-reviews-list`, rows `[data-google-review-id]` | Newest first. Each row shows `Author || 'Google reviewer'`, `Rating/5`, `Text || 'No review text imported.'`, and status select `[data-google-review-status]` with `PENDING`, `RESPONDED`, `RESOLVED`. Changing status updates matching ID with `UpdatedAt`, persists, refreshes summary and notice. Empty state: "No reviews tracked yet. Add your first review above." |
| Reviews notice | `#google-reviews-notice` | Inline `role="status" aria-live="polite"`; shows add/status confirmation or "Google Reviews helper is unavailable." |
| Setup tab | `#google-reviews-setup-view` | Business Name `#google-business-name`, Google Place ID `#google-place-id`, Google Maps / Review URL `#google-maps-url`, save button `#save-google-reviews-config`, status `#google-reviews-config-status`, and note "Manual local tracking only — reviews are not fetched from Google." Single-column fields; full-width save button. |
| Setup save | `#save-google-reviews-config` | Calls helper `saveConfig(this.googleReviewsConfig)`, assigns cleaned config, updates link visibility/tab subtitle, shows "Google Reviews setup saved." or "Setup saved. Add a Place ID or Google Maps URL." No backend or external call. |
| Layering | `.v2-overlay--top` + `.v2-sheet--high` | Opens above Settings; closing Reviews leaves Settings open underneath. |

### 1.5 Lead Details review request (parity with V38 "Request Review")

The legacy saved-lead row had a `Request Review` action when a Google review URL was configured. To preserve that workflow without crowding lead rows, put it inside the existing **Lead Details** drawer:

- In `#lead-detail-drawer`, below the existing WhatsApp/Call action row, add:
  - `#lead-detail-review-btn` with `data-google-review-request` binding, full-width `.v2-btn v2-btn--secondary v2-btn--block v2-mt-8`, label **Request Google Review**.
  - Shown only when `googleReviewUrl` is configured (`x-show="Boolean(googleReviewUrl)"`).
- Clicking calls `requestGoogleReview(detailLead)`:
  1. Build the review request target with `ClientHubGoogleReviews.buildReviewRequestWhatsAppUrl({ Name, Business, Phone }, googleReviewsConfig, '91')` using the lead name, company, and primary phone; fall back to `googleReviewUrl` when no valid phone exists (same fallback as V38).
  2. Mark the lead locally: `reviewRequestStatus = 'REQUESTED'`, `reviewRequestAt = new Date().toISOString()`, `reviewRequestUrl = googleReviewUrl`, persist leads, and toast `Review request opened for <name>.`
  3. Open the URL with `globalScope.open(url, '_blank', 'noopener,noreferrer')` (consistent with v2 WhatsApp sheet; testable via `window.open` stub).
- Lead rows in Leads and the Lead Details action row stay at their current density; no extra controls appear in the list.

### 1.6 Data model and helper integration

- **Load helper:** add `<script src="google-reviews.js"></script>` in `index.html` before `clienthub-v2-ui.js`. `sw.js` already precaches `./google-reviews.js`.
- **Use existing helper APIs unchanged:** `loadConfig`, `saveConfig`, `loadReviews`, `saveReviews`, `normalizeReview`, `calculateReviewSummary`, `buildGoogleReviewUrl`, `buildReviewRequestWhatsAppUrl`. No helper API change is required for this task.
- **UI state in `clienthub-v2-ui.js`:**
  - `googleReviewsOpen: false`
  - `googleReviewsTab: 'reviews'`
  - `googleReviewsConfig`: initialised from `ClientHubGoogleReviews.loadConfig()` with `{ businessName: '', placeId: '', googleMapsUrl: '' }` fallback
  - `googleReviews`: initialised from `ClientHubGoogleReviews.loadReviews()`
  - `googleReviewDraft: { rating: 5, author: '', text: '' }`
  - `googleReviewAddOpen: false`
  - `googleReviewsNotice: ''`
- **Getters/methods:**
  - `googleReviewUrl` → `ClientHubGoogleReviews.buildGoogleReviewUrl(googleReviewsConfig)` or `''`
  - `googleReviewSummary` → `calculateReviewSummary(googleReviews)` with zero fallback
  - `googleReviewsEntrySub` → dynamic Settings row subtitle
  - `openGoogleReviews()`, `closeGoogleReviews()`, `saveGoogleReviewsConfig()`, `addGoogleReview()`, `updateGoogleReviewStatus(review, nextStatus)`, `googleReviewRequestUrlFor(lead)`, `requestGoogleReview(lead)`
- **Persistence:** reviews/config remain under the helper's existing keys; nothing merges into `clienthub_v2_state`. Lead review-request metadata persists inside the v2 lead record so JSON backup/restore carries it.
- **Lead model extension (`clienthub-v2-core.js`):**
  - `normalizeV2Lead` preserves/defaults:
    - `reviewRequestAt: cleanLine(String(lead.reviewRequestAt || lead.GoogleReviewRequestAt || ''))`
    - `reviewRequestStatus: cleanLine(String(lead.reviewRequestStatus || lead.GoogleReviewStatus || 'NOT_REQUESTED')).toUpperCase()`
    - `reviewRequestUrl: cleanLine(String(lead.reviewRequestUrl || lead.GoogleReviewUrl || ''))`
    - `reviewRating`: nullable 0–5 number from `reviewRating` / `GoogleReviewRating`
  - `mapLegacyLead` forwards legacy `GoogleReview*` fields into those camelCase fields so imported/legacy leads keep their review-request state.
  - Existing leads without these fields receive safe defaults (`''`, `'NOT_REQUESTED'`, `''`, `null`).

### 1.7 Visual tokens and responsive rules

New local classes in `src/styles/v2.css` (no `<style>` block, no external assets):

- `.v2-settings-entry` — full-width neutral row (`--v2-surface`, `--v2-border`, 12px radius, 44px+ min-height) with main text block and `.v2-settings-entry__cta` pill; wraps safely at 320px.
- `.v2-google-sheet-head` / `.v2-google-sheet-summary` — spacing helpers only; summary reuses `.v2-stats-grid` + `.v2-stat`.
- `.v2-google-open-link` — margin wrapper for the full-width Open Review Page link.
- `.v2-google-tabs` — reuses `.v2-step-pills` spacing; no new pill recipe.
- `.v2-google-add-toggle-row` — flex row for `+ Add Review`.
- `.v2-google-add-form` — grid: rating/reviewer 2 columns at ≥360px, 1 column below 360px; text + submit full width; padding/border card using `--v2-surface` + `--v2-border`.
- `.v2-google-review-list`, `.v2-google-review-row`, `.v2-google-review-row__head`, `.v2-google-review-row__meta`, `.v2-google-review-row__text`, `.v2-google-review-row__status` — flat dark cards, 10px radius, `--v2-surface`, `--v2-border`; meta uses existing `v2-wa-pill` or subtle warning text; status select uses `.v2-input` compact height (min 40px).
- `.v2-google-setup-grid` — single-column stack; inputs/button full width.
- `.v2-google-empty` — small dashed empty state reusing muted text tokens.
- `.v2-google-request-btn` — spacing only for the Lead Details button.
- Reduced-motion block: no new animation is needed; sheets inherit existing `v2SlideUp` + reduced-motion rule.
- No low-contrast amber/legacy palette; use existing emerald/sky/rose semantic pills for summary/status if colored.

### 1.8 Offline cache

`index.html`, `clienthub-v2-ui.js`, `clienthub-v2-core.js`, `src/styles/v2.css` are precached. Bump `sw.js` `CACHE_NAME` from `clienthub-v47-cache` to **`clienthub-v48-cache`** and update the active pin in `tests/phase10.task10.7.subpath-portability.spec.js` plus `docs/V2-REDESIGN-TEST-MIGRATION.md`. Keep `./google-reviews.js` precached.

---

## 2. Build Prompt

Implement Task 17.2 only:

1. Load `google-reviews.js` in `index.html` before `clienthub-v2-ui.js`.
2. In `clienthub-v2-core.js`, extend `normalizeV2Lead` and `mapLegacyLead` with safe `reviewRequestAt`, `reviewRequestStatus`, `reviewRequestUrl`, and `reviewRating` fields.
3. In `clienthub-v2-ui.js`, add Google Reviews state, getters, and methods listed in §1.6 using `window.ClientHubGoogleReviews`; keep existing sheets untouched except adding the Lead Details review request button logic.
4. In `index.html`:
   - Add the Settings `Reputation` section entry row.
   - Add `#google-reviews-sheet` with summary tiles, conditional Open Review Page link, Reviews/Setup pills, collapsible add form, review list, empty state, notices, and setup fields.
   - Add `#lead-detail-review-btn` to Lead Details.
5. Add `.v2-google-*` / `.v2-settings-entry` styles to `src/styles/v2.css`; keep 320px single-column behavior and existing reduced-motion block.
6. Bump cache to `clienthub-v48-cache` and update active pins/docs.
7. Add focused Playwright tests in `tests/v2-redesign.spec.js` and unit coverage in `tests/unit-v2-core.test.js` for legacy review-request field mapping.
8. Run `node --check` on changed JS/spec files, run `npm run test:ui-overlap` before UI Playwright runs, then `npm run test:unit`, targeted new tests, and `npm test`. Stop and fix any failures.

---

## 3. Scope Review

### In scope

1. Settings entry row + layered Google Reviews sheet (summary, Open Review Page link, Reviews/Setup tabs, manual add/status/list, config save).
2. Helper integration with existing localStorage keys and no helper API changes.
3. Lead Details Request Google Review action, WhatsApp review-request URL, local lead review-request metadata, and legacy field mapping.
4. v2-local CSS, cache bump v47 → v48, active cache pins/docs.
5. Focused unit + Playwright acceptance and overlap gate validation.
6. Task documentation.

### Out of scope

- No new bottom-nav tab, no inline Reviews panel/card on Leads, Follow-ups, or Scan, no dashboard widgets.
- No Google Business Profile API, OAuth, live review fetch/sync, scraping, or backend.
- No review JSON import UI, review deletion/editing, review response drafting/sending, or custom review-request templates beyond the existing helper message.
- No persistence of which sheet sub-tab or add form was open across reloads (config and reviews persist; ephemeral UI state resets).
- No changes to Outreach Queue, 1-Tap WhatsApp composer, template editor, scan/OCR, voice capture, backup/restore contract, or `landing.html`.
- No change to `google-reviews.js` unless a blocking defect is discovered and explicitly called out in review.

---

## 4. Acceptance Tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | `index.html` loads `google-reviews.js`; `window.ClientHubGoogleReviews` exists; `sw.js` pins `clienthub-v48-cache` and still precaches `./google-reviews.js` | new spec + subpath portability |
| AC2 | Settings sheet shows one compact Google Reviews row with dynamic subtitle; tapping opens `#google-reviews-sheet` layered above Settings; closing returns to Settings | new spec |
| AC3 | First-time empty state opens Setup tab; saving business name/place ID persists to `clienthub_google_reviews_config`, exposes `#open-google-review-link` with encoded `writereview?placeid=...` href, and updates Settings subtitle | new spec |
| AC4 | Existing stored config/reviews in `clienthub_google_reviews_config` / `clienthub_google_reviews` load on boot with summary average/count/pending/negative matching helper calculations | new spec with pre-seeded localStorage |
| AC5 | Reviews tab: Add Review collapses form by default; adding a review prepends a row with unique `data-google-review-id`, updates summary, persists to `clienthub_google_reviews`, and resets author/text | new spec |
| AC6 | Status select updates only the targeted review (`PENDING` → `RESPONDED` → `RESOLVED`), updates summary pending count, persists, and survives sheet close/reopen or reload | new spec |
| AC7 | Lead Details shows **Request Google Review** only when a review URL is configured; clicking with a valid phone opens `wa.me/91...` with the helper request message, falls back to the review page URL when no phone, and persists `reviewRequestStatus: 'REQUESTED'`, `reviewRequestAt`, `reviewRequestUrl` | new spec + existing Lead Details tests |
| AC8 | `normalizeV2Lead` / `mapLegacyLead` preserve legacy `GoogleReviewRequestAt` / `GoogleReviewStatus` / `GoogleReviewUrl` / `GoogleReviewRating` as v2 camelCase fields; missing values default safely | `tests/unit-v2-core.test.js` |
| AC9 | Reviews sheet and Settings entry cause zero horizontal overflow or clipped controls at 320 / 390 / 1280 px; no new bottom-nav tab or inline panel on Leads/Follow-ups; raw Alpine text and console/page errors absent | new spec + `npm run test:ui-overlap` |
| AC10 | Existing v2 tests (1-Tap WhatsApp, Outreach Queue, settings/backup/restore, follow-ups, scan/review, voice) and full active suite remain green | `npm test`, `npm run test:unit` |

---

## 5. Verification Results

- `node --check` passed on `clienthub-v2-core.js`, `clienthub-v2-ui.js`, `sw.js`,
  `tests/v2-redesign.spec.js`, `tests/unit-v2-core.test.js`, and
  `tests/phase10.task10.7.subpath-portability.spec.js`.
- `npm run test:unit`: 21 / 21 passed (includes new Google review request
  normalization / legacy mapping coverage).
- `npm run test:ui-overlap`: 4 / 4 passed at 320 / 390 / 1280 px.
- Targeted Google Reviews Playwright tests: 4 / 4 passed (settings entry + layered
  sheet setup/add/status flow, stored data summary/order, lead review request
  WhatsApp/fallback metadata, and sheet layout at 320 / 390 / 1280 px).
- Subpath portability spec: 2 / 2 passed with `clienthub-v48-cache` and
  `google-reviews.js` pins.
- `npm test`: 87 / 87 Playwright tests passed with all 21 unit tests passing.

### Acceptance mapping

- AC1: pass - helper script loaded and precached; cache bumped to v48.
- AC2: pass - Settings `Reputation` row opens layered sheet; close returns to Settings.
- AC3: pass - first-time Setup tab default, config persisted, Open Review Page link encoded.
- AC4: pass - stored config/reviews load with helper summary and newest-first list.
- AC5: pass - collapsed add form, unique review IDs, prepend, summary/persistence reset.
- AC6: pass - targeted status updates persist and survive close/reopen.
- AC7: pass - conditional Lead Details button, WhatsApp request URL, no-phone fallback, request metadata persisted.
- AC8: pass - unit coverage for legacy `GoogleReview*` fields and safe defaults.
- AC9: pass - sheet/settings layout checks at 320 / 390 / 1280 px; overlap gate 4 / 4; no new bottom-nav tab or inline panel.
- AC10: pass - full active Playwright suite 87 / 87 and unit suite 21 / 21 green.
