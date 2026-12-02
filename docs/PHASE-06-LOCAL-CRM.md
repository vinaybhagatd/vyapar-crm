# PHASE 06 — LOCAL CRM

**Status:** Delivered.
**Reconstruction note:** this file was a 0-byte placeholder. It was written on 2026-12-02 from the
`crm-lead-*.js` modules, `index.html`, and `tests/phase6.*`. It records what ships, not an original
plan.

---

## Deliverables (as built)

### Schema (`crm-lead-schema.js`)

Canonical PascalCase record:

```text
ID, Name, Business, Phone, Email, City, Niche, Status, Notes,
FollowUpDate, CreatedAt, UpdatedAt, Source, Confidence
```

- Single-line fields trimmed; `Email` lowercased; `Phone` normalized.
- `Status ∈ { NEW, CONTACTED, FOLLOW_UP, QUALIFIED, WON, LOST }`, `NEW` fallback.
- `Notes` kept multiline; `Source` defaults to `MANUAL`.
- Missing `ID` generated as `lead_<YYYYMMDDHHmmss>_<random>`.

### Store (`crm-lead-store.js`)

IndexedDB database `clienthub_crm_db`, object store `leads`, `keyPath: 'ID'`. Exposes async
`saveLead`, `getLeadById`, `listLeads`, `deleteLead` (with graceful fallback when IndexedDB is
unavailable so the UI still works).

### Deduplication (`crm-lead-dedup.js`)

Matches on normalized email **or** normalized phone. The UI shows `#dedup-match-feedback` and can
merge instead of creating a duplicate.

### Export (`crm-lead-export.js`)

CSV and JSON. CSV fields are escaped and values starting with `=`, `+`, `-`, `@`, tab or CR are
neutralized so a lead name cannot become a spreadsheet formula.

### Import (`crm-lead-import.js`)

JSON import with merge-on-duplicate and reported counts (imported / merged / skipped).

### UI wiring (`index.html`)

Save, list, edit, delete, dedup feedback, import file input, export buttons, and a backup reminder
banner keyed on `clienthub_last_backup_at`.

## Artifacts

| File | Role |
| :--- | :--- |
| `crm-lead-schema.js` | Normalization and record construction |
| `crm-lead-store.js` | IndexedDB persistence |
| `crm-lead-dedup.js` | Email/phone duplicate detection |
| `crm-lead-export.js` | CSV/JSON export |
| `crm-lead-import.js` | JSON import and merge |

## Verification

```bash
npx playwright test tests/phase6.task6.1.crm-lead-schema.spec.js
npx playwright test tests/phase6.task6.2.crm-lead-store.spec.js
npx playwright test tests/phase6.task6.3.crm-lead-dedup.spec.js
npx playwright test tests/phase6.task6.3b.crm-dedup-ui-wiring.spec.js
npx playwright test tests/phase6.task6.4.crm-ui-wiring.spec.js
npx playwright test tests/phase6.task6.5.crm-lead-export.spec.js
npx playwright test tests/phase6.task6.6.crm-lead-import.spec.js
npx playwright test tests/phase6.task6.7.crm-whatsapp-link-queue.spec.js
```

## Known deviations

- Storage is IndexedDB only for records; `localStorage` holds the single backup-timestamp key.
- There is no search/sort UI; the list renders saved leads as-is.
