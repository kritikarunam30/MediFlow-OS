"""Fill an empty database with fictional people and records.

    python scripts/seed.py            # only if the database is empty
    python scripts/seed.py --reset    # delete everything first (never in production)

Every person here is invented. Dates are relative to today, so the demo stays current.
Passwords come from SEED_PASSWORD, or a random one is generated and printed once.
"""

import argparse
import os
import secrets
import sys
from datetime import date, datetime, time, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import clock  # noqa: E402
from config import config  # noqa: E402
from database.connection import Base, SessionLocal  # noqa: E402
from database.models import (  # noqa: E402
    Account, AdminUser, Appointment, Consultation, Department, DepartmentChatMessage, Doctor, LabResult,
    MedicalRecord, Medication, Patient, Prescription, PrescriptionItem, QueueEntry, Vaccination,
)
from security import hash_password  # noqa: E402
from services.account_service import age_on  # noqa: E402

DEPARTMENTS = [
    ("Emergency", 18, "High", 30), ("ICU", 6, "Moderate", 20), ("OPD", 24, "High", 30),
    ("Cardiology", 9, "Low", 10), ("Orthopaedics", 5, "Low", 10), ("Paediatrics", 11, "Moderate", 20),
]
DOCTORS = [
    ("dr.meera", "Dr. Meera Krishnan", "Cardiology", "Cardiology"),
    ("dr.arvind", "Dr. Arvind Reddy", "Orthopaedics", "Orthopaedics"),
    ("dr.farah", "Dr. Farah Siddiqui", "Paediatrics", "Paediatrics"),
    ("dr.rohan", "Dr. Rohan Deshmukh", "OPD", "General Medicine"),
]
ADMINS = [
    ("admin.main", "Administration"), ("admin.pharmacy", "Pharmacy"),
    ("admin.radiology", "Radiology"), ("admin.ward", "General Ward"),
]
# username, name, born, blood, allergies, doctor index, condition, medicine, dose, (lab, old, new, unit), notes
PATIENTS = [
    ("lakshmi", "Lakshmi Narayanan", date(1964, 3, 12), "B+", "Penicillin", 0, "Hypertension",
     "Amlodipine", "5 mg once daily", ("Systolic BP", "158", "138", "mmHg"),
     "Home readings have come down since the last visit. Occasional ankle swelling in the evenings."),
    ("imran", "Imran Qureshi", date(1971, 8, 25), "O+", None, 0, "Raised cholesterol",
     "Atorvastatin", "20 mg at night", ("LDL cholesterol", "164", "118", "mg/dL"),
     "Walking 30 minutes most days. No muscle pain reported."),
    ("kavya", "Kavya Subramaniam", date(1995, 11, 2), "A+", None, 1, "Ankle sprain",
     "Paracetamol", "500 mg when needed", ("Pain score", "7", "3", "/10"),
     "Swelling has reduced. Able to walk without support, mild pain on stairs."),
    ("harish", "Harish Patil", date(1958, 6, 18), "AB+", "Sulfa drugs", 1, "Knee osteoarthritis",
     "Paracetamol", "650 mg twice daily", ("Knee flexion", "95", "110", "degrees"),
     "Physiotherapy attended twice a week. Morning stiffness lasts about ten minutes."),
    ("ananya", "Ananya Bose", date(2017, 1, 30), "O-", "Peanuts", 2, "Mild asthma",
     "Salbutamol inhaler", "2 puffs when needed", ("Peak flow", "160", "190", "L/min"),
     "Night cough has settled. Parent shown spacer technique again."),
    ("vihaan", "Vihaan Chatterjee", date(2019, 9, 9), "A-", None, 2, "Iron deficiency",
     "Iron syrup", "5 ml once daily", ("Haemoglobin", "9.8", "11.4", "g/dL"),
     "Eating better according to parent. Mild constipation since starting syrup."),
    ("sunita", "Sunita Jadhav", date(1979, 12, 5), "B-", None, 3, "Type 2 diabetes",
     "Metformin", "500 mg twice daily", ("HbA1c", "8.1", "7.2", "%"),
     "Checking sugar at home three times a week. Feet examined, no wounds."),
    ("joseph", "Joseph Fernandes", date(1988, 4, 21), "O+", "Dust", 3, "Seasonal allergy",
     "Cetirizine", "10 mg at night", ("Eosinophils", "7.5", "5.1", "%"),
     "Sneezing mostly in the morning. Slight drowsiness after the tablet."),
]
CHAT = [
    ("Pharmacy", "admin.pharmacy", "Antibiotic restock arrives at 11 AM."),
    ("Radiology", "admin.radiology", "CT backlog cleared, new slots are open."),
    ("General Ward", "admin.ward", "Two beds free in ward B2."),
]


def next_weekday(day: date, step: int = 1) -> date:
    while day.weekday() == 6:
        day += timedelta(days=step)
    return day


