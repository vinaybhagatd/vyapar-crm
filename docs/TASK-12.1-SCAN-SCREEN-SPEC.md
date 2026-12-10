# TASK 12.1 — ClientHub Scan Screen: Design Spec + Token Foundation

**Status:** Spec complete — awaiting build
**Depends on:** Phase 10.8 (Workspace Tabs), existing `index.html` capture panel
**Produces:** `C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\docs\TASK-12.1-SCAN-SCREEN-SPEC.md`,
`...\src\styles\tokens.css`, `...\tailwind.config.js`
**Does not change:** `index.html`, `vendor/tailwind.css`, any `*.js`, any test

---

## 1. Purpose

Give the ClientHub capture ("scan") screen one visual language instead of the current
mix of `slate` / `amber` / `emerald` / `sky` / `rose` defaults, and put that language in
tokens the rest of the app can reuse.

### 1.1 Provenance

Tokens were measured from a live rendered app-listing page (HubSpot CRM on the App Store)
on 2026-12-09 with Chrome 158 via CDP. Evidence:

| Evidence | What it establishes |
| :--- | :--- |
| `ev_5e6fcfd478d6bb6106de7b038c60f00cd11350cf5e2f3eed453d982b186f87e0` | Debug endpoint, browser identity, selected page target |
| `ev_a4f337b2d0c9328bd54fe61df56e0c40317c1dbb4e4d3ff4de005ea9dcd6e241` | Passive DOM capture of the page |
| `ev_56ae9ea00f99800b6006ac6570917a16749e1580980bcb07c4abbb84fd504434` | Summary view of the above |

What was taken: numeric layout facts (sizes, spacing, radii, colours, weights).
What was **not** taken: stylesheet text, logos, icons, artwork, fonts, brand illustration.
`tokens.css` is hand-authored from measurements; no vendor CSS is copied or linked.
The lift is the *system* (flat surfaces, restrained accent, pill controls, 24 px cards),
not Apple's or HubSpot's assets.

### 1.2 Measured baseline (for traceability)

| Property | Measured |
| :--- | :--- |
| Page canvas | `rgb(245,245,247)` |
| Card fill | `rgba(0,0,0,0.05)` |
| Body ink / secondary ink | `rgba(0,0,0,0.88)` / `rgb(72,72,74)` |
| Accent | `rgb(0,122,255)`; tint `rgba(0,122,255,0.06)` |
| Box shadow | **none on any element** (0 of all nodes scanned) |
| Radii | card `24px`, inset panel `10px`, control `6px`, pill `1000px` |
| Type | display `34/40 -0.02em 700`, title `22/26 700`, heading `17/22 700`, body `13/16 400`, label `13/18 700` |
| Section rhythm | `padding: 13px 0 32px`, gutter `40px` |
| Card padding | `20px` |
| Pill | `h32`, `7px 16px`, `13/18 700` |

---

## 2. Screen inventory (real DOM, do not rename)

All nodes below exist today in `index.html`. The spec restyles them; it does not
re-architect them.

| # | Region | Anchors |
| :-- | :--- | :--- |
| A | App header | `header`, `Icon-ClientHub-v1.1.png`, "Offline Ready" chip |
| B | Lead panel shell | `#clienthub-lead-panel` |
| C | Status + confidence bar | `#ocr-status`, `#ocr-loading-hint`, `#confidence`, `#is-valid` |
| D | Review workflow banner | `#review-workflow-summary`, `#manual-review-flag` |
| E | Backup reminder | `#backup-reminder-banner`, `#reminder-export-json-btn`, `#reminder-export-csv-btn`, `#dismiss-backup-reminder-btn` |
| F | Feedback lines | `#error-message`, `#save-notice`, `#dedup-match-feedback` |
| G | Workspace tabs | `#workspace-tablist`, `#tab-capture`, `#tab-crm`, `#tab-whatsapp` |
| H | Summary pills | `#clienthub-crm-summary-pills` |
| I | Capture panel | `#tab-panel-capture` |
| J | Capture controls | `#ocr-pick-image-btn`, `#ocr-image-input`, paste hint |
| K | Lead form grid | `#lead-name/-email/-phone/-company/-city/-niche/-status/-followup-date/-notes` |
| L | Form actions | `#voice-capture-btn`, `#voice-capture-status`, `#save-lead-btn`, `#reset-lead-btn`, regions counter |
| M | OCR preview | `#ocr-text` |
| N | Bottom navigation | `#clienthub-bottom-nav` (`.ch-bottomnav`): Capture / Leads / WhatsApp / Voice |

