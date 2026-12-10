# TASK 12.5 — One Fixed Bottom Nav, Retire the Quick-Action Bar

**Status:** implemented
**Depends on:** Task 12.4 (`docs/TASK-12.4-TAILWIND-REBUILD.md`)
**Touches:** `index.html` (quick bar deleted, nav rebuilt, active-state projection), `src/styles/tokens.css` (`.ch-bottomnav` replaces `.ch-actionbar`, compact body reservation), `sw.js` (cache v19), cache pins in five specs, `tests/phase12.task12.3.actionbar.spec.js` (retired), new `tests/phase12.task12.5.bottom-nav.spec.js`

---

## 1. Build prompt

A phone currently shows **two** navigation surfaces that do the same job:

| Surface | Items | Where it is |
| :--- | :--- | :--- |
| `.ch-actionbar` (`#clienthub-quick-actions`) | Capture / CRM / WhatsApp | `position: sticky` inside the lead card |
| `#clienthub-bottom-nav` | Capture / Leads / Voice | `position: static` at the very end of the document, **117 px tall**, three items stacked in one column |

The bottom nav is the one users expect from a mobile app, but it is structurally inert: it is
117 px tall, lives at y ≈ 1 760 of a 1 884 px page (only reachable by scrolling to the end), stacks
its three labels vertically because its grid has no columns, and its Voice button paints
`text-white` on the white page canvas — the label is invisible.

Task 12.3 made the quick bar usable, and Task 12.4 removed the classes that were silently dead.
The remaining structural problem is duplication. Decision (confirmed with the user): **keep one
fixed bottom navigation for the three panels plus Voice, and retire the quick-action bar.**

## 2. Design spec

### 2.1 Component API

| Class | Role |
| :--- | :--- |
| `.ch-bottomnav` | fixed bar, 4 equal columns, hairline top, safe-area padding, hidden ≥ 640 px |
| `.ch-bottomnav__item` | one 44 px target: flex column, centred label, neutral ink |
| `.ch-bottomnav__item--action` | the Voice action (not a tab: never `aria-current`) |
| `.ch-bottomnav__item--active` | visual alias of `[aria-current="page"]` |
| `.ch-bottomnav__label` | 13 px / 600 label, ellipsis instead of wrap |

New tokens (contract additions to `docs/TASK-12.1-SCAN-SCREEN-SPEC.md`):

| Token | Value | Why |
| :--- | :--- | :--- |
| `--ch-safe-bottom` | `env(safe-area-inset-bottom, 0px)` | iPhone home-indicator inset; 0 px elsewhere |
| `--ch-bottomnav-space` | `tap target + 2 × space-1 + 1px hairline + safe area` = **53 px + inset** | exact height the fixed bar steals from the viewport, reserved on `.ch-page` |

### 2.2 States and colours

| State | Fill | Ink | Contrast |
| :--- | :--- | :--- | :--- |
| Rest | transparent | `--ch-ink-3` `#6e6e73` | 4.68:1 on white |
| Hover | `--ch-surface-subtle` 5 % black | `--ch-ink` | — |
| Active (`aria-current="page"`) | `--ch-accent-tint` 6 % blue | `--ch-accent-ink` `#0066cc` | 5.57:1 on white |
| Focus-visible | — | — | 2 px `--ch-accent` ring, 2 px offset |

Flat rule preserved: the bar carries `box-shadow: var(--ch-shadow)` (`none`) and a single 1 px
hairline. No shadow, no blur, no gradient.

### 2.3 Geometry

```
┌───────────────────────────── 320 … 639 px ─────────────────────────────┐
│ 4 px padding + 44 px items + 4 px padding + safe-area inset            │
│ ┌──────────┬──────────┬──────────┬──────────┐                          │
│ │ Capture  │  Leads   │ WhatsApp │  Voice   │  ← 1fr each, 4 px gap     │
│ └──────────┴──────────┴──────────┴──────────┘                          │
└────────────────────────────────────────────────────────────────────────┘
```

