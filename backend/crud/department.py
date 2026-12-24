"""
CRUD operations for Department model
"""

from typing import List, Optional
from sqlalchemy.orm import Session
from database.models.department import Department
from crud.base import CRUDBase


class CRUDDepartment(CRUDBase[Department]):
    """CRUD operations for Department"""
    
    def get_by_name(self, db: Session, name: str) -> Optional[Department]:
        """Get department by name"""
        return db.query(Department).filter(Department.name == name).first()
    
    def get_high_congestion(self, db: Session) -> List[Department]:
        """Get departments with high congestion"""
        return db.query(Department).filter(Department.congestion_level == "High").all()


# Create instance
department = CRUDDepartment(Department)
