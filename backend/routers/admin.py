"""Admin endpoints. Every one needs an admin; some need a particular department."""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database.connection import get_db
from database.models import AdminUser
from schemas import ChatMessage, CheckIn, NewDoctor, NewPatient, SurgeForecastRequest
from security import require_admin
from services import access_log, account_service, queue_service
from services.admin_service import AdminService
from services.predictive_emergency_service import PredictiveEmergencyService

# The router-level check means a new endpoint added here is protected by default.
router = APIRouter(dependencies=[Depends(require_admin())])

administration_only = [Depends(require_admin("Administration"))]
SearchText = Annotated[str | None, Query(max_length=120)]
pharmacy_only = [Depends(require_admin("Pharmacy"))]

# Running the hospital: queue, forecast, department load and emergencies. Pharmacy looks after medicines,
# so it is left out. An endpoint added to this router is protected the same way.
operations = APIRouter(dependencies=[Depends(require_admin("Administration", "General Ward", "Radiology"))])


@operations.get("/stats")
def get_admin_stats(db: Session = Depends(get_db)):
    return AdminService.get_admin_stats(db)


@operations.get("/queue")
def get_queue(db: Session = Depends(get_db)):
    """People waiting now, and today's visits that can check in"""
    return queue_service.overview(db)


@operations.post("/queue/check-in", status_code=201)
def check_in(payload: CheckIn, db: Session = Depends(get_db)):
    return queue_service.check_in(db, payload.appointment_id)


@operations.post("/queue/{entry_id}/done")
def mark_queue_entry_done(entry_id: int, db: Session = Depends(get_db)):
    return queue_service.mark_done(db, entry_id)


@operations.get("/surge-forecast")
def get_surge_forecast():
    return AdminService.get_surge_forecast()


@operations.post("/surge-forecast/custom")
def get_surge_forecast_custom(payload: SurgeForecastRequest):
    return AdminService.get_surge_forecast(payload.days)


@operations.get("/live-map")
def get_live_map(db: Session = Depends(get_db)):
    """How busy each department is, worked out from the people waiting"""
    return {"departments": queue_service.departments(db)}


@router.get("/departments")
def get_departments(db: Session = Depends(get_db)):
    return AdminService.get_departments(db)


@router.post("/patients", status_code=201, dependencies=administration_only)
def create_patient(payload: NewPatient, db: Session = Depends(get_db)):
    account = account_service.create_patient(db, payload)
    return {"message": f"Patient account created for {account.patient.name}", "username": account.username}


@router.post("/doctors", status_code=201, dependencies=administration_only)
def create_doctor(payload: NewDoctor, db: Session = Depends(get_db)):
    account = account_service.create_doctor(db, payload)
    return {"message": f"Doctor account created for {account.doctor.name}", "username": account.username}


@router.get("/signups", dependencies=administration_only)
def get_signups(db: Session = Depends(get_db)):
    """Patients who signed up and cannot sign in until somebody approves them"""
    return {"signups": account_service.list_waiting(db)}


@router.post("/signups/{account_id}/approve", dependencies=administration_only)
def approve_signup(account_id: int, db: Session = Depends(get_db)):
    return {"message": f"{account_service.approve(db, account_id)} can sign in now"}


@router.post("/signups/{account_id}/decline", dependencies=administration_only)
def decline_signup(account_id: int, db: Session = Depends(get_db)):
    return {"message": f"The profile of {account_service.decline(db, account_id)} was deleted"}


@router.get("/access-log", dependencies=administration_only)
def get_access_log(search: SearchText = None, refused_only: bool = False, db: Session = Depends(get_db)):
    """Which doctor used which patient's record, newest first"""
    return access_log.latest(db, search, refused_only)


@router.get("/medicine-inventory", dependencies=pharmacy_only)
def get_medicine_inventory():
    return AdminService.get_medicine_inventory()


@router.get("/chat/all")
def get_all_chat(db: Session = Depends(get_db)):
    """Get all chat messages across all departments"""
    return AdminService.get_all_chat_messages(db)


@router.post("/chat", status_code=201)
def send_chat_message(
    payload: ChatMessage, admin: AdminUser = Depends(require_admin()), db: Session = Depends(get_db)
):
    """The sender is the signed-in admin, so nobody can post as someone else."""
    return AdminService.send_chat_message(db, admin.department, admin.username, payload.message_text)


# --- Emergency endpoints: simulated data for demonstration, not connected to real systems ---

