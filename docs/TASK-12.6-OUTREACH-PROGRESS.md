# TASK 12.6 — Make the Outreach Progress Bar Real

**Status:** implemented
**Depends on:** Task 12.5 (`docs/TASK-12.5-BOTTOM-NAV.md`)
**Touches:** `index.html` (progress markup, reset-button id, "Next:" label), `src/styles/tokens.css`
(`.ch-progress`), `crm-whatsapp-queue.js` (`excludeIds`), `sw.js` (cache v20), cache pins in eight
specs, new `tests/phase12.task12.6.outreach-progress.spec.js`

---

## 1. Build prompt

The WhatsApp outreach queue has carried a progress bar in its markup since Phase 7, but it renders as
nothing. Measured at 1280 px before this task:

| Part | Computed before |
| :--- | :--- |
| track `div` | `666 × 0 px`, `background-color: transparent`, no radius |
| fill `div` | `0 × 0 px`, `width: 0%`, `background-color: transparent` |
| accessible name/state | `aria-hidden="true"`, so screen readers get nothing from it |

The queue's *text* counter (`#queue-session-progress`) is correct and tested; the visual bar beside
it is a 0-px transparent div. Task 12.4 removed the four dead utilities (`h-1.5`, `bg-slate-200`,
`h-full`, `bg-emerald-600`) that were supposed to paint it, which is why it is now unambiguously
invisible instead of only mostly invisible.

Make the bar render from the design system, keep its geometry honest, and expose the value to
assistive technology. No change to the queue's *controls* — but the meter forced one behind-the-scenes
fix: the queue's own `excludeIds` option was passed and never read, so opened leads stayed in the
queue (§3.1).

## 2. Design spec

### 2.1 Component API

| Class | Role |
| :--- | :--- |
| `.ch-progress` | 6 px track: pill radius, 8 % black fill, `overflow: hidden`, flat |
| `.ch-progress__fill` | semantic success fill (`--ch-success-fg`), width set inline by Alpine |

New tokens (contract additions to `docs/TASK-12.1-SCAN-SCREEN-SPEC.md`):

| Token | Value | Why |
| :--- | :--- | :--- |
| `--ch-progress-height` | `6px` | the `h-1.5` the markup intended; thin enough to read as a meter, not a button |
| `--ch-progress-track` | `rgba(0, 0, 0, 0.08)` | 8 % black is visible on the white card and on the 5 % queue panel without a border |

### 2.2 Colour and contrast

| Pair | Ratio | Verdict |
| :--- | ---: | :--- |
| `--ch-success-fg` `#0a6b34` fill vs white card | 6.56:1 | pass (non-text, ≥ 3:1) |
| fill vs `--ch-progress-track` over white (`#ebebeb`) | 5.57:1 | pass |
| track vs white card | 1.16:1 | intentionally quiet; the fill carries the signal |

Green is the existing semantic "opened / success" colour, not a new palette entry. The track is a
neutral recess, so the bar does not compete with the primary action buttons beside it.

### 2.3 Geometry

```
WhatsApp Outreach Queue                         [3 opened this session · 5 left]
Ready to message: 5 · Next: Meera Nair
┌──────────────────────────────────────────────────────────────────────────────┐  ← 6 px
│██████████████████████████████████████                                        │     fill = 37.5 %
└──────────────────────────────────────────────────────────────────────────────┘
[ Filter… ] [ All Statuses ▾ ] [ ] Follow-up due today or earlier
```

- full width of the queue card, `height: 6px`, `border-radius: 1000px`;
- percentage comes from the existing `getOutreachProgressPercent()`:
  `round(opened / (opened + remaining) × 100)`, clamped to 0–100, `0` when the session is empty;
- the track stays visible at 0 % (an empty meter is information), the fill is `width: 0%`;
- width transitions in `--ch-duration` (120 ms) with `--ch-ease`, and is disabled under
  `prefers-reduced-motion: reduce` (the existing block gains one selector);
- flat rule: `box-shadow: none`, one flat fill, no gradient, no border.

### 2.4 Accessibility

`aria-hidden="true"` is wrong now that the bar is visible and meaningful. It becomes a real meter:

