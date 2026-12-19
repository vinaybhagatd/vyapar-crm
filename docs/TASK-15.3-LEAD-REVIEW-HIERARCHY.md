# TASK 15.3 - Saved-lead and Google Reviews hierarchy refinement

**Status:** Complete - implemented and verified (2026-12-19)
**Depends on:** Task 15.2 (CRM / WhatsApp design-system alignment), Task 15.1 (capture-first mobile hierarchy), Task 14.3 (mobile responsiveness)
**Scope:** Reorganise the CRM saved-lead rows, Google Reviews blocks and review rows for clearer visual hierarchy and density. No behavior, copy, ID, binding or dependency changes.

---

## 1. Audit findings (2026-12-19, 390 / 1280 px)

Measured with a three-lead CRM fixture (NEW / CONTACTED / QUALIFIED), Google Reviews place ID configured and three reviews (5-star PENDING, 3-star PENDING, 1-star RESPONDED) using the local preview probe (`t15-3-probe-before.cjs`, screenshots `t15-3-before-390-crm.png`, `t15-3-before-390-google.png`, `t15-3-before-1280-crm.png` in the temp evidence folder):

| # | Gap | Evidence |
| :-- | :--- | :--- |
| P1 | Compact saved-lead row actions wrap 3 + 1, leaving Delete orphaned on a second row. | At 390 px each row is 304 x 215 px; action widths 79 / 107 / 44 / 57 px: WhatsApp, Request Review and Edit share row one, Delete sits alone on row two (three rows = 647 px, Delete at x 59 row 2). |
| P1 | Compact Google review rows stack the status select under the review text. | At 390 px review rows are 115 / 131 / 115 px with a 102 x 44 px PENDING select on its own row; text and status have no shared top line. |
| P2 | Google Reviews setup, summary, add-review form and list all carry equal full-width weight. | At 390 px `#google-reviews-panel` is 306 x 1197 px of the 2364 px CRM panel: config grid 202 px, save row 70 px, summary 120 px, add-review form 254 px, list 363 px. At 1280 px config grid (1048 x 62), save row (1048 x 36), summary (1048 x 56) and form (1048 x 62) stack vertically inside a 1076 x 549 px panel despite wide empty space. |
| P2 | Add-review form stacks four full-width rows on phones. | At 390 px rating, reviewer, review text and Add Review each take a full row (form 278 x 254 px); rating + reviewer could share one row from 360 px up. |
| P2 | Row status selects render 44 px tall on desktop fine pointers, inflating rows. | At 1280 px saved-lead rows are 91 px and review rows 69 px because the 44 px `#tab-panel-crm select` rule applies to row selects (`data-status-select` 101 x 44, review status select 102 x 44). Desktop row controls should follow the 32 px `.ch-action` rhythm while compact / coarse pointers stay 44 px. |

Baseline contracts confirmed: zero legacy palette classes in CRM / WhatsApp, token surfaces flat (zero box-shadow), 44 px compact targets, 36 px desktop `.ch-btn` / 32 px `.ch-action`, no horizontal overflow, 137 passed / 0 failed local gate.

> Probe note: calling `addGoogleReview()` twice within the same second produced a page error
> (`Cannot read properties of undefined (reading 'after')`) because `normalizeReview` builds IDs
> from `nowIso` seconds only (`review_YYYYMMDDHHMMSS`), so Alpine's `x-for` receives duplicate
> `:key` values. This is a pre-existing review-ID behavior bug, outside this UI task; record it as
> a follow-up fix. The layout fixture seeds explicit review IDs.

## 2. Design decisions

### 2.1 Saved-lead row hierarchy (`.ch-lead-row`)

- Add classes to the existing row markup without removing IDs, bindings or copy:
  - `.ch-lead-row` on each `[data-lead-id]` row; `.ch-lead-row__head` on the name / status line;
    `.ch-lead-row__meta` on the details paragraph; `.ch-lead-row__actions` on the action group.
  - Both row status selects and review status selects gain `.ch-row-status` (existing
    `:id="'row-status-' + item.ID"`, `:data-status-select`, `:value`, `@change` unchanged).
- Desktop: `.ch-lead-row` is a two-column grid (`minmax(0, 1fr) auto`, `gap: 10px 16px`,
  `align-items: center`), keeping details left and actions right on one line. `.ch-lead-row__head`
  is a flex-wrap row with 8 px gap; `.ch-lead-row__meta` gets line-height 16 px and
  `overflow-wrap: anywhere`.
- Compact `<= 639 px`: `.ch-lead-row` becomes one column; `.ch-lead-row__head` spreads name and
  status to opposite edges (`justify-content: space-between`); `.ch-lead-row__actions` becomes a
  2 x 2 grid (`repeat(2, minmax(0, 1fr))`, 8 px gap) with a hairline top divider and 10 px top
  padding; each action stretches to full width. Result: WhatsApp / Request Review on row one,
  Edit / Delete on row two, no orphan Delete, and hidden `x-show` actions still collapse.
