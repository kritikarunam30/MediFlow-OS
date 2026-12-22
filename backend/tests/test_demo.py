from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from config import Config, config
from database.models import Account, Appointment, Consultation, Medication, Patient
from main import app
from scripts.seed import clear
from services import demo_service
from tests.test_login import NEW_PATIENT

DOCTOR = {"name": "Dr. Extra", "username": "dr.extra", "password": "long-enough-1", "department_id": 1}


@pytest.fixture
def demo_on(monkeypatch):
    monkeypatch.setattr(config, "demo_mode", True)


def use(session: dict) -> TestClient:
    client = TestClient(app)
    client.headers["Authorization"] = f"Bearer {session['token']}"
    return client


@pytest.fixture
def demo(anonymous, demo_on):
    """demo("lakshmi") returns a client signed in with one click."""

    def _demo(username: str) -> TestClient:
        response = anonymous.post("/api/demo/login", json={"username": username})
        assert response.status_code == 200, response.text
        return use(response.json())

    return _demo


def test_nothing_is_available_when_demo_mode_is_off(anonymous, sign_in):
    assert anonymous.get("/api/demo").json() == {"enabled": False, "accounts": []}
    assert anonymous.post("/api/demo/login", json={"username": "lakshmi"}).status_code == 404
    assert sign_in("admin.main").post("/api/demo/reset").status_code == 404


def test_every_offered_account_signs_in_with_its_own_role(anonymous, demo):
    accounts = anonymous.get("/api/demo").json()["accounts"]
    assert {a["role"] for a in accounts} == {"admin", "doctor", "patient"}
    for account in accounts:
        me = demo(account["username"]).get("/api/auth/me").json()
        assert me["role"] == account["role"] and me["demo"] is True


@pytest.mark.parametrize("username", ["imran", "dr.rohan", "admin.ward", "nobody", ""])
def test_other_accounts_cannot_be_opened_without_a_password(anonymous, demo_on, username):
    assert anonymous.post("/api/demo/login", json={"username": username}).status_code == 404


def test_demo_roles_keep_their_normal_limits(demo):
    assert demo("lakshmi").get("/api/doctor/patients").status_code == 403
    assert demo("dr.meera").get("/api/admin/queue").status_code == 403
    assert demo("admin.main").get("/api/admin/medicine-inventory").status_code == 403
    assert demo("admin.pharmacy").get("/api/admin/medicine-inventory").status_code == 200


def test_demo_admin_cannot_create_accounts_but_the_owner_can(demo, sign_in):
    visitor = demo("admin.main")
    assert visitor.post("/api/admin/patients", json=NEW_PATIENT).status_code == 403
    assert visitor.post("/api/admin/doctors", json=DOCTOR).status_code == 403
    assert sign_in("admin.main").post("/api/admin/patients", json=NEW_PATIENT).status_code == 201


def test_turning_demo_mode_off_ends_demo_sessions(demo, monkeypatch):
    client = demo("lakshmi")
    monkeypatch.setattr(config, "demo_mode", False)
    assert client.get("/api/patient/dashboard").status_code == 401


def test_only_administration_can_reset(anonymous, demo):
    assert anonymous.post("/api/demo/reset").status_code == 401
    for username in ("lakshmi", "dr.meera", "admin.pharmacy"):
        assert demo(username).post("/api/demo/reset").status_code == 403


def test_reset_restores_the_data_and_ends_old_sessions(anonymous, demo, db):
    before = db.query(Appointment).filter_by(status="Scheduled").count()
    patient = demo("lakshmi")
    upcoming = patient.get("/api/patient/dashboard").json()["upcoming_appointments"][0]["id"]
    assert patient.post(f"/api/patient/appointments/{upcoming}/cancel").status_code == 200
    visitor = use(anonymous.post("/api/auth/signup", json=NEW_PATIENT).json())

    session = demo("admin.main").post("/api/demo/reset").json()

    db.expire_all()
    assert db.query(Appointment).filter_by(status="Scheduled").count() == before
    assert db.query(Account).filter_by(username=NEW_PATIENT["username"]).count() == 0
    assert patient.get("/api/patient/dashboard").status_code == 401
    assert use(session).get("/api/auth/me").json()["demo"] is True

    # The next person to sign up may get the same id; the old token must not open their record.
    anonymous.post("/api/auth/signup", json=NEW_PATIENT)
    assert visitor.get("/api/patient/health-report").status_code == 401


def test_failed_reset_keeps_the_old_data(demo, db, monkeypatch):
    admin = demo("admin.main")

    def broken(session, _password):
        session.add(Patient(name="Half finished"))
        raise RuntimeError("disk full")

    monkeypatch.setattr(demo_service, "seed", broken)
    with pytest.raises(RuntimeError):
        admin.post("/api/demo/reset")
    assert db.query(Account).count() == 16
    assert db.query(Patient).filter_by(name="Half finished").count() == 0
    assert admin.get("/api/auth/me").status_code == 200


def test_resets_are_limited(demo):
    admin = demo("admin.main")
    for _ in range(5):
        response = admin.post("/api/demo/reset")
        assert response.status_code == 200
        admin = use(response.json())
    assert admin.post("/api/demo/reset").status_code == 429


@pytest.mark.parametrize("days_old,rebuilt", [(0, False), (2, True)])
def test_data_from_an_earlier_day_is_rebuilt(demo, db, days_old, rebuilt):
    db.query(Account).update({"created_at": datetime.utcnow() - timedelta(days=days_old)})
    db.query(Patient).filter_by(name="Lakshmi Narayanan").update({"allergies": "Changed by a visitor"})
    db.commit()
    allergies = demo("lakshmi").get("/api/patient/health-report").json()["summary"]["allergies"]
    assert allergies == ("Penicillin" if rebuilt else "Changed by a visitor")


def test_empty_database_is_filled_on_first_use(demo, db):
    clear(db)
    db.commit()
    assert demo("dr.meera").get("/api/doctor/patients").json()["patients"]


def test_database_without_demo_people_is_never_wiped(anonymous, demo_on, db):
    clear(db)
    db.add(Patient(name="Not a demo person"))
    db.commit()
    assert anonymous.post("/api/demo/login", json={"username": "lakshmi"}).status_code == 409
    assert db.query(Patient).one().name == "Not a demo person"


def test_whatsapp_stays_off_in_demo_mode(monkeypatch):
    monkeypatch.setenv("WHATSAPP_ENABLED", "true")
    assert Config().whatsapp_enabled is True
    monkeypatch.setenv("DEMO_MODE", "true")
    assert Config().whatsapp_enabled is False


def test_seeded_histories_are_consistent(db):
    for patient in db.query(Patient).all():
        assert db.query(Consultation).filter_by(patient_id=patient.id).count() == 3
        active = db.query(Medication).filter_by(patient_id=patient.id, is_active=True).one()
        latest = max(patient_visit.consultation_date for patient_visit in
                     db.query(Consultation).filter_by(patient_id=patient.id))
        assert active.started_date <= latest.date()
