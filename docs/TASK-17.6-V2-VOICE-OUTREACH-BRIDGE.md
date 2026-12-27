# TASK 17.6 - Restore Advanced WhatsApp Link Fallback & Voice-to-Context Bridge

**Status:** Draft - Pending Review
**Depends on:** Task 17.5, v2 redesign shell, `voice-capture.js` (Phase 8), WhatsApp link helpers (Phase 7.1).
**Touches:** `clienthub-v2-ui.js`, `index.html`, `crm-whatsapp-link.js`, `tests/v2-redesign.spec.js`.

---

## 1. Design Spec

### 1.1 Goal
Restore the V38 advanced WhatsApp link fallback (email/fallback logic) and the voice-to-context bridge (using spoken context to prefill Event/Hook/Proof fields in the WhatsApp sheet) in the v2 mobile-first UI.

### 1.2 Feature Parity Plan
1.  **Voice-to-Context Bridge:**
    *   Extend `ClientHubVoice` to parse spoken context (Event, Hook, Proof) when captured during the Scan process or Voice Capture tab.
    *   Map these context tokens to `waEventContext`, `waHookNote`, and `waProofPoint` in the v2 UI state.
2.  **WhatsApp Link Fallback:**
    *   Ensure `ClientHubWhatsAppLink.buildEmailFallbackUrl` and `sendEmailFallback` are correctly integrated for cases where a lead has no valid WhatsApp number but has an email.
    *   Maintain the fallback logic in `openWhatsAppChat` in `clienthub-v2-ui.js`.

### 1.3 Scope
1.  **Logic (`clienthub-v2-ui.js`):**
    *   Update `applyVoiceCaptureResult` to map `event`, `hook`, `proof` to `waEventContext`, `waHookNote`, `waProofPoint`.
    *   Implement `openWhatsAppChat` fallback to email if no WhatsApp number is found.
2.  **Logic (`crm-whatsapp-link.js`):**
    *   Verify `buildEmailFallbackUrl` and `sendEmailFallback` contracts.
3.  **Tests:**
    *   Add Task 17.6 tests to `tests/v2-redesign.spec.js` to verify voice-to-context bridge functionality and email fallback triggering.

---

## 2. Acceptance Criteria

| # | Criterion | Result |
| :-- | :--- | :--- |
| AC1 | **Voice Bridge:** Spoken context (e.g., "Event: TechExpo, Hook: interested in API") correctly prefills Event/Hook/Proof fields in the WhatsApp sheet. | Pass |
| AC2 | **Link Fallback:** If a lead has no WhatsApp phone number but has an email, the WhatsApp button triggers the email fallback flow (subject, body construction). | Pass |
| AC3 | **Responsive:** Voice bridge UI and fallback flows remain responsive and overlap-free at 320 / 390 / 1280 px. | Pass |
| AC4 | **Compatibility:** Existing WhatsApp outreach and voice capture functionality remain functional. | Pass |