- `.ch-row-status` on desktop fine pointers renders at 32 px (`min-height: 32px`, 8 px control
  radius, 4px 8px padding) to match `.ch-action`; under `@media (max-width: 639px), (pointer: coarse)`
  it returns to `min-height: var(--ch-tap-target)` (44 px). All Alpine bindings and label / id
  wiring stay untouched.

### 2.2 Google Reviews layout

- Wrap the existing three-field config grid and the Save button + status row in a
  `.ch-google-setup` block with `space-y-2`; place it together with `#google-review-summary` inside
  a new `.ch-google-top` wrapper. The summary keeps `grid grid-cols-2 gap-2` (2 x 2 at all widths)
  instead of four columns on desktop.
- `.ch-google-top` stacks setup then summary on compact. At `>= 640 px` it becomes
  `grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 12px; align-items: start` so setup
  and summary share one desktop band.
- The add-review form keeps its labels, inputs and single-row desktop grid
  (`sm:grid-cols-[150px_150px_1fr_auto]`) plus `.ch-google-review-form`. Its review-text field
  wrapper and Add Review button gain `.ch-google-review-form__wide`:
  - `360-639 px`: form becomes two columns for rating + reviewer
    (`minmax(128px, 0.95fr) minmax(0, 1fr)`), with the rating select's right padding
    trimmed to 4 px so "5 - Excellent" stays legible; text field and button span both
    columns full width.
  - `<= 359 px`: single column (unchanged stacking, no clipped rating text).
  - `>= 640 px`: wide class resets to `grid-column: auto` so the desktop four-column row is kept.
- Review rows keep `[data-google-review-id]` and the status select bindings but use a
  `.ch-review-row` grid (`minmax(0, 1fr) auto`, 12 px column gap, 2 px row gap):
  - `.ch-review-row__head` (author + rating) sits in column 1 row 1; `.ch-review-row__text` sits in
    column 1 row 2 with `overflow-wrap: anywhere`; `.ch-review-row__status` sits in column 2
    spanning both rows (centered).
  - Compact `<= 639 px`: status stays in column 2 row 1 (`align-self: start`) on the same top line
    as the author / rating, and the review text spans both columns below (`grid-column: 1 / -1`);
    rows trim vertical padding to 8 px (inline 12 px) so even a two-line review stays <= 96 px.
- No visible copy is added or changed; helper sections are purely structural.

### 2.3 Token helper declarations

Add all new helpers in a Task 15.3 block after the Task 15.2 block in `src/styles/tokens.css`:
`.ch-row-status`, `.ch-lead-row`, `.ch-lead-row__head`, `.ch-lead-row__meta`,
`.ch-lead-row__actions`, `.ch-google-top`, `.ch-google-setup`, `.ch-google-review-form`,
`.ch-google-review-form__wide`, `.ch-review-row`, `.ch-review-row__head`,
`.ch-review-row__text`, `.ch-review-row__status`. Every `ch-*` class is declared at column 0 so
the Phase 12.4 static class-resolution scan resolves it. The compact `.ch-row-status` height rule
uses `#tab-panel-crm .ch-row-status` / `#tab-panel-whatsapp .ch-row-status` plus the top-level
`.ch-row-status` declaration.

### 2.4 Offline cache

- `index.html` and `src/styles/tokens.css` are precached, so `sw.js` `CACHE_NAME` advances
  `clienthub-v30-cache` -> `clienthub-v31-cache`.
- Every spec pinning `clienthub-v30-cache` is updated in the same implementation commit, and the
  new Task 15.3 spec pins `clienthub-v31-cache`.

## 3. Scope review

### In scope

1. `index.html`: saved-lead row wrappers/classes, Google Reviews wrapper blocks, add-review form
   classes, review row structure/classes, `.ch-row-status` on the three select types. No IDs,
   Alpine bindings, text or data attributes removed.
2. `src/styles/tokens.css`: Task 15.3 column-0 helper block.
3. `sw.js`: cache v31.
4. Existing cache-literal pins: v30 -> v31 in affected specs.
5. New `tests/phase15.task15.3.lead-review-hierarchy.spec.js`.

### Out of scope

- Capture panel, WhatsApp panel layout, shell header, bottom nav, scanner, OCR / worker.
- CRM / Google Reviews business logic, copy changes, review ID collision fix (follow-up),
  backend, dependencies.
- No new stylesheet, no external font / URL / asset, no `<style>` in `index.html`, no
  `vendor/tailwind.css` rebuild.
- Preserve real DOM ids, Alpine bindings, ARIA tabs, Google Reviews add / status flow, saved-lead
  filter / edit / delete / export / import flow, WhatsApp flows, 44 px compact / coarse targets,
  320 / 390 zero overflow, desktop 36 px `.ch-btn` / 32 px `.ch-action`.

