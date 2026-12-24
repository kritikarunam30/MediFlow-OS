"""What happens to every request before and after its endpoint: a size limit, a log line with
an ID, and a readable answer when something breaks.

Written for ASGI directly, because Starlette's simpler middleware base class holds back
streamed answers, and the follow-up agent sends its steps one by one.
"""

import logging
import time
from contextvars import ContextVar
from uuid import uuid4

from fastapi import HTTPException
from fastapi.responses import JSONResponse

logger = logging.getLogger("requests")
_request_id: ContextVar[str] = ContextVar("request_id", default="-")

MEGABYTE = 1024 * 1024
# The longest consultation note with its transcript is far below this.
BODY_LIMIT = MEGABYTE
# A 10 MB recording and the form around it. The endpoint checks the recording itself.
UPLOAD_LIMITS = {"/api/doctor/scribe/audio": 11 * MEGABYTE}


class _AddRequestId(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = _request_id.get()
        return True


def configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.addFilter(_AddRequestId())
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s [%(request_id)s] %(name)s: %(message)s"))
    logging.basicConfig(level=logging.INFO, handlers=[handler], force=True)
    logging.getLogger("httpx").setLevel(logging.WARNING)  # one line per call to Google is noise


class BodyLimit:
    """Refuse oversized requests before reading them into memory, whoever sends them."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        limit = UPLOAD_LIMITS.get(scope["path"], BODY_LIMIT)
        message = f"This request is too large. The limit is {limit // MEGABYTE} MB."
        declared = dict(scope["headers"]).get(b"content-length", b"")
        if declared.isdigit() and int(declared) > limit:
            return await JSONResponse({"detail": message}, 413)(scope, receive, send)

        received = 0

        async def counted_receive():
            # The size may be missing or wrong, so count what really arrives.
            nonlocal received
            part = await receive()
            received += len(part.get("body", b""))
            if received > limit:
                raise HTTPException(413, message)
            return part

        await self.app(scope, counted_receive, send)


class RequestLog:
    """One log line per request, and an ID that connects it to an error the user can report."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        # The host asks /live every few seconds. Logging that would bury everything else.
        if scope["type"] != "http" or scope["path"] == "/live":
            return await self.app(scope, receive, send)

        request_id = uuid4().hex[:8]
        token = _request_id.set(request_id)
        started, status = time.monotonic(), None

        async def noted_send(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                message = {**message, "headers": [*message["headers"], (b"x-request-id", request_id.encode())]}
            await send(message)

        try:
            await self.app(scope, receive, noted_send)
        except Exception:
            logger.exception("Unexpected error in %s %s", scope["method"], scope["path"])
            if status is not None:
                raise  # part of the answer is already on its way, so only cutting it off is honest
            detail = f"Something went wrong on our side. Please try again. Reference: {request_id}"
            await JSONResponse({"detail": detail}, 500)(scope, receive, noted_send)
        finally:
            # No query string and no address: neither is needed, and both can be personal.
            logger.info("%s %s %s %.0f ms", scope["method"], scope["path"], status,
                        (time.monotonic() - started) * 1000)
            _request_id.reset(token)
