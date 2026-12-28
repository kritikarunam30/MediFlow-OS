"""Saves a note the doctor approved and brings the patient's record up to date with it.

Everything is saved in one transaction: the note, the prescription, the medicine list, new
diagnoses, new test results and the finished visit. If one part fails, none of it is kept.
"""

from datetime import date

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import clock
from database.models import (
    Consultation, Doctor, LabResult, MedicalRecord, Medication, Patient, Prescription, PrescriptionItem,
)
from schemas import PrescribedMedication, SaveConsultation
from services import access_log, allergy_check, queue_service
from services.doctor_service import DoctorService

VISIT_CLOSED = "This visit is finished or already has a note. Reload the page and choose again"


def _plain(text: str | None) -> str:
    """For comparing names: "Amlodipine " and "amlodipine" are the same medicine."""
    return " ".join((text or "").lower().split())


def _label(medicine: Medication) -> str:
    return " ".join(filter(None, [medicine.medication_name, medicine.dosage]))


def _update_medicines(
    db: Session, patient: Patient, prescribed: list[PrescribedMedication], stopped: list[int], today: date
) -> list[str]:
    """Keep "medicines taken now" true. A new dose replaces the old one, which stays in the history."""
    current = db.query(Medication).filter(Medication.patient_id == patient.id, Medication.is_active == True).all()
    changes = []

    def end(medicine: Medication) -> None:
        medicine.is_active, medicine.ended_date = False, today
        current.remove(medicine)

    to_stop = [medicine for medicine in current if medicine.id in stopped]
    if len(to_stop) != len(set(stopped)):
        raise HTTPException(409, "A medicine you want to stop is not on the list any more. Reload the page")
    for medicine in to_stop:
        end(medicine)
        changes.append(f"Stopped {_label(medicine)}")

    # The doses wanted per medicine. Somebody can take one medicine at two doses, morning and night.
    wanted: dict[str, dict[str, tuple[str, str | None]]] = {}
    for item in prescribed:
        dose = " ".join(filter(None, [item.dosage, item.frequency])) or None
        wanted.setdefault(_plain(item.name), {})[_plain(dose)] = (item.name, dose)

    for name, doses in wanted.items():
        taken = {_plain(medicine.dosage): medicine for medicine in current if _plain(medicine.medication_name) == name}
        if taken and set(doses) == {""}:
            continue  # named without a dose, so nothing says that the dose changed
        replaced = [medicine for dose, medicine in taken.items() if dose not in doses]
        known_as = next((medicine.medication_name for medicine in taken.values()), None)
        started = [
            Medication(
                patient_id=patient.id, medication_name=known_as or label, dosage=dose, is_active=True, started_date=today
            )
            for key, (label, dose) in doses.items() if key not in taken
        ]
        for medicine in replaced:
            end(medicine)
        db.add_all(started)
        if started:
            instead = f", instead of {' and '.join(map(_label, replaced))}" if replaced else ""
            changes.append(f"Started {' and '.join(map(_label, started))}{instead}")
        elif replaced:
            changes.append(f"Stopped {' and '.join(map(_label, replaced))}")
    return changes


def _add_diagnoses(db: Session, patient: Patient, names: list[str], today: date) -> list[str]:
    known = {_plain(name) for (name,) in db.query(MedicalRecord.diagnosis).filter_by(patient_id=patient.id)}
    changes = []
    for name in names:
        if _plain(name) not in known:
            known.add(_plain(name))
            db.add(MedicalRecord(patient_id=patient.id, diagnosis=name, diagnosis_date=today))
            changes.append(f"Added the diagnosis {name}")
    return changes


def _add_results(db: Session, patient: Patient, results, today: date) -> list[str]:
    # The spelling already in the record wins, so that one test stays one line in the chart.
    names = {_plain(name): name for (name,) in db.query(LabResult.test_name).filter_by(patient_id=patient.id)}
    changes = []
    for result in results:
        name = names.setdefault(_plain(result.name), result.name)
        db.add(LabResult(
            patient_id=patient.id, test_name=name, value=result.value, unit=result.unit, test_date=today
        ))
        changes.append(f"Added {name}: " + " ".join(filter(None, [result.value, result.unit])))
    return changes


def save(db: Session, doctor: Doctor, payload: SaveConsultation) -> dict:
    patient = DoctorService.get_own_patient(db, doctor, payload.patient_id)
    visit = None
    if payload.appointment_id is not None:
        # The browser only names the visit. Whether it is this doctor's and still open is decided here.
        visit = next((v for v in DoctorService.open_visits(db, doctor.id, patient.id) if v.id == payload.appointment_id), None)
        if visit is None:
            raise HTTPException(409, VISIT_CLOSED)

    # Checked here as well as on the screen, so that no version of the screen can skip it.
    warnings = [allergy_check.warning(patient.allergies, m.name) for m in payload.medications]
    unexplained = [text for m, text in zip(payload.medications, warnings, strict=True) if text and not m.allergy_reason]
    if unexplained:
        raise HTTPException(409, f"{' '.join(unexplained)} Give a reason to prescribe it anyway, or remove it")

    now = clock.now()
    consultation = Consultation(
        appointment_id=visit.id if visit else None,
        doctor_id=doctor.id,
        patient_id=patient.id,
        soap_notes=payload.soap_notes,
        transcript=payload.transcript,
        consultation_date=now,
    )
    if payload.medications:
        consultation.prescription = Prescription(
            doctor_id=doctor.id,
            patient_id=patient.id,
            prescribed_date=now,
            items=[
                PrescriptionItem(
                    medication_name=m.name,
                    dosage=m.dosage,
                    frequency=m.frequency,
                    duration=m.duration,
                    instructions=m.instructions,
                    allergy_warning=warning,
                    allergy_reason=m.allergy_reason if warning else None,
                )
                for m, warning in zip(payload.medications, warnings, strict=True)
            ],
        )
    db.add(consultation)
    access_log.add(db, doctor, patient, access_log.OVERRODE if any(warnings) else access_log.SAVED)

    changes = []
    if visit:
        visit.status = "Completed"
        queue_service.follow_visit(db, visit.id, "Completed")
        changes.append(f"Completed the visit of {visit.scheduled_time:%Y-%m-%d}")
    changes += _update_medicines(db, patient, payload.medications, payload.stopped_medications, now.date())
    changes += _add_diagnoses(db, patient, payload.diagnoses, now.date())
    changes += _add_results(db, patient, payload.results, now.date())
    name = patient.name
    try:
        db.commit()
    except IntegrityError:
        # Two notes for the same visit at the same moment: the database lets only one of them in.
        db.rollback()
        raise HTTPException(409, VISIT_CLOSED)
    return {"message": f"Notes saved to {name}'s record", "consultation_id": consultation.id, "changes": changes}
