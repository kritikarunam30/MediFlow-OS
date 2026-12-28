"""
Queue model for MediFlow OS
"""

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship
from datetime import datetime

import clock
from database.connection import Base


class QueueEntry(Base):
    """
    Somebody who has checked in for a visit and is waiting for the doctor
    """
    __tablename__ = "queue_entries"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False, index=True)
    department_id = Column(Integer, ForeignKey("departments.id"), nullable=False, index=True)
    # Unique, so two people at the front desk cannot check in the same visit twice.
    appointment_id = Column(Integer, ForeignKey("appointments.id", ondelete="CASCADE"), unique=True, index=True)
    token_number = Column(String, unique=True, nullable=False, index=True)
    # Waiting, Done (the front desk said so) or Seen (the doctor completed the visit)
    status = Column(String, default="Waiting")
    priority = Column(Integer, default=0)  # Higher number = higher priority
    joined_at = Column(DateTime, default=clock.now, index=True)  # hospital time, like the visits
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    patient = relationship("Patient", back_populates="queue_entries")
    department = relationship("Department", back_populates="queue_entries")
    appointment = relationship("Appointment")

    def __repr__(self):
        return f"<QueueEntry(id={self.id}, token='{self.token_number}', patient='{self.patient.name if self.patient else None}', status='{self.status}')>"