- single row at 320 px: 320 − 2×4 (bar pad) − 3×4 (gaps) = 300 px / 4 = **75 px per item**;
  with 4 px inline padding the label box is 67 px, and `WhatsApp` measures **61 px** at
  13 px/600 — 6 px of headroom, so nothing is ellipsized at the narrowest supported width.
- `#clienthub-bottom-nav` is `fixed; inset-inline: 0; bottom: 0; z-index: 30`.
- ≥ 640 px the bar is `display: none` — mirrors `isCompactViewport` (`max-width: 639px`), the same
  breakpoint Task 12.3 used: above it every panel is stacked and `#workspace-tablist` is on screen.

### 2.4 Active state has one source of truth

Alpine already owns `activeTab`. The nav lives outside the `x-data` root, so it is a **projection**,
not a second state:

```js
// set on window before Alpine boots
window.clienthubSyncBottomNav = (tab) => { /* sets aria-current="page" on the match */ };

// inside the component
initApp() { …; this.$watch('activeTab', (tab) => window.clienthubSyncBottomNav(tab)); }
```

Clicking a nav item calls the existing `window.clienthubSetTab(tab)` → `scope.setActiveTab(tab)`.
Clicking a tab in `#workspace-tablist` also flips `activeTab`, and the watcher keeps the bar in sync.
No duplicate state, no MutationObserver, no polling.

## 3. Scope review

### In scope

1. Delete `#clienthub-quick-actions` and the whole `.ch-actionbar*` rule block from `tokens.css`.
2. Rebuild the nav markup: 4 items (Capture / Leads / WhatsApp / Voice), `data-ch-nav-tab` on the
   three tabs, `id="bottom-nav-whatsapp"`, `id="bottom-nav-voice"`; keep `#bottom-nav-capture` and
   `#bottom-nav-leads` (Task 10.8 clicks the latter).
3. `.ch-bottomnav` component + two tokens in `tokens.css`; move the focus-visible selector.
4. Reserve the bar height on compact viewports only (`.ch-page` padding-bottom).
5. Add the `activeTab` watcher and `window.clienthubSyncBottomNav`.
6. `sw.js` cache → `clienthub-v19-cache`; update the pins in 7.5.1, 10.7, 10.8, 10.9, 12.2, 12.4.
7. New spec `tests/phase12.task12.5.bottom-nav.spec.js`.

### Out of scope

- No change to `setActiveTab`, `isTabVisible`, the tablist, the three panels, or any field.
- No icons. The design system ships no icon set, and inventing four glyphs is a separate design task.
- No change to the Voice capture flow: the nav button still forwards a click to `#voice-capture-btn`.
- No activation of the deferred 12.6 (progress bar) or 12.7 (desktop spacing) items.
- `hubspot-tokens.css` (an unrelated, untracked experiment in the working tree at the time of this
  task) is not touched; its `index.html` link and the conflicting `sw.js` edit were parked under
  `C:\Users\LMTest\AppData\Local\Temp\opencode\parked-hubspot-2026-12-10` before this task started.

### Why retiring the bar is the right cut

Keeping both means two controls for the same three panels, 62 px of a 844 px viewport spent twice,
and **two** places to keep `aria-current` correct. The quick bar was a 12.3 workaround for the nav
being unusable; once the nav is fixed, the workaround is the defect.

## 4. Acceptance tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | No quick bar remains: no `#clienthub-quick-actions`, no `.ch-actionbar` rule, no `quick-*` ids | new spec |
| AC2 | Nav is `position: fixed`, full width, bottom-anchored at 390 px | new spec |
| AC3 | 4 items, each ≥ 44 px tall, single row, no clipping or sideways scroll at 320 / 360 / 390 / 639 px | new spec |
| AC4 | Nav is `display: none` at 640 / 768 / 1024 / 1440 px and nothing floats over content there | new spec |
| AC5 | Capture / Leads / WhatsApp switch the panel and move `aria-current="page"` | new spec |
| AC6 | The tablist also moves `aria-current` on the nav (single source of truth) | new spec |
| AC7 | Voice forwards exactly one click to `#voice-capture-btn` | new spec |
| AC8 | At scroll end on a phone the card clears the bar; a bottom control hit-tests to itself | new spec |
| AC9 | Cache is `clienthub-v19-cache`, `tokens.css` still precached | new spec + 5 pinning specs |
| AC10 | Full tracked suite green | `npx playwright test tests/` |

