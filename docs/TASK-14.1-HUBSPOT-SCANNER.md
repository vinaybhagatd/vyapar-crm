# TASK 14.1 — HubSpot-Style Business Card Scanner (Capture / Scanning / Review)

**Status:** Implemented — gate 117/117 green (2026-12-16)
**Depends on:** Task 10.8 (workspace tabs), Task 12.1–12.6 (design tokens, bottom nav, outreach meter)
**Changes:** `index.html` (scanner markup + `window.cardScannerComponent`), `src/styles/tokens.css`
(appended Task 14.1 section), `sw.js` (cache bump), the cache-literal pins in 8 existing specs,
`tests/phase14.task14.1.hubspot-scanner.spec.js` (new, 5 tests), docs.

---

## 1. Goal

Restyle the inline HubSpot business-card scanner inside `#ch-card-scanner` as the three-stage
HubSpot mobile flow (`capture` → `scanning` → `review`) while keeping every existing Alpine binding,
worker call, IndexedDB/CRM save path and offline precache intact.

Scanner design tokens (declared on `#ch-card-scanner`):

| Token | Value | Use |
| :--- | :--- | :--- |
| `--hs-scanner-canvas` | `#0B1623` | immersive viewfinder |
| `--hs-scanner-dock` | `#0F1E2E` | bottom camera dock |
| `--hs-coral` | `#FF7A59` | Save Contact CTA, scan-line start |
| `--hs-coral-hover` | `#FF8F73` | Save Contact hover |
| `--hs-obsidian` | `#33475B` | review primary ink |
| `--hs-secondary` | `#516F90` | field labels, hints |
| `--hs-canvas` | `#F5F8FA` | review surface |
| `--hs-border` | `#CBD6E2` | 1 px card/header/input borders |
| `--hs-divider` | `#EAF0F6` | row dividers, chip fill |
| `--hs-teal` | `#0091AE` | links, focus, controls |
| `--hs-emerald` | `#00BDA5` | aligned reticle, high-confidence dot |
| `--hs-warning` | `#F5C26B` | review-confidence dot |

Classes are prefixed `ch-hs-` and declared in `src/styles/tokens.css`, where the Phase 12.4
markup scan resolves every static class (`^\.(ch-…)`). No new stylesheet or JS dependency.

---

## 2. Stages

### 2.1 Stage 1 — capture

- Full-bleed dark viewfinder (`#0B1623`, radius 15 px, `overflow: hidden`), translucent top bar
  (`rgba(11,22,35,.55)`, `backdrop-filter: blur(8px)`):
  - left `X` button (44 px, `aria-label="Close scanner"`, `resetScanner()`),
  - centered white title **"Scan Business Card"** (16 px, 600),
  - right upload icon button (`aria-label="Upload a card photo"`, `openGallery()`).
- CR80 card reticle: `.ch-hs-card-frame` at `width: 88%`, `max-width: 420px`,
  `aspect-ratio: 1.75 / 1`, 12 px radius, dimmed vignette `0 0 0 9999px rgba(11,22,35,.62)`, and a
  faint dashed outline when no card is aligned.
- Four 24 px L-shaped white corner brackets (3 px stroke, 12 px outer radius) that transition to
  emerald `#00BDA5` when `cardAligned` (preview present or scanning).
- Helper pill below the frame: *"Position the business card inside the frame"* →
  *"Card ready for scanning"* when aligned; the OCR engine badge (`ch-badge`) stays beneath it.
- Bottom dock (`#0F1E2E`):
  - left: **Upload / from gallery** (subtle text button, 44 px, `aria-label` via text) → gallery input,
  - center: **72 px circular shutter** — 3 px white ring, 4 px gap, 58 px solid white core,
    `:active` scale 0.95, `aria-label="Capture business card"` → camera capture input,
  - right: `#scan-card-btn` **"Scan Card"** — kept as `.ch-btn-primary` (blue `#0066CC`) because the
    Phase 12.2 guard pins its computed background; also opens the camera capture input.

