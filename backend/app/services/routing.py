"""Six-category baseline trained on short, authored multilingual examples."""
from functools import lru_cache
from app.services.ai_classifier import classify_complaint_text

EXAMPLES = {
    "Road": "deep potholes on the road|damaged bridge|village road needs resurfacing|cracked pavement|unsafe highway|broken street surface|asphalt washed away|road repair|pothole near school|सड़क में गड्ढे|सड़क टूटी है|sadak kharab hai|gaddha hai",
    "Sanitation": "garbage collection missed|overflowing drain|sewage on the street|toilet is blocked|trash and waste pile|dirty public toilets|waterlogging after rain|clogged sewer|rubbish not collected|कचरा नहीं उठा|नाली बंद है|सफाई चाहिए|kachra jama hai|nali band hai",
    "Electricity": "power cut|no electricity|streetlight is not working|fallen electric wires|transformer burnt|frequent power outages|low voltage supply|electric pole broken|street light off|बिजली नहीं है|बिजली का खंभा|बत्ती बंद है|bijli nahi hai|light nahi aa rahi",
    "Water": "no drinking water|broken handpump|tap water is dirty|leaking pipeline|dry borewell|tank is empty|water supply stopped|pipe leak|drinking water contaminated|hand pump repair|पानी नहीं आ रहा|पानी की पाइप टूटी|हैंडपंप खराब है|pani nahi aa raha|nal kharab hai",
    "Health": "clinic is closed|hospital lacks doctors|medicines unavailable|health centre understaffed|ambulance never arrived|vaccination camp|nurse absent|medical services unavailable|अस्पताल बंद है|दवा नहीं मिली|डॉक्टर नहीं है|dawai nahi mili|aspatal band hai",
    "School": "teacher absent|classroom roof leaking|primary school closed|school building unsafe|missing textbooks|school children have no desks|midday meal missing|education facilities|स्कूल बंद है|शिक्षक नहीं आते|कक्षा की छत|school mein teacher nahi hai"
}


@lru_cache(maxsize=1)
def train():
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    texts, labels = zip(*[(text, label) for label, examples in EXAMPLES.items()
                          for text in examples.split("|")])
    strength = {"alpha": 1/30} if "alpha" in LogisticRegression().get_params() else {"C": 30}
    model = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True),
                          LogisticRegression(**strength, max_iter=500, class_weight="balanced"))
    return model.fit(texts, labels)


def predict(text):
    label, score, version = classify_complaint_text(text)
    try:
        model = train()
        probs = model.predict_proba([text])[0]
        if probs.max() >= .33 or label == "General":
            label = str(model.classes_[probs.argmax()]) if probs.max() >= .25 else None
            score = float(probs.max())
            version = "TF-IDF + logistic regression"
    except ImportError:
        pass
    return dict(predictedCategory=None if label == "General" else label, confidence=score,
                modelVersion=version, reasoning=f"{version} · Check the proposed category before submitting.")
