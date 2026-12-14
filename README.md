# ClientHub

**Offline-first CRM and WhatsApp outreach for business cards.** Scan a card, get a validated lead,
save it locally, and start a WhatsApp conversation — no backend, no account, no cloud.

Formerly published as *Vyapar Partner*; the code, docs and UI now use the ClientHub name.

---

## What it does

1. **Capture** — camera / file picker / pasted screenshot of a business card.
2. **OCR** — PP-OCRv4 detection + recognition running locally in a Web Worker through ONNX Runtime
   Web (WASM). The image never leaves the device.
3. **Extract** — deterministic parsing of name, company, phone and email, with per-field validation
   and a 0–100 confidence score (25 points per valid field).
4. **Review** — `AUTO_READY`, `REVIEW_RECOMMENDED` or `MANUAL_REQUIRED` with a reason summary.
5. **Save** — IndexedDB CRM with deduplication by email/phone, status, notes, follow-up date.
6. **Outreach** — WhatsApp templates with token substitution, single or batched `wa.me` links, and a
   backup reminder.
7. **Voice** — optional speech capture for name and phone number.
8. **Google Reviews** — optional CRM-linked review setup, request tracking, manual review entry,
   response status and rating summaries. This remains an offline/manual workflow rather than a live
   Google Business Profile API feed.

Everything works after the first load, offline, from the service-worker cache.

## Requirements

- A Chromium-based desktop browser (or Chrome on Android) with WebAssembly.
- No Node.js runtime is needed to *use* the app — only to serve it and to run the tests.

## Run locally

```bash
npx serve .          # http://localhost:3000
```

Any static host works, but it must:

- serve `.mjs` as JavaScript and `.wasm` as `application/wasm` (otherwise ONNX Runtime silently
  falls back and OCR produces no text);
- ideally serve `/sw.js` with `no-store` (see `netlify.toml`) so service-worker updates are picked
  up immediately.

## Deployment

- **GitHub Pages:** `.github/workflows/deploy.yml` publishes the repository root on every push to
  `main` (Pages action). Pages serves `.mjs` correctly but ignores custom headers, so `/sw.js`
  relies on the worker's `skipWaiting()` + `clients.claim()` rather than `no-store`.
- **Netlify / any static host:** deploy the repository root; `netlify.toml` adds the `no-store`
  header for `/sw.js`.
- **Netlify private sites:** `Deploy is live` only confirms publication. Team/site SSO or password
  protection may still require team authentication; verify public access separately.

The app is **path-portable**: every UI asset is referenced deployment-relative, so it boots from the
origin root (`http://localhost:3000/`) and from a subpath (`https://…/vyapar-crm/`) without rewrites.

## Tests

```bash
npx playwright test                                  # full gate
npx playwright test tests/phase10.task10.1.ocr-model-wiring.spec.js
npx playwright test tests/phase10.task10.5.ocr-accuracy-breadth.spec.js
```

The suite covers OCR autofill, validation, review tiers, CRM store/dedup/export/import, WhatsApp
links and queue, voice capture, mobile layout, the model-wiring/end-to-end scan path, and
photographed/rotated/non-Latin cards.

## Layout

| Path | Purpose |
| :--- | :--- |
| `index.html` | Alpine.js UI: capture, review summary, CRM, outreach |
| `ocr.worker.js` | Detection → post-processing → recognition → CTC decode → extraction |
| `ocr-image-preprocess.js` | DOM-free deskew and contrast conditioning before detection |
| `ocr-character-dict.js` | 6,625-class PP-OCRv4 character dictionary |
| `ocr-review-workflow.js` | Confidence thresholds and review tiers |
| `crm-lead-*.js` | Schema, IndexedDB store, dedup, export, import |
| `crm-whatsapp-*.js` | `wa.me` links, templates, outreach queue |
| `voice-capture.js` | Speech-to-text lead capture (ES module) |
| `models/` | `det_ppocr_v4.onnx` (≈4.7 MB), `rec_ppocr_v4_int8.onnx` (≈37.6 MB, quantised), float `rec_ppocr_v4.onnx` source (111.6 MB, not fetched) |
| `vendor/ort/` | ONNX Runtime Web + WASM binaries |
| `sw.js` | Offline cache (`clienthub-v14-cache`) |

Design details: [`DESIGN.md`](DESIGN.md). Current state and known issues:
[`docs/CLIENTHUB-PROJECT-CONTEXT.md`](docs/CLIENTHUB-PROJECT-CONTEXT.md).

## Privacy

There is no server component. Card images, OCR output and CRM records stay in the browser
(`IndexedDB`); the only network calls are WhatsApp links the user chooses to open.

## Known limitations

- The quantised recognition model is ~37.6 MB and still dominates the first load and offline cache; it
  is cached best-effort.
- Recognition is tuned for Latin-script business cards; heavily rotated (beyond ±15°), very low-light
  or dense multi-column layouts may need manual correction. Moderate skew and uneven lighting are
  conditioned automatically, and CJK glyphs decode, but the lead parser (name/company heuristics) is
  Latin-oriented.
- Confidence is deterministic (25 points per valid field), not a model probability.
