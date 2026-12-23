"""Vercel entry point for GramBot and the authenticated portal."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
hosted = os.getenv("VERCEL_ENV") == "production" and bool(os.getenv("DATABASE_URL"))
if not hosted:
    os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["ENV"] = "hosted" if hosted else "public"
os.environ["DEBUG"] = "false"

from fastapi import FastAPI
from app.routes.public_village import router

app = FastAPI(title="GramVerse", docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(router, prefix="/api/village")

if hosted:
    from app.routes.portal import router as portal
    from app.database.bootstrap import initialize

    app.include_router(portal, prefix="/api/v1")

    @app.middleware("http")
    async def shared_portal(request, call_next):
        # Vercel may pass either the original path or the rewrite destination.
        path = request.query_params.get("portal")
        if request.url.path == "/api/village" and path:
            request.scope["path"] = "/api/v1/portal/" + path
        await initialize()
        return await call_next(request)
