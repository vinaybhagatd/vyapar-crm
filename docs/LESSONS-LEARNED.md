# ClientHub — Lessons Learned

**Last updated:** 2026-12-18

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
- **Hiding a section breaks actionability, not assertions.** `page.fill` / `page.click` wait for a
  non-empty visible box, so `display:none` makes them time out — but `toContainText` and
  `page.evaluate` keep working on hidden nodes. Before hiding anything, map which specs *interact*
  inside it: `phase6.task6.3b`, `phase6.task6.4` and `phase7.task7.1` click `#saved-leads-list`
  buttons without touching a tab, so a tabbed layout that hides panels at every viewport is not
  compatible with the existing gate.
- **Check the viewport each spec uses before changing responsive behaviour.** Playwright defaults to
  1280 × 720; only `phase7.task7.5.1` and `phase9.mobile-pwa` run at 390 × 844. A layout that shows
  everything on wide viewports and tabs on phones satisfies both without editing a single spec.
- **Probe Alpine 3 with `Alpine.$data(el)`, never `el.__x`.** `__x` is Alpine 2. On Alpine 3.14.8 the
  markers are `_x_dataStack` / `_x_marker`, so an `__x` check reports "not mounted" on a perfectly
  mounted app. This produced a false alarm during Task 10.8 verification.
- **Alpine state is reached through the panel.** `window.Alpine.$data(document.getElementById('clienthub-lead-panel'))`.
- **Fallback mode is a tested behaviour, not a failure.** Tests accept `READY` without models.
  Do not remove the graceful fallback; the model-wiring spec asserts the *success* path separately.
- **Hand-rolled static servers need a real MIME map.** ORT dynamically imports
  `ort-wasm-simd-threaded.jsep.mjs`; serving `.mjs` as `application/octet-stream` yields
  `no available backend found ... Failed to fetch dynamically imported module` and the worker falls
  back. Include `.mjs → text/javascript` (and `.onnx → application/octet-stream`) in spec servers.
- **Send `Content-Length` for large model responses.** A bare `fs.createReadStream(...).pipe(res)`
  makes a multi-megabyte ONNX fetch hang until the init budget expires, which again surfaces as
  fallback mode. `res.writeHead(200, { 'Content-Length': stat.size })` fixes it.
- **Model-loading tests need long timeouts.** A 111 MB ONNX session takes ~5 s locally (the 37.6 MB
  INT8 build ~2.7 s); use `test.setTimeout(180000)` and `waitForFunction` timeouts in the same range
  rather than the default 30 s.
- **Evidence discipline.** `test-results/.last-run.json` is current; `test-logs/*.log` may be stale.

---

## OCR lessons

- **Budget the phase, not the model.** ORT Web fetches its WASM runtime lazily inside the first
  `InferenceSession.create`, so in this worker the *detector* phase carries `jsep.wasm` (29.5 MB) plus
  the detector graph (4.7 MB) = 34.3 MB, while the recogniser phase carries 37.6 MB. A 30 s detector
  budget sized for a 4.7 MB file aborted at ~31 s on a 550 KB/s link — the exact reported symptom.
  Budgets are now 180 s / 300 s with `INIT_BUDGET_FLOOR_BYTES_PER_SEC = 250000` as the stated floor,
  and the spec computes capacity from the real file sizes instead of trusting the number.
- **A timeout only delays *slow* links; hard failures still fail fast.** A 404, a bad graph or
  `ErrorDeviceOutOfMemory` rejects the session promise immediately, so raising a budget to 180 s does
  not leave the UI waiting three minutes when a deployment is genuinely broken.
- **Verify a network-timeout fix with a throttled server, not by reading the constant.** Serving the
  project in 64 KB chunks at 550 KB/s reproduced the failure exactly; after the fix the same run gave
  `detector` at 1.3 s, `recogniser` at 68.1 s and `READY — Models loaded and sessions created
  successfully` at 140.4 s with no fallback. That is the difference between "the number is bigger" and
  "the user's case now works".
- **Precache only the runtime variant the build actually requests.** `HEAVY_ASSETS` listed four WASM
  variants (91 MB); only `ort-wasm-simd-threaded.jsep.wasm` is ever fetched. The other 61.4 MB of
  install traffic competed with worker `INIT` for the same bandwidth on a cold load. Dropping them
  from the precache changes no capability — the files stay in the artifact for an online fetch.
