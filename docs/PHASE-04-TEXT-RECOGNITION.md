# PHASE 04 — TEXT RECOGNITION

## Source of Truth

DESIGN.md

---

# Objective

Transform detected text regions into readable text.

Current OCR Pipeline:

```text
Image
↓
Detection Model
↓
DB Post-Processing
↓
Bounding Boxes
```

Target OCR Pipeline:

```text
Image
↓
Detection Model
↓
DB Post-Processing
↓
Bounding Boxes
↓
Region Cropping
↓
Recognition Preprocessing
↓
Recognition Model
↓
CTC Decoder
↓
Readable Text
```

---

# Current Status

Completed:

```text
✅ ONNX Runtime
✅ WASM Configuration
✅ Detection Model
✅ Recognition Model Loading
✅ Detection Preprocessing
✅ Detection Inference
✅ DB Post-Processing
✅ Bounding Box Extraction
```

Not Implemented:

```text
❌ Region Cropping
❌ Recognition Preprocessing
❌ Recognition Inference
❌ Character Dictionary
❌ CTC Decoder
❌ Readable Text Output
```

---

# Deliverables

1. Text Region Cropping
2. Recognition Tensor Builder
3. Recognition Model Execution
4. Character Dictionary
5. CTC Greedy Decoder
6. OCR Text Output
7. Automated Playwright Tests

---

# Task 4.1 — Text Region Cropping

## Objective

Crop text regions from bounding boxes generated during detection.

### Input

```text
ImageData
Bounding Box
```

### Output

```text
Text Region Image
```

### Acceptance Tests

PASS:

```text
Cropped image exists.

Width > 0
Height > 0
```

FAIL:

```text
Missing crop
Zero-size crop
Crop outside image bounds
```

---

# Task 4.2 — Recognition Preprocessing

## Objective

Prepare cropped text regions for PP-OCRv4 recognition.

### Requirements

Recognition input shape is derived from `recSession.inputMetadata` rather than hard-coded:

```text
[1, 3, 32, W]

W = aspect-preserving width, rounded to a multiple of 8, clamped to 32–640
```

> Corrected 2026-12-02: the shipped `rec_ppocr_v4.onnx` declares `[batch, 3, 32, dynamic width]`
> and rejects any other height (`Got: 48 Expected: 32`). The original `48 × 320` requirement
> belonged to a different PP-OCR export and was never valid for this model. The same geometry holds
> for its INT8 build (`rec_ppocr_v4_int8.onnx`, Task 10.4), which is what the worker loads.

### Acceptance Tests

PASS:

```text
Tensor shape:

[1,3,32,W] with 32 <= W <= 640 and W % 8 == 0
```

FAIL:

```text
Incorrect dimensions
Invalid tensor
```

---

# Task 4.3 — Recognition Model Execution

## Objective

Execute:

```text
recSession.run(...)
```

against cropped regions.

### Acceptance Tests

PASS:

```text
Recognition inference completes.

No exceptions.
```

FAIL:

```text
Inference failure
Worker crash
```

---

# Task 4.4 — Character Dictionary

## Objective

Implement:

```text
ppocr_keys_v1
```

character dictionary.

### Acceptance Tests

PASS:

```text
Dictionary loads.

Character lookup works.
```

FAIL:

```text
Missing dictionary
Invalid mapping
```

---

# Task 4.5 — CTC Greedy Decoder

## Objective

Convert recognition logits into text.

### Requirements

Implement:

```text
Argmax
Duplicate suppression
Blank removal
Dictionary mapping
```

### Acceptance Tests

PASS:

```text
Logits produce text.
```

FAIL:

```text
Empty output
Decoder exception
```

---

# Task 4.6 — Readable OCR Output

## Objective

Return decoded text to UI layer.

### Output

```javascript
{
  status: "COMPLETE",
  boxes: [...],
  text: "decoded OCR text"
}
```

### Acceptance Tests

PASS:

```text
Boxes returned.
Text returned.
```

FAIL:

```text
Boxes only.
No text.
```

---

# Task-to-Test Mapping

```text
Task 4.1 → Tests 4.1

Task 4.2 → Tests 4.2

Task 4.3 → Tests 4.3

Task 4.4 → Tests 4.4

Task 4.5 → Tests 4.5

Task 4.6 → Tests 4.6
```

---

# Smallest First Task

## Task 4.1

Text Region Cropping

Only implement cropping.

Do NOT implement:

```text
Recognition Tensor
Recognition Model
Character Dictionary
CTC Decoder
Text Output
```

---

# Build Prompt

```text
Using DESIGN.md as the only source of truth.

Phase 4
Task 4.1

Implement text region cropping only.

Modify only:

C:\Users\LMTest\promotional\WhatsApp Marketing and Automation Suite\ocr.worker.js

Requirements:

- Accept image data.
- Accept bounding box.
- Return cropped image region.

Do NOT implement:

- Recognition preprocessing
- Recognition inference
- Character dictionary
- CTC decoder
- Text output

Generate only one file.
```

---

# Review Prompt

```text
Review ocr.worker.js.

Validate Phase 4 Task 4.1.

Verify:

1. Region cropping exists.
2. Crop dimensions are valid.
3. Bounds are clamped safely.

Verify NOT implemented:

- Recognition preprocessing
- recSession.run()
- Character dictionary
- CTC decoder
- Readable text output

Output:

PASS
or

FAIL

List deviations only.
```

---

# Validation Prompt

```text
Validate Task 4.1.

Acceptance Criteria:

✅ Crop created
✅ Width > 0
✅ Height > 0
✅ Crop inside source image

Output:

PASS
or

FAIL
```

---

# Phase Completion Definition

Phase 4 completes only when:

```text
✅ Regions cropped
✅ Recognition preprocessing complete
✅ recSession inference complete
✅ Character dictionary implemented
✅ CTC decoder implemented
✅ Text returned from OCR engine
✅ Automated tests pass
```

Only after Phase 4 is complete may development proceed to:

```text
Phase 5
Lead Entity Extraction
```
## Task 4.2 Status

COMPLETED ✅

Acceptance Tests:
✅ preprocessForRecognition exists
✅ returns ONNX tensor
✅ shape = [1,3,32,W] (height read from session metadata; the model rejects 48 px)
✅ normalization implemented
✅ CHW layout implemented
✅ no recSession.run()
✅ no decoder
✅ no OCR text generation

Playwright Validation:
7 passed

Result:
PASS ✅