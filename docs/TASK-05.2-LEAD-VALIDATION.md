# TASK 5.2 — LEAD VALIDATION & CONFIDENCE SCORING

## Parent Phase

```text
PHASE 05
DETERMINISTIC LEAD ENTITY EXTRACTION
```

---

# Objective

Validate extracted lead data before it is accepted by ClientHub.

Current Pipeline:

```text
Image
↓
OCR
↓
Lead Extraction
↓
Lead Object
```

Target Pipeline:

```text
Image
↓
OCR
↓
Lead Extraction
↓
Lead Object
↓
Validation
↓
Confidence Score
↓
Validated Lead
```

This task improves lead quality.

No persistence or storage is introduced.

---

# Scope

## In Scope

```text
✅ Email validation
✅ Phone validation
✅ Name validation
✅ Company validation
✅ Confidence score generation
✅ Validation result object
```

## Out of Scope

```text
❌ IndexedDB
❌ Lead Storage
❌ CRM UI
❌ Search
❌ Edit Lead
❌ Delete Lead
❌ Review Modal
❌ PWA
❌ Network Requests
```

---

# Deliverables

1. validateEmail()
2. validatePhone()
3. validateName()
4. validateCompany()
5. calculateLeadConfidence()
6. buildLeadValidationResult()
7. Automated Tests

---

# Tasks

## Task 5.2.1

Email Validation

Input:

```text
email
```

Output:

```javascript
true
false
```

Validation:

```text
Contains @
Contains domain
Valid structure
```

---

## Task 5.2.2

Phone Validation

Input:

```text
phone
```

Output:

```javascript
true
false
```

Validation:

```text
7-15 digits
Valid structure
```

---

## Task 5.2.3

Name Validation

Input:

```text
name
```

Output:

```javascript
true
false
```

Validation:

```text
Minimum length
Contains alphabetic characters
Not generic text
```

---

## Task 5.2.4

Company Validation

Input:

```text
company
```

Output:

```javascript
true
false
```

Validation:

```text
Not empty
Meaningful company string
```

---

## Task 5.2.5

Lead Confidence Score

Output:

```javascript
0-100
```

Scoring:

```text
Name Valid
Email Valid
Phone Valid
Company Valid
```

Higher quality leads should score higher.

---

## Task 5.2.6

Build Validation Result

Input:

```javascript
lead
```

Output:

```javascript
{
    lead,
    validation,
    confidenceScore
}
```

---

# Acceptance Tests

## Test 5.2.1

Email Validation Works

PASS:

```text
Valid email returns true
```

FAIL:

```text
Valid email returns false
```

---

## Test 5.2.2

Phone Validation Works

PASS:

```text
Valid phone returns true
```

FAIL:

```text
Valid phone returns false
```

---

## Test 5.2.3

Name Validation Works

PASS:

```text
Valid name returns true
```

FAIL:

```text
Valid name returns false
```

---

## Test 5.2.4

Company Validation Works

PASS:

```text
Valid company returns true
```

FAIL:

```text
Valid company returns false
```

---

## Test 5.2.5

Confidence Score Generated

PASS:

```text
Score between 0 and 100
```

FAIL:

```text
Invalid score
```

---

## Test 5.2.6

Validation Result Object Created

PASS:

```javascript
{
    lead,
    validation,
    confidenceScore
}
```

FAIL:

```text
Missing properties
```

---

## Test 5.2.7

Invalid Lead Handled Safely

PASS:

```text
No exceptions
```

FAIL:

```text
Runtime error
```

---

## Test 5.2.8

No Lead Storage Implemented

PASS:

```text
No IndexedDB
No localStorage
```

FAIL:

```text
Storage logic present
```

---

## Test 5.2.9

No UI Logic Implemented

PASS:

```text
No DOM manipulation
```

FAIL:

```text
UI logic present
```

---

# Task-to-Test Mapping

```text
Task 5.2.1 → Test 5.2.1

Task 5.2.2 → Test 5.2.2

Task 5.2.3 → Test 5.2.3

Task 5.2.4 → Test 5.2.4

Task 5.2.5 → Test 5.2.5

Task 5.2.6 → Test 5.2.6

All Tasks → Test 5.2.7
All Tasks → Test 5.2.8
All Tasks → Test 5.2.9
```

---

# Smallest First Task

## Task 5.2.1

Implement:

```javascript
validateEmail()
```

only.

No confidence scoring.

No validation object.

No phone validation.

---

# Build Prompt

```text
Using DESIGN.md as the only source of truth.

Phase 5
Task 5.2.1

Implement only:

validateEmail()

File to modify:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Requirements:

✅ Validate email structure
✅ Return true/false
✅ Safe handling

Do NOT implement:

❌ Phone validation
❌ Name validation
❌ Company validation
❌ Confidence scoring
❌ Validation object
❌ Lead storage

Modify only one file.
```

---

# Review Prompt

```text
Review:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Validate Phase 5 Task 5.2.1.

Verify:

✅ validateEmail exists
✅ Returns boolean
✅ Handles invalid input safely

Verify NOT implemented:

❌ Phone validation
❌ Confidence scoring
❌ Validation object

Output:

PASS
or

FAIL

List deviations only.
```

---

# Validation Prompt

```text
Validate Phase 5 Task 5.2.1.

Verify:

✅ Function exists
✅ Valid email returns true
✅ Invalid email returns false
✅ No exceptions

Output:

PASS
or

FAIL

List failed tests only.
```

---

# Completion Criteria

Task 5.2 completes only when:

```text
✅ Email validation complete
✅ Phone validation complete
✅ Name validation complete
✅ Company validation complete
✅ Confidence scoring complete
✅ Validation object complete
✅ Tests pass
```

Only after Task 5.2 is complete may development move to:

```text
Phase 5
Task 5.3
Lead Review Workflow
```