```html
<div id="outreach-progress" class="ch-progress" role="progressbar"
     aria-label="Outreach queue progress" aria-valuemin="0" aria-valuemax="100"
     :aria-valuenow="getOutreachProgressPercent()"
     :aria-valuetext="queuedContactedIds.length + ' of ' + (queuedContactedIds.length + outreachQueueState.eligibleCount) + ' opened'">
```

- `aria-valuenow` is the same number that drives the fill, so the two cannot drift;
- `aria-valuetext` spells the ratio ("1 of 2 opened") for screen readers that do not announce a
  bare percentage meaningfully;
- the adjacent text pill (`#queue-session-progress`) is unchanged and remains the primary readout.

## 3. Scope review

### In scope

1. Replace the two bare `div`s with `.ch-progress` / `.ch-progress__fill`, bound to
   `getOutreachProgressPercent()`.
2. Remove `aria-hidden`, add `role="progressbar"` plus the three ARIA value attributes and the
   `aria-valuetext` binding.
3. `.ch-progress` tokens + component rules in `tokens.css`; reduced-motion selector.
4. Add `id="reset-outreach-session-btn"` to the existing reset button so the reset path is
   testable (no style or behaviour change).
5. Honour `criteria.excludeIds` in `buildOutreachQueueItems` (`crm-whatsapp-queue.js`). Without
   it the bar cannot reach 100 % and "Open Next" reopens the same lead — see §3.1.
6. `sw.js` cache → `clienthub-v20-cache`; update the pins in 7.5.1, 10.7, 10.8, 10.9, 12.2, 12.4,
   12.5.
7. New spec `tests/phase12.task12.6.outreach-progress.spec.js`.

### Out of scope

- No change to `getOutreachProgressPercent()`'s formula, to `openNextQueuedLead()` /
  `batchOpenQueuedLeads()`, to `queuedContactedIds`, or to the session counter text.
- No restyle of the WhatsApp panel, its emerald buttons or its tinted card — that is 12.7.
- No persistence of progress across reloads (Phase 7 documents it as per-session).
- No change to the bar's position in the queue card or to `space-y-2.5` rhythm.

### 3.1 The queue bug the bar exposed

`outreachQueueState` has always passed `excludeIds: this.queuedContactedIds` into
`buildOutreachQueueItems`, but `matchesCriteria` never read it. Two user-visible consequences:

- **"Open Next" reopens the same lead.** `items[0]` never changes, so the second click targets the
  first lead again; `queuedContactedIds` does not grow, and the counter stays at
  "1 opened this session".
- **The meter can never complete.** `eligible` keeps counting leads that were already opened, so
  `opened / (opened + eligible)` falls instead of rising and tops out below 100 %.

With "Mark NEW leads as CONTACTED" on and a `NEW` status filter the mark-and-refresh path hides the
bug, because the opened lead leaves the filtered set for another reason. With the default `ALL`
filter it is plainly visible, which is how this task's 100 % test found it.

The fix is six lines in `matchesCriteria`: normalise `excludeIds` to an array of strings and reject
an entry whose `ID` matches. No caller changes, no new API, no behaviour change for callers that do
not pass the option (Phase 6.7 passes none and still sees both leads).

### 3.2 Why `opened / (opened + eligible)` is the right denominator

With 3.1 fixed, `outreachQueueState` really does exclude leads opened this session, whether or not
auto-mark is on. `opened + eligible` is therefore the size of the session exactly once, and the bar
cannot drift from the "N opened · M left" pill beside it. Reset empties `queuedContactedIds`, which
restores every lead to the queue and returns the meter to 0 %.

The one honest caveat: the queue is filter-aware (`queueSearchQuery`, `queueStatusFilter`,
`queueDueTodayOnly`), so the denominator is **the current filtered queue**, not every saved lead.
The bar describes what the queue card is showing, which is consistent with the counter and the
"Ready to message" line above it.

