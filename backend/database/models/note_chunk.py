"""A searchable piece of a consultation note, with its embedding."""

from sqlalchemy import Column, Date, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from database.connection import Base
from database.vector_type import Embedding


class NoteChunk(Base):
    __tablename__ = "note_chunks"
    __table_args__ = (UniqueConstraint("consultation_id", "position", name="uq_note_chunk_position"),)

    id = Column(Integer, primary_key=True)
    patient_id = Column(Integer, ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True)
    consultation_id = Column(Integer, ForeignKey("consultations.id", ondelete="CASCADE"), nullable=False)
    note_date = Column(Date, nullable=False)
    position = Column(Integer, nullable=False)
    section = Column(String(20), nullable=False)
    text = Column(Text, nullable=False)
    # Hash of the embedding model, section and text: unchanged text keeps its vector.
    content_hash = Column(String(64), nullable=False, index=True)
    embedding = Column(Embedding(768), nullable=False)

    consultation = relationship("Consultation")
