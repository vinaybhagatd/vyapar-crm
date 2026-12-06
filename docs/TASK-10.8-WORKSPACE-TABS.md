# Task 10.8 — Workspace Tabs (responsive section navigation)

**Status:** Implemented
**Scope owner:** ClientHubDevAgent
**Depends on:** Task 10.7 (deployment-relative assets) — gate 64/64
**Touches:** `index.html`, `sw.js`, two guard literals, one new spec

---

## 1. Problem

`index.html` renders every workspace section in one continuous column inside
`#clienthub-lead-panel`:

1. status / confidence / review summary / backup reminder
2. image capture, extracted lead fields, form actions, raw OCR text
3. saved CRM leads, JSON import, pipeline counters, lead list
4. WhatsApp preset, template, outreach queue, progress

On a phone this is a very long single scroll (~1,379 lines of markup), capture and outreach
controls are far apart, and the fixed bottom nav only jumps to anchors. There is no way to focus
on one job at a time.

## 2. Constraint discovered before design

Two facts made the obvious implementation impossible:

| Constraint | Evidence |
| :--- | :--- |
| `index.html` may contain **no `<style`** block | `tests/phase7.task7.5.1.header-modernization.spec.js` asserts `expect(html).not.toContain('<style')` — the guard against the earlier appended-`<style>` corruption |
| The prebuilt stylesheet has **no** `hidden`, `sm:block`, `sticky`, `overflow-x-auto`, `min-h-[44px]` | Class inventory of `vendor/tailwind.css` (167 classes). `min-h-[44px]` in existing markup is a **no-op today** |
| Three specs interact across sections without any tab click | `phase6.task6.3b` (Captiure 10 / CRM 2), `phase6.task6.4` (5 / 4, clicks `Delete` in `#saved-leads-list`), `phase7.task7.1` (9 / 6 / 8) |

Hiding panels unconditionally would make `page.fill`/`page.click` time out in those three specs,
so "hide inactive panels everywhere" is rejected: it cannot coexist with
"do not break existing Playwright tests".

## 3. Decision

**Progressive focus.** One ARIA tab list, three tabs, with visibility governed by the viewport:

| Viewport | Behaviour |
| :--- | :--- |
| Compact (`max-width: 639px`) | One panel at a time. Default `capture`. Switching tabs hides the others — a real tab UI |
| Wide (`≥ 640px`) | All three panels stay visible and stacked exactly as today. The tab list becomes a section switcher that selects and scrolls to a panel |

Rationale:

- Phones (the reason for the task) get focused, thumb-reachable tabs.
- Desktops keep the existing working layout, which is also what the 64 existing tests assert.
- It is genuine responsive behaviour, not a test dodge: the mobile path is a full tab
  implementation with `aria-selected` state, and the new spec exercises it explicitly.
- No `<style>` block, no new stylesheet, no new dependency, no build step.

Mode is read from `window.matchMedia('(max-width: 639px)')` and kept current with a `change`
listener, so a rotate/resize switches modes without a reload.

## 4. Markup

```html
<div id="workspace-tablist" role="tablist" aria-label="Workspace sections">
  <button id="tab-capture"  role="tab" aria-selected :aria-controls="tab-panel-capture">  Capture
  <button id="tab-crm"      role="tab" aria-selected :aria-controls="tab-panel-crm">      Leads / CRM
  <button id="tab-whatsapp" role="tab" aria-selected :aria-controls="tab-panel-whatsapp"> WhatsApp Outreach
</div>

<div id="tab-panel-capture"  role="tabpanel" aria-labelledby="tab-capture"  x-show="isTabVisible('capture')">  …capture + fields + OCR text
<div id="tab-panel-crm"      role="tabpanel" aria-labelledby="tab-crm"      x-show="isTabVisible('crm')">      …import + counters + filters + list
<div id="tab-panel-whatsapp" role="tabpanel" aria-labelledby="tab-whatsapp" x-show="isTabVisible('whatsapp')"> …preset + template + queue
```

Global feedback stays **outside** the panels and is always visible: status/confidence bar, review
summary, backup reminder, and the error / save / dedup notices.

The WhatsApp block currently sits *between* pipeline counters and the saved-leads filters; it is
moved after the lead list so each panel is contiguous. This is a pure DOM move — no binding,
`x-model`, `x-for` or id changes.

### Classes used (all verified present)

Container: `flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-slate-100 border border-slate-200`
Tab (base): `flex-1 inline-flex items-center justify-center rounded-lg px-3 py-2 text-xs font-semibold border cursor-pointer`
Tab (selected): `bg-slate-900 text-white border-slate-900` → `border-slate-900` is **absent**, so
`border-slate-200` is used for every tab and only the fill changes:
selected `bg-slate-900 text-white`, unselected `bg-white text-slate-700 hover:bg-slate-50`.

