# PHASE 08 — VOICE CAPTURE

**Status:** Delivered.
**Reconstruction note:** this file was a 0-byte placeholder named `PHASE-08-PWA.md`. It was renamed
and written on 2026-12-02 from `voice-capture.js`, `index.html` and the voice specs. The PWA shell
became Phase 9 in the delivered build.

---

## Deliverables (as built)

### `voice-capture.js` (ES module)

- `isVoiceCaptureSupported()` — true only when `window.SpeechRecognition`/`webkitSpeechRecognition`
  exists (Chromium-based browsers, secure context).
- `startVoiceCapture({ lang, onInterim, onResult, onError, onStateChange })` — wraps recognition with
  `continuous = true`, `interimResults = true`, and a **4,500 ms silence hold** so a pause between
  the name and the phone number does not end the session early. Returns `{ stop() }`.
- `normalizeSpokenDigits(text)` — maps spoken digit words ("nine eight seven…") and common
  separators to digits.
- `parseVoiceLeadTranscript(transcript)` — returns `{ name, whatsapp }` (digits-normalized number).

### UI wiring (`index.html`)

- Module import exposes `window.ClientHubVoice` (`isSupported`, `start`, `parse`) and dispatches
  `clienthub:voice-ready`.
- `attachVoiceDefaultsToLeadBindingApp` adds `voiceListening`, `voiceStatusText`, `_voiceSession` and
  `toggleVoiceCapture()` to the Alpine state. On a result it fills `lead.name` / `lead.phone` and
  calls `markDirty`, so dirty-field protection still applies.
- Unsupported browsers get an inline message telling the user to enter Name and WhatsApp manually —
  no exception, no broken button.

## Artifacts

| File | Role |
| :--- | :--- |
| `voice-capture.js` | Recognition wrapper, digit normalization, transcript parsing |
| `index.html` | `ClientHubVoice` exposure, `toggleVoiceCapture`, status text |

## Verification

```bash
npx playwright test tests/phase8.voice-capture.spec.js
npx playwright test tests/phase10.voice-pause-and-reset.spec.js
```

The specs stub `SpeechRecognition`, feed a transcript containing a pause, and assert that Name and
WhatsApp are autofilled and that reset clears both.

## Known deviations

- Voice capture is Chromium-only in practice (Web Speech API); Firefox/Safari paths are untested.
- Recognition is deliberately not auto-started; the user presses the voice button.
