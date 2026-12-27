# TASK 17.1 — Restore WhatsApp Outreach Queue & Batch Progress in v2

**Status:** Complete - verified 2026-12-27
**Depends on:** v2 redesign shell, `crm-whatsapp-queue.js` (Phase 6.7), outreach progress contract (Phase 12.6), outreach templates/presets (Phase 16.1 / GH-03)
**Touches:** `index.html`, `clienthub-v2-ui.js`, `src/styles/v2.css`, `crm-whatsapp-queue.js`, `sw.js`, `tests/v2-redesign.spec.js`, `tests/phase10.task10.7.subpath-portability.spec.js`, `docs/V2-REDESIGN-TEST-MIGRATION.md`

---

## 1. Design Spec

### 1.1 Problem

`crm-whatsapp-queue.js` is still shipped and precached, but the mobile-first v2 shell never loads it and exposes no queue controls. V38 users lost the ability to filter leads for outreach, open one queued chat at a time, batch-open up to 5 chats, track per-session progress, and auto-mark opened Pending leads as Contacted.

### 1.2 UX placement

- Add a compact **Outreach Queue** launcher card on the Leads view between the filter chips and the lead list. It shows eligible-ready count and opened-this-session count.
- Tapping the launcher opens a bottom sheet `#queue-sheet` (`role="dialog" aria-modal="true"`), consistent with the existing 1-Tap WhatsApp / Lead Detail / Settings sheets.
- The 1-Tap WhatsApp sheet is unchanged. Opening a single lead's WhatsApp composer still goes through `#wa-sheet`.

### 1.3 Queue sheet contents

| Area | Element / id | Behaviour |
| :--- | :--- | :--- |
| Header | `#queue-sheet`, `#queue-close-btn` | Title "Outreach Queue", subtitle "Manual batch open · no auto-send" |
| Session counter | `#queue-session-progress` | `N opened this session · M left` |
| Ready summary | `#queue-eligible-count`, `#queue-ineligible-note`, `#queue-next-lead` | Eligible count, missing-phone count, next eligible lead name |
| Progress meter | `#outreach-progress` / `.v2-progress__fill` | Visible 6px track at 0%; semantic success fill; ARIA progressbar |
| Message template | `#queue-template-select`, `#queue-message-preview` | Shares `templates`; defaults to `queueTemplateId`/first template; previews next eligible lead message |
| Filters | `#queue-search-input`, `#queue-status-filter`, `#queue-due-only-checkbox` | Search name/company/city/phone/note; status All/Pending/Contacted/Done; follow-up due today or earlier |
| Batch controls | `#open-next-queue-btn`, `#batch-open-queue-btn` | Open Next (1) / Batch Open (min(5, eligible)); disabled when 0 eligible |
| Auto-mark | `#queue-auto-mark-contacted` | Default on; marks opened `Pending` leads as `Contacted` and persists |
| Notice | `#queue-notice` | Announce opened lead / batch result / popup issue |
| Contacted list | `#queue-contacted-list` with `[data-queue-contacted]` rows | Names opened this session with `Opened` pill (no outcome tracking in this task) |
| Reset | `#reset-outreach-session-btn` | Visible after opening; clears session array and returns meter to 0% |

### 1.4 Data mapping between v2 and the queue module

v2 leads use `{ id, name, company, phones, status: Pending|Contacted|Done, nextFollowUp, note, ... }`. `crm-whatsapp-queue.js` filters legacy records (`ID`, `Name`, `Business`, `Phone`, `Status`, `FollowUpDate`, `Notes`).

- `clienthub-v2-ui.js` maps each v2 lead to a queue record in `toQueueRecord(lead)`:
  - `ID = lead.id`, `Name = lead.name`, `Business = lead.company`, `Phone = primaryPhone(lead).number`, `Email`, `City`, `Niche = niche || industry`, `Notes = note`.
  - `Status`: `Pending -> NEW`, `Contacted -> CONTACTED`, `Done -> DONE`.
  - `FollowUpDate = lead.nextFollowUp || ''`.
