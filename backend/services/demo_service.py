"""Public demo: sign in without a password, and rebuild the fictional data.

Only runs when DEMO_MODE is on, because rebuilding deletes everything in the database.
"""

import logging
import secrets
import threading

from fastapi import HTTPException
from sqlalchemy.orm import Session

import clock
from config import config
from database.models import Account, Patient
from scripts.seed import clear, seed
from services import account_service, note_index
from services.predictive_emergency_service import PredictiveEmergencyService

logger = logging.getLogger(__name__)

# The only accounts that can be opened without a password, one per kind of access.
ACCOUNTS = [
    {"username": "dr.meera", "role": "doctor", "label": "Doctor", "description": "Dr. Meera Krishnan, Cardiology"},
    {"username": "lakshmi", "role": "patient", "label": "Patient", "description": "Lakshmi Narayanan"},
    {"username": "admin.main", "role": "admin", "label": "Admin", "description": "Administration"},
    {"username": "admin.pharmacy", "role": "admin", "label": "Pharmacy admin", "description": "Pharmacy"},
]
_USERNAMES = {account["username"] for account in ACCOUNTS}
_rebuild_lock = threading.Lock()


def _find(db: Session, username: str) -> Account | None:
    return db.query(Account).filter_by(username=username).first()


def _rebuild(db: Session) -> None:
    """Replace all data in one transaction: if anything fails, the old data stays."""
    vectors = note_index.saved_vectors(db)
    try:
        clear(db)
        # With no SEED_PASSWORD nobody knows the password, so one-click is the only way in.
        seed(db, config.seed_password or secrets.token_urlsafe(24))
    except Exception:
        db.rollback()
        raise
    PredictiveEmergencyService.reset()
    try:
        # The notes are the same text every time, so their old vectors still fit.
        note_index.sync(db, known=vectors, embed=False)
    except Exception:
        logger.exception("Could not restore the note index; it is rebuilt when somebody asks a question")
        db.rollback()


def _refresh_if_needed(db: Session) -> None:
    """Fill an empty database, and rebuild one from an earlier day.

    Appointments are seeded relative to today, so older data would show an empty calendar.
    """
    seeded = _find(db, ACCOUNTS[0]["username"])
    if seeded is None:
        if db.query(Account).first() or db.query(Patient).first():
            # Never wipe a database this app did not fill with demo people.
            raise HTTPException(409, "This database does not contain demo data")
        _rebuild(db)
    elif clock.local_date(seeded.created_at) < clock.today():
        _rebuild(db)


def sign_in(db: Session, username: str) -> dict:
    if username not in _USERNAMES:
        raise HTTPException(404, "Unknown demo account")
    with _rebuild_lock:
        _refresh_if_needed(db)
    return account_service.session_for(_find(db, username), demo=True)


def reset(db: Session, username: str, demo: bool) -> dict:
    with _rebuild_lock:
        _rebuild(db)
    account = _find(db, username)
    if account is None:  # an Administration account created by hand is gone after a reset
        raise HTTPException(401, "The demo was reset. Please sign in again")
    return account_service.session_for(account, demo)
