"""
WhatsApp router for MediFlow OS
Handles incoming WhatsApp messages and webhook endpoints
"""

import logging
import re
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import ValidationError
from sqlalchemy.orm import Session
from twilio.request_validator import RequestValidator

from config import config
from crud.appointment import appointment as appointment_crud
from crud.doctor import doctor as doctor_crud
from crud.patient import patient as patient_crud
from database.connection import get_db
from schemas import BookAppointment
from services.patient_service import PatientService
from services.whatsapp_service import whatsapp_service

logger = logging.getLogger(__name__)

router = APIRouter()


def parse_phone_number(phone: str) -> str:
    """
    Parse and normalize phone number from WhatsApp format
    
    Args:
        phone: Phone number in format like 'whatsapp:+919876543210'
        
    Returns:
        Normalized phone number with country code
    """
    # Remove 'whatsapp:' prefix if present
    phone = phone.replace("whatsapp:", "").strip()
    
    # Ensure it starts with +
    if not phone.startswith("+"):
        phone = "+" + phone
    
    return phone


def parse_appointment_request(message: str) -> Optional[dict]:
    """
    Parse appointment booking request from message
    
    Expected format: BOOK <Doctor Name> <Date> <Time>
    Example: BOOK Dr. Smith 2026-05-20 10:00
    
    Returns:
        Dict with doctor_name, date, time if valid, None otherwise
    """
    # Pattern: BOOK <doctor name> <YYYY-MM-DD> <HH:MM>
    pattern = r"BOOK\s+(.+?)\s+(\d{4}-\d{2}-\d{2})\s+(\d{1,2}:\d{2})"
    match = re.search(pattern, message, re.IGNORECASE)
    
    if match:
        return {
            "doctor_name": match.group(1).strip(),
            "date": match.group(2),
            "time": match.group(3)
        }
    return None


def parse_cancel_request(message: str) -> Optional[int]:
    """
    Parse appointment cancellation request
    
    Expected format: CANCEL <appointment_id>
    Example: CANCEL 123
    
    Returns:
        Appointment ID if valid, None otherwise
    """
    pattern = r"CANCEL\s+(\d+)"
    match = re.search(pattern, message, re.IGNORECASE)
    
    if match:
        return int(match.group(1))
    return None


