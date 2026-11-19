# TASK 4.3 — RECOGNITION INFERENCE

## Parent Phase

```text
PHASE 04
TEXT RECOGNITION
```

---

# Objective

Execute the PP-OCRv4 Recognition Model against preprocessed text-region tensors and return raw recognition logits.

This task ends at:

```text
Recognition Tensor
↓
recSession.run(...)
↓
Raw Recognition Logits
```

This task does NOT decode logits into text.

---

# Current State

Completed:

```text
✅ Text Detection
✅ Bounding Box Extraction
✅ Text Region Cropping
✅ Recognition Preprocessing
✅ Recognition Tensor Generation
```

Current Input:

```text
Crop Image
↓
preprocessForRecognition()
↓
ort.Tensor
Shape: [1,3,48,320]
```

Current Missing Step:

```text
Recognition Tensor
↓
Recognition Model
↓
Logits
```

---

# Scope

## In Scope

```text
✅ recSession.run(...)
✅ Recognition model execution
✅ Raw logits output
✅ Error handling
✅ Result validation
```

## Out of Scope

```text
❌ Character Dictionary
❌ CTC Decoder
❌ Text Output
❌ Entity Extraction
❌ CRM
❌ IndexedDB
❌ PWA
```

---

# Deliverables

1. Recognition inference helper
2. recSession.run() integration
3. Logits output tensor
4. Recognition error handling
5. Playwright validation tests

---

# Tasks

## Task 4.3.1

Create recognition inference helper.

Input:

```text
Recognition Tensor
```

Output:

```text
Recognition Logits Tensor
```

---

## Task 4.3.2

Execute:

```javascript
recSession.run(...)
```

---

## Task 4.3.3

Return raw logits.

Output example:

```javascript
{
  logits,
  dims
}
```

No text.

No decoding.

---

## Task 4.3.4

Handle inference failures.

Return:

```text
ERROR
```

if recognition execution fails.

---

# Acceptance Tests

## Test 4.3.1

Recognition helper exists.

PASS:

```text
Function present.
```

FAIL:

```text
Function missing.
```

---

## Test 4.3.2

Recognition inference executes.

PASS:

```text
recSession.run()
called successfully.
```

FAIL:

```text
Inference does not run.
```

---

## Test 4.3.3

Logits returned.

PASS:

```text
Tensor returned.
Tensor contains values.
```

FAIL:

```text
Empty output.
```

---

## Test 4.3.4

Tensor dimensions returned.

PASS:

```text
dims exists.
```

FAIL:

```text
dims missing.
```

---

## Test 4.3.5

Worker remains stable.

PASS:

```text
No crash.
```

FAIL:

```text
Worker exception.
```

---

## Test 4.3.6

No Character Dictionary.

PASS:

```text
CHARACTER_DICT absent.
```

FAIL:

```text
Dictionary implemented.
```

---

## Test 4.3.7

No CTC Decoder.

PASS:

```text
ctcGreedyDecode absent.
```

FAIL:

```text
Decoder implemented.
```

---

## Test 4.3.8

No text output.

PASS:

```text
Logits only.
```

FAIL:

```text
Readable text returned.
```

---

# Task-to-Test Mapping

```text
Task 4.3.1 → Test 4.3.1

Task 4.3.2 → Test 4.3.2

Task 4.3.3 → Test 4.3.3
Task 4.3.3 → Test 4.3.4

Task 4.3.4 → Test 4.3.5

All Tasks → Test 4.3.6
All Tasks → Test 4.3.7
All Tasks → Test 4.3.8
```

---

# Smallest First Task

## Task 4.3.1

Create recognition inference helper.

Only:

```javascript
runRecognitionInference(...)
```

No decoder.

No text.

No dictionary.

---

# Build Prompt

```text
Using DESIGN.md as the only source of truth.

Phase 4
Task 4.3

Implement recognition inference.

File:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Requirements:

✅ Create runRecognitionInference()
✅ Execute recSession.run(...)
✅ Return logits tensor
✅ Return dimensions

Do NOT implement:

❌ Character Dictionary
❌ CTC Decoder
❌ Text Output

Modify only:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js
```

