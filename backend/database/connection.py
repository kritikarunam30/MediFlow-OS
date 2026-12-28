"""Database connection and session management."""

import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from config import config  # also loads backend/.env before DATABASE_URL is read

BASE_DIR = Path(__file__).resolve().parent.parent


def normalise_url(url: str) -> str:
    """Hosts hand out postgres:// or postgresql://; SQLAlchemy needs the driver name."""
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


_url = os.getenv("DATABASE_URL", "").strip()
if config.is_production and not _url:
    # Hosts erase local files at every restart, so a silent SQLite fallback would lose the data.
    raise RuntimeError("DATABASE_URL is required in production")
DATABASE_URL = normalise_url(_url or f"sqlite:///{BASE_DIR / 'mediflow.db'}")

if DATABASE_URL.startswith("sqlite"):
    engine = create_engine(
        DATABASE_URL, connect_args={"check_same_thread": False, "timeout": 15}
    )
else:
    # pre_ping: free hosted databases sleep and silently drop idle connections.
    # The time limits turn a database that does not answer into an error instead of a frozen page.
    engine = create_engine(
        DATABASE_URL, pool_pre_ping=True, pool_size=5, max_overflow=5, pool_timeout=10,
        connect_args={"connect_timeout": 10},
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """FastAPI dependency that yields a session and always closes it."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
