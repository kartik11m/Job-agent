import asyncio
import os
from contextlib import asynccontextmanager
from urllib.request import urlopen

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.api.analytics import router as analytics_router
from app.api.applications import action_router, router as applications_router
from app.api.audit import router as audit_router
from app.api.auth import router as auth_router
from app.api.automation import router as automation_router
from app.api.jobs import router as jobs_router
from app.api.matches import router as matches_router
from app.api.notifications import router as notifications_router
from app.api.outreach import router as outreach_router
from app.api.profile import router as profile_router
from app.api.resumes import router as resumes_router
from app.api.settings import router as settings_router
from app.db import database_url
from app.services.scheduler import scheduler_instance
from app.services.storage import ensure_bucket_exists
from sqlalchemy.ext.asyncio import async_sessionmaker


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.db = create_async_engine(database_url(), pool_pre_ping=True)
    redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
    try:
        app.state.redis = Redis.from_url(redis_url, socket_timeout=2)
    except Exception:
        app.state.redis = None
    try:
        ensure_bucket_exists()
    except Exception:
        pass

    # Start background scheduler
    session_factory = async_sessionmaker(app.state.db, expire_on_commit=False)
    scheduler_instance.start(session_factory)

    try:
        yield
    finally:
        scheduler_instance.stop()
        if app.state.redis is not None:
            await app.state.redis.aclose()
        await app.state.db.dispose()


app = FastAPI(
    title="Job Agent API",
    version="1.0.0",
    description=(
        "AI-powered job search & application automation backend. "
        "Provides candidate profile management, resume processing, "
        "job discovery, hybrid AI matching, and application orchestration."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(profile_router, prefix="/api/v1")
app.include_router(resumes_router, prefix="/api/v1")
app.include_router(jobs_router, prefix="/api/v1")
app.include_router(matches_router, prefix="/api/v1")
app.include_router(applications_router, prefix="/api/v1")
app.include_router(action_router, prefix="/api/v1")
app.include_router(automation_router, prefix="/api/v1")
app.include_router(outreach_router, prefix="/api/v1")
app.include_router(analytics_router, prefix="/api/v1")
app.include_router(notifications_router, prefix="/api/v1")
app.include_router(settings_router, prefix="/api/v1")
app.include_router(audit_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")


@app.get("/health/live", tags=["Health"])
async def live():
    return {"status": "ok"}


async def check_postgres(request: Request):
    async with request.app.state.db.connect() as connection:
        await connection.execute(text("SELECT 1"))


def check_storage():
    endpoint = os.getenv("S3_ENDPOINT_URL", "http://localhost:9000").rstrip("/")
    with urlopen(f"{endpoint}/minio/health/ready", timeout=2) as response:
        if response.status != 200:
            raise RuntimeError("Object storage is unavailable")


async def check(op):
    try:
        await asyncio.wait_for(op, timeout=3)
    except Exception:
        return False
    return True


@app.get("/health/ready", tags=["Health"])
async def ready(request: Request):
    services = ("postgres", "redis", "object_storage")
    redis_check = (
        request.app.state.redis.ping()
        if request.app.state.redis
        else asyncio.sleep(0, result=False)
    )
    results = await asyncio.gather(
        check(check_postgres(request)),
        check(redis_check),
        check(asyncio.to_thread(check_storage)),
    )
    is_ready = all(results)
    return JSONResponse(
        status_code=200 if is_ready else 503,
        content={
            "status": "ready" if is_ready else "unavailable",
            "services": dict(zip(services, results, strict=True)),
        },
    )