- `outreachQueueState` calls `ClientHubWhatsAppQueue.buildOutreachQueueItems(records, criteria, options)` with `criteria.excludeIds = queuedContactedIds`.
- **Message generation:** pass an optional `buildUrl(record, opts)` callback through `crm-whatsapp-queue.js` so v2 can reuse `Core.interpolateTemplate(template.text, lead, waOutreachOptions)` and `Core.buildWhatsAppUrl(lead, message)`. This keeps v2 single-brace tokens (`{FirstName}`, `{Company}`, `{NoteContext}`, `{Event}`, `{Hook}`, `{Proof}`, `{JobTitle}`) and GH-03 double-brace presets resolving identically to the 1-Tap sheet. The existing `ClientHubWhatsAppLink.buildWhatsAppChatUrl` fallback stays unchanged for Phase 6.7 callers.

### 1.5 Open / batch / progress rules

- `openNextQueuedLead()` calls `batchOpenOutreachQueue(items, { maxBatchSize: 1 })`.
- `batchOpenQueuedLeads()` calls `batchOpenOutreachQueue(items, { maxBatchSize: queueBatchSize || 5 })`.
- Opened entry IDs are prepended/appended to `queuedContactedIds` (session-only, not persisted), removed from the queue via `excludeIds`, and shown in the contacted list.
- If `queueAutoMarkContacted` is on, opened `Pending` leads become `Contacted`, `persist()` runs, and `lastContacted` is not rewritten beyond queue scope. If off, lead statuses stay untouched.
- `getOutreachProgressPercent()` = `round(opened / (opened + eligible) * 100)`, clamped 0–100, `0` when empty. `aria-valuetext` = `N of M opened`.
- `resetOutreachSession()` clears `queuedContactedIds`, hides the contacted list/reset button, and restores eligible leads to the queue unless filters/statuses exclude them.

### 1.6 Visual tokens

New `.v2-*` rules stay in `src/styles/v2.css` (no `<style>` block, no external assets):
- `.v2-queue-launcher` — full-width panel/card using `--v2-surface`, `--v2-border`, 12px radius, flex row with title/sub and "Open" CTA; wraps cleanly at 320px.
- `.v2-progress` — 6px track, `border-radius: 999px`, `background: rgba(255,255,255,0.12)`, `overflow: hidden`.
- `.v2-progress__fill` — `background: var(--v2-emerald-bright)`, `transition: width 120ms var(--v2-ease, ease)`; no shadow/gradient; reduced-motion disables transition.
- `.v2-queue-grid`, `.v2-queue-actions`, `.v2-queue-check`, `.v2-queue-contacted`, `.v2-queue-message-preview` reuse the existing dark surfaces, pill, field, and button styles.

### 1.7 Offline cache

`index.html`, `clienthub-v2-ui.js`, `src/styles/v2.css`, and `crm-whatsapp-queue.js` are precached; bump `sw.js` `CACHE_NAME` from `clienthub-v46-cache` to `clienthub-v47-cache` and update the active pin in `tests/phase10.task10.7.subpath-portability.spec.js` plus migration docs.

---

## 2. Build Prompt

Implement Task 17.1 only:
1. Load `crm-whatsapp-queue.js` from `index.html` after `crm-whatsapp-link.js`.
2. Add the optional `options.buildUrl` hook in `crm-whatsapp-queue.js` `buildOutreachQueueItems` without changing default link behaviour.
3. Add v2 queue state/getters/methods in `clienthub-v2-ui.js` (`openOutreachQueue`, `closeOutreachQueue`, `toQueueRecord`, `outreachQueueState`, `queueActiveTemplate`, `queueNextEligibleItem`, `queueMessagePreview`, `queueContactedLeads`, `resolveOpenedQueueEntries`, `markOpenedLeadsContacted`, `openNextQueuedLead`, `batchOpenQueuedLeads`, `getOutreachProgressPercent`, `resetOutreachSession`).
4. Add the Leads launcher and `#queue-sheet` markup in `index.html` using existing v2 markup conventions (no native dialogs, no inline `style` attributes).
5. Add `.v2-queue-*` / `.v2-progress*` styles in `src/styles/v2.css`; include progress fill in the reduced-motion block.
6. Bump cache to `clienthub-v47-cache` and update active pins/docs.
7. Add focused Playwright acceptance tests in `tests/v2-redesign.spec.js` for launcher/sheet, filters, Open Next, progress meter, batch limit, auto-mark on/off, template selection, reset, and static cache/script guards.
8. Run `node --check` on changed JS, run `npm run test:ui-overlap` before UI Playwright runs, then `npm test` and `npm run test:unit`. Stop and fix any failures.

