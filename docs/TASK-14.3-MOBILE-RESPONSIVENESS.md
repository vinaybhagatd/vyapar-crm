# TASK 14.3 - Mobile Responsiveness Follow-up

**Status:** In Progress
**Depends on:** Task 14.1 / 14.2 (HubSpot scanner), Task 10.8 (workspace tabs), Task 12.5 (bottom nav)
**Scope:** Mobile touch targets in CRM and WhatsApp Outreach, compact tab density, and the 320 px
scanner dock. No backend, worker-protocol, new-dependency, or desktop-layout change.

---

## 1. Problem (from the 320 / 390 / 768 / 1280 responsive audit)

| # | Gap | Evidence at 320 / 390 px |
| :-- | :--- | :--- |
| P1 | Secondary CRM and WhatsApp controls are below the 44 px touch-target guideline. | CRM: Export CSV 75x42 / 83x26, Export JSON 82x42 / 91x26, Refresh List 55x32 / 62x16, Open Review Page 125x28, row actions WhatsApp / Request Review / Edit / Delete 26-42 px tall. WhatsApp: five template token chips 66-115 x 22, Open Next 99x28, Batch Open 101x30, Reset session text button, 13 px checkboxes. |
| P1 | The scanner remains above the workspace tabs outside Capture on phones. | `#ch-card-scanner` is 448 px tall at 320 px and 525 px at 390 px; switching to CRM or WhatsApp leaves it in flow, pushing the active panel down by roughly half a phone viewport. |
| P2 | "Scan Card" wraps to two lines in the 320 px dock. | `#scan-card-btn` is 72x56 with two line rects; the centre grid column only leaves 72 px per side inside the 264 px dock. |

## 2. Design decisions

### 2.1 Touch targets: `.ch-tap` and `.ch-check`

- Add two top-level component classes to `src/styles/tokens.css` (declared at column 0 so the Phase
  12.4 class scan resolves them):
  - `.ch-tap`: `display: inline-flex; align-items: center; justify-content: center;
    white-space: nowrap;`
  - `.ch-check`: `display: inline-flex; align-items: center; cursor: pointer;`
- Under `@media (max-width: 639px), (pointer: coarse)`:
  - `.ch-tap` gets `min-width: var(--ch-tap-target); min-height: var(--ch-tap-target);`
    (44 x 44).
  - `.ch-check` gets `min-height: var(--ch-tap-target); padding-block: 4px;` and its checkbox grows
    to 20 x 20 (`flex: none`). The whole label is the tap target.
- Apply `.ch-tap` to CRM header exports / refresh, Open Review Page, saved-lead row actions,
  Clear Filters, WhatsApp token chips, Open Next, Batch Open, Reset session.
- Add `flex-wrap` to the CRM header action row and saved-lead action row so the now non-shrinking
  44 px actions never force horizontal overflow at 320 px.
- Checkboxes: add `.ch-check` to both queue filter checkbox labels.

### 2.2 Compact tab density

- Add `x-show="!isCompactViewport || activeTab === 'capture'"` to `#ch-card-scanner`.
  The nested Alpine component inherits `isCompactViewport` and `activeTab` from
  `leadBindingApp()` (Alpine's data stack), so the scanner stays visible on Capture and on
  desktop (>= 640 px), while CRM / WhatsApp on a phone no longer reserve 448-525 px above the
  active panel. Scanner state is kept while hidden.

### 2.3 320 px dock

- Inside the existing `@media (max-width: 359px)` block:
  - `.ch-hs-dock`: gap `6px`, padding `10px 10px calc(10px + env(safe-area-inset-bottom, 0px))`.
  - `.ch-hs-dock__primary`: `padding-inline: 8px; font-size: 12px; white-space: nowrap;`.
- Keeps the 72 px shutter and 44 px minimum button height, gives each side column ~80 px, and
  renders "Scan Card" on one line.

### 2.4 Offline cache

- `src/styles/tokens.css` is precached and `index.html` is a core asset, so `sw.js` `CACHE_NAME`
  advances `clienthub-v27-cache` -> `clienthub-v28-cache`.
- Every existing spec pinning `clienthub-v27-cache` is updated in the same commit (10 specs);
  the new Task 14.3 spec also pins v28.

## 3. Scope review

### In scope

1. `index.html`: scanner `x-show`, `.ch-tap` / `.ch-check` classes, action-row `flex-wrap`.
2. `src/styles/tokens.css`: `.ch-tap`, `.ch-check`, mobile/coarse media rule, <= 359 px dock rule.
3. `sw.js`: cache v28.
4. Existing cache-literal test pins: v27 -> v28 in the 10 affected specs.
5. New `tests/phase14.task14.3.mobile-responsiveness.spec.js`.

### Out of scope

- No change to OCR, worker, IndexedDB, CRM/WhatsApp business logic, save/queue flows or host.
- No redesign of global status / review / backup panels (Task 10.8 keeps global feedback outside
  the panels on every compact tab).
- No change to desktop touch-target sizing (`.ch-btn` remains 36 px on fine pointers).
- No `<style>` in `index.html`, no new stylesheet, no external font/URL, no dependency.

## 4. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | No `<style>`, no external refs; all static markup classes resolve; cache `clienthub-v28-cache` pinned everywhere | Pass - 12.4 class scan and 14.3 static guard; 10 existing cache pins updated to v28 |
| AC2 | Compact CRM / WhatsApp hides `#ch-card-scanner`; Capture restores it; desktop keeps it visible on all tabs | Pass - verified at 320, 390 and 1280 px |
| AC3 | At 320 and 390 px, CRM and WhatsApp interactive controls are >= 44 px in both axes (checkbox rows >= 44 px with >= 18 px box); no horizontal overflow | Pass - 0 failing controls across seeded CRM and WhatsApp states; 20 px checkbox in 44 px label row |
| AC4 | At 320 px, "Scan Card" is one line, button is at least 44 px tall, 72 px shutter unchanged, dock does not overflow | Pass - 74 x 44 px button, single text rect, dock 264 px inside 320 px |
| AC5 | Existing scanner, tab, save, outreach and theme contracts still pass | Pass - full local gate 128 passed / 0 failed |
| AC6 | Full local gate green (`npx playwright test tests/ --reporter=line`) | Pass - 128 passed / 0 failed (2026-12-18) |

## 5. Verification

- New guard: `tests/phase14.task14.3.mobile-responsiveness.spec.js` (4 tests).
- `node --check` clean on `sw.js`, the new spec, and all 10 cache-pin specs.
- Full local gate: `npx playwright test tests/ --reporter=line` -> **128 passed / 0 failed**.
- Responsive probe: 320/390 px show 0 controls below 44 px on Capture, CRM and WhatsApp and
  `scrollWidth === innerWidth`; 768/1280 px keep the scanner on every tab with no overflow.
  Fine-pointer desktop controls retain their existing 36 px `.ch-btn` sizing by design.