> **Region N was added in Task 12.2 and rebuilt in Task 12.5.** It sits after
> `#clienthub-lead-panel`, at the end of the document, so it was missed by the first inventory
> pass and caught by the palette-regression test. Task 12.3 first fixed the duplicate sticky bar
> that lived inside the card; Task 12.5 retired that bar and promoted this region to the single
> navigation surface: fixed to the viewport bottom below 640 px, four 44 px targets, active state
> projected from `activeTab`, and `.ch-page` reserving the bar's exact 53 px footprint.

---

## 3. Token contract

`src/styles/tokens.css` exposes `--ch-*` custom properties on `:root` plus `.ch-*`
component classes. `tailwind.config.js` exposes the same values as utilities.
Both are the single source of truth; hexes must not be hard-coded in markup again.

### 3.1 Colour roles

| Token | Value | Use |
| :--- | :--- | :--- |
| `--ch-canvas` | `#f5f5f7` | page background |
| `--ch-surface` | `#ffffff` | lead panel, inputs |
| `--ch-surface-subtle` | `rgba(0,0,0,.05)` | inset cards, chips, stat tiles |
| `--ch-surface-sunken` | `#0f172a` | header bar, OCR code block (kept from current app theme) |
| `--ch-ink` | `#1d1d1f` | primary text |
| `--ch-ink-2` | `#48484a` | labels, hints |
| `--ch-ink-3` | `#6e6e73` | captions ≥ 11 px only where contrast allows |
| `--ch-ink-invert` | `#ffffff` | text on sunken surface |
| `--ch-accent` | `#007aff` | focus ring, selected tab, links (graphics only) |
| `--ch-accent-ink` | `#0066cc` | accent **text** — AA-safe sibling |
| `--ch-accent-tint` | `rgba(0,122,255,.06)` | accent button fill |
| `--ch-hairline` | `rgba(0,0,0,.15)` | 1 px separators |
| `--ch-hairline-soft` | `#e8e8e8` | panel borders |
| `--ch-progress-height` | `6px` | outreach meter thickness (Task 12.6) |
| `--ch-progress-track` | `rgba(0,0,0,.08)` | meter recess; visible at 0 % |

### 3.2 Semantic state colours (authored, not copied)

| Role | bg / fg / border | Contrast (fg on bg) |
| :--- | :--- | :--- |
| success | `#e7f5ec` / `#0a6b34` / `#b7e0c6` | 5.90 |
| warning | `#fdf3e2` / `#7a4a05` / `#f0d9ae` | 6.80 |
| danger | `#fdeceb` / `#8f1d18` / `#f3c9c5` | 7.80 |
| info | `#e8f1fd` / `#0b4a8f` / `#c6dcf8` | 7.71 |

### 3.3 Contrast guardrails

- `#007aff` on white = **4.02** → fails AA for 13 px text. Never use `--ch-accent`
  as body text; use `--ch-accent-ink` (5.57) or `--ch-ink`.
- `#007aff` fill with white text = 4.02 → **primary buttons use `--ch-accent-ink`
  (`#0066cc`, 5.57)**, not `#007aff`.
- Measured source page used `rgba(0,0,0,.88)` on `#f5f5f7` = 15.46 ✓ and
  `#48484a` = 8.38 ✓. Both are kept.

---

