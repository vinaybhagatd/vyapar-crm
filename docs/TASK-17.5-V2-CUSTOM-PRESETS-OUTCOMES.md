# TASK 17.5 - Restore Custom Outreach Presets & Outcome Tracking in v2

**Status:** Draft - Pending Review
**Depends on:** v2 redesign shell, existing `crm-whatsapp-presets.js` API, Outreach Queue (Task 17.1/17.4), v2 WhatsApp sheet.
**Touches:** `index.html`, `clienthub-v2-ui.js`, `src/styles/v2.css`, `sw.js`, `tests/v2-redesign.spec.js`.

---

## 1. Design Spec

### 1.1 Goal
Restore V38 custom outreach presets (persistence, save, delete) and outcome tracking (`Replied`, `Won`/`Meeting` recording) in the v2 WhatsApp workflow, reusing the existing `crm-whatsapp-presets.js` IndexedDB API without introducing new top-level nav tabs or permanent inline panels.

### 1.2 Feature Parity Plan
1.  **Preset Management:**
    *   **Persistence:** Use `crm-whatsapp-presets.js` to store custom presets.
    *   **UI:** In `#wa-sheet` scenario-pack area, add the "Save as Custom" UI (Name input, Pack/Stage select, Save/Delete buttons).
    *   **Loading:** Merge custom presets into the `waPresetsForPack` getter in `clienthub-v2-ui.js` using `getWhatsAppPresetsByPack`.
2.  **Outcome Tracking:**
    *   **Opening:** `openNextQueuedLead` and batch open continue to trigger `recordOutcome` for `opened` status in `crm-whatsapp-presets.js`.
    *   **Contacted-Row Actions:** Add `Replied` and `Won / Meeting` action buttons to `#queue-contacted-list` rows. These record the respective outcome via `recordOutcome` and refresh the preset performance data.
3.  **Performance Readout:**
    *   Display `Opened: N • Replied: N (P%) • Meetings: N` within the `#wa-active-preset` readout in `#wa-sheet` whenever a preset (built-in or custom) is selected.

### 1.3 Scope
1.  **HTML/CSS:**
    *   `index.html`: Add `crm-whatsapp-presets.js` script tag. Extend `#wa-sheet` and `#queue-contacted-list` with new UI components.
    *   `src/styles/v2.css`: Add compact styles for preset management fields and contacted-row outcome action buttons.
2.  **Logic (`clienthub-v2-ui.js`):**
    *   Load `ClientHubWhatsAppPresets` into the Alpine component.
    *   Extend `waActivePreset` getter to compute performance stats from IndexedDB.
    *   Add methods for `saveCustomPreset`, `deleteCustomPreset`, and `recordOutcome` actions.
3.  **Infrastructure:**
    *   Bump `sw.js` `CACHE_NAME` to `clienthub-v51-cache` (later raised to `clienthub-v52-cache` with the discovery templates update).
    *   Update all active cache pins in specs and docs.
4.  **Tests:**
    *   Add Task 17.5 tests to `tests/v2-redesign.spec.js` covering custom preset save/delete, outcome recording, and performance readout.

---

## 2. Acceptance Criteria

| # | Criterion |
| :-- | :--- |
| AC1 | **Custom Presets:** Custom presets can be saved (name, pack, stage, template), appear in the `Custom` pack (and their specific pack), and persist across reload. |
| AC2 | **Outcome Recording:** Opening a lead from the queue automatically records `Opened` status. Clicking `Replied` / `Won` on contacted rows updates stats. |
| AC3 | **Performance Readout:** Active preset card correctly displays `Opened` / `Replied` / `Meeting` counts, computed from the IndexedDB store. |
| AC4 | **Responsive:** New preset-management UI and outcome buttons fit within 320 / 390 / 1280 px without horizontal overflow or control clipping. |
| AC5 | **Compatibility:** Existing v2 features (Review pills, scenario packs, template management) remain functional. |