@router.post("/webhook")
async def whatsapp_webhook(request: Request, db: Session = Depends(get_db)):
    """
    Webhook endpoint for receiving incoming WhatsApp messages from Twilio
    
    Twilio sends POST requests with form data containing:
    - From: Sender's WhatsApp number
    - To: Your WhatsApp business number
    - Body: Message content
    """
    form_data = await request.form()
    # Without this check anyone could pretend to be a patient by sending their number.
    url = config.whatsapp_webhook_url or str(request.url)
    signature = request.headers.get("X-Twilio-Signature", "")
    if not config.twilio_auth_token or not RequestValidator(config.twilio_auth_token).validate(
        url, dict(form_data), signature
    ):
        raise HTTPException(403, "Invalid signature")

    try:
        from_number = form_data.get("From", "")
        message_body = form_data.get("Body", "").strip()
        
        logger.info("Received a WhatsApp message")
        
        # Parse phone number
        patient_phone = parse_phone_number(from_number)
        
        # Find patient by phone number
        patient = patient_crud.get_by_phone(db, patient_phone)
        
        if not patient:
            # Patient not registered
            response_message = """🏥 *Welcome to MediFlow OS!*

You are not registered in our system. Please visit our hospital or website to register first.

Once registered, you can:
📅 Book appointments via WhatsApp
💊 Receive prescriptions
📝 Get consultation summaries

Thank you! 🙏"""
            whatsapp_service.send_message(from_number, response_message)
            return Response(content="", status_code=200)
        
        # Process different types of messages
        message_upper = message_body.upper()
        
        # Help command
        if message_upper == "HELP":
            help_message = f"""🏥 *MediFlow OS - Help*

Hello {patient.name}!

*Available Commands:*

📅 *Book Appointment:*
BOOK <Doctor Name> <Date> <Time>
Example: BOOK Dr. Smith 2026-05-20 10:00

❌ *Cancel Appointment:*
CANCEL <Appointment ID>
Example: CANCEL 123

📋 *List Doctors:*
DOCTORS

📆 *My Appointments:*
APPOINTMENTS

Need more help? Call us at the hospital.

Thank you! 🙏"""
            whatsapp_service.send_message(from_number, help_message)
        
        # List doctors
        elif message_upper == "DOCTORS":
            doctors = doctor_crud.get_available(db)
            if doctors:
                doctors_message = """👨‍⚕️ *Available Doctors*

"""
                for doc in doctors:
                    doctors_message += f"• Dr. {doc.name}"
                    if doc.specialization:
                        doctors_message += f" - {doc.specialization}"
                    doctors_message += "\n"
                
                doctors_message += """\nTo book an appointment:
BOOK <Doctor Name> <Date> <Time>
Example: BOOK Dr. Smith 2026-05-20 10:00"""
                
                whatsapp_service.send_message(from_number, doctors_message)
            else:
                whatsapp_service.send_message(from_number, "No doctors available at the moment. Please try again later.")
        
        # List appointments
        elif message_upper == "APPOINTMENTS":
            appointments = appointment_crud.get_by_patient(db, patient.id)
            if appointments:
                appt_message = """📅 *Your Appointments*

"""
                for appt in appointments[:5]:  # Show last 5 appointments
                    status_emoji = "✅" if appt.status == "Completed" else "📅" if appt.status == "Scheduled" else "⏳"
                    appt_message += f"{status_emoji} *ID #{appt.id}*\n"
                    appt_message += f"   Doctor: Dr. {appt.doctor.name if appt.doctor else 'N/A'}\n"
                    appt_message += f"   Time: {appt.scheduled_time.strftime('%Y-%m-%d %H:%M') if appt.scheduled_time else 'N/A'}\n"
                    appt_message += f"   Status: {appt.status}\n\n"
                
                appt_message += "To cancel: CANCEL <ID>"
                whatsapp_service.send_message(from_number, appt_message)
            else:
                whatsapp_service.send_message(from_number, "You have no appointments. Book one with: BOOK <Doctor> <Date> <Time>")
        
        # Book appointment
        elif message_upper.startswith("BOOK"):
            booking_data = parse_appointment_request(message_body)
            
            if not booking_data:
                whatsapp_service.send_message(
                    from_number,
                    "❌ Invalid format. Use: BOOK <Doctor Name> <Date> <Time>\nExample: BOOK Dr. Smith 2026-05-20 10:00"
                )
            else:
                # Find doctor
                doctor = doctor_crud.get_by_name(db, booking_data["doctor_name"])
                
                if not doctor:
                    whatsapp_service.send_message(
                        from_number,
                        f"❌ Doctor '{booking_data['doctor_name']}' not found. Reply DOCTORS to see available doctors."
                    )
                else:
                    try:
                        request_data = BookAppointment(
                            doctor_id=doctor.id,
                            appointment_date=date.fromisoformat(booking_data["date"]),
                            appointment_time=booking_data["time"].zfill(5),
                            complaint="Booked via WhatsApp",
                        )
                        # Same rules as the website, including the double-booking guard
                        booked = PatientService.book_appointment(
                            db, patient, doctor.id, request_data.appointment_date,
                            request_data.appointment_time, request_data.complaint,
                        )["appointment"]
                        whatsapp_service.send_appointment_confirmation(
                            patient_phone=from_number,
                            patient_name=patient.name,
                            doctor_name=doctor.name,
                            appointment_time=f"{booked['date']} {booked['time']}",
                            appointment_id=booked["id"],
                        )
                    except HTTPException as error:
                        whatsapp_service.send_message(from_number, f"❌ {error.detail}")
                    except (ValueError, ValidationError):
                        whatsapp_service.send_message(
                            from_number,
                            "❌ Invalid date/time format. Use: YYYY-MM-DD HH:MM\nExample: 2026-05-20 10:00"
                        )
        
        # Cancel appointment
        elif message_upper.startswith("CANCEL"):
            appointment_id = parse_cancel_request(message_body)
            
            if not appointment_id:
                whatsapp_service.send_message(
                    from_number,
                    "❌ Invalid format. Use: CANCEL <Appointment ID>\nExample: CANCEL 123"
                )
            else:
                try:
                    PatientService.cancel_appointment(db, patient, appointment_id)
                except HTTPException as error:
                    whatsapp_service.send_message(from_number, f"❌ {error.detail}")
                else:
                    appt = appointment_crud.get(db, appointment_id)
                    cancel_message = f"""✅ *Appointment Cancelled*

Appointment #{appointment_id} has been cancelled successfully.

Doctor: Dr. {appt.doctor.name if appt.doctor else 'N/A'}
Time: {appt.scheduled_time.strftime('%Y-%m-%d %H:%M') if appt.scheduled_time else 'N/A'}

You can book a new appointment anytime! 🙏"""
                    
                    whatsapp_service.send_message(from_number, cancel_message)
        
        # Unknown command
        else:
            whatsapp_service.send_message(
                from_number,
                f"Hello {patient.name}! I didn't understand that command. Reply HELP to see available commands."
            )
        
        # Return empty 200 response to Twilio
        return Response(content="", status_code=200)
    
    except Exception as e:
        logger.error(f"Error processing WhatsApp webhook: {e}")
        return Response(content="", status_code=200)


@router.get("/webhook")
async def whatsapp_webhook_verify(request: Request):
    """
    Webhook verification endpoint for Twilio
    This is called by Twilio to verify the webhook URL
    """
    return Response(content="Webhook verified", status_code=200)
