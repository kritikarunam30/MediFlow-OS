"""Doctor endpoints. The doctor is always the signed-in one."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import Account, Doctor
from rate_limit import ai_unavailable, limit_ai
from schemas import (
    ApproveFollowUp, AppointmentStatusUpdate, AskQuestion, CheckMedicines, SaveConsultation, ScribeRequest,
)
from security import current_account, require_doctor
from services import (
    access_log, allergy_check, assistant_service, consultation_service, follow_up_service, patient_record,
)
from services.doctor_service import DoctorService
from services.patient_service import PatientService

router = APIRouter()


@router.get("/dashboard")
def get_doctor_dashboard(doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    return DoctorService.get_doctor_dashboard(db, doctor)


@router.get("/patients")
def get_doctor_patients(doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    return DoctorService.get_doctor_patients(db, doctor)


@router.get("/patients/{patient_id}/record")
def get_patient_record(patient_id: int, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    patient = DoctorService.get_own_patient(db, doctor, patient_id)
    access_log.opened(db, doctor, patient)
    return {
        **patient_record.load(db, doctor, patient),
        "follow_ups": follow_up_service.approved_for(db, doctor, patient),
    }


@router.post("/patients/{patient_id}/allergy-check")
def check_medicines(
    patient_id: int, payload: CheckMedicines, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)
):
    """Warn while the doctor is still writing. Saving the note runs the same check again."""
    patient = DoctorService.get_own_patient(db, doctor, patient_id)
    found = {name: allergy_check.warning(patient.allergies, name) for name in payload.names}
    return {"warnings": [{"name": name, "text": text} for name, text in found.items() if text]}


@router.post("/patients/{patient_id}/ask", dependencies=[Depends(limit_ai)])
def ask_about_patient(
    patient_id: int, payload: AskQuestion, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)
):
    """Answer a question from this patient's records, citing them. Reads only; changes nothing."""
    patient = DoctorService.get_own_patient(db, doctor, patient_id)
    access_log.record(db, doctor, patient, access_log.ASKED)
    return assistant_service.ask(db, doctor, patient_id, payload.question)


@router.post("/patients/{patient_id}/follow-up")
def prepare_follow_up(
    patient_id: int,
    doctor: Doctor = Depends(require_doctor),
    account: Account = Depends(current_account),
    db: Session = Depends(get_db),
):
    """Draft a follow-up and stream each step as a line of JSON. Books and sends nothing."""
    patient = DoctorService.get_own_patient(db, doctor, patient_id)
    access_log.record(db, doctor, patient, access_log.PREPARED)
    events = follow_up_service.prepare(doctor.id, patient_id, ai_unavailable(account, db))
    return StreamingResponse(
        follow_up_service.as_lines(events), media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},  # let steps through one by one
    )


@router.get("/free-times")
def get_own_free_times(day: date, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    return {"free_times": PatientService.get_available_slots(db, doctor.id, day)["available_slots"]}


@router.post("/follow-ups/{follow_up_id}/approve")
def approve_follow_up(
    follow_up_id: int, payload: ApproveFollowUp, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)
):
    """The only way a prepared follow-up becomes a booking."""
    return follow_up_service.approve(
        db, doctor, follow_up_id, payload.appointment_date, payload.appointment_time, payload.note
    )


@router.post("/follow-ups/{follow_up_id}/discard")
def discard_follow_up(follow_up_id: int, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    return follow_up_service.discard(db, doctor, follow_up_id)


@router.post("/scribe", dependencies=[Depends(limit_ai)])
def post_doctor_scribe(
    payload: ScribeRequest, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)
):
    """Draft notes from a transcript. Nothing is saved until the doctor approves it."""
    patient = DoctorService.get_own_patient(db, doctor, payload.patient_id)
    return DoctorService.draft_notes(db, doctor, patient, payload.transcript)


@router.post("/consultations", status_code=201)
def save_consultation(
    payload: SaveConsultation, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)
):
    """Save notes the doctor has reviewed and approved, and update the record with them."""
    return consultation_service.save(db, doctor, payload)


@router.put("/appointment/{appointment_id}/status")
def update_appointment_status(
    appointment_id: int,
    payload: AppointmentStatusUpdate,
    doctor: Doctor = Depends(require_doctor),
    db: Session = Depends(get_db),
):
    return DoctorService.update_appointment_status(db, doctor, appointment_id, payload.status)


@router.get("/appointments-by-status")
def get_doctor_appointments_by_status(doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    return DoctorService.get_doctor_appointments_with_status(db, doctor)


@router.get("/appointments-range")
def get_doctor_appointments_range(
    start_date: date, end_date: date, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)
):
    if not 0 <= (end_date - start_date).days <= 100:
        raise HTTPException(400, "Choose a date range of up to 100 days")
    return DoctorService.get_doctor_appointments_range(db, doctor, start_date, end_date)
