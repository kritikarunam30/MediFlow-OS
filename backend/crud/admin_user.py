"""
CRUD operations for AdminUser model
"""

from sqlalchemy.orm import Session
from database.models import AdminUser


def create(db: Session, username: str, department: str) -> AdminUser:
    """Create a new admin user"""
    admin = AdminUser(username=username, department=department)
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return admin


def get_all(db: Session):
    """Get all admin users"""
    return db.query(AdminUser).all()