`x-ref="scanCardInput"` keeps `accept="image/*" capture="environment"`; a second
`x-ref="scanGalleryInput"` has no `capture`. Both stay `class="hidden"` (`display: none`),
so the only `input[type="file"]` nodes inside `#ch-card-scanner` are hidden (Phase 12.2 pin).

### 2.2 Stage 2 — scanning

- Captured preview fills the same 1.75:1 frame with emerald brackets.
- `.ch-hs-scanline`: 3 px horizontal sweep `linear-gradient(90deg, #FF7A59, #00BDA5)`, glow
  `0 0 14px rgba(0,189,165,.85)`, `chHsScanSweep 1.8s ease-in-out infinite`; disabled under
  `prefers-reduced-motion: reduce`.
- Progress pill: pulsing emerald dot + *"Extracting contact details..."*, `role="status"`,
  `aria-live="polite"`. Helper pill hidden while scanning.

### 2.3 Stage 3 — review

- Surface `#F5F8FA`, ink `#33475B`.
- Sticky white header (`position: sticky; top: 0`, 1 px `#CBD6E2` bottom border, radius 15 px top):
  - left **Retake** text button (`#0091AE`, 44 px, `resetScanner()`),
  - center **Review Contact** (`clamp(12px, 4.1vw, 16px)`, 600),
  - right **Save Contact** coral `#FF7A59` button (44 px, 6 px radius, hover `#FF8F73`),
    dispatches `save-scanned-lead`. Single-line at 320, 360, 390 and 1280 px.
- Collapsible thumbnail banner: 76×48 thumbnail, `OCR Extracted` badge, hint text, and
  `#scan-thumb-toggle` (`Show card` / `Hide card`, `aria-expanded`) toggling `thumbExpanded`.
- White property card (`#CBD6E2` border, 8 px radius, `#EAF0F6` row dividers):
  Full Name, Email, Phone Number, Company Name, Job Title. Each row: uppercase 11 px label +
  confidence dot (`ch-hs-dot--high` emerald / `--review` amber / `--empty` `#CBD6E2`), 16 px
  borderless input with teal focus underline + 2 px soft ring, 44 px min-height, and a clear `×`
  button (`clearField(field)`, 44 px on coarse pointers).
- **"Detected Text Snippets (Tap to Assign)"** card when `unmappedLines.length > 0`:
  each line is a pill chip (`#EAF0F6`, `#33475B`, full radius) that assigns to `activeTargetField`,
  paired with a compact `<select>` (Name / Phone / Email / Company / Title) calling
  `assignChipToField(line, idx, field)`.
- Footer keeps the existing `.ch-btn-primary` **"Save Lead to CRM"** and `.ch-btn-whatsapp`
  **"Save & Queue WhatsApp"** buttons (both pinned by Phase 6.4 specs).

Layout scope: the scanner stays an inline panel inside `#clienthub-lead-panel` (not a modal
overlay); on phones it spans the card width with the dock running edge to edge.

---

## 3. Guard-driven deviations from the brief (recorded, not hidden)

| Brief asks for | Repository guard | Resolution |
| :--- | :--- | :--- |
| `<style>` block inside `index.html` with HubSpot variables | `phase7.task7.5.1`: `expect(html).not.toContain('<style')`; `phase12.task12.4`: every static class must resolve from `tailwind.css`/`tokens.css` | The scanner CSS is appended to `src/styles/tokens.css` (already linked after Tailwind and precached) using `ch-hs-*` class names. 100% local, zero external requests. |
| White shutter as the primary blue CTA | `phase12.task12.2`: `#scan-card-btn` background = `rgb(0, 102, 204)` and visible | `#scan-card-btn` remains `.ch-btn-primary` ("Scan Card") in the right dock slot; the shutter is a separate 72 px white control. |
| "Save Contact" as the only save action | `phase6.task6.4` clicks `Save Lead to CRM` and `Save & Queue WhatsApp` | Sticky header adds "Save Contact"; the footer keeps the two pinned actions. |
| Modal/drawer filling `100dvh` on mobile | `phase6.task6.4` / `phase12.task12.2` require `#ch-card-scanner` + `#scan-card-btn` visible on load; `scannerCount === 1`, radius 16 px on desktop | The scanner stays an inline panel that goes full-bleed inside the card on phones; no overlay is mounted. |
| Live camera preview in the viewfinder | `getUserMedia` lifecycle already lives in `leadBindingApp` (`#ocr-scanner` live scanner in the Capture panel) | Untouched. The card scanner keeps the native `capture="environment"` file input path, so no second stream lifecycle is introduced. |

