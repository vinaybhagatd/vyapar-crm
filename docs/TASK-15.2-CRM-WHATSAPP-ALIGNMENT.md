# TASK 15.2 - CRM / WhatsApp design-system alignment

**Status:** Complete (2026-12-19) - gate 137/137
**Depends on:** Task 15.1 (capture-first mobile hierarchy), Task 14.3 (mobile responsiveness), Task 12.1 / 12.2 (design tokens), Task 12.6 (outreach progress)
**Scope:** Migrate the CRM and WhatsApp tab panels to the existing ClientHub token system and reduce visual noise. No new dependency, no new stylesheet, no backend, no copy or behavior changes.

---

## 1. Audit findings (2026-12-18, 390 / 1280 px)

Measured with a two-lead CRM fixture (one lead queued as opened, Google Reviews place ID configured) using the local preview server and Playwright probe (`t15-2-probe-before.cjs`, screenshots `t15-2-before-390-crm.png`, `t15-2-before-390-whatsapp.png`, `t15-2-before-1280-crm.png` in the temp evidence folder):

| # | Gap | Evidence |
| :-- | :--- | :--- |
| P1 | CRM and WhatsApp still render the legacy Tailwind palette next to the token-styled Capture surface. | 54 unique `slate` / `amber` / `emerald` / `rose` / `white` palette classes remain across `index.html` lines 517-910 (CRM + WhatsApp). |
| P1 | Google Reviews is an amber block on a neutral panel. | At 390 px `#google-reviews-panel` computed `rgba(255, 251, 235, 0.4)` background, `rgb(226, 232, 240)`-family legacy slate tiles, 12 px radius; `#open-google-review-link` is `rgb(217, 119, 6)` white text (amber-600), 44 px tall, 8 px radius. |
| P2 | CRM counters encode state as four saturated fills instead of neutral stat tiles. | `#crm-summary-counters > *` already resolves neutral `rgba(0, 0, 0, 0.05)` background (existing ID override), 68 px compact / 76 px desktop, but labels/values/borders still come from `amber` / `rose` / `slate` / `emerald` legacy classes. |
| P2 | Saved-lead rows carry four different outline recipes. | Row actions use `emerald-50/200/700` (WhatsApp), `amber-50/300/800` (Request Review), `slate-300/700` (Edit) and `rose-50/200/700` (Delete); filters/input/import/list borders are `slate-200/300`; import bar is `slate-50`. |
| P2 | WhatsApp outreach mixes emerald and slate blocks. | At 1280 px preset panel `rgba(236, 253, 245, 0.5)` 8 px radius, queue `rgb(248, 250, 252)` 10 px radius; session pill `emerald-100/900`; Open Next `emerald-700`; Batch Open `emerald-300/800`; token chips `slate-300` border, 22 px desktop. |
| P2 | CRM panel children have no vertical rhythm. | `#tab-panel-crm` lacks the `space-y-3` sibling rhythm used by `#tab-panel-whatsapp`; its sections sit flush against each other. |

Baseline contracts confirmed: 390 px CRM panel width 336 px, height 1394 px, zero horizontal overflow; all measured CRM / WhatsApp controls pass the 44 x 44 touch-target probe; `#tab-panel-crm` / `#tab-panel-whatsapp` computed radius 16 px, white surface, hairline border (Task 12.2 / 14.3); 132 passed / 0 failed local gate.

## 2. Design decisions

### 2.1 Tokens over legacy palette

Replace every `slate` / `amber` / `emerald` / `rose` / `white` palette class in the CRM panel (`index.html` ~517-789) and WhatsApp panel (~790-910) with ClientHub token classes or token helpers:

- Surfaces stay `--ch-surface` (white) and `--ch-surface-subtle` (5 % black); hairlines stay `--ch-hairline-soft` / `--ch-hairline-strong`; ink stays `--ch-ink` / `--ch-ink-2`.
- Semantic colour is reserved for state: warning = due today / pending / review request, danger = overdue / needs response / delete, success = WhatsApp / pipeline label / session pill.
- Legacy Tailwind utilities that carried palette colour (`border-*`, `bg-*`, `text-slate-*`, `hover:bg-*`, `focus:ring-slate-900`, `divide-*`, `file:*`) are removed from markup; layout / flex / grid / typography utilities remain.

### 2.2 New reusable token helpers (column 0 in `src/styles/tokens.css`)