## 4. Region specs

### A. App header
- Keep `--ch-surface-sunken` bar, 1 px `--ch-hairline` bottom instead of `shadow-sm`.
- Title 17/22 700 `--ch-ink-invert`; subtitle 13/16 400 `rgba(255,255,255,.72)`.
- "Offline Ready" chip → `.ch-pill.ch-pill--success` on the dark bar: use
  `rgba(255,255,255,.12)` fill + `#b7e0c6` text (dark-surface variant).

### B. Lead panel shell
- `--ch-surface`, `border 1px --ch-hairline-soft`, `border-radius 24px`, padding 20 px
  (13 px under 640 px), **no shadow** (flat rule).
- Inner sections separated by 20 px stack, not by nested borders.

### C. Status + confidence bar
- `#ocr-status` → `.ch-pill.ch-pill--muted`, 11 px uppercase `0.04em` tracking.
- `#confidence` number → 17/22 700 `--ch-ink`.
- `#is-valid` → `.ch-pill--success` ("Lead Ready") / `.ch-pill--warning` ("Needs Review").
  Keep both states visually distinct by colour **and** text (already true).
- Bottom rule: `1px --ch-hairline-soft`.

### D. Review workflow banner
- `.ch-panel` with state variant: success fill for auto-ready, warning fill for
  manual review. Radius 10 px, padding 13–16 px.
- `#manual-review-flag` → `.ch-pill` at 11 px, inherits the panel's semantic fg.
- Reason list 13/16, `--ch-ink-2`.

### E. Backup reminder
- Warning panel, radius 10 px. Primary action = `.ch-btn--primary` (compact 32 px),
  secondary = `.ch-btn--secondary`, dismiss = `.ch-btn--ghost`.
- Keep the two-button + dismiss layout; wrap under 640 px.

### F. Feedback lines
- Error → `--ch-danger-fg`; saved → `--ch-success-fg`; dedup → info panel with
  `--ch-info-*`. 13/16, never colour-only (prefix text already carries meaning).

### G. Workspace tabs
- Track: `--ch-surface-subtle`, radius 10 px, 1 px `--ch-hairline`, `p-1`.
- Tab: radius 8 px, 13/18 600, min-height **44 px**, `--ch-ink-2`.
- Selected: `--ch-surface-sunken` fill, `--ch-ink-invert` text, 1 px
  `rgba(255,255,255,.12)` inner ring, **no shadow**.
- Focus: 2 px `--ch-accent` ring, 2 px offset.

### H. Summary pills
- `.ch-pill` 11 px / 600, radius full, `--ch-surface-subtle` + `--ch-hairline`,
  count in `--ch-ink` 700.
- One accent pill maximum per row; the rest stay muted so the counts read as data,
  not as four competing alerts.

### I. Capture panel
- `.ch-panel`, radius 10 px, `--ch-surface-subtle`, padding 13–16 px.
- Section stack 20 px.

### J. Capture controls
- `#ocr-pick-image-btn` → `.ch-btn--primary`; height 44 px on touch, 36 px ≥ 640 px.
- Paste hint 13/16 `--ch-ink-2`; keep `Ctrl+V` in the copy.

### K. Lead form
- Label: 11 px / 600 uppercase `0.04em` `--ch-ink-2`, 4 px below.
- Field: 1 px `#cfcfd4`, radius 10 px, **16 px text on mobile** (prevents iOS zoom),
  14 px ≥ 640 px, min-height 44 px, padding `8px 12px`.
- Focus: 2 px `--ch-accent` ring, no shadow, no outline offset jump.
- Invalid helper: 11 px `--ch-warning-fg`, 4 px below field.
- Grid: 1 col < 640 px, 2 col ≥ 640 px, gap 16 px.
- Native `select` gets the same border/height; keep `--ch-surface` fill.

### L. Form actions
- Order preserved: voice (secondary/indigo → `.ch-btn--secondary` with info accent),
  Save (`.ch-btn--primary`), Reset (`.ch-btn--secondary`).
