"""
CRUD operations for Patient model
"""

from typing import Optional
from sqlalchemy.orm import Session
from database.models.patient import Patient
from crud.base import CRUDBase


class CRUDPatient(CRUDBase[Patient]):
    """CRUD operations for Patient"""

    def get_by_phone(self, db: Session, phone: str) -> Optional[Patient]:
        """Get patient by phone"""
        return db.query(Patient).filter(Patient.phone == phone).first()


# Create instance
patient = CRUDPatient(Patient)
