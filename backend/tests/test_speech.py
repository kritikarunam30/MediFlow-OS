from types import SimpleNamespace

import pytest

from config import config
from services import speech_to_text_service
from services.speech_to_text_service import SpeechToTextService


def test_a_key_is_required(monkeypatch):
    monkeypatch.setattr(config, "groq_api_key", "")
    monkeypatch.setattr(config, "grok_api_key", "")
    assert not config.is_speech_configured()
    with pytest.raises(ValueError):
        SpeechToTextService()


def test_recording_is_sent_as_webm_with_a_timeout(monkeypatch):
    options, sent = {}, {}

    def create(model, file):
        sent.update(model=model, name=file.name, audio=file.read())
        return SimpleNamespace(text="  a dry cough  ")

    def client(**kwargs):
        options.update(kwargs)
        return SimpleNamespace(audio=SimpleNamespace(transcriptions=SimpleNamespace(create=create)))

    monkeypatch.setattr(config, "groq_api_key", "fake")
    monkeypatch.setattr(speech_to_text_service, "OpenAI", client)
    assert SpeechToTextService().transcribe_recording(b"audio") == "a dry cough"
    assert sent == {"model": "whisper-large-v3", "name": "audio.webm", "audio": b"audio"}
    assert "groq.com" in options["base_url"] and options["timeout"] <= 30