---

## 4. State / API

- `stage`: `"capture" | "scanning" | "review"` (was `"idle"`); `resetScanner()` returns to
  `"capture"`; the viewfinder shows whenever `stage !== "review"`.
- `mappedLead` keys `name`, `phone`, `email`, `company`, `jobTitle`.
- Unchanged: `confidence`, `unmappedLines`, `activeTargetField`, `previewDataUrl`, `workerReady`,
  `ocrText`, `ocrBoxes`, `error`, `initScanner`, `handleCardFile`, `_runOcr`,
  `_applyOcrResponse`, `_applyLines`, `assignChipToFocusedField`, `resetScanner`.
- Added: `cardAligned` getter, `thumbExpanded`, `openCamera()`, `openGallery()`,
  `clearField(field)`, `fieldState(field)`, `assignChipToField(line, idx, field)`.
- Removed: the dead duplicate `function cardScannerComponent ()` that was immediately overwritten
  by `window.cardScannerComponent` in the following `<script>` block (the live one is the single
  definition; its `RUN_OCR` protocol is unchanged).

---

## 5. Offline / cache

- No new asset file: the scanner CSS lives in the already-precached `src/styles/tokens.css`.
- `sw.js` `CACHE_NAME` → `clienthub-v26-cache`; eight existing spec literals pinning `v25` were
  updated in the same commit (documented literal update only).
- No CDN, no webfont, no external URL; inline SVG icons only.

---

## 6. Acceptance criteria — results

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | `tokens.css` balanced, no stylesheet imports / remote URLs | ✔ probe: braces 0, no `@import`, no `url(http…)` |
| AC2 | `index.html` has no `<style`, no external `href`/`src`, no absolute `/src/` | ✔ static spec |
| AC3 | `sw.js` pins `clienthub-v26-cache`; `tokens.css` precached | ✔ static spec |
| AC4 | Capture: viewfinder `rgb(11, 22, 35)`, frame ratio 1.75, 4 corners, helper pill text, shutter 72 px with 3 px ring + 58 px core, dock `rgb(15, 30, 46)` | ✔ computed |
| AC5 | `#scan-card-btn` visible, background `rgb(0, 102, 204)`, accessible name "Scan Card" | ✔ computed |
| AC6 | Scanning: emerald brackets `rgb(0, 189, 165)`, coral→teal gradient line, progress pill text/role | ✔ computed |
| AC7 | Review: sticky header (`position: sticky; top: 0`), Retake / Review Contact / Save Contact, thumbnail `aria-expanded` toggle, 5 labelled rows, clear `×`, chip `<select>` assign, Save Contact persists a lead | ✔ Playwright |
| AC8 | 320 / 360 / 390 px: no horizontal overflow; dock, shutter, header and snippet taps ≥ 44 px | ✔ probe + spec |
| AC9 | Zero page errors; every request same-origin | ✔ spec |
| AC10 | Full gate green | ✔ **117 passed / 0 failed** |

---

## 7. Verification notes

- Targeted specs (`phase6.task6.4`, `phase12.task12.2`, `phase12.task12.4`,
  `phase7.task7.5.1`, `phase10.task10.8`): 24/24 green.
- Browser probe at 390×844 (touch): capture/scanning/review geometry matched the token set above;
  thumbnail toggle, clear button and snippet select behaved; no page errors.
- Narrow probe at 320 / 360 / 390: review header stayed single-line (save 83 / 97 / 97 px wide,
  44 px tall) with no horizontal overflow; the sticky bar held `top: 0` after a 300 px scroll.
- Screenshots captured for mobile capture, scanning, review and desktop review (temp only, not
  committed).
