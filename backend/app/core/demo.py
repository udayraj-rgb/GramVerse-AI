"""Original role previews use a separate development-only sandbox."""
import asyncio
from pathlib import Path
from fastapi import Depends, HTTPException
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker

from app.core.config import settings
from fastapi.security import HTTPBearer

bearer_scheme = HTTPBearer(auto_error=False)
from app.database.seed_data import seed_initial_data_if_empty
from app.database.session import AsyncSessionLocal, engine
from app.models import Base

_demo_factory = None
_lock = asyncio.Lock()


async def demo_factory():
    global _demo_factory
    if settings.ENV == "hosted":
        return AsyncSessionLocal
    if settings.ENV not in ("development", "browser", "test"):
        raise HTTPException(404)
    async with _lock:
        if _demo_factory is None:
            path = (Path(settings.UPLOAD_DIR).resolve().parent / "portal_demo.db"
                    if settings.ENV == "development" else Path(settings.UPLOAD_DIR) / "portal_demo.db")
            if engine.url.database and Path(engine.url.database).resolve() == path:
                raise HTTPException(503, "Demo database must be separate.")
            path.parent.mkdir(parents=True, exist_ok=True)
            demo = create_async_engine("sqlite+aiosqlite:///" + path.as_posix())
            async with demo.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            factory = async_sessionmaker(demo, expire_on_commit=False)
            await seed_initial_data_if_empty(factory)
            _demo_factory = factory
        return _demo_factory


async def portal_db(creds=Depends(bearer_scheme)):
    factory = await demo_factory() if creds and creds.credentials.startswith("demo.") else AsyncSessionLocal
    async with factory() as db:
        db.info["demo"] = factory is _demo_factory
        yield db
        await db.commit()
