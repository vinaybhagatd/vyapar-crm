# TASK 16.1 - WhatsApp outreach presets, cadence and reply readiness

**Status:** Complete - verified 2026-12-19 (not pushed)
**Depends on:** Task 15.4 (offline cache `clienthub-v32-cache`, CRM / WhatsApp token UI), Phase 7.1 WhatsApp link + queue helpers
**Scope:** Give Indian startup / SaaS founders, AI builders and MSMEs a scenario-first WhatsApp outreach composer: four preset packs, a Day 0 / Day 3 / Day 7 cadence, context tokens with clean fallbacks, a live reply-readiness meter with compliance toggles, and local IndexedDB preset outcome tracking. No backend, no new dependency, no external asset.

---

## 1. Audit findings (2026-12-19)

| # | Finding | Evidence |
| :-- | :--- | :--- |
| P1 | The preset select has no pack or cadence model. | `index.html` state has `selectedWhatsAppPreset: 'INTRO_FOLLOW_UP'`; `whatsappPresets` returns `ClientHubWhatsAppLink.WHATSAPP_OUTREACH_PRESETS` or one legacy fallback. `applyWhatsAppPreset` is a no-op because `crm-whatsapp-link.js` exports neither `WHATSAPP_OUTREACH_PRESETS` nor `getWhatsAppPresetById`. |
| P1 | Tokens are capitalised and required. | `crm-whatsapp-link.js` replaces only `{{Name}}`, `{{Business}}`, `{{Phone}}`, `{{Email}}`, `{{City}}`, `{{Niche}}`, `{{Status}}`, `{{FollowUpDate}}`; an unfilled `{{hook}}` survives into the `wa.me` URL. |
| P2 | There is no word-count, spam or footer guidance. | The composer has one template input, five token chips and a preview. Nothing measures length or suggests a CTA / opt-out. |
| P2 | There is no preset outcome history. | `queuedContactedIds` is a session array only; the queue counter resets and no `Replied` / `Won` action exists. |
| Contract | Existing saved leads, exports, token chips, queue progress and DOM ids must keep working. | Phase 6.7 / 7.1 / 12.6 / 15.2 / 15.3 pin exact interpolation, URLs, ids, chip count, 44 px targets, flat token surfaces and cache literals. |

## 2. Design decisions

### 2.1 Preset schema and packs (`crm-whatsapp-link.js`)

Every preset is a plain object:

```js
{
  id: 'event_day0',
  pack: 'event',                 // event | founder | msme | custom
  packLabel: 'Event & Expo',
  label: 'Same-Day Handshake',
  touchStage: 'Day 0',           // Day 0 | Day 3 | Day 7
  template: '...'
}
```

`WHATSAPP_OUTREACH_PACKS` exposes the four compact filter pills:

| Pack | Label | Built-in touches |
| :--- | :--- | :--- |
| `event` | Event & Expo | Day 0 Same-Day Handshake, Day 3 Value Follow-Up, Day 7 Graceful Close |
| `founder` | Founder & SaaS | Day 0 Mutual Builder Intro, Day 3 Proof Point, Day 7 Graceful Close |
| `msme` | MSME & Local Business | Day 0 Direct Value Opener, Day 3 Simple Case Note, Day 7 Graceful Close |
| `custom` | Custom | User presets loaded from IndexedDB plus the legacy `INTRO_FOLLOW_UP` fallback |

The exact event / founder / MSME Day 0 and Day 3 copy from the brief is used verbatim. The founder and MSME Day 7 touches reuse the graceful-close pattern so every pack is a full three-touch cadence. `INTRO_FOLLOW_UP` stays available in `Custom` so existing selections and old tests do not break.

`getWhatsAppPresetById(id, customPresets)` and `getWhatsAppPresetsByPack(pack, customPresets)` resolve built-ins and user presets together. `DEFAULT_WHATSAPP_TEMPLATE` and all existing exported names stay unchanged.

### 2.2 Context tokens and clean fallbacks

Supported tokens (case-insensitive, aliases included):

