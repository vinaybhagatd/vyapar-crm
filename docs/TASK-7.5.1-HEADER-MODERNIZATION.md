# Task 7.5.1 — Header Modernization

**Status:** implemented (2026-12-05)
**Scope:** presentation only — the application header (`index.html` line 16)

> This spec was written before the code because no Task 7.5.1 document existed. It describes the
> delivered change; it is not a recovered original plan.

---

## Problem

The header is a flat light bar (`border-b border-slate-200`) sitting inside the lead panel
container. It reads as a page divider rather than an app header, and it carries no visual weight
next to the white panel beneath it.

An earlier local-model attempt "modernized" it by appending ten duplicate `<style>` blocks after
`</html>` (including a global `button { background-color: #4CAF50 }` override) and never touching
the header itself. That change was reverted. This task replaces it with a contained, reviewed edit.

## Goal

Give the header a dark slate identity card that visually anchors the app, while changing nothing
about layout, DOM structure, ids, behaviour, or the offline pipeline.

## Non-goals

- No sticky/fixed positioning. `sticky`, `top-0`, `z-50` and `backdrop-blur` are **not** present in
  the prebuilt stylesheet, so they would render as no-ops.
- No new dependencies, no build step, no `<style>` block, no CSS file.
- No new JavaScript, no Alpine state, no DOM restructuring (the header stays the first child of
  `<main>`).
- No change to the "Offline Ready" pill semantics or the logo asset.

## Hard constraint — prebuilt stylesheet

`vendor/tailwind.css` is a prebuilt 16 KB file with **154 selectors**. A class that is not in that
file renders as nothing. The following were verified present before use:

`bg-slate-900`, `bg-white`, `text-white`, `text-slate-400`, `text-slate-500`, `text-slate-900`,
`rounded-xl`, `rounded-lg`, `rounded-full`, `shadow-sm`, `border`, `border-slate-200`,
`border-emerald-200`, `bg-emerald-50`, `text-emerald-700`, `flex`, `flex-wrap`, `items-center`,
`justify-between`, `gap-2`, `gap-3`, `px-4`, `px-2.5`, `py-0.5`, `p-4`, `w-9`, `h-9`,
`object-cover`, `text-lg`, `text-xs`, `font-bold`, `font-medium`, `tracking-tight`, `inline-flex`.

Verified **absent** and therefore avoided: `max-w-4xl`, `max-w-7xl`, `sticky`, `top-0`, `z-50`,
`backdrop-blur`, `rounded-2xl`, `shadow-xs`, `py-3`, `py-4`.

## Change

```html
<header class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 p-4 shadow-sm">
    <div class="flex items-center gap-3">
        <img src="/Icon-ClientHub-v1.1.png" alt="ClientHub" class="w-9 h-9 rounded-lg object-cover" />
        <div>
            <h1 class="text-lg font-bold tracking-tight text-white">ClientHub</h1>
            <p class="text-xs text-slate-400">Scan contacts and turn high-conversion WhatsApp pitches into a closed deal</p>
        </div>
    </div>
    <span class="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 border border-emerald-200">
        Offline Ready
    </span>
</header>
```

Differences from the previous header, exhaustively:

| Element | Before | After |
| :--- | :--- | :--- |
| `<header>` | `flex items-center justify-between border-b border-slate-200 pb-4` | `flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 p-4 shadow-sm` |
| `<h1>` | `text-slate-900` | `text-white` |
| `<p>` | `text-slate-500` | `text-slate-400` |
| pill | unchanged | unchanged |

`flex-wrap` + `gap-3` keeps the pill from colliding with the title on narrow viewports, which is the
only structural risk in the change.

## Files

| File | Change |
| :--- | :--- |
| `index.html` | header classes only (4 attribute values) |
| `sw.js` | `CACHE_NAME` `clienthub-v12-cache` → `clienthub-v13-cache` (`index.html` is a core precached asset) |
| `tests/phase7.task7.5.1.header-modernization.spec.js` | new acceptance spec |
| `docs/TASK-7.5.1-HEADER-MODERNIZATION.md` | this document |
| `docs/CLIENTHUB-PROJECT-CONTEXT.md` | current-task/status record |

## Acceptance criteria

1. The header is still the first element inside `<main>` and contains the logo, `ClientHub` title,
   the subtitle, and the `Offline Ready` pill.
2. The header's computed background is dark slate and the title is white.
3. No horizontal overflow at 390 × 844.
4. All pre-existing element ids used by other specs remain present (`#clienthub-lead-panel`,
   `#ocr-status`, `#confidence`, `#lead-name`, `#lead-phone`, `#lead-email`, `#lead-company`,
   `#save-lead-btn`, `#voice-capture-btn`).
5. `index.html` contains no `<style>` block and nothing after `</html>`.
6. The full Playwright gate stays green (58 existing + 1 new).

## Verification

```bash
node --check sw.js
node --check tests/phase7.task7.5.1.header-modernization.spec.js
npx playwright test tests/phase7.task7.5.1.header-modernization.spec.js
npx playwright test
```
