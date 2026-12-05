# Task 10.7 — Subpath-portable asset paths

**Status:** implemented (2026-12-05)
**Scope:** `index.html`, `manifest.json`, `sw.js` (cache name), one existing assertion, one new spec

> Written before the change. Facts below were measured against the live deployment, not assumed.

---

## Problem

After Task 10.6 the live site at `https://vinaybhagatd.github.io/vyapar-crm/` serves the real ONNX
models and the OCR worker reports `Models loaded and sessions created successfully` — real
inference, not fallback. But the application is unusable, because every UI asset 404s.

Measured on the live page (headless Chromium, 2026-12-05):

| Observation | Value |
| :--- | :--- |
| `typeof window.Alpine` | `undefined` |
| App mounted (`#clienthub-lead-panel.__x`) | `false` |
| Header computed background | `rgba(0, 0, 0, 0)` (transparent; expected `rgb(15, 23, 42)`) |
| `#ocr-status` | `Status: IDLE` |
| Failed requests | `/vendor/tailwind.css`, `/vendor/alpine.min.js`, `/crm-lead-*.js`, `/ocr-review-workflow.js`, `/crm-whatsapp-*.js`, `/Icon-ClientHub-v1.1.png` |

Root cause: `index.html` references its own assets with **root-absolute** paths (`/vendor/…`,
`/crm-…`). A GitHub Pages *project* site is always served from a subpath (`/vyapar-crm/`), so
those resolve to the domain root and 404. Only the references that are already relative work —
`new Worker('./ocr.worker.js')`, the `./voice-capture.js` module import, and the worker's
`./models/…` URLs — which is precisely why OCR initialises while the UI never does.

The defect was invisible until now because local testing always serves the app from the origin root
(`npx serve .`), where `/vendor/…` happens to be correct. It is recorded as Known Issue 3 in
`docs/CLIENTHUB-PROJECT-CONTEXT.md`.

## Goal

The app must boot identically whether it is served from the origin root (`http://localhost:3000/`)
or from a subpath (`https://…/vyapar-crm/`), with no build step and no server rewrite.

## Non-goals

- No change to OCR, the worker, the models, or any pipeline logic.
- No new dependency, no bundler, no `<base>` tag (a `<base>` tag would silently change hash and
  `x-link` behaviour and is harder to reason about than relative paths).
- No restructuring of `index.html`.

## Change

| File | Change |
| :--- | :--- |
| `index.html` | 13 root-absolute `href`/`src` values → relative (`manifest.json`, `Icon-ClientHub-v1.1.png` ×2, `vendor/tailwind.css`, 8 × `crm-*.js`, `ocr-review-workflow.js`, `vendor/alpine.min.js`) |
| `index.html` | `navigator.serviceWorker.register('/sw.js')` → `register('./sw.js')`, so the SW scope becomes the deployment directory instead of the origin root |
| `manifest.json` | `start_url: "./index.html"`, `scope: "./"`, icons `icons/icon-192.png` and `icons/icon-512.png` |
| `sw.js` | `CACHE_NAME` → `clienthub-v14-cache` (index.html and manifest.json are precached core assets) |
| `tests/phase7.task7.5.1.header-modernization.spec.js` | line 65 asserted `src="/Icon-ClientHub-v1.1.png"`; updated to the relative value. This is a deliberate, stated change to a green spec: the assertion encoded the exact defect being fixed. Every other assertion in that spec is untouched. |

`sw.js` already uses `./`-relative `CORE_ASSETS` and `HEAVY_ASSETS`, so no other precache change is
needed. `ocr.worker.js` already builds model URLs relative to its own script URL.

## Acceptance criteria

1. `index.html` contains no `href="/` or `src="/` asset reference and no `register('/`.
2. `manifest.json` declares a relative `start_url`, a relative `scope` and relative icon sources.
3. `sw.js` `CACHE_NAME` is `clienthub-v14-cache`.
4. Served under a `/vyapar-crm/` prefix, the page loads Alpine, mounts the panel, applies the dark
   header (computed `rgb(15, 23, 42)`) and reaches `#ocr-status` = `Status: READY`.
5. Served at the origin root, every existing spec still passes.
6. Full gate green.

## Verification

```bash
node --check tests/phase10.task10.7.subpath-portability.spec.js
npx playwright test tests/phase10.task10.7.subpath-portability.spec.js
npx playwright test
```

Live check after deploy:

```text
https://vinaybhagatd.github.io/vyapar-crm/index.html
  -> window.Alpine defined, panel mounted, header rgb(15, 23, 42), Status: READY
```

## Risk

The service-worker scope changes from `/` to the deployment directory. On GitHub Pages the old
`/sw.js` registration never succeeded (404), so no stale worker is installed there. On localhost the
scope stays `/`. Existing users are covered by the `CACHE_NAME` bump.
