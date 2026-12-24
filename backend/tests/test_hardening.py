"""Limits, logs and errors that apply to every request."""

import logging

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from main import app
from middleware import BODY_LIMIT, MEGABYTE
from services.patient_service import PatientService

SITE = {"Origin": "http://localhost:5173"}


def test_an_oversized_request_is_refused_before_it_is_read(anonymous):
    big = b'{"username": "' + b"a" * BODY_LIMIT + b'"}'
    headers = {"Content-Type": "application/json", **SITE}
    r = anonymous.post("/api/auth/login", content=big, headers=headers)
    assert r.status_code == 413 and r.json()["detail"] == "This request is too large. The limit is 1 MB."
    assert r.headers["access-control-allow-origin"] == SITE["Origin"]  # or the site could not show the reason


def test_a_request_that_hides_its_size_is_cut_off(anonymous):
    sent = []

    def endless():
        for _ in range(40):
            sent.append(1)
            yield b"a" * (MEGABYTE // 4)

    r = anonymous.post("/api/auth/login", content=endless(), headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_recordings_may_be_larger_than_other_requests(sign_in):
    doctor = sign_in("dr.meera")
    patient = doctor.get("/api/doctor/patients").json()["patients"][0]["id"]

    def upload(size):
        return doctor.post("/api/doctor/scribe/audio", data={"patient_id": patient},
                           files={"audio": ("a.webm", b"a" * size, "audio/webm")})

    assert upload(2 * MEGABYTE).json()["detail"].startswith("Audio transcription is not set up")
    assert upload(10 * MEGABYTE + 1).json()["detail"] == "Audio files must be 10 MB or smaller"
    assert upload(12 * MEGABYTE).json()["detail"] == "This request is too large. The limit is 11 MB."


@pytest.fixture
def broken(monkeypatch):
    def _broken(error):
        def fail(*_args, **_kwargs):
            raise error

        monkeypatch.setattr(PatientService, "get_available_doctors", staticmethod(fail))

    return _broken


def test_an_unexpected_error_is_logged_and_explained_without_details(sign_in, broken, caplog):
    broken(RuntimeError("secret inner detail"))
    client = TestClient(app, headers=sign_in("lakshmi").headers, raise_server_exceptions=False)
    with caplog.at_level(logging.INFO):
        r = client.get("/api/patient/doctors", headers=SITE)
    reference = r.headers["x-request-id"]
    assert r.status_code == 500 and "secret" not in r.text
    assert r.json()["detail"].endswith(f"Reference: {reference}")
    assert r.headers["access-control-allow-origin"] == SITE["Origin"]
    assert "Unexpected error in GET /api/patient/doctors: RuntimeError" in caplog.text


def test_a_database_outage_is_a_temporary_error(sign_in, broken):
    broken(OperationalError("SELECT 1", {}, Exception("connection refused")))
    r = sign_in("lakshmi").get("/api/patient/doctors")
    assert r.status_code == 503 and r.json()["detail"].startswith("The database is not answering")


def test_the_log_has_one_line_per_request_without_the_query(sign_in, caplog):
    patient = sign_in("lakshmi")
    doctor_id = patient.get("/api/patient/doctors").json()[0]["id"]
    caplog.clear()  # only the requests below count
    with caplog.at_level(logging.INFO, logger="requests"):
        patient.get("/live")
        patient.get("/api/patient/available-slots", params={"doctor_id": doctor_id, "appointment_date": "2030-01-07"})
    lines = [record.getMessage() for record in caplog.records if record.name == "requests"]
    assert len(lines) == 1 and lines[0].startswith("GET /api/patient/available-slots 200 ")
    assert "2030" not in lines[0]
