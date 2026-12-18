# TASK 14.2 - HubSpot-Style Business Card Scanner UI Refinement

**Status:** Complete
**Depends on:** Task 14.1 (HubSpot-style scanner), Task 12.1-12.6 (design tokens)
**Scope:** Visual/UX refinements identified in the UI review of Task 14.1. No backend,
worker-protocol, or new-dependency changes.

---

## 1. Goal

Fix the paint-order defect in the capture viewfinder and raise the scanner UI to the
reviewed quality bar: WCAG AA contrast, visible confidence status labels, 320 px header
fit, a real error state, centered desktop composition with a two-column review, lighter
touch clear targets, explicit snippet target feedback, scanning-state locking, and
full-width phone save actions.

## 2. Findings addressed

| # | Finding | Resolution |
| :-- | :--- | :--- |
| P0 | `.ch-hs-card-frame` `box-shadow: 0 0 0 9999px ...` paints over the helper/progress pills, engine badge and dock, dimming controls (Scan Card ~1.7:1). | Replace the 9999 px shadow with a clipped `.ch-hs-viewfinder__stage::before` vignette layer, opaque frame above it, and controls at a higher z-index. |
| P1 | Desktop capture/review stretches to ~1120 px. | Center the scanner card: capture max-width 680 px, review max-width 960 px with a two-column layout at >= 960 px (media left, fields/actions right). |
| P1 | Review header crowds at 320 px. | Flex header: fixed Retake/Save Contact, flexible truncated center title. |
| P1 | Contrast failures (Save Contact 2.57, teal links 3.71, dots 1.47-2.38). | Add AA text tokens (coral-strong `#C7431F`, teal-ink `#00748C`, emerald-ink `#006B5B`, warning-ink `#B45309`, empty text `#516F90`) and 3:1 dot colors; keep bright HubSpot accents for scanline/reticle/focus. |
| P1 | Confidence encoded only by color; `jobTitle` always review. | Add visible status text ("High confidence" / "Needs review" / "Missing") beside each dot, add `jobTitle` confidence tracking in OCR/reset state. |
| P1 | `error` state never rendered; failed OCR dropped silently into review; worker failure forced review. | Render `role="alert"` error panel with Retry OCR / Choose another photo actions; keep capture stage on failure; engine badge shows "OCR unavailable"; `retryWorker()` reinitializes safely; replace thumbnail badge with "No text detected" when `ocrText` is empty. |
| P2 | Coarse-pointer clear buttons are 44 px painted discs. | Keep 44 px hit target, paint only a 28 px disc via `padding: 8px; background-clip: content-box`. |
| P2 | Snippet chips silently append to hidden target. | Add snippet helper line ("Tap a snippet to add it to <field>"), highlight active target row, and label chips/selects with the snippet + target. |
| P2 | Uneven auto-width phone save buttons. | Single-column full-width action stack under 480 px, two equal columns above. |
| P2 | Dock controls remain active while scanning. | Disable dock actions during `stage === 'scanning'`, guard `openCamera`/`openGallery`, and mark viewfinder `aria-busy="true"`. |
| P3 | Engine badge looks pasted onto dark viewfinder; narrow thumbnail banner wraps heavily; snippet heading/overline density. | Dark-surface engine badge styling (ready/error), compact thumb layout below 360 px, title "Detected text snippets" + helper line, focus-within/active-target row tint. |

Deliberately kept from Task 14.1 guards: inline scanner (not modal), blue `#scan-card-btn`,
72 px white shutter, footer "Save Lead to CRM" / "Save & Queue WhatsApp" alongside header
"Save Contact", and the top-bar 44 px upload button (symmetry and the Task 14.1 tap-target
pin). Upload duplicate remains a documented low-priority note.

## 3. Tokens (declared on `#ch-card-scanner`)

| Token | Value | Use |
| :--- | :--- | :--- |
| `--hs-coral` | `#FF7A59` | scan-line start only |
| `--hs-coral-strong` | `#C7431F` | Save Contact (4.94:1 with white) |
| `--hs-coral-strong-hover` | `#B93E1E` | Save Contact hover (5.57:1) |
| `--hs-teal` | `#0091AE` | focus rings, borders (non-text >= 3:1) |
| `--hs-teal-ink` | `#00748C` | Retake / Show card text (5.42:1 white) |
| `--hs-emerald` | `#00BDA5` | aligned brackets, scan-line end, scanning dot |
| `--hs-emerald-ink` | `#006B5B` | high-confidence status + dot (6.45:1 white) |
| `--hs-warning` | `#F5C26B` | legacy warning base (kept for last synced docs) |
| `--hs-warning-ink` | `#B45309` | needs-review status + dot (5.02:1 white) |
| `--hs-secondary` | `#516F90` | labels, hints, empty status text (5.22:1) |
| `--hs-empty-dot` | `#7C8FA5` | empty dot (3.32:1 non-text) |

