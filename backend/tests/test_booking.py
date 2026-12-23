from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta

import pytest

import clock
from database.models import Appointment, Doctor

DAY = clock.today() + timedelta(days=30)
USERS = ["lakshmi", "imran", "kavya", "harish", "ananya", "vihaan", "sunita", "joseph"]


@pytest.fixture
def doctor_id(db):
    return db.query(Doctor).filter_by(name="Dr. Meera Krishnan").one().id


def book(client, doctor_id, day=DAY, at="10:00", **extra):
    return client.post("/api/patient/book-appointment", json={
        "doctor_id": doctor_id, "appointment_date": str(day), "appointment_time": at, **extra})


def slots(client, doctor_id, day=DAY):
    r = client.get("/api/patient/available-slots", params={"doctor_id": doctor_id, "appointment_date": str(day)})
    return r.json()["available_slots"]


def test_book_reschedule_cancel(sign_in, doctor_id):
    patient, doctor = sign_in("lakshmi"), sign_in("dr.meera")
    r = book(patient, doctor_id, complaint="Follow-up")
    assert r.status_code == 201
    appointment_id = r.json()["appointment"]["id"]
    assert "10:00" not in slots(patient, doctor_id)

    active = doctor.get("/api/doctor/appointments-by-status").json()["active_appointments"]
    assert appointment_id in [a["id"] for a in active]

    r = patient.post(f"/api/patient/appointments/{appointment_id}/reschedule",
                     json={"appointment_date": str(DAY), "appointment_time": "12:00"})
    assert r.status_code == 200
    free = slots(patient, doctor_id)
    assert "10:00" in free and "12:00" not in free

    r = patient.post(f"/api/patient/appointments/{appointment_id}/cancel")
    assert r.json()["appointment"]["status"] == "Cancelled"
    assert "12:00" in slots(patient, doctor_id)
    past = patient.get("/api/patient/dashboard").json()["past_appointments"]
    assert next(a for a in past if a["id"] == appointment_id)["status"] == "Cancelled"


def test_taken_slot_and_second_booking_same_day(sign_in, doctor_id):
    first = sign_in("lakshmi")
    assert book(first, doctor_id).status_code == 201
    assert book(sign_in("imran"), doctor_id).status_code == 409
    assert book(first, doctor_id, at="11:00").status_code == 409


def test_simultaneous_requests_book_a_slot_once(sign_in, doctor_id, db):
    clients = [sign_in(u) for u in USERS]
    with ThreadPoolExecutor(len(clients)) as pool:
        for offset in range(5):
            day = DAY + timedelta(days=offset)
            codes = list(pool.map(lambda c, d=day: book(c, doctor_id, day=d).status_code, clients))
            assert sorted(codes) == [201] + [409] * 7
    at = [datetime.combine(DAY + timedelta(days=i), time(10)) for i in range(5)]
    assert db.query(Appointment).filter(Appointment.scheduled_time.in_(at)).count() == 5


def test_reopening_a_cancelled_visit_cannot_double_book(sign_in, doctor_id):
    patient, doctor = sign_in("lakshmi"), sign_in("dr.meera")
    old = book(patient, doctor_id).json()["appointment"]["id"]
    patient.post(f"/api/patient/appointments/{old}/cancel")
    assert book(sign_in("imran"), doctor_id).status_code == 201
    assert doctor.put(f"/api/doctor/appointment/{old}/status", json={"status": "Scheduled"}).status_code == 409


@pytest.mark.parametrize("day,at,code", [
    (clock.today() - timedelta(days=1), "10:00", 400), (DAY, "10:07", 409), (DAY, "03:00", 409),
    (DAY, "25:00", 422), ("not-a-date", "10:00", 422),
])
def test_bad_times_are_refused(sign_in, doctor_id, day, at, code):
    assert book(sign_in("lakshmi"), doctor_id, day=day, at=at).status_code == code


def test_doctor_notes_are_never_sent_to_the_patient(sign_in, doctor_id, db):
    patient = sign_in("lakshmi")
    appointment_id = book(patient, doctor_id).json()["appointment"]["id"]
    db.query(Appointment).filter_by(id=appointment_id).update({"notes": "PRIVATE-NOTE"})
    db.commit()
    r = patient.post(f"/api/patient/appointments/{appointment_id}/reschedule",
                     json={"appointment_date": str(DAY), "appointment_time": "15:00"})
    assert r.status_code == 200 and "PRIVATE-NOTE" not in r.text
    r = patient.post(f"/api/patient/appointments/{appointment_id}/cancel")
    assert r.status_code == 200 and "PRIVATE-NOTE" not in r.text
    assert "PRIVATE-NOTE" not in patient.get("/api/patient/dashboard").text
