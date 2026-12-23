"""Records every Gemini request and stops spending for the day at a set limit."""

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

import clock
from config import config
from database.models import AIUsage
from services.gemini import MODEL, Usage


def spent_today(db: Session) -> float:
    return db.query(func.sum(AIUsage.cost_usd)).filter(AIUsage.day == clock.today()).scalar() or 0.0


def check_budget(db: Session, unlogged: float = 0.0) -> None:
    """Checked before each request, so requests already running can overshoot slightly.

    `unlogged` is what the current request has spent so far."""
    if spent_today(db) + unlogged >= config.ai_daily_budget_usd:
        raise HTTPException(429, "The AI spending limit for today has been reached. Try again tomorrow.")


def record(db: Session, *, kind: str, doctor_id: int, patient_id: int, status: str, usage: Usage, latency_ms: int,
           question: str | None = None, sources: list[str] | None = None) -> None:
    db.add(AIUsage(
        day=clock.today(), kind=kind, doctor_id=doctor_id, patient_id=patient_id, status=status, question=question,
        sources=sources, model=MODEL, input_tokens=usage.input_tokens, output_tokens=usage.output_tokens,
        embedding_tokens=usage.embedding_tokens, cost_usd=usage.cost_usd, latency_ms=latency_ms,
    ))
    db.commit()
