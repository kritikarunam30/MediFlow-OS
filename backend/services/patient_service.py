"""Patient-facing data and appointment booking."""

from datetime import date, datetime
from typing import Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import desc
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import clock
from crud import appointment as appt_crud, doctor as doctor_crud
from database.models import (
    Appointment, Consultation, Doctor, LabResult, MedicalRecord, Medication,
    Patient, Prescription, Vaccination,
)
from services import queue_service

SLOT_TAKEN = "Selected time slot is not available"


class PatientService:
    @staticmethod
    def get_patient_dashboard(db: Session, patient: Patient):
        """Get comprehensive patient dashboard data"""
        # Get all appointments
        all_appointments = db.query(Appointment).filter(
            Appointment.patient_id == patient.id
        ).order_by(desc(Appointment.scheduled_time)).all()
        
        # Cancelled and completed visits belong in the history, whatever their date
        upcoming_appointments = sorted(
            [a for a in all_appointments if a.get_computed_status() == "Active"],
            key=lambda appt: appt.scheduled_time,
        )
        past_appointments = [a for a in all_appointments if a.get_computed_status() != "Active"]

        # Get current medications
        medications = db.query(Medication).filter(
            Medication.patient_id == patient.id,
            Medication.is_active == True
        ).all()
        
        # Get prescriptions
        prescriptions = db.query(Prescription).filter(
            Prescription.patient_id == patient.id
        ).order_by(desc(Prescription.prescribed_date)).limit(5).all()
        
        # Get consultations
        consultations = db.query(Consultation).filter(
            Consultation.patient_id == patient.id
        ).order_by(desc(Consultation.consultation_date)).limit(5).all()

        linked_doctor = None
        if consultations and consultations[0].doctor:
            linked_doctor = consultations[0].doctor
        elif all_appointments and all_appointments[0].doctor:
            linked_doctor = all_appointments[0].doctor

        diagnoses = db.query(MedicalRecord).filter(
            MedicalRecord.patient_id == patient.id
        ).order_by(desc(MedicalRecord.diagnosis_date)).all()

        diagnosis_history = [
            {
                "diagnosis": record.diagnosis,
                "date": record.diagnosis_date.isoformat() if record.diagnosis_date else None,
                "notes": record.notes,
            }
            for record in diagnoses[:10]
        ]
        
        return {
            "patient": {
                "id": patient.id,
                "name": patient.name,
                "age": patient.age,
                "blood_group": patient.blood_group,
                "allergies": patient.allergies,
                "phone": patient.phone,
                "email": patient.email
            },
            "linked_doctor": {
                "id": linked_doctor.id,
                "name": linked_doctor.name,
                "department": linked_doctor.department.name if linked_doctor.department else "N/A",
                "specialization": linked_doctor.specialization,
            } if linked_doctor else None,
            "upcoming_appointments": [
                {
                    "id": appt.id,
                    "doctor_id": appt.doctor_id,
                    "doctor": appt.doctor.name if appt.doctor else "N/A",
                    "department": appt.doctor.department.name if appt.doctor and appt.doctor.department else "N/A",
                    "date": appt.scheduled_time.strftime("%Y-%m-%d"),
                    "time": appt.scheduled_time.strftime("%I:%M %p"),
                    "scheduled_time": appt.scheduled_time.isoformat() if appt.scheduled_time else None,
                    "complaint": appt.complaint,
                    "status": appt.get_computed_status(),
                    # Notes excluded for patient privacy - only doctors can see notes
                }
                for appt in upcoming_appointments
            ],
            "past_appointments": [
                {
                    "id": appt.id,
                    "doctor_id": appt.doctor_id,
                    "doctor": appt.doctor.name if appt.doctor else "N/A",
                    "date": appt.scheduled_time.strftime("%Y-%m-%d"),
                    "complaint": appt.complaint,
                    "status": appt.get_computed_status(),
                    # Notes excluded for patient privacy - only doctors can see notes
                }
                for appt in past_appointments[:5]
            ],
            "current_medications": [
                {
                    "name": m.medication_name,
                    "dosage": m.dosage,
                    "started": m.started_date.isoformat() if m.started_date else None
                }
                for m in medications
            ],
            "recent_prescriptions": [
                {
                    "id": p.id,
                    "doctor": p.doctor.name if p.doctor else "N/A",
                    "date": p.prescribed_date.strftime("%Y-%m-%d"),
                    "medications": [
                        {
                            "name": item.medication_name,
                            "dosage": item.dosage,
                            "frequency": item.frequency,
                            "duration": item.duration
                        }
                        for item in p.items
                    ]
                }
                for p in prescriptions
            ],
            "recent_consultations": [
                {
                    "id": c.id,
                    "doctor": c.doctor.name if c.doctor else "N/A",
                    "date": c.consultation_date.strftime("%Y-%m-%d"),
                    # SOAP notes excluded for patient privacy - only doctors can see detailed consultation notes
                    "summary": "Consultation completed"
                }
                for c in consultations
            ],
            "diagnosis_history": diagnosis_history,
        }

    @staticmethod
    def get_health_report(db: Session, patient: Patient):
        """Get patient health report"""
        # Get medical data
        medications = db.query(Medication).filter(
            Medication.patient_id == patient.id,
            Medication.is_active == True
        ).all()
        
        diagnoses = db.query(MedicalRecord).filter(
            MedicalRecord.patient_id == patient.id
        ).order_by(MedicalRecord.diagnosis_date.desc()).all()
        
        lab_results = db.query(LabResult).filter(
            LabResult.patient_id == patient.id
        ).order_by(LabResult.test_date.desc(), LabResult.id.desc()).limit(60).all()
        
        vaccinations = db.query(Vaccination).filter(
            Vaccination.patient_id == patient.id
        ).order_by(Vaccination.vaccination_date.desc()).all()
        
        return {
            "summary": {
                "name": patient.name,
                "dob": patient.date_of_birth.isoformat() if patient.date_of_birth else None,
                "blood_group": patient.blood_group,
                "allergies": patient.allergies,
            },
            "current_medications": [" ".join(filter(None, [m.medication_name, m.dosage])) for m in medications],
            "past_diagnoses": [
                {
                    "diagnosis": d.diagnosis,
                    "date": d.diagnosis_date.isoformat() if d.diagnosis_date else None,
                    "notes": d.notes,
                }
                for d in diagnoses
            ],
            "lab_results": [
                {
                    "name": r.test_name,
                    "value": r.value,
                    "unit": r.unit,
                    "date": r.test_date.isoformat() if r.test_date else None,
                } for r in lab_results
            ],
            "vaccinations": [
                f"{v.vaccine_name} ({v.vaccination_date.year})" for v in vaccinations
            ],
        }
    
    @staticmethod
    def get_available_doctors(db: Session) -> List[Dict]:
        """Get list of all available doctors for appointment booking"""
        doctors = db.query(Doctor).filter(Doctor.is_available == True).all()
        return [
            {
                "id": doctor.id,
                "name": doctor.name,
                "specialization": doctor.specialization,
                "department": doctor.department.name if doctor.department else "N/A",
                "department_id": doctor.department_id
            }
            for doctor in doctors
        ]
    
    @staticmethod
    def _bookable_doctor(db: Session, doctor_id: int) -> Doctor:
        doctor = doctor_crud.get(db, doctor_id)
        if not doctor:
            raise HTTPException(404, "Doctor not found")
        if not doctor.is_available:
            raise HTTPException(409, "This doctor is not taking appointments")
        return doctor

    @staticmethod
    def _slot_time(appointment_date: date, appointment_time: str) -> datetime:
        scheduled = datetime.combine(appointment_date, datetime.strptime(appointment_time, "%H:%M").time())
        if scheduled <= clock.now():
            raise HTTPException(400, "Choose a time in the future")
        return scheduled

    @staticmethod
    def get_available_slots(db: Session, doctor_id: int, target_date: date) -> Dict:
        """Free 30-minute slots for a doctor on one day"""
        doctor = PatientService._bookable_doctor(db, doctor_id)
        if target_date < clock.today():
            raise HTTPException(400, "Cannot book appointments for past dates")
        return {
            "doctor": {
                "id": doctor.id,
                "name": doctor.name,
                "specialization": doctor.specialization,
                "department": doctor.department.name if doctor.department else "N/A",
            },
            "date": target_date.isoformat(),
            "available_slots": appt_crud.get_available_slots(db, doctor_id, target_date),
        }

    @staticmethod
    def _check_patient_free(db: Session, patient: Patient, day: date, exclude_id: Optional[int] = None):
        """One live appointment per patient per day"""
        clash = db.query(Appointment).filter(
            Appointment.patient_id == patient.id,
            Appointment.scheduled_time >= datetime.combine(day, datetime.min.time()),
            Appointment.scheduled_time <= datetime.combine(day, datetime.max.time()),
            Appointment.status != "Cancelled",
        )
        if exclude_id is not None:
            clash = clash.filter(Appointment.id != exclude_id)
        if clash.first():
            raise HTTPException(409, "You already have an appointment on this date")

    @staticmethod
    def book_appointment(
        db: Session,
        patient: Patient,
        doctor_id: int,
        appointment_date: date,
        appointment_time: str,
        complaint: Optional[str] = None,
    ) -> Dict:
        """Book a free slot. The unique index settles any race between two requests."""
        doctor = PatientService._bookable_doctor(db, doctor_id)
        scheduled = PatientService._slot_time(appointment_date, appointment_time)
        PatientService._check_patient_free(db, patient, appointment_date)
        if appointment_time not in appt_crud.get_available_slots(db, doctor_id, appointment_date):
            raise HTTPException(409, SLOT_TAKEN)

        try:
            appointment = appt_crud.create_appointment(
                db=db, patient_id=patient.id, doctor_id=doctor_id, scheduled_time=scheduled, complaint=complaint
            )
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, SLOT_TAKEN)

        return {
            "message": "Appointment booked successfully",
            "appointment": {
                "doctor_specialization": doctor.specialization,
                **PatientService._appointment_view(appointment),
            },
        }

    @staticmethod
    def _appointment_view(appt: Appointment) -> Dict:
        """What a patient may see. The doctor's private notes are left out on purpose."""
        return {
            "id": appt.id,
            "doctor_id": appt.doctor_id,
            "doctor_name": appt.doctor.name if appt.doctor else "N/A",
            "department": appt.doctor.department.name if appt.doctor and appt.doctor.department else "N/A",
            "date": appt.scheduled_time.strftime("%Y-%m-%d"),
            "time": appt.scheduled_time.strftime("%I:%M %p"),
            "status": appt.get_computed_status(),
            "complaint": appt.complaint,
        }

    @staticmethod
    def get_patient_appointments(db: Session, patient: Patient) -> Dict:
        appointments = appt_crud.get_by_patient(db, patient.id)  # newest first
        views = [PatientService._appointment_view(a) for a in appointments]
        return {
            "upcoming_appointments": [v for v in reversed(views) if v["status"] == "Active"],
            "past_appointments": [v for v in views if v["status"] != "Active"],
        }

    @staticmethod
    def _own_future_appointment(db: Session, patient: Patient, appointment_id: int) -> Appointment:
        appointment = db.query(Appointment).filter(
            Appointment.id == appointment_id, Appointment.patient_id == patient.id
        ).first()
        if not appointment:
            # Same answer whether it does not exist or is someone else's
            raise HTTPException(404, "Appointment not found")
        if appointment.status in ("Cancelled", "Completed") or appointment.scheduled_time <= clock.now():
            raise HTTPException(409, "Only future appointments can be changed")
        return appointment

    @staticmethod
    def cancel_appointment(db: Session, patient: Patient, appointment_id: int) -> Dict:
        PatientService._own_future_appointment(db, patient, appointment_id)
        queue_service.leave(db, appointment_id)
        updated = appt_crud.cancel_appointment(db, appointment_id)
        return {
            "message": "Appointment cancelled successfully",
            "appointment": PatientService._appointment_view(updated),
        }

    @staticmethod
    def reschedule_appointment(
        db: Session, patient: Patient, appointment_id: int, appointment_date: date, appointment_time: str
    ) -> Dict:
        appointment = PatientService._own_future_appointment(db, patient, appointment_id)
        scheduled = PatientService._slot_time(appointment_date, appointment_time)
        PatientService._check_patient_free(db, patient, appointment_date, exclude_id=appointment.id)
        free = appt_crud.get_available_slots(
            db, appointment.doctor_id, appointment_date, exclude_appointment_id=appointment.id
        )
        if appointment_time not in free:
            raise HTTPException(409, SLOT_TAKEN)
        queue_service.leave(db, appointment_id)
        try:
            updated = appt_crud.reschedule_appointment(db, appointment_id, scheduled)
        except IntegrityError:
            db.rollback()
            raise HTTPException(409, SLOT_TAKEN)
        return {
            "message": "Appointment rescheduled successfully",
            "appointment": PatientService._appointment_view(updated),
        }
