"""Disposable browser-test server. No connection to the developer's database."""
import asyncio
import os
import tempfile
import uvicorn


async def seed():
    from app.core.portal_auth import provision
    from app.database.session import engine
    from app.models import Base
    from app.database.seed_data import seed_initial_data_if_empty
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await seed_initial_data_if_empty()
    for role in ("citizen", "admin", "panchayat", "survey"):
        await provision(role+"@example.test", "Test "+role, role, 2, os.environ["BROWSER_TEST_PASSWORD"])
    await engine.dispose()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        os.environ.update(DATABASE_URL="sqlite+aiosqlite:///" + tmp.replace(chr(92), "/") + "/browser.db",
                          UPLOAD_DIR=tmp, ENV="browser", ALLOWED_ORIGINS='["http://127.0.0.1:3197"]')
        asyncio.run(seed())
        uvicorn.run("app.main:app", host="127.0.0.1", port=8197)
