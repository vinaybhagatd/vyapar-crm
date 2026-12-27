# TASK 17.4 - Review-Request Affordance & Status in Outreach Queue Contacted Rows

**Status:** Implemented - verification passed, ready for commit review
**Depends on:** Task 17.2 Google Reviews in v2 (`requestGoogleReview`, `googleReviewUrl`, lead review metadata), Task 17.3 compact Follow-Up review pill, v2 Outreach Queue sheet (`#queue-sheet`, `queueContactedLeads`), overlap gate
**Touches (planned):** `index.html`, `src/styles/v2.css`, `sw.js`, `tests/v2-redesign.spec.js`, `tests/phase10.task10.7.subpath-portability.spec.js`, `docs/V2-REDESIGN-TEST-MIGRATION.md`, this doc

---

## 1. Design Spec

### 1.1 Goal and UX principles

Complete the outreach-to-reputation loop by letting the user request a Google review directly from the Outreach Queue's **Contacted this session** rows, using the same compact pill pattern as Follow-Ups.

Principles:

1. **Same pill pattern.** Reuse the existing `.v2-review-pill`, `--action` and `--done` styles from Task 17.3 - no new visual language or duplicate CSS recipes.
2. **Same conditional logic.** A request button shows only when `googleReviewUrl` is configured and the lead has not been requested; an already-requested lead shows the non-interactive **Review requested** status pill even if the review link is later removed.
3. **Two-line row, no cramping.** Split the contacted row into a main line (name + `Opened` pill) and an optional review line beneath it so long names and the review pill never compete for horizontal space at 320 px.
4. **Reuse the existing request flow.** Clicking calls `requestGoogleReview(lead)` unchanged, preserving the WhatsApp review-request URL, direct review-page fallback, metadata persistence, toast, and `window.open` behavior. The queue sheet stays open and the row flips to **Review requested**.
5. **Session-scoped surface.** Only rows in `#queue-contacted-list` (leads opened in the current outreach session) gain the pill; unopened queue items, Leads rows, and the Google Reviews sheet are unchanged.

### 1.2 Placement

Inside `#queue-contacted-list`, update each `.v2-queue-contacted__row`:

```
+---------------------------------------------------+
| Asha Rao                               [ Opened ] |
| ( Request review )  or  ( Review requested )       |
+---------------------------------------------------+
```

Markup:

- Row: `<div class="v2-queue-contacted__row" :data-queue-contacted="lead.id">`.
- Main line wrapper: `<div class="v2-queue-contacted__main">` containing the existing `.v2-queue-contacted__name` span and `Opened` pill.
- Review line:
  - Container `<div class="v2-queue-contacted__review" x-show="lead.reviewRequestStatus === 'REQUESTED' || Boolean(googleReviewUrl)" x-cloak>`.
  - Status pill `<span class="v2-review-pill v2-review-pill--done" data-google-review-status :data-lead-id="lead.id" x-show="lead.reviewRequestStatus === 'REQUESTED'">Review requested</span>`.
  - Affordance `<button type="button" class="v2-review-pill v2-review-pill--action" data-google-review-request :data-lead-id="lead.id" x-show="lead.reviewRequestStatus !== 'REQUESTED' && Boolean(googleReviewUrl)" @click.stop="requestGoogleReview(lead)">Request review</button>`.
- No changes to queue filters, template select, progress bar, buttons, contacted-session logic, or `queueContactedLeads` getter.

### 1.3 Behaviour

| State | UI | Action |
| :--- | :--- | :--- |
| No review URL configured, opened lead not requested | No review pill in the contacted row | None |
| Review URL configured, opened lead not requested | **Request review** pill button under the main line | Calls `requestGoogleReview(lead)`; queue sheet remains open |
| Lead `reviewRequestStatus === 'REQUESTED'` (with or without current URL) | **Review requested** status pill | Non-interactive |
| Request succeeds with valid phone | Connected row flips to **Review requested**, toast `Review request opened for <name>.`, metadata persisted | Existing Task 17.2 flow |
| Request succeeds without phone (e.g. legacy/imported lead already in session) | Row flips to **Review requested**, opens the configured review URL directly, metadata persisted | Existing Task 17.2 fallback |
| Reset session | Contacted list hides; persisted lead review state is unchanged | Existing reset flow |

### 1.4 Visual tokens and responsive rules

In `src/styles/v2.css` near `.v2-queue-contacted`:

- Change `.v2-queue-contacted__row` to a vertical flex stack (`flex-direction: column; align-items: stretch; gap: 6px;`) while keeping padding, radius, surface, and border.
- Add `.v2-queue-contacted__main` - horizontal flex, `justify-content: space-between`, `gap: 8px`, `min-width: 0`.
- Add `.v2-queue-contacted__review` - horizontal flex with `flex-wrap: wrap`, `gap: 5px`; pills align to the start and wrap if needed.
- Reuse `.v2-review-pill`, `.v2-review-pill--action`, `.v2-review-pill--done`, including the existing `max-width: 359px` padding reduction. No inline styles or new animations.

