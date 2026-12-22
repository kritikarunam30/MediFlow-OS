import logging

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from config import config
from database.connection import get_db
from routers import admin, auth, demo, doctor, patient, websocket_scribe

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="MediFlow OS API", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.cors_origins,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Authorization", "Content-Type"],
)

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


@app.get("/health")
def health_check(db: Session = Depends(get_db)):
    """Healthy only if the database answers."""
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        logging.getLogger(__name__).exception("Health check failed")
        raise HTTPException(503, "Database unavailable")
    return {"status": "healthy"}
