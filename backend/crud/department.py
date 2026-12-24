"""
CRUD operations for Department model
"""

from typing import List
from sqlalchemy.orm import Session
from database.models.department import Department
from crud.base import CRUDBase


class CRUDDepartment(CRUDBase[Department]):
    """CRUD operations for Department"""

    def get_high_congestion(self, db: Session) -> List[Department]:
        """Get departments with high congestion"""
        return db.query(Department).filter(Department.congestion_level == "High").all()


# Create instance
department = CRUDDepartment(Department)
