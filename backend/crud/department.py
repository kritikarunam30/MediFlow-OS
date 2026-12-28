"""
CRUD operations for Department model
"""

from database.models.department import Department
from crud.base import CRUDBase


class CRUDDepartment(CRUDBase[Department]):
    """CRUD operations for Department"""


# Create instance
department = CRUDDepartment(Department)
