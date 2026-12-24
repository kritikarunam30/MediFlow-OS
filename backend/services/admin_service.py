from fastapi import HTTPException
from sqlalchemy.orm import Session

from crud import department as dept_crud, department_chat as chat_crud, queue as queue_crud
from database.models import QueueEntry
from mock_data.medicine_inventory import MEDICINE_INVENTORY
from services import account_service


class AdminService:
    @staticmethod
    def get_admin_stats(db: Session):
        """Get admin dashboard statistics"""
        total_patients = sum(dept.current_patients for dept in dept_crud.get_all(db))
        queue_entries = queue_crud.get_waiting(db)
        avg_wait = sum(q.wait_time_minutes for q in queue_entries) / len(queue_entries) if queue_entries else 0
        high_congestion_depts = dept_crud.get_high_congestion(db)
        
        return {
            "total_patients_today": total_patients,
            "avg_wait_time_min": int(avg_wait),
            "patients_waiting": len(queue_entries),
            "departments_on_alert": len(high_congestion_depts),
            "signups_waiting": account_service.count_waiting(db),
        }

    @staticmethod
    def get_queue(db: Session):
        """Get all queue entries"""
        queue_entries = queue_crud.get_waiting(db)
        return {"queue": [q.to_dict() for q in queue_entries]}

    @staticmethod
    def get_surge_forecast(days: int = 7):
        """Get surge prediction forecast using Prophet ML"""
        # Imported on first use: Prophet takes seconds to load and few requests need it.
        from ml.surge_model import generate_forecast

        return generate_forecast(days)

    @staticmethod
    def get_live_map(db: Session):
        """Get live department map with congestion data"""
        departments = dept_crud.get_all(db)
        return {"departments": [dept.to_dict() for dept in departments]}

    @staticmethod
    def get_departments(db: Session):
        """Get departments for admin create forms"""
        departments = dept_crud.get_all(db)
        return {
            "departments": [
                {
                    "id": dept.id,
                    "name": dept.name,
                    "patients": dept.current_patients,
                    "congestion": dept.congestion_level,
                }
                for dept in departments
            ]
        }

    @staticmethod
    def mark_queue_entry_done(db: Session, entry_id: int):
        entry = db.get(QueueEntry, entry_id)
        if entry is None:
            raise HTTPException(404, "Queue entry not found")
        entry.status = "Done"
        db.commit()
        return {"message": f"{entry.token_number} marked as done"}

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
