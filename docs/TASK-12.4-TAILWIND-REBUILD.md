# TASK 12.4 — Rebuild the Vendored Tailwind Artefact

**Status:** implemented
**Depends on:** Task 12.3 (`docs/TASK-12.3-QUICK-ACTIONS.md`)
**Touches:** `index.html` (dead classes removed), new `src/styles/tailwind.input.css`, `vendor/tailwind.css` (regenerated), `sw.js` (cache v18), cache pins in four specs, new `tests/phase12.task12.4.tailwind-build.spec.js`

---

## 1. Build prompt

`vendor/tailwind.css` is a 16 KB prebuilt Tailwind v3 artefact that no longer matches the markup:
131 of the 167 utility classes used in `index.html` have a rule, **36 do not**. Those 36 are dead
today, but any future rebuild would switch them on silently — restyling the shell, the bottom nav
and the WhatsApp panel in one commit with no test covering it.

Regenerate the artefact from source so it covers exactly what the page uses, and add a guard that
fails the moment markup references a class the sheet cannot resolve.

## 2. What the audit found

Classified by parsing every class selector out of the minified sheet (unescaping `\:`, `\/`, `\[`)
and comparing it with every static `class="…"` in `index.html`:

| Bucket | Count |
| :--- | :--- |
| classes in markup | 200 |
| resolved by `tokens.css` (`.ch-*`) | 33 |
| resolved by `vendor/tailwind.css` | 131 |
| **unresolved** | **36** |

The 36 unresolved classes fall into three groups:

**Group 1 — inert in the current DOM, would change nothing visible.** `touch-manipulation`,
`overflow-x-auto` on the tab list (content fits). Kept.

**Group 2 — author intent that was never delivered, and whose activation would visibly change the
current layout.** Deleting them is what keeps this task rendering-neutral; each is recorded as a
follow-up below:

| Class(es) | Where | What activation would do |
| :--- | :--- | :--- |
| `fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-slate-200/90` | `#clienthub-bottom-nav` | pin the nav to the viewport bottom (today it is a static block at the end of the document) |
| `grid-cols-3 gap-1 text-center`, `flex-col justify-center`, `hover:bg-emerald-700`, `min-h-[44px]`, `bg-emerald-600` on the Voice button | bottom nav internals | 3-column nav, centred labels, and a **visible** green Voice button — today the button paints white text on the page canvas, i.e. invisible |
| `h-1.5 bg-slate-200 overflow-hidden`, `h-full bg-emerald-600 transition-all duration-200` | WhatsApp outreach progress bar | give the bar a track and a fill; today it has zero height and cannot be seen |
| `sm:grid-cols-3` | WhatsApp queue stat row | 3 tiles side by side from 640 px |
| `max-w-4xl`, `py-5`, `sm:px-6`, `sm:py-7` | `<main>` | cap the page at 896 px and add desktop padding |
| `pb-24`, `pb-20`, `sm:pb-6` | `<body>`, lead card | bottom padding / card padding overrides |
| `bg-slate-50/60 border-slate-200/80 sm:p-5 space-y-4` | CRM + WhatsApp panels | tinted card look and desktop padding |
| `min-h-[44px]` | `#ocr-pick-image-btn`, `#reminder-export-json-btn` | 44 px on desktop as well as on touch (`.ch-btn` already gives 44 px under `pointer: coarse`) |
| `mt-2.5`, `ml-2` | summary pills, voice status | small margins |

**Group 3 — classes that are already served by the token system.** None.

### Two audit errors corrected during implementation

1. **First audit regex under-escaped.** It failed to unescape `\.sm\:grid-cols-3`, so it reported
   `sm:grid-cols-3` (and friends) as dead. The computed-style snapshot caught the consequence
   immediately: the WhatsApp queue stat row lost its 3-up layout at ≥640 px and the panel grew
   62 px. `sm:grid-cols-3` was restored and the audit rewritten to unescape CSS escapes.
2. **Scanning `./*.js` produced a phantom `.shadow` utility.** `ocr-image-preprocess.js` has a
   comment about a "large shadow gradient", so Tailwind emitted a real `.shadow` rule into the
   shipped sheet — the one class the flat-design rule forbids. `tailwind.config.js` now scans only
   `./index.html`; no JS file builds a class name (verified: no `className` / `classList` usage),
   and the new spec would fail if a class in the markup ever stopped resolving.

## 3. Scope review

### In scope

1. Delete Group 2 from `index.html`; keep Group 1. Rendering must stay identical.
2. `src/styles/tailwind.input.css` — the build entry (`@tailwind base; @tailwind components;
   @tailwind utilities;`). It is a source file, not a shipped asset, so it is not precached.
3. Regenerate `vendor/tailwind.css` with the project's own Tailwind 3.4.19:
   `npx tailwindcss -c tailwind.config.js -i src/styles/tailwind.input.css -o vendor/tailwind.css --minify`
4. `sw.js`: cache name → `clienthub-v18-cache` (the artefact changed, offline clients must refetch).
5. New spec `tests/phase12.task12.4.tailwind-build.spec.js` + cache pins updated in
   `phase12.task12.2`, `phase10.task10.7`, `phase10.task10.8`, `phase10.task10.9`, `phase7.task7.5.1`.

