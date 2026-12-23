"""One patient's record as facts from ordinary database queries. No AI involved.

Every item has an id such as "lab-12". The record page uses it as an anchor and the
assistant uses it to cite its sources.
"""

from sqlalchemy.orm import Session

import clock
from database.models import (
    Appointment, Consultation, Doctor, LabResult, MedicalRecord, Medication, Patient, Vaccination,
)
from services.account_service import age_on
from services.doctor_service import DoctorService


def _day(value) -> str | None:
    return value.strftime("%Y-%m-%d") if value else None


def load(db: Session, doctor: Doctor, patient: Patient) -> dict:
    def rows(model, order):
        return db.query(model).filter(model.patient_id == patient.id).order_by(order.desc(), model.id.desc()).all()

    visits = DoctorService.own_consultations(db, doctor.id, patient.id).order_by(
        Consultation.consultation_date.desc(), Consultation.id.desc()
    ).all()
    upcoming = db.query(Appointment).filter(
        Appointment.patient_id == patient.id, Appointment.doctor_id == doctor.id,
        Appointment.status.in_(["Scheduled", "In Progress"]), Appointment.scheduled_time >= clock.now(),
    ).order_by(Appointment.scheduled_time).all()

    record = {
        "patient": {
            "id": f"patient-{patient.id}",
            "name": patient.name,
            "age": age_on(patient.date_of_birth, clock.today()) if patient.date_of_birth else patient.age,
            "blood_group": patient.blood_group,
            "allergies": patient.allergies,
        },
        "diagnoses": [
            {"id": f"diagnosis-{r.id}", "date": _day(r.diagnosis_date), "name": r.diagnosis, "notes": r.notes}
            for r in rows(MedicalRecord, MedicalRecord.diagnosis_date)
        ],
        "medications": [
            {"id": f"medicine-{r.id}", "name": r.medication_name, "dosage": r.dosage, "active": bool(r.is_active),
             "started": _day(r.started_date), "ended": _day(r.ended_date)}
            for r in rows(Medication, Medication.started_date)
        ],
        "labs": [
            {"id": f"lab-{r.id}", "date": _day(r.test_date), "name": r.test_name, "value": r.value, "unit": r.unit}
            for r in rows(LabResult, LabResult.test_date)
        ],
        "vaccinations": [
            {"id": f"vaccine-{r.id}", "date": _day(r.vaccination_date), "name": r.vaccine_name}
            for r in rows(Vaccination, Vaccination.vaccination_date)
        ],
        "visits": [
            {"id": f"note-{v.id}", "date": _day(v.consultation_date), "notes": v.soap_notes} for v in visits
        ],
        "upcoming": [
            {"id": f"appointment-{a.id}", "date": a.scheduled_time.strftime("%Y-%m-%d %H:%M"), "reason": a.complaint}
            for a in upcoming
        ],
    }
    record["changes"] = changes_between_last_visits(record)
    return record


def changes_between_last_visits(record: dict) -> dict | None:
    """Compare the two latest visits, and include anything recorded since the later one."""
    if len(record["visits"]) < 2:
        return None
    latest, previous = record["visits"][0]["date"], record["visits"][1]["date"]
    items = []

    def add(text, *sources):
        items.append({"text": text, "sources": list(sources)})

    for name in dict.fromkeys(lab["name"] for lab in record["labs"]):
        results = [lab for lab in record["labs"] if lab["name"] == name and lab["date"]]
        new = next((lab for lab in results if lab["date"] > previous), None)
        old = next((lab for lab in results if lab["date"] <= previous), None)
        if new and old and new["value"] != old["value"]:
            add(f"{name}: {old['value']} {old['unit']} on {old['date']}, then {new['value']} {new['unit']} "
                f"on {new['date']}", old["id"], new["id"])
        elif new and not old:
            add(f"{name}: first result {new['value']} {new['unit']} on {new['date']}", new["id"])
    for medicine in record["medications"]:
        label = f"{medicine['name']} {medicine['dosage'] or ''}".strip()
        if medicine["started"] and medicine["started"] > previous:
            add(f"{label} started on {medicine['started']}", medicine["id"])
        if medicine["ended"] and medicine["ended"] > previous:
            add(f"{label} ended on {medicine['ended']}", medicine["id"])
    for diagnosis in record["diagnoses"]:
        if diagnosis["date"] and diagnosis["date"] > previous:
            add(f"{diagnosis['name']} diagnosed on {diagnosis['date']}", diagnosis["id"])
    return {"from": previous, "to": latest, "items": items}