## 4. Behaviour

- Capture/scanning vignette: `.ch-hs-viewfinder__stage { overflow: hidden; isolation: isolate; }`
  with a `::before` layer `rgba(11,22,35,.62)` at z-index 0; frame z-index 1 with an opaque
  `#0B1623` background; helper/progress/error/engine badge at z-index 2. Bar and dock stay
  above the vignette (outside the stage).
- `_failWorker(error)` sets `workerFailed = true` and `error`, rejects pending work, and does
  **not** switch to review. `handleCardFile` sets review only on success and stays/returns to
  capture on failure; preview is kept for context. `retryWorker()` terminates and recreates
  the worker, clearing error/workerFailed before `initScanner()`.
- Review actions: header is flex; mobile actions stack; >= 480 px two columns; >= 960 px
  `.ch-hs-review__layout` is a 2-column grid (media left, details right).
- Snippets: computed `targetFieldLabel`, helper text, active target row class `is-target`,
  per-chip and per-select accessible labels including the snippet text.
- Scanning: dock buttons disabled, viewfinder `aria-busy`, `openCamera`/`openGallery` no-op,
  disabled visual state on dark dock.

## 5. Offline / cache

- CSS remains in already-precached `src/styles/tokens.css`; no new asset.
- `sw.js` `CACHE_NAME` bumps `clienthub-v26-cache` -> `clienthub-v27-cache`; every spec literal
  pinning v26 is updated in the same commit.
- No `<style>` in `index.html`; no external URL/webfont/import; all new static markup classes
  declared in `src/styles/tokens.css`.

## 6. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | No `<style>`, no external refs, cache v27 pinned, all static classes resolve | Pass - static specs + class/brace check |
| AC2 | Vignette uses clipped stage layer, no 9999 px shadow; controls painted above it | Pass - computed styles in 14.2 spec |
| AC3 | Text contrast >= 4.5:1 (Save, Retake/toggle, confidence labels, badge); dots >= 3:1 | Pass - ratios computed in 14.2 spec |
| AC4 | Every field shows non-color status text; job title confidence tracked | Pass - status labels + OCR/clear assertions |
| AC5 | 320 px review header has no overlap; actions stack full-width; thumb compact below 360 px | Pass - geometry at 320 px |
| AC6 | Worker/scan failure shows alert, stays in capture, engine badge error + retry | Pass - failure/retry spec, zero page errors |
| AC7 | Desktop capture <= 680 px centered; >= 960 px review two-column <= 960 px | Pass - 680 / 960 px geometry at 1280 px |
| AC8 | Snippet target helper/aria/highlight; scanning locks dock + aria-busy | Pass - snippet target + scanning lock spec |
| AC9 | Coarse clear 44 px hit area with 28 px painted disc; all taps >= 44 px still hold | Pass - 44 px box, 8 px padding, content-box clip |
| AC10 | Full local gate green (`npx playwright test tests/ --reporter=line`) | Pass - **124 passed / 0 failed** |

---

## 7. Verification notes

- New guard/acceptance spec `tests/phase14.task14.2.hubspot-scanner-refinement.spec.js` (7 tests)
  covers cache/markup/CSS, vignette stacking, AA contrast + status labels + `jobTitle` tracking +
  no-text badge, 320 px header/actions/thumbnail/clear geometry, failure alert/retry/capture stay,
  snippet target helper/ARIA/tint + scanning dock lock, and desktop 680/960 px two-column layout.
- `startScanner()` wraps the initial `initScanner()` promise so Alpine does not surface an
  unhandled rejection when the worker later fails; `retryWorker()` calls `startScanner()`.
- Browser probe at 390x844, 320x720 and 1280x900: no horizontal overflow, no page errors, helper
  and engine badge clear of the frame, 320 px header fits without clipping, 390 px actions stack
  full-width, 1280 px capture is centered at 680 px, review is 960 px with media (320 px) left and
  fields (598 px) right, actions two equal columns. Screenshots in temp `ui-review/` only.
- Cache literal update: `sw.js` `clienthub-v26-cache` -> `clienthub-v27-cache`; the eight existing
  spec pins plus Phase 14.1's cache/contrast pins were updated in the same commit.
