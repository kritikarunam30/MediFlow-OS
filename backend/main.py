import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.orm import Session

from config import config
from database.connection import get_db
from middleware import BodyLimit, RequestLog, configure_logging
from routers import admin, auth, demo, doctor, patient, websocket_scribe
from services import warm_up

configure_logging()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if config.is_production:
        warm_up.start()
    yield


app = FastAPI(title="MediFlow OS API", version="0.2.0", lifespan=lifespan)

# The last one added runs first. CORS comes first, so that the site can also read the errors.
app.add_middleware(BodyLimit)
app.add_middleware(RequestLog)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(OperationalError)
@app.exception_handler(PoolTimeout)
def database_unavailable(_request: Request, error: Exception):
    logger.error("Database unavailable: %s", type(error).__name__, exc_info=error)
    return JSONResponse({"detail": "The database is not answering. Please try again in a moment."}, 503)


app.include_router(auth.router, prefix="/api/auth", tags=["authentication"])
app.include_router(demo.router, prefix="/api/demo", tags=["demo"])
app.include_router(admin.router, prefix="/api/admin", tags=["admin"])
app.include_router(doctor.router, prefix="/api/doctor", tags=["doctor"])
app.include_router(patient.router, prefix="/api/patient", tags=["patient"])
app.include_router(websocket_scribe.router, prefix="/api", tags=["websocket"])

if config.whatsapp_enabled:
    from routers import whatsapp

    app.include_router(whatsapp.router, prefix="/api/whatsapp", tags=["whatsapp"])


@app.get("/")
def read_root():
    return {"status": "MediFlow OS API running"}


@app.get("/live")
def liveness_check():
    """For the host, which asks every few seconds. It leaves the database out, so that a
    database that sleeps when unused can sleep, and an outage there does not restart us."""
    return {"status": "running"}


@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    """Healthy only if the database answers."""
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        logger.exception("Health check failed")
        raise HTTPException(503, "Database unavailable")
    return {"status": "healthy"}
