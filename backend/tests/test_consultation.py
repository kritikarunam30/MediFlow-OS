"""An approved note has to reach every screen that shows the patient's record."""

import pytest

import clock
from database.models import Appointment, Consultation, Doctor, LabResult, MedicalRecord, Medication, Patient
from services.medical_ai_service import draft_without_ai
from tests.conftest import PASSWORD
from tests.test_login import NEW_PATIENT


@pytest.fixture
def lakshmi(db):
    return db.query(Patient).filter_by(name="Lakshmi Narayanan").one().id


def save(client, patient_id, **note):
    return client.post("/api/doctor/consultations", json={"patient_id": patient_id, "soap_notes": "PLAN: rest", **note})


def summary(client, patient_id):
    patients = client.get("/api/doctor/patients").json()["patients"]
    return next(p for p in patients if p["id"] == patient_id)


def medicines(db, patient_id, active=True):
    rows = db.query(Medication).filter_by(patient_id=patient_id, is_active=active).order_by(Medication.id)
    return [f"{m.medication_name} {m.dosage}" for m in rows]


def test_an_approved_note_reaches_the_patient_and_the_record(sign_in, db, lakshmi):
    doctor, patient = sign_in("dr.meera"), sign_in("lakshmi")
    visit = summary(doctor, lakshmi)["open_visits"][0]
    r = save(doctor, lakshmi, appointment_id=visit["id"], diagnoses=["Ankle oedema"],
             medications=[{"name": "Furosemide", "dosage": "20 mg", "frequency": "once daily", "duration": "5 days"}],
             results=[{"name": "systolic bp", "value": "134", "unit": "mmHg"}])
    assert r.status_code == 201
    assert r.json()["changes"] == [
        f"Completed the visit of {clock.today()}", "Started Furosemide 20 mg once daily",
        "Added the diagnosis Ankle oedema", "Added Systolic BP: 134 mmHg",
    ]

    report = patient.get("/api/patient/health-report").json()
    assert "Furosemide 20 mg once daily" in report["current_medications"]
    assert report["past_diagnoses"][0]["diagnosis"] == "Ankle oedema"
    assert report["lab_results"][0] == {
        "name": "Systolic BP", "value": "134", "unit": "mmHg", "date": str(clock.today())}
    assert len(report["lab_results"]) == 13  # all of them, for the chart
    assert "Furosemide" in str(patient.get("/api/patient/dashboard").json()["current_medications"])

    record = doctor.get(f"/api/doctor/patients/{lakshmi}/record").json()
    assert record["medications"][0]["name"] == "Furosemide" and record["medications"][0]["active"]
    assert "Furosemide 20 mg once daily started" in str(record["changes"]["items"])

    note = db.get(Consultation, r.json()["consultation_id"])
    assert note.appointment_id == visit["id"] and note.appointment.status == "Completed"
    assert summary(doctor, lakshmi)["open_visits"] == []


def test_a_note_with_only_headings_is_refused(sign_in, db, lakshmi):
    """The blank form that opens without AI must not complete a visit before the doctor writes in it."""
    doctor, notes = sign_in("dr.meera"), db.query(Consultation).count()
    visit = summary(doctor, lakshmi)["open_visits"][0]["id"]
    blank = draft_without_ai("Headache is better.")["notes"]
    for empty in (blank, "Subjective :\nobjective:\n- \n", "  \n"):
        r = save(doctor, lakshmi, appointment_id=visit, soap_notes=empty, results=[{"name": "Weight", "value": "61"}])
        assert r.status_code == 422, empty
    assert db.query(Consultation).count() == notes
    assert summary(doctor, lakshmi)["open_visits"][0]["id"] == visit
    assert save(doctor, lakshmi, appointment_id=visit, soap_notes=f"{blank} rest").status_code == 201


def test_a_new_patients_empty_report_fills_up(anonymous, sign_in, db):
    """Before, only the seed script could add to a record, so a new patient's stayed empty."""
    sign_in("admin.main").post("/api/admin/patients", json={**NEW_PATIENT, "password": PASSWORD})
    patient = sign_in(NEW_PATIENT["username"])
    empty = patient.get("/api/patient/health-report").json()
    assert not empty["current_medications"] and not empty["past_diagnoses"] and not empty["lab_results"]

    rohan = db.query(Doctor).filter_by(name="Dr. Rohan Deshmukh").one().id
    person = db.query(Patient).filter_by(name=NEW_PATIENT["name"]).one().id
    db.add(Appointment(patient_id=person, doctor_id=rohan, scheduled_time=clock.now(), status="Scheduled"))
    db.commit()
    assert save(sign_in("dr.rohan"), person, medications=[{"name": "Cetirizine"}], diagnoses=["Hay fever"],
                results=[{"name": "Weight", "value": "61", "unit": "kg"}]).status_code == 201
    report = patient.get("/api/patient/health-report").json()
    assert report["current_medications"] == ["Cetirizine"]  # and not "Cetirizine None"
    assert [d["diagnosis"] for d in report["past_diagnoses"]] == ["Hay fever"]
    assert (report["lab_results"][0]["value"], report["lab_results"][0]["unit"]) == ("61", "kg")


