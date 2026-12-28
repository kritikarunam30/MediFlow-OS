from types import SimpleNamespace

import pytest
from starlette.websockets import WebSocketDisconnect

import rate_limit
from config import config
from database.models import Patient
from services import medical_ai_service
from services.gemini import Gemini
from services.medical_ai_service import extract_prescribed_medications


@pytest.fixture
def lakshmi(db):
    return db.query(Patient).filter_by(name="Lakshmi Narayanan").one().id


def test_without_ai_the_draft_is_blank_not_invented(sign_in, lakshmi):
    r = sign_in("dr.meera").post("/api/doctor/scribe", json={
        "patient_id": lakshmi, "transcript": "Doctor: You have a sprained ankle. No fever. Take rest."}).json()
    assert r["mode"] == "unavailable"
    assert r["medications"] == []
    assert "angina" not in r["notes"].lower() and "fever" not in r["notes"].lower()


def test_ai_failure_falls_back_to_the_blank_draft(sign_in, lakshmi, monkeypatch):
    monkeypatch.setattr(config, "gemini_api_keys", ["fake"])

    class Broken:
        def analyze(self, *_):
            raise RuntimeError("secret-detail")

    monkeypatch.setattr(medical_ai_service, "get_medical_ai_service", lambda: Broken())
    r = sign_in("dr.meera").post("/api/doctor/scribe", json={"patient_id": lakshmi, "transcript": "Hello"})
    assert r.json()["mode"] == "unavailable" and "secret-detail" not in r.text


def test_one_exhausted_key_does_not_block_the_others(monkeypatch):
    monkeypatch.setattr(config, "gemini_api_keys", [])
    service = Gemini()
    calls = []

    class Client:
        def __init__(self, name, error=None):
            self.name, self.error, self.models = name, error, self

        def generate_content(self, **_):
            calls.append(self.name)
            if self.error:
                raise self.error
            used = SimpleNamespace(prompt_token_count=1_000_000, candidates_token_count=100_000, thoughts_token_count=0)
            return SimpleNamespace(text='{"soap_notes": "ok"}', usage_metadata=used)

    quota = RuntimeError("quota")
    quota.code = 429
    service._clients = [Client("a", quota), Client("rejected", RuntimeError("API_KEY_INVALID")), Client("b")]
    data, usage = service.generate_json("one")
    assert data == {"soap_notes": "ok"} and usage.cost_usd == pytest.approx(0.55)
    service.generate_json("two")
    assert calls == ["a", "rejected", "b", "b"]


def test_speaker_label_is_not_mistaken_for_a_medicine():
    assert extract_prescribed_medications("Doctor: Take one tablet daily\nPatient: Okay") == []
    found = extract_prescribed_medications("1. Paracetamol 500 mg - twice daily for 3 days")
    assert (found[0]["name"], found[0]["dosage"], found[0]["duration"]) == ("Paracetamol", "500 mg", "3 days")


def test_reviewed_notes_are_saved_to_the_patient(sign_in, lakshmi):
    doctor = sign_in("dr.meera")
    r = doctor.post("/api/doctor/consultations", json={
        "patient_id": lakshmi, "soap_notes": "PLAN: edited by doctor",
        "medications": [{"name": "Amlodipine", "dosage": "5 mg"}]})
    assert r.status_code == 201
    data = doctor.get("/api/doctor/dashboard").json()
    assert data["recent_consultations"][0]["soap_notes"] == "PLAN: edited by doctor"
    assert data["recent_prescriptions"][0]["medications"][0]["medication"] == "Amlodipine"


def test_ai_requests_are_rate_limited(sign_in, lakshmi):
    doctor = sign_in("dr.meera")
    body = {"patient_id": lakshmi, "transcript": "Hello"}
    codes = [doctor.post("/api/doctor/scribe", json=body).status_code for _ in range(11)]
    assert codes == [200] * 10 + [429]


