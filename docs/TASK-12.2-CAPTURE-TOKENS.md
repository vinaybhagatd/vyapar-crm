# TASK 12.2 — Capture Panel Consumes Tokens

**Status:** implemented
**Depends on:** Task 12.1 (`docs/TASK-12.1-SCAN-SCREEN-SPEC.md`, `src/styles/tokens.css`, `tailwind.config.js`)
**Touches:** `index.html` (regions A–M), `src/styles/tokens.css` (5 new component classes), `sw.js` (precache + cache bump), two assertions in `tests/phase10.task10.7…` / `…10.8…`, new `tests/phase12.task12.2.capture-tokens.spec.js`

---

## 1. Build prompt

Wire the Task 12.1 token system into the live capture screen: link `src/styles/tokens.css`,
replace the capture panel's ad-hoc `slate` / `amber` / `emerald` / `sky` / `rose` classes with
`.ch-*` component classes, keep every element id, Alpine binding, ARIA attribute and touch
target intact, and prove it with a dedicated Playwright spec.

## 2. Scope review

### In scope

1. `<link rel="stylesheet" href="src/styles/tokens.css" />` after the vendored Tailwind sheet.
2. Regions A–M of `index.html` restyled with `.ch-*` (see 12.1 §4).
3. Five component classes added to `tokens.css` that the markup needs but 12.1 did not define:
   `.ch-page`, `.ch-header` (+ `__title`, `__subtitle`), `.ch-pill--on-dark`,
   `.ch-help--success` / `.ch-help--info`, `.ch-hairline-b` / `.ch-hairline-t`.
4. **Region N — sticky action bar** (discovered during implementation, added to 12.1 §2):
   new `.ch-actionbar` / `.ch-actionbar__group`, `shadow-md` removed, hardcoded
   `bg-slate-900` / `bg-slate-100` / `bg-emerald-600` replaced by `activeTab`-bound
   `ch-btn--primary` / `ch-btn--secondary`.
5. `.ch-pill` no longer force-uppercases: the data pills ("Leads: 0") read sentence case as
   measured, and the status chip opts in with `.ch-pill--uppercase`. The redundant
   `text-transform: none` overrides were removed from the state variants.
6. `.ch-field` no longer sets `appearance: none`, so native `<select>` keeps its arrow.
7. `sw.js`: precache `./src/styles/tokens.css`, bump `CACHE_NAME` to `clienthub-v17-cache`.
8. New spec `tests/phase12.task12.2.capture-tokens.spec.js`.
9. Update the four existing assertions that pin `clienthub-v16-cache` to the new name.

### Out of scope

- `tailwind.config.js` utilities are **not** used in markup: `vendor/tailwind.css` is a
  prebuilt artefact, so any utility added only in the config would silently do nothing.
  Styling therefore flows exclusively through `.ch-*` classes and utilities that already
  exist in the vendored sheet.
- No rebuild of `vendor/tailwind.css`.
- Leads / CRM and WhatsApp panels keep their current classes (only the shared shell changes).
- No behaviour, id, or Alpine-state changes.

### Constraint discovered during scoping

`tests/phase10.task10.7.subpath-portability.spec.js:135` asserts the header computes to
`rgb(15, 23, 42)` with a white `h1`. That is the existing canary for "vendor Tailwind loaded".
`.ch-header` uses `--ch-surface-sunken` = `#0f172a` = `rgb(15, 23, 42)`, so the canary now also
proves `tokens.css` loaded. If the stylesheet fails to load the header goes transparent and
that test fails — acceptable, and better than shipping an unstyled fallback.

## 3. Acceptance tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | `tokens.css` is linked after `vendor/tailwind.css`, deployment-relative | grep head |
| AC2 | `tokens.css` is precached and `CACHE_NAME` bumped | grep `sw.js` |
| AC3 | Capture surface has zero `box-shadow` | new spec: `getComputedStyle` on `.ch-*` |
| AC4 | Tap targets ≥ 44 px on a phone viewport | new spec: buttons/tabs/fields |
| AC5 | Header computes `rgb(15,23,42)` + white `h1` | existing 10.7 test |
| AC6 | `#ocr-pick-image-btn` → `#save-lead-btn` still saves | new spec + 5.x smoke |
| AC7 | Workspace tab contract intact | existing 10.8 test |
| AC8 | No `bg-*` / `text-*` / `border-*` colour utility left in regions A–M | grep the capture slice |
| AC9 | Tab panels, ids, and Alpine bindings unchanged | markup diff review |
| AC10 | Offline: page boots with SW served assets | 10.7 subpath boot test |

## 4. Playwright spec

`tests/phase12.task12.2.capture-tokens.spec.js`

1. **stylesheets** — head order, relative paths, tokens.css precached, `v17-cache`.
2. **flat surfaces** — every `.ch-card`, `.ch-panel`, `.ch-btn`, `.ch-field`, `.ch-code`,
   `.ch-pill` reports `box-shadow: none`.
3. **tap targets** — phone viewport 390×844: `#ocr-pick-image-btn`, `#save-lead-btn`,
   `#reset-lead-btn`, `#tab-capture/crm/whatsapp`, `#lead-name` all ≥ 44 px tall.
4. **token adoption** — computed values match the token set: primary button `#0066cc`,
   pill radius `1000px`, field radius `10px`, code block `#0f172a`.
5. **no palette leftovers** — no `rgb(248, 250, 252)` / `rgb(241, 245, 249)` (slate-50/100)
   background on capture-panel descendants.
