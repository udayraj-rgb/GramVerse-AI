"""Authenticated workflows shared by the four portals."""
import secrets
import time
from typing import Literal
from collections import deque
from fastapi import Request

from fastapi import APIRouter, Depends, HTTPException, Response, Path
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select, delete, update
from sqlalchemy.orm import raiseload

from app.core.portal_auth import current_account, villages_for, password_hash, digest, bearer_scheme
from app.database.session import get_db
from app.models import User, Household, Infrastructure, Complaint, Survey, SchemeRecommendation
from app.models.portal import Account, Session, Notice, HouseholdDetails, ComplaintDetails
from app.schemas.portal import Login, HouseholdInput, AssetInput, Issue, Review, Announcement
from app.services.portal import CONDITIONS, TYPES, STATUSES, snapshot, photo_bytes
from app.services.ai_classifier import classify_complaint_text

router = APIRouter(prefix="/portal", tags=["Portal"])
OFFICIALS = ("panchayat", "admin")
_recent_logins = deque(maxlen=4096)


@router.post("/login")
async def login(body: Login, request: Request, response: Response, db=Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    host = request.client.host if request.client else "unknown"
    now = time.monotonic()
    while _recent_logins and _recent_logins[0][0] < now - 60:
        _recent_logins.popleft()
    if sum(ip == host for _, ip in _recent_logins) >= 30:
        raise HTTPException(429, "Too many sign-in attempts. Try again in a minute.")
    _recent_logins.append((now, host))
    result = (await db.execute(select(User, Account).options(raiseload("*")).join(Account)
              .where(User.email == body.email.strip().lower()))).first()
    stored = result[1].password_hash if result else "00" * 16
    candidate = await run_in_threadpool(password_hash, body.password.get_secret_value(), stored.split(".")[0])
    if not secrets.compare_digest(candidate, stored) or not result or not result[0].is_active or result[0].role != body.role:
        raise HTTPException(401, "Check your portal, email and password.")
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    await db.execute(delete(Session).where(Session.expires <= now))
    db.add(Session(digest=digest(token), user_id=result[0].id, expires=now + 43200))
    await db.commit()
    return {"token": token}


@router.post("/logout")
async def logout(creds=Depends(bearer_scheme), db=Depends(get_db)):
    if creds:
        await db.execute(delete(Session).where(Session.digest == digest(creds.credentials)))
    return {"signedOut": True}


@router.get("/snapshot")
async def read(response: Response, user=Depends(current_account), db=Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return await snapshot(db, user, await villages_for(db, user))


async def authorize(db, user, village, roles=OFFICIALS):
    if user.role not in roles or village not in await villages_for(db, user):
        raise HTTPException(403, "Access denied.")


async def record(db, user, model, key, roles=OFFICIALS):
    row = await db.get(model, key, options=[raiseload("*")])
    if not row:
        raise HTTPException(404, "Record unavailable.")
    await authorize(db, user, row.village_id, roles)
    return row


@router.post("/complaints")
async def submit(body: Issue, user=Depends(current_account), db=Depends(get_db)):
    await authorize(db, user, body.villageId, (*OFFICIALS, "citizen"))
    photo = await run_in_threadpool(photo_bytes, body.imageUrl)
    prediction, confidence, version = classify_complaint_text(body.description)
    point = body.location
    row = Complaint(citizen_id=user.id, village_id=body.villageId, description=body.description,
                    status="submitted" if user.role == "citizen" else "under_review",
                    latitude=point.lat, longitude=point.lng, location=f"SRID=4326;POINT({point.lng} {point.lat})",
                    ai_category=body.category, ai_confidence=confidence, model_version=version)
    db.add(row)
    await db.flush()
    data = body.model_dump(include={"title", "severity", "affectedPopulation", "estimatedCostLakhs"})
    data.update(publicWork=user.role in OFFICIALS, landmark=point.landmark, prediction=prediction, hasPhoto=bool(photo))
    db.add(ComplaintDetails(complaint_id=row.id, data=data, photo=photo))
    await db.commit()
    return {"id": str(row.id)}


@router.get("/complaints/{key}/photo")
async def evidence(key: int, user=Depends(current_account), db=Depends(get_db)):
    row = await record(db, user, Complaint, key, (*OFFICIALS, "citizen"))
    if user.role == "citizen" and row.citizen_id != user.id:
        raise HTTPException(403)
    photo = await db.scalar(select(ComplaintDetails.photo).where(ComplaintDetails.complaint_id == key))
    if not photo:
        raise HTTPException(404)
    return Response(photo, media_type="image/jpeg", headers={"Cache-Control": "private, no-store"})


@router.patch("/complaints/{key}")
async def review(key: int, body: Review, user=Depends(current_account), db=Depends(get_db)):
    row = await record(db, user, Complaint, key)
    if body.status:
        row.status = next(k for k, v in STATUSES.items() if v == body.status)
    if body.remarks is not None:
        row.official_remarks = body.remarks
    if body.category:
        row.official_override_category = body.category
        details = await db.get(ComplaintDetails, key)
        if not details:
            details = ComplaintDetails(complaint_id=key, data={})
            db.add(details)
        details.data = dict(details.data, reason=body.reason)
    await db.commit()
    return {"id": key}


def fill_household(row, body):
    row.household_head = body.headName
    row.family_size = body.familySize
    row.monthly_income = body.annualIncome / 12
    row.caste_category = body.casteCategory
    row.land_holding_acres = body.landHoldingAcres
    row.water_tap_available = body.drinkingWaterSource == "Tap Connection"
    row.electricity_available = body.hasElectricity
    row.toilet_available = body.hasSanitationToilet
    row.latitude, row.longitude = body.location.lat, body.location.lng
    return body.model_dump(include={"drinkingWaterSource", "aadhaarLastFour", "matchedSchemeIds",
                                    "rationCardType", "isKisanRegistered"})


@router.put("/households/{key}")
async def edit(key: int, body: HouseholdInput, user=Depends(current_account), db=Depends(get_db)):
    row = await record(db, user, Household, key)
    if body.villageId != row.village_id:
        raise HTTPException(403)
    details = await db.get(HouseholdDetails, key)
    if not details:
        details = HouseholdDetails(household_id=key, data={})
        db.add(details)
    details.data = {**details.data, **fill_household(row, body)}
    await db.commit()
    return {"id": key}


@router.put("/surveys/{key}")
async def sync(body: HouseholdInput | AssetInput, key: str = Path(min_length=8, max_length=48),
               user=Depends(current_account), db=Depends(get_db)):
    await authorize(db, user, body.villageId, (*OFFICIALS, "survey"))
    uid = f"{user.id}:{key}"
    existing = await db.scalar(select(Survey).where(Survey.client_uuid == uid))
    if existing:
        if existing.survey_data != body.model_dump():
            raise HTTPException(409, "Survey ID already used.")
        return {"ack": key}
    point = body.location
    survey = Survey(client_uuid=uid, volunteer_id=user.id, survey_data=body.model_dump(),
                    latitude=point.lat, longitude=point.lng)
    if isinstance(body, HouseholdInput):
        row = Household(village_id=body.villageId)
        data = fill_household(row, body)
        db.add(row)
        await db.flush()
        db.add(HouseholdDetails(household_id=row.id, data=dict(data, volunteerName=user.name)))
        survey.household_id = row.id
        survey.survey_type = "household"
    else:
        survey.survey_type = "infrastructure"
        db.add(Infrastructure(village_id=body.villageId, name=body.name,
               type=next((k for k, v in TYPES.items() if v == body.type), body.type),
               condition_status=next(k for k, v in CONDITIONS.items() if v == body.condition),
               latitude=point.lat, longitude=point.lng, location=f"SRID=4326;POINT({point.lng} {point.lat})",
               extra_data=dict(description=point.description, installYear=body.installYear,
                               beneficiariesCount=body.beneficiariesCount)))
    db.add(survey)
    await db.commit()
    return {"ack": key}


@router.post("/notices")
async def announce(body: Announcement, user=Depends(current_account), db=Depends(get_db)):
    await authorize(db, user, body.villageId)
    data = dict(body.model_dump(), authorName=user.name, authorRole=user.role)
    row = Notice(village_id=body.villageId, data=data)
    db.add(row)
    await db.commit()
    return {"id": row.id}


@router.delete("/{kind}/{key}")
async def remove(kind: Literal["households", "complaints", "notices"], key: int,
                 user=Depends(current_account), db=Depends(get_db)):
    model = {"households": Household, "complaints": Complaint, "notices": Notice}[kind]
    row = await record(db, user, model, key)
    if model is Household:
        await db.execute(delete(HouseholdDetails).where(HouseholdDetails.household_id == key))
        await db.execute(delete(SchemeRecommendation).where(SchemeRecommendation.household_id == key))
        await db.execute(update(Survey).where(Survey.household_id == key).values(household_id=None))
    if model is Complaint:
        from app.models import ComplaintImage
        await db.execute(delete(ComplaintDetails).where(ComplaintDetails.complaint_id == key))
        await db.execute(delete(ComplaintImage).where(ComplaintImage.complaint_id == key))
    await db.delete(row)
    await db.commit()
    return {"id": key}
