"""Keeps consultation notes searchable by meaning: validate, split, embed, store.

`sync` compares the notes with what is already indexed, so it only embeds text that
is new or changed, and removes pieces whose note is gone. Running it twice does nothing.
"""

import hashlib
import logging
import re
import threading
from dataclasses import dataclass, field

import numpy as np
from sqlalchemy import Float, bindparam
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database.models import Consultation, NoteChunk
from services.doctor_service import DoctorService
from services.gemini import EMBEDDING_MODEL, EMBEDDING_SIZE, Usage, get_gemini

logger = logging.getLogger(__name__)

MAX_NOTE_LENGTH = 20_000
MAX_CHUNK_LENGTH = 800
BATCH_SIZE = 50  # the free tier allows 100 texts a minute
_HEADING = re.compile(r"(?<![A-Za-z])(SUBJECTIVE|OBJECTIVE|ASSESSMENT|PLAN)\s*:")
_sync_lock = threading.Lock()


@dataclass
class SyncResult:
    embedded: int = 0  # texts sent to Gemini
    reused: int = 0  # rows added with a vector we already had
    unchanged: int = 0
    removed: int = 0
    invalid: int = 0  # notes that failed validation
    pending: int = 0  # pieces that could not be embedded this time
    usage: Usage = field(default_factory=Usage)


def problem_with(note: Consultation) -> str | None:
    """Why a note cannot be indexed, or None if it is fine."""
    if note.patient_id is None or note.consultation_date is None:
        return "no patient or date"
    if not (note.soap_notes or "").strip():
        return "empty note"
    if len(note.soap_notes) > MAX_NOTE_LENGTH:
        return "note too long"
    return None


def _pack(text: str) -> list[str]:
    """Split long text at sentence ends, repeating one sentence so no thought is cut in half."""
    if len(text) <= MAX_CHUNK_LENGTH:
        return [text]
    sentences = []
    for sentence in re.split(r"(?<=[.!?])\s+|\n+", text):
        sentences += [sentence[i:i + MAX_CHUNK_LENGTH] for i in range(0, len(sentence), MAX_CHUNK_LENGTH)]
    pieces, current = [], []
    for sentence in sentences:
        if current and len(" ".join([*current, sentence])) > MAX_CHUNK_LENGTH:
            pieces.append(" ".join(current))
            overlap = current[-1]
            current = [overlap] if len(overlap) + len(sentence) < MAX_CHUNK_LENGTH else []
        current.append(sentence)
    return [*pieces, " ".join(current)]


def split_note(text: str) -> list[tuple[str, str]]:
    """Split a note into (section, text) pieces, following its SOAP headings."""
    parts = _HEADING.split(text)
    sections = [("Note", parts[0])] + [(parts[i].capitalize(), parts[i + 1]) for i in range(1, len(parts), 2)]
    return [(section, piece) for section, body in sections if body.strip() for piece in _pack(body.strip())]


def _document(section: str, text: str) -> str:
    return f"title: {section} | text: {text}"  # the format Google documents for this model


def _hash(section: str, text: str) -> str:
    return hashlib.sha256(f"{EMBEDDING_MODEL}|{EMBEDDING_SIZE}|{_document(section, text)}".encode()).hexdigest()


def saved_vectors(db: Session) -> dict[str, np.ndarray]:
    return {row.content_hash: row.embedding for row in db.query(NoteChunk.content_hash, NoteChunk.embedding)}