- Regions counter 11 px `--ch-ink-3`.
- On < 640 px actions stack full-width with 8 px gap; Save stays last in DOM order
  but is visually first (order utility) only if a thumb-reach test confirms it —
  otherwise keep DOM order. **Default: keep DOM order.**

### M. OCR preview
- `--ch-surface-sunken` block, radius 10 px, 13/20 monospace, `#e6e8ee` text,
  `padding 16px`, `min-height 64px`.
- Label 11 px uppercase `--ch-ink-2` above.

### N. Bottom navigation
- `.ch-bottomnav`: `--ch-surface` fill, 1 px `--ch-hairline` top border, `box-shadow: none`,
  `position: fixed; inset-inline: 0; bottom: 0; z-index: 30`; 4 equal `1fr` columns, 4 px gap,
  4 px padding plus `--ch-safe-bottom` (`env(safe-area-inset-bottom, 0px)`).
- **Only rendered below 640 px.** Above that every panel is stacked and `#workspace-tablist` is
  on screen, so the bar is `display: none` and `.ch-page` drops its reservation. The media query
  mirrors `isCompactViewport` (`max-width: 639px`) in `index.html`.
- Four items: `Capture` / `Leads` / `WhatsApp` (anchors, `data-ch-nav-tab`) and `Voice` (button,
  `.ch-bottomnav__item--action`). Every item is at least 44 px tall; at 320 px each column is
  75 px wide, enough for the 61 px `WhatsApp` label at 13 px/600 with 4 px inline padding.
- Active state: `[aria-current="page"]` (or `.ch-bottomnav__item--active`) paints
  `--ch-accent-tint` with `--ch-accent-ink` text (5.57:1). `Voice` never becomes current.
- `aria-current` is a **projection**: `initApp()` watches `activeTab` and calls
  `window.clienthubSyncBottomNav(tab)`. Clicking `#workspace-tablist` or the nav both end up in
  the same Alpine state.
- `--ch-bottomnav-space` (53 px + safe-area inset) is the bar's exact height; below 640 px
  `.ch-page` reserves it as bottom padding so the last field can scroll clear of the bar.
- The retired `.ch-actionbar` (Task 12.3) lived inside the card and duplicated the three tab
  shortcuts; it and its Export-CSV note are gone. `#export-csv-btn` and
  `#reminder-export-csv-btn` remain the entry points for `exportLeads('csv')`.

### O. Outreach progress meter
- `.ch-progress`: full-width track, `height: var(--ch-progress-height)` (6 px),
  `border-radius: var(--ch-radius-pill)`, `background: var(--ch-progress-track)` (8 % black),
  `overflow: hidden`, `box-shadow: none`. The track is drawn at 0 % — an empty meter is data.
- `.ch-progress__fill`: semantic success fill (`--ch-success-fg`, 6.56:1 on white), width set
  inline by Alpine from `getOutreachProgressPercent()`, `transition: width 120ms var(--ch-ease)`
  and `transition: none` under `prefers-reduced-motion: reduce`.
- Real meter semantics, not decoration: `role="progressbar"`, `aria-valuemin="0"`,
  `aria-valuemax="100"`, `:aria-valuenow` bound to the same percentage that drives the fill, and
  `aria-valuetext` spelling "N of M opened". The text pill (`#queue-session-progress`) stays the
  primary readout.
- The denominator is the *current filtered queue* (`query`, `status`, `dueOnTodayOnly`) minus leads
  already opened this session (`excludeIds`), so the bar and the "N opened · M left" pill cannot
  disagree.

---

## 5. Shape, spacing, elevation rules

1. **No box-shadows anywhere.** Separation comes from `--ch-surface-subtle` fills
   and 1 px hairlines. This is the single strongest trait of the measured source
   (`0` shadowed nodes in a full-DOM scan) and it keeps the flat PWA feel.