def seed(db, password: str) -> None:
    now, today = clock.now(), clock.today()
    # One hash for all: they share one password, and hashing is deliberately slow.
    hashed = hash_password(password)
    departments = {
        name: Department(name=name, current_patients=n, congestion_level=level, estimated_wait_minutes=wait)
        for name, n, level, wait in DEPARTMENTS
    }
    doctors = [
        Doctor(name=name, department=departments[dept], specialization=spec) for _, name, dept, spec in DOCTORS
    ]
    admins = [AdminUser(username=u, department=d) for u, d in ADMINS]
    db.add_all([*departments.values(), *doctors, *admins])
    db.add_all(Account(username=DOCTORS[i][0], password_hash=hashed, role="doctor", doctor=d) for i, d in enumerate(doctors))
    db.add_all(Account(username=a.username, password_hash=hashed, role="admin", admin=a) for a in admins)

    patients = []
    for i, (user, name, born, blood, allergies, doc, condition, drug, dose, lab, note) in enumerate(PATIENTS):
        doctor = doctors[doc]
        p = Patient(
            name=name, date_of_birth=born, age=age_on(born, today), blood_group=blood, allergies=allergies,
            phone=f"+91 00000 000{i + 1:02d}", email=f"{user}@example.com", address="Hyderabad (fictional address)",
        )
        patients.append(p)
        db.add(Account(username=user, password_hash=hashed, role="patient", patient=p))

        older = next_weekday(today - timedelta(days=90 + i), -1)
        recent = next_weekday(today - timedelta(days=21 + i), -1)
        db.add_all([
            MedicalRecord(patient=p, diagnosis=condition, diagnosis_date=older, notes="Diagnosed at first visit."),
            Medication(patient=p, medication_name=drug, dosage=dose, is_active=True, started_date=older),
            LabResult(patient=p, test_name=lab[0], value=lab[1], unit=lab[3], test_date=older),
            LabResult(patient=p, test_name=lab[0], value=lab[2], unit=lab[3], test_date=recent),
            Vaccination(patient=p, vaccine_name="Influenza", vaccination_date=older),
        ])
        for day, value, text in ((older, lab[1], f"First visit. New diagnosis of {condition.lower()}."), (recent, lab[2], note)):
            at = datetime.combine(day, time(10 + i % 6, 0))
            visit = Appointment(
                patient=p, doctor=doctor, scheduled_time=at, status="Completed", complaint=f"{condition} review"
            )
            consultation = Consultation(
                appointment=visit, patient=p, doctor=doctor, consultation_date=at,
                soap_notes=f"SUBJECTIVE:\n{text}\n\nOBJECTIVE:\n{lab[0]}: {value} {lab[3]}\n\n"
                           f"ASSESSMENT:\n{condition}\n\nPLAN:\nContinue {drug} {dose}. Review at next visit.",
            )
            consultation.prescription = Prescription(
                patient=p, doctor=doctor, prescribed_date=at, notes=f"For {condition.lower()}",
                items=[PrescriptionItem(medication_name=drug, dosage=dose, duration="30 days")],
            )
            db.add_all([visit, consultation])

        # Two patients per doctor: one seen today, one in the coming week
        if i % 2 == 0:
            when = datetime.combine(today, time(16, 30))
        else:
            when = datetime.combine(next_weekday(today + timedelta(days=3 + i // 2)), time(11, 30))
        db.add(Appointment(patient=p, doctor=doctor, scheduled_time=when, status="Scheduled", complaint="Follow-up"))

    for n, (patient, dept, wait) in enumerate(
        [(patients[0], "Cardiology", 15), (patients[2], "Orthopaedics", 25), (patients[6], "OPD", 40)], start=1
    ):
        db.add(QueueEntry(
            patient=patient, department=departments[dept], token_number=f"T-{n:03d}",
            wait_time_minutes=wait, status="Waiting", joined_at=now - timedelta(minutes=wait),
        ))
    db.add_all(DepartmentChatMessage(department=d, sender_username=u, message_text=m) for d, u, m in CHAT)
    db.commit()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--reset", action="store_true", help="delete all existing data first")
    args = parser.parse_args()
    if args.reset and config.is_production:
        print("Refusing to reset a production database.")
        return 1

    with SessionLocal() as db:
        if args.reset:
            for table in reversed(Base.metadata.sorted_tables):
                db.execute(table.delete())
            db.commit()
        elif db.query(Account).first() or db.query(Patient).first():
            print("The database already has data. Nothing was changed.")
            return 1
        password = os.getenv("SEED_PASSWORD")
        if password and len(password) < 8:
            print("SEED_PASSWORD must be at least 8 characters.")
            return 1
        shown = password is None
        password = password or secrets.token_urlsafe(9)
        seed(db, password)

    print("Created fictional demo data. Sign in with any of these usernames:")
    print("  Admin:  ", ", ".join(u for u, _ in ADMINS))
    print("  Doctor: ", ", ".join(d[0] for d in DOCTORS))
    print("  Patient:", ", ".join(p[0] for p in PATIENTS))
    print(f"Password for all of them: {password}" if shown else "Password: the value of SEED_PASSWORD")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