def test_a_new_dose_replaces_the_old_one(sign_in, db, lakshmi):
    doctor, before = sign_in("dr.meera"), medicines(db, lakshmi)
    assert len(before) == 1 and before[0].startswith("Amlodipine")
    r = save(doctor, lakshmi, medications=[{"name": " amlodipine", "dosage": "10 mg", "frequency": "at night"}])
    assert r.json()["changes"] == [f"Started Amlodipine 10 mg at night, instead of {before[0]}"]
    db.expire_all()
    assert medicines(db, lakshmi) == ["Amlodipine 10 mg at night"]
    ended = db.query(Medication).filter_by(patient_id=lakshmi, is_active=False).order_by(Medication.id.desc()).first()
    assert ended.ended_date == clock.today() and before[0] in medicines(db, lakshmi, active=False)


def test_the_same_medicine_again_changes_nothing(sign_in, db, lakshmi):
    doctor, before = sign_in("dr.meera"), medicines(db, lakshmi)
    dose = before[0].removeprefix("Amlodipine ")
    for medicine in ({"name": "Amlodipine", "dosage": dose.upper()}, {"name": "Amlodipine"}):
        assert save(doctor, lakshmi, medications=[medicine]).json()["changes"] == []
    assert medicines(db, lakshmi) == before


def test_one_medicine_at_two_doses(sign_in, db, lakshmi):
    doctor, before = sign_in("dr.meera"), medicines(db, lakshmi)
    dose = before[0].removeprefix("Amlodipine ")
    save(doctor, lakshmi, medications=[{"name": "Amlodipine", "dosage": dose}, {"name": "Amlodipine", "dosage": "1 mg"}])
    db.expire_all()
    assert medicines(db, lakshmi) == [*before, "Amlodipine 1 mg"]


def test_stopping_a_medicine(sign_in, db, lakshmi):
    doctor = sign_in("dr.meera")
    taken = summary(doctor, lakshmi)["current_medications"][0]
    assert save(doctor, lakshmi, stopped_medications=[taken["id"]]).json()["changes"][0].startswith("Stopped Amlodipine")
    assert sign_in("lakshmi").get("/api/patient/health-report").json()["current_medications"] == []
    # Stopped already, or somebody else's: refused, and the note is not half saved.
    other = db.query(Medication).join(Patient).filter(Patient.name == "Harish Patil").first().id
    notes = db.query(Consultation).count()
    for wrong in (taken["id"], other):
        assert save(doctor, lakshmi, stopped_medications=[wrong], diagnoses=["Nothing"]).status_code == 409
    assert db.query(Consultation).count() == notes
    assert db.query(MedicalRecord).filter_by(diagnosis="Nothing").count() == 0
    assert db.query(Medication).join(Patient).filter(Patient.name == "Harish Patil", Medication.is_active).count() == 1


def test_a_known_diagnosis_is_not_added_twice(sign_in, db, lakshmi):
    r = save(sign_in("dr.meera"), lakshmi, diagnoses=["hypertension ", "Migraine", "migraine"])
    assert r.json()["changes"] == ["Added the diagnosis Migraine"]
    assert db.query(MedicalRecord).filter_by(patient_id=lakshmi).count() == 2


def test_a_note_completes_only_an_open_visit_of_this_doctor_and_patient(sign_in, db, lakshmi):
    doctor = sign_in("dr.meera")
    visits = db.query(Appointment)
    finished = visits.filter_by(patient_id=lakshmi, status="Completed").first().id
    others = visits.join(Patient).filter(Patient.name == "Kavya Subramaniam", Appointment.status == "Scheduled").one().id
    later = visits.join(Patient).filter(Patient.name == "Harish Patil", Appointment.status == "Scheduled").one()
    for wrong in (finished, others, 999_999):
        assert save(doctor, lakshmi, appointment_id=wrong).status_code == 409
    assert save(sign_in("dr.arvind"), later.patient_id, appointment_id=later.id).status_code == 409  # still to come
    db.expire_all()
    assert db.get(Appointment, others).status == "Scheduled"

    visit = summary(doctor, lakshmi)["open_visits"][0]["id"]
    assert save(doctor, lakshmi, appointment_id=visit).status_code == 201
    assert save(doctor, lakshmi, appointment_id=visit).status_code == 409
    assert db.query(LabResult).filter_by(patient_id=lakshmi, test_date=clock.today()).count() == 0
