from datetime import datetime, time, timedelta

import pytest

import clock
from database.models import Appointment, Patient, QueueEntry
from services.queue_service import load_level


@pytest.fixture(autouse=True)
def noon(monkeypatch):
    """Always noon, or "50 minutes ago" would be yesterday just after midnight."""
    now = datetime.combine(clock.today(), time(12))
    monkeypatch.setattr(clock, "now", lambda: now)


@pytest.fixture
def desk(sign_in):
    return sign_in("admin.main")


def overview(desk):
    return desk.get("/api/admin/queue").json()


def arrival(desk, name="Lakshmi Narayanan"):
    return next(a for a in overview(desk)["arrivals"] if a["name"] == name)


def check_in(desk, name="Lakshmi Narayanan"):
    visit = arrival(desk, name)["appointment_id"]
    assert desk.post("/api/admin/queue/check-in", json={"appointment_id": visit}).status_code == 201
    return visit


def waited(db, visit_id, minutes):
    db.query(QueueEntry).filter_by(appointment_id=visit_id).update({"joined_at": clock.now() - timedelta(minutes=minutes)})
    db.commit()


def department(desk, name):
    return next(d for d in desk.get("/api/admin/live-map").json()["departments"] if d["name"] == name)


def test_checking_in_moves_somebody_from_the_arrivals_to_the_queue(desk):
    before = overview(desk)
    assert before["queue"] == [] and len(before["arrivals"]) == 4
    check_in(desk)
    after = overview(desk)
    assert [(q["name"], q["department"], q["doctor"], q["wait_min"]) for q in after["queue"]] == [
        ("Lakshmi Narayanan", "Cardiology", "Dr. Meera Krishnan", 0)]
    assert "Lakshmi Narayanan" not in [a["name"] for a in after["arrivals"]] and len(after["arrivals"]) == 3


def test_a_visit_checks_in_once_and_only_today(desk, db):
    visit = check_in(desk)
    again = desk.post("/api/admin/queue/check-in", json={"appointment_id": visit})
    assert again.status_code == 409 and "already checked in" in again.json()["detail"]
    later = db.query(Appointment).join(Patient).filter(
        Patient.name == "Harish Patil", Appointment.status == "Scheduled").one().id
    past = db.query(Appointment).filter_by(status="Completed").first().id
    for wrong in (later, past, 999_999):
        assert desk.post("/api/admin/queue/check-in", json={"appointment_id": wrong}).status_code == 404


def test_waiting_times_and_load_come_from_the_clock(desk, db):
    assert department(desk, "Cardiology") == {
        **department(desk, "Cardiology"), "waiting": 0, "longest_wait_min": 0, "visits_today": 1, "load": "Low"}
    waited(db, check_in(desk), 50)
    waited(db, check_in(desk, "Sunita Jadhav"), 25)
    assert [q["wait_min"] for q in overview(desk)["queue"]] == [50, 25]  # the longest wait is first
    assert department(desk, "Cardiology")["load"] == "High" and department(desk, "OPD")["load"] == "Moderate"
    assert department(desk, "ICU") == {**department(desk, "ICU"), "waiting": 0, "visits_today": 0, "load": "Low"}
    stats = desk.get("/api/admin/stats").json()
    assert (stats["patients_waiting"], stats["departments_on_alert"], stats["visits_today"]) == (2, 1, 4)
    assert stats["avg_wait_time_min"] == 38


def test_load_counts_people_per_doctor():
    assert [load_level(n, 0, 1) for n in (0, 1, 2, 3, 4)] == ["Low", "Low", "Moderate", "Moderate", "High"]
    assert load_level(4, 0, 2) == "Moderate" and load_level(2, 0, 0) == "Moderate"


def test_the_queue_follows_the_doctor(desk, sign_in):
    doctor, visit = sign_in("dr.meera"), check_in(desk)

    def on_the_doctors_list():
        visits = doctor.get("/api/doctor/appointments-by-status").json()["active_appointments"]
        return next((v["waiting_min"] for v in visits if v["id"] == visit), "gone")

    def set_status(status):
        assert doctor.put(f"/api/doctor/appointment/{visit}/status", json={"status": status}).status_code == 200

    assert on_the_doctors_list() == 0
    set_status("Completed")
    assert overview(desk)["queue"] == [] and on_the_doctors_list() == "gone"
    set_status("Scheduled")  # a slip, undone
    assert [q["name"] for q in overview(desk)["queue"]] == ["Lakshmi Narayanan"]

    # Saving the note for the visit also ends the wait.
    patient_id = next(p["id"] for p in doctor.get("/api/doctor/patients").json()["patients"] if p["open_visits"])
    assert doctor.post("/api/doctor/consultations", json={
        "patient_id": patient_id, "appointment_id": visit, "soap_notes": "PLAN: rest"}).status_code == 201
    assert overview(desk)["queue"] == [] and len(overview(desk)["arrivals"]) == 3


def test_marked_done_by_the_desk_stays_done(desk, sign_in):
    doctor, visit = sign_in("dr.meera"), check_in(desk)
    entry = overview(desk)["queue"][0]["id"]
    assert desk.post(f"/api/admin/queue/{entry}/done").status_code == 200
    for status in ("Completed", "Scheduled"):
        doctor.put(f"/api/doctor/appointment/{visit}/status", json={"status": status})
    after = overview(desk)
    assert after["queue"] == [] and len(after["arrivals"]) == 3


@pytest.mark.parametrize("change", ["cancel", "reschedule"])
def test_a_cancelled_or_moved_visit_leaves_the_queue(desk, sign_in, db, change):
    visit = check_in(desk)
    day = clock.today() + timedelta(days=20)
    body = {"appointment_date": str(day), "appointment_time": "10:00"} if change == "reschedule" else None
    assert sign_in("lakshmi").post(f"/api/patient/appointments/{visit}/{change}", json=body).status_code == 200
    assert overview(desk)["queue"] == []
    assert db.query(QueueEntry).filter_by(appointment_id=visit).count() == 0  # free to check in on the new day


def test_yesterdays_queue_is_over(desk, db):
    waited(db, check_in(desk), 60 * 24)
    assert overview(desk)["queue"] == []
    assert desk.get("/api/admin/stats").json()["patients_waiting"] == 0
