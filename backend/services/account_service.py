"""Sign-in responses and account creation."""

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import clock
from database.models import Account, Department, Doctor, Patient
from schemas import NewDoctor, NewPatient
from security import create_token, hash_password


def describe(account: Account) -> dict:
    """The signed-in person, as the frontend needs it."""
    if account.role == "doctor":
        d = account.doctor
        user = {
            "id": d.id,
            "name": d.name,
            "department": d.department.name if d.department else None,
            "specialization": d.specialization,
        }
    elif account.role == "patient":
        user = {"id": account.patient.id, "name": account.patient.name}
    else:
        a = account.admin
        user = {"id": a.id, "name": a.username, "username": a.username, "department": a.department}
    return {"role": account.role, "user": user}


def session_for(account: Account) -> dict:
    return {"token": create_token(account), **describe(account)}


def _save(db: Session, account: Account) -> Account:
    """Save the person and their login together, so neither can exist alone."""
    try:
        db.add(account)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That username is already taken")
    return account


def age_on(birth, today) -> int:
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))


def create_patient(db: Session, data: NewPatient, approved: bool = True) -> Account:
    fields = data.model_dump(exclude={"username", "password"})
    patient = Patient(**fields, age=age_on(data.date_of_birth, clock.today()))
    return _save(
        db,
        Account(
            username=data.username,
            password_hash=hash_password(data.password),
            role="patient",
            patient=patient,
            is_active=approved,
            awaiting_approval=not approved,
        ),
    )


def _waiting(db: Session, account_id: int | None = None):
    query = db.query(Account).filter(Account.awaiting_approval.is_(True))
    return query if account_id is None else query.filter(Account.id == account_id)


def count_waiting(db: Session) -> int:
    return _waiting(db).count()


def list_waiting(db: Session) -> list[dict]:
    """People who signed up, longest wait first."""
    return [
        {
            "id": account.id,
            "name": account.patient.name,
            "username": account.username,
            "date_of_birth": account.patient.date_of_birth.isoformat(),
            "phone": account.patient.phone,
            "email": account.patient.email,
            "requested_at": account.created_at.isoformat() + "Z",
        }
        for account in _waiting(db).order_by(Account.created_at, Account.id)
    ]


def approve(db: Session, account_id: int) -> str:
    # The filter is part of the update, so two admins cannot decide about the same person.
    changed = _waiting(db, account_id).update({"awaiting_approval": False, "is_active": True}, synchronize_session=False)
    db.commit()
    if not changed:
        raise HTTPException(409, "Another admin has already decided about this profile")
    return db.get(Account, account_id).patient.name


def decline(db: Session, account_id: int) -> str:
    """Delete the profile. Nobody could use it yet, so it has no visits or notes."""
    account = _waiting(db, account_id).first()
    patient = account and account.patient
    name = patient and patient.name
    if account is None or not _waiting(db, account_id).delete(synchronize_session=False):
        db.rollback()
        raise HTTPException(409, "Another admin has already decided about this profile")
    db.query(Patient).filter(Patient.id == patient.id).delete(synchronize_session=False)
    db.commit()
    return name


def create_doctor(db: Session, data: NewDoctor) -> Account:
    if db.get(Department, data.department_id) is None:
        raise HTTPException(404, "Department not found")
    doctor = Doctor(**data.model_dump(exclude={"username", "password"}))
    return _save(
        db,
        Account(
            username=data.username,
            password_hash=hash_password(data.password),
            role="doctor",
            doctor=doctor,
        ),
    )
