# ClientHub Layout + Theme Handover

**Audience:** Microsoft Copilot / next ClientHub coding agent
**Generated:** 2026-12-24
**Repository:** `C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite`
**Branch / remote:** `main` synchronized with `origin/main` at `be1f1e1`
**Current offline cache:** `clienthub-v38-cache` (`sw.js`)

---

## 1. Purpose of this handover

This document summarizes the completed ClientHub layout and theme updates so another agent can continue safely without reverting or duplicating the work. It covers:

- The restored Dark Navy + Indigo visual system in `src/styles/tokens.css`
- Workspace layout, responsive tab behavior, and the Playwright/DOM overlap gate
- WhatsApp panel markup restoration and accessibility/layout fixes
- Scanner review action contract
- Test, cache, and worktree guardrails

Read this together with:

- `AGENTS.md`
- `docs/CLIENTHUB-DARK-THEME-RESTORATION.md`
- `docs/CLIENTHUB-PROJECT-CONTEXT.md` (may lag behind recent MR-1.4/layout work)

Do not overwrite the existing untracked root `Handover.md`; it is older, user-owned context.

---

## 2. Theme updates completed

### 2.1 Dark Navy + Indigo palette

The dark visual foundation is implemented through existing `--ch-*` token names in `src/styles/tokens.css`. Key implemented values:

| Role | Token | Value |
| :--- | :--- | :--- |
| Main canvas | `--ch-canvas` | `#0f172a` |
| Card surface | `--ch-surface` | `#1e293b` |
| Sunken surface | `--ch-surface-sunken` | `#0f172a` |
| Elevated surface | `--ch-surface-elevated` | `#334155` |
| Subtle surface | `--ch-surface-subtle` | `rgba(255, 255, 255, 0.05)` |
| Primary text | `--ch-ink` | `#f1f5f9` |
| Secondary text | `--ch-ink-2` | `#cbd5e1` |
| Tertiary text | `--ch-ink-3` | `#94a3b8` |
| Soft border | `--ch-hairline-soft` | `#475569` |
| Accent graphics/focus | `--ch-accent` | `#6366f1` |
| Accent text | `--ch-accent-ink` | `#a5b4fc` |
| Primary button | `--ch-primary` | `#4f46e5` |
| Primary button hover | `--ch-primary-hover` | `#4338ca` |
| WhatsApp accent | `--ch-whatsapp` | `#16a34a` |
| WhatsApp action background | `--ch-whatsapp-bg` | `#15803d` |
| WhatsApp action hover | `--ch-whatsapp-bg-hover` | `#166534` |
| Success foreground | `--ch-success-fg` | `#86efac` |
| Warning foreground | `--ch-warning-fg` | `#fcd34d` |
| Danger foreground | `--ch-danger-fg` | `#fca5a5` |
| Info foreground | `--ch-info-fg` | `#93c5fd` |

The token sheet also contains measured contrast annotations and semantic background/border tokens for success, warning, danger, and info states. Preserve these token names and values unless a deliberate theme change is requested.

### 2.2 DR-2 indigo button and secondary action restoration

Commit `4ac1c91` (`DR-2: Indigo Button Restoration + Task 16.4 WhatsApp markup repair`) updated `src/styles/tokens.css` and `index.html`:

- Restored the indigo primary action treatment using existing dark-palette tokens.
- Added `.ch-action--secondary` using `--ch-surface`, `--ch-hairline-strong`, and `--ch-ink-2`; no `!important`, no new hex colors, and no global overrides.
- Restored 12 missing WhatsApp panel IDs that had been damaged during Task 16.4 development.
- Fixed a duplicated `</select>` in the touch-stage selector.

### 2.3 Test and documentation alignment

- Commit `1ebf84f` (`test(theme): align Playwright expectations with restored dark palette`) updated expectations in:
  - `tests/phase12.task12.2.capture-tokens.spec.js`
  - `tests/phase12.task12.6.outreach-progress.spec.js`
  - `tests/phase14.task14.1.hubspot-scanner.spec.js`
  - `tests/phase14.task14.2.hubspot-scanner-refinement.spec.js`
  - `tests/phase15.task15.2.crm-whatsapp-alignment.spec.js`
- Those changes only aligned tests to the committed dark palette and measured contrast values; they did not change production behavior.
- Commit `79d8c84` updated `docs/CLIENTHUB-DARK-THEME-RESTORATION.md` to mark DR-1, DR-2, MR-1.4 gate repair, and test alignment complete, with verification evidence.

---

