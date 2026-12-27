# TASK 17.3 - Compact Review-Request Affordance & Status in v2 Follow-Ups

**Status:** Implemented - verification passed, ready for commit review
**Depends on:** Task 17.2 Google Reviews in v2 (`requestGoogleReview`, `googleReviewUrl`, lead `reviewRequestStatus`/`reviewRequestAt`/`reviewRequestUrl`), v2 Follow-Ups view, v2 bottom nav, overlap gate
**Touches (planned):** `index.html`, `src/styles/v2.css`, `sw.js`, `tests/v2-redesign.spec.js`, `tests/phase10.task10.7.subpath-portability.spec.js`, `docs/V2-REDESIGN-TEST-MIGRATION.md`, this doc

---

## 1. Design Spec

### 1.1 Goal and UX principles

Give the existing lead-level Google review request flow a compact, discoverable surface inside Follow-Ups without adding a fourth bottom-nav tab, an inline panel, or extra row-action buttons that crowd 320 px.

Principles:

1. **One contextual pill per row.** Each Follow-Up row may show a single small review pill under the follow-up date inside the main text column - not in `.v2-row-actions`, so the existing `WA` / `Done` buttons keep their space.
2. **Affordance before request, status after.** Before a request exists, the pill is a button labelled **Request review**; after a request is recorded, it becomes a non-interactive status pill labelled **Review requested**.
3. **Only when relevant.** The request affordance is shown only when `googleReviewUrl` is configured. An already-recorded `REQUESTED` status stays visible even if the review link is later cleared, so past outreach is not hidden.
4. **Reuse existing request flow.** Clicking the pill calls the existing `requestGoogleReview(lead)` method unchanged (WhatsApp request URL via helper, direct review-page fallback when no phone exists, metadata persistence, toast, `window.open`). No duplicate URL-building or state logic.
5. **No crowding.** Row text remains truncatable, the pill wraps safely inside the main column, and the layout is verified at 320 / 390 / 1280 px.

### 1.2 Placement

Inside the three Follow-Ups row lists (`#followups-overdue`, `#followups-today`, `#followups-upcoming`), directly after the follow-up date line inside `.v2-lead-row__main`:

```
+---------------------------------------------------+
| Overdue One                                   [WA] |
| Overdue - 2026-12-26                         [Done]|
| ( Request review )  or  ( Review requested )       |
+---------------------------------------------------+
```

- Container: `<div class="v2-followup-row__review" x-show="lead.reviewRequestStatus === 'REQUESTED' || Boolean(googleReviewUrl)" x-cloak>`.
- Status pill: `<span class="v2-review-pill v2-review-pill--done" data-google-review-status :data-lead-id="lead.id" x-show="lead.reviewRequestStatus === 'REQUESTED'">Review requested</span>`.
- Affordance: `<button type="button" class="v2-review-pill v2-review-pill--action" data-google-review-request :data-lead-id="lead.id" x-show="lead.reviewRequestStatus !== 'REQUESTED' && Boolean(googleReviewUrl)" @click.stop="requestGoogleReview(lead)">Request review</button>`.
- `@click.stop` prevents the row's click handler from also opening the 1-Tap WhatsApp sheet or Lead Details.
- No changes to Lead rows, Lead Details, Outreach Queue, Settings, or the Google Reviews sheet in this task.

### 1.3 Behaviour

| State | UI | Action |
| :--- | :--- | :--- |
| No review URL configured, lead not requested | Review container hidden; no pill | None |
| Review URL configured, lead not requested | Blue-grey pill button **Request review** | Calls `requestGoogleReview(lead)`; no row navigation |
| Lead `reviewRequestStatus === 'REQUESTED'` (with or without current URL) | Emerald status pill **Review requested** | Non-interactive; Lead Details still allows a repeat request |
| Request succeeds with valid phone | Row flips to **Review requested**, toast `Review request opened for <name>.`, lead metadata persisted | Existing Task 17.2 flow |
| Request succeeds with no valid phone | Row flips to **Review requested**, opens the configured review URL directly, metadata persisted | Existing Task 17.2 fallback |

- Completion of the request persists `reviewRequestStatus: 'REQUESTED'`, `reviewRequestAt`, and `reviewRequestUrl` through the existing v2 lead persistence/backup contract.
- The label update is reactive after `requestGoogleReview` mutates the row's lead object.

### 1.4 Visual tokens and responsive rules

New v2-local CSS in `src/styles/v2.css` near `.v2-followup-row`:

- `.v2-followup-row__review` - top margin 5 px, flex wrap, 5 px gap.
- `.v2-review-pill` - inline-flex pill, min-height 32 px, 0 10 px padding, 999 px radius, 10 px / 700 label, `white-space: nowrap`.
- `.v2-review-pill--action` - sky-blue tint (`rgba(56, 189, 248, 0.12)` background, `rgba(56, 189, 248, 0.34)` border, `#7dd3fc` text).
- `.v2-review-pill--done` - emerald tint (`rgba(16, 185, 129, 0.14)` background, `rgba(16, 185, 129, 0.45)` border, `#6ee7b7` text).
- At `max-width: 359px`, reduce pill horizontal padding to 8 px so the pill remains inside the narrow main column.
- No inline styles, no new animation, existing reduced-motion rules unaffected.

