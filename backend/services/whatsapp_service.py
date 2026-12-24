"""
WhatsApp service for MediFlow OS using Twilio
Handles sending messages and managing WhatsApp interactions
"""

from typing import Optional, Dict, Any
from twilio.rest import Client
from twilio.base.exceptions import TwilioRestException
from config import config
import logging

logger = logging.getLogger(__name__)


class WhatsAppService:
    """Service for managing WhatsApp communications via Twilio"""
    
    def __init__(self):
        """Initialize Twilio client"""
        if not config.is_twilio_configured():
            logger.warning("Twilio WhatsApp is not configured. WhatsApp features will be disabled.")
            self.client = None
            self.whatsapp_number = None
        else:
            self.client = Client(config.twilio_account_sid, config.twilio_auth_token)
            self.whatsapp_number = config.twilio_whatsapp_number
    
    def is_available(self) -> bool:
        """Check if WhatsApp service is available"""
        return self.client is not None
    
    def send_message(self, to_number: str, message: str) -> Optional[Dict[str, Any]]:
        """
        Send a WhatsApp message to a patient
        
        Args:
            to_number: Patient's phone number (with country code, e.g., +919876543210)
            message: Message content to send
            
        Returns:
            Dict with message details if successful, None otherwise
        """
        if not self.is_available():
            logger.error("WhatsApp service is not available")
            return None
        
        try:
            # Ensure phone number has whatsapp: prefix
            if not to_number.startswith("whatsapp:"):
                to_number = f"whatsapp:{to_number}"
            
            # Ensure from number has whatsapp: prefix
            from_number = self.whatsapp_number
            if not from_number.startswith("whatsapp:"):
                from_number = f"whatsapp:{from_number}"
            
            message_obj = self.client.messages.create(
                body=message,
                from_=from_number,
                to=to_number
            )
            
            logger.info(f"WhatsApp message sent successfully. SID: {message_obj.sid}")
            return {
                "sid": message_obj.sid,
                "status": message_obj.status,
                "to": to_number,
                "from": from_number
            }
        
        except TwilioRestException as e:
            logger.error(f"Twilio error sending WhatsApp message: {e}")
            return None
        except Exception as e:
            logger.error(f"Error sending WhatsApp message: {e}")
            return None
    
    def send_appointment_confirmation(
        self,
        patient_phone: str,
        patient_name: str,
        doctor_name: str,
        appointment_time: str,
        appointment_id: int
    ) -> Optional[Dict[str, Any]]:
        """
        Send appointment confirmation message
        
        Args:
            patient_phone: Patient's phone number
            patient_name: Patient's name
            doctor_name: Doctor's name
            appointment_time: Formatted appointment time
            appointment_id: Appointment ID
            
        Returns:
            Dict with message details if successful, None otherwise
        """
        message = f"""🏥 *MediFlow OS - Appointment Confirmed*

Hello {patient_name}!

Your appointment has been successfully booked:

👨‍⚕️ Doctor: Dr. {doctor_name}
📅 Date & Time: {appointment_time}
🔢 Appointment ID: #{appointment_id}

Please arrive 10 minutes early for registration.

Reply with "CANCEL {appointment_id}" to cancel this appointment.

Thank you for choosing MediFlow OS! 🙏"""
        
        return self.send_message(patient_phone, message)


# Create global instance
whatsapp_service = WhatsAppService()