---

## 3. Scope Review

### In scope

1. Queue module script load + `buildUrl` callback hook.
2. v2 Leads queue launcher + queue bottom sheet with filters, template select/preview, progress meter, batch controls, auto-mark toggle, session contacted list, reset.
3. Session progress arithmetic and `excludeIds` integration.
4. Active cache bump v46 → v47 and active cache pins.
5. Focused Playwright tests + this task doc.

### Out of scope

- No outcome tracking (`Replied` / `Won` / meetings) or custom preset store integration (`crm-whatsapp-presets.js`, Task 16.1 outcome work).
- No persistence of queue session progress across reloads (legacy Phase 7 contract).
- No changes to `landing.html` (pre-existing local modification remains untouched).
- No redesign of the 1-Tap WhatsApp sheet or shared template editor.
- No new external dependencies/assets/icons.

---

## 4. Acceptance Tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | `index.html` loads `crm-whatsapp-queue.js`; `window.ClientHubWhatsAppQueue` exists; cache is `clienthub-v47-cache` | new spec + subpath portability |
| AC2 | Leads launcher opens `#queue-sheet`; empty queue shows 0 eligible, 0% `progressbar`, disabled open/batch buttons | new spec |
| AC3 | Filters (search, status, due today or earlier) update eligible count, next lead, and ineligible note without mutating leads | new spec |
| AC4 | Open Next opens exactly 1 wa.me URL with the selected template interpolated for the next lead (no raw tokens), advances session counter, and updates progress | new spec |
| AC5 | One opened of two reports 50% and `aria-valuetext="1 of 2 opened"`; two of two reports 100% | new spec |
| AC6 | Batch Open respects the 5-lead batch limit and opens the remaining leads in a second batch | new spec |
| AC7 | Auto-mark on changes opened `Pending` leads to `Contacted` and persists; off leaves statuses unchanged while still tracking session progress | new spec |
| AC8 | Contacted list shows opened session leads; Reset returns progress to 0% and restores queue eligibility | new spec |
| AC9 | Template selector changes queued message and preview; 1-Tap WhatsApp sheet tests remain green | new spec + existing `v2-redesign.spec.js` |
| AC10 | UI overlap gate and full active suite remain green | `npm run test:ui-overlap`, `npm test`, `npm run test:unit` |

---

## 5. Verification results

Validated from `C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite`:

| Command | Result |
| :--- | :--- |
| `node --check clienthub-v2-ui.js`, `node --check crm-whatsapp-queue.js`, `node --check sw.js`, `node --check tests/v2-redesign.spec.js`, `node --check tests/phase10.task10.7.subpath-portability.spec.js` | PASS |
| `npm run test:unit` | PASS — 20/20 unit tests |
| `npm run test:ui-overlap` | PASS — 4/4 overlap/layout gate tests (run before UI Playwright) |
| `npx playwright test tests/v2-redesign.spec.js -g "outreach queue" --reporter=line` | PASS — 3/3 new queue acceptance tests |
| `npm test` | PASS — 83/83 active Playwright tests (includes v2 queue tests, 1-Tap WhatsApp sheet regression, overlap gate, subpath portability, module and OCR corpus specs) |

Acceptance mapping:

- AC1: `index.html` loads `crm-whatsapp-queue.js`; `sw.js` is `clienthub-v47-cache`; subpath portability test asserts both.
- AC2–AC3: empty/non-empty queue, missing-phone note, search, status filter, due-only filter and next-lead updates verified in the first new test.
- AC4–AC5: Open Next URL interpolation, 1/3 progress, 1/2 (50%) and 2/2 (100%) meter/ARIA values verified.
- AC6: 8-lead batch caps at 5 then opens the remaining 3.
- AC7: auto-mark on persists `Contacted`; auto-mark off keeps all 8 `Pending` while tracking session progress.
- AC8: contacted session rows, reset restoring `0 of 8 opened`, 0% width/ARIA, and queue eligibility verified.
- AC9: template selector updates preview/opened message; existing 1-Tap WhatsApp sheet test remains green.
- AC10: overlap gate, unit tests and full active suite green.