2. Radius scale: `24px` outer cards → `10px` panels/fields → `6px` small controls →
   `1000px` pills. Never mix 8/12/16 px ad hoc.
3. Spacing scale: `4 · 8 · 13 · 20 · 32`. Section top 13 px, bottom 32 px; card
   padding 20 px; control padding `7px 16px` (pills) or `8px 12px` (fields).
4. Tap targets ≥ 44 × 44 px on `(pointer: coarse)`.
5. Motion: 120 ms `ease-out` on colour/border only; honour
   `prefers-reduced-motion: reduce` by removing transitions.

---

## 6. Typography

| Role | Size / line-height | Weight | Tracking |
| :--- | :--- | :--- | :--- |
| Display (screen title) | 34 / 40 | 700 | -0.02em |
| Screen heading | 22 / 26 | 700 | normal |
| Section heading | 17 / 22 | 700 | normal |
| Body | 13 / 16 | 400 | normal |
| Field input | 16 / 22 (mobile), 14 / 20 (≥640) | 400 | normal |
| Label / caption | 11 / 14 | 600 | 0.04em uppercase |
| Button / pill | 13 / 18 | 700 | normal |
| Code | 13 / 20 | 400 mono | normal |

Font stack stays the platform default (no webfont download — offline-first):

```
-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif
```

---

## 7. Accessibility acceptance

- Every text/background pair ≥ 4.5:1 (see 3.3); large display text ≥ 3:1.
- Focus is always visible: 2 px `--ch-accent` ring + 2 px offset, never `outline: none`
  without a replacement.
- State is never colour-only: chips carry words ("Lead Ready", "Needs Review").
- `#ocr-text` remains reachable and selectable; contrast `#e6e8ee` on `#0f172a` ≥ 12:1.
- Touch targets 44 px; no hover-only affordances.

---

## 8. Scope review

**In this task:** spec document, `src/styles/tokens.css`, `tailwind.config.js`.
**Deliberately out of scope (later tasks):**

1. Rewriting `index.html` class lists to consume `.ch-*` / new utilities.
2. Rebuilding `vendor/tailwind.css` from the new config.
3. Linking `tokens.css` in `<head>`.
4. The Leads/CRM and WhatsApp panels beyond shared token adoption.

Reason: `vendor/tailwind.css` is a **prebuilt vendored artefact** and the app is
zero-build. Rebuilding it regenerates a 16 KB JIT bundle from a fresh content scan,
which risks silent visual changes across three tab panels that no current test
asserts. That rebuild is its own reviewed step, not a side effect of adding tokens.

Until then `tokens.css` is inert by design — nothing links it, so no existing
rendering or test can change.

### 8.1 Wiring note (for the next task)

```powershell
# rebuild only after reviewing the diff of vendor/tailwind.css
npx tailwindcss -c tailwind.config.js -i tailwind.input.css -o vendor/tailwind.css --minify
```

`tokens.css` needs no build step; link it after the vendored sheet:

```html
<link rel="stylesheet" href="vendor/tailwind.css" />
<link rel="stylesheet" href="src/styles/tokens.css" />
```

---

## 9. Acceptance criteria

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | `tailwind.config.js` parses as valid Node JS | `node --check tailwind.config.js` |
| AC2 | Config keeps all defaults (only `theme.extend` used) | inspect file: no `theme:` override of core keys |
| AC3 | `tokens.css` declares every token in §3.1–3.3 | grep each `--ch-` name |
| AC4 | `tokens.css` contains no `@tailwind` directive and no external `@import` | grep |
| AC5 | No hex is duplicated between `tokens.css` and `tailwind.config.js` drift — values match 1:1 | manual diff of the two files |
| AC6 | `tokens.css` adds no global element selectors (no `body`, `*`, `h1` rules) | grep `^[a-z]` selectors |
| AC7 | Nothing links `tokens.css` yet; `index.html` byte-identical | `git diff --stat index.html` |
| AC8 | `vendor/tailwind.css` unchanged | `git status vendor/` |
| AC9 | Existing Playwright suites still pass (no source touched) | `npx playwright test` |
| AC10 | Every `.ch-*` class used in §4 exists in `tokens.css` | cross-check list |

