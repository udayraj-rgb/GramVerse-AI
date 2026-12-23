"""Initialize the dedicated hosted database without demo accounts or sample records."""
import asyncio
from sqlalchemy import text, select
from app.database.session import engine
from app.database.seed_data import INITIAL_VILLAGES
from app.models import Base, Village

_lock = asyncio.Lock()
_ready = False


async def initialize():
    global _ready
    async with _lock:
        if _ready:
            return
        async with engine.begin() as conn:
            await conn.execute(text("SELECT pg_advisory_xact_lock(284527983)"))
            await conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
            await conn.run_sync(Base.metadata.create_all)
            existing = dict((await conn.execute(select(Village.id, Village.name))).all())
            for row in INITIAL_VILLAGES:
                if row["id"] not in existing:
                    await conn.execute(Village.__table__.insert().values(**row))
                elif existing[row["id"]] != row["name"]:
                    raise RuntimeError("Unexpected village mapping")
            if not existing:
                await conn.execute(text("SELECT setval(pg_get_serial_sequence('villages','id'), max(id)) FROM villages"))
        _ready = True
