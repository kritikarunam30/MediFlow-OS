"""Doctor-facing data, appointment status and AI-drafted consultation notes."""

import logging
import time
from datetime import date, datetime, time as day_time, timedelta
from typing import Dict

from fastapi import HTTPException
from sqlalchemy import desc
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import clock
from config import config
from crud import appointment as appt_crud
from database.models import (
    Appointment, Consultation, Doctor, LabResult, MedicalRecord, Medication, Patient, Prescription,
)
from services import access_log, ai_usage, queue_service
from services.gemini import Usage

logger = logging.getLogger(__name__)


class DoctorService:
    @staticmethod
    def patient_ids_for(db: Session, doctor_id: int):
        """The access rule: a doctor sees a patient once they share an appointment
        that was not cancelled. Every patient lookup goes through this query."""
        return db.query(Appointment.patient_id).filter(
            Appointment.doctor_id == doctor_id, Appointment.status != "Cancelled"
        )

    @staticmethod
    def get_own_patient(db: Session, doctor: Doctor, patient_id: int) -> Patient:
        patient = db.query(Patient).filter(
            Patient.id == patient_id, Patient.id.in_(DoctorService.patient_ids_for(db, doctor.id))
        ).first()
        if not patient:
            other = db.get(Patient, patient_id)
            if other:
                access_log.record(db, doctor, other, access_log.REFUSED, allowed=False)
            # The same answer in both cases, so that nobody can find out who is a patient here.
            raise HTTPException(404, "Patient not found")
        return patient

    @staticmethod
    def own_consultations(db: Session, doctor_id: int, patient_id: int):
        """Notes this doctor may read: their own, about a patient they still share an appointment with."""
        return db.query(Consultation).filter(
            Consultation.patient_id == patient_id,
            Consultation.doctor_id == doctor_id,
            Consultation.patient_id.in_(DoctorService.patient_ids_for(db, doctor_id)),
        )

    @staticmethod
    def open_visits(db: Session, doctor_id: int, patient_id: int) -> list[Appointment]:
        """Visits a note can still be written for: today's or earlier, not finished and without a note."""
        tomorrow = datetime.combine(clock.today() + timedelta(days=1), day_time.min)
        return db.query(Appointment).outerjoin(Consultation, Consultation.appointment_id == Appointment.id).filter(
            Appointment.doctor_id == doctor_id,
            Appointment.patient_id == patient_id,
            Appointment.status.in_(["Scheduled", "In Progress"]),
            Appointment.scheduled_time < tomorrow,
            Consultation.id.is_(None),
        ).order_by(Appointment.scheduled_time.desc()).all()

    @staticmethod
    def _build_patient_summary(db: Session, doctor_id: int):
        patient_ids = DoctorService.patient_ids_for(db, doctor_id).distinct().all()

        patients = []
        for (patient_id,) in patient_ids:
            patient = db.query(Patient).filter(Patient.id == patient_id).first()
            if not patient:
                continue

            patient_appointments = db.query(Appointment).filter(
                Appointment.patient_id == patient.id,
                Appointment.doctor_id == doctor_id
            ).order_by(desc(Appointment.scheduled_time)).all()

            upcoming_candidates = [
                a for a in patient_appointments
                if a.status in ["Scheduled", "In Progress"] and a.scheduled_time >= clock.now()
            ]
            upcoming_appt = min(upcoming_candidates, key=lambda appt: appt.scheduled_time, default=None)
            completed_visits = len([a for a in patient_appointments if a.status == "Completed"])

            medical_records = db.query(MedicalRecord).filter(
                MedicalRecord.patient_id == patient.id
            ).order_by(desc(MedicalRecord.diagnosis_date)).all()

            current_medications = db.query(Medication).filter(
                Medication.patient_id == patient.id,
                Medication.is_active == True
            ).all()

            previous_medications = db.query(Medication).filter(
                Medication.patient_id == patient.id,
                Medication.is_active == False
            ).all()

            latest_consultation = db.query(Consultation).filter(
                Consultation.patient_id == patient.id,
                Consultation.doctor_id == doctor_id
            ).order_by(desc(Consultation.consultation_date)).first()

            latest_prescription = db.query(Prescription).filter(
                Prescription.patient_id == patient.id,
                Prescription.doctor_id == doctor_id
            ).order_by(desc(Prescription.prescribed_date)).first()

            patients.append(
                {
                    "_next": upcoming_appt.scheduled_time if upcoming_appt else datetime.max,
                    "id": patient.id,
                    "name": patient.name,
                    "age": patient.age or 0,
                    "phone": patient.phone,
                    "blood_group": patient.blood_group,
                    "allergies": patient.allergies or "None",
                    "visit_history": completed_visits,
                    "upcoming_appointment": {
                        "date": upcoming_appt.scheduled_time.strftime("%Y-%m-%d"),
                        "time": upcoming_appt.scheduled_time.strftime("%I:%M %p"),
                        "complaint": upcoming_appt.complaint,
                        "notes": upcoming_appt.notes,
                    } if upcoming_appt else None,
                    "existing_conditions": [record.diagnosis for record in medical_records[:5]],
                    "open_visits": [
                        {"id": a.id, "date": a.scheduled_time.strftime("%Y-%m-%d"), "time": a.scheduled_time.strftime("%I:%M %p")}
                        for a in DoctorService.open_visits(db, doctor_id, patient.id)
                    ],
                    "tests": [
                        {"name": name, "unit": unit}
                        for name, unit in db.query(LabResult.test_name, LabResult.unit).filter(
                            LabResult.patient_id == patient.id
                        ).distinct().order_by(LabResult.test_name)
                    ],
                    "current_medications": [
                        {
                            "id": med.id,
                            "name": med.medication_name,
                            "dosage": med.dosage,
                            "started": med.started_date.isoformat() if med.started_date else None,
                        }
                        for med in current_medications
                    ],
                    "previous_medications": [
                        {
                            "name": med.medication_name,
                            "dosage": med.dosage,
                            "ended": med.ended_date.isoformat() if med.ended_date else None,
                        }
                        for med in previous_medications[:5]
                    ],
                    "latest_consultation": {
                        "date": latest_consultation.consultation_date.strftime("%Y-%m-%d"),
                        "soap_notes": latest_consultation.soap_notes,
                    } if latest_consultation else None,
                    "latest_prescription": {
                        "date": latest_prescription.prescribed_date.strftime("%Y-%m-%d"),
                        "notes": latest_prescription.notes,
                    } if latest_prescription else None,
                    "summary": {
                        "last_visit": next(
                            (a.scheduled_time.strftime("%Y-%m-%d") for a in patient_appointments if a.status == "Completed"),
                            "Never",
                        ),
                        "total_visits": completed_visits,
                        "next_appointment": upcoming_appt.scheduled_time.strftime("%Y-%m-%d %I:%M %p") if upcoming_appt else "None scheduled",
                    },
                }
            )
        
        # Soonest appointment first; patients with none scheduled go last.
        # Sorting the "02:30 PM" display text would put 2 PM before 9 AM.
        patients.sort(key=lambda p: p.pop("_next"))
        return patients

    @staticmethod
    def get_doctor_dashboard(db: Session, doctor: Doctor):
        """Get doctor dashboard data"""
        appointments = db.query(Appointment).filter(Appointment.doctor_id == doctor.id).order_by(desc(Appointment.scheduled_time)).all()
        today = clock.today()
        today_appointments = [a for a in appointments if a.scheduled_time.date() == today]
        
        # Sort today's appointments by scheduled time (earliest first) for next patient queue
        today_appointments_sorted = sorted(today_appointments, key=lambda a: a.scheduled_time)
        
        completed = len([a for a in today_appointments if a.status == "Completed"])
        pending = len([a for a in today_appointments if a.status in ["Scheduled", "In Progress"]])

        # Get next patient from pending appointments sorted by time
        next_candidates = [
            a for a in today_appointments_sorted
            if a.status in ["Scheduled", "In Progress"] and a.scheduled_time >= clock.now()
        ]
        next_appt = next_candidates[0] if next_candidates else None
        patients = DoctorService._build_patient_summary(db, doctor.id)
        recent_consultations = db.query(Consultation).filter(Consultation.doctor_id == doctor.id).order_by(desc(Consultation.consultation_date)).limit(5).all()
        recent_prescriptions = db.query(Prescription).filter(Prescription.doctor_id == doctor.id).order_by(desc(Prescription.prescribed_date)).limit(5).all()
        
        return {
            "doctor": doctor.to_dict(),
            "appointments_today": len(today_appointments),
            "completed": completed,
            "pending": pending,
            "today_appointments": [
                {
                    "id": appt.id,
                    "time": appt.scheduled_time.strftime("%I:%M %p"),
                    "date": appt.scheduled_time.strftime("%Y-%m-%d"),
                    "status": appt.status,
                    "patient": appt.patient.name if appt.patient else "N/A",
                    "reason": appt.complaint,
                    "notes": appt.notes,
                }
                for appt in today_appointments_sorted
            ],
            "next_patient": {
                "name": next_appt.patient.name if next_appt and next_appt.patient else "No patients",
                "age": next_appt.patient.age if next_appt and next_appt.patient else 0,
                "complaint": next_appt.complaint if next_appt else "N/A",
            } if next_appt else None,
            "assigned_patients": patients,
            "recent_consultations": [
                {
                    "id": consult.id,
                    "patient": consult.patient.name if consult.patient else "N/A",
                    "date": consult.consultation_date.strftime("%Y-%m-%d"),
                    "soap_notes": consult.soap_notes,
                }
                for consult in recent_consultations
            ],
            "recent_prescriptions": [
                {
                    "id": prescription.id,
                    "patient": prescription.patient.name if prescription.patient else "N/A",
                    "date": prescription.prescribed_date.strftime("%Y-%m-%d"),
                    "notes": prescription.notes,
                    "medications": [item.to_dict() for item in prescription.items],
                }
                for prescription in recent_prescriptions
            ],
        }

    @staticmethod
    def get_doctor_patients(db: Session, doctor: Doctor):
        """Get doctor's patient list with comprehensive details"""
        patients = DoctorService._build_patient_summary(db, doctor.id)

        return {"doctor": doctor.to_dict(), "patients": patients, "total": len(patients)}

    @staticmethod
    def draft_notes(db: Session, doctor: Doctor, patient: Patient, transcript: str) -> Dict:
        """Draft SOAP notes. `mode` tells the screen whether AI wrote them."""
        from services.medical_ai_service import draft_without_ai, get_medical_ai_service

        if config.is_gemini_configured():
            started, usage, status = time.monotonic(), Usage(), "error"
            try:
                # Only the age is shared with the AI provider, not the name.
                analysis, usage = get_medical_ai_service().analyze(transcript, patient.age)
                status = "answered"
                return {"mode": "ai", "transcript": transcript, **analysis}
            except Exception:
                logger.exception("AI note drafting failed")
            finally:
                ai_usage.record(
                    db, kind="scribe", doctor_id=doctor.id, patient_id=patient.id, status=status, usage=usage,
                    latency_ms=round((time.monotonic() - started) * 1000),
                )
        return {"mode": "unavailable", "transcript": transcript, **draft_without_ai(transcript)}

    @staticmethod
    def update_appointment_status(db: Session, doctor: Doctor, appointment_id: int, status: str) -> Dict:
        appointment = db.query(Appointment).filter(
            Appointment.id == appointment_id, Appointment.doctor_id == doctor.id
        ).first()
        if not appointment:
            raise HTTPException(404, "Appointment not found")
        queue_service.follow_visit(db, appointment_id, status)
        try:
            appointment = appt_crud.update_status(db, appointment_id, status)  # commits both
        except IntegrityError:
            # Reopening a cancelled visit whose slot has since been booked
            db.rollback()
            raise HTTPException(409, "That time slot has been booked by someone else")
        return {"appointment": appointment.to_dict(), "message": f"Appointment status updated to {status}"}

    @staticmethod
    def get_doctor_appointments_with_status(db: Session, doctor: Doctor) -> Dict:
        """Split appointments into active ones and history"""
        all_appointments = appt_crud.get_by_doctor(db, doctor.id)
        waits = queue_service.waits_for_doctor(db, doctor.id)
        
        active_appointments = []
        completed_appointments = []
        
        for appt in all_appointments:
            computed_status = appt.get_computed_status()
            
            appt_dict = {
                "id": appt.id,
                "patient_id": appt.patient_id,
                "patient_name": appt.patient.name if appt.patient else "N/A",
                "patient_age": appt.patient.age if appt.patient else 0,
                "patient_phone": appt.patient.phone if appt.patient else "N/A",
                "date": appt.scheduled_time.strftime("%Y-%m-%d"),
                "time": appt.scheduled_time.strftime("%I:%M %p"),
                "complaint": appt.complaint,
                "status": computed_status,
                "db_status": appt.status,  # Original database status
                "notes": appt.notes,  # Doctor can see notes
                "waiting_min": waits.get(appt.id),  # None unless the patient has checked in and is waiting
            }
            
            if computed_status == "Active":
                active_appointments.append(appt_dict)
            else:
                completed_appointments.append(appt_dict)
        
        return {
            "doctor": {
                "id": doctor.id,
                "name": doctor.name,
                "specialization": doctor.specialization
            },
            "active_appointments": active_appointments,
            "completed_appointments": completed_appointments[::-1]
        }

    @staticmethod
    def get_doctor_appointments_range(db: Session, doctor: Doctor, start_date: date, end_date: date) -> Dict:
        """Doctor appointments within a date range, for calendar views"""
        appointments = appt_crud.get_by_doctor_between(db, doctor.id, start_date, end_date)

        items = []
        for appt in appointments:
            if appt.status == "Cancelled":
                continue
            items.append(
                {
                    "id": appt.id,
                    "date": appt.scheduled_time.strftime("%Y-%m-%d"),
                    "time": appt.scheduled_time.strftime("%I:%M %p"),
                    "patient_name": appt.patient.name if appt.patient else "N/A",
                    "status": appt.status,
                }
            )

        return {
            "doctor": {
                "id": doctor.id,
                "name": doctor.name,
                "specialization": doctor.specialization,
            },
            "start_date": start_date.strftime("%Y-%m-%d"),
            "end_date": end_date.strftime("%Y-%m-%d"),
            "appointments": items,
        }
