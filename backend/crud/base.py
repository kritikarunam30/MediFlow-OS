"""
Base CRUD operations for MediFlow OS
"""

from typing import Any, Generic, List, Optional, Type, TypeVar
from sqlalchemy.orm import Session
from database.connection import Base

ModelType = TypeVar("ModelType", bound=Base)


class CRUDBase(Generic[ModelType]):
    """
    Base class for CRUD operations
    """

    def __init__(self, model: Type[ModelType]):
        """
        Initialize CRUD object with a specific model

        Args:
            model: SQLAlchemy model class
        """
        self.model = model

    def get(self, db: Session, id: Any) -> Optional[ModelType]:
        """
        Get a single record by ID

        Args:
            db: Database session
            id: Record ID

        Returns:
            Model instance or None
        """
        return db.query(self.model).filter(self.model.id == id).first()

    def get_all(self, db: Session) -> List[ModelType]:
        """
        Get all records

        Args:
            db: Database session

        Returns:
            List of all model instances
        """
        return db.query(self.model).all()