- `.ch-text-muted` (`--ch-ink-2`) and `.ch-text-warning` (`--ch-warning-fg`) for inline muted / rating text.
- `.ch-list`: flat bordered list (`--ch-hairline-soft`, 14 px radius, white surface, hairline sibling dividers). Used by `#saved-leads-list` and `#google-reviews-list`.
- `.ch-stat--warning` / `.ch-stat--danger` / `.ch-stat--success`: neutral `.ch-stat` tile with semantic border + label colour (value stays ink).
- `.ch-stat--action` (hover/cursor/layout for counter filter tiles) and `.ch-stat__detail` (muted inline breakdown under the value).
- `.ch-action` + `--success`, `--warning`, `--danger`, `--accent`, `--ghost`, `--chip`: compact outline/ghost row actions (32 px fine pointer, 12 px / 600 label, 8 px control radius, flat). Resting state is white surface with semantic border + ink; fill tint appears on hover only. `.ch-action--chip` is the monospace token chip (24 px desktop).
- `.ch-file` and its `::file-selector-button` for the JSON import input (token surface/hairline/ink, no legacy `file:bg-slate-*`).
- `.ch-check input[type="checkbox"]` sets `accent-color: var(--ch-accent-ink)`.
- Compact `<= 639 px` ensures `.ch-btn` inside both panels keeps `min-height: 44px` even on fine pointers (coarse pointers already get 44 px from the existing token rule).

### 2.3 Panel structure

- `#tab-panel-crm` gains `space-y-3`; headings (`h2`, Google `h3`) inherit the existing token heading rule (extend `#tab-panel-crm h2` to also cover `#tab-panel-crm h3`).
- JSON import bar, WhatsApp preset block and WhatsApp queue become neutral `.ch-panel` blocks (`13 px` padding, 10 px radius, 5 % surface, hairline border).
- `#google-reviews-panel` becomes a neutral `.ch-panel space-y-3`; `#open-google-review-link` uses `.ch-btn ch-btn--accent` (blue tint + accent ink) rather than solid amber-600.
- Google summary tiles and CRM counters become `.ch-stat` tiles with `.ch-stat__label` / `.ch-stat__value`; Google Pending uses `--warning`, Needs Response uses `--danger`; CRM Due Today uses `--warning`, Overdue uses `--danger`, Pipeline / Won uses `--success`, New / Contacted stays neutral.
- Saved-lead row actions: WhatsApp `ch-action--success`, Request Review `ch-action--warning`, Edit neutral `ch-action`, Delete `ch-action--danger`; all keep `ch-tap`.
- CRM toolbar: Export CSV/JSON `ch-tap ch-action`, Refresh List `ch-tap ch-action ch-action--ghost`, Clear Filters `ch-tap ch-action`.
- WhatsApp: Open Next `ch-tap ch-btn-whatsapp`, Batch Open `ch-tap ch-action ch-action--success`, Reset session `ch-tap ch-action ch-action--ghost`; session progress keeps its pill semantics via `ch-pill ch-pill--success`; token chips keep both `ch-tap` and `font-mono` (plus `ch-action ch-action--chip`); both checkbox labels keep `class="ch-check ..."`.
- Existing ID theme rules in `tokens.css` move from raw `#fbfcff` / `#f8fafc` / `#f7faff` accent fills to token surfaces: filters bar and queue panel use `--ch-surface-subtle`, saved-list row hover uses `--ch-surface-subtle`.

### 2.4 Offline cache

- `index.html` and `src/styles/tokens.css` are precached, so `sw.js` `CACHE_NAME` advances `clienthub-v29-cache` -> `clienthub-v30-cache`.
- Every spec pinning `clienthub-v29-cache` is updated in the same implementation commit, and the new Task 15.2 spec pins `clienthub-v30-cache`.

## 3. Scope review

### In scope

1. `index.html`: CRM panel (lines ~517-789) and WhatsApp panel (~790-910) classes only; no IDs, Alpine bindings, text or DOM structure removed.
2. `src/styles/tokens.css`: column-0 Task 15.2 helpers; extend CRM heading rule; tokenize CRM / WhatsApp ID surface rules; compact `.ch-btn` height.
3. `sw.js`: cache v30.
4. Existing cache-literal pins: v29 -> v30 in affected specs.
5. New `tests/phase15.task15.2.crm-whatsapp-alignment.spec.js`.

### Out of scope

- Capture panel, shell header, bottom nav, scanner, OCR / worker, CRM / WhatsApp business logic, copy changes, backend, dependencies.
- No new stylesheet, no external font / URL / asset, no `<style>` in `index.html`, no `vendor/tailwind.css` rebuild.
- Preserve real DOM ids, Alpine bindings, ARIA tabs, Google Reviews add/status flow, saved-lead add / filter / delete / export / import flow, WhatsApp preset / token / queue single + batch / reset flow, global feedback outside panels, 44 px compact / coarse targets, 320 / 390 zero overflow, desktop fine-pointer `.ch-btn` 36 px.

