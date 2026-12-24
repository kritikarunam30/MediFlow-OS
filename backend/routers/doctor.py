"""Doctor endpoints. The doctor is always the signed-in one."""

import os
import tempfile
from datetime import date

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import Account, Doctor
from rate_limit import ai_unavailable, limit_ai
from schemas import ApproveFollowUp, AppointmentStatusUpdate, AskQuestion, SaveConsultation, ScribeRequest
from security import current_account, require_doctor
from services import assistant_service, follow_up_service, patient_record
from services.doctor_service import DoctorService
from services.patient_service import PatientService
from services.speech_to_text_service import MAX_AUDIO_BYTES

router = APIRouter()

AUDIO_TYPES = {
    "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3", "audio/flac": ".flac", "audio/x-flac": ".flac", "audio/ogg": ".ogg",
    "audio/webm": ".webm",
}


@router.get("/dashboard")
def get_doctor_dashboard(doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    return DoctorService.get_doctor_dashboard(db, doctor)


@router.get("/patients")
def get_doctor_patients(doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    return DoctorService.get_doctor_patients(db, doctor)


@router.get("/patients/{patient_id}/record")
def get_patient_record(patient_id: int, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)):
    patient = DoctorService.get_own_patient(db, doctor, patient_id)
    return {
        **patient_record.load(db, doctor, patient),
        "follow_ups": follow_up_service.approved_for(db, doctor, patient),
    }


@router.post("/patients/{patient_id}/ask", dependencies=[Depends(limit_ai)])
def ask_about_patient(
    patient_id: int, payload: AskQuestion, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)
):
    """Answer a question from this patient's records, citing them. Reads only; changes nothing."""
    return assistant_service.ask(db, doctor, patient_id, payload.question)


@router.post("/patients/{patient_id}/follow-up")
def prepare_follow_up(
    patient_id: int,
    doctor: Doctor = Depends(require_doctor),
    account: Account = Depends(current_account),
    db: Session = Depends(get_db),
):
    """Draft a follow-up and stream each step as a line of JSON. Books and sends nothing."""
    DoctorService.get_own_patient(db, doctor, patient_id)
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


@router.post("/scribe/audio", dependencies=[Depends(limit_ai)])
def post_doctor_scribe_audio(
    audio: UploadFile = File(...),
    patient_id: int = Form(...),
    doctor: Doctor = Depends(require_doctor),
    db: Session = Depends(get_db),
):
    """Transcribe a recording, then draft notes from it."""
    patient = DoctorService.get_own_patient(db, doctor, patient_id)
    content_type = (audio.content_type or "").split(";")[0].strip().lower()
    if content_type not in AUDIO_TYPES:
        raise HTTPException(415, "Upload a WAV, MP3, FLAC, OGG or WebM file")
    content = audio.file.read(MAX_AUDIO_BYTES + 1)
    if len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Audio files must be 10 MB or smaller")

    # The suffix comes from our own table, never from the uploaded filename.
    with tempfile.NamedTemporaryFile(delete=False, suffix=AUDIO_TYPES[content_type]) as temp_file:
        temp_file.write(content)
    try:
        return DoctorService.draft_notes_from_audio(db, doctor, patient, temp_file.name)
    finally:
        os.unlink(temp_file.name)


@router.post("/consultations", status_code=201)
def save_consultation(
    payload: SaveConsultation, doctor: Doctor = Depends(require_doctor), db: Session = Depends(get_db)
):
    """Save notes the doctor has reviewed and approved."""
    return DoctorService.save_consultation(db, doctor, payload)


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
