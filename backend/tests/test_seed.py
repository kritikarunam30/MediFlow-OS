import pytest

from config import Config, config
from database.models import Account, Appointment, Consultation, Medication, Patient
from scripts import seed as script
from scripts.seed import clear, restore
from tests.conftest import PASSWORD
from tests.test_login import NEW_PATIENT


def run(monkeypatch, *arguments) -> int:
    monkeypatch.setattr("sys.argv", ["seed.py", *arguments])
    return script.main()


def test_restore_brings_the_data_back_and_ends_old_sessions(anonymous, sign_in, db):
    before = db.query(Appointment).filter_by(status="Scheduled").count()
    patient = sign_in("harish")  # this visit is days ahead; today's cannot be cancelled once their time has passed
    upcoming = patient.get("/api/patient/dashboard").json()["upcoming_appointments"][0]["id"]
    assert patient.post(f"/api/patient/appointments/{upcoming}/cancel").status_code == 200
    assert sign_in("admin.main").post("/api/admin/patients", json=NEW_PATIENT).status_code == 201

    restore(db, PASSWORD)

    db.expire_all()
    assert db.query(Appointment).filter_by(status="Scheduled").count() == before
    assert db.query(Account).filter_by(username=NEW_PATIENT["username"]).count() == 0
    # The next person can get the same id, so a token from before must not open their record.
    assert patient.get("/api/patient/health-report").status_code == 401
    assert sign_in("harish").get("/api/patient/health-report").status_code == 200


def test_failed_restore_keeps_the_old_data(sign_in, db, monkeypatch):
    admin = sign_in("admin.main")

    def broken(session, _password):
        session.add(Patient(name="Half finished"))
        raise RuntimeError("disk full")

    monkeypatch.setattr(script, "seed", broken)
    with pytest.raises(RuntimeError):
        restore(db, PASSWORD)
    assert db.query(Account).count() == 16
    assert db.query(Patient).filter_by(name="Half finished").count() == 0
    assert admin.get("/api/auth/me").status_code == 200


def test_the_script_fills_an_empty_database_with_the_chosen_password(sign_in, db, monkeypatch):
    monkeypatch.setattr(config, "seed_password", PASSWORD)
    for arguments in ([], ["--reset"]):
        clear(db)
        db.commit()
        assert run(monkeypatch, *arguments) == 0
        assert sign_in("dr.meera").get("/api/doctor/patients").json()["patients"]


def test_the_script_leaves_a_filled_database_alone_unless_asked(db, monkeypatch):
    db.query(Patient).filter_by(name="Lakshmi Narayanan").update({"allergies": "Changed"})
    db.commit()
    assert run(monkeypatch) == 1
    assert db.query(Patient).filter_by(allergies="Changed").count() == 1
    db.rollback()
    assert run(monkeypatch, "--reset") == 0
    assert db.query(Patient).filter_by(allergies="Changed").count() == 0


def test_a_database_with_other_people_is_never_wiped(db, monkeypatch):
    clear(db)
    db.add(Patient(name="Somebody real"))
    db.commit()
    assert run(monkeypatch, "--reset") == 1
    assert db.query(Patient).one().name == "Somebody real"


def test_the_script_refuses_to_reset_in_production(db, monkeypatch):
    monkeypatch.setattr(config, "is_production", True)
    assert run(monkeypatch, "--reset") == 1
    assert db.query(Account).count() == 16


def test_whatsapp_is_off_unless_turned_on(monkeypatch):
    assert Config().whatsapp_enabled is False
    monkeypatch.setenv("WHATSAPP_ENABLED", "true")
    assert Config().whatsapp_enabled is True


def test_seeded_histories_are_consistent(db):
    for patient in db.query(Patient).all():
        assert db.query(Consultation).filter_by(patient_id=patient.id).count() >= 3
        active = db.query(Medication).filter_by(patient_id=patient.id, is_active=True).one()
        latest = max(patient_visit.consultation_date for patient_visit in
                     db.query(Consultation).filter_by(patient_id=patient.id))
        assert active.started_date <= latest.date()