- **The worker URL is the contract.** `workerBaseUrl` handles the `blob:` case by falling back to
  `self.origin`; every model and WASM path is built with `new URL(relative, workerBaseUrl)`.
  A wrong base silently turns into a 404, which is caught and downgraded to fallback mode — the UI
  still says "READY", so **verify model URLs explicitly** rather than trusting the status.
- **The READY message is the only honest signal.** `READY — Models loaded and sessions created
  successfully` means inference is live; `READY — Initialized in offline fallback mode` means it is
  not. When diagnosing OCR problems, read that string first — do not trust the status alone.
- **Read geometry from the session, not from the design doc.** `rec_ppocr_v4.onnx` declares
  `[batch, 3, 32, dynamic width]` and 6,625 output classes, not the `[1,3,48,320]` the spec assumed.
  `session.inputMetadata` is an array of `{ name, isTensor, type, shape }`; dynamic dimensions show
  up as `4294967295` or `p2o.DynamicDimension.N`. Hard-coding 48 made every `RUN_OCR` fail with
  `Got: 48 Expected: 32`.
- **Dictionary size must equal the model's class count.** `rec_ppocr_v4.onnx` emits 6,625 classes:
  `blank` at 0, the 6,623 `ppocr_keys_v1` entries, then a space. A shorter dictionary makes argmax
  indices out of range, so `getCharacterByIndex` returns `null` and characters vanish silently.
- **DB boxes are shrunk kernels, not glyph bounds.** `det_ppocr_v4.onnx` emits a probability map at
  full input resolution whose text regions are roughly half the glyph height. Without padding, the
  crop cuts ascenders/descenders and drops inter-word spaces ("Rahul Sharma" → "RandySharma").
  `padRecognitionBox` adds 50 % height and 4 % width before cropping.
- **Measure boxes before tuning thresholds.** Garbled text looks like a threshold problem but usually
  is not. Print the detected box heights and compare with the drawn font size: 17 px boxes for 35 px
  glyphs means the crop is the bug. Lowering DB `thresh` from 0.3 to 0.15 changed nothing here.
- **Space emission is the weakest link.** The phone line decodes as `+9198765 43210` — the space
  after the country code is lost. Digit-only validators absorb this, so it is cosmetic, but do not
  claim "exact transcription" for arbitrary cards without checking spaces explicitly.
- **Downscale with area averaging.** Nearest-neighbour resampling to a 32 px recognition height
  loses strokes; averaging over the source box recovers them. This alone changed
  "SharmaReiall&Lodistics" into "Sharma Retail & Logistics".
- **Verify with a synthetic card before touching thresholds.** Draw text on a canvas at known
  coordinates, push the `ImageData` through the worker, and read back `text`/`lead`/`validation`.
  Detection threshold, unclip ratio and box padding are then measured, not guessed.
- **Threads must stay at 1.** `ort.env.wasm.numThreads = 1` avoids requiring cross-origin isolation
  and `SharedArrayBuffer`. Raising it needs COOP/COEP headers and will break `npx serve` and Netlify.
- **Detection preprocessing:** dimensions rounded to multiples of 32, longest side ≤ 960,
  ImageNet normalization (mean `[0.485,0.456,0.406]`, std `[0.229,0.224,0.225]`), NCHW.
- **CTC order matters:** drop index 0 (blank) **before** collapsing consecutive duplicates; map the
  survivor through the dictionary. Reversing the order merges distinct characters.
- **Confidence is deterministic and field-based**, 25 points each for name/email/phone/company.
  It is not a model probability — never present it as one.
- **Normalization precedes validation.** `normalizeLead` collapses whitespace and lowercases email
  before `buildLeadValidationResult` runs, so validators see stable input.
- **Model weight dominates offline cost.** The recognition graph dwarfs detection: 111.6 MB float
  versus 4.7 MB, reduced to 37.6 MB with INT8 QDQ (Task 10.4). Any offline-cache strategy must be
  judged against the recognition file, not the detection file.
- **Model load costs ~2.7 s on localhost (INT8) / ~5 s (float).** INIT is intentionally blocking; the
  UI shows `LOADING` during that window. Do not shorten the timeout back to seconds — session
  creation for the recognition graph legitimately takes longer.

---

## Voice Capture lessons

- **Do not apply interim recognition chunks directly to lead fields.** Speech recognition emits
  fragments and repeated alternatives; merge final fragments, deduplicate overlap, wait for a short
  stable window, then update Name and Phone once. Applying every interim chunk creates exactly the
  reported fragmented-name/mobile symptom.
