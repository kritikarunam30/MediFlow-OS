"""Patient endpoints. The patient is always the signed-in one; no id is accepted."""

from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import Patient
from schemas import BookAppointment, RescheduleAppointment
from security import require_patient
from services.patient_service import PatientService

router = APIRouter()


@router.get("/dashboard")
def get_patient_dashboard(patient: Patient = Depends(require_patient), db: Session = Depends(get_db)):
    return PatientService.get_patient_dashboard(db, patient)


@router.get("/health-report")
def get_health_report(patient: Patient = Depends(require_patient), db: Session = Depends(get_db)):
    return PatientService.get_health_report(db, patient)


@router.get("/doctors", dependencies=[Depends(require_patient)])
def get_available_doctors(db: Session = Depends(get_db)):
    return PatientService.get_available_doctors(db)


@router.get("/available-slots", dependencies=[Depends(require_patient)])
def get_available_slots(doctor_id: int, appointment_date: date, db: Session = Depends(get_db)):
    return PatientService.get_available_slots(db, doctor_id, appointment_date)


@router.post("/book-appointment", status_code=201)
def book_appointment(
    payload: BookAppointment, patient: Patient = Depends(require_patient), db: Session = Depends(get_db)
):
    return PatientService.book_appointment(
        db, patient, payload.doctor_id, payload.appointment_date, payload.appointment_time, payload.complaint
    )


@router.get("/appointments")
def get_patient_appointments(patient: Patient = Depends(require_patient), db: Session = Depends(get_db)):
    return PatientService.get_patient_appointments(db, patient)


@router.post("/appointments/{appointment_id}/cancel")
def cancel_appointment(
    appointment_id: int, patient: Patient = Depends(require_patient), db: Session = Depends(get_db)
):
    return PatientService.cancel_appointment(db, patient, appointment_id)


@router.post("/appointments/{appointment_id}/reschedule")
def reschedule_appointment(
    appointment_id: int,
    payload: RescheduleAppointment,
    patient: Patient = Depends(require_patient),
    db: Session = Depends(get_db),
):
    return PatientService.reschedule_appointment(
        db, patient, appointment_id, payload.appointment_date, payload.appointment_time
    )
