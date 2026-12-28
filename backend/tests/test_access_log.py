from datetime import timedelta

import pytest

from database.models import AccessLog, Account, Consultation, FollowUp, Patient


@pytest.fixture
def ids(db):
    return {p.name.split()[0]: p.id for p in db.query(Patient)}


@pytest.fixture
def log(sign_in):
    admin = sign_in("admin.main")

    def read(**params):
        return admin.get("/api/admin/access-log", params=params).json()["entries"]

    return read


def lines(entries):
    return [(e["doctor"], e["patient"], e["action"], e["allowed"]) for e in entries]


def test_opening_a_record_is_logged_once_per_reading(sign_in, log, ids, db):
    doctor = sign_in("dr.meera")
    for _ in range(3):  # the page loads the record again after every change
        assert doctor.get(f"/api/doctor/patients/{ids['Lakshmi']}/record").status_code == 200
    assert lines(log()) == [("Dr. Meera Krishnan", "Lakshmi Narayanan", "Opened the record", True)]
    row = db.query(AccessLog).one()
    row.at -= timedelta(minutes=6)
    db.commit()
    doctor.get(f"/api/doctor/patients/{ids['Lakshmi']}/record")
    assert len(log()) == 2


def test_a_refused_doctor_is_logged_but_told_nothing(sign_in, log, ids):
    doctor, kavya = sign_in("dr.meera"), ids["Kavya"]
    real = doctor.get(f"/api/doctor/patients/{kavya}/record")
    unknown = doctor.get("/api/doctor/patients/999999/record")
    assert (real.status_code, real.json()) == (unknown.status_code, unknown.json()) == (404, {"detail": "Patient not found"})
    assert doctor.post(f"/api/doctor/patients/{kavya}/ask", json={"question": "Any allergies?"}).status_code == 404
    expected = ("Dr. Meera Krishnan", "Kavya Subramaniam", "Refused: not a patient of this doctor", False)
    assert lines(log()) == [expected] * 2


def test_every_use_of_a_record_is_logged(sign_in, log, ids, db):
    doctor, lakshmi = sign_in("dr.meera"), ids["Lakshmi"]
    doctor.post(f"/api/doctor/patients/{lakshmi}/ask", json={"question": "Any allergies?"})
    doctor.post(f"/api/doctor/patients/{lakshmi}/follow-up")
    draft = db.query(FollowUp).filter_by(status="draft").one()
    body = {} if draft.draft["kind"] == "reminder" else {"appointment_date": "2090-01-02", "appointment_time": "10:00"}
    assert doctor.post(f"/api/doctor/follow-ups/{draft.id}/approve", json=body).status_code == 200
    note = {"patient_id": lakshmi, "soap_notes": "PLAN: secret plan"}
    doctor.post("/api/doctor/consultations", json=note)
    doctor.post("/api/doctor/consultations", json={
        **note, "medications": [{"name": "Amoxicillin", "allergy_reason": "secret reason"}]})
    assert [e["action"] for e in log()] == [
        "Saved a note despite an allergy warning", "Saved a note", "Approved a follow-up", "Prepared a follow-up",
        "Asked the assistant",
    ]
    # Whoever checks the log is not the patient's doctor, so nothing from the record is in it.
    assert not any(word in str(log()) for word in ("secret", "Amoxicillin", "allergies?"))


def test_a_note_that_is_not_saved_leaves_no_line(sign_in, log, ids):
    r = sign_in("dr.meera").post("/api/doctor/consultations", json={
        "patient_id": ids["Lakshmi"], "soap_notes": "x", "medications": [{"name": "Amoxicillin"}]})
    assert r.status_code == 409 and log() == []


def test_no_line_no_record(sign_in, ids, monkeypatch):
    from services import access_log

    def broken(*_args, **_kwargs):
        raise RuntimeError("log unavailable")

    monkeypatch.setattr(access_log, "add", broken)
    doctor = sign_in("dr.meera")
    with pytest.raises(RuntimeError):
        doctor.get(f"/api/doctor/patients/{ids['Lakshmi']}/record")


def test_searching_and_who_may_read(sign_in, log, ids):
    meera, rohan = sign_in("dr.meera"), sign_in("dr.rohan")
    meera.get(f"/api/doctor/patients/{ids['Lakshmi']}/record")
    rohan.get(f"/api/doctor/patients/{ids['Sunita']}/record")
    rohan.get(f"/api/doctor/patients/{ids['Lakshmi']}/record")
    assert len(log(search="lakshmi")) == 2 and len(log(search=" ROHAN ")) == 2 and log(search="100%") == []
    assert lines(log(refused_only=True))[0][:2] == ("Dr. Rohan Deshmukh", "Lakshmi Narayanan")
    for who in ("admin.pharmacy", "dr.meera", "lakshmi"):
        assert sign_in(who).get("/api/admin/access-log").status_code == 403


def test_a_line_outlives_the_patient(sign_in, log, ids, db):
    sign_in("dr.meera").get(f"/api/doctor/patients/{ids['Imran']}/record")
    assert db.query(Consultation).filter_by(patient_id=ids["Imran"]).count()
    db.query(Account).filter_by(patient_id=ids["Imran"]).delete()  # first, because it points to the patient
    db.delete(db.get(Patient, ids["Imran"]))
    db.commit()
    assert lines(log())[0][1] == "Imran Qureshi"
