# Design Spec — Task 05.1: Lead Extraction (Phase 5 – Entity Extraction)

**Project:** ClientHub (Offline-First PWA)  
**Phase:** Phase 5 – Entity Extraction  
**Task ID:** TASK-05.1  
**Status:** Design Spec  
**Workflow Stage:** `Design Spec` → Build Prompt → Scope Review → Acceptance Tests → Playwright Tests → Commit Review → Commit → Recommend Next Task → NEXT STEP

\---

## 1\. Objective

Transform raw recognized OCR text (`text` / `ocrResult.text` produced in Phase 4) into a normalized, deterministic **Lead Entity Object** containing contact and business attributes (`name`, `phone`, `email`, `company`, and `rawText`) suitable for downstream ClientHub CRM workflows.

\---

## 2\. Inputs \& Outputs

### 2.1 Input

* **`ocrText` (`string`)**: Plain multi-line string output from `buildOcrResult(boxes, text).text` (e.g., `"John Doe\\nAcme Corp\\n+91 98765 43210\\njohn@acme.com"`).
* **Invalid / Edge Inputs**: `null`, `undefined`, non-string values, empty string `""`, or whitespace-only text.

### 2.2 Output Schema (`LeadEntity`)

```js
{
  name: string,      // Extracted contact person name, or "" if not found
  phone: string,     // Normalized phone number string, or "" if not found
  email: string,     // Lowercased valid email address, or "" if not found
  company: string,   // Extracted organization/company name, or "" if not found
  rawText: string    // Original trimmed input text (or "" if invalid)
}
```

\---

## 3\. Architecture \& Extraction Rules

To keep entity extraction 100% offline, deterministic, and fast inside the browser/worker environment without external LLM dependencies, extraction operates via a pure rule-based pipeline (`extractLeadFromText(ocrText)`):

1. **Input Sanitization \& Line Splitting**

   * If `typeof ocrText !== 'string'`, return the empty default schema (`{ name: '', phone: '', email: '', company: '', rawText: '' }`).
   * Split text by newline (`/\\r?\\n/`), trim each line, and discard empty lines.
2. **Email Extraction (`extractEmail(lines)`)**

   * Match standard email patterns (`/\[a-zA-Z0-9.\_%+-]+@\[a-zA-Z0-9.-]+\\.\[a-zA-Z]{2,}/`).
   * Return the first valid match normalized to lowercase (`""` if none).
3. **Phone Number Extraction (`extractPhone(lines)`)**

   * Match international and Indian/local phone formats (e.g., `+91 98765 43210`, `+1-555-234-5678`, `9876543210`, `(022) 2543-1234`), requiring between 7 and 15 digits after stripping formatting separators (`spaces`, `-`, `(`, `)`).
   * Preserve leading `+` if present and normalize internal spacing/formatting (`""` if none).
4. **Company Extraction (`extractCompany(lines, usedLines)`)**

   * Inspect remaining non-email, non-phone lines for organization indicators (case-insensitive suffixes/keywords such as `Pvt`, `Ltd`, `LLP`, `Inc`, `Corp`, `LLC`, `Enterprises`, `Solutions`, `Technologies`, `Services`, `Group`, `Associates`, `Traders`, `Studio`, `Agency`).
   * Fallback: If an email has a non-generic domain (i.e., not `gmail.com`, `yahoo.com`, `outlook.com`, `hotmail.com`, `icloud.com`) and no explicit company line matched, leave `company` as `""` unless matched from text lines (keeps extraction strictly grounded in visible OCR text).
5. **Contact Name Extraction (`extractName(lines, usedLines)`)**

   * Inspect remaining unclassified lines (excluding lines matched as email, phone, company, URLs, or address/label noise).
   * Select the first plausible person-name line: 2 to 4 alphabetic words (allowing `.` for initials like `R. K. Sharma`), minimum 2 characters, no digits, and no business suffix keywords.

\---

## 4\. Scope Boundaries (Strict)

### In Scope

* Pure extraction helper functions (`extractEmail`, `extractPhone`, `extractCompany`, `extractName`, `extractLeadFromText`).
* Deterministic handling of missing, partial, or malformed OCR strings.
* Unit \& Playwright verification of extracted lead objects.

### Out of Scope (Deferred to Later Tasks)

* IndexedDB / LocalStorage / CRM database persistence.
* WhatsApp message dispatching or template rendering.
* UI modal/form rendering in Alpine.js.
* Modifying Phase 3 DB detection or Phase 4 CTC recognition internals.

\---

## 5\. Acceptance Criteria

1. `extractLeadFromText` exists and always returns an object with keys `{ name, phone, email, company, rawText }`.
2. Non-string, empty, or whitespace inputs safely return all empty string fields without throwing.
3. Valid emails are extracted and lowercased.
4. Valid phone numbers (with or without country codes like `+91` or `+1`) are extracted accurately without false-matching short numbers (e.g., PIN codes or dates).
5. Company lines containing corporate suffixes (`Pvt Ltd`, `Inc`, `Corp`, `Solutions`, etc.) are classified into `company` rather than `name`.
6. Person names are extracted into `name` without including email, phone, or company text.
7. Zero CRM storage or network calls occur during extraction.

\---

## 6\. Golden Workflow Next Stages

1. **Design Spec** (`TASK-05.1-Lead-Extraction.md`) — *Current*
2. **Build Prompt** — Generate modular extraction logic (`lead.extractor.js` or worker integration).
3. **Scope Review** — Verify zero storage/network side effects and strict schema adherence.
4. **Acceptance Tests** — Validate all 7 acceptance criteria.
5. **Playwright Tests** — Execute `tests/lead.extractor.phase5.spec.js`.
6. **Commit Review \& Commit** — Commit Task 05.1 cleanly to `main`.

