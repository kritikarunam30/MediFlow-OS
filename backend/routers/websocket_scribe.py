"""Records a consultation over a WebSocket and transcribes it when recording stops.

Protocol: the first message must be {"token": "..."}; then binary audio; then
{"command": "stop"}. The token is a message rather than part of the URL because
URLs end up in server logs.
"""

import asyncio
import json
import logging

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from starlette.concurrency import run_in_threadpool

import rate_limit
from config import config
from database.connection import SessionLocal
from security import account_from_token
from services.speech_to_text_service import MAX_AUDIO_BYTES, get_speech_service

logger = logging.getLogger(__name__)
router = APIRouter()


def _authorise(message: str) -> None:
    """Check the doctor's token and count the request against the AI limits."""
    try:
        token = json.loads(message)["token"]
    except (ValueError, KeyError, TypeError):
        raise HTTPException(401, "Please sign in again")
    with SessionLocal() as db:
        account = account_from_token(db, str(token))
        if account.role != "doctor":
            raise HTTPException(403, "Doctor access required")
        rate_limit.count_ai_request(account)


@router.websocket("/ws/scribe")
async def websocket_scribe_endpoint(websocket: WebSocket):
    await websocket.accept()

    async def fail(message: str, code: int = 1008) -> None:
        await websocket.send_json({"type": "error", "message": message})
        await websocket.close(code)

    try:
        try:
            first = await asyncio.wait_for(websocket.receive_text(), timeout=10)
            await run_in_threadpool(_authorise, first)
        except HTTPException as error:
            return await fail(str(error.detail))
        except (asyncio.TimeoutError, KeyError):
            return await fail("Please sign in again")

        if not config.is_speech_configured():
            return await fail("Audio transcription is not set up. Type the transcript instead.", 1011)
        await websocket.send_json({"type": "ready"})

        audio = bytearray()
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                return
            if message.get("bytes"):
                audio.extend(message["bytes"])
                if len(audio) > MAX_AUDIO_BYTES:
                    return await fail("The recording is too long (10 MB limit)", 1009)
            elif message.get("text"):
                if json.loads(message["text"]).get("command") == "stop":
                    break

        # Transcription blocks, so keep it off the event loop that serves everyone else.
        result = await run_in_threadpool(
            lambda: get_speech_service().transcribe_audio_stream(bytes(audio), content_type="audio/webm")
        ) if audio else {}
        transcript = (result.get("formatted_transcript") or "").strip()
        if not transcript:
            return await fail("No speech could be transcribed. Try again or type the transcript.", 1011)
        await websocket.send_json({"type": "transcript_final", "transcript": transcript})
        await websocket.close()
    except WebSocketDisconnect:
        return
    except Exception:
        logger.exception("Scribe WebSocket failed")
        try:
            await fail("Transcription failed. Try again or type the transcript.", 1011)
        except RuntimeError:
            pass  # the browser has already gone
