"""Explicit demo appointments. Demo sign-ins are never evidence of an office."""
from sqlalchemy import select
from app.models import User


async def demo_profile(db, village):
    # Only the designated seed identity is the demo sarpanch. Do not select a
    # random Panchayat login or infer an office from a notice's author.
    sarpanch = await db.scalar(select(User.name).where(
        User.firebase_uid == "dev_panchayat_uid", User.role == "panchayat",
        User.village_id == village.id, User.is_active.is_(True)))
    return dict(village=village.name, block=village.block, district=village.district,
                state=village.state, baselinePopulation=village.population,
                literacyPercent=village.literacy_rate, sarpanch=sarpanch)
