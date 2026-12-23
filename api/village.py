"""Vercel ASGI entry point. Only the public, read-only GramBot router is exposed."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
# Never point the public demo at a private application database.
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["DEBUG"] = "false"

from fastapi import FastAPI
from app.routes.public_village import router

app = FastAPI(title="GramVerse public village data", docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(router, prefix="/api/village")