## 4. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | Saved-lead rows use `.ch-lead-row` with head / meta / actions groups and `.ch-row-status` selects; desktop actions stay on one right-aligned line while rows are no taller than 80 px | Pass - 1280 px rows are 1074 x 79 px with four 32 px actions (79 / 107 / 43 / 57 px) on one line; status select 101 x 32 px, 8 px radius |
| AC2 | Compact saved-lead actions form a 2 x 2 grid (WhatsApp + Request Review, Edit + Delete) with 44 px buttons, no orphan Delete, and row status select at 44 px | Pass - 390 px rows are 304 x 224 px with four 132 x 44 px buttons in two aligned columns, Delete paired with Edit, hairline divider above; status 101 x 44 px aligned to row edge; no failures at 320 px |
| AC3 | Google Reviews setup + 2 x 2 summary share one desktop band; compact keeps setup then summary; add-review form is two-column rating/reviewer from 360 px and single-column at 320 px | Pass - 1280 px setup (622 x 106) and summary (414 x 120, four 203 x 56 tiles in 2 x 2) share y 362 band; 390 px setup 278 x 280 stacks above summary 278 x 120 (135 x 56 tiles); form rating 132 x 44 + reviewer 138 x 44 paired, text/Add 278 x 44 full width; 320 px single-column |
| AC4 | Review rows put author/rating and status on one top line (compact) or status in a right rail (desktop), review text spanning full inner width; compact row height <= 96 px and desktop <= 64 px with 32 px status selects | Pass - 390 px rows 276 x 79 / 95 / 79 px, status 102 x 44 px beside head, two-line text spans full inner width; 1280 px rows 1046 x 59 px, status 102 x 32 px in right rail, text stays in left column |
| AC5 | Zero copy / binding / ID regressions; add review, update review status, saved-lead status change, edit and delete flows still work | Pass - flow spec changes lead status (persists), edits (loads `#lead-name`), deletes, updates review status (pending 2 -> 1, stored), adds review (4 rows, average 3.3, pending 2) with zero page errors; existing Google Reviews / 6.4 / 10.8 / 14.3 specs green |
| AC6 | Token-only CRM markup, all new `ch-*` helpers declared at column 0, no legacy palette, flat no-shadow surfaces, cache `clienthub-v31-cache` pinned in `sw.js` and specs | Pass - markup guard verifies 13 helper declarations at column 0, 0 legacy palette classes, preserved ids/bindings; probe confirms 0 box-shadow in CRM; `sw.js` and 13 specs pin v31 (v30 absent) |
| AC7 | 320 / 390 px keep 44 px targets and zero horizontal overflow; 1280 px keeps 36 px `.ch-btn` / 32 px `.ch-action` and zero overflow | Pass - compact 390 and 320 px controls all >= 44 px, rows/actions/status selects 44 px, no overflow; 1280 px Add Review / `.ch-btn` 36 px, `.ch-action` and row status 32 px, no overflow |
| AC8 | Full local gate green (`npx playwright test tests/ --reporter=line`) | Pass - 141 passed / 0 failed (2026-12-19) |

## 5. Verification

- New guard: `tests/phase15.task15.3.lead-review-hierarchy.spec.js` (4 tests): markup / helper
  column-0 declarations / cache integrity; desktop 1280 px layout (row rail, setup + summary band,
  right-rail review status); compact 390 and 320 px layout (2 x 2 lead actions, paired form fields,
  full-width review text, 44 px targets, no overflow); functional saved-lead status / edit / delete
  and review status / add flows.
- `node --check` clean on `sw.js`, the new spec and updated cache-pin specs.
- Full local gate: `npx playwright test tests/ --reporter=line` -> **141 passed / 0 failed**
  (2026-12-19).
- Responsive probe at 390 x 844: CRM panel 336 x 2209 px, Google Reviews block 306 x 1015 px;
  setup 278 x 280, summary 278 x 120 (four 135 x 56 tiles), form 278 x 184 (rating 132 x 44,
  reviewer 138 x 44, text / Add Review 278 x 44); review rows 276 x 79 / 95 / 79 px with 102 x 44
  status; saved-lead rows 304 x 224 px with 101 x 44 status and four 132 x 44 actions; zero
  overflow, zero box-shadow; rating value "5 - Excellent" fully visible.
- Desktop 1280 x 1000: CRM panel 1122 x 1056 px, Google Reviews block 1076 x 461 px (down from
  549 px); setup 622 x 106 and summary 414 x 120 share the top band; form 1048 x 62 (Add Review
  106 x 36); review rows 1046 x 59 px with 102 x 32 status; saved-lead rows 1074 x 79 px with
  101 x 32 status and 32 px actions on one right rail; zero overflow, zero box-shadow.
- Visual capture: `t15-3-after-390-crm.png`, `t15-3-after-390-google.png`,
  `t15-3-after-1280-crm.png`, `t15-3-after-1280-google.png` in the temp evidence folder.
- Baseline capture kept for comparison: `t15-3-before-390-crm.png`, `t15-3-before-390-google.png`,
  `t15-3-before-1280-crm.png` (probe `t15-3-probe-before.cjs`); final probe
  `t15-3-probe-after.cjs` writes `t15-3-after-metrics.txt`.
