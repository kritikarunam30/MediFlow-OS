from datetime import datetime, timedelta, timezone

import jwt
import pytest

import rate_limit
from config import config
from crud.patient import patient as patient_crud
from database.models import Account, Patient
from security import hash_password, verify_password
from tests.conftest import PASSWORD

NEW_PATIENT = {
    "username": "new.person", "password": "long-enough-1", "name": "Test Person", "date_of_birth": "2000-01-31",
    "blood_group": "O+", "phone": "+91 00000 00099", "email": "new@example.com",
}


@pytest.mark.parametrize("username,role", [("lakshmi", "patient"), ("dr.meera", "doctor"), ("admin.main", "admin")])
def test_each_role_can_sign_in(sign_in, username, role):
    me = sign_in(username).get("/api/auth/me").json()
    assert me["role"] == role


def test_username_ignores_case(anonymous):
    r = anonymous.post("/api/auth/login", json={"username": " LAKSHMI ", "password": PASSWORD})
    assert r.status_code == 200


@pytest.mark.parametrize("username,password", [("lakshmi", "wrong-password"), ("nobody", PASSWORD), ("", "")])
def test_bad_credentials_get_the_same_answer(anonymous, username, password):
    r = anonymous.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 401
    assert r.json()["detail"] == "Incorrect username or password"


def test_disabled_account_is_locked_out_immediately(sign_in, db):
    client = sign_in("lakshmi")
    db.query(Account).filter_by(username="lakshmi").update({"is_active": False})
    db.commit()
    assert client.get("/api/patient/dashboard").status_code == 401


def test_forged_expired_and_unsigned_tokens_are_rejected(anonymous, db):
    account_id = str(db.query(Account).filter_by(username="dr.meera").one().id)
    later = datetime.now(timezone.utc) + timedelta(hours=1)
    earlier = datetime.now(timezone.utc) - timedelta(hours=1)
    tokens = [
        jwt.encode({"sub": account_id, "exp": later}, "some-other-key-that-is-long-enough", algorithm="HS256"),
        jwt.encode({"sub": account_id, "exp": earlier}, config.secret_key, algorithm="HS256"),
        jwt.encode({"sub": account_id, "exp": later}, None, algorithm="none"),
        "not-a-token",
    ]
    for token in tokens:
        r = anonymous.get("/api/doctor/patients", headers={"Authorization": f"Bearer {token}"})
        assert r.status_code == 401


def test_repeated_guessing_is_slowed_down(anonymous):
    codes = [
        anonymous.post("/api/auth/login", json={"username": "lakshmi", "password": "guess"}).status_code
        for _ in range(11)
    ]
    assert codes == [401] * 10 + [429]


def test_people_sharing_an_account_do_not_lock_each_other_out(anonymous):
    def attempt(password):
        return anonymous.post("/api/auth/login", json={"username": "lakshmi", "password": password}).status_code

    assert [attempt(PASSWORD) for _ in range(12)] == [200] * 12
    rate_limit.login_by_ip.reset()  # this test is about the limit per account
    assert [attempt("guess") for _ in range(10)] == [401] * 10
    assert attempt(PASSWORD) == 429  # guessing stops, even with the right answer


def test_a_made_up_address_does_not_avoid_the_limit(anonymous, monkeypatch):
    def attempts(headers):
        for limiter in rate_limit.ALL_LIMITERS:
            limiter.reset()
        return [
            anonymous.post(
                "/api/auth/login", json={"username": f"nobody{i}", "password": "wrong-pass"},
                headers={"X-Forwarded-For": f"10.0.0.{i}", **headers(i)},
            ).status_code
            for i in range(21)
        ]

    monkeypatch.setattr(config, "client_ip_header", "CF-Connecting-IP")
    # Cloudflare always replaces its own header, so 21 tries by one visitor carry one address.
    assert attempts(lambda i: {"CF-Connecting-IP": "203.0.113.7"}) == [401] * 20 + [429]
    # Without the header, the limit falls back to the connection.
    assert attempts(lambda i: {}) == [401] * 20 + [429]
    # Different visitors do not use up each other's attempts.
    assert attempts(lambda i: {"CF-Connecting-IP": f"203.0.113.{i}"}) == [401] * 21


def test_password_is_stored_hashed(db):
    stored = db.query(Account).first().password_hash
    assert PASSWORD not in stored
    assert hash_password("same") != hash_password("same")
    assert verify_password(PASSWORD, stored) and not verify_password("wrong", stored)


