# TASK 15.4 - Google review ID collision fix

**Status:** Complete - implemented and verified (2026-12-19)
**Depends on:** Task 15.3 (saved-lead / Google Reviews hierarchy, which documented the collision), Task 11 Google Reviews integration
**Scope:** Make generated Google review IDs unique across rapid calls, imports and reloads without changing explicit IDs, stored legacy IDs, UI, copy, layout or review flows.

---

## 1. Audit findings (2026-12-19)

| # | Finding | Evidence |
| :-- | :--- | :--- |
| P1 | Generated review IDs have one-second resolution. | `google-reviews.js` `normalizeReview` builds `review_${nowIso.replace(/[^0-9]/g, '').slice(0, 14)}`, which keeps only `YYYYMMDDHHMMSS`. `normalizeReview({Author:'A'}, {nowIso:'2026-12-19T10:00:00.000Z'})` and `{Author:'B'}, {nowIso:'2026-12-19T10:00:00.999Z'}` both return `review_20261219100000`. |
| P1 | Duplicate IDs break Alpine's keyed review list and status updates. | Calling `addGoogleReview()` twice in the same second raised `PAGEERROR Cannot read properties of undefined (reading 'after')` in the Task 15.3 probe because Alpine `x-for :key="review.ID"` received duplicate keys; `updateGoogleReviewStatus` also matches by `item.ID === review.ID` and would update every duplicate row. |
| P2 | The same collision affects batch imports. | `parseReviewImport` maps `normalizeReview` over an array synchronously, so reviews without explicit IDs in the same second all receive the same generated ID. |
| Contract | Explicit and stored IDs must stay stable. | Existing reviews stored in `localStorage` can carry arbitrary explicit IDs (including legacy `review_YYYYMMDDHHMMSS` values); `loadReviews` / `saveReviews` / `updateGoogleReviewStatus` rely on `ID` being preserved verbatim. |

## 2. Design decisions

### 2.1 Collision-resistant ID generator (`google-reviews.js`)

- Add a module-level monotonic counter `reviewIdSequence` and an internal `buildReviewId(nowIso)` helper:
  - timestamp part: up to 17 digits from `nowIso` (`YYYYMMDDHHMMSSmmm`), right-padded with zeros if shorter; fallback `Date.now()` if no digits exist;
  - sequence part: incrementing base-36 counter, guaranteeing uniqueness for back-to-back calls even in the same millisecond;
  - entropy part: 6 base-36 characters from `Math.random()`, reducing cross-tab / cross-reload collisions.
  - Shape: `review_<17-digit timestamp>_<base36 sequence>_<6-char base36 random>`.
- `normalizeReview` uses `buildReviewId(nowIso)` only when neither `src.ID` nor `src.id` is present after `cleanText`; explicit IDs remain byte-for-byte untouched.
- `loadReviews`, `saveReviews`, `parseReviewImport` and `addGoogleReview` need no API change: every existing review already carries an ID and is preserved; only generated IDs gain the suffix.
- No persisted schema migration: legacy `review_YYYYMMDDHHMMSS` IDs stored in `localStorage` remain valid and unchanged.

### 2.2 Offline cache

- `google-reviews.js` is precached in `sw.js` `CORE_ASSETS`, so changing it requires advancing `CACHE_NAME`:
  `clienthub-v31-cache` -> `clienthub-v32-cache`.
- Every spec pinning `clienthub-v31-cache` is updated in the same implementation commit; the new Task 15.4 spec pins `clienthub-v32-cache` and asserts v31 is gone.

## 3. Scope review

### In scope

1. `google-reviews.js`: `buildReviewId` helper + counter and `normalizeReview` ID fallback only.
2. `sw.js`: `clienthub-v32-cache`.
3. Existing cache-literal pins: v31 -> v32 in affected specs.
4. New `tests/phase15.task15.4.google-review-id-collisions.spec.js`.
5. Task 15.4 spec/status documentation + project memory updates.

### Out of scope

- CRM / Google Reviews markup, styles, copy, layout, ARIA tabs, Alpine bindings and `addGoogleReview` / status / summary / URL logic.
- Existing stored review migration or cleanup.
- Backend, dependencies, new stylesheet, external assets, `vendor/tailwind.css` rebuild, OCR / worker / capture / WhatsApp changes.
- Preserve all DOM IDs, storage keys (`clienthub_google_reviews`, `clienthub_google_reviews_config`), summary semantics and current review flows.

## 4. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | Two `normalizeReview` calls with the same `nowIso` return distinct IDs matching `review_<17 digits>_<base36 seq>_<6 base36 chars>`; explicit IDs are preserved | Pass - 200 calls with fixed `2026-12-19T10:00:00.000Z` returned 200 distinct IDs matching `^review_\d{17}_[0-9a-z]+_[0-9a-z]{6}$`; `.999Z` keeps `...999` milliseconds in the stamp; explicit `ID` and lowercase `id` preserved (trimmed / whitespace-collapsed) |
| AC2 | `parseReviewImport` generates unique IDs for multiple ID-less reviews; `saveReviews` / `loadReviews` round-trip keeps generated, explicit and legacy IDs unchanged | Pass - 4-review import produced 4 unique IDs (2 generated, 2 explicit/legacy); two save/load cycles plus added review preserved all IDs in order; stored legacy ID `review_20250101010203` loaded unchanged |
| AC3 | Rapid UI review creation in the same second renders distinct rows with unique IDs and zero page errors; count / average / pending are correct and a status change updates only the targeted review | Pass - 5 synchronous adds rendered 5 distinct rows, count 5 / average 3 / pending 5 / negative 2 with zero pageerrors; status change moved one row to RESOLVED (pending 4, stored statuses only that ID); form add made 6 rows (average 3 / pending 5); reload kept all 6 IDs and statuses stable |
| AC4 | `sw.js` pins `clienthub-v32-cache` (v31 absent in source/spec pins), still precaches `google-reviews.js`, and all existing specs pass | Pass - `sw.js` pins v32 and still lists `"./google-reviews.js"`; all 15 v31 pins across 14 specs updated to v32 (new spec asserts v31 absent); full gate green |
| AC5 | Full local gate green (`npx playwright test tests/ --reporter=line`) | Pass - 145 passed / 0 failed (2026-12-19) |

## 5. Verification

- New guard: `tests/phase15.task15.4.google-review-id-collisions.spec.js` (4 tests):
  - Node-level `normalizeReview` same-timestamp uniqueness (200 calls), ID shape, millisecond
    preservation, explicit / lowercase ID preservation;
  - `parseReviewImport` batch uniqueness, `saveReviews` / `loadReviews` stability across repeated
    rounds, legacy stored ID preservation;
  - browser rapid synchronous `addGoogleReview()` x 5, DOM rows / summary / localStorage
    uniqueness, zero page errors, targeted status update, normal form add, reload persistence;
  - `sw.js` v32 cache pin, `google-reviews.js` precache + generator source, `index.html` markup
    hygiene.
- `node --check` clean on `google-reviews.js`, `sw.js` and the new spec.
- Targeted run: `npx playwright test tests/phase15.task15.4.google-review-id-collisions.spec.js tests/google-reviews.spec.js --reporter=line`
  -> **5 passed / 0 failed**.
- Full local gate: `npx playwright test tests/ --reporter=line` -> **145 passed / 0 failed**
  (2026-12-19).
- Cache bump: `google-reviews.js` is precached, so `CACHE_NAME` advanced
  `clienthub-v31-cache` -> `clienthub-v32-cache`; 15 existing pins across 14 specs (including the
  comment line in `phase14.task14.1`) updated in the implementation commit.