def test_daily_cap_covers_everyone(sign_in, lakshmi, monkeypatch):
    monkeypatch.setattr(rate_limit.ai_total, "limit", 1)
    body = {"patient_id": lakshmi, "transcript": "Hello"}
    assert sign_in("dr.meera").post("/api/doctor/scribe", json=body).status_code == 200
    assert sign_in("dr.rohan").post("/api/doctor/scribe", json=body).status_code == 429


@pytest.mark.parametrize("who", [None, "lakshmi", "admin.main"])
def test_websocket_is_for_doctors_only(anonymous, sign_in, who):
    token = sign_in(who).headers["Authorization"].split()[1] if who else "bad"
    with anonymous.websocket_connect("/api/ws/scribe") as ws:
        ws.send_json({"token": token})
        assert ws.receive_json()["type"] == "error"
        with pytest.raises(WebSocketDisconnect):
            ws.receive_json()


def test_websocket_transcribes_for_a_doctor(anonymous, sign_in, monkeypatch):
    import routers.websocket_scribe as module

    class Speech:
        def transcribe_recording(self, audio):
            return f"{len(audio)} bytes"

    monkeypatch.setattr(config, "groq_api_key", "fake")
    monkeypatch.setattr(module, "get_speech_service", lambda: Speech())
    token = sign_in("dr.meera").headers["Authorization"].split()[1]
    with anonymous.websocket_connect("/api/ws/scribe") as ws:
        ws.send_json({"token": token})
        assert ws.receive_json()["type"] == "ready"
        ws.send_bytes(b"abc")
        ws.send_bytes(b"de")
        ws.send_json({"command": "stop"})
        assert ws.receive_json() == {"type": "transcript_final", "transcript": "5 bytes"}


def test_other_roles_cannot_use_up_the_daily_allowance(sign_in, lakshmi, monkeypatch):
    monkeypatch.setattr(rate_limit.ai_total, "limit", 1)
    body = {"patient_id": lakshmi, "transcript": "Hello"}
    for who in ("lakshmi", "admin.main"):
        assert sign_in(who).post("/api/doctor/scribe", json=body).status_code == 403
    assert sign_in("dr.meera").post("/api/doctor/scribe", json=body).status_code == 200


def test_a_short_google_outage_is_retried_once(monkeypatch):
    """Runs the real Google client against a local stand-in for its server."""
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer

    from google import genai

    from services import gemini

    seen = []

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            self.rfile.read(int(self.headers["Content-Length"]))
            seen.append(self.path)
            code, body = (503, b'{"error": {"code": 503, "message": "overloaded", "status": "UNAVAILABLE"}}')
            if len(seen) == 2:
                code, body = 200, b'{"candidates": [{"content": {"role": "model", "parts": [{"text": "{\\"ok\\": 1}"}]}}]}'
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        monkeypatch.setattr(config, "gemini_api_keys", [])
        service = Gemini()
        monkeypatch.setattr(gemini, "HTTP_OPTIONS", {
            **gemini.HTTP_OPTIONS, "base_url": f"http://127.0.0.1:{server.server_port}"})
        service._clients = [genai.Client(api_key="fake")]
        assert service.generate_json("hello")[0] == {"ok": 1} and len(seen) == 2
    finally:
        server.shutdown()
        server.server_close()


def test_a_recording_that_is_too_long_is_refused(anonymous, sign_in, monkeypatch):
    import routers.websocket_scribe as module

    monkeypatch.setattr(config, "groq_api_key", "fake")
    monkeypatch.setattr(module, "MAX_AUDIO_BYTES", 4)
    token = sign_in("dr.meera").headers["Authorization"].split()[1]
    with anonymous.websocket_connect("/api/ws/scribe") as ws:
        ws.send_json({"token": token})
        assert ws.receive_json()["type"] == "ready"
        ws.send_bytes(b"abc")
        ws.send_bytes(b"de")
        assert "too long" in ws.receive_json()["message"]
