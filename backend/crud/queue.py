"""
CRUD operations for Queue model
"""

from typing import List
from sqlalchemy.orm import Session
from database.models.queue import QueueEntry
from crud.base import CRUDBase


class CRUDQueue(CRUDBase[QueueEntry]):
    """CRUD operations for Queue"""

    def get_waiting(self, db: Session) -> List[QueueEntry]:
        """Get all waiting queue entries"""
        return db.query(QueueEntry).filter(
            QueueEntry.status == "Waiting"
        ).order_by(QueueEntry.priority.desc(), QueueEntry.joined_at).all()


# Create instance
queue = CRUDQueue(QueueEntry)