### 1.5 Offline cache

`index.html` and `src/styles/v2.css` are precached. Bump `sw.js` `CACHE_NAME` from `clienthub-v48-cache` to **`clienthub-v49-cache`** and update the active pin in `tests/phase10.task10.7.subpath-portability.spec.js`, the source guard in `tests/v2-redesign.spec.js`, and `docs/V2-REDESIGN-TEST-MIGRATION.md`.

---

## 2. Build Prompt

Implement Task 17.3 only:

1. Add the compact review pill block to each Follow-Ups row list (overdue, today, upcoming/completed) in `index.html` using the exact classes, data attributes and copy in §1.2.
2. Add `.v2-followup-row__review`, `.v2-review-pill` and modifier styles to `src/styles/v2.css`, including the `max-width: 359px` padding reduction.
3. Reuse `googleReviewUrl` and `requestGoogleReview(lead)` from `clienthub-v2-ui.js`; do not duplicate request logic or alter the Task 17.2 request contract.
4. Bump the cache to `clienthub-v49-cache` and update active pins/docs.
5. Add focused Playwright coverage in `tests/v2-redesign.spec.js` for conditional affordance/status rendering, click behaviour, persistence, toast, and 320 / 390 / 1280 px layout.
6. Run `node --check` on changed JS/spec files, run `npm run test:ui-overlap` before UI Playwright runs, then targeted tests and `npm test`. Stop and fix failures.

---

## 3. Scope Review

### In scope

1. Compact review-request button / requested-status pill inside Follow-Up rows.
2. Reuse of existing request flow, URL building, fallback, toast, and lead metadata persistence.
3. v2-local CSS for the pill and narrow-phone adjustment.
4. Cache bump v48 -> v49 and active cache pins/docs.
5. Focused Playwright tests and task documentation.

### Out of scope

- No new bottom-nav tab, inline Google Reviews panel, dashboard widget, or changes to Leads rows/detail.
- No changes to the Google Reviews sheet, Setup tab, review list, status selects, or helper module `google-reviews.js`.
- No new request templates, scheduling, bulk review-request campaigns, or Outreach Queue changes.
- No new lead schema fields or backup/restore contract changes.
- No touch to `landing.html`.

---

## 4. Acceptance Tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | With a Google review URL configured, each Follow-Up row (overdue, today, upcoming/completed) shows one compact **Request review** pill when not requested; without a configured URL, unrequested rows show no review pill | new spec |
| AC2 | A lead with `reviewRequestStatus: 'REQUESTED'` shows a non-interactive **Review requested** status pill with `data-google-review-status` even when no review URL is configured, and no request button | new spec |
| AC3 | Clicking **Request review** in a Follow-Up row does not open the 1-Tap WhatsApp sheet or Lead Details; it opens the WhatsApp review-request URL (or direct review URL when no phone), shows `Review request opened for <name>.`, and flips that row to **Review requested** | new spec |
| AC4 | The click persists `reviewRequestStatus: 'REQUESTED'`, `reviewRequestAt`, and `reviewRequestUrl` in `clienthub_v2_state` and preserves them after reload | new spec |
| AC5 | Follow-Up rows with the review pill cause zero horizontal overflow, clipped controls, or control overlaps at 320 / 390 / 1280 px; bottom nav remains 3 tabs; overlap gate remains green | new spec + `npm run test:ui-overlap` |
| AC6 | Existing Google Reviews, Lead Details review request, Follow-Ups, Outreach Queue, and full active suites remain green | `npm test`, `npm run test:unit` |

---

## 5. Verification Results

- `node --check` passed on `sw.js`, `tests/v2-redesign.spec.js`, and
  `tests/phase10.task10.7.subpath-portability.spec.js`.
- `npm run test:ui-overlap`: 4 / 4 passed at 320 / 390 / 1280 px.
- Targeted follow-up review-pill Playwright tests: 2 / 2 passed (conditional
  affordance/status + click/persistence/rehydration flow; pill layout at
  320 / 390 / 1280 px with long names).
- Subpath portability spec: 2 / 2 passed with `clienthub-v49-cache` pin.
- `npm run test:unit`: 21 / 21 passed.
- `npm test`: 89 / 89 passed (includes OCR corpus, overlap gate, and all v2
  redesign specs).

### Acceptance mapping

- AC1: pass - configured Follow-Up rows show `Request review`; unconfigured,
  unrequested rows show no review pill.
- AC2: pass - requested leads show non-interactive `Review requested` status
  even without a configured URL; no request button appears.
- AC3: pass - row click opens WhatsApp request URL or direct fallback URL,
  updates the row to `Review requested`, shows the existing toast, and does not
  open the WhatsApp sheet or Lead Details drawer.
- AC4: pass - persisted `reviewRequestStatus`, `reviewRequestAt`, and
  `reviewRequestUrl` survive boot from stored state.
- AC5: pass - pill stays inside Follow-Up rows with no overflow/clipping/overlap
  at 320 / 390 / 1280 px; bottom nav remains 3 tabs; overlap gate green.
- AC6: pass - full active Playwright suite 89 / 89 and unit suite 21 / 21 green.
