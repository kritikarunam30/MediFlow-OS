"""Login accounts. One account belongs to exactly one doctor, patient or admin."""

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, ForeignKey, Integer, String, false
from sqlalchemy.orm import relationship

from database.connection import Base


class Account(Base):
    __tablename__ = "accounts"
    __table_args__ = (
        CheckConstraint(
            "(role = 'doctor' AND doctor_id IS NOT NULL AND patient_id IS NULL AND admin_id IS NULL)"
            " OR (role = 'patient' AND patient_id IS NOT NULL AND doctor_id IS NULL AND admin_id IS NULL)"
            " OR (role = 'admin' AND admin_id IS NOT NULL AND doctor_id IS NULL AND patient_id IS NULL)",
            name="ck_account_role_owner",
        ),
    )

    id = Column(Integer, primary_key=True)
    username = Column(String(120), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False)
    is_active = Column(Boolean, nullable=False, default=True)
    # Somebody signed up and no admin has decided yet. Such an account is also inactive.
    awaiting_approval = Column(Boolean, nullable=False, default=False, server_default=false())
    doctor_id = Column(Integer, ForeignKey("doctors.id"), unique=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), unique=True)
    admin_id = Column(Integer, ForeignKey("admin_users.id"), unique=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    doctor = relationship("Doctor")
    patient = relationship("Patient")
    admin = relationship("AdminUser")
