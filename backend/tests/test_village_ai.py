"""Small regression cases, not field accuracy benchmarks."""
import pytest
from app.services import inference
from app.services.routing import predict
from app.services.village_chat import answer


@pytest.mark.parametrize("text,category", [
    ("There are large potholes on the road", "Road"),
    ("Water pipe bursting near temple", "Water"),
    ("Overflowing garbage dump", "Sanitation"),
    ("Power cuts all night", "Electricity"),
    ("Teachers missing at primary school", "School"),
    ("No doctor available at clinic", "Health"),
    ("बिजली नहीं आ रही", "Electricity"),
    ("पानी की समस्या", "Water"),
])
def test_routing(text, category):
    result = predict(text)
    assert result["predictedCategory"] == category
    assert 0 <= result["confidence"] <= 1


def test_chat_uses_current_records_and_does_not_invent_budgets():
    road = dict(id="17", name="Lake road", condition="Critical Repair", type="Road Stretches",
                location={"description": "Near bridge"})
    view = dict(villages=[dict(name="Example", id="7")], session={"role": "admin"},
                infrastructure=[road], complaints=[], households=[], notices=[])
    result = answer(view, "Which road is in the worst condition?", [], [])
    assert "Lake road" in result["answer"]
    assert result["citations"][0]["id"] == "Asset-17"
    road["condition"] = "Good"
    assert not answer(view, "Which road needs repair?", [], [])["citations"]
    assert not answer(view, "How much budget is available?", [], [])["citations"]
    assert not answer(view, "Who wrote Hamlet?", [], [])["citations"]


def test_local_semantic_retrieval():
    if not (inference.ROOT / inference.MINI / "model_quantized.onnx").exists():
        pytest.skip("Run python -m app.download_models for model tests")
    matches = inference.rank("broken road", ["hospital", "damaged street"])
    assert matches[0][0] == 1


def test_image_inference_does_not_seed_a_defect_from_the_category():
    if not (inference.ROOT / inference.CLIP / "model_quantized.onnx").exists():
        pytest.skip("Run python -m app.download_models for model tests")
    image = (inference.ROOT.parent.parent / "public" / "logo.jpg").read_bytes()
    result = inference.inspect_photo(image)
    assert not result["detections"]
    assert "No clear match" in result["summary"]
