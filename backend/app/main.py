import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import FastAPI, Depends, HTTPException
from app.core.security import bearer_scheme, verify_firebase_token
from app.routes.portal import router as portal_router
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pathlib import Path

from app.core.config import settings
from app.database.session import check_db_connection, engine
from app.database.seed_data import seed_initial_data_if_empty
from app.models import Base
from app.routes.auth import router as auth_router
from app.routes.villages import router as villages_router
from app.routes.households import router as households_router
from app.routes.surveys import router as surveys_router
from app.routes.infrastructure import router as infrastructure_router
from app.routes.complaints import router as complaints_router
from app.routes.ai import router as ai_router
from app.routes.dashboard import router as dashboard_router
from app.routes.reports import router as reports_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure upload subdirectories exist
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    os.makedirs(os.path.join(settings.UPLOAD_DIR, "complaints"), exist_ok=True)
    os.makedirs(os.path.join(settings.UPLOAD_DIR, "reports"), exist_ok=True)

    # Startup: Check database connectivity and ensure tables exist in dev
    db_ok = await check_db_connection()
    if db_ok:
        print(f"[{datetime.now().strftime('%H:%M:%S')}] Database connection established successfully.")
        if settings.ENV == "development":
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            print(f"[{datetime.now().strftime('%H:%M:%S')}] Database tables verified and ready.")
            await seed_initial_data_if_empty()
    else:
        print(f"[{datetime.now().strftime('%H:%M:%S')}] Warning: Could not connect to database for the configured database")
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="REST API service powering village demographics, PostGIS spatial mapping, offline survey synchronization, grievance triaging, and AI intelligence pipelines.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan
)

# Configure CORS Middleware using settings
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def integration_access(creds=Depends(bearer_scheme)):
    """Unscoped integration endpoints require an explicit Firebase service claim."""
    if settings.ENV == "test":
        return
    if not creds:
        raise HTTPException(401, "Authentication required.")
    claims = await verify_firebase_token(creds.credentials)
    if claims.get("all_villages") is not True:
        raise HTTPException(403, "Use the scoped portal endpoints.")


@app.get("/uploads/{folder}/{filename}", dependencies=[Depends(integration_access)])
async def integration_download(folder: str, filename: str):
    root = Path(settings.UPLOAD_DIR).resolve()
    path = (root / folder / filename).resolve()
    if folder not in {"reports", "complaints"} or path.parent != root / folder or not path.is_file():
        raise HTTPException(404)
    return FileResponse(path, headers={"Cache-Control": "private, no-store"})


app.include_router(portal_router, prefix=settings.API_V1_STR)
app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(villages_router, prefix=settings.API_V1_STR)
for router in (dashboard_router, households_router, surveys_router, infrastructure_router, complaints_router,
               ai_router, reports_router):
    app.include_router(router, prefix=settings.API_V1_STR, dependencies=[Depends(integration_access)])


@app.get("/", tags=["Health"])
async def root():
    """Root healthcheck endpoint."""
    return {
        "status": "online",
        "service": settings.PROJECT_NAME,
        "version": "1.0.0",
        "env": settings.ENV,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "docs": "/docs",
        "api_v1": settings.API_V1_STR
    }


@app.get("/health", tags=["Health"])
async def health_check():
    """Detailed healthcheck for monitoring and Cloud Run."""
    db_status = "connected" if await check_db_connection() else "unreachable"
    return {
        "status": "healthy" if db_status == "connected" else "degraded",
        "database": db_status,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }
