"""Read-only GramBot queries for the public demo. No identity claims are accepted."""
import asyncio
import re

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Integer, cast, func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import settings
from app.database.session import AsyncSessionLocal
from app.database.seed_data import seed_initial_data_if_empty
from app.models import Base, Complaint, Household, Infrastructure, Village
from app.services.reply_language import reply_language
from app.services.conversation import Turn, respond
from app.services.village_profile import demo_profile
from app.services.portal import CONDITIONS, TYPES
from app.services.scheme_engine import DEFAULT_SCHEMES
from app.services.village_chat import answer, document

router = APIRouter()
_lock = asyncio.Lock()
_factory = None


async def records():
    global _factory
    if settings.ENV == 'hosted':
        return AsyncSessionLocal
    async with _lock:
        if _factory is None:
            engine = create_async_engine("sqlite+aiosqlite:///:memory:")
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            factory = async_sessionmaker(engine, expire_on_commit=False)
            await seed_initial_data_if_empty(factory)
            _factory = factory
    return _factory


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid")
    village: str = Field(min_length=1, max_length=100)
    message: str = Field(min_length=1, max_length=3000, pattern=r"\S")
    stream: bool = False
    turns: list[Turn] = Field(default_factory=list, max_length=16)
    history: list[str] = Field(default_factory=list, max_length=8)


@router.get("")
async def health():
    factory = await records()
    async with factory() as db:
        count = await db.scalar(select(func.count(Village.id)))
    return {"service": "FastAPI", "dataset": "GramVerse shared" if settings.ENV == "hosted" else "GramVerse demo", "villages": count}


@router.post("")
async def public_answer(body: Question, response: Response, request: Request):
    shared = settings.ENV == "hosted"
    if body.stream and request.headers.get("origin") != "https://" + request.headers.get("host", ""):
        raise HTTPException(403, "Use the GramVerse site.")
    history = [t.text for t in body.turns if t.sender == "user"] or body.history
    response.headers["Cache-Control"] = "no-store"
    factory = await records()
    async with factory() as db:
        v = await db.scalar(select(Village).where(Village.name == body.village))
        if v is None:
            raise HTTPException(404, "Unknown village")
        vid = str(v.id)
        q = body.message.lower().strip()
        if history and re.search(r"^(and |what about|how about|और )|\b(it|those|them)\b", q):
            q += " " + history[-1][:600].lower()
        if re.search(r"#\d+|\bticket\b", body.message, re.I):
            return Response(status_code=204)
        hi = reply_language(body.message) == 'hi'
        specific = None
        if re.search(r"complaint|grievance|शिकायत|shikayat", q):
            if not re.search(r"how many|count|कितन|kitn|total", q):
                return Response(status_code=204)
            query = select(func.count(Complaint.id)).where(Complaint.village_id == v.id)
            label = "total"
            if re.search("pending|open|unresolved|active|लंबित", q):
                query, label = query.where(Complaint.status != "resolved"), "unresolved"
            elif re.search("resolved|closed", q):
                query, label = query.where(Complaint.status == "resolved"), "resolved"
            count = await db.scalar(query)
            status = {"total":"कुल", "unresolved":"लंबित", "resolved":"हल की गई"}[label]
            specific = document("Register-" + vid, "Village complaint register",
                                f"{v.name} में {count} {status} शिकायतें हैं।" if hi else
                                f"{v.name} has {count} {label} complaints.")
        h = Household
        fields = (h.water_tap_available, h.electricity_available, h.toilet_available)
        count, residents, water, electricity, toilets = (await db.execute(
            select(func.count(h.id), func.sum(h.family_size), *(func.sum(cast(f, Integer)) for f in fields))
            .where(h.village_id == v.id))).one()
        rows = (await db.execute(select(Infrastructure.id, Infrastructure.name, Infrastructure.type,
                                        Infrastructure.condition_status)
                                 .where(Infrastructure.village_id == v.id))).all()
        assets = [dict(id=str(i), name=f"Asset #{i}" if shared else name, type=TYPES.get(kind, kind),
                       condition=CONDITIONS.get(status, status), location={"description":v.name})
                  for i, name, kind, status in rows]
        prof = await demo_profile(db, v)
        roads = [row for row in rows if row[2] in ("road", "Road Stretches")]
        road_idx = round(100 * sum(r[3] == "operational" for r in roads) / len(roads), 1) if roads else 75.0
        prior = 10
        w_pct = round((prof["tapWater2026"] * prior + (100 * (water or 0) / count) * count) / (prior + count), 1) if count else prof["tapWater2026"]
        e_pct = round((prof["electricity2026"] * prior + (100 * (electricity or 0) / count) * count) / (prior + count), 1) if count else prof["electricity2026"]
        s_pct = round((prof["sanitation2026"] * prior + (100 * (toilets or 0) / count) * count) / (prior + count), 1) if count else prof["sanitation2026"]
        dev_idx = round((w_pct + e_pct + s_pct + road_idx) / 4, 1)
        view = dict(villages=[dict(id=vid, name=v.name, totalHouseholds=count,
                                   population=residents or 0, literacyRate=v.literacy_rate,
                                   waterCoveragePct=w_pct, electricityCoveragePct=e_pct,
                                   sanitationCoveragePct=s_pct, roadQualityIndex=road_idx,
                                   developmentIndex=dev_idx)],
                    session={"role":"citizen"}, households=[], complaints=[], notices=[],
                    infrastructure=assets, coverage=dict(drinkingWaterSource=water or 0,
                    hasElectricity=electricity or 0, hasSanitationToilet=toilets or 0))
        view["shared"] = shared
        view["demo_profile"] = prof
        view["public_records"] = dict(surveyedHouseholds=count, surveyedResidents=residents,
                                      householdsWithService=view["coverage"], assets=assets)
        if specific:
            local = dict(answer=specific["excerpt"], citations=[specific])
        else:
            local = answer(view, body.message, history, DEFAULT_SCHEMES)
        if not body.stream and not local["citations"] and not re.search(
                r"budget|बजट|households?|toilet|water|tap|sanitation|electricity|पानी|बिजली|पेयजल|सड़क|roads?|assets?|infrastructure|survey|village|गाँव", q):
            return Response(status_code=204)
        local["engine"] = "FastAPI · Shared records" if shared else "FastAPI · Demo records"
        for citation in local["citations"]:
            if not citation["id"].startswith("KPI-Census"):
                citation["sourceDoc"] = f"GramVerse {'shared' if shared else 'demo'} / {v.name} / {citation['id']}"
    if body.stream:
        return await respond(request, body, view, local)
    return local
