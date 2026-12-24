"""Loads the slow parts in the background once the server is answering.

The AI libraries and the forecast take longer to load than the rest of the app together. Loading
them here means a visitor who wakes a sleeping server waits less, and the first AI question or
forecast is not the one that pays for it.
"""

import logging
import threading
import time

from config import config
from services.gemini import get_gemini
from services.speech_to_text_service import get_speech_service

logger = logging.getLogger(__name__)


def _forecast() -> None:
    from ml.surge_model import get_forecaster

    get_forecaster()


def _load() -> None:
    steps = {"forecast": _forecast}
    if config.is_gemini_configured():
        steps = {"Gemini": get_gemini, **steps}
    if config.is_speech_configured():
        steps["speech-to-text"] = get_speech_service
    for name, load in steps.items():
        started = time.monotonic()
        try:
            load()
        except Exception:
            logger.exception("Could not prepare %s; it is tried again when somebody uses it", name)
        else:
            logger.info("%s ready after %.1f s", name, time.monotonic() - started)


def start() -> None:
    threading.Thread(target=_load, name="warm-up", daemon=True).start()
