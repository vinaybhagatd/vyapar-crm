# TASK 4.4 — CHARACTER DICTIONARY

## Parent Phase

```text
PHASE 04
TEXT RECOGNITION
```

---

# Objective

Implement the PP-OCRv4 character dictionary.

This task converts recognition model class indices into character lookups but does NOT perform decoding.

Current Pipeline:

```text
Image
↓
Detection
↓
Bounding Boxes
↓
Cropping
↓
Recognition Preprocessing
↓
Recognition Inference
↓
Logits
```

Target Pipeline:

```text
Image
↓
Detection
↓
Bounding Boxes
↓
Cropping
↓
Recognition Preprocessing
↓
Recognition Inference
↓
Logits
↓
Character Dictionary
```

No decoding yet.

---

# Scope

## In Scope

```text
✅ CHARACTER_DICT
✅ ppocr_keys_v1 loading
✅ Character lookup
✅ Index mapping
✅ Dictionary validation
```

## Out of Scope

```text
❌ CTC Decoder
❌ Text Decoding
❌ OCR Output
❌ Entity Extraction
❌ CRM
❌ IndexedDB
❌ PWA
```

---

# Deliverables

1. CHARACTER_DICT constant
2. Character lookup support
3. Dictionary validation
4. Index access helper
5. Automated tests

---

# Tasks

## Task 4.4.1

Create:

```javascript
const CHARACTER_DICT
```

---

## Task 4.4.2

Load:

```text
ppocr_keys_v1
```

character set.

---

## Task 4.4.3

Implement character lookup.

Input:

```text
Class Index
```

Output:

```text
Character
```

---

## Task 4.4.4

Handle invalid indices safely.

---

## Task 4.4.5

Verify dictionary integrity.

---

# Acceptance Tests

## Test 4.4.1

Dictionary exists.

PASS:

```text
CHARACTER_DICT defined.
```

FAIL:

```text
Missing dictionary.
```

---

## Test 4.4.2

Dictionary contains entries.

PASS:

```text
Length > 0
```

FAIL:

```text
Empty dictionary.
```

---

## Test 4.4.3

Character lookup works.

PASS:

```text
Index returns character.
```

FAIL:

```text
Lookup fails.
```

---

## Test 4.4.4

Invalid index handled safely.

PASS:

```text
No exception thrown.
```

FAIL:

```text
Runtime error.
```

---

## Test 4.4.5

Recognition inference remains unchanged.

PASS:

```text
Task 4.3 still passes.
```

FAIL:

```text
Task 4.3 broken.
```

---

## Test 4.4.6

No decoder exists.

PASS:

```text
No ctcGreedyDecode
```

FAIL:

```text
Decoder implemented.
```

---

## Test 4.4.7

No text output exists.

PASS:

```text
No readable OCR output.
```

FAIL:

```text
Text generation implemented.
```

---

# Task-to-Test Mapping

```text
Task 4.4.1 → Test 4.4.1

Task 4.4.2 → Test 4.4.2

Task 4.4.3 → Test 4.4.3

Task 4.4.4 → Test 4.4.4

Task 4.4.5 → Test 4.4.5

All Tasks → Test 4.4.6

All Tasks → Test 4.4.7
```

---

# Smallest First Task

## Task 4.4.1

Create:

```javascript
const CHARACTER_DICT
```

only.

Nothing else.

---

# Build Prompt

```text
Using DESIGN.md as the only source of truth.

Phase 4
Task 4.4

Implement only the Character Dictionary.

File:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Requirements:

✅ Add CHARACTER_DICT
✅ Add dictionary loading
✅ Add character lookup helper

Do NOT implement:

❌ CTC Decoder
❌ Text Decoding
❌ Text Output

Modify only:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js
```

---

# Review Prompt

```text
Review:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Verify:

✅ CHARACTER_DICT exists
✅ Dictionary contains entries
✅ Character lookup helper exists

Verify NOT implemented:

❌ CTC Decoder
❌ Text Output

Output:

PASS
or

FAIL

List deviations only.
```

---

# Validation Prompt

```text
Validate Task 4.4.

Verify:

✅ Dictionary exists
✅ Dictionary populated
✅ Character lookup works
✅ Invalid indices safe
✅ No Decoder
✅ No Text Output

Output:

PASS
or

FAIL

List failed tests only.
```

---

# Completion Criteria

Task 4.4 completes only when:

```text
✅ CHARACTER_DICT exists
✅ Character lookup works
✅ Invalid indices safe
✅ Automated tests pass
✅ No Decoder exists
✅ No Text Output exists
```

Only after Task 4.4 passes may development move to:

```text
Task 4.5
CTC Decoder
```