## 4. Acceptance tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | Markup uses the component, exposes `role="progressbar"`, and no longer hides the bar | new spec |
| AC2 | Track is 6 px tall, full card width, pill radius, flat, visible at 0 % | new spec (390 + 1280) |
| AC3 | Fill starts at `0%` / `aria-valuenow="0"` with an empty queue | new spec |
| AC4 | One opened of two eligible → fill is 50 % of the track and `aria-valuenow="50"` | new spec |
| AC5 | Two opened of two → 100 %, fill width equals the track | new spec |
| AC6 | Resetting the session returns the fill to 0 % | new spec |
| AC7 | Fill uses `--ch-success-fg`, track uses `--ch-progress-track`, no shadow or gradient | new spec |
| AC8 | Opened leads leave the queue (`excludeIds`), so "Open Next" advances and the counter reaches "2 opened · 0 left" | new spec |
| AC9 | Cache is `clienthub-v20-cache`; `tokens.css` and `crm-whatsapp-queue.js` still precached | new spec + 7 pinning specs |
| AC10 | Existing progress-counter and queue behaviour still passes | `tests/phase7.task7.1`, `tests/phase6.task6.7` |
| AC11 | Full tracked suite green | `npx playwright test tests/` |

## 5. Verification commands

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"

node --check .\tests\phase12.task12.6.outreach-progress.spec.js
node --check .\sw.js
node --check .\crm-whatsapp-queue.js

npx playwright test tests\phase12.task12.6.outreach-progress.spec.js --reporter=line
npx playwright test tests\phase7.task7.1.whatsapp-ui-outreach.spec.js --reporter=line
npx playwright test tests\phase6.task6.7.crm-whatsapp-link-queue.spec.js --reporter=line
npx playwright test tests\ --reporter=line
npm run test:worker
```

## 6. Follow-ups this task created

| # | Task | Detail |
| :-- | :--- | :--- |
| 12.7 | Activate the intended desktop spacing | `max-w-4xl`, `sm:py-7`, tinted CRM/WhatsApp panels — still deferred from 12.4. |
| 12.8 | Give the bottom nav icons | Four 20 px glyphs; needs an icon set and a design review. |

## 7. Verification results (2026-12-10)

| Check | Result |
| :--- | :--- |
| `node --check` on `crm-whatsapp-queue.js` / `sw.js` / new spec | exit 0 |
| `npx playwright test tests/phase12.task12.6.outreach-progress.spec.js` | **5 passed** |
| `npx playwright test tests/` (tracked suite) | **98 passed** (2.0 m) — 93 before, +5 new |
| `npm run test:worker` | **28 passed** |
| 390 px, empty | track `256 x 6`, radius `1000px`, `rgba(0,0,0,0.08)`, fill `0 px`, `aria-valuenow="0"` |
| 390 px, 1 of 2 | fill `128 px` (exactly half), `#0a6b34`, `aria-valuetext="1 of 2 opened"`, pill "1 opened · 1 left" |
| 1280 px, 2 of 2 | track `666 x 6`, fill `666 px`, `aria-valuenow="100"`, pill "2 opened · 0 left" |
| Reset | fill returns to `0 px`, queue back to 2 eligible, pill "0 opened this session" |
| Flat rule | `box-shadow: none`, `background-image: none`, no border on either part |
| Reduced motion | `.ch-progress__fill` gains `transition: none` in the existing media block |
| `vendor/tailwind.css` | rebuild is a no-op: `13 761 B` before and after |
| Cache | `clienthub-v20-cache`; `tokens.css` and `crm-whatsapp-queue.js` both precached |
| Screenshots | reviewed at 390 and 1280 px, empty / half / full |

### What the task actually uncovered

Two defects sat behind the invisible bar, and both showed up only because the meter was made real:

1. **`excludeIds` was never honoured** (`§3.1`). "Open Next" reopened the same lead, the counter
   froze at "1 opened this session", and the meter could not pass 50 % of a two-lead queue. Fixed in
   `matchesCriteria`; pinned by the "drops leads already opened this session" test and by the
   100 % test asserting "2 opened · 0 left".
2. **The "Next:" label was always empty.** The template read `items[0].Name`, but queue items carry
   lowercase `name` / `business` / `id`, so the header rendered a dangling
   "Ready to message: 1 · Next:". Visible only in the screenshots; fixed in the same block and
   pinned via `#queue-next-lead`.

The 120 ms width transition also made a naive measurement flaky: the first 100 % run read
`599.5 px` of a `666 px` track. The spec now polls until the fill width stops changing
(`settledBarState`), so it asserts geometry rather than paint timing.