`{{name}}` / `{{Name}}`, `{{company}}` / `{{Business}}`, `{{jobTitle}}`, `{{event}}`, `{{hook}}`, `{{proof}}`, plus the existing `{{Phone}}`, `{{Email}}`, `{{City}}`, `{{Niche}}`, `{{Status}}`, `{{FollowUpDate}}`.

- Values come from the lead record first, then `options` (the composer's Event / Hook / Proof fields).
- Required tokens keep their legacy fallbacks (`name` -> `there`, `company` -> `your business`).
- Optional tokens (`event`, `hook`, `proof`, `jobTitle`) collapse before interpolation:
  - `at {{event}} today` -> `today`; `after {{event}}` -> `recently`; any other empty `{{event}}` -> `the event`;
  - `({{hook}})` -> removed; any other empty `{{hook}}` -> removed;
  - empty `{{proof}}` -> `a quick example` with dangling colon / dash cleanup;
  - any unresolved `{{...}}` token is removed after interpolation.
- Post-clean collapses spaces, removes empty brackets and spaces before punctuation, so no raw token, double space or empty separator reaches the preview or `wa.me` text.

`buildWhatsAppChatUrl` and `formatWhatsAppOutreachMessage` accept `event`, `hook`, `proof`, `jobTitle` in `options`; the queue and preview pass the composer fields through.

### 2.3 Reply readiness and compliance controls

`evaluateWhatsAppReplyReadiness(text)` returns:

| Words | Tone | Label |
| :--- | :--- | :--- |
| `<= 50` | success | `Concise` |
| `51 - 80` | warning | `Getting long` |
| `> 80` | danger | `Shorten for better replies` |

The composer renders a live badge (`#whatsapp-word-count`, `#whatsapp-reply-readiness`), a non-blocking spam hint for `just checking in`, `just following up`, `bumping this` and `10x` (`#whatsapp-spam-hint`), and the timing chip `Best B2B windows: within 2 hrs of meeting, or Tue-Thu 10-12 / 2-4 PM.`

Two footer toggles append / remove exact copy from the template:

- `+ Reply YES CTA` -> `Just reply YES if relevant.`
- `+ Polite Opt-out` -> `Not relevant? Reply STOP and I won't follow up.`

The toggles are buttons (`aria-pressed`), not checkbox rows, so the Phase 15.2 `.ch-check` count and Phase 14.3 checkbox-row guard stay at two.

### 2.4 Local preset and outcome store (`crm-whatsapp-presets.js`)

A dedicated IndexedDB database keeps custom presets and outcomes separate from the CRM lead store:

```text
clienthub_whatsapp_presets_db (v1)
  custom_presets  keyPath: ID   -> {ID, label, pack, touchStage, template, Source, CreatedAt, UpdatedAt}
  outcomes        keyPath: ID   -> {ID: presetId + '::' + leadId, presetId, leadId, leadName,
                                   OpenedAt, RepliedAt, WonAt, UpdatedAt}
```

- Missing custom-preset fields default cleanly (`pack: 'custom'`, `touchStage: 'Day 0'`, generated label / id), so legacy `{id, label, template}` records keep loading.
- A memory fallback mirrors the lead-store pattern when IndexedDB is unavailable.
- Opening a lead records / refreshes `OpenedAt`; the contacted-row `Replied` and `Won / Meeting` buttons set `RepliedAt` / `WonAt`.
- The active preset card shows `Opened: N * Replied: N (P%) * Meetings: N`, computed from outcomes for the active preset. `Opened` remains the existing session counter; outcomes add persistence.

### 2.5 UI and compatibility

- Compact pack pills (`#whatsapp-pack-filters`) select the pack; the existing `#whatsapp-preset-select` lists only the active pack; a new `#whatsapp-touch-stage` selects Day 0 / Day 3 / Day 7.
- The existing five `.ch-tap.ch-action.ch-action--chip.font-mono` token chips stay exactly five. New token guidance lives in the two context fields and the preset copy, so the Phase 15.2 / 14.3 chip count guard is untouched.
- New fields: `#whatsapp-event-context` (sticky in `localStorage` key `clienthub_whatsapp_event_context`), `#whatsapp-hook-note`, `#whatsapp-proof-point`.
- Custom preset save row: `#whatsapp-custom-preset-name`, `#whatsapp-custom-preset-pack`, `#whatsapp-custom-preset-stage`, `#whatsapp-save-custom-preset`, optional `#whatsapp-delete-custom-preset`.
- Contacted rows: `#whatsapp-contacted-list`, `[data-wa-replied]`, `[data-wa-won]`, each 44 px on compact / coarse and 32 px desktop via `.ch-action`.
- New `.ch-*` helpers are declared at column 0 in `src/styles/tokens.css`; no `<style>` block, no external asset, no shadow.
- Existing CRM saved-lead row action count stays four (the outcome buttons live in the WhatsApp contacted list), so Phase 15.3 layout pins keep passing.

### 2.6 Offline cache

`crm-whatsapp-link.js`, the new `crm-whatsapp-presets.js`, `index.html` and `tokens.css` are precached, so `sw.js` advances `clienthub-v32-cache` -> `clienthub-v33-cache`. All existing cache pins are updated in the implementation commit; the new spec asserts v33 present and v32 absent.

## 3. Scope review

### In scope

1. `crm-whatsapp-link.js`: packs, built-in presets, lookup helpers, token aliases / fallbacks, readiness helper.
2. New `crm-whatsapp-presets.js`: custom preset and outcome IndexedDB store with memory fallback.
3. `index.html`: pack pills, stage selector, context fields, readiness / spam / timing UI, footer toggles, custom preset save, contacted outcome rows, preset performance readout, Alpine state / getters / methods.
4. `src/styles/tokens.css`: column-0 `.ch-wa-*` helpers for the new panel pieces.
5. `sw.js`: `clienthub-v33-cache` + new script in `CORE_ASSETS`.
6. Cache literal pins in existing specs.
7. New `tests/phase16.task16.1.whatsapp-outreach-presets.spec.js`.
8. Task / project memory documentation.

### Out of scope

- Changing the CRM saved-lead row action grid, Google Reviews, OCR, worker, voice, exports / imports or the global feedback area.
- Backend, analytics, external fonts / CDNs, new dependencies, `vendor/tailwind.css` rebuild.
- Destructive migration of existing localStorage / IndexedDB data; missing fields are defaulted on read.

## 4. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | Four pack pills switch the preset list; Event exposes Day 0 / Day 3 / Day 7; founder and MSME expose their Day 0 / Day 3 copy; Custom loads saved presets. | Pass |
| AC2 | Selecting a touch stage applies its template; custom presets can be saved with pack / stage and survive reload from IndexedDB. | Pass |
| AC3 | Event / Hook / Proof fields interpolate into the preview and `wa.me` URL; empty optional tokens leave no `{{hook}}`, double space or dangling separator. | Pass |
| AC4 | Word badge is green <= 50, amber 51-80, red > 80; spam hint appears for the four anti-patterns; CTA / opt-out toggles append and remove exact copy; timing chip is visible. | Pass |
| AC5 | Opening a lead records an outcome; Replied / Won buttons update the contacted row and the active preset performance readout; outcomes survive reload. | Pass |
| AC6 | Existing saved leads, exports, queue progress, DOM ids, token-chip count, 44 px targets, flat surfaces and the full Playwright gate stay green under `clienthub-v33-cache`. | Pass |

## 5. Verification

- `node --check` on `crm-whatsapp-link.js`, `crm-whatsapp-presets.js`, `sw.js` and the new spec.
- Targeted: `npx playwright test tests/phase16.task16.1.whatsapp-outreach-presets.spec.js tests/phase6.task6.7.crm-whatsapp-link-queue.spec.js tests/phase7.task7.1.whatsapp-ui-outreach.spec.js tests/phase12.task12.6.outreach-progress.spec.js tests/phase15.task15.2.crm-whatsapp-alignment.spec.js tests/phase15.task15.3.lead-review-hierarchy.spec.js tests/phase14.task14.3.mobile-responsiveness.spec.js --reporter=line`
- Full gate: `npx playwright test tests/ --reporter=line`.
