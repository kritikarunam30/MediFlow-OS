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
    return {"role": account.role, "user": user, "demo": account.is_demo}


def session_for(account: Account, demo: bool = False) -> dict:
    account.is_demo = demo
    return {"token": create_token(account, demo), **describe(account)}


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


def create_patient(db: Session, data: NewPatient) -> Account:
    fields = data.model_dump(exclude={"username", "password"})
    patient = Patient(**fields, age=age_on(data.date_of_birth, clock.today()))
    return _save(
        db,
        Account(
            username=data.username,
            password_hash=hash_password(data.password),
            role="patient",
            patient=patient,
        ),
    )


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