---

# Review Prompt

```text
Review:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Validate Task 4.3.

Verify:

✅ recSession.run() exists
✅ logits returned
✅ dims returned
✅ worker stable

Verify NOT implemented:

❌ Character Dictionary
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
Validate Task 4.3 Acceptance Tests.

Verify:

✅ Test 4.3.1
✅ Test 4.3.2
✅ Test 4.3.3
✅ Test 4.3.4
✅ Test 4.3.5
✅ Test 4.3.6
✅ Test 4.3.7
✅ Test 4.3.8

Output:

PASS
or

FAIL

List failed tests only.
```

---

# Completion Criteria

Task 4.3 is complete only when:

```text
✅ recSession.run() executes
✅ Logits returned
✅ Dims returned
✅ Worker stable
✅ No Character Dictionary
✅ No Decoder
✅ No Text Output
```

Only after Task 4.3 passes may development move to:

```text
Task 4.4
Character Dictionary
```

Task 4.3 Acceptance Tests
Test 4.3.1 — Helper Exists
Objective
Verify the recognition inference helper exists.
PASS
runRecognitionInference() exists
FAIL
Function missing
________________________________________
Test 4.3.2 — recSession Validation
Objective
Verify recognition session validation exists.
PASS
Helper throws error when recSession is null
FAIL
No validation performed
________________________________________
Test 4.3.3 — Recognition Feed Created
Objective
Verify a valid inference feed is created.
PASS
Feed contains:
recSession.inputNames[0]
recognitionTensor
FAIL
Invalid feed format
________________________________________
Test 4.3.4 — Recognition Inference Executes
Objective
Verify:
recSession.run(...)
is executed.
PASS
Recognition model executes successfully
FAIL
Inference never runs
________________________________________
Test 4.3.5 — Raw Output Returned
Objective
Verify logits are returned.
PASS
outputTensor.data exists
FAIL
No output tensor
________________________________________
Test 4.3.6 — Dimensions Returned
Objective
Verify tensor dimensions are returned.
PASS
outputTensor.dims exists
FAIL
Dimensions missing
________________________________________
Test 4.3.7 — No Character Dictionary
Objective
Ensure Task 4.4 remains untouched.
PASS
CHARACTER_DICT absent
FAIL
Character dictionary implemented
________________________________________
Test 4.3.8 — No Decoder
Objective
Ensure Task 4.5 remains untouched.
PASS
ctcGreedyDecode absent
FAIL
Decoder implemented
________________________________________
Test 4.3.9 — No Text Output
Objective
Ensure Task 4.6 remains untouched.
PASS
No decoded text returned
FAIL
Readable text produced
________________________________________
Test 4.3.10 — Worker Stays Stable
Objective
Verify no crashes occur.
PASS
Worker remains active
No unhandled exceptions
FAIL
Worker crashes
Unhandled exception
________________________________________
Automated Test File
Create:
File
C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\tests\ocr.worker.phase4.task3.spec.js
Required PASS Criteria
✅ runRecognitionInference exists
✅ recSession validation works
✅ feed generation works
✅ recSession.run() executes
✅ logits returned
✅ dims returned
✅ no Character Dictionary
✅ no Decoder
✅ no Text Output
✅ worker stable
________________________________________
Task 4.3 Completion Criteria
Task 4.3 may only be marked:
✅ COMPLETE
when:
✅ Acceptance Tests 4.3.1 - 4.3.10 PASS
✅ Automated Playwright Tests PASS
✅ Review Prompt returns PASS
✅ Commit created

## Task 4.3 Status

COMPLETED ✅

Acceptance Tests:

✅ Recognition helper exists
✅ recSession validation
✅ Feed generation
✅ recSession.run() execution
✅ Logits returned
✅ Dims returned
✅ No Character Dictionary
✅ No Decoder
✅ No Text Output

Playwright Validation:

8 passed

Result:

PASS ✅


