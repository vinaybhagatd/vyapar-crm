# PHASE 05 — REVIEW WORKFLOW

**Status:** Delivered.
**Reconstruction note:** this file was a 0-byte placeholder named `PHASE-05-REVIEW-MODAL.md`. It was
renamed and written on 2026-12-02 from `ocr-review-workflow.js` and `tests/phase5.task5.3`. The
delivered feature is an inline review summary with tiers — **there is no modal**.

---

## Deliverables (as built)

### Thresholds (`ocr-review-workflow.js`)

```js
DEFAULT_REVIEW_THRESHOLDS = { highConfidenceThreshold: 85, minConfidenceThreshold: 60 }
```

### Tiers

| Tier | Condition |
| :--- | :--- |
| `MANUAL_REQUIRED` | No contact anchor (neither valid phone nor valid email), confidence < 60, or an invalid email/phone |
| `REVIEW_RECOMMENDED` | Confidence < 85, record not fully valid, or any failed field not serious enough to force manual review |
| `AUTO_READY` | Everything above passes |

`evaluateReviewWorkflow(validation, lead, options)` returns the tier, `requiresManualReview`, the
per-field pass/fail/missing lists, human-readable `reasons`, and a formatted `summaryText`.

### UI wiring (`index.html`)

- `reviewState` holds `{ reviewTier, requiresManualReview, reasons, summaryText }`.
- `#review-workflow-summary` renders the summary; `#manual-review-flag` shows the tier
  (`Auto-Ready`, `Review Recommended`, `Manual Review Required`).
- Saving is not blocked by the tier — the flag informs the user; the confidence score and field
  validation remain the source of truth.

## Artifacts

| File | Role |
| :--- | :--- |
| `ocr-review-workflow.js` | `evaluateReviewWorkflow`, `formatValidationSummary`, `DEFAULT_REVIEW_THRESHOLDS`, `REVIEW_TIERS`; exposes `window.ClientHubReviewWorkflow` |
| `index.html` | Review summary, manual-review flag, save/dirty-state integration |

## Verification

```bash
npx playwright test tests/phase5.task5.3.review-workflow.spec.js   # 2 passed
```

Covers `AUTO_READY`, `REVIEW_RECOMMENDED` and `MANUAL_REQUIRED` decisions, including the missing
contact-anchor case.

## Known deviations

- "Review Modal" from the original plan was implemented as a non-blocking inline summary, which
  keeps the single-page mobile layout intact.
- Confidence is deterministic (25 points per valid field), not a model probability; the tier logic
  must never be described as a model confidence threshold.