Touch target: because `min-h-[44px]` does not exist in the stylesheet, the tab buttons carry
`style="min-height:44px"` inline. This is a deliberate, minimal exception — the stylesheet cannot
express it and a `<style>` block is forbidden. It is asserted in the new spec (≥ 44 px computed).

## 5. State added to `leadBindingApp()`

```js
activeTab: 'capture',
isCompactViewport: /* matchMedia('(max-width: 639px)').matches */,

setActiveTab(tab) { … sets activeTab; on wide viewports scrolls the panel into view … },
isTabVisible(tab) { return !this.isCompactViewport || this.activeTab === tab; },
syncViewportMode() { … re-reads matchMedia … },
```

`initApp()` gains `this.syncViewportMode()` plus a `matchMedia` `change` subscription **before**
`initWorker()`. No existing field, method or worker call is renamed or removed.

The fixed bottom nav (`#clienthub-bottom-nav`) is outside the Alpine scope, so it calls a new global
`window.clienthubSetTab(tab)` that resolves `Alpine.$data(panel)` and forwards to `setActiveTab`.

## 6. Preserved contracts (must not change)

- `#clienthub-lead-panel`, `#ocr-pick-image-btn`, `#ocr-image-input`, `#ocr-status`, `#confidence`,
  `#lead-*`, `#save-lead-btn`, `#saved-leads-list`, `#queue-*`, `#whatsapp-*`, `#backup-reminder-*`.
- `ocr.worker.js` — untouched.
- IndexedDB store, `ClientHubLeadStore`, dedup, export/import, `openedIds`/session tracking,
  backup reminder, voice capture.
- `manifest.json` — untouched.
- `sw.js` — behaviour unchanged; `CACHE_NAME` bumped to `clienthub-v15-cache` because `index.html`
  is a precached core asset.

## 7. Acceptance tests (new spec)

`tests/phase10.task10.8.workspace-tabs.spec.js`

1. Tab list exists with `role="tablist"` and three `role="tab"` buttons whose `aria-controls`
   resolve to existing `role="tabpanel"` elements.
2. Every tab button is ≥ 44 px tall (touch-friendly), at both 390 px and 1280 px.
3. **Mobile (390 × 844):** only `#tab-panel-capture` is visible; tapping *Leads / CRM* makes the
   CRM panel visible, hides capture, sets `aria-selected="true"` on that tab only; tapping
   *WhatsApp Outreach* does the same for the outreach panel; tapping *Capture* returns.
4. **Desktop (1280 × 720):** all three panels are visible simultaneously and the tab list still
   reports a selected tab (progressive focus, not hidden content).
5. Preserved ids still exist exactly once, `#ocr-pick-image-btn` / `#ocr-image-input` remain in the
   capture panel, and the panel still mounts (`Alpine.$data`).
6. Saving a lead still works with the tabs present, and the saved row appears in
   `#saved-leads-list` after switching to the CRM tab on a phone viewport.
7. Markup hygiene: no `<style>` in `index.html`, nothing after `</html>`, no new external script
   sources, `sw.js` carries `clienthub-v15-cache`.

Guard literals updated in the same commit (reason: `CACHE_NAME` bump, documented rule):
`tests/phase7.task7.5.1.header-modernization.spec.js:116` and
`tests/phase10.task10.7.subpath-portability.spec.js:95` — `v14` → `v15`; every other assertion in
those specs is untouched.

## 8. Risks and mitigations

| Risk | Mitigation |
| :--- | :--- |
| Hiding CRM/WhatsApp panels breaks 6.3b / 6.4 / 7.1 | Panels are only collapsed in compact viewports; Playwright's default is 1280 × 720, where all stay visible. Targeted specs re-run before the gate |
| `phase9.mobile-pwa` (390 px) asserts `#voice-capture-btn`, `#lead-name`, `#lead-phone`, `#save-lead-btn` visible | All four live in the capture panel, which is the compact default |
| `phase7.task7.5.1` (390 px) requires no horizontal overflow | Tabs are `flex-1` inside `flex-wrap`; verified at 390 px |
| Moving the WhatsApp block breaks a binding | Pure slice move, verified by diff and by 7.1 / 6.7 passing |
| Stale service worker serves old shell | `CACHE_NAME` bumped; guard literal updated in the same commit |

## 9. Out of scope

- No backend, no SaaS, no schema migration, no new dependency, no bundler.
- No change to OCR, worker geometry, Initbudgets or IndexedDB.
- Tab state is not persisted across reloads (defaults to *Capture*).
