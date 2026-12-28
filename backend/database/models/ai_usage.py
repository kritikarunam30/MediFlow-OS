"""One row per AI request: what it was for, what it used and what it cost."""

from datetime import datetime

from sqlalchemy import JSON, Column, Date, DateTime, Float, Integer, String, Text

from database.connection import Base


class AIUsage(Base):
    __tablename__ = "ai_usage"

    id = Column(Integer, primary_key=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    day = Column(Date, nullable=False, index=True)  # hospital-local, for the daily spending cap
    kind = Column(String(20), nullable=False)  # scribe, question or follow_up
    # Plain numbers, not foreign keys: the log and the cap must survive restoring the sample data.
    doctor_id = Column(Integer, nullable=False)
    patient_id = Column(Integer, nullable=False)
    question = Column(Text)
    status = Column(String(20), nullable=False)
    sources = Column(JSON)
    model = Column(String(60), nullable=False)
    input_tokens = Column(Integer, nullable=False)
    output_tokens = Column(Integer, nullable=False)
    embedding_tokens = Column(Integer, nullable=False)
    cost_usd = Column(Float, nullable=False)
    latency_ms = Column(Integer, nullable=False)