## 3. Layout updates completed

### 3.1 Workspace tabs and hidden panel repair

Commit `e1c4c3b` repaired malformed workspace markup and Alpine initialization that could hide tab contents. It also removed malformed queue-filter markup/JS that was blocking clean panel rendering and bumped the service-worker cache so installed clients received the corrected shell.

Current workspace structure in `index.html`:

- `#workspace-tablist` contains three `role="tab"` buttons:
  - `#tab-capture` → `#tab-panel-capture`
  - `#tab-crm` → `#tab-panel-crm`
  - `#tab-whatsapp` → `#tab-panel-whatsapp`
- Panels use `x-show="isTabVisible('<tab>')"` so compact/mobile views show the active panel without leaving hidden content or controls in layout.
- Existing fixed mobile bottom navigation and 44 px touch targets are preserved.

### 3.2 Keyboard accessibility for workspace tabs

Commit `7bc7a09` (`MR-1.3`) added:

- Roving `tabindex` (`0` for active tab, `-1` for others)
- `ArrowLeft` / `ArrowRight` cycling with selection and focus movement
- `Home` / `End` jumping to first/last tab
- `aria-selected`, panel visibility, and bottom-nav state remain synchronized
- Regression coverage at phone `390x844` and desktop boundary `640x900` in `tests/mr-1.3.workspace-tablist-keyboard.spec.js`

### 3.3 Playwright/DOM overlap-detection gate

Commit `eba7a5f` added `tests/ui-overlap-detection.spec.js` and the `npm run test:ui-overlap` script. The gate boots the shipped app and fails on:

- Uncaught page or console errors
- External network requests
- Raw Alpine directives leaking into the visible UI
- Hidden or empty tab panels
- Overlapping interactive controls or sibling layout blocks
- Horizontal page overflow or controls clipped outside the viewport
- Scanner review-stage overlap regressions

Commit `dfb8658` recorded the workflow requirement in `.github/instructions/clienthub-learnings.instructions.md`: run the overlap gate before launching or running other ClientHub tests.

### 3.4 WhatsApp panel and queue restoration

Relevant commits:

- `ddfcbee` restored the missing `#whatsapp-outreach-queue` container used by mobile workspace tabs and the WhatsApp panel styling contract.
- `5b00fb9` resolved a duplicate `#whatsapp-event-context` ID and a stale mobile assertion.
- `d464131` (`MR-1.4`) completed the full-gate triage and restored the intended Phase 16.1/16.2 WhatsApp markup and behavior.

Current WhatsApp panel contracts:

- `#whatsapp-outreach-queue` with Open Next and Batch Open controls plus progress bar
- `#whatsapp-template-container.ch-wa-template` wraps `#whatsapp-message-template`
- Unique input IDs:
  - `#whatsapp-event-context`
  - `#whatsapp-job-title`
  - `#whatsapp-hook-note`
  - `#whatsapp-proof-point`
- Five insertable token chips for `{{Name}}`, `{{Business}}`, `{{City}}`, `{{Niche}}`, and `{{FollowUpDate}}`
- Readiness/word-count pills, `#whatsapp-spam-hint`, `#whatsapp-timing-hint`, `#whatsapp-template-preview`, and preset performance text
- Footer toggle buttons for Reply YES CTA and Polite Opt-Out, with safe Alpine methods:
  - `toggleWhatsAppFooter(kind, sentence)`
  - `toggleWhatsAppReplyCta()`
  - `toggleWhatsAppOptOut()`
- Built-in touch stages normalize to exactly `Day 0`, `Day 3`, and `Day 7`
- `crm-whatsapp-link.js` presets preserve the four main packs (`event`, `founder`, `msme`, `custom`); existing extra preset packs remain available without changing the Phase 16.1 pack-filter contract

### 3.5 Scanner review actions

The `.ch-hs-actions` review block intentionally contains two actions:

1. `Save Lead to CRM`
2. `Save & Queue WhatsApp`

The broken Email fallback button was removed in `d464131` because it had no valid Alpine handler and violated the Phase 14.1/14.2 two-action scanner contract. Do not re-add it without a complete, tested implementation and matching test updates.

### 3.6 CSS and markup conventions

- `index.html` must contain no `<style>` blocks and must not reference external styles, fonts, icons, or frameworks.
- Every static class used in the shell must resolve in `vendor/tailwind.css` or `src/styles/tokens.css`.
- `.ch-wa-template` was added to `src/styles/tokens.css` alongside `.ch-wa-context` and `.ch-wa-custom` (all `min-width: 0`).
- Preserve the existing `accent-color: var(--ch-accent-ink)` and touch-target sizing rules.
- Do not hand-edit `vendor/tailwind.css`; use existing token classes in `src/styles/tokens.css` and the Tailwind utility classes that are already compiled.