## 4. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | Zero legacy palette classes (`slate` / `amber` / `emerald` / `rose` / `white` / etc.) in `#tab-panel-crm` and `#tab-panel-whatsapp` markup | Pass - static class scan over the CRM + WhatsApp markup finds 0 palette classes; 8 `.ch-stat` tiles, 2 `ch-check` rows and 5 `ch-tap.font-mono` chips preserved |
| AC2 | Google Reviews panel, saved-lead list, filters, counters and WhatsApp panels render token surfaces / hairlines / semantic state only; no legacy palette computed backgrounds in those panels | Pass - 15.2 computed-style guard confirms neutral surfaces (`rgba(0, 0, 0, 0.05)` / white), 10 px panels / stats, 14 px lists, semantic borders and zero legacy palette RGB values across both panels |
| AC3 | Google Reviews add-review + summary average, saved-lead filter/delete and import flow, WhatsApp preset/token/single+batch open/reset flows still work with all DOM ids intact | Pass - 15.2 flow test imports JSON, saves place ID, opens review link href, adds review (average 5 / count 1 / pending 1), filters + clears + deletes a saved lead, inserts a token and opens/resets the queue; existing Google Reviews / 7.1 / 10.8 / 6.4 specs green |
| AC4 | 320 and 390 px compact: every visible CRM / WhatsApp button, link, input and select >= 44 x 44 px, both checkbox rows >= 44 px with 18-20 px box, five `.ch-tap.font-mono` token chips, zero horizontal overflow | Pass - 15.2 compact guard at 320 and 390 px finds 0 target failures in both panels, 2 checkbox rows >= 44 px, 5 token chips (44 px at 390), no overflow; compact fine-pointer `.ch-btn` stays 44 px |
| AC5 | Desktop 1280 px fine pointer: `.ch-btn` primary actions remain 36 px, panels flat (no box-shadow), no horizontal overflow | Pass - Open Review / Save Config 36 px, Add Review 36 px, Google tiles 56 px, CRM counters 76 px, `.ch-action` row buttons 32 px, zero box-shadow anywhere in both panels, no overflow |
| AC6 | `index.html` has no `<style>`, nothing after `</html>`, every static class resolves, cache `clienthub-v30-cache` pinned in `sw.js` and all specs | Pass - 15.2 markup guard + 7.5.1 / 12.2 / 12.4 / 14.3 / 15.1 and updated pins; v29 -> v30 in `sw.js` plus 13 references across 12 specs |
| AC7 | Full local gate green (`npx playwright test tests/ --reporter=line`) | Pass - 137 passed / 0 failed (2026-12-19) |

## 5. Verification

- New guard: `tests/phase15.task15.2.crm-whatsapp-alignment.spec.js` (5 tests): markup / token
  declaration / cache integrity; CRM + Google Reviews + WhatsApp functional flows; desktop computed
  tokens and flatness + legacy palette exclusion; 320 / 390 px 44 px targets, 2 checkbox rows and
  no overflow; compact fine-pointer `.ch-btn` 44 px.
- `node --check` clean on `sw.js`, the new spec and all updated cache-pin specs.
- Full local gate: `npx playwright test tests/ --reporter=line` -> **137 passed / 0 failed**
  (2026-12-19).
- Responsive probe at 390 x 844: CRM panel 336 x 1476 px, Google Reviews block 306 x 905 px,
  Google tiles 56 px, counters 68 px, Open Review / Save Config 44 px, search input 44 px, saved
  list 51 px; WhatsApp panel 336 x 772 px, preset block 356 px, queue 374 px, Open Next / Batch
  Open 44 px, token chips 44 px, checkbox row 44 px; no overflow.
- Desktop 1280 x 900: CRM panel 1122 x 818 px, import bar 72 px, Google Reviews block 411 px,
  Google tiles 56 px, counters 76 px, Open Review 36 px, `.ch-action` toolbar / row buttons 32 px;
  WhatsApp preset block 229 px, queue 168 px; zero box-shadow and zero legacy palette computed
  values in either panel; no overflow.
- Visual capture: `t15-2-after-390-crm.png`, `t15-2-after-390-whatsapp.png`,
  `t15-2-after-1280-crm.png`, `t15-2-after-1280-whatsapp.png` in the temp evidence folder show
  neutral panels, semantic-only accents, and aligned stat / list / action recipes.
