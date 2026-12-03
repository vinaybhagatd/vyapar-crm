"""Build-time tool: INT8-quantise the PP-OCRv4 recognition model.

This is NOT a runtime dependency of ClientHub. It produces the static asset
``models/rec_ppocr_v4_int8.onnx`` and is committed so the asset can be
reproduced or re-validated. Requires ``onnx``, ``onnxruntime``, ``numpy`` and
``Pillow`` in the build environment only.

Why the steps below are needed
------------------------------
* The shipped ``rec_ppocr_v4.onnx`` stores its weights as ``Constant`` nodes
  rather than graph initializers, so the ONNX quantiser cannot see them.
  They are lifted to initializers first (111.6 MB either way).
* ORT's static quantiser inserts per-channel ``DequantizeLinear`` nodes, which
  need opset >= 13. The model is opset 11, so the final graph is upgraded and
  the single ``Squeeze`` is rewritten to its opset-13 (axes-as-input) form.
* Calibration needs concrete shapes, so batch/width are frozen to 1x320 while
  calibrating, then restored to symbolic dims in the saved asset.

Result: 111.6 MB -> 37.6 MB. On realistic font renderings at the worker's own
geometry (32 px height, aspect-preserved width) the decoded text is identical to
the float model; per-timestep argmax agreement averages ~99%, with the remainder
being blank/label flips that CTC collapses. The remaining ~12.8 MB of float32
constants are the LSTM gate weights, which are concatenated before the LSTM and
are not covered by Conv/MatMul quantisation.

Usage
-----
    python scripts/quantize-recognition-model.py \
        --source models/rec_ppocr_v4.onnx \
        --output models/rec_ppocr_v4_int8.onnx \
        --verify

The default source is the float model that ships in ``models/``. Keep it: it is
the provenance for the quantised asset and the reference for parity checks.
"""

import argparse
import os
import tempfile

import numpy as np
import onnx
from onnx import numpy_helper
from PIL import Image, ImageDraw, ImageFont

CALIBRATION_WIDTH = 320
CALIBRATION_HEIGHT = 32

SAMPLES = [
    "Rahul Sharma",
    "Sharma Retail & Logistics",
    "+91 98765 43210",
    "rahul@sharmatraders.in",
    "Meera Nair",
    "Nair Consulting LLP",
    "+91 90000 11111",
    "meera@nairconsulting.in",
    "Amit Rao",
    "Rao Traders",
    "amit.rao@example.com",
    "Priya Desai",
    "Desai & Sons",
    "+91 91234 56789",
    "priya@desaisons.co.in",
    "Office: 14 MG Road, Bengaluru 560001",
]


def lift_constants(model):
    """Move single-tensor ``Constant`` nodes into graph initializers."""
    keep = []
    lifted = 0
    for node in model.graph.node:
        is_single_value = (
            node.op_type == "Constant"
            and len(node.attribute) == 1
            and node.attribute[0].name == "value"
        )
        if is_single_value:
            initializer = onnx.TensorProto()
            initializer.CopyFrom(node.attribute[0].t)
            initializer.name = node.output[0]
            model.graph.initializer.append(initializer)
            lifted += 1
            continue
        keep.append(node)
    del model.graph.node[:]
    model.graph.node.extend(keep)
    return lifted


def set_input_dims(model, dims):
    """Pin every graph input dimension to a concrete value."""
    for graph_input in model.graph.input:
        for dim, value in zip(graph_input.type.tensor_type.shape.dim, dims):
            dim.ClearField("dim_param")
            dim.dim_value = value


