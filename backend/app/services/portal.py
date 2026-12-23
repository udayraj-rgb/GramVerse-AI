"""Translate database records into the portal's existing display types."""
import base64
from io import BytesIO
from PIL import Image, ImageOps
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import raiseload, joinedload
from app.models import Complaint, Household, Infrastructure
from app.models.portal import ComplaintDetails, HouseholdDetails, Notice
from app.services.village_profile import CENSUS, baseline as census_baseline

STATUSES = {"submitted": "Submitted", "under_review": "In Review",
            "work_order": "Work Order", "resolved": "Resolved", "in_progress": "Work Order"}
CONDITIONS = {"operational": "Good", "needs_repair": "Needs Maintenance", "critical": "Critical Repair"}
TYPES = {"transformer": "Transformer", "road": "Road Stretches", "school": "School", "health_center": "Health Sub-Center",
         "streetlight": "Solar Streetlight", "water_tank": "Water Tank", "handpump": "Handpump"}


def photo_bytes(url):
    if not url:
        return None
    try:
        prefix, encoded = url.split(",", 1)
        if prefix not in ("data:image/jpeg;base64", "data:image/png;base64", "data:image/webp;base64"):
            raise ValueError
        with Image.open(BytesIO(base64.b64decode(encoded, validate=True)), formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width * image.height > 25_000_000:
                raise ValueError
            image.thumbnail((1920, 1920))
            output = BytesIO()
            ImageOps.exif_transpose(image).convert("RGB").save(output, "JPEG", quality=88)
            return output.getvalue()
    except (ValueError, OSError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(422, "Upload a valid JPEG, PNG or WebP photo under 6 MB and 25 MP.")


def location(row, village):
    return dict(lat=row.latitude if row.latitude is not None else village.latitude or 0,
                lng=row.longitude if row.longitude is not None else village.longitude or 0)


def household(h, v, details):
    data = dict(aadhaarLastFour="", rationCardType="None", isKisanRegistered=False,
                matchedSchemeIds=[], volunteerName="Registry")
    data.update(details or {})
    data.update(id=str(h.id), villageId=str(v.id), villageName=v.name, headName=h.household_head,
                familySize=h.family_size, annualIncome=round(h.monthly_income * 12, 2),
                landHoldingAcres=h.land_holding_acres, casteCategory=h.caste_category,
                hasSanitationToilet=h.toilet_available, hasElectricity=h.electricity_available,
                surveyedAt=h.created_at, location=location(h, v))
    data.setdefault("drinkingWaterSource", "Tap Connection" if h.water_tap_available else "Other")
    return data


def asset(a, v):
    meta = a.extra_data or {}
    return dict(id=str(a.id), villageId=str(v.id), villageName=v.name, name=a.name,
                type=TYPES.get(a.type, a.type), condition=CONDITIONS.get(a.condition_status, a.condition_status),
                location=dict(**location(a, v), description=meta.get("description", "")),
                installYear=meta.get("installYear", 0), beneficiariesCount=meta.get("beneficiariesCount", 0),
                lastInspected=a.updated_at)


def issue(c, v, details):
    d = details or {}
    category = c.ai_category or "Road"
    severity, pop, cost = d.get("severity", 3), d.get("affectedPopulation", 0), d.get("estimatedCostLakhs", 1)
    return dict(id=str(c.id), citizenId="panch_" + str(v.id) if d.get("publicWork") else str(c.citizen_id), citizenName=c.citizen.name if c.citizen else "Citizen",
                citizenPhone=c.citizen.phone if c.citizen and not d.get("publicWork") else None, villageId=str(v.id), villageName=v.name,
                title=d.get("title", c.description[:80]), description=c.description,
                category=c.official_override_category or category, status=STATUSES.get(c.status, "In Review"),
                severity=severity, affectedPopulation=pop, estimatedCostLakhs=cost,
                priorityScore=round(severity * pop / max(0.1, cost), 1), hasPhoto=d.get("hasPhoto", False), hasVoice=d.get("hasVoice", False),
                location=dict(**location(c, v), landmark=d.get("landmark", v.name)),
                createdAt=c.created_at, updatedAt=c.updated_at, panchayatRemarks=c.official_remarks,
                aiOutput=dict(predictedCategory=d.get("prediction", category), confidence=c.ai_confidence or 0,
                              reasoning=d.get("reasoning", "Recorded category"), modelVersion=c.model_version or "Manual",
                              timestamp=c.created_at, cvDetections=d.get("vision", {}).get("detections", []),
                              cvAnalysisSummary=d.get("vision", {}).get("summary"), isOverridden=bool(c.official_override_category),
                              overriddenCategory=c.official_override_category, overrideReason=d.get("reason")))


def metrics(v, households, assets, issues):
    count = len(households)
    roads = [a for a in assets if a.type in ("road", "Road Stretches")]
    if roads:
        quality = round(100 * sum(a.condition_status == "operational" for a in roads) / len(roads))
    elif v.name in CENSUS:
        road_loss = sum(
            ((d or {}).get("severity", 3)) * 5
            for c, d in issues
            if c.status != "resolved" and (c.official_override_category or c.ai_category or "Road") == "Road"
            and not (d or {}).get("publicWork")
        ) if issues and isinstance(issues[0], tuple) else 0
        quality = max(0, 75 - road_loss)
    else:
        quality = 0

    resolved = sum((c[0] if isinstance(c, tuple) else c).status == "resolved" for c in issues)

    if v.name in CENSUS:
        base = census_baseline(v.name)
        prior = 10
        sample_pcts = [
            100 * sum(bool(getattr(h, field)) for h in households) / count if count else 0
            for field in ("water_tap_available", "electricity_available", "toilet_available")
        ]
        base_pcts = [base["tapWater2026"], base["electricity2026"], base["sanitation2026"]]
        water, electricity, sanitation = [
            round((bp * prior + sp * count) / (prior + count), 1) if count else bp
            for bp, sp in zip(base_pcts, sample_pcts)
        ]
        scores = [water, electricity, sanitation, quality]
        return dict(
            id=str(v.id), name=v.name, block=v.block, district=v.district, state=v.state,
            censusCode=base["censusCode"], censusName=base["censusName"],
            population=base["population2026"], population2011=base["baselinePopulation"],
            literacyRate=base["literacy2026"], totalHouseholds=base["households2026"],
            totalHouseholds2011=base["censusHouseholds"], projectionYear=2026,
            sampleSize=count, roadCount=len(roads),
            waterCoveragePct=water, electricityCoveragePct=electricity,
            sanitationCoveragePct=sanitation, roadQualityIndex=quality,
            developmentIndex=round(sum(scores) / len(scores), 1),
            activeComplaints=len(issues) - resolved, resolvedComplaints=resolved,
            budgetAllocatedLakhs=0, budgetUtilizedLakhs=0,
            center=[v.latitude or 0, v.longitude or 0]
        )

    water, electricity, sanitation = [
        round(100 * sum(bool(getattr(h, field)) for h in households) / count, 1) if count else 0
        for field in ("water_tap_available", "electricity_available", "toilet_available")]
    scores = [water, electricity, sanitation] + ([quality] if roads else [])
    return dict(id=str(v.id), name=v.name, block=v.block, district=v.district, state=v.state,
                population=sum(h.family_size for h in households) if count else 0,
                literacyRate=v.literacy_rate, totalHouseholds=count, waterCoveragePct=water,
                electricityCoveragePct=electricity, sanitationCoveragePct=sanitation,
                roadQualityIndex=quality, developmentIndex=round(sum(scores) / len(scores), 1),
                activeComplaints=len(issues) - resolved, resolvedComplaints=resolved,
                budgetAllocatedLakhs=0, budgetUtilizedLakhs=0, center=[v.latitude or 0, v.longitude or 0])


def visible_issue(c, v, details, owner):
    item = issue(c, v, details)
    if owner and (details or {}).get("_owner") != owner:
        item.update(title=f"{item['category']} complaint #{c.id}", description="Private details",
                    citizenName="Resident", citizenPhone=None, panchayatRemarks=None,
                    citizenId="panch_" + str(v.id) if (details or {}).get("publicWork") else "private",
                    hasPhoto=False, hasVoice=False,
                    location=dict(lat=v.latitude, lng=v.longitude, landmark=v.name))
        # Dashboards require classification metadata. Exclude free text and evidence.
        prediction = item["aiOutput"]
        item["aiOutput"] = {
            key: prediction[key] for key in (
                "predictedCategory", "confidence", "modelVersion", "timestamp",
                "isOverridden", "overriddenCategory",
            )
        }
        item["aiOutput"].update(reasoning="Shared category summary", cvDetections=[])
    return item


def visible_household(h, v, details, owner):
    item = household(h, v, details)
    recorded_by = item.pop("_owner", None)
    if owner and recorded_by != owner:
        item.update(headName=f"Survey #{h.id}", aadhaarLastFour="", volunteerName="Surveyor",
                    familySize=0, annualIncome=0, landHoldingAcres=0, casteCategory="Private",
                    matchedSchemeIds=[], rationCardType="Private", isKisanRegistered=False,
                    drinkingWaterSource="Tap Connection" if h.water_tap_available else "Other",
                    location=dict(lat=v.latitude, lng=v.longitude))
    return item


def visible_asset(a, v, owner):
    item = asset(a, v)
    if owner and (a.extra_data or {}).get("_owner") != owner:
        item.update(name=f"Asset #{a.id}", location=dict(lat=v.latitude, lng=v.longitude, description=v.name))
    return item


async def snapshot(db, user, villages):
    owner = db.info.get("owner")
    official = user.role in ("admin", "panchayat")
    houses = (await db.execute(select(Household, HouseholdDetails.data).options(raiseload("*"))
              .outerjoin(HouseholdDetails).where(Household.village_id.in_(villages))
              .order_by(Household.id.desc()))).all()
    assets = (await db.scalars(select(Infrastructure).where(Infrastructure.village_id.in_(villages)))).all()
    query = select(Complaint, ComplaintDetails.data).options(
        raiseload("*"), joinedload(Complaint.citizen).raiseload("*")).outerjoin(ComplaintDetails).where(
            Complaint.village_id.in_(villages)).order_by(Complaint.id.desc())
    if user.role == "citizen":
        query = query.where((Complaint.citizen_id == user.id) |
                            (ComplaintDetails.data["publicWork"].as_boolean() == True))
    elif not official:
        query = query.where(False)
    issues = (await db.execute(query)).all()
    notices = await db.scalars(select(Notice).where(Notice.village_id.in_(villages)).order_by(Notice.id.desc()))
    return dict(
        seedHouseholdIds=[str(h.id) for h, details in houses if details is None]
            if official and db.info.get("demo") else [],
        session=dict(isAuthenticated=True, role=user.role, user=dict(id=str(user.id), name=user.name,
                     email=None if owner else user.email, phone=user.phone, designation=user.role.title(),
                     villageId=str(user.village_id), villageName=villages.get(user.village_id, next(iter(villages.values()))).name)),
        villages=[metrics(v, [h for h, _ in houses if h.village_id == v.id],
                          [a for a in assets if a.village_id == v.id],
                          [(c, d) for c, d in issues if c.village_id == v.id]) for v in villages.values()],
        coverage={"hasSanitationToilet": sum(h.toilet_available for h, _ in houses),
                  "hasElectricity": sum(h.electricity_available for h, _ in houses),
                  "drinkingWaterSource": sum(h.water_tap_available for h, _ in houses)},
        households=[visible_household(h, villages[h.village_id], d, owner) for h, d in houses] if official else [],
        infrastructure=[visible_asset(a, villages[a.village_id], owner) for a in assets],
        complaints=[visible_issue(c, villages[c.village_id], d, owner) for c, d in issues],
        notices=[dict({k: v for k, v in n.data.items() if k != "_owner"}, id=str(n.id), villageId=str(n.village_id), date=n.created_at) for n in notices])
