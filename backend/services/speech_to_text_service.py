"""Turns recorded speech into text with Whisper, hosted by Groq."""

import io
import logging
import threading

from config import config

logger = logging.getLogger(__name__)

MODEL = "whisper-large-v3"
MAX_AUDIO_BYTES = 10 * 1024 * 1024
TIMEOUT_SECONDS = 30


class SpeechToTextService:
    def __init__(self):
        from openai import OpenAI  # slow to load, so not at start-up

        if config.grok_api_key:
            key, url = config.grok_api_key, "https://api.x.ai/v1"
        elif config.groq_api_key:
            key, url = config.groq_api_key, "https://api.groq.com/openai/v1"
        else:
            raise ValueError("No speech-to-text key is configured")
        self._client = OpenAI(api_key=key, base_url=url, timeout=TIMEOUT_SECONDS, max_retries=1)

    def transcribe_file(self, path: str) -> str:
        with open(path, "rb") as audio:
            return self._transcribe(audio)

    def transcribe_recording(self, audio: bytes) -> str:
        """Transcribe a WebM recording made in the browser."""
        file = io.BytesIO(audio)
        file.name = "audio.webm"  # the provider reads the format from the name
        return self._transcribe(file)

    def _transcribe(self, file) -> str:
        result = self._client.audio.transcriptions.create(model=MODEL, file=file)
        return (result.text or "").strip()


_service = None
_creation_lock = threading.Lock()


def get_speech_service() -> SpeechToTextService:
    global _service
    with _creation_lock:
        if _service is None:
            _service = SpeechToTextService()
        return _service
