import os
import tempfile

# The fixture drops tables. Always isolate tests from the configured application database.
_test_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///" + _test_dir.name.replace(chr(92), "/") + "/test.db"
os.environ["UPLOAD_DIR"] = _test_dir.name
os.environ["ENV"] = "test"
os.environ["GEMINI_API_KEY"] = ""

import asyncio
import pytest
from app.database.session import engine
from app.models import Base


@pytest.fixture(scope="session", autouse=True)
def initialize_test_database():
    """Ensure database schema is reset to a clean state before tests run."""
    async def _setup():
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)

    assert engine.url.database == os.environ["DATABASE_URL"].split("///", 1)[1]
    asyncio.run(_setup())
    yield
    async def _teardown():
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
    asyncio.run(_teardown())
