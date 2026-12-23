"""Local ONNX inference with pinned weights and no network access."""
from functools import lru_cache
from io import BytesIO
from threading import Lock
from PIL import Image, ImageOps
from app.download_models import ROOT

MINI = "all-MiniLM-L6-v2"
CLIP = "clip-vit-base-patch32"
_lock = Lock()


@lru_cache(maxsize=2)
def load(name):
    import onnxruntime as ort
    from tokenizers import Tokenizer
    folder = ROOT / name
    tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
    tokenizer.enable_padding()
    tokenizer.enable_truncation(max_length=77 if name == CLIP else 192)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return tokenizer, ort.InferenceSession(str(folder / "model_quantized.onnx"),
                                           options, providers=["CPUExecutionProvider"])


def run(name, texts, pixels=None):
    import numpy as np
    with _lock:
        tokenizer, model = load(name)
        tokens = tokenizer.encode_batch(texts)
    args = {"input_ids": np.array([t.ids for t in tokens], dtype=np.int64),
            "attention_mask": np.array([t.attention_mask for t in tokens], dtype=np.int64),
            "token_type_ids": np.array([t.type_ids for t in tokens], dtype=np.int64),
            "pixel_values": pixels}
    out = model.run(None, {i.name: args[i.name] for i in model.get_inputs()})
    return dict(zip([i.name for i in model.get_outputs()], out)), args["attention_mask"]


@lru_cache(maxsize=32)
def embed(texts):
    import numpy as np
    output, mask = run(MINI, list(texts))
    vectors = (output["last_hidden_state"] * mask[:, :, None]).sum(1)
    return (vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-8)).astype("float32")


def rank(query, passages):
    import numpy as np
    import faiss
    matrix = np.vstack([embed(tuple(passages[i:i+16])) for i in range(0, len(passages), 16)])
    index = faiss.IndexFlatIP(matrix.shape[1])
    index.add(matrix)
    scores, ids = index.search(embed((query,)), min(4, len(passages)))
    return [(int(i), float(s)) for i, s in zip(ids[0], scores[0])]


LABELS = [
    ("pothole", "Road", "a damaged asphalt road with deep potholes"),
    ("garbage", "Sanitation", "a large pile of garbage and litter on the street"),
    ("waterlogging", "Sanitation", "a flooded street with standing water"),
    ("leak", "Water", "a broken water pipe leaking water"),
    ("electrical fault", "Electricity", "a damaged utility pole with fallen electrical wires"),
    ("unrelated", None, "a normal scene without visible infrastructure damage"),
    ("unrelated", None, "a logo, a drawing, a screenshot or a blank image"),
    ("unrelated", None, "a portrait of a person"),
]


def inspect_photo(photo):
    try:
        return _inspect_photo(photo)
    except Exception:
        import logging
        logging.getLogger(__name__).exception("Image could not be classified")
        return {"detections": [], "summary": "Image analysis unavailable. Review manually."}


def _inspect_photo(photo):
    if not photo:
        return {"detections": [], "summary": "No photo attached."}
    with Image.open(BytesIO(photo)) as image:
        if min(image.size) < 64:
            return {"detections": [], "summary": "Photo is too small to assess. Review manually."}
        if not (ROOT / CLIP / "model_quantized.onnx").exists():
            return {"detections": [], "summary": "Image model unavailable. Review manually."}
        import numpy as np
        rgb = ImageOps.fit(image.convert("RGB"), (224, 224), method=Image.Resampling.BICUBIC)
        pixels = (np.asarray(rgb) / 255 - [0.48145466, 0.4578275, 0.40821073]) / [0.26862954, 0.26130258, 0.27577711]
    out, _ = run(CLIP, ["a photo of " + item[2] for item in LABELS],
                 pixels.transpose(2, 0, 1)[None].astype("float32"))
    logits = out["logits_per_image"][0]
    scores = np.exp(logits - logits.max())
    scores /= scores.sum()
    label, category, description = LABELS[int(scores.argmax())]
    if not category or scores.max() < .5:
        return {"detections": [], "summary": "No clear match to a supported issue. Review manually."}
    return {"category": category, "summary": f"Possible {label} ({category}). Verify on site.",
            "detections": [{"label": label, "confidence": float(scores.max()), "description": description}]}
