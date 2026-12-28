import pytest
from fastapi.routing import APIRoute

from database.models import Appointment, Doctor, Patient
from main import app

PUBLIC = {"/", "/live", "/health", "/api/auth/login", "/api/auth/signup"}


def api_routes():
    """Every HTTP route in the app, including ones added after this test was written."""
    found = []

    def walk(routes, prefix=""):
        for route in routes:
            if isinstance(route, APIRoute):
                found.extend((m, prefix + route.path) for m in route.methods)
            elif hasattr(route, "original_router"):
                walk(route.original_router.routes, prefix + route.include_context.prefix)

    walk(app.routes)
    return sorted((m, p) for m, p in found if p not in PUBLIC)


def call(client, method, path):
    return client.request(method, path.replace("{", "").replace("}", "").replace("_id", "").replace(
        "appointment/appointment", "appointment/1").replace("appointments/appointment", "appointments/1").replace("follow-ups/follow_up", "follow-ups/1").replace(
        "queue/entry", "queue/1").replace("signups/account", "signups/1").replace("predictions/patient", "predictions/1"))


def test_route_list_is_not_empty():
    assert len(api_routes()) >= 25


@pytest.mark.parametrize("method,path", api_routes())
def test_every_private_endpoint_needs_a_login(anonymous, method, path):
    assert call(anonymous, method, path).status_code == 401


@pytest.mark.parametrize("method,path", api_routes())
def test_old_spoofable_headers_no_longer_work(anonymous, method, path):
    anonymous.headers.update({"X-User-Role": "admin", "X-User-Id": "1"})
    assert call(anonymous, method, path).status_code == 401


@pytest.mark.parametrize("username,own", [("lakshmi", "patient"), ("dr.meera", "doctor"), ("admin.main", "admin")])
def test_roles_cannot_use_each_others_endpoints(sign_in, username, own):
    client = sign_in(username)
    for method, path in api_routes():
        area = path.split("/")[2]
        if area in {"patient", "doctor", "admin"} - {own}:
            assert call(client, method, path).status_code == 403, (method, path)


def test_patient_cannot_ask_for_someone_else(sign_in, db):
    other = db.query(Patient).filter_by(name="Imran Qureshi").one()
    client = sign_in("lakshmi")
    for path in ("dashboard", "health-report", "appointments"):
        r = client.get(f"/api/patient/{path}", params={"patient_id": other.id})
        assert r.status_code == 200
        assert "Imran" not in r.text


def test_patient_cannot_change_another_patients_appointment(sign_in, db):
    theirs = db.query(Appointment).join(Patient).filter(
        Patient.name == "Harish Patil", Appointment.status == "Scheduled").one()
    client = sign_in("lakshmi")
    assert client.post(f"/api/patient/appointments/{theirs.id}/cancel").status_code == 404
    r = client.post(f"/api/patient/appointments/{theirs.id}/reschedule",
                    json={"appointment_date": "2090-01-02", "appointment_time": "10:00"})
    assert r.status_code == 404


def test_doctor_sees_only_their_own_patients(sign_in):
    names = {p["name"] for p in sign_in("dr.meera").get("/api/doctor/patients").json()["patients"]}
    assert names == {"Lakshmi Narayanan", "Imran Qureshi"}


def test_doctor_cannot_touch_another_doctors_patient(sign_in, db):
    kavya = db.query(Patient).filter_by(name="Kavya Subramaniam").one()
    visit = db.query(Appointment).filter_by(patient_id=kavya.id).first()
    client = sign_in("dr.meera")
    assert client.put(f"/api/doctor/appointment/{visit.id}/status", json={"status": "Cancelled"}).status_code == 404
    assert client.post("/api/doctor/scribe", json={"patient_id": kavya.id, "transcript": "x"}).status_code == 404
    assert client.post("/api/doctor/consultations",
                       json={"patient_id": kavya.id, "soap_notes": "x"}).status_code == 404


def test_a_cancelled_booking_alone_gives_a_doctor_no_access(sign_in, db):
    kavya = db.query(Patient).filter_by(name="Kavya Subramaniam").one()
    meera = db.query(Doctor).filter_by(name="Dr. Meera Krishnan").one()
    from datetime import datetime
    db.add(Appointment(patient_id=kavya.id, doctor_id=meera.id, scheduled_time=datetime(2030, 1, 2, 9), status="Cancelled"))
    db.commit()
    r = sign_in("dr.meera").post("/api/doctor/scribe", json={"patient_id": kavya.id, "transcript": "x"})
    assert r.status_code == 404


def test_admin_departments_are_enforced_by_the_server(sign_in):
    doctor = {"username": "dr.new", "password": "long-enough-1", "name": "Dr. New", "department_id": 1}
    pharmacy, main = sign_in("admin.pharmacy"), sign_in("admin.main")
    assert pharmacy.post("/api/admin/doctors", json=doctor).status_code == 403
    assert pharmacy.get("/api/admin/medicine-inventory").status_code == 200
    assert main.get("/api/admin/medicine-inventory").status_code == 403
    doctor["department_id"] = main.get("/api/admin/departments").json()["departments"][0]["id"]
    assert main.post("/api/admin/doctors", json=doctor).status_code == 201


def test_pharmacy_sees_medicines_but_does_not_run_the_hospital(sign_in):
    pharmacy, ward = sign_in("admin.pharmacy"), sign_in("admin.ward")
    for page in ("stats", "queue", "live-map", "surge-forecast", "emergency/alerts", "emergency/protocols",
                 "emergency/contacts", "emergency/incidents", "emergency/predictions"):
        assert pharmacy.get(f"/api/admin/{page}").status_code == 403, page
    for page in ("stats", "queue", "live-map", "emergency/alerts"):
        assert ward.get(f"/api/admin/{page}").status_code == 200, page
    for page, body in {"queue/check-in": {"appointment_id": 1}, "queue/1/done": None,
                       "surge-forecast/custom": {"days": 7}, "emergency/predictions/101/acknowledge": None}.items():
        assert pharmacy.post(f"/api/admin/{page}", json=body).status_code == 403, page
    assert pharmacy.get("/api/admin/medicine-inventory").status_code == 200
    assert pharmacy.get("/api/admin/chat/all").status_code == 200


def test_chat_sender_comes_from_the_login(sign_in):
    client = sign_in("admin.pharmacy")
    sent = client.post("/api/admin/chat", json={"message_text": "hello"}).json()["message"]
    assert (sent["sender_username"], sent["department"]) == ("admin.pharmacy", "Pharmacy")
    r = client.post("/api/admin/chat", json={"message_text": "hi", "sender_username": "admin.main"})
    assert r.status_code == 422


def test_whatsapp_is_off_by_default(anonymous):
    assert anonymous.post("/api/whatsapp/webhook", data={"From": "x", "Body": "HELP"}).status_code == 404
