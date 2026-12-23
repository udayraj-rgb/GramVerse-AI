"""Explicit demo appointments. Demo sign-ins are never evidence of an office."""
import json
from pathlib import Path
from sqlalchemy import select
from app.models import User


CENSUS = json.loads(Path(__file__).with_name("sehore2011.json").read_text(encoding="utf8"))


def baseline(name):
    row = CENSUS[name]
    return dict(censusYear=2011, censusCode=row["code"], censusName=row["censusName"],
                subdistrict=row["subdistrict"], baselinePopulation=row["population"],
                censusHouseholds=row["households"],
                literacyPercent=round(100 * row["literate"] / (row["population"] - row["underSeven"]), 1),
                tapWaterPercent=round(row["tapTreated"] + row["tapUntreated"], 1),
                electricLightingPercent=row["electricity"], latrinePercent=row["sanitation"])


async def demo_profile(db, village):
    # Only the designated seed identity is the demo sarpanch. Do not select a
    # random Panchayat login or infer an office from a notice's author.
    sarpanch = await db.scalar(select(User.name).where(
        User.firebase_uid == "dev_panchayat_uid", User.role == "panchayat",
        User.village_id == village.id, User.is_active.is_(True)))
    return dict(village=village.name, district=village.district, state=village.state,
                sarpanch=sarpanch, **baseline(village.name))