---

## 4. Service worker and cache

- `sw.js` currently uses `CACHE_NAME = 'clienthub-v38-cache'`.
- Commit `d464131` bumped the cache from `clienthub-v37-cache` to `clienthub-v38-cache` and updated all existing test cache pins.
- Whenever a precached UI asset changes (`index.html`, `src/styles/tokens.css`, scripts in `CORE_ASSETS`), bump `CACHE_NAME` and update all test cache pins in the same commit.
- `verify-authenticated-pwa.spec.js` is a root-level production smoke test requiring authenticated Netlify access; it is not part of the local `tests/` gate and may time out without network/auth.

---

## 5. Validation evidence

Completed on 2026-12-24 with the working tree described above:

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"

node --check crm-whatsapp-link.js
node --check sw.js
node --check tests/phase14.task14.1.hubspot-scanner.spec.js

npm run test:ui-overlap
# 4 passed

npx playwright test tests/ --reporter=line
# local gate: 171 passed / 0 failed
```

Bare `npx playwright test` also discovers `verify-authenticated-pwa.spec.js`; its three production Netlify checks are environment-dependent and are excluded from the local gate result.

Additional validation:

- `git diff --cached --check` passed on committed changes.
- `node --check` passed on all changed JavaScript and Playwright spec files.
- The overlap gate was run before the full local Playwright run.

---

## 6. Commit history for layout and theme work

| Commit | Summary |
| :--- | :--- |
| `4ac1c91` | DR-2 Indigo button restoration and Task 16.4 WhatsApp markup repair |
| `e1c4c3b` | Fixed hidden tab contents and malformed workspace markup |
| `eba7a5f` | Added Playwright/DOM overlap-detection gate |
| `dfb8658` | Documented requirement to run overlap gate before tests |
| `ddfcbee` | Restored WhatsApp outreach queue panel |
| `5b00fb9` | Resolved WhatsApp template duplicate ID and stale mobile assertion |
| `7bc7a09` | Added roving tabindex and keyboard navigation for workspace tabs |
| `d464131` | MR-1.4: triaged and resolved full-gate Playwright failures |
| `1ebf84f` | Aligned Playwright expectations with restored dark palette |
| `79d8c84` | Recorded dark palette restoration implementation |
| `be1f1e1` | Documented workflow rule for preserving user-owned worktree changes |

---

## 7. Guardrails for Microsoft Copilot

1. **Preserve the dark palette.** Use `--ch-*` tokens from `src/styles/tokens.css`; do not reintroduce legacy light-theme surfaces or raw Tailwind palette colors for new UI.
2. **Preserve offline-first behavior.** No external fonts, CDNs, images, or network requests; all assets remain deployment-relative.
3. **Run the overlap gate before any app/test run.**
   ```powershell
   npm run test:ui-overlap
   ```
4. **Before editing shell files, check existing IDs and CSS contracts.** Keep `#whatsapp-template-container.ch-wa-template`, the unique WhatsApp input IDs, the five token chips, the two scanner review actions, and the queue container.
5. **Keep built-in WhatsApp touch stages exact:** `Day 0`, `Day 3`, `Day 7`.
6. **Bump the service-worker cache** and all test cache pins whenever a precached UI asset changes.
7. **Run checks after changes:**
   ```powershell
   node --check <changed-js-file>
   npm run test:ui-overlap
   npx playwright test tests/ --reporter=line
   ```
8. **Preserve user-owned artifacts.** Existing untracked backups, logs, `Handover.md`, `docs/New Text Document.txt`, and `customer-validation/` are intentionally untouched. Do not stage, commit, clean, or overwrite them without explicit user direction.
9. **Keep changes scoped.** Do not implement future layout/theme tasks automatically; recommend the next task separately.
10. **Use full Windows paths and PowerShell** when referring to commands or file locations for this workspace.

---

## 8. Suggested next steps

No layout or theme task is currently open. Future work should:

- Treat `src/styles/tokens.css` and `index.html` markup/test contracts as the source of truth.
- If updating `docs/CLIENTHUB-PROJECT-CONTEXT.md`, refresh its stale HEAD, cache version, and Playwright count to match this handover.
- Run the overlap gate and full local Playwright suite before committing any new layout or theme change.
