"""The waiting queue. The front desk checks somebody in for a visit booked today; the entry
leaves the queue when the doctor completes that visit or the desk marks it as done.

Waiting times come from the clock and department load from the people waiting, so nothing
here is typed in or stored as a number.
"""

from datetime import datetime, time, timedelta

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import clock
from database.models import Appointment, Department, Doctor, QueueEntry

# A department is busy when somebody has waited this long, or when this many wait per doctor.
LOAD_RULES = [("High", 45, 4), ("Moderate", 20, 2)]


def _today() -> tuple[datetime, datetime]:
    start = datetime.combine(clock.today(), time.min)
    return start, start + timedelta(days=1)


def _visits_today(db: Session):
    start, end = _today()
    return db.query(Appointment).filter(
        Appointment.scheduled_time >= start, Appointment.scheduled_time < end, Appointment.status != "Cancelled"
    )


def waiting(db: Session) -> list[QueueEntry]:
    """In the order they should be seen. Somebody forgotten in yesterday's queue is not waiting any more."""
    return db.query(QueueEntry).filter(
        QueueEntry.status == "Waiting", QueueEntry.joined_at >= _today()[0]
    ).order_by(QueueEntry.priority.desc(), QueueEntry.joined_at, QueueEntry.id).all()


def minutes_waited(entry: QueueEntry) -> int:
    return max(0, int((clock.now() - entry.joined_at).total_seconds() // 60))


def overview(db: Session) -> dict:
    """The people waiting, and today's visits whose patients have not checked in yet."""
    arrivals = _visits_today(db).outerjoin(QueueEntry, QueueEntry.appointment_id == Appointment.id).filter(
        QueueEntry.id.is_(None), Appointment.status.in_(["Scheduled", "In Progress"])
    ).order_by(Appointment.scheduled_time, Appointment.id)
    return {
        "queue": [
            {
                "id": entry.id,
                "token": entry.token_number,
                "name": entry.patient.name,
                "department": entry.department.name,
                "doctor": entry.appointment.doctor.name if entry.appointment else None,
                "wait_min": minutes_waited(entry),
            }
            for entry in waiting(db)
        ],
        "arrivals": [
            {
                "appointment_id": visit.id,
                "name": visit.patient.name,
                "time": visit.scheduled_time.strftime("%H:%M"),
                "doctor": visit.doctor.name,
                "department": visit.doctor.department.name,
            }
            for visit in arrivals
        ],
    }


def check_in(db: Session, appointment_id: int) -> dict:
    visit = _visits_today(db).filter(Appointment.id == appointment_id).first()
    if visit is None:
        raise HTTPException(404, "There is no such visit today")
    if visit.status == "Completed":
        raise HTTPException(409, "This visit is already completed")
    name, token = visit.patient.name, f"T-{visit.id:03d}"  # one entry per visit, so the token is unique too
    db.add(QueueEntry(
        patient_id=visit.patient_id, department_id=visit.doctor.department_id, appointment_id=visit.id,
        token_number=token, status="Waiting", joined_at=clock.now(),
    ))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"{name} is already checked in")
    return {"message": f"{name} is checked in with token {token}", "token": token}


def mark_done(db: Session, entry_id: int) -> dict:
    entry = db.get(QueueEntry, entry_id)
    if entry is None:
        raise HTTPException(404, "Queue entry not found")
    entry.status = "Done"
    db.commit()
    return {"message": f"{entry.token_number} marked as done"}


def follow_visit(db: Session, appointment_id: int, status: str) -> None:
    """Keep the queue in step with a visit whose status changes. Not committed: the caller does that."""
    entry = db.query(QueueEntry).filter(QueueEntry.appointment_id == appointment_id)
    if status == "Completed":
        entry.filter(QueueEntry.status == "Waiting").update({"status": "Seen"}, synchronize_session=False)
    elif status == "Cancelled":
        leave(db, appointment_id)
    else:
        # The doctor opened the visit again. Somebody the front desk marked as done stays done.
        entry.filter(QueueEntry.status == "Seen").update({"status": "Waiting"}, synchronize_session=False)


def leave(db: Session, appointment_id: int) -> None:
    """Forget the check-in of a cancelled or moved visit, so that the new date can check in again."""
    db.query(QueueEntry).filter(QueueEntry.appointment_id == appointment_id).delete(synchronize_session=False)


def waits_for_doctor(db: Session, doctor_id: int) -> dict[int, int]:
    """Minutes waited by visit, for the doctor's own list."""
    return {
        entry.appointment_id: minutes_waited(entry)
        for entry in waiting(db) if entry.appointment and entry.appointment.doctor_id == doctor_id
    }


def load_level(people: int, longest_wait: int, doctors: int) -> str:
    for level, minutes, per_doctor in LOAD_RULES:
        if longest_wait >= minutes or people >= per_doctor * max(1, doctors):
            return level
    return "Low"


def departments(db: Session) -> list[dict]:
    """How busy each department is right now."""
    waits: dict[int, list[int]] = {}
    for entry in waiting(db):
        waits.setdefault(entry.department_id, []).append(minutes_waited(entry))
    doctors = dict(
        db.query(Doctor.department_id, func.count()).filter(Doctor.is_available == True).group_by(Doctor.department_id)
        .tuples().all()
    )
    visits = dict(
        _visits_today(db).join(Doctor).with_entities(Doctor.department_id, func.count()).group_by(Doctor.department_id)
        .tuples().all()
    )
    rows = []
    for department in db.query(Department).order_by(Department.name):
        own = waits.get(department.id, [])
        rows.append({
            "id": department.id,
            "name": department.name,
            "waiting": len(own),
            "longest_wait_min": max(own, default=0),
            "visits_today": visits.get(department.id, 0),
            "load": load_level(len(own), max(own, default=0), doctors.get(department.id, 0)),
        })
    return rows


def stats(db: Session) -> dict:
    waits = [minutes_waited(entry) for entry in waiting(db)]
    return {
        "patients_waiting": len(waits),
        "avg_wait_time_min": round(sum(waits) / len(waits)) if waits else 0,
        "departments_on_alert": sum(department["load"] == "High" for department in departments(db)),
        "visits_today": _visits_today(db).count(),
    }
