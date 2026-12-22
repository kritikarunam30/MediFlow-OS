import pytest

from config import config
from services import speech_to_text_service
from services.speech_to_text_service import SpeechToTextService


def service(monkeypatch, fallback_configured=True):
    monkeypatch.setattr(config, "is_grok_configured", lambda: fallback_configured)
    speech = SpeechToTextService.__new__(SpeechToTextService)
    speech.use_groq = False
    speech.groq_client = object()
    speech._transcribe_with_groq = lambda audio: {"formatted_transcript": "from the fallback"}
    return speech


def test_recording_falls_back_even_if_another_request_switched_first(monkeypatch):
    speech = service(monkeypatch)

    class RejectedIBM:
        def recognize(self, **_):
            speech.use_groq = True  # another doctor's request switched while this one waited
            raise RuntimeError("key rejected")

    speech.speech_to_text = RejectedIBM()
    assert speech.transcribe_audio_stream(b"audio")["formatted_transcript"] == "from the fallback"


def test_failure_without_a_fallback_is_reported(monkeypatch):
    speech = service(monkeypatch, fallback_configured=False)

    class RejectedIBM:
        def recognize(self, **_):
            raise RuntimeError("key rejected")

    speech.speech_to_text = RejectedIBM()
    with pytest.raises(RuntimeError):
        speech.transcribe_audio_stream(b"audio")


def test_rejected_ibm_key_is_found_at_creation(monkeypatch):
    class RejectedKey:
        def __init__(self, key):
            self.token_manager = self

        def get_token(self):
            raise RuntimeError("key rejected")

    monkeypatch.setattr(speech_to_text_service, "IAMAuthenticator", RejectedKey)
    for name, value in {"ibm_api_key": "x", "ibm_url": "https://example.test", "grok_api_key": "", "groq_api_key": "x"}.items():
        monkeypatch.setattr(config, name, value)
    speech = SpeechToTextService()
    assert speech.use_groq
    assert speech.speech_to_text is None
