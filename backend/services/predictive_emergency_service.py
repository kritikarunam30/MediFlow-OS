"""Simulated vitals scored by fixed rules. This is a demonstration, not a model or a clinical tool."""

import random
from datetime import datetime, timedelta

class PredictiveEmergencyService:
    # A class-level dictionary to simulate a database for acknowledged alerts
    _acknowledged_alerts = set()

    @staticmethod
    def generate_mock_vitals():
        """Generates 6 realistic time-series vital readings for multiple patients"""
        base_time = datetime.utcnow()
        
        patients = [
            {"id": 101, "name": "Vikram Singh", "base_hr": 75, "base_sys": 120, "base_dia": 80, "base_spo2": 98, "trend": "stable"},
            {"id": 102, "name": "Priya Sharma", "base_hr": 85, "base_sys": 130, "base_dia": 85, "base_spo2": 96, "trend": "worsening"},
            {"id": 103, "name": "Arjun Nair", "base_hr": 60, "base_sys": 110, "base_dia": 70, "base_spo2": 99, "trend": "stable"},
            {"id": 104, "name": "Sneha Reddy", "base_hr": 95, "base_sys": 140, "base_dia": 90, "base_spo2": 94, "trend": "critical"}
        ]
        
        results = []
        for p in patients:
            readings = []
            hr = p["base_hr"]
            sys = p["base_sys"]
            dia = p["base_dia"]
            spo2 = p["base_spo2"]
            
            for i in range(6):
                timestamp = base_time - timedelta(minutes=(5 - i) * 15) # 15 min intervals
                
                # Apply trends
                if p["trend"] == "worsening":
                    hr += random.randint(1, 3)
                    sys += random.randint(1, 4)
                    spo2 -= random.uniform(0.2, 0.8)
                elif p["trend"] == "critical":
                    hr += random.randint(3, 7)
                    sys -= random.randint(2, 6) # Dropping BP
                    spo2 -= random.uniform(0.5, 1.5)
                else:
                    hr += random.randint(-2, 2)
                    sys += random.randint(-3, 3)
                    spo2 += random.uniform(-0.5, 0.5)
                
                # Clamp spo2 to realistic values
                spo2 = max(70.0, min(100.0, spo2))
                
                readings.append({
                    "timestamp": timestamp.isoformat(),
                    "heart_rate": int(hr),
                    "blood_pressure_sys": int(sys),
                    "blood_pressure_dia": int(dia),
                    "spo2": round(spo2, 1)
                })
                
            risk_level, score, reason = PredictiveEmergencyService.score_risk(readings)
            
            results.append({
                "patient_id": p["id"],
                "patient_name": p["name"],
                "vitals_history": readings,
                "risk_score": score,
                "risk_level": risk_level,
                "anomaly_reason": reason,
                "acknowledged": p["id"] in PredictiveEmergencyService._acknowledged_alerts
            })
            
        return results

    @staticmethod
    def score_risk(readings):
        """Add points for out-of-range or worsening readings. The reason lists every rule that fired."""
        first, latest = readings[0], readings[-1]
        spo2, hr, sys = latest["spo2"], latest["heart_rate"], latest["blood_pressure_sys"]
        spo2_drop = round(first["spo2"] - spo2, 1)
        hr_rise = hr - first["heart_rate"]

        rules = [
            (spo2 < 90, 40, f"SpO2 {spo2}%"),
            (90 <= spo2 < 94, 20, f"SpO2 {spo2}%"),
            (hr > 120, 30, f"heart rate {hr} bpm"),
            (100 < hr <= 120, 15, f"heart rate {hr} bpm"),
            (sys < 90, 30, f"systolic BP {sys}"),
            (spo2_drop > 2, 15, f"SpO2 fell {spo2_drop} points"),
            (hr_rise > 10, 15, f"heart rate rose {hr_rise} bpm"),
        ]
        fired = [(points, reason) for matched, points, reason in rules if matched]
        score = min(100, sum(points for points, _ in fired))
        level = "Critical" if score >= 70 else "High" if score >= 40 else "Moderate" if score >= 15 else "Stable"
        return level, score, "; ".join(reason for _, reason in fired) or "All readings in range"

    @staticmethod
    def acknowledge_alert(patient_id: int):
        PredictiveEmergencyService._acknowledged_alerts.add(patient_id)
        return {"success": True, "message": "Alert acknowledged"}

    @staticmethod
    def reset():
        PredictiveEmergencyService._acknowledged_alerts.clear()