- **Preserve the stable parse window in UI state.** Reset and Stop actions must clear the pending
  timer/session. Otherwise a pending `onResult` callback can refill fields after the user reset the form.
- **Permission handling belongs at the browser boundary.** Before starting recognition, request
  microphone access and translate `NotAllowedError`, `not-allowed`, `no-speech`, and `audio-capture`
  into actionable status text. Unsupported recognition must show a clear manual-entry fallback.

## Google Reviews and Netlify lessons

- **Google Reviews integration is CRM reputation tracking, not a live review feed.** The current
  implementation uses local/manual review records and a direct Google review URL. Do not describe it
  as verified synchronization through the Google Business Profile API.
- **Netlify deploy success does not imply public site access.** A team-wide SSO/private-site policy
  can return `401`/Team protection even after a production deploy reports `ready`. Confirm public
  access separately with `curl.exe -I` and browser verification.
- **Never silently change account-wide Netlify privacy.** The MABS Team has
  `site_sso_login_context: all`; public access requires the team policy or dashboard setting to be
  changed deliberately. The current site should remain private unless the user explicitly requests
  public access.
- **Update the PWA cache name for every deploy that changes precached UI assets.** The deployed
  service worker is now `clienthub-v25-cache`; stale cache names leave returning users on the old UI.

## UI, layout and tabs

- **`index.html` may not contain a `<style>` block.** The 7.5.1 spec asserts
  `expect(html).not.toContain('<style')`, so anything the prebuilt stylesheet cannot express has to be
  inline (`style="…"`) or Alpine state. A new `<style>` block — even a correct one — turns the gate
  red by design, because the same guard blocks the earlier appended-`<style>` corruption.
- **Responsive display utilities do not exist in the vendored build.** `hidden`, `sm:block`,
  `sticky`, `overflow-x-auto`, `min-h-[44px]` and `border-b-2` are all absent (`vendor/tailwind.css`
  has 167 selectors). `min-h-[44px]` is used throughout the markup and has **always been a no-op** —
  the real touch target comes from `px-3 py-2`. Task 10.8's tab buttons therefore carry
  `style="min-height:44px"`; a class could not do it.
- **Verify a class by dumping the stylesheet, not from Tailwind habit.** The class list is
  regenerated by scanning used classes, so the omission is invisible in code review: the class simply
  does nothing at runtime. Dump `.class` selectors and grep before relying on one.
- **Move blocks with a scripted slice plus marker assertions, not a hand-retyped region.** Task 10.8
  moved 115 lines (the WhatsApp controls) out of the middle of the CRM block so each tab panel could
  be contiguous. The safe sequence is: locate exact comment markers, assert exactly one match each,
  assert key ids are inside the slice, slice, re-insert, then assert every moved id appears exactly
  once. Retyping the region by hand invites a silently dropped binding.
- **Keep global feedback outside the tab panels.** Status/confidence, review summary, backup reminder
  and the error / save / dedup notices stay always-visible. Hiding them behind a tab makes a real
  failure (say, an OCR error while the user is on Leads) invisible, which is worse than a long page.
- **Alpine scope decides how a control must be wired.** `#clienthub-bottom-nav` lives outside
  `#clienthub-lead-panel`, so it cannot use `@click`/`x-on` on tab state. It calls a plain global
  (`window.clienthubSetTab`) that resolves `Alpine.$data(panel)` and forwards to the component method,
  with a `scrollIntoView` fallback when Alpine has not mounted.

## Business card scanner lessons (Task 14.1)

- **New stylesheet classes must satisfy two guards at once.** The 7.5.1 spec forbids any `<style>`
  in `index.html`, and the 12.4 Tailwind-build spec requires every static `class="…"` token used in
  the markup to resolve from `vendor/tailwind.css` **or** `src/styles/tokens.css` (it only recognises
  `.ch-*` rules declared there). A separate linked scanner stylesheet failed that check; appending
  `ch-hs-*` rules to `tokens.css` satisfies both without a new asset or cache entry.
- **`#scan-card-btn` must stay the blue `.ch-btn-primary` "Scan Card" button.** Phase 12.2 pins its
  computed background to `rgb(0, 102, 204)` and Phase 6.4 expects a visible button named "Scan Card"
  on load. Pairing it with a separate 72 px white `#scan-shutter-btn` keeps both the HubSpot dock
  look and the existing contract.