### 1.5 Offline cache

`index.html` and `src/styles/v2.css` are precached. Bump `sw.js` `CACHE_NAME` from `clienthub-v49-cache` to **`clienthub-v50-cache`** and update the active pin in `tests/phase10.task10.7.subpath-portability.spec.js`, the source guard in `tests/v2-redesign.spec.js`, and `docs/V2-REDESIGN-TEST-MIGRATION.md`.

---

## 2. Build Prompt

Implement Task 17.4 only:

1. Update the `#queue-contacted-list` row markup in `index.html` to wrap the name/`Opened` line and add the conditional review pill line from §1.2.
2. Update `.v2-queue-contacted__row` and add `.v2-queue-contacted__main` / `.v2-queue-contacted__review` styles in `src/styles/v2.css`; reuse the Task 17.3 `.v2-review-pill*` classes.
3. Reuse `googleReviewUrl` and `requestGoogleReview(lead)` in `clienthub-v2-ui.js`; do not change request or queue logic.
4. Bump the cache to `clienthub-v50-cache` and update active pins/docs.
5. Add focused Playwright coverage in `tests/v2-redesign.spec.js` for conditional pills in contacted rows, click/persistence/toast, queue-stays-open behavior, and 320 / 390 / 1280 px layout.
6. Run `node --check` on changed JS/spec files, run `npm run test:ui-overlap` before UI Playwright runs, then targeted tests and `npm test`. Stop and fix failures.

---

## 3. Scope Review

### In scope

1. Conditional **Request review** / **Review requested** pill inside Outreach Queue contacted-session rows.
2. Two-line contacted row layout reusing existing review-pill styles and request flow.
3. Cache bump v49 -> v50 and active cache pins/docs.
4. Focused Playwright tests and task documentation.

### Out of scope

- No changes to Follow-Up review pills, Leads rows/detail, Google Reviews sheet, helper module, or lead schema.
- No new queue list of unopened leads, no bulk review requests, no auto-request after opening WhatsApp, and no changes to queue filters/templates/progress/auto-mark/reset behavior.
- No new bottom-nav tab or inline panel.
- No touch to `landing.html`.

---

## 4. Acceptance Tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | With a review URL configured, opened leads in `#queue-contacted-list` show **Request review** when unrequested and prefilled **Review requested** status when `reviewRequestStatus === 'REQUESTED'`; without a configured URL, unrequested contacted rows show no review pill | new spec |
| AC2 | Clicking **Request review** in a contacted row keeps `#queue-sheet` open, shows `Review request opened for <name>.`, opens the WhatsApp review-request URL, flips that row to **Review requested**, and leaves other contacted rows unchanged | new spec |
| AC3 | The click persists `reviewRequestStatus: 'REQUESTED'`, `reviewRequestAt`, and `reviewRequestUrl` on that lead; resetting the session hides the contacted list but preserves persisted review metadata | new spec |
| AC4 | Contacted rows with the review pill cause zero horizontal overflow, clipped controls, control overlaps, or pills outside their row at 320 / 390 / 1280 px; overlap gate remains green | new spec + `npm run test:ui-overlap` |
| AC5 | Existing Outreach Queue, Follow-Up review pill, Google Reviews, and full active suites remain green; bottom nav remains 3 tabs | `npm test`, `npm run test:unit` |

---

## 5. Verification Results

- `node --check` passed on `sw.js`, `tests/v2-redesign.spec.js`, and
  `tests/phase10.task10.7.subpath-portability.spec.js`.
- `npm run test:ui-overlap`: 4 / 4 passed at 320 / 390 / 1280 px.
- Targeted Outreach Queue contacted-row review-pill Playwright tests: 2 / 2
  passed (conditional affordance/status + click/persistence/reset flow; pill
  layout at 320 / 390 / 1280 px with long names).
- Subpath portability spec: 2 / 2 passed with `clienthub-v50-cache` pin.
- `npm run test:unit`: 21 / 21 passed.
- `npm test`: 91 / 91 passed (includes OCR corpus, overlap gate, and all v2
  redesign specs).

### Acceptance mapping

- AC1: pass - configured contacted rows show `Request review` when unrequested
  and `Review requested` for a requested lead; unconfigured unrequested rows
  show no review pill.
- AC2: pass - clicking in a contacted row keeps `#queue-sheet` open, shows the
  request toast, opens the WhatsApp review-request URL, flips only that row to
  `Review requested`, and leaves other contacted rows unchanged.
- AC3: pass - request metadata persists on the lead; resetting the session hides
  the contacted list while persisted review metadata remains.
- AC4: pass - contacted rows and pills stay inside the sheet/rows with no
  overflow, clipping, or overlap at 320 / 390 / 1280 px; overlap gate green.
- AC5: pass - full active Playwright suite 91 / 91 and unit suite 21 / 21 green;
  bottom nav remains 3 tabs.
