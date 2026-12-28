"""One line for each time a doctor opened, used or was refused a patient's record."""

from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String

from database.connection import Base


class AccessLog(Base):
    __tablename__ = "access_log"

    id = Column(Integer, primary_key=True)
    at = Column(DateTime, default=datetime.utcnow, nullable=False, index=True)
    # The names are copied, so a line still says who it was after an account is gone.
    doctor_id = Column(Integer, ForeignKey("doctors.id", ondelete="SET NULL"), index=True)
    doctor_name = Column(String, nullable=False)
    patient_id = Column(Integer, ForeignKey("patients.id", ondelete="SET NULL"), index=True)
    patient_name = Column(String, nullable=False)
    action = Column(String(80), nullable=False)
    allowed = Column(Boolean, nullable=False, default=True)
