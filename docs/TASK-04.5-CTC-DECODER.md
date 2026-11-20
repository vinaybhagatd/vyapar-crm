# TASK 4.5 — CTC GREEDY DECODER

## Parent Phase

```text
PHASE 04
TEXT RECOGNITION
```

---

# Objective

Convert recognition model logits into a sequence of character indices and then into readable characters using the Character Dictionary.

Current Pipeline:

```text
Image
↓
Detection
↓
Cropping
↓
Recognition Preprocessing
↓
Recognition Inference
↓
Raw Logits
```

Target Pipeline:

```text
Image
↓
Detection
↓
Cropping
↓
Recognition Preprocessing
↓
Recognition Inference
↓
Raw Logits
↓
CTC Decoder
↓
Character Sequence
```

Important:

```text
This task DOES NOT produce final OCR text output.
```

It only produces the decoded character sequence.

---

# Scope

## In Scope

```text
✅ Argmax decoding
✅ Blank token removal
✅ Duplicate character collapsing
✅ Character dictionary lookup
✅ Decoded character sequence
```

## Out of Scope

```text
❌ Final OCR output object
❌ Lead extraction
❌ Entity extraction
❌ IndexedDB
❌ PWA functionality
❌ CRM functionality
❌ UI integration
```

---

# Deliverables

1. ctcGreedyDecode() helper
2. Argmax logic
3. Duplicate collapse logic
4. Blank token removal
5. Character lookup integration
6. Decoded character sequence
7. Automated tests

---

# Tasks

## Task 4.5.1

Create:

```javascript
ctcGreedyDecode()
```

---

## Task 4.5.2

Implement Argmax Selection

Input:

```text
Logits Tensor
```

Output:

```text
Best class index per timestep
```

---

## Task 4.5.3

Remove Blank Tokens

PP-OCR blank token:

```text
Index = 0
```

---

## Task 4.5.4

Collapse Consecutive Duplicates

Example:

```text
a a a b b c
```

Becomes:

```text
a b c
```

---

## Task 4.5.5

Map Indices To Characters

Use:

```javascript
getCharacterByIndex()
```

---

## Task 4.5.6

Return Character Array

Example:

```javascript
[
    'J',
    'o',
    'h',
    'n'
]
```

NOT:

```javascript
"John"
```

String generation belongs to Task 4.6.

---

# Acceptance Tests

## Test 4.5.1

Decoder Exists

PASS:

```text
ctcGreedyDecode exists.
```

FAIL:

```text
Missing decoder.
```

---

## Test 4.5.2

Argmax Works

PASS:

```text
Highest logit selected.
```

FAIL:

```text
Wrong class selected.
```

---

## Test 4.5.3

Blank Tokens Removed

PASS:

```text
Blank tokens ignored.
```

FAIL:

```text
Blank tokens remain.
```

---

## Test 4.5.4

Duplicates Removed

PASS:

```text
Repeated characters collapsed.
```

FAIL:

```text
Duplicates remain.
```

---

## Test 4.5.5

Dictionary Lookup Works

PASS:

```text
Indices mapped to characters.
```

FAIL:

```text
Lookup fails.
```

---

## Test 4.5.6

Returns Character Array

PASS:

```text
Array returned.
```

FAIL:

```text
String returned.
```

---

## Test 4.5.7

No OCR Output Object

PASS:

```text
No text object produced.
```

FAIL:

```text
OCR output object exists.
```

---

## Test 4.5.8

Worker Stable

PASS:

```text
No exceptions.
```

FAIL:

```text
Worker crashes.
```

---

# Task-to-Test Mapping

```text
Task 4.5.1 → Test 4.5.1

Task 4.5.2 → Test 4.5.2

Task 4.5.3 → Test 4.5.3

Task 4.5.4 → Test 4.5.4

Task 4.5.5 → Test 4.5.5

Task 4.5.6 → Test 4.5.6

All Tasks → Test 4.5.7
All Tasks → Test 4.5.8
```

---

# Smallest First Task

## Task 4.5.1

Create:

```javascript
ctcGreedyDecode()
```

only.

Do not connect it to OCR execution yet.

---

# Build Prompt

```text
Using DESIGN.md as the only source of truth.

Phase 4
Task 4.5

Implement only:

ctcGreedyDecode()

File to modify:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Requirements:

✅ Create decoder helper
✅ Support argmax selection
✅ Support blank removal
✅ Support duplicate collapse
✅ Use getCharacterByIndex()

Do NOT implement:

❌ OCR output object
❌ Final text generation
❌ Lead extraction
❌ Entity extraction

Modify only one file.
```

---

# Review Prompt

```text
Review:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Validate Task 4.5.

Verify:

✅ ctcGreedyDecode exists
✅ Argmax implemented
✅ Blank removal implemented
✅ Duplicate collapse implemented
✅ Character lookup implemented

Verify NOT implemented:

❌ OCR output object
❌ Lead extraction
❌ Final text output

Output:

PASS
or

FAIL

List deviations only.
```

---

# Validation Prompt

```text
Validate Task 4.5.

Verify:

✅ Decoder exists
✅ Argmax works
✅ Blanks removed
✅ Duplicates removed
✅ Character lookup works
✅ Character array returned
✅ No OCR output object

Output:

PASS
or

FAIL

List failed tests only.
```

---

# Completion Criteria

Task 4.5 completes only when:

```text
✅ Decoder exists
✅ Argmax implemented
✅ Blank removal implemented
✅ Duplicate collapse implemented
✅ Character lookup implemented
✅ Automated tests pass
✅ No OCR output object exists
```

Only after Task 4.5 passes may development move to:

```text
Task 4.6
Readable Text Output
```
## Task 4.5 Status

COMPLETED ✅

Acceptance Tests:

✅ Decoder exists
✅ Blank tokens removed
✅ Duplicate collapse implemented
✅ Character lookup works
✅ Character array returned
✅ No OCR text output
✅ No Lead Extraction

Playwright Validation:

8 passed

Result:

PASS ✅