- **Keep pinned review actions in the footer.** "Save Lead to CRM" and "Save & Queue WhatsApp" are
  clicked by Phase 6.4; the sticky hub-style header adds "Save Contact" that dispatches the same
  `save-scanned-lead` event rather than replacing them.
- **Do not add a second camera stream lifecycle.** The card scanner uses native
  `<input type="file" accept="image/*" capture="environment">`; live `getUserMedia` preview remains
  owned by `leadBindingApp` (`#ocr-scanner`) in the Capture panel.
- **Legacy scanner rules are dead weight, not dependencies.** `.ch-scanner-viewport`,
  `.ch-scanner-guide` and `.ch-scan-beam` remain in `tokens.css` but are no longer referenced by
  the markup. The legacy `.ch-scanner-*` block previously mentioned `.ch-card`/slate colours avoided
  inside `#clienthub-lead-panel`.
- **Delete shadowed duplicate scripts.** `function cardScannerComponent()` in an earlier `<script>`
  was overwritten by `window.cardScannerComponent` in the next block (and spoke a stale
  `type:'recognize'` protocol). Removing the dead definition leaves one live component.
- **Sticky review header needs narrow-screen tuning.** With `grid-template-columns: 1fr auto 1fr`
  the three controls wrapped at ~320–390 px; `minmax(0, 1fr) auto minmax(0, 1fr)`, clamped title font
  and `white-space: nowrap` keep Retake / Review Contact / Save Contact on one 57 px row without
  horizontal overflow.
- **Current PWA cache:** `clienthub-v26-cache` (Task 14.1). The scanner CSS lives in
  the already-precached `src/styles/tokens.css`, so no `CORE_ASSETS` entry changed — only the cache
  name bump and the pinned literals across the eight guard specs.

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

> Entries marked **FIXED** were repaired by Task 10.1 (2026-12-02) and are kept so the same
> failure mode is recognised quickly if it reappears. The guard is
> `tests/phase10.task10.1.ocr-model-wiring.spec.js`.

- **`44a5d98` removed the card-scan and live-camera HTML but left dangling markup and references.**
  Result: orphan `</div>` at `index.html:100`, plus `$refs.ocrImageInput` / `#ocr-image-input`
  pointing at elements that no longer exist. Symptom: `triggerFilePicker()` is a no-op.
  **FIXED** — stray close tag removed, `#ocr-pick-image-btn` + hidden `#ocr-image-input` restored,
  panel-level paste wired.
- **`31c759c` deleted the phase 1–4 worker specs** (`ocr.worker.skeleton.spec.js`,
  `ocr.worker.phase2/3/4*.spec.js`, …). `test-logs/regression-145-passed.log` still lists them and
  reports "145 passed". That log is historical only — never cite it as current evidence.
- **Model path drift.** The worker was pointed at `./vendor/ort/ch_PP-OCRv4_*_infer.onnx` while the
  actual files stayed in `./models/` under different names. Nothing failed loudly; the app simply
  fell back. Symptom: OCR status reaches `READY` but no text is ever produced.
  **FIXED** — paths now `./models/det_ppocr_v4.onnx` and `./models/rec_ppocr_v4_int8.onnx`, with
  30 s / 120 s init budgets.
- **Worker/UI contract drift.** Worker emits `{ status }`; the UI switches on `{ type }`. Symptom:
  status badge stays at `LOADING`/`RUNNING` and results never render live, while the
  `applyWorkerCompletePayload` unit path still passes.
  **FIXED** — `handleWorkerMessage` dispatches on `status || type`.
- **Silent geometry drift.** Recognition height was pinned to 48 px while the shipped model requires
  32 px, so `RUN_OCR` threw `Got invalid dimensions for input: x ... Got: 48 Expected: 32` and only
  the `ERROR` path was reachable. **FIXED** — height now read from `session.inputMetadata`.
- **Duplicated voice wiring.** The `attachVoiceDefaultsToLeadBindingApp` IIFE existed twice
  (`index.html:1232-1281`, `1292-1341`), so `toggleVoiceCapture` was wrapped twice. Adding a third
  copy is never the fix — edit in place. **FIXED** — single wrapper in the module script, single
  4,500 ms silence constant.
- **Service-worker cache pinning.** `sw.js` uses `CACHE_NAME = 'clienthub-v14-cache'` and
  `skipWaiting` + `clients.claim`. Any change to a precached asset without a `CACHE_NAME` bump
  leaves returning users on stale files, which looks like "my fix didn't apply".
