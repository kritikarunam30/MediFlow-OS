"""Records which doctor used which patient's record, for the Administration to check.

A line says who, whose record, when and what kind of use. It never holds anything from the
record itself, because the people who read the log are not the patient's doctors. No endpoint
changes or deletes a line.
"""

from datetime import datetime, timedelta

from sqlalchemy import or_
from sqlalchemy.orm import Session

from database.models import AccessLog, Doctor, Patient

OPENED = "Opened the record"
ASKED = "Asked the assistant"
PREPARED = "Prepared a follow-up"
APPROVED = "Approved a follow-up"
SAVED = "Saved a note"
OVERRODE = "Saved a note despite an allergy warning"
REFUSED = "Refused: not a patient of this doctor"

# A page that loads the record again after each change should not fill the log.
SAME_READING = timedelta(minutes=5)
SHOWN = 100


def add(db: Session, doctor: Doctor, patient: Patient, action: str, allowed: bool = True) -> None:
    """Add a line without committing, so that it is saved together with the change it describes."""
    db.add(AccessLog(
        doctor_id=doctor.id, doctor_name=doctor.name, patient_id=patient.id, patient_name=patient.name,
        action=action, allowed=allowed,
    ))


def record(db: Session, doctor: Doctor, patient: Patient, action: str, allowed: bool = True) -> None:
    """Save a line at once. Called before the record is used: if this fails, nothing is shown."""
    add(db, doctor, patient, action, allowed)
    db.commit()


def opened(db: Session, doctor: Doctor, patient: Patient) -> None:
    recent = db.query(AccessLog.id).filter(
        AccessLog.doctor_id == doctor.id, AccessLog.patient_id == patient.id, AccessLog.action == OPENED,
        AccessLog.at > datetime.utcnow() - SAME_READING,
    ).first()
    if recent is None:
        record(db, doctor, patient, OPENED)


def latest(db: Session, search: str | None, refused_only: bool) -> dict:
    query, search = db.query(AccessLog), (search or "").strip()
    if search:
        query = query.filter(or_(
            AccessLog.doctor_name.icontains(search, autoescape=True),
            AccessLog.patient_name.icontains(search, autoescape=True),
        ))
    if refused_only:
        query = query.filter(AccessLog.allowed.is_(False))
    rows = query.order_by(AccessLog.at.desc(), AccessLog.id.desc()).limit(SHOWN + 1).all()
    return {
        "entries": [
            {
                "id": row.id, "at": row.at.isoformat() + "Z", "doctor": row.doctor_name, "patient": row.patient_name,
                "action": row.action, "allowed": row.allowed,
            }
            for row in rows[:SHOWN]
        ],
        "more": len(rows) > SHOWN,
    }
