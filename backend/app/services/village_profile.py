"""Explicit demo appointments. Demo sign-ins are never evidence of an office."""
import json
from pathlib import Path
from sqlalchemy import select
from app.models import User


CENSUS = json.loads(Path(__file__).with_name("sehore2011.json").read_text(encoding="utf8"))


def baseline(name):
    row = CENSUS[name]
    literacy_2011 = round(100 * row["literate"] / (row["population"] - row["underSeven"]), 1)
    return dict(
        censusYear=2011,
        projectionYear=2026,
        censusCode=row["code"],
        censusName=row["censusName"],
        subdistrict=row["subdistrict"],
        baselinePopulation=row["population"],
        censusHouseholds=row["households"],
        literacyPercent=literacy_2011,
        tapWaterPercent=round(row["tapTreated"] + row["tapUntreated"], 1),
        electricLightingPercent=row["electricity"],
        latrinePercent=row["sanitation"],
        population2026=row.get("population2026", row["population"]),
        households2026=row.get("households2026", row["households"]),
        literacy2026=row.get("literacy2026", literacy_2011),
        tapWater2026=row.get("tapWater2026", round(row["tapTreated"] + row["tapUntreated"], 1)),
        electricity2026=row.get("electricity2026", row["electricity"]),
        sanitation2026=row.get("sanitation2026", row["sanitation"]),
        annualGrowthPct=row.get("annualGrowthPct", 1.5),
    )


async def demo_profile(db, village):
    # Only the designated seed identity is the demo sarpanch. Do not select a
    # random Panchayat login or infer an office from a notice's author.
    sarpanch = await db.scalar(select(User.name).where(
        User.firebase_uid == "dev_panchayat_uid", User.role == "panchayat",
        User.village_id == village.id, User.is_active.is_(True)))
    return dict(village=village.name, district=village.district, state=village.state,
                sarpanch=sarpanch, **baseline(village.name))