- **`HEAVY_ASSETS` caching is best-effort** (`Promise.allSettled`). A failed model download
  does not abort install — by design, but it also does not retry until the next `fetch`.
- **Deployment MIME drift.** A host that serves `.mjs` as `application/octet-stream` disables the
  ORT WASM backend. Symptom is identical to a missing model: `READY` plus fallback message, and the
  only clue is the worker console line `Failed to fetch dynamically imported module: ...jsep.mjs`.
- **Quantising a Paddle2ONNX model is not one call.** `quantize_static` sees no weights because they
  are `Constant` nodes (lift them to initializers first); its per-channel `DequantizeLinear` output
  needs opset 13 while the model is opset 11 (upgrade, and rewrite attribute-form `Squeeze` to an
  axes input); and it writes `value_info` with the calibration width, which makes ORT log
  `Expected shape from model of {1,80,6625}` on every inference at another width (delete
  `graph.value_info`; shapes are re-inferred at load). All three are handled in
  `scripts/quantize-recognition-model.py`.
- **Judge quantisation by decoded text, not per-timestep argmax.** INT8 weights move a few
  timesteps' argmax, but CTC collapses blank/label flips, so realistic renderings decode to the
  identical string. A strict "argmax must match 100 %" test fails on some crops while the product
  output is unchanged; assert the decoded text, then confirm with the browser end-to-end spec.
- **Build-time tooling is not a runtime dependency.** `scripts/quantize-recognition-model.py` needs
  `onnx`/`onnxruntime`/`Pillow` only to regenerate the asset. Committing both the script and the
  float source keeps the 37.6 MB binary reproducible instead of unexplainable.
- **Deskew before detection, in one coordinate space.** DB returns axis-aligned boxes, so a rolled
  card must be rotated *before* detection; rotating crops afterwards only rotates the garbage. After
  conditioning, detection, box scaling and cropping must all use the conditioned image — mixing
  coordinates silently shifts every box.
- **Estimate skew from gradients, not dark pixels.** A photographed card carries a broad shadow
  gradient; an Otsu/ink mask treats the shadow as ink and drags the baseline estimate away from the
  text rows. Sobel magnitude + a projection-profile score is robust to that and to uneven lighting.
- **Conditioning must be identity-preserving.** If a straight, well-lit card is altered even slightly,
  every existing OCR expectation becomes a moving target. Return the same `ImageData` reference when
  no rotation and no contrast change are needed, and assert that path explicitly.
- **Contrast stretch is one-shot by construction.** After a 1 %/99 % percentile stretch the range is
  already full, so a second pass reports `changed: false`; that property is the guard against
  repeated amplification across scans.
- **CJK was a dictionary fact, not a model fact.** `ppocr_keys_v1` already carries the CJK classes, so
  "non-Latin support" needed evidence (dictionary contains them, CTC round-trips them, the browser
  returns them), not a new decoder. Name/company heuristics remain Latin-oriented — say so instead of
  implying full multilingual extraction.
- **Guard counts are proxies; change them only for the stated reason.** `phase5.task5.2.9` counted
  `importScripts` calls (2) to keep the worker UI-free. Adding the conditioning module made it 3; the
  DOM-free assertions still enforce the actual rule. Note the reason in the commit.
- **Heavy specs contend.** Two specs that each create real ONNX sessions (10.1, 10.5) can exceed
  their timeouts when the machine is also running another suite. Re-run a failure in isolation before
  calling it a regression; the full gate is ~1.3 min on a quiet machine.

---

## Working agreements

- One task at a time. Smallest safe change. Never batch roadmap items.
- **No spec, no code.** If the task number you are given has no document, spec or test in the
  repository, write the design spec first (as Task 7.5.1 did) rather than inventing scope from a
  script someone else left behind.
- **Check the prebuilt stylesheet before using a Tailwind class.** `vendor/tailwind.css` is a 16 KB
  build with only 154 selectors. `max-w-4xl`, `sticky`, `top-0`, `z-50`, `backdrop-blur`,
  `rounded-2xl`, `shadow-xs`, `py-3` and `py-4` are **absent** and render as no-ops. Verify with a
  quick selector dump; do not assume a class works because it is common in Tailwind.
- **Appended `<style>` blocks are corruption, not styling.** A local-model run pasted ten duplicate
  `<style>` blocks after `</html>`, including a global `button` colour override. The 7.5.1 spec now
  asserts the file has no `<style>` and nothing after `</html>`.
