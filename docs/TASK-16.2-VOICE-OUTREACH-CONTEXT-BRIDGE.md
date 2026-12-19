# TASK 16.2 - Voice Capture to WhatsApp outreach context bridge

**Status:** Complete - verified 2026-12-19 (not pushed)
**Depends on:** Task 16.1 (outreach preset packs, context tokens, sticky Event field, local preset outcomes), Phase 8 voice capture, Phase 10 pause-tolerant voice capture
**Scope:** Let an Indian founder / AI builder / MSME owner speak one networking recap into the existing offline Voice Capture button and land both the lead and the WhatsApp outreach context: name, WhatsApp number, company, role (`{{jobTitle}}`), event (`{{event}}`), 1-line hook (`{{hook}}`) and proof (`{{proof}}`). No backend, no new dependency, no external asset, no microphone API changes.

---

## 1. Audit findings (2026-12-19)

| # | Finding | Evidence |
| :-- | :--- | :--- |
| P1 | Voice Capture only understands Name + WhatsApp. | `voice-capture.js` `parseVoiceLeadTranscript` returns `{ name, whatsapp, rawTranscript }`; Alpine `toggleVoiceCapture` writes only `lead.name` and `lead.phone`. |
| P1 | The outreach composer cannot receive captured context. | Task 16.1 added `whatsappEventContext` (sticky `localStorage`), `whatsappHookNote` and `whatsappProofPoint`, but nothing pre-fills them from Capture. |
| P2 | `{{jobTitle}}` is supported by the interpolation API but has no composer input. | `resolveTokenValues` reads `JobTitle` / `jobTitle`, `whatsappPreviewMessage` / queue / URL pass only `event`, `hook`, `proof`; there is no `#whatsapp-job-title` field. |
| Contract | Legacy spoken name + number transcripts and Reset Lead must keep working. | Phase 8 and Phase 10 specs pin `parse('Rohan Rohan WhatsApp ...')`, mocked `ClientHubVoice.start`, `#lead-name` / `#lead-phone` autofill, Reset Lead clears fields. The held-SpeechRecognition wrapper also calls `onResult`. |
| Contract | Composer guards: 5 token chips, 2 checkbox rows, 44 px mobile controls, no raw tokens in preview / `wa.me` URL. | Phase 14.3, 15.2, 16.1 specs. |

## 2. Design decisions

### 2.1 Spoken format (`voice-capture.js`)

Keep the existing free-form name + phone start; optional outreach labels follow in any order:

```text
<Name> WhatsApp <number>, company <company>, role <role>, event <event>, hook <one-line note>, proof <result>
```

Recognised labels (case-insensitive, optional `is` / `:`):

| Field | Spoken triggers |
| :--- | :--- |
| `event` | `met at ...`, `met you at ...`, `at the event ...`, `event ...` |
| `company` | `company ...`, `business ...`, `works at ...`, `working at ...` |
| `jobTitle` | `job title ...`, `role ...`, `designation ...`, `works as ...` |
| `hook` | `one-line hook ...`, `hook ...`, `note ...` |
| `proof` | `proof point ...`, `proof ...`, `quick result ...`, `result ...` |

- Each label owns the words up to the next recognised label; the name is everything before the first label.
- Phone extraction is unchanged and runs first; the phone span is removed before label splitting so digits never leak into context values.
- Context values trim leading/trailing punctuation, trailing filler (`whatsapp`, `number`, `phone`, `mobile`, `contact`, `and`, `with`, `then`) and collapse whitespace.
- `parseVoiceLeadTranscript` returns the existing keys plus `company`, `jobTitle`, `event`, `hook`, `proof` (empty strings when absent). Transcripts with no labels return exactly the legacy `name` / `whatsapp` split and empty context fields. A new exported `parseVoiceOutreachContext(transcript)` returns just the five context fields for reuse/testing.
- Values are capped at 160 characters each to keep spoken rambles from blowing up the `wa.me` URL (the URL builder still caps the whole message at 900).

### 2.2 Capture-to-composer wiring (`index.html`)