def restore_dynamic_dims(model, dims):
    """Replace the calibration shapes with dynamic dims (as -1, matching the source)."""
    for graph_input in model.graph.input:
        for dim, value in zip(graph_input.type.tensor_type.shape.dim, dims):
            dim.ClearField("dim_param")
            dim.dim_value = -1 if value is None else value
    for graph_output in model.graph.output:
        for dim in graph_output.type.tensor_type.shape.dim:
            dim.ClearField("dim_param")
            dim.dim_value = -1
    # The quantiser writes value_info with the shapes it saw while calibrating
    # (batch 1, width 320). Those static widths make ORT log a shape mismatch
    # warning on every inference at any other width, so drop the hint layer and
    # let ORT re-infer shapes when it loads the model.
    del model.graph.value_info[:]


def upgrade_squeeze_to_opset13(model):
    """Rewrite ``Squeeze`` axes attributes as inputs and bump the opset."""
    added = []
    for node in model.graph.node:
        if node.op_type != "Squeeze":
            continue
        axes_attr = next((a for a in node.attribute if a.name == "axes"), None)
        if axes_attr is None:
            continue
        axes_name = node.name + "_axes"
        added.append(
            numpy_helper.from_array(np.array(axes_attr.ints, dtype=np.int64), axes_name)
        )
        remaining = [a for a in node.attribute if a.name != "axes"]
        del node.attribute[:]
        node.attribute.extend(remaining)
        node.input.append(axes_name)
    model.graph.initializer.extend(added)
    for opset in model.opset_import:
        if opset.domain == "":
            opset.version = 13


def make_crop(text, width, rng):
    """Render a synthetic line of text as a normalised 1x3x32xW tensor."""
    font = ImageFont.load_default(size=22)
    image = Image.new("L", (600, 64), 255)
    draw = ImageDraw.Draw(image)
    x = 2
    y = 6 + int(rng.integers(0, 8))
    while x < 560:
        draw.text((x, y), text, fill=int(rng.integers(0, 60)), font=font)
        x += int(rng.integers(30, 70))

    bbox = image.getbbox()
    if bbox:
        image = image.crop((0, max(0, bbox[1] - 2), image.width, min(image.height, bbox[3] + 2)))

    aspect_width = max(32, min(640, int(round(image.width * 32.0 / image.height / 8.0)) * 8))
    image = image.resize((aspect_width, 32), Image.BILINEAR).resize((width, 32), Image.BILINEAR)

    pixels = np.asarray(image, dtype=np.float32) / 255.0
    pixels = (pixels - 0.5) / 0.5
    return np.stack([pixels, pixels, pixels], axis=0)[None, ...]


class CalibrationReader:
    """Feeds one synthetic crop per ``get_next`` call, as ORT expects."""

    def __init__(self):
        rng = np.random.default_rng(7)
        self.batches = [
            {"x": make_crop(SAMPLES[i % len(SAMPLES)], CALIBRATION_WIDTH, rng)}
            for i in range(24)
        ]
        self.index = 0

    def get_next(self):
        if self.index >= len(self.batches):
            return None
        batch = self.batches[self.index]
        self.index += 1
        return batch

    def rewind(self):
        self.index = 0


def quantise(source, output):
    from onnxruntime.quantization import QuantFormat, QuantType, quantize_static

    model = onnx.load(source)
    lifted = lift_constants(model)
    print(f"lifted {lifted} constant tensors to initializers")

    for opset in list(model.opset_import):
        if opset.domain == "Paddle":
            model.opset_import.remove(opset)

    set_input_dims(model, [1, 3, CALIBRATION_HEIGHT, CALIBRATION_WIDTH])
    onnx.checker.check_model(model)

    with tempfile.TemporaryDirectory() as tmp:
        calibration_model = os.path.join(tmp, "rec-calibration.onnx")
        onnx.save(model, calibration_model)

        quantize_static(
            calibration_model,
            output,
            CalibrationReader(),
            quant_format=QuantFormat.QDQ,
            per_channel=True,
            activation_type=QuantType.QUInt8,
            weight_type=QuantType.QInt8,
            op_types_to_quantize=["Conv", "MatMul", "Gemm"],
            extra_options={"ActivationSymmetric": False, "WeightSymmetric": True},
        )

    quantised = onnx.load(output)
    upgrade_squeeze_to_opset13(quantised)
    restore_dynamic_dims(quantised, [None, 3, CALIBRATION_HEIGHT, None])
    onnx.checker.check_model(quantised)
    onnx.save(quantised, output)

    print(f"quantised {output} ({os.path.getsize(output) / 1e6:.1f} MB)")


