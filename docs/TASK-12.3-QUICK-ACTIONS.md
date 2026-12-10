# TASK 12.3 — Quick-Action Bar Overlay

**Status:** implemented
**Depends on:** Task 12.2 (`docs/TASK-12.2-CAPTURE-TOKENS.md`)
**Touches:** `src/styles/tokens.css` (one media query), `index.html` (region N ids + label), new `tests/phase12.task12.3.actionbar.spec.js`, docs

---

## 1. Build prompt

Region N (`.ch-actionbar`) is `position: sticky; bottom: 8px` inside `#clienthub-lead-panel`, so it
floats over the form while scrolling at **every** width. Above the app's compact breakpoint all three
tab panels are stacked and visible, so the bar duplicates navigation that is already on screen. Hide
it there; keep it where it does real work — a phone, where only one panel is shown at a time.

## 2. What the measurement actually showed

Two wrong assumptions were corrected before writing code.

**Wrong #1 — "hide it at 1024 px".** `index.html` uses a single breakpoint:

```js
isCompactViewport = window.matchMedia('(max-width: 639px)').matches;
isTabVisible(tab) { return !this.isCompactViewport || this.activeTab === tab; }
```

So every panel is visible from 640 px up, not from 1024 px. Hiding the bar at 1024 px would leave
640–1023 px with a redundant overlay. The media query is therefore `min-width: 640px`, matching the
JS exactly.

**Wrong #2 — "the bar competes with the fixed bottom nav".** `#clienthub-bottom-nav` is marked
`fixed bottom-0 inset-x-0 z-30 …` but computes to `position: static` at both 1280 px and 390 px:

```
1280x900  bar position=sticky  nav position=static  body padding-bottom=0px
 390x844  bar position=sticky  nav position=static  body padding-bottom=0px
```

`vendor/tailwind.css` is the prebuilt 16 KB artefact and simply does not contain `fixed`, `pb-24`,
`hidden`, `sticky`, `z-30`, `shadow-md`, `backdrop-blur` or `hover:` variants. Only ~130 utilities
are present. So the "mobile bottom nav" is an in-flow block at the end of the document, and `body`'s
`pb-24` does nothing.

Consequence for this task: there is no stacking conflict to resolve, and the phantom classes on the
nav are **left alone** — making the nav really `fixed` would change the mobile layout and belongs in
its own task (see §6).

## 3. Scope review

### In scope

1. `tokens.css`: `@media (min-width: 640px) { .ch-actionbar { display: none; } }` and an honest
   comment on `.ch-actionbar` explaining the sticky/omit rule.
2. `index.html`: give region N an id and an accessible group label, and give its buttons ids so
   behaviour can be asserted instead of sniffed by text:
   `#clienthub-quick-actions`, `#quick-capture`, `#quick-crm`, `#quick-whatsapp`.
3. **The bar becomes navigation-only.** It is the tab list's stand-in for a phone, so it now holds
   exactly the three tab shortcuts laid out as an equal-width segmented control. The duplicated
   `Export CSV` shortcut is removed — `#export-csv-btn` (CRM panel) and `#reminder-export-csv-btn`
   (backup banner) still reach the same `exportLeads('csv')` action, and the spec asserts both.
4. New spec `tests/phase12.task12.3.actionbar.spec.js`.

### Out of scope (explicitly)

- **No** change to `#clienthub-bottom-nav`. Its classes are wrong but harmless today; "fixing"
  `fixed` without also making `pb-24` real would make it cover the page permanently.
- **No** rebuild of `vendor/tailwind.css` (Task 12.4).
- No change to the tab list, the panel set, `setActiveTab`, or any Alpine state.
- No change to region A–M.

### Why hiding is better than reserving space

A sticky element is in flow, so it reserves space **only** at the end of the panel. Mid-scroll it
always covers content — no `padding-bottom` can fix that. The only two options are "stop it floating"
or "stop showing it where it is redundant". The second keeps the affordance on the phone, where the
tab list has scrolled away and only one panel is mounted.