def log_in(anonymous, password=NEW_PATIENT["password"]):
    return anonymous.post("/api/auth/login", json={"username": NEW_PATIENT["username"], "password": password})


def test_sign_up_works_only_after_an_admin_approves(anonymous, sign_in):
    r = anonymous.post("/api/auth/signup", json=NEW_PATIENT)
    assert r.status_code == 201 and "token" not in r.json()
    r = log_in(anonymous)
    assert r.status_code == 403 and "waiting for approval" in r.json()["detail"]
    # A stranger who guesses the username learns nothing about it.
    assert log_in(anonymous, "wrong-password").json()["detail"] == "Incorrect username or password"

    admin = sign_in("admin.main")
    assert admin.get("/api/admin/stats").json()["signups_waiting"] == 1
    [request] = admin.get("/api/admin/signups").json()["signups"]
    assert (request["name"], request["date_of_birth"]) == ("Test Person", "2000-01-31")
    assert admin.post(f"/api/admin/signups/{request['id']}/approve").status_code == 200

    headers = {"Authorization": f"Bearer {log_in(anonymous).json()['token']}"}
    report = anonymous.get("/api/patient/health-report", headers=headers).json()
    assert report["summary"]["name"] == "Test Person"
    assert admin.get("/api/admin/signups").json()["signups"] == []


def test_a_declined_sign_up_is_deleted(anonymous, sign_in, db):
    before = db.query(Patient).count()
    anonymous.post("/api/auth/signup", json=NEW_PATIENT)
    admin = sign_in("admin.main")
    account_id = admin.get("/api/admin/signups").json()["signups"][0]["id"]
    assert admin.post(f"/api/admin/signups/{account_id}/decline").status_code == 200
    assert log_in(anonymous).status_code == 401
    assert db.query(Patient).count() == before
    for decision in ("approve", "decline"):  # a second admin, a moment later
        assert admin.post(f"/api/admin/signups/{account_id}/{decision}").status_code == 409


def test_a_decision_cannot_touch_accounts_that_are_not_waiting(sign_in, db):
    lakshmi = db.query(Account).filter_by(username="lakshmi").one().id
    admin = sign_in("admin.main")
    assert admin.post(f"/api/admin/signups/{lakshmi}/decline").status_code == 409
    db.query(Account).filter_by(id=lakshmi).update({"is_active": False})
    db.commit()
    assert admin.post(f"/api/admin/signups/{lakshmi}/approve").status_code == 409
    db.expire_all()
    assert db.get(Account, lakshmi).is_active is False


def test_only_administration_decides_about_sign_ups(sign_in):
    pharmacy = sign_in("admin.pharmacy")
    assert pharmacy.get("/api/admin/signups").status_code == 403
    assert pharmacy.post("/api/admin/signups/1/approve").status_code == 403
    assert pharmacy.post("/api/admin/signups/1/decline").status_code == 403


def test_accounts_made_by_an_admin_need_no_approval(anonymous, sign_in):
    assert sign_in("admin.main").post("/api/admin/patients", json=NEW_PATIENT).status_code == 201
    assert log_in(anonymous).status_code == 200


def test_whatsapp_does_not_know_a_patient_who_is_waiting(anonymous, db):
    anonymous.post("/api/auth/signup", json=NEW_PATIENT)
    assert patient_crud.get_by_phone(db, NEW_PATIENT["phone"]) is None
    assert patient_crud.get_by_phone(db, "+91 00000 00001").name == "Lakshmi Narayanan"


def test_duplicate_username_leaves_no_orphan_patient(anonymous, db):
    before = db.query(Patient).count()
    assert anonymous.post("/api/auth/signup", json={**NEW_PATIENT, "username": "lakshmi"}).status_code == 409
    assert db.query(Patient).count() == before


@pytest.mark.parametrize("change", [
    {"name": "   "}, {"name": "A" * 200_000}, {"date_of_birth": "2090-01-01"}, {"date_of_birth": "1800-01-01"},
    {"email": "nope"}, {"blood_group": "ZZ"}, {"password": "short"}, {"phone": "<script>"}, {"role": "admin"},
])
def test_sign_up_rejects_bad_input(anonymous, change):
    assert anonymous.post("/api/auth/signup", json={**NEW_PATIENT, **change}).status_code == 422