def sync(db: Session, patient_id: int | None = None, known: dict | None = None, embed: bool = True) -> SyncResult:
    """Bring the index up to date for one patient, or for everyone.

    `known` holds vectors from elsewhere, keyed by content hash. With `embed=False`
    nothing is sent to Gemini and missing pieces are left for the next run.
    """
    with _sync_lock:
        notes, chunks = db.query(Consultation), db.query(NoteChunk)
        if patient_id is not None:
            notes = notes.filter(Consultation.patient_id == patient_id)
            chunks = chunks.filter(NoteChunk.patient_id == patient_id)

        result = SyncResult()
        stored = {(chunk.consultation_id, chunk.position): chunk for chunk in chunks}
        vectors = {**(known or {}), **{chunk.content_hash: chunk.embedding for chunk in stored.values()}}
        new = []
        for note in notes:
            problem = problem_with(note)
            if problem:
                result.invalid += 1
                logger.warning("Note %s was not indexed: %s", note.id, problem)
                continue
            for position, (section, text) in enumerate(split_note(note.soap_notes)):
                wanted = {
                    "patient_id": note.patient_id, "note_date": note.consultation_date.date(),
                    "content_hash": _hash(section, text),
                }
                chunk = stored.get((note.id, position))
                if chunk and all(getattr(chunk, key) == value for key, value in wanted.items()):
                    del stored[note.id, position]
                    result.unchanged += 1
                else:
                    new.append(NoteChunk(
                        consultation_id=note.id, position=position, section=section, text=text, **wanted
                    ))

        # Ask Gemini before changing any rows, so the database is not locked while we wait.
        missing = {c.content_hash: _document(c.section, c.text) for c in new if c.content_hash not in vectors}
        fresh = set()
        if embed:
            hashes = list(missing)
            for start in range(0, len(hashes), BATCH_SIZE):
                batch = hashes[start:start + BATCH_SIZE]
                try:
                    found, usage = get_gemini().embed([missing[h] for h in batch])
                except Exception as error:
                    logger.warning("Embedding stopped early: %s", type(error).__name__)
                    break
                vectors.update(zip(batch, found, strict=True))
                fresh.update(batch)
                result.usage += usage
        result.embedded = len(fresh)

        # Whatever is left in `stored` belongs to a deleted or changed note.
        result.removed = len(stored)
        for chunk in stored.values():
            db.delete(chunk)
        db.flush()
        for chunk in new:
            if chunk.content_hash not in vectors:
                result.pending += 1
                continue
            chunk.embedding = vectors[chunk.content_hash]
            result.reused += chunk.content_hash not in fresh
            db.add(chunk)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()  # another server process indexed the same notes first
        return result


def search(db: Session, doctor_id: int, patient_id: int, question: str, limit: int = 6):
    """The pieces of this doctor's notes on this patient closest in meaning to the question.

    The permission rule is part of the query, so notes the doctor may not see are never
    read. One patient has few pieces, so comparing them all is exact and fast; an
    approximate vector index would only help when searching across many patients.
    """
    (vector,), usage = get_gemini().embed([f"task: question answering | query: {question}"])
    allowed = db.query(NoteChunk).join(Consultation, Consultation.id == NoteChunk.consultation_id).filter(
        NoteChunk.patient_id == patient_id,
        NoteChunk.consultation_id.in_(
            DoctorService.own_consultations(db, doctor_id, patient_id).with_entities(Consultation.id)
        ),
    )
    vector = np.asarray(vector, dtype=np.float32)
    if db.get_bind().dialect.name == "postgresql":
        distance = NoteChunk.embedding.op("<=>", return_type=Float)(
            bindparam("question", vector, type_=NoteChunk.embedding.type)
        )
        return allowed.order_by(distance, NoteChunk.id).limit(limit).all(), usage

    def distance_to(chunk) -> float:
        a = chunk.embedding
        return 1 - float(a @ vector / (np.linalg.norm(a) * np.linalg.norm(vector)))

    return sorted(allowed, key=lambda chunk: (distance_to(chunk), chunk.id))[:limit], usage


def latest_note(db: Session, doctor_id: int, patient_id: int) -> list[NoteChunk]:
    note = DoctorService.own_consultations(db, doctor_id, patient_id).order_by(
        Consultation.consultation_date.desc(), Consultation.id.desc()
    ).first()
    return db.query(NoteChunk).filter(NoteChunk.consultation_id == note.id).all() if note else []