## 4. Acceptance tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | `tokens.css` contains the 640 px hide rule | grep + `node --check` on the spec |
| AC2 | At 1280/1024/700/640 px the bar computes `display: none` | new spec |
| AC3 | At 639/390 px it computes `display: flex` and `position: sticky` | new spec |
| AC4 | Desktop: nothing floats over the form (no sticky element at the viewport bottom) | new spec |
| AC5 | Phone: `#quick-crm` switches the workspace to CRM and back | new spec |
| AC6 | Phone: bar buttons keep 44 px tap targets | new spec |
| AC7 | At rest the bar does not cover the last field / OCR preview | new spec |
| AC8 | Ids stay unique; capture flow still saves | new spec + 10.8 + 5.x |
| AC9 | No `box-shadow` introduced anywhere | phase12.2 spec |
| AC10 | Bar stays one 62 px row at 320 / 360 / 390 / 639 px, no sideways scroll | new spec |
| AC11 | `Export CSV` still reachable from the CRM panel and the backup banner | new spec |

## 5. Defects this task's own tests found

| # | Symptom | Cause | Fix |
| :-- | :--- | :--- | :--- |
| 1 | Bar buttons were **36 px**, not 44, on a 639 px viewport | `--ch-btn-height` is 36 px and the 44 px bump lives behind `@media (pointer: coarse)`; a narrow *fine-pointer* window kept 36 px | `.ch-actionbar .ch-btn { min-height: var(--ch-btn-height-touch) }` — the bar only exists on compact viewports, so it is always a touch surface |
| 2 | Page scrolled sideways at 320 px (`scrollWidth` 385 vs 320) and the bar clipped its own content at 390 px | four text buttons could not fit in 246 px of inner width | bar and group `flex-wrap`, plus defect 3 |
| 3 | With wrapping the bar grew to **110 px** on a 390 px phone | `Export CSV` alone needed 86 px and did not fit beside 203 px of shortcuts | bar reduced to the three tab shortcuts (scope item 3): one 62 px row at 320–639 px |
| 4 | Shortcuts sat left-aligned with dead space on the right | natural widths with `justify-content: space-between` | group + buttons `flex-grow` → equal thirds, `flex-shrink: 0` so a label can never clip |

## 6. Verification commands

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"
node --check .\tests\phase12.task12.3.actionbar.spec.js
npx playwright test tests\phase12.task12.3.actionbar.spec.js --reporter=line
npx playwright test --reporter=line
```

## 7. Follow-ups this task discovered

| # | Finding | Why deferred |
| :-- | :--- | :--- |
| 12.5 | `#clienthub-bottom-nav` carries `fixed` / `z-30` / `backdrop-blur` / `bg-white/95` and `body` carries `pb-24`, none of which exist in the vendored sheet, so the nav renders as an in-flow block at the document end. Either those utilities must be built for real or the nav must be restyled with `.ch-*`. It also duplicates the three tab shortcuts the quick bar now provides. | A real `fixed` nav changes mobile layout end to end (safe-area insets, panel padding, the sticky bar's `bottom` offset) and it needs a decision on whether both nav affordances should survive. |
| 12.4 | `vendor/tailwind.css` is missing utilities the markup references (`fixed`, `sticky`, `hidden`, `pb-24`, `shadow-md`, `z-*`, `backdrop-blur`, `hover:`), so dead classes keep accumulating. | **Done** — see `docs/TASK-12.4-TAILWIND-REBUILD.md`. The artefact is regenerated from `src/styles/tailwind.input.css`, the dead classes are gone, and the sheet now resolves every class in the markup. |

## 8. Verification results (2026-12-09)

| Check | Result |
| :--- | :--- |
| `node --check tests/phase12.task12.3.actionbar.spec.js` | exit 0 |
| `npx playwright test tests/phase12.task12.3.actionbar.spec.js` | **7 passed** |
| `npx playwright test` (full suite) | **85 passed** |
| Bar display at 1440 / 1024 / 700 / 640 px | `none`, zero box height |
| Bar display at 639 / 390 px | `flex`, `position: sticky`, all buttons 44 px |
| Floating (`sticky`/`fixed`) elements on desktop | **none** |
| Phone 320 / 390 px | `scrollWidth == clientWidth`, bar 62 px, no clipped labels |
| Screenshot review | desktop: bar gone, form flows freely; phone: one-row segmented control pinned above the panel edge |
