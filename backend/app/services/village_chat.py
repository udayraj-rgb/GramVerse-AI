"""Ground answers in a fresh, permission-filtered view of one village."""
import logging
import re
from app.services.inference import rank, ROOT, MINI

logger = logging.getLogger(__name__)


def document(key, title, text):
    return dict(id=key, docTitle=title, excerpt=text, section=title, sourceDoc=key)


def terms(text):
    return set(re.findall(r"[\w-]+", text.lower())) - set(
        "a an is are the of where how which this for in our to it what village i my with have has show me about and".split())


def retrieve(query, docs):
    if not docs:
        return []
    passages = [d["docTitle"] + " " + d["excerpt"] for d in docs]
    words = terms(query)
    scores = [len(terms(text) & words) / max(1, len(words)) for text in passages]
    if (ROOT / MINI / "model_quantized.onnx").exists():
        try:
            for i, score in rank(query, passages):
                if score >= .42:
                    scores[i] += score
        except Exception:
            logger.warning("Vector search unavailable. Using lexical retrieval.")
    order = sorted(range(len(scores)), key=scores.__getitem__, reverse=True)
    return [docs[i] for i in order[:3] if scores[i] >= .28]


def answer(view, message, history, schemes):
    village = view["villages"][0]
    name, vid = village["name"], village["id"]
    q = message.lower().strip()
    if re.search(r"\b(paani|pani|jal|nal)\b|पानी|जल आपूर्ति", q):
        q += " tap water"
    if re.search(r"\b(bijli|bijalee)\b", q):
        q += " electricity"
    if re.search(r"\b(shikayat|shikayatein|shikayaten)\b", q):
        q += " complaint"
    if re.search(r"\b(sadak|sadke)\b", q):
        q += " road"
    if history and re.search(r"^(and |what about|how about|when |why |where |उस|और )|\b(it|they|those|them|its|their)\b", q):
        q = q + " " + history[-1].lower()
    # A follow-up can change a filter without changing the subject.
    latest = message.lower()
    if re.search(r"\b(resolved|closed)\b", latest):
        q = re.sub(r"\b(pending|unresolved|open|active)\b", "", q)
    if re.search(r"\b(water|electricity|toilets?|sanitation)\b", latest) and "complaint" not in q:
        q = latest
    official = view["session"]["role"] in ("admin", "panchayat")
    issues, assets = view["complaints"], view["infrastructure"]
    houses = view["households"]

    def kpi(title, text):
        return document(f"KPI-{vid}-{title}", f"{name} · {title}", text)

    def delivery(matches, empty="I couldn't find that in the accessible records. Try a road, scheme or complaint ID."):
        text = "\n".join(d["excerpt"] for d in matches) if matches else empty
        return dict(answer=text, citations=[dict(d, sourceDoc=f"{name} / {d['id']}") for d in matches],
                    engine="Local records")

    def match(pattern):
        return re.search(pattern, q)

    profile = view.get("demo_profile")
    if profile and match(r"sar[ -]?pan[ch]+|sarpanch|सरपंच|ग्राम प्रधान|gram pradhan|village (?:head|chief)|head of (?:our |the )?(?:gram )?panchayat"):
        leader = profile["sarpanch"]
        text = (f"The GramVerse demo profile lists {leader} as sarpanch of {name}." if leader
                else f"The GramVerse demo has no sarpanch listed for {name}.")
        return delivery([kpi("Panchayat profile", text)])
    if profile and match(r"\b(?:district|block|state|tehsil)\b|जिला|ज़िला|ब्लॉक"):
        return delivery([kpi("Village profile", f"{name} · {profile['block']} block, "
                             f"{profile['district']} district, {profile['state']}.")])
    if re.fullmatch(r"(hi|hey|hello|namaste|नमस्ते|हेलो|thanks|thank you)[!.? ]*", latest):
        return delivery([], "Namaste! I can help you find village services, survey figures or the status of a complaint.")
    if re.search(r"complaint|grievance|shikayat|शिकायत", latest) and re.search(
            r"file|lodge|submit|write|draft|raise|register a|kaise|करें|दर्ज", latest):
        return delivery([], "Describe the issue and landmark. Choose Use in grievance below your message to review the form before submitting.")
    if match(r"budget|grant utilization|बजट"):
        return delivery([], f"No verified budget is recorded for {name}.")
    for scheme in schemes:
        code = scheme["code"]
        if code.lower().replace("-", " ") in q.replace("-", " ") or (code == "PMAY-G" and "pmay" in q):
            text = (f"{code}: {scheme['description']} Documents: {', '.join(scheme['required_documents'])}. "
                    + "Recorded criteria: " + ", ".join(f"{k.replace('_', ' ')} = {v}" for k, v in scheme["eligibility_rules"].items()))
            return delivery([document("Scheme-" + code, scheme["name"], text)])

    if match(r"toilet|sanitation|शौचालय|tap|drinking water|water connection|नल|electricity|बिजली") and not match(r"complaint|grievance|issue|repair|broken|damaged|worst|asset|tank|handpump"):
        field, label = ("hasSanitationToilet", "toilet") if match("toilet|sanitation|शौचालय") else (
            ("hasElectricity", "electricity") if match("electricity|बिजली") else ("drinkingWaterSource", "tap water"))
        missing = [h for h in houses if not (h[field] == "Tap Connection" if field == "drinkingWaterSource" else h[field])]
        count = village["totalHouseholds"]
        if match(r"which|list|names|कौन") and not official:
            return delivery([], "Household lists are restricted to authorized officials.")
        if not count:
            return delivery([], "No surveyed households are recorded for this village.")
        if official and match(r"which|list|names|कौन"):
            selected = missing if match("lack|without|missing|no |नहीं") else [h for h in houses if h not in missing]
            return delivery([document("Household-" + h["id"], "Household registry",
                            f"{h['headName']} · {label} {'missing' if h in missing else 'recorded'}") for h in selected[:20]],
                            "No matching household records.")
        served = count - len(missing) if official else view["coverage"][field]
        return delivery([kpi(label, f"{name}: {served} of {count} surveyed households have {label}. {count-served} lack it.")])

    if match(r"population|literacy|household count|how many households|जनसंख्या"):
        return delivery([kpi("census", f"{name} has {village['totalHouseholds']} surveyed households, "
                             f"{village['population']} surveyed residents and {village['literacyRate']}% baseline literacy.")])

    issue_docs = [document("Complaint-" + c["id"], c["title"],
                  f"#{c['id']} · {c['title']} · {c['category']} · {c['status']} · {c['location']['landmark']}. "
                  + (c.get("panchayatRemarks") or c["description"])[:300]) for c in issues]
    asset_docs = [document("Asset-" + a["id"], a["name"],
                  f"{a['name']} · {a['type']} · {a['condition']} · {a['location']['description']}") for a in assets]
    if match(r"complaint|grievance|शिकायत|#\d+|ticket"):
        number = match(r"(?:#|complaint\s*|ticket\s*)(\d+)")
        if number:
            return delivery([d for d in issue_docs if d["id"] == "Complaint-" + number[1]])
        pairs = [(c, d) for c, d in zip(issues, issue_docs) if not c["citizenId"].startswith("panch_")]
        if match("pending|open|unresolved|active|लंबित"):
            pairs = [(c, d) for c, d in pairs if c["status"] != "Resolved"]
        elif match("resolved|closed"):
            pairs = [(c, d) for c, d in pairs if c["status"] == "Resolved"]
        for category in ["Road", "Water", "Health", "School", "Sanitation", "Electricity"]:
            if category.lower() in terms(q):
                pairs = [(c, d) for c, d in pairs if c["category"] == category]
                break
        title = "Village register" if official else "Your register"
        summary = document("Register-" + vid, title, f"{title} · {len(pairs)} matching complaints.")
        if match("how many|count|कितन|kitn"):
            return delivery([summary])
        return delivery([summary] + [d for _, d in pairs[:5]])
    if match(r"worst|repair|damaged|critical|खराब"):
        candidates = [(a, d) for a, d in zip(assets, asset_docs) if a["condition"] != "Good"]
        if match(r"road|सड़क"):
            candidates = [(a, d) for a, d in candidates if "road" in a["type"].lower()]
        candidates.sort(key=lambda item: item[0]["condition"] != "Critical Repair")
        return delivery([d for _, d in candidates[:5]], "No matching repair needs are recorded in the asset register.")
    if match(r"\b(roads?|streets?|schools?|pumps?|handpumps?|reservoirs?|assets?|clinics?|streetlights?)\b"):
        return delivery(retrieve(q, asset_docs))
    docs = asset_docs + [document("Notice-" + n["id"], n["title"], n["content"]) for n in view["notices"]]
    docs.extend(document("Scheme-" + s["code"], s["name"], s["description"]) for s in schemes)
    return delivery(retrieve(q, docs))