### Out of scope

- **No activation of Group 2.** Making the nav fixed, the progress bar visible, or the queue grid
  3-up is a visual redesign, and each needs its own review (see §6).
- No `.ch-*` changes; `tokens.css` is untouched.
- No change to any id, Alpine binding, ARIA attribute or `sr-only` input.

### Why not simply rebuild and ship the activations

Activating the nav would put a fixed bar under the sticky quick-action bar (z-30 over z-20),
activate the invisible-Voice-button styling and change every desktop breakpoint at once — with no
test asserting any of it. A rebuild is a mechanical change; it must not smuggle in a redesign.

## 4. Acceptance tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | Build entry exists with the three directives | new spec |
| AC2 | Every static class in `index.html` resolves to a rule in `tokens.css` **or** `vendor/tailwind.css` | new spec (the dead-class guard) |
| AC3 | The artefact is a real Tailwind v3 build (base reset + utilities + variant blocks present) | new spec |
| AC4 | No `shadow-*` utility exists in the artefact (flat design rule) | new spec |
| AC5 | The sheet is smaller than the 16 KB pre-rebuild artefact and under a 20 KB ceiling | new spec |
| AC6 | Cache bumped to `clienthub-v18-cache`, `tokens.css` still precached | new spec + 10.7/10.8/10.9/7.5.1 |
| AC7 | Rendering is unchanged at 320 / 390 / 700 / 1280 px | computed-style snapshot diff = 0 (see §5) |
| AC8 | Full behavioural suite still green | `npx playwright test` |

## 5. Verification commands

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"

# 1. baseline before touching anything
node C:\Users\LMTest\AppData\Local\Temp\opencode\snapshot.js ...\tw\before.json

# 2. rebuild
npx tailwindcss -c .\tailwind.config.js -i .\src\styles\tailwind.input.css -o .\vendor\tailwind.css --minify

# 3. snapshot after and diff
node C:\Users\LMTest\AppData\Local\Temp\opencode\snapshot.js ...\tw\after.json

# 4. specs
node --check .\tests\phase12.task12.4.tailwind-build.spec.js
npx playwright test tests\phase12.task12.4.tailwind-build.spec.js --reporter=line
npx playwright test --reporter=line
```

The snapshot records 30 selectors × 30 computed properties plus the document box at four viewports,
so a rebuild that changed a single padding or border colour fails the diff.

## 6. Follow-ups this task created

| # | Task | Detail |
| :-- | :--- | :--- |
| 12.5 | Restyle the bottom nav | **Done** — see `docs/TASK-12.5-BOTTOM-NAV.md`. One fixed 4-item `.ch-bottomnav` replaces both the inert nav and the quick-action bar. |
| 12.6 | Make the outreach progress bar real | **Done** - see `docs/TASK-12.6-OUTREACH-PROGRESS.md`. A 6 px `<div class="ch-progress">` track with a semantic green fill, real `role="progressbar"` semantics, and the queue now drops opened leads so the meter can reach 100 %. |
| 12.7 | Activate the intended desktop spacing | `max-w-4xl`, `sm:py-7`, `sm:grid-cols-3` for the queue stats, tinted CRM/WhatsApp panels — all deleted here so 12.4 stayed neutral. |

## 7. Verification results (2026-12-10)

| Check | Result |
| :--- | :--- |
| `node --check tailwind.config.js` / `sw.js` / new spec | exit 0 |
| `npx tailwindcss -c … -i src/styles/tailwind.input.css -o vendor/tailwind.css --minify` | built in ~250 ms |
| Artefact size | **13 792 B** (was 16 228 B, −15 %) |
| Markup classes / resolved by `tokens.css` / by the sheet / unresolved | 166 / 33 / 133 / **0** |
| `.shadow*` selectors in the artefact | **0** |
| `npx playwright test tests/phase12.task12.4.tailwind-build.spec.js` | **6 passed** |
| `npx playwright test` (full suite) | **91 passed** |

### Rendering neutrality proof

A snapshot of 30 selectors × 30 computed properties plus the document box at 320 / 390 / 700 / 1280 px
was taken before and after the rebuild:

- **full-page screenshots byte-identical** at all four viewports (same SHA-256);
- computed-style diff: **16 entries, all non-visual** —
  `#workspace-tablist` `overflow: visible → auto` (the kept `overflow-x-auto` group-1 class) and
  `touch-action: auto → manipulation` on the two buttons that keep `touch-manipulation`.

No layout, colour, spacing, radius or shadow value changed.

### Out-of-scope suite

`verify-authenticated-pwa.spec.js` lives at the repository root (untracked), targets
`https://clienthub-crm.netlify.app/` with a saved Netlify session, and never loads a local file.
Its 3 tests fail with **HTTP 401** because `.netlify-auth-state.json` is expired — verified
independently with a plain `HEAD` request. They are unaffected by this task; the tracked suite is
`tests/` (91 tests).