def _load_font(size):
    """Prefer a real TrueType face; fall back to Pillow's bitmap default."""
    for candidate in (
        r"C:\Windows\Fonts\arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ):
        if os.path.exists(candidate):
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default(size=size)


VERIFY_LINES = [
    ("Rahul Sharma", 44),
    ("Sharma Retail & Logistics", 30),
    ("+91 98765 43210", 30),
    ("rahul@sharmatraders.in", 28),
    ("Nair Consulting LLP", 30),
    ("Desai & Sons", 30),
    ("priya@desaisons.co.in", 28),
    ("Office: 14 MG Road, Bengaluru 560001", 26),
]


def realistic_crop(text, font_size):
    """Render a line at ~32 px height with aspect preserved, as the worker does."""
    font = _load_font(font_size)
    probe = ImageDraw.Draw(Image.new("L", (8, 8)))
    box = probe.textbbox((0, 0), text, font=font)
    image = Image.new("L", (box[2] - box[0] + 8, font_size + 8), 255)
    ImageDraw.Draw(image).text((4 - box[0], 4 - box[1]), text, fill=0, font=font)
    bbox = image.getbbox()
    image = image.crop((0, max(0, bbox[1] - 2), image.width, min(image.height, bbox[3] + 2)))
    width = max(32, min(640, int(round(image.width * 32.0 / image.height / 8.0)) * 8))
    image = image.resize((width, 32), Image.BILINEAR)
    pixels = np.asarray(image, dtype=np.float32) / 255.0
    pixels = (pixels - 0.5) / 0.5
    return np.stack([pixels, pixels, pixels], axis=0)[None, ...]


def decode(indices):
    """CTC collapse: drop blanks and repeated labels."""
    out, previous = [], -1
    for index in indices:
        if index != 0 and index != previous:
            out.append(int(index))
        previous = index
    return tuple(out)


def verify(source, quantised_path):
    import onnxruntime as ort

    float_session = ort.InferenceSession(source, providers=["CPUExecutionProvider"])
    int8_session = ort.InferenceSession(quantised_path, providers=["CPUExecutionProvider"])

    agreements, mismatches = [], []
    for text, font_size in VERIFY_LINES:
        tensor = realistic_crop(text, font_size)
        reference = float_session.run(None, {"x": tensor})[0].argmax(-1)[0]
        candidate = int8_session.run(None, {"x": tensor})[0].argmax(-1)[0]
        agreement = float((reference == candidate).mean())
        agreements.append(agreement)
        same_text = decode(reference) == decode(candidate)
        if not same_text:
            mismatches.append(text)
        print(f"  {text[:38]:38s} w={tensor.shape[3]:3d} timesteps {agreement:.3f} text "
              f"{'same' if same_text else 'DIFF'}")

    print(f"  decoded text identical on {len(VERIFY_LINES) - len(mismatches)}/{len(VERIFY_LINES)} lines; "
          f"mean timestep agreement {sum(agreements) / len(agreements):.4f}")
    if mismatches:
        raise SystemExit(f"decoded text changed for: {mismatches}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", default="models/rec_ppocr_v4.onnx")
    parser.add_argument("--output", default="models/rec_ppocr_v4_int8.onnx")
    parser.add_argument(
        "--verify",
        action="store_true",
        help="compare argmax output against the float model after quantising",
    )
    args = parser.parse_args()

    quantise(args.source, args.output)
    if args.verify:
        verify(args.source, args.output)


if __name__ == "__main__":
    main()
