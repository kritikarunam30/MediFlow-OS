import os
import subprocess
import sys

from services.predictive_emergency_service import PredictiveEmergencyService as Risk
from tests.conftest import BACKEND


def test_health_checks_the_database(anonymous):
    assert anonymous.get("/health").json() == {"status": "healthy"}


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


def test_risk_score_follows_its_rules():
    def reading(spo2, hr, bp):
        return {"spo2": spo2, "heart_rate": hr, "blood_pressure_sys": bp}

    assert Risk.score_risk([reading(98, 75, 120)] * 2) == ("Stable", 0, "All readings in range")
    level, score, reason = Risk.score_risk([reading(95, 95, 120), reading(88, 125, 85)])
    assert (level, score) == ("Critical", 100) and "SpO2 88%" in reason


def test_production_refuses_a_missing_or_short_secret():
    for key in ("", "short"):
        env = {**os.environ, "ENVIRONMENT": "production", "SECRET_KEY": key}
        r = subprocess.run([sys.executable, "-c", "import config"], cwd=BACKEND, env=env, capture_output=True, text=True)
        assert r.returncode != 0 and "SECRET_KEY" in r.stderr
