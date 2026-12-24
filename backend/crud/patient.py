"""
CRUD operations for Patient model
"""

from typing import Optional
from sqlalchemy.orm import Session
from database.models import Account, Patient
from crud.base import CRUDBase


class CRUDPatient(CRUDBase[Patient]):
    """CRUD operations for Patient"""

    def get_by_phone(self, db: Session, phone: str) -> Optional[Patient]:
        """Get patient by phone, except one who signed up and is not approved yet"""
        waiting = db.query(Account.patient_id).filter(Account.awaiting_approval.is_(True), Account.patient_id.isnot(None))
        return db.query(Patient).filter(Patient.phone == phone, Patient.id.notin_(waiting)).first()


# Create instance
patient = CRUDPatient(Patient)