- Alpine state adds `whatsappJobTitle: ''`.
- Voice `onResult` (both the main component method and the deferred `attachVoiceDefaults` fallback) applies:
  - `name` -> `lead.name` + `markDirty('name')` (existing)
  - `whatsapp` -> `lead.phone` + `markDirty('phone')` (existing)
  - `company` -> `lead.company` + `markDirty('company')`
  - `jobTitle` -> `whatsappJobTitle`
  - `event` -> `whatsappEventContext` + `rememberWhatsAppEventContext()` (sticky `clienthub_whatsapp_event_context`)
  - `hook` -> `whatsappHookNote`
  - `proof` -> `whatsappProofPoint`
- Empty parsed fields never overwrite existing composer values. Existing 800 ms debounce remains in the main flow.
- `#voice-capture-status` keeps `Captured: <name> | <phone>` and appends ` + company, event, hook, proof, role` for the fields present.
- A compact `ch-help` tip under the capture actions documents the spoken format.
- `Reset Lead` continues to clear capture fields only; sticky composer context is session outreach state and is not wiped by Reset Lead.
- Composer adds `#whatsapp-job-title` inside the existing `.ch-wa-context` 2-column grid (Event, Role, Hook, Proof — no `sm:col-span-2`), using existing utility classes only (no new CSS).
- `whatsappPreviewMessage`, `getLeadWhatsAppUrl`, `buildOutreachQueue` options and `applyWhatsAppPreset` pass `jobTitle: this.whatsappJobTitle` alongside `event`, `hook`, `proof`, so `{{jobTitle}}` resolves in preview and saved-lead `wa.me` URLs too.

### 2.3 Offline cache

`index.html` and `voice-capture.js` are precached; `sw.js` advances `clienthub-v33-cache` -> `clienthub-v34-cache`. All existing cache-literal pins in 15 specs are updated; the new spec asserts v34 present and v33 absent.

## 3. Scope review

### In scope

1. `voice-capture.js`: label parser + `parseVoiceOutreachContext`, enriched `parseVoiceLeadTranscript`.
2. `index.html`: `whatsappJobTitle` state, `#whatsapp-job-title` field, voice result apply wiring in both paths, capture help tip, pass `jobTitle` through preview / link / queue.
3. `sw.js`: `clienthub-v34-cache`.
4. Spec cache-pin updates (`clienthub-v33-cache` -> `clienthub-v34-cache`).
5. New `tests/phase16.task16.2.voice-outreach-context-bridge.spec.js`.
6. Task / project memory documentation.

### Out of scope

- Changing Web Speech API setup, hold/silence wrapper, permissions, or error copy.
- Adding new composer CSS helpers, new token chips, or changing the 5 chip / 2 checkbox / 4 saved-lead-action guards.
- Saving event / hook / proof onto the IndexedDB lead record or into exports.
- Native / backend transcription, external APIs, new dependencies.

## 4. Acceptance criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | `parseVoiceLeadTranscript` returns `company`, `jobTitle`, `event`, `hook`, `proof` from labelled speech, caps each at 160 chars, and preserves legacy name/phone results for unlabelled speech. | Pass |
| AC2 | Mocked voice result fills `#lead-name`, `#lead-phone`, `#lead-company` and the WhatsApp composer `#whatsapp-event-context` (sticky), `#whatsapp-job-title`, `#whatsapp-hook-note`, `#whatsapp-proof-point`; status lists the captured context. | Pass |
| AC3 | Composer preview and saved-lead `wa.me` URL interpolate `{{name}}`, `{{company}}`, `{{jobTitle}}`, `{{event}}`, `{{hook}}`, `{{proof}}` with no raw token or double space; empty later voice result does not overwrite existing context. | Pass |
| AC4 | Capture help tip is visible, Reset Lead still clears capture fields, composer field is 44 px on 320 / 390 with zero overflow, and the existing 5 chips / 2 checkbox rows remain. | Pass |
| AC5 | `sw.js` uses `clienthub-v34-cache`, old pins are gone, and the full Playwright gate stays green. | Pass |

## 5. Verification

- `node --check voice-capture.js` (ESM syntax accepted by node --check) plus `node --check` on the new spec.
- Targeted: `npx playwright test tests/phase16.task16.2.voice-outreach-context-bridge.spec.js tests/phase8.voice-capture.spec.js tests/phase10.voice-pause-and-reset.spec.js tests/phase16.task16.1.whatsapp-outreach-presets.spec.js tests/phase15.task15.2.crm-whatsapp-alignment.spec.js --reporter=line`
- Full gate: `npx playwright test tests/ --reporter=line`