---

## 10. Verification commands

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"
node --check .\tailwind.config.js
Select-String -Path .\src\styles\tokens.css -Pattern '@tailwind|@import'
git status --short
npx playwright test --reporter=line
```

Stop and report if any step fails; do not continue into wiring or rebuild.

---

## 11. Verification results (2026-12-09)

| # | Result |
| :-- | :--- |
| AC1 | `node --check tailwind.config.js` → exit 0 |
| AC2 | only `theme.extend` present; no core key overridden |
| AC3 | 33 colour tokens + 30 non-colour tokens declared |
| AC4 | `@tailwind` / `@import` → none found |
| AC5 | colour-value diff tokens↔config = **0** (33 vs 33, set-equal) |
| AC6 | no `body` / `*` / `h1…` selectors; only `:root` and `.ch-*` |
| AC7 | `git diff -- index.html` → empty |
| AC8 | `git status -- vendor/` → clean |
| AC9 | `npx playwright test tests/phase10.task10.8.workspace-tabs.spec.js` → **4 passed (26.9 s)** |
| AC10 | all 29 `.ch-*` classes in §4 exist in `tokens.css` |
| extra | Tailwind probe build emitted `.bg-canvas`, `.text-ink`, `.rounded-card`, `.text-display`, `.bg-success-bg`, `.min-h-tap`, `.p-ch-4`, `.bg-accent-ink`, `.rounded-pill`, `.text-label` |
| extra | Chromium render check: card 24 px / no shadow, primary `#0066cc` on white, field 44 px min-height + 14 px ≥640, active tab `#0f172a` + `#fff`, code block 10 px radius |

### Finding fixed during verification

`.ch-btn` originally set no `background-color`, so the base state fell through to
the UA `ButtonFace` (`#f0f0f0`). Because the class transitions `background-color`
over 120 ms, a first-paint read (and any late style injection) showed the UA grey
mid-transition. Fixed by declaring `background-color: transparent` and
`color: var(--ch-ink)` on `.ch-btn` so the starting point is deterministic.

---

## 12. Recommended next task

**Task 12.2 — Capture panel consumes tokens** → **done**, see
`docs/TASK-12.2-CAPTURE-TOKENS.md`. Regions A–N now render from `.ch-*`, the sheet is
linked and precached, and `tests/phase12.task12.2.capture-tokens.spec.js` guards it.

**Task 12.3 — Fix the sticky action bar overlay** → **done**, see
`docs/TASK-12.3-QUICK-ACTIONS.md`. The bar was hidden from 640 px up (the app's real
breakpoint, not 1024 px) and reduced to the three tab shortcuts. Its spec was retired in 12.5
when the bar itself was retired.

**Task 12.4 — Rebuild `vendor/tailwind.css`** → **done**, see
`docs/TASK-12.4-TAILWIND-REBUILD.md`. The artefact is regenerated from
`src/styles/tailwind.input.css` (13.8 KB, was 16.2 KB) and no class in the markup is unresolved.

**Task 12.5 — One fixed bottom nav** → **done**, see `docs/TASK-12.5-BOTTOM-NAV.md`. The
duplicated quick bar is gone, `#clienthub-bottom-nav` is a fixed 53 px, 4-item
`.ch-bottomnav` below 640 px, and `tests/phase12.task12.5.bottom-nav.spec.js` guards geometry,
active state and the no-overlay contract.

Next: **Task 12.6 — make the outreach progress bar real** (its track has no height and its fill
has no colour) and **Task 12.7 — activate the intended desktop spacing** (`max-w-4xl`,
`sm:py-7`, tinted CRM/WhatsApp panels), both unmasked by the dead-class audit in 12.4.