- **The ONNX models are Git LFS objects, not ordinary files.** `.gitattributes` routes `*.onnx` to
  LFS, so the git tree stores 132–134-byte pointers and only `git lfs pull` produces the real
  binaries. Any CI checkout must set `lfs: true`; the Pages workflow now does, with a size guard.
  A fresh clone without LFS will "work" until OCR, then silently fall back.
- **A green deploy workflow does not mean the site was published.** `build_type: legacy` makes Pages
  publish a **Jekyll build of the branch tree**, so the artifact from `upload-pages-artifact` is
  never served. Two cheap tells: (1) GitHub creates a second `pages build and deployment` run for
  every push, and (2) any `.md` file returns a Jekyll page — `<meta name="generator" content="Jekyll
  v3.10.0">` — even for a file that is not tracked in the repository. `gh api repos/…/pages` reports
  `build_type`; it must be `workflow`. Verify deployed assets by fetching them and checking byte
  size, never by trusting a green checkmark.
- **A green page is not a working page.** After the models finally deployed, the live app was still
  broken: `index.html` used root-absolute asset paths (`/vendor/alpine.min.js`, `/crm-*.js`,
  `register('/sw.js')`), and a Pages *project* site is served from `/vyapar-crm/`, so every UI asset
  404'd. The worker was already relative, so OCR reported `READY` while `window.Alpine` was
  `undefined` and the panel never mounted — the most misleading combination possible. Always assert
  the app *mounted* (`Alpine.$data(panel)` truthy, header computed background), not merely that a
  status string arrived. Test a subpath deployment, not just the origin root: local `npx serve .`
  hides this class of defect by construction.
- **Guards that pin a literal (cache name, class lists, `importScripts` counts) must be updated in
  the same commit as the bump, and the reason stated.** Specs pin the current cache literal (for
  example `phase7.task7.5.1`, `phase12.task12.2`, `phase12.task12.4`, `phase14.task14.1`); bumping
  `CACHE_NAME` without touching every assertion turns a correct change into a red gate. Change the
  literal, keep every other assertion intact.
- **An unbounded `box-shadow` is not a vignette.** `box-shadow: 0 0 0 9999px` on a reticle paints
  over sibling controls that share the same stacking context, dimming buttons and pills. Use a
  clipped `::before` layer at a lower z-index inside an isolated stage, keep the frame opaque above
  it, and give controls their own z-index; guard computed stacking, not just the CSS string.
- **Compute contrast ratios by role, not by brand colour.** Bright HubSpot accents (`#FF7A59`,
  `#0091AE`, `#00BDA5`) fail AA as text. Keep them for scanline/focus/borders and add ink variants
  for text (>= 4.5:1) and dots (>= 3:1); state the ratio next to the token so the reason survives.
- **Do not bind Alpine `x-init` directly to an async function whose failure is handled in state.**
  When `initScanner()` rejects after a worker failure, Alpine logs an unhandled rejection as a
  `pageerror` even though the UI already shows the error panel. Call it through a wrapper
  (`startScanner()`) that attaches `.catch(() => {})`, and reuse that wrapper for retry.
- **Row tints with CSS transitions need polling in Playwright.** Reading `getComputedStyle` in the
  same tick as an Alpine class change races the 120 ms `background-color` transition; use
  `expect(locator).toHaveCSS(...)` rather than a one-shot `evaluate` snapshot.
- **Size secondary controls with a scoped helper, not by widening every selector.** Existing rules
  already gave CRM/WhatsApp `input`/`select` a 44 px minimum but left buttons, links and checkbox
  inputs small. `.ch-tap` / `.ch-check` in `tokens.css` under `@media (max-width: 639px),
  (pointer: coarse)` fixes only compact/coarse surfaces; desktop fine-pointer `.ch-btn` stays 36 px
  and `.ch-tap` keeps its inline-flex/nowrap base. Mark checkbox labels as the tap target (44 px
  row, 20 px box) rather than inflating the raw checkbox input.
- **Alpine `x-show` on a nested component sees parent scope.** `#ch-card-scanner` keeps its own
  `x-data="cardScannerComponent()"` but can use `!isCompactViewport || activeTab === 'capture'`
  from `leadBindingApp()` because Alpine merges the data stack. Hidden elements remain in DOM, so
  state survives tab switches; keep the global status/review/backup feedback outside panels per
  Task 10.8.
