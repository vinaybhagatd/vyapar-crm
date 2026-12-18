# TASK 15.1 - Capture-first mobile hierarchy

**Status:** Complete
**Depends on:** Task 14.3 (mobile responsiveness), Task 14.1 / 14.2 (HubSpot scanner), Task 12.2 (capture tokens)
**Scope:** Compact shell hierarchy and density for the Capture screen on phones. No new dependency,
no new stylesheet, no backend, no OCR/worker changes, no CRM/WhatsApp redesign.

---

## 1. Audit findings (2026-12-18, 320 / 390 / 1280 px)

Measured on the live app with two saved leads (so the backup reminder is visible):

| # | Gap | Evidence |
| :-- | :--- | :--- |
| P1 | Primary action is pushed below the first phone viewport. | At 390 x 844 the scanner starts at y=610 and `#scan-card-btn` spans y=1064-1108, while the fixed bottom nav starts at y=791. At 320 x 720 `#scan-card-btn` spans y=1051-1095 against a nav top of y=667. |
| P1 | Pre-scan warnings dominate the screen before any card is scanned. | The header is 122 px at 390 (subtitle wraps two lines), then `#review-workflow-summary` is 134 px and `#backup-reminder-banner` is 198 px before the scanner even starts. |
| P2 | Compact spacing is desktop spacing. | `space-y-5` adds 20 px between every child; the backup buttons wrap onto two rows at 390 px and the viewfinder keeps a 62vh minimum (523 px at 390) instead of fitting the frame. |

## 2. Design decisions

### 2.1 Primary action first (DOM order)

Move `#ch-card-scanner` directly after the Status & Confidence bar inside
`#clienthub-lead-panel`. The error/save/dedup feedback moves to just after the scanner, followed by
the Review Workflow Summary and the Backup Reminder, then the workspace tabs. Visual order and DOM
read order stay identical, and all global feedback remains outside the tab panels (Phase 10.8
contract).

Resulting order on every viewport:

1. Status & Confidence bar
2. Scanner (`#ch-card-scanner`)
3. Error / save / dedup feedback
4. Review Workflow Summary (`#review-workflow-summary`)
5. Backup Reminder (`#backup-reminder-banner`)
6. Workspace tabs and panels

### 2.2 Compact phone header (<= 479 px)

- Header padding `10px 12px`, `min-height: 0`, logo 32 px; the title keeps the existing
  17 px / 22 px heading token.
- Hide the marketing subtitle on <= 479 px so the title row stays one line. Tablets and desktop
  keep the subtitle unchanged.

### 2.3 Compact density (<= 639 px)

- Panel children use 10 px spacing instead of 20 px (`#clienthub-lead-panel` ID override beats
  `space-y-5`).
- Status bar: 8 px bottom padding, 4 x 8 px gap, 22 px pills, 12 px meta text.
- Review Summary: 8 x 10 px padding, 12 px heading, 22 px pill, 10 px reasons, 13 px line-height.
- Backup Reminder: 8 x 10 px padding, 12 px title, 10 px help, full-width action row with 44 px
  buttons and compact inline padding (8 px at <= 359 px so all three buttons stay on one row at
  320 px).

### 2.4 Compact scanner

- On <= 639 px `.ch-hs-viewfinder` drops the 62vh minimum for a fixed 400 px minimum
  (scanner height 400 px + 2 px border at minimum), with stage gap 8 px and stage padding
  `12px 0 8px`.
- Preserves the Task 14.3 guard (`scannerHeight >= 400` at 320 and 390), the 72 px shutter, the
  16 px `#ch-card-scanner` radius and the blue one-line "Scan Card" button.

### 2.5 Offline cache

- `index.html` and `src/styles/tokens.css` are precached, so `sw.js` `CACHE_NAME` advances
  `clienthub-v28-cache` -> `clienthub-v29-cache`.
- Every spec pinning `clienthub-v28-cache` is updated in the same implementation commit, and the
  new Task 15.1 spec pins v29.

## 3. Scope review

### In scope

1. `index.html`: reorder scanner and feedback blocks inside `#clienthub-lead-panel`.
2. `src/styles/tokens.css`: compact header, density, review/backup and viewfinder rules.
3. `sw.js`: cache v29.
4. Existing cache-literal pins: v28 -> v29 in affected specs.
5. New `tests/phase15.task15.1.capture-hierarchy.spec.js`.

### Out of scope

- CRM and WhatsApp visual unification (future task).
- Google Reviews / saved-lead card restructuring (future task).
- Copy changes, business logic, OCR/worker, tab behavior, desktop (>= 640 px) spacing.
- No `<style>` in `index.html`, no new stylesheet, no external font/URL/asset, no dependency.

## 4. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | No `<style>`, no external refs; all static classes resolve; cache `clienthub-v29-cache` pinned everywhere | Pass - 12.2 / 12.4 / 14.3 / 15.1 guards; v28 literals updated to v29 in 12 files |
| AC2 | At 390 x 844 with 2 saved leads: scanner top <= 200 px; `#scan-card-btn` bottom is above the fixed bottom nav top; zero horizontal overflow | Pass - scanner 174-595 px, Scan Card inside the scanner dock above nav top 791 px, no overflow |
| AC3 | At 320 x 720 with 2 saved leads: scanner top <= 220 px; `#scan-card-btn` fully above the bottom nav top; scanner height >= 400 px; "Scan Card" single line; 72 px shutter; zero horizontal overflow | Pass - scanner 174-576 px (height 402 px), Scan Card single line above nav top 667 px, 72 px shutter, no overflow |
| AC4 | Compact header at 320 / 390 is <= 64 px with subtitle hidden; desktop 1280 keeps subtitle visible and the original scanner geometry | Pass - header 54 px at 390; desktop 680 x 560 scanner, header >= 70 px, subtitle visible |
| AC5 | Global status, review, backup feedback stays outside tab panels; backup actions remain visible 44 px targets; review summary still reports manual review | Pass - 10.8 guard plus 15.1 outside-panel, 44 px single-row backup actions and MANUAL_REQUIRED checks |
| AC6 | Full local gate green (`npx playwright test tests/ --reporter=line`) | Pass - 132 passed / 0 failed (2026-12-18) |

## 5. Verification

- New guard: `tests/phase15.task15.1.capture-hierarchy.spec.js` (4 tests).
- `node --check` clean on `sw.js`, the new spec and the updated cache-pin specs.
- Full local gate: `npx playwright test tests/ --reporter=line` -> **132 passed / 0 failed**.
- Responsive probe at 390 x 844: header 54 px (subtitle hidden), status 91-164 px, scanner
  174-595 px (421 px tall), review 605-717 px, backup 727-855 px with all three 44 px buttons on
  one row, tabs 865-929 px, no overflow. The Scan Card dock sits inside the scanner bottom above the
  fixed nav top at 791 px.
- Responsive probe at 320 x 720: header 54 px, scanner 174-576 px (402 px tall), Scan Card one
  line above the fixed nav top at 667 px, 72 px shutter, backup buttons 44 px on one row, no
  overflow.
- Desktop 1280 x 900: subtitle visible, header 78 px, scanner 680 x 560 px (top 234 px), review ->
  backup -> tabs order kept, backup buttons remain 36 px on fine pointers, no overflow.