@operations.get("/emergency/alerts")
def get_emergency_alerts():
    """Return mock active emergency alerts for the dashboard"""
    now = datetime.utcnow().isoformat() + "Z"  # without the Z, browsers read it as local time
    return {
        "alerts": [
            {
                "id": 1,
                "title": "ER Capacity Critical",
                "description": "Emergency room has exceeded 95% capacity.",
                "level": "critical",
                "type": "capacity",
                "department": "Emergency",
                "status": "active",
                "timestamp": now,
                "affected_areas": ["Triage", "Waiting Room"],
                "recommended_actions": [
                    "Divert non-critical patients to urgent care",
                    "Activate surge protocol",
                    "Alert on-call staff",
                ],
            },
            {
                "id": 2,
                "title": "Staffing Shortage - ICU",
                "description": "ICU nurse-to-patient ratio below minimum threshold.",
                "level": "high",
                "type": "staffing",
                "department": "ICU",
                "status": "active",
                "timestamp": now,
                "affected_areas": ["ICU Ward A"],
                "recommended_actions": [
                    "Contact agency staff",
                    "Reassign from lower-acuity wards",
                ],
            },
        ]
    }


@operations.get("/emergency/protocols")
def get_emergency_protocols():
    """Return emergency protocol definitions"""
    return {
        "protocols": {
            "surge": {
                "name": "Surge Protocol",
                "estimated_activation_time": "15 minutes",
                "steps": [
                    "Notify department heads",
                    "Open overflow waiting area",
                    "Call in off-duty staff",
                    "Suspend elective procedures",
                    "Implement discharge acceleration",
                ],
            },
            "mass_casualty": {
                "name": "Mass Casualty Incident (MCI)",
                "estimated_activation_time": "10 minutes",
                "steps": [
                    "Activate hospital command centre",
                    "Deploy triage teams to ER entrance",
                    "Clear trauma bays",
                    "Contact blood bank for emergency supply",
                    "Alert OR for emergency surgeries",
                    "Coordinate with local EMS",
                ],
            },
            "evacuation": {
                "name": "Evacuation Protocol",
                "estimated_activation_time": "20 minutes",
                "steps": [
                    "Sound evacuation alarm",
                    "Assign floor wardens",
                    "Move ambulatory patients first",
                    "Use evacuation chairs for mobility-impaired",
                    "Account for all patients at muster point",
                ],
            },
        }
    }


@operations.get("/emergency/contacts")
def get_emergency_contacts():
    """Return emergency contact list"""
    return {
        "contacts": [
            {
                "name": "Dr. Priya Sharma",
                "role": "Chief Medical Officer",
                "phone": "Ext. 101 (sample)",
                "email": "cmo@example.com",
                "availability": "24/7",
            },
            {
                "name": "Rajan Mehta",
                "role": "Hospital Administrator",
                "phone": "Ext. 102 (sample)",
                "email": "admin@example.com",
                "availability": "24/7",
            },
            {
                "name": "Fire & Safety Dept.",
                "role": "Safety Officer",
                "phone": "101",
                "email": "safety@example.com",
                "availability": "24/7",
            },
            {
                "name": "State Ambulance Control",
                "role": "EMS Coordinator",
                "phone": "108",
                "email": "ems@example.com",
                "availability": "24/7",
            },
        ]
    }


@operations.get("/emergency/incidents")
def get_emergency_incidents():
    """Return recent emergency incidents log"""
    return {
        "incidents": [
            {
                "id": 1,
                "date": "2026-05-15",
                "type": "surge",
                "description": "Unexpected patient surge following road accident on NH-8.",
                "severity": "high",
                "patients_affected": 24,
                "status": "resolved",
            },
            {
                "id": 2,
                "date": "2026-05-10",
                "type": "equipment_failure",
                "description": "Ventilator #3 malfunction in ICU.",
                "severity": "medium",
                "patients_affected": 1,
                "status": "resolved",
            },
            {
                "id": 3,
                "date": "2026-05-03",
                "type": "staffing",
                "description": "Night shift understaffed due to flu outbreak among nurses.",
                "severity": "medium",
                "patients_affected": 0,
                "status": "resolved",
            },
        ]
    }


@operations.get("/emergency/predictions")
def get_emergency_predictions():
    return {"simulated": True, "predictions": PredictiveEmergencyService.generate_mock_vitals()}


@operations.post("/emergency/predictions/{patient_id}/acknowledge")
def acknowledge_emergency_prediction(patient_id: int):
    return PredictiveEmergencyService.acknowledge_alert(patient_id)


router.include_router(operations)  # last, when all its endpoints exist