- **Do not assert exact vertical reclamation from a hidden sibling.** Alpine `x-show` sets
  `display: none` without the `hidden` attribute, so Tailwind `space-y` and async OCR hint rows can
  shift the measured delta by 30-50 px. Assert the scanner is hidden, the tablist moves up by most
  of its block (with documented tolerance), and rely on no-overflow / visibility checks instead of
  brittle single-pixel layout snapshots.
- **Primary action above the fold is a DOM-order decision first.** Moving `#ch-card-scanner`
  before the review/backup blocks inside `#clienthub-lead-panel` put the scanner and "Scan Card"
  above the fixed nav at 320/390 px; shrinking CSS alone could not beat 330+ px of pre-scan
  warnings. Keep global feedback outside the tab panels when reordering (Task 10.8 guard).
- **Measure phone layout after async rows settle.** The status bar gains an OCR hint row shortly
  after load (31 px -> 73 px), shifting downstream geometry by ~42 px. Guard with bounded
  assertions (scanner top <= 200, button above nav top) rather than pinning exact pixel offsets.
- **Compact media queries should hide, not delete, desktop-only copy.** Hiding
  `.ch-header__subtitle` under `max-width: 479px` keeps desktop and every existing spec intact;
  removing the node would break the 1280 px visibility check.
- **Migrate palette classes to token helpers, not more legacy utilities.** Every `slate` /
  `amber` / `emerald` / `rose` / `white` class in CRM and WhatsApp was replaced by `ch-*` tokens
  or column-0 helpers (`.ch-list`, `.ch-stat--*`, `.ch-action*`, `.ch-file`, `.ch-text-*`). Keep
  semantic colour to borders / labels only; stat values stay ink, action rests on white and tints
  on hover. The 12.4 class-resolution guard scans static `class="..."` attributes and only finds
  new `.ch-*` names declared at column 0 in `tokens.css`.
- **Let component tokens win over ID overrides.** `#crm-summary-counters > *` previously set
  border / radius / background, which would have masked `.ch-stat--*` borders; keep ID rules to
  layout-only (`min-height`) and let `.ch-stat` own surface / hairline / radius. Likewise move
  legacy `#fbfcff` / `#f8fafc` / `#f7faff` overrides onto `var(--ch-surface-subtle)`.
- **Touch-target helpers need a fine-pointer compact fallback.** Playwright phone tests use
  `isMobile: true` (coarse pointer), so `.ch-btn` / `.ch-action.ch-tap` pass via the coarse rule.
  Add `@media (max-width: 639px)` rules for `.ch-btn` inside the CRM / WhatsApp panels and
  `.ch-action.ch-tap` so narrow desktop windows keep 44 px actions, and cover it with a
  non-mobile context test.
- **A wrapping action row is not a hierarchy.** Compact saved-lead actions wrapped 3 + 1 and left
  Delete orphaned; make the action container an explicit 2 x 2 grid with a hairline divider and
  equal cells so related actions pair deliberately. Check hidden `x-show` actions still collapse
  the grid cleanly.
- **ID overrides beat utility classes and change expected padding.** `#saved-leads-list > div`
  sets `padding: 14px 16px` while review rows use `p-3` (12 px); derive expected inner widths from
  the measured container instead of hardcoding `p-3` math in assertions.
- **Scope row-select sizing with a helper and override both directions.** The existing
  `#tab-panel-crm select` / `#tab-panel-whatsapp select` 44 px rule is right for filters/forms but
  inflated desktop row selects; `.ch-row-status` brings them to 32 px on fine desktop pointers
  and restores 44 px under `(max-width: 639px), (pointer: coarse)`. Verify both branches.
- **Native selects truncate option text when two fields share a narrow phone row.** At 16 px (kept
  to avoid iOS focus zoom) "5 - Excellent" clipped in a 125 px track; rebalancing the two tracks
  to `minmax(128px, 0.95fr) minmax(0, 1fr)` and trimming only that select's right padding to 4 px
  fixed it without shrinking the reviewer input. At 360 px something must still clip slightly;
  prioritize the chosen value over the placeholder.
- **Sharing a band needs a real grid wrapper, and review row status can span rows.** Wrapping the
  Google setup + summary in `.ch-google-top` turned four stacked desktop rows into one 120 px band;
  for review rows, a 2-column grid with the status in column 2 spanning both rows centers the rail
  on desktop and placing it in row 1 on compact puts it beside the author while the text spans
  both columns below.
