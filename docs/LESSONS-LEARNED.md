# ClientHub — Lessons Learned

**Last updated:** 2026-12-01

Append new entries here as they are discovered. Keep each entry short, concrete and tied to
something that actually happened in this repository. Do not record speculation.

---

## PowerShell / shell

- **Run commands directly.** `npx playwright test …`, `node --check file.js` and `git …` all work
  as-is. Avoid `>>` continuation prompts and deeply nested quoting.
- **Write files with single-quoted here-strings** (`@' … '@`) or the file-writing tool, then
  validate immediately. Files must be **UTF-8 without BOM**.
- **`node --check` only on JavaScript.** `index.html` is HTML — `node --check index.html` fails and
  tells you nothing.
- **Prove read-only work.** `git status --porcelain` before and after an audit. It is the only
  reliable evidence that nothing was written (test runs mutate `test-results/`, which is ignored).
- **Long logs:** `Get-Content <log> -Tail 12` for the summary, `Measure-Object -Line` for counts,
  `Select-String` for lookups. Do not dump whole logs into context.
- **Path quoting:** repository path contains spaces ("WhatsApp Marketing and Automation Suite").
  Always quote absolute paths.

---

## Playwright guardrails

- **One config, one server.** `playwright.config.js` starts `npx serve .` on port 3000 with
  `reuseExistingServer: true`. There is no `projects` block, so everything runs in default Chromium.
- **Do not touch passing specs.** Add a new spec for each task; never rewrite an existing green one
  to make a change fit.
- **Worker unit tests load source as text.** The pattern is `fs.readFileSync(...)` + `new Function('window', code)`
  inside `page.evaluate`, then call the returned API. This is why worker helpers must stay pure and
  browser-safe — `phase5.task5.3` asserts `ocr.worker.js` contains no `localStorage`, `indexedDB` or
  `fetch(`. Keep it that way.
- **Two-step gate.** Run the targeted spec first (fast signal), then `npx playwright test` (full gate)
  before recommending a commit.
- **UI tests drive real DOM ids.** `#lead-name`, `#lead-phone`, `#lead-email`, `#lead-company`,
  `#lead-notes`, `#ocr-status`, `#confidence`, `#is-valid`, `#saved-leads-list`, `#queue-*`,
  `#whatsapp-*`, `#backup-reminder-*`. Renaming an id silently breaks a spec.
- **Alpine state is reached through the panel.** `window.Alpine.$data(document.getElementById('clienthub-lead-panel'))`.
- **Fallback mode is a tested behaviour, not a failure.** Tests accept `READY` without models.
  Do not "fix" the 2,000 ms timeout fallback without updating the specs that rely on it.
- **Evidence discipline.** `test-results/.last-run.json` is current; `test-logs/*.log` may be stale.

---

## OCR lessons

- **The worker URL is the contract.** `workerBaseUrl` handles the `blob:` case by falling back to
  `self.origin`; every model and WASM path is built with `new URL(relative, workerBaseUrl)`.
  A wrong base silently turns into a 404, which is caught and downgraded to fallback mode — the UI
  still says "READY", so **verify model URLs explicitly** rather than trusting the status.
- **Silent fallback hides real failures.** `handleInit` catches everything and posts
  `READY — Initialized in offline fallback mode`. That is intentional graceful degradation, but it
  means a missing 111 MB model looks identical to a working install. Log the distinction.
- **Threads must stay at 1.** `ort.env.wasm.numThreads = 1` avoids requiring cross-origin isolation
  and `SharedArrayBuffer`. Raising it needs COOP/COEP headers and will break `npx serve` and Netlify.
- **Detection preprocessing:** dimensions rounded to multiples of 32, longest side ≤ 960,
  ImageNet normalization (mean `[0.485,0.456,0.406]`, std `[0.229,0.224,0.225]`), NCHW.
- **Recognition preprocessing:** fixed 48 × 320, `(pixel/255 - 0.5) / 0.5`, CHW with
  `destIdx = y * targetW + x`. Getting HWC/CHW wrong produces plausible-looking garbage, not a crash.
- **CTC order matters:** drop index 0 (blank) **before** collapsing consecutive duplicates; map the
  survivor through the dictionary. Reversing the order merges distinct characters.
- **Dictionary size must match the model.** `CHARACTER_DICT` currently holds 63 ASCII entries, so
  every non-Latin glyph is discarded. Extending it requires the full `ppocr_keys_v1` list **and** a
  matching recognition model class count; a mismatch decodes to nonsense.
