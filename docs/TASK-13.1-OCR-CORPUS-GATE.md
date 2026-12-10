# TASK 13.1 — Labelled Corpus and Accuracy Gate

**Status:** implemented
**Depends on:** none (uses the shipped PP-OCRv4 worker as-is)
**Touches:** `tests/corpus/labels.json` (new), `tests/support/ocr-corpus.js` (new),
`tests/phase13.task13.1.ocr-corpus-gate.spec.js` (new)

---

## 1. Build prompt

Every OCR test in the repo either draws its own card on a canvas or checks that the pipeline is
wired. None measures whether a real card photograph is read correctly, so "can it scan 90 % of
cards?" had no denominator.

Add a labelled corpus of the seven real photographs already sitting in `tests/`, a reusable runner
that pushes each one through the real worker exactly as `index.html` does, and a gate that fails
when the measured card-level pass rate drops below a recorded floor.

## 2. Design

### 2.1 Corpus

`tests/corpus/labels.json` is the ground truth. Labels were read by a human from each photograph,
not copied from engine output, which is the only way a gate can detect a regression.

| Field | Meaning |
| :--- | :--- |
| `id` | stable name used in reports |
| `file` | path relative to `tests/` (photographs are not moved) |
| `source` | `photograph` today; `synthetic` is reserved for fixtures |
| `orientation` | `upright` or `rotated-90`, recorded for failure analysis |
| `fields.name` | person name, empty on team cards |
| `fields.phones` | every number printed on the card |
| `fields.emails` | every address printed on the card |
| `fields.company` | printed company/brand |
| `required` | the fields that must pass for the card to count as scanned |

`required` is per card because "scanned successfully" is not the same question for a team card as
for a personal one: `luxurious-trips` and `hope-tours` print no personal name, so they require phone
and email only.

### 2.2 Scoring rules

Presentation is forgiven, data is not.

| Field | Rule | Why |
| :--- | :--- | :--- |
| phone | digits only, ≥ 7, one number must contain the other | `+91-94038 92313` and `919403892313` are the same number |
| email | exact match against any printed address, case-insensitive, trailing punctuation stripped | an OCR'd domain is either right or wrong |
| name | every significant label token appears in the extracted name | handles `Pawar, Raj Kumar`, ignores punctuation and single initials |
| company | at least half the significant words appear | company names are long, branded and often truncated |

Card-level pass = **all required fields pass**. That is the number the gate compares.

### 2.3 Runner

`tests/support/ocr-corpus.js` owns the plumbing so later tasks reuse one definition:

- `startStaticServer()` — the same MIME-aware server the other specs use;
- `startOcrSession(page, url)` — one worker on a neutral JSON page (no second worker from
  `index.html`), with promise-based `INIT` / `RUN_OCR`;
- `recognise(card)` — fetch → `createImageBitmap` → 1280 px canvas → `getImageData` → worker,
  which is the identical path `decodeSourceToOcr()` takes in the app;
- `evaluateCard()` / `summarise()` — pure scoring, unit-tested separately.

### 2.4 Gate

`labels.json` carries `gate.minCardPassRate`, measured on 2026-12-10: **1 of 7 (14.3 %)**. The spec
fails if the rate drops below it. The rationale and a raise-only policy are stored beside the number
so the floor cannot quietly become an aspiration.

## 3. Scope review

**In scope**

1. `labels.json` with human-read ground truth for the seven photographs.
2. Corpus harness (server, worker session, scoring, summary).
3. Gate spec: corpus integrity, scoring-rule unit tests, measured run with an attached JSON report.
4. Record the measured baseline and its dominant failure mode.

**Out of scope**

- No change to the OCR engine, preprocessing or extraction in this task — measurement only.
- No new fields: name, phone, email, company remain the MVP contract.
- No photographs are renamed, moved or re-encoded.
- No synthetic images added to the gate; synthetic fixtures stay in their own specs.

## 4. Acceptance tests

| # | Criterion | Check |
| :-- | :--- | :--- |
| AC1 | Every labelled card exists, is > 20 KB, and declares `source: photograph` | corpus integrity test |
| AC2 | Every card has at least one usable phone; required fields exist in the labels | corpus integrity test |
| AC3 | Formatting variations pass and wrong data fails (phone/name/email/company) | rule unit tests |
| AC4 | A team card passes without a name; a named card needs its email | rule unit tests |
| AC5 | The real worker completes every card through the 1280 px path | gate test |
| AC6 | Card-level rate is at or above the recorded floor | gate test |
| AC7 | A per-card report (checks, extracted lead, timing) is attached to the run | gate test |
| AC8 | Existing suite stays green | `npx playwright test tests/` |

## 5. Verification commands

```powershell
Set-Location "C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite"

node --check .\tests\support\ocr-corpus.js
node --check .\tests\phase13.task13.1.ocr-corpus-gate.spec.js

npx playwright test tests\phase13.task13.1.ocr-corpus-gate.spec.js --reporter=line
npx playwright test tests\ --reporter=line
```

## 6. Follow-ups this task created

| # | Task | Detail |
| :-- | :--- | :--- |
| 13.2 | Scanner in the product | The measured run is from a file the test supplies; the user still cannot scan in-app. |
| 13.3 | Crop/flatten | Four of seven cards are 90°-rotated and return **no fields**. Orientation + quad detection must raise the gate deliberately. |
| 13.4 | Real-photograph sweep | Re-run this corpus after 13.2/13.3 and raise `minCardPassRate` to the new measured value. |

## 7. Verification results (2026-12-10)

| Check | Result |
| :--- | :--- |
| `node --check` on harness + spec | exit 0 |
| Corpus integrity + scoring rules | **2 passed** |
| Corpus gate | **1 of 7 cards, 14.3 %** at the recorded floor of 14 % |
| Init | 2 188 ms (models already local) |
| Per-card | 1 336–7 236 ms, total ≈ 25 s |

### Measured baseline

| Card | Orientation | Result | What came out |
| :--- | :--- | :--- | :--- |
| `munnar-queen` | upright | **PASS** | name, phone, email all correct; company `"Themunnarqueen"` (not required) |
| `luxurious-trips` | upright | MISS | only `name="ales Team"`; phone/email empty |
| `hope-tours` | rotated-90 | MISS | `name="www. theno"`; phone/email empty |
| `aditya-electricals` | rotated-90 | MISS | all fields empty |
| `hill-paradise` | rotated-90 | MISS | all fields empty |
| `india-travel-planner` | upright | MISS | `name="Ania travel y"`; phone/email empty |
| `travel-kutir` | rotated-90 | MISS | phone and email **correct**, name is the tagline `"EXPLORE THE WORLD"` |

Field rates: name 1/5, phone 2/7, email 2/6, company 1/7.

### What this proves

The engine can read a clean, upright, high-contrast card completely, and it can read the phone and
email from a dark 90°-rotated card. It cannot be trusted to find fields when the card is sideways,
and it does not yet crop, so background and tilt dominate. This is the honest starting line: **14 %,
not 90 %**, and the gap is concentrated rather than diffuse.

Do not tune the engine while reading this table — raise the floor only with a measured change.
