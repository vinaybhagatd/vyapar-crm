# PHASE 09 — MOBILE PWA SHELL

**Status:** Delivered.
**Reconstruction note:** this file was a 0-byte placeholder named `PHASE-09-TESTING.md`. It was
renamed and written on 2026-12-02 from `manifest.json`, `sw.js` and `tests/phase9.mobile-pwa`.
Testing is not a phase — the Playwright suite is the standing gate.

---

## Deliverables (as built)

### Installability (`manifest.json`)

```json
{
  "name": "ClientHub - Voice CRM & WhatsApp Outreach",
  "short_name": "ClientHub",
  "start_url": "/index.html",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#f8fafc",
  "theme_color": "#059669",
  "icons": ["/icons/icon-192.png", "/icons/icon-512.png"]
}
```

Both icons are present and declared `any maskable`.

### Offline cache (`sw.js`)

- Cache name `clienthub-v12-cache`.
- `CORE_ASSETS` (shell, Tailwind/Alpine, ORT JS and `.mjs` glue, worker, dictionary, CRM modules,
  voice module) are cached with `addAll` — failure aborts install.
- `HEAVY_ASSETS` (WASM binaries and both `.onnx` models) use `add(asset).catch(...)` inside
  `Promise.allSettled`, so a slow model download never blocks install.
- `install` calls `skipWaiting()`; `activate` deletes older caches and calls `clients.claim()`.
- `fetch` is cache-first with background revalidation; `/sw.js` itself bypasses the cache.
- `netlify.toml` sends `Cache-Control: no-cache, no-store, must-revalidate` for `/sw.js`.

### Mobile layout

- Mobile-first Tailwind layout, single column, no horizontal overflow at 375 px width.
- Fixed bottom navigation `#clienthub-bottom-nav` with 44 px minimum touch targets.
- Viewport meta tag present; theme colour matches the manifest.

## Artifacts

| File | Role |
| :--- | :--- |
| `manifest.json` | Installability metadata and icons |
| `sw.js` | Offline cache, install/activate/fetch handlers |
| `icons/icon-192.png`, `icons/icon-512.png` | PWA icons (small placeholder PNGs) |
| `netlify.toml` | `no-store` for `/sw.js` |
| `index.html` | Responsive layout, bottom nav |

## Verification

```bash
npx playwright test tests/phase9.mobile-pwa.spec.js
```

Asserts no horizontal overflow in a mobile viewport and that the manifest is exposed with the
expected fields.

## Known deviations

- Icons are small placeholder PNGs (546 B and 1.9 KB); a designed icon set is still pending.
- `.mjs` must be served as JavaScript by the host, or the ORT WASM backend is unavailable and OCR
  silently falls back.
- Any change to a precached file requires a `CACHE_NAME` bump, or returning users keep stale assets.