## 5. Verification commands

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"

node --check .\tests\phase12.task12.5.bottom-nav.spec.js
node --check .\sw.js

npx playwright test tests\phase12.task12.5.bottom-nav.spec.js --reporter=line
npx playwright test tests\ --reporter=line
npm run test:worker
```

Manual geometry probe (390 × 844, `isMobile`): bar top = 792, height = 52, four items 75 × 44,
`documentElement.scrollWidth === 390`, body `padding-bottom` = 52 px, and at scroll end
`#clienthub-lead-panel` bottom ≤ bar top.

## 6. Follow-ups this task created

| # | Task | Detail |
| :-- | :--- | :--- |
| 12.6 | Make the outreach progress bar real | Track has no height, fill has no colour (unmasked by 12.4). |
| 12.7 | Activate the intended desktop spacing | `max-w-4xl`, `sm:py-7`, tinted CRM/WhatsApp panels — deleted in 12.4 to stay neutral. |
| 12.8 | Give the bottom nav icons | Four 20 px glyphs would make it a standard mobile tab bar; needs its own icon set and review. |
| 12.9 | Optional haptics / scroll-to-top on re-tap | Standard tab-bar affordance, not required for this task. |

## 7. Verification results (2026-12-10)

| Check | Result |
| :--- | :--- |
| `node --check tests/phase12.task12.5.bottom-nav.spec.js` / `sw.js` | exit 0 |
| `npx playwright test tests/phase12.task12.5.bottom-nav.spec.js` | **9 passed** |
| `npx playwright test tests/` (tracked suite) | **93 passed** (2.1 m) — 91 before, −7 retired 12.3 tests, +9 new |
| `npm run test:worker` | **28 passed** |
| 320 px | bar `320 × 53` at y = 791, no sideways scroll, `WhatsApp` label 61 px in a 67 px box |
| 390 px | bar `390 × 53`, `position: fixed`, `display: grid`, body padding 53 px, zero `box-shadow` |
| 639 / 640 px | visible at 639, `display: none` and body padding 0 px at 640 |
| 700 / 1280 px | nav hidden, page ends with the cards, **no** sticky/fixed element in the document |
| Active state | one `aria-current="page"`; moves on nav click **and** on tab-list click |
| Voice | forwards exactly one click to `#voice-capture-btn`; never becomes current |
| Screenshot review | 320 / 390: single-row bar, fully legible labels, active tint; 1280: nav gone, no inert block |

### Defect caught during the task

The first build passed all nine tests while the 320 px screenshot showed `WhatsA…`. The clipping
check was reading the flex item's `scrollWidth`, but `text-overflow: ellipsis` lives on the inner
label, so the item itself never overflowed. The check now measures
`.ch-bottomnav__label` (`scrollWidth > clientWidth`), and the item's inline padding went from 8 px
to 4 px (`--ch-space-1`) so the 61 px label fits the 67 px box. Both were verified by re-running
the spec and re-reading the 320 px screenshot.

### Working-tree hazard

While this task ran, an external process rewrote `sw.js` three times (`v18` → `v9` → `v10`) and
briefly re-added a `hubspot-tokens.css` link to `index.html`. Per the user's decision the unrelated
edits were parked at
`C:\Users\LMTest\AppData\Local\Temp\opencode\parked-hubspot-2026-12-10` (both files plus
`hubspot-tokens.css` and `working-tree.patch`), the two tracked files were restored to `a2bc9bd`,
and the cache bump was re-applied. `sw.js` stayed at `clienthub-v19-cache` through the full suite
and the worker suite.