6. **happy path** — click `#ocr-pick-image-btn` (file chooser set), run the fixture image,
   assert fields populate, click `#save-lead-btn`, assert `#save-notice` and IndexedDB row.

## 5. Verification commands

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"
node --check .\tailwind.config.js
npx playwright test tests/phase12.task12.2.capture-tokens.spec.js --reporter=line
npx playwright test tests/phase10.task10.7.subpath-portability.spec.js tests/phase10.task10.8.workspace-tabs.spec.js --reporter=line
```

## 6. Verification results (2026-12-09)

| Suite | Result |
| :--- | :--- |
| `phase12.task12.2.capture-tokens.spec.js` (new, 5 tests) | **5 passed** |
| `phase7.task7.5.1.header-modernization.spec.js` | **2 passed** |
| `phase5.mvp.ocr-autofill-smoke.spec.js` | **1 passed** |
| `phase10.task10.8.workspace-tabs.spec.js` | **4 passed** |
| `phase10.task10.7.subpath-portability.spec.js` | **2 passed** |
| `phase10.task10.9.ocr-init-budgets.spec.js` | **4 passed** |
| `phase10.voice-pause-and-reset.spec.js` | **1 passed** |
| `phase10.task10.1.ocr-model-wiring.spec.js` | **4 passed** (incl. file-input → worker → form) |
| `phase10.task10.6.pages-lfs-deploy.spec.js` | **2 passed** |
| `phase10.task10.5.ocr-accuracy-breadth.spec.js` | **6 passed** (incl. conditioning wired into offline cache) |
| `npm run test:worker` (5.2.5–5.2.9) | **28 passed** |
| **full suite: `npx playwright test` (78 tests)** | **78 passed** (1.6 min) |

`node --check` clean on `tailwind.config.js`, `sw.js`, and the new spec.

### Contrast re-check for the new component classes

Computed against the real composites (alpha tokens flattened onto their parent surface):

| Pair | Where | Ratio | AA |
| :--- | :--- | :--- | :--- |
| `--ch-accent-ink` on `--ch-accent-tint` | Voice Capture idle | 5.15:1 | pass |
| `--ch-accent-ink` on `--ch-accent-tint-hover` | Voice Capture hover | 4.77:1 | pass |
| `--ch-ink-invert-dim` on `--ch-surface-sunken` | header subtitle | 9.60:1 | pass |
| `--ch-success-border` on `--ch-invert-border` over sunken | "Offline Ready" pill | 8.73:1 | pass |
| `--ch-ink-code` on `--ch-surface-sunken` | `#ocr-text` | 14.57:1 | pass |
| `--ch-warning-fg` on `--ch-warning-bg` | backup banner | 6.80:1 | pass |
| `--ch-success-fg` on `--ch-success-bg` | review summary | 5.90:1 | pass |
| `--ch-info-fg` on `--ch-info-bg` | dedup feedback | 7.71:1 | pass |
| `--ch-danger-fg` on `--ch-surface` | `#error-message` | 7.80:1 | pass |

The subpath test is the important one here: it boots the app from `/vyapar-crm/` and fails on
any 4xx asset response, so it proves `src/styles/tokens.css` resolves from a deployment
subpath — not just from the repo root.

### Defects this task's own tests caught

1. **Region N missed by 12.1's inventory** — the sticky action bar lives inside
   `#clienthub-lead-panel` after the tab panels. The palette test flagged
   `#clienthub-lead-panel>BUTTON rgb(241,245,249)`; fixed by tokenising the bar.
2. **Over-broad test scope** — the first palette test walked the whole lead panel, which also
   contains the out-of-scope CRM and WhatsApp panels. The test now skips those two subtrees
   explicitly, so it still guards the shell without failing on untouched panels.

### Known, deliberately unfixed

- The sticky action bar overlays form fields while scrolling (pre-existing; more visible now
  that the bar is opaque). Fixing it changes layout, so it is Task 12.3.
- `vendor/tailwind.css` is untouched; the Tailwind config utilities are available for the next
  rebuild but no markup depends on them.

## 7. Recommended next task

**Task 12.3 — Sticky action bar overlay** → **done**, see `docs/TASK-12.3-QUICK-ACTIONS.md`.
The bar is hidden above the app's real 640 px breakpoint and reduced to the three tab
shortcuts, so it no longer floats over the form.

Then **Task 12.4 — rebuild `vendor/tailwind.css`** → **done**, see
`docs/TASK-12.4-TAILWIND-REBUILD.md`. The sheet is regenerated from
`src/styles/tailwind.input.css` (13.8 KB, was 16.2 KB), renders byte-identically at 320/390/700/1280 px,
and `tests/phase12.task12.4.tailwind-build.spec.js` now fails if any class in the markup stops
resolving.

Next: **Task 12.5 - one fixed bottom nav** → **done**, see
`docs/TASK-12.5-BOTTOM-NAV.md`. The quick bar is retired, the nav is a fixed 4-item
`.ch-bottomnav` below 640 px, and `tests/phase12.task12.5.bottom-nav.spec.js` guards it.

Then **Task 12.6 - the outreach progress meter** → **done**, see
`docs/TASK-12.6-OUTREACH-PROGRESS.md`. The 0 px transparent divs are now a 6 px
`.ch-progress` track with a `--ch-success-fg` fill and real `progressbar` semantics; the queue
also drops leads opened this session, so the meter completes instead of stalling.

Remaining from the 12.4 audit: **Task 12.7 - activate the intended desktop spacing**
(`max-w-4xl`, `sm:py-7`, tinted CRM/WhatsApp panels) and **Task 12.8 - nav icons**.