- **Tighten compact review row vertical padding only, not horizontal rhythm.** Trimming
  `padding-top/bottom` to 8 px kept rows <= 96 px with a 44 px status select while preserving the
  12 px inline inset and the 14 px list radius.
- **A monotonic sequence plus entropy is the simplest fix for generated IDs; leave explicit IDs alone.**
  `normalizeReview` generated `review_YYYYMMDDHHMMSS` from `nowIso` at second resolution, so two
  adds in the same second produced duplicate Alpine `:key` values and
  `Cannot read properties of undefined (reading 'after')`. A module-level counter (base36) plus a
  17-digit millisecond stamp and 6 random chars fixes synchronous loops, cross-tab import batches
  and reloads without touching explicit `ID` / `id`, and legacy stored IDs need no migration.
- **When a helper changes, check whether it is precached before stopping at the code diff.**
  `google-reviews.js` is in `sw.js` `CORE_ASSETS`, so the fix also required `cache v31 -> v32` and
  updating every literal pin in the same commit; verify with `git grep` and a spec that asserts
  the old cache name is gone.
- **Task 16.3 lesson (2026-12-19):** on a static landing page, use a gateway's hosted Payment Link
  instead of shipping API keys; keep the link in one `paymentLink` config value and validate
  `https:`. Use the native `hidden` attribute (not only a Tailwind `hidden` class) for status
  regions so placeholder/error states stay hidden even if the CDN stylesheet fails to load.
- **Task 16.2 lesson (2026-12-19):** when stripping a spoken phone number from a transcript before
  parsing labelled context, remove just the matched phone span (prefix + suffix) instead of
  slicing only the prefix; otherwise labels spoken after the number (`company`, `event`, ...) are
  lost. Keep unlabelled transcripts on the legacy path by returning empty context fields and only
  splitting at the first label when one is present. Voice results must never overwrite an existing
  composer field with an empty string.
- **Task 16.1 lesson (2026-12-19):** when adding per-lead outcome buttons (`Replied`,
  `Won / Meeting`) for outreach presets, keep them in a compact "Contacted this session" list
  inside the WhatsApp panel instead of touching saved-lead rows; Phase 15.3 pins exactly four
  `.ch-action` controls per saved lead. Treat footer toggles as `.ch-action--chip` buttons with
  `aria-pressed` (not `.ch-check` rows) to preserve the two-checkbox guard. Optional tokens must
  be collapsed before interpolation and any unresolved `{{...}}` stripped afterwards; test both
  the preview and the decoded `wa.me` URL. When testing queue outcomes, derive the opened lead ID
  from `queuedContactedIds` rather than assuming record order. New precached scripts require the
  cache bump (`clienthub-v33-cache`) and all 16 literal pins across specs.
- Read `DESIGN.md`, this project context, and these lessons before implementing.
- Verify facts against the repository, not against prose. As of 2026-12-05 `DESIGN.md` (v1.3) and
  `README.md` match the code — but a spec written before a model or asset existed is a hypothesis,
  not a contract. Re-check any spec claim (path, size, shape, cache name) before relying on it.
- When a placeholder document has to be filled after the fact, say so in the file. Reconstructed
  docs describe what ships; they must never imply a surviving original plan.
- Stop and investigate on any failing test. Do not continue into a later task.
- Update `docs/CLIENTHUB-PROJECT-CONTEXT.md` and this file whenever a lesson or status changes.
- **iOS WebKit OCR reload loop is fixed (confirmed 2027-01-02):** commit `6c6ba4d`, tag
  `v2.17.12` — **"ClientHub worked on iPhone and WebKit is terminating and reloading the page
  repeatedly issue is fixed."** On iOS, load the plain WASM ONNX Runtime
  (`vendor/ort/ort.wasm.min.js` + `ort-wasm-simd-threaded.wasm`), never the JSEP/WebGPU bundle
  that spiked memory near 975 MB, and dispose the OCR worker on backgrounding, tab leave, review
  handoff, and reset. Keep the plain runtime pinned in `ocr.worker.js`, `sw.js`
  (`clienthub-v57-cache`), and regression tests including `tests/ios-webkit-ocr.spec.js`.

Never embed a PowerShell here-string delimiter
(@' or '@)
inside another here-string.

Instead:
- Use different quoting
- Escape it
- Or build content from arrays

This prevents:
ParserError
>>
continuation prompts
Unexpected token
Missing string terminator