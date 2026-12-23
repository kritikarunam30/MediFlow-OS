"""One prepared follow-up: the steps the assistant took, its draft and what the doctor decided."""

from datetime import datetime

from sqlalchemy import JSON, Column, DateTime, ForeignKey, Integer, String, Text

from database.connection import Base


class FollowUp(Base):
    __tablename__ = "follow_ups"

    id = Column(Integer, primary_key=True)
    patient_id = Column(Integer, ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True)
    # Also the person who approved or discarded it: nobody else can.
    doctor_id = Column(Integer, ForeignKey("doctors.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    status = Column(String(20), nullable=False)  # draft, approved or discarded
    steps = Column(JSON, nullable=False)
    draft = Column(JSON, nullable=False)

    # Filled in only when the doctor approves.
    decided_at = Column(DateTime)
    scheduled_time = Column(DateTime)
    message = Column(Text)
