import os
import subprocess
import sys
from datetime import date, timedelta

from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

import clock
from config import config
from services import warm_up
from services.predictive_emergency_service import PredictiveEmergencyService as Risk
from tests.conftest import BACKEND


def test_health_checks_the_database_and_live_does_not(anonymous, monkeypatch):
    assert anonymous.get("/health").json() == {"status": "healthy"}

    def down(*_args, **_kwargs):
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    monkeypatch.setattr(Session, "execute", down)
    broken = anonymous.get("/health")
    assert broken.status_code == 503 and broken.json() == {"detail": "Database unavailable"}
    assert anonymous.get("/live").json() == {"status": "running"}


def test_the_server_starts_without_the_slow_libraries():
    """On a tenth of a processor core each of these adds many seconds to waking up."""
    code = "import sys, main; print([m for m in ('google.genai', 'openai', 'prophet', 'pandas') if m in sys.modules])"
    r = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, capture_output=True, text=True)
    assert r.stdout.strip() == "[]", r.stderr


def test_warm_up_loads_the_forecast_and_survives_a_broken_provider(monkeypatch):
    def broken():
        raise RuntimeError("bad key")

    loaded = []
    monkeypatch.setattr(config, "gemini_api_keys", ["fake"])
    monkeypatch.setattr(warm_up, "get_gemini", broken)
    monkeypatch.setattr(warm_up, "_forecast", lambda: loaded.append("forecast"))
    warm_up._load()
    assert loaded == ["forecast"]


def test_marking_the_queue_done_is_saved(sign_in):
    admin = sign_in("admin.main")
    queue = admin.get("/api/admin/queue").json()["queue"]
    assert admin.post(f"/api/admin/queue/{queue[0]['id']}/done").status_code == 200
    left = admin.get("/api/admin/queue").json()["queue"]
    assert [q["id"] for q in left] == [q["id"] for q in queue[1:]]
    assert admin.get("/api/admin/stats").json()["patients_waiting"] == len(left)


def test_surge_forecast_is_labelled_synthetic_and_bounded(sign_in):
    admin = sign_in("admin.main")
    r = admin.post("/api/admin/surge-forecast/custom", json={"days": 14}).json()
    assert len(r["predicted"]) == 14
    assert r["model_info"]["synthetic_data"] is True
    assert admin.post("/api/admin/surge-forecast/custom", json={"days": 100_000}).status_code == 422


def test_the_forecast_starts_tomorrow_even_when_the_server_stays_up(sign_in, monkeypatch):
    admin = sign_in("admin.main")
    for days_later in (0, 3):
        today = clock.today() + timedelta(days=days_later)
        with monkeypatch.context() as patch:
            patch.setattr(clock, "today", lambda day=today: day)
            r = admin.post("/api/admin/surge-forecast/custom", json={"days": 2}).json()
        assert r["dates"] == [str(today + timedelta(days=1)), str(today + timedelta(days=2))]


def test_the_flu_days_reach_the_forecast_model(monkeypatch):
    from ml import surge_model

    monkeypatch.setattr(clock, "today", lambda: date(2026, 2, 1))  # a winter history has flu days
    expected = surge_model.generate_flu_spike_events()["flu_spike"].sum()
    assert expected > 0 and surge_model.SurgeForecaster().training_data["flu_spike"].sum() == expected


def test_risk_score_follows_its_rules():
    def reading(spo2, hr, bp):
        return {"spo2": spo2, "heart_rate": hr, "blood_pressure_sys": bp}

    assert Risk.score_risk([reading(98, 75, 120)] * 2) == ("Stable", 0, "All readings in range")
    level, score, reason = Risk.score_risk([reading(95, 95, 120), reading(88, 125, 85)])
    assert (level, score) == ("Critical", 100) and "SpO2 88%" in reason


def test_production_refuses_to_guess_the_database():
    env = {**os.environ, "ENVIRONMENT": "production", "SECRET_KEY": "x" * 40, "DATABASE_URL": ""}
    r = subprocess.run([sys.executable, "-c", "import database.connection"], cwd=BACKEND, env=env,
                       capture_output=True, text=True)
    assert r.returncode != 0 and "DATABASE_URL is required" in r.stderr


def test_production_refuses_a_missing_or_short_secret():
    for key in ("", "short"):
        env = {**os.environ, "ENVIRONMENT": "production", "SECRET_KEY": key}
        r = subprocess.run([sys.executable, "-c", "import config"], cwd=BACKEND, env=env, capture_output=True, text=True)
        assert r.returncode != 0 and "SECRET_KEY" in r.stderr


def test_emergency_times_say_that_they_are_utc(sign_in):
    alerts = sign_in("admin.main").get("/api/admin/emergency/alerts").json()["alerts"]
    assert alerts and all(alert["timestamp"].endswith("Z") for alert in alerts)