- **Confidence is deterministic and field-based**, 25 points each for name/email/phone/company.
  It is not a model probability — never present it as one.
- **Normalization precedes validation.** `normalizeLead` collapses whitespace and lowercases email
  before `buildLeadValidationResult` runs, so validators see stable input.
- **Model weight dominates offline cost.** 111 MB recognition ONNX versus 4.7 MB detection. Any
  offline-cache strategy must be judged against the recognition file, not the detection file.

---

## File naming conventions

- **Root modules:** `crm-lead-*.js` (schema, store, dedup, export, import), `crm-whatsapp-*.js`
  (link, queue), `ocr-review-workflow.js`, `voice-capture.js`, `ocr.worker.js`, `sw.js`,
  `index.html`.
- **Specs:** `tests/phase<N>.task<N>.<M>.<kebab-description>.spec.js`
  (e.g. `phase6.task6.3b.crm-dedup-ui-wiring.spec.js`). Letter suffixes (`6.3b`) are used for
  follow-up tasks within the same number.
- **Task docs:** `docs/TASK-0N.M-NAME.md`; phase docs: `docs/PHASE-0N-NAME.md`.
  Keep the extension single — `PHASE-04-TEXT-RECOGNITION.md.md` is a known mistake.
- **Globals:** `window.ClientHub<Area>` — `ClientHubLeadSchema`, `ClientHubLeadStore`,
  `ClientHubLeadDedup`, `ClientHubLeadExport`, `ClientHubLeadImport`, `ClientHubWhatsAppLink`,
  `ClientHubWhatsAppQueue`, `ClientHubReviewWorkflow`, `ClientHubVoice`.
- **DOM ids:** kebab-case, prefixed by area (`lead-*`, `queue-*`, `whatsapp-*`, `backup-reminder-*`,
  `saved-leads-*`, `counter-*`). Tests and Alpine bindings both depend on them.
- **No build step.** Vendor libraries live prebuilt in `vendor/` (`alpine.min.js`, `tailwind.css`,
  `ort/`). Never introduce a bundler or CDN dependency.

---

## Known regressions

- **`44a5d98` removed the card-scan and live-camera HTML but left dangling markup and references.**
  Result: orphan `</div>` at `index.html:100`, plus `$refs.ocrImageInput` / `#ocr-image-input`
  pointing at elements that no longer exist. Symptom: `triggerFilePicker()` is a no-op.
- **`31c759c` deleted the phase 1–4 worker specs** (`ocr.worker.skeleton.spec.js`,
  `ocr.worker.phase2/3/4*.spec.js`, …). `test-logs/regression-145-passed.log` still lists them and
  reports "145 passed". That log is historical only — never cite it as current evidence.
- **Model path drift.** The worker was pointed at `./vendor/ort/ch_PP-OCRv4_*_infer.onnx` while the
  actual files stayed in `./models/` under different names. Nothing failed loudly; the app simply
  fell back. Symptom: OCR status reaches `READY` but no text is ever produced.
- **Worker/UI contract drift.** Worker emits `{ status }`; the UI switches on `{ type }`. Symptom:
  status badge stays at `LOADING`/`RUNNING` and results never render live, while the
  `applyWorkerCompletePayload` unit path still passes.
- **Duplicated voice wiring.** The `attachVoiceDefaultsToLeadBindingApp` IIFE exists twice
  (`index.html:1232-1281`, `1292-1341`), so `toggleVoiceCapture` is wrapped twice. Adding a third
  copy is never the fix — edit in place.
- **Service-worker cache pinning.** `sw.js` uses `CACHE_NAME = 'clienthub-v9-cache'` and
  `skipWaiting` + `clients.claim`. Any change to a precached asset without a `CACHE_NAME` bump
  leaves returning users on stale files, which looks like "my fix didn't apply".
- **`HEAVY_ASSETS` caching is best-effort** (`Promise.allSettled`). A failed 111 MB model download
  does not abort install — by design, but it also does not retry until the next `fetch`.

---

## Working agreements

- One task at a time. Smallest safe change. Never batch roadmap items.
- Read `DESIGN.md`, this project context, and these lessons before implementing.
- Verify facts against the repository; `DESIGN.md` and `README.md` are both out of date in places.
- Stop and investigate on any failing test. Do not continue into a later task.
- Update `docs/CLIENTHUB-PROJECT-CONTEXT.md` and this file whenever a lesson or status changes.
