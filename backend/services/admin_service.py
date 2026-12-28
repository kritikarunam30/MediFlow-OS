from sqlalchemy.orm import Session

from crud import department as dept_crud, department_chat as chat_crud
from mock_data.medicine_inventory import MEDICINE_INVENTORY
from services import account_service, queue_service


class AdminService:
    @staticmethod
    def get_admin_stats(db: Session):
        """Get admin dashboard statistics"""
        return {**queue_service.stats(db), "signups_waiting": account_service.count_waiting(db)}

    @staticmethod
    def get_surge_forecast(days: int = 7):
        """Get surge prediction forecast using Prophet ML"""
        # Imported on first use: Prophet takes seconds to load and few requests need it.
        from ml.surge_model import generate_forecast

        return generate_forecast(days)

    @staticmethod
    def get_departments(db: Session):
        """Get departments for admin create forms"""
        return {"departments": [{"id": dept.id, "name": dept.name} for dept in dept_crud.get_all(db)]}

    @staticmethod
    def get_medicine_inventory():
        """Return pharmacy inventory mock data"""
        return {"inventory": MEDICINE_INVENTORY}

    @staticmethod
    def get_all_chat_messages(db: Session, limit: int = 100):
        """Get all chat messages across all departments"""
        messages = chat_crud.get_all(db, limit)
        # Reverse to show oldest first
        messages.reverse()
        return {"messages": [msg.to_dict() for msg in messages]}

    @staticmethod
    def send_chat_message(db: Session, department: str, sender_username: str, message_text: str):
        """Send a new chat message"""
        message = chat_crud.create_message(db, department, sender_username, message_text)
        return {
            "success": True,
            "message": message.to_dict()
        }
