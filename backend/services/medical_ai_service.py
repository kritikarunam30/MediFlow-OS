"""Drafts consultation notes from a transcript with Google Gemini."""

import json
import logging
import re
import threading
import time
from collections import OrderedDict
from typing import Dict, List, Optional

from google import genai
from google.genai import types

from config import config

logger = logging.getLogger(__name__)

MODEL = "gemini-2.5-flash-lite"


def extract_prescribed_medications(transcript: str) -> List[Dict]:
    """Find medicines listed line by line, e.g. "1. Paracetamol 500 mg - twice daily for 3 days".

    Plain text matching: it copies what was written and never suggests a medicine.
    """
    medications = []

    normalized_transcript = transcript.replace("\u2019", "'").replace("\u2013", "-").replace("\u2014", "-")
    lines = [line.strip() for line in normalized_transcript.splitlines() if line.strip()]

    prescription_lines: List[str] = []
    in_prescription_section = False
    for line in lines:
        clean_line = line.strip()
        lower_line = clean_line.lower()

        if re.search(r"\b(?:i['\"]?m|i am|im)\s+prescribing\b", lower_line):
            in_prescription_section = True
            continue

        if in_prescription_section:
            if re.match(r"^(doctor|patient)\s*:", clean_line, re.I):
                break
            prescription_lines.append(clean_line)

    if not prescription_lines:
        dose_form = r"\b(tablet|tab|capsule|cap|syrup|injection|cream|ointment|lozenge|drops|mg|ml)\b"
        prescription_lines = [
            line for line in lines
            if re.search(dose_form, line, re.I) and not re.match(r"^(doctor|patient)\s*:", line, re.I)
        ]

    medication_pattern = re.compile(
        r"^(?:\d+\.\s*)?(?P<name>[A-Za-z][A-Za-z0-9\s\-]{1,80}?)(?:\s+(?P<dosage>\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|units?)\b))?\s*(?:tablet|tab|capsule|cap|syrup|cream|ointment|lozenge|drops|injection)?\s*[-:]\s*(?P<instructions>.+)$",
        re.I,
    )
    frequency_pattern = re.compile(
        r"(?P<frequency>.+?)\s+for\s+(?P<duration>\d+\s+(?:days?|weeks?|months?))",
        re.I,
    )
    simple_duration_pattern = re.compile(r"\bfor\s+(?P<duration>\d+\s+(?:days?|weeks?|months?))", re.I)

    seen = set()
    for line in prescription_lines:
        match = medication_pattern.search(line)
        if not match:
            continue

        name = match.group("name").strip()
        dosage = (match.group("dosage") or "").strip()
        instructions = (match.group("instructions") or "").strip()
        frequency = ""
        duration = ""

        dur_match = frequency_pattern.search(instructions)
        if dur_match:
            frequency = dur_match.group("frequency").strip().rstrip(".")
            duration = dur_match.group("duration").strip()
        else:
            dur_match = simple_duration_pattern.search(instructions)
            if dur_match:
                duration = dur_match.group("duration").strip()
                frequency = instructions.replace(dur_match.group(0), "").strip().rstrip(".")
            else:
                frequency = instructions

        if not name:
            continue

        key = (name.lower(), dosage.lower(), frequency.lower(), duration.lower())
        if key in seen:
            continue
        seen.add(key)

        medications.append(
            {
                "name": name.title(),
                "dosage": dosage,
                "frequency": frequency,
                "duration": duration,
                "instructions": instructions or frequency,
            }
        )

    return medications


def draft_without_ai(transcript: str) -> Dict:
    """An honest blank form for when AI is unavailable: no guessed symptoms or diagnoses."""
    return {
        "notes": "SUBJECTIVE:\n\nOBJECTIVE:\n\nASSESSMENT:\n\nPLAN:\n",
        "medications": extract_prescribed_medications(transcript),
        "entities": {},
        "quality_analysis": None,
    }


class MedicalAIService:
    CACHE_SIZE = 50

    def __init__(self):
        self._clients = [genai.Client(api_key=key) for key in config.get_gemini_api_keys()]
        self._paused_until = [0.0] * len(self._clients)
        self._cache: OrderedDict = OrderedDict()
        self._lock = threading.Lock()

    def _generate(self, prompt: str) -> str:
        """Try each key in turn, pausing any key that has run out of quota."""
        last_error: Exception = RuntimeError("All Gemini keys are paused after hitting their quota")
        for index, client in enumerate(self._clients):
            if time.time() < self._paused_until[index]:
                continue
            try:
                response = client.models.generate_content(
                    model=MODEL,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        temperature=0.2,
                        max_output_tokens=4096,
                        response_mime_type="application/json",
                        http_options=types.HttpOptions(timeout=30_000),
                    ),
                )
                return response.text or ""
            except Exception as error:
                last_error = error
                # Position only: key material must never reach the logs.
                logger.warning("Gemini key #%d failed: %s", index + 1, type(error).__name__)
                if getattr(error, "code", None) == 429:
                    self._paused_until[index] = time.time() + 60
        raise last_error

    def analyze(self, transcript: str, patient_age: Optional[int] = None) -> Dict:
        # Age is part of the key, so one patient's result is never reused for another.
        cache_key = (transcript.strip(), patient_age)
        with self._lock:
            if cache_key in self._cache:
                self._cache.move_to_end(cache_key)
                return self._cache[cache_key]

        text = self._generate(self._prompt(transcript, patient_age))
        data = json.loads(text[text.find("{"): text.rfind("}") + 1])
        notes = data.get("soap_notes")
        if not isinstance(notes, str) or not notes.strip():
            raise ValueError("The AI response had no notes")
        medications = (data.get("prescription") or {}).get("medications") or []
        result = {
            "notes": notes,
            "medications": [m for m in medications if isinstance(m, dict) and m.get("name")],
            "entities": data.get("entities") or {},
            "quality_analysis": data.get("quality_analysis"),
        }
        with self._lock:
            self._cache[cache_key] = result
            while len(self._cache) > self.CACHE_SIZE:
                self._cache.popitem(last=False)
        return result

    @staticmethod
    def _prompt(transcript: str, patient_age: Optional[int]) -> str:
        return f"""
You are a medical AI assistant. Analyze the following doctor-patient consultation transcript and return a single JSON object.

Transcript:
{transcript}

Return ONLY valid JSON in this exact shape:
{{
  "entities": {{
    "symptoms": ["list of symptoms mentioned"],
    "diagnoses": ["list of diagnoses or suspected conditions"],
        "medications": [
      {{
                "name": "exact medicine name prescribed in the transcript",
                "dosage": "dosage information from the transcript if present",
                "frequency": "how often to take",
                "duration": "how long to take",
                "instructions": "special instructions from the transcript"
      }}
    ],
    "tests_recommended": ["list of tests or investigations recommended"],
    "allergies": ["list of allergies mentioned"],
    "vitals": {{
      "temperature": "value if mentioned",
      "blood_pressure": "value if mentioned",
      "heart_rate": "value if mentioned",
      "weight": "value if mentioned"
    }},
    "duration_of_illness": "how long patient has been experiencing symptoms",
    "follow_up": "follow-up instructions if any"
  }},
  "soap_notes": "full SOAP note string using SUBJECTIVE, OBJECTIVE, ASSESSMENT, PLAN sections",
  "prescription": {{
    "patient_info": {{"age": {json.dumps(patient_age)}}},
    "medications": [
      {{
        "name": "medication name",
        "dosage": "dosage",
        "frequency": "frequency",
        "duration": "duration",
        "instructions": "special instructions"
      }}
    ],
    "diagnoses": ["diagnoses array"],
    "tests_recommended": ["tests array"],
    "follow_up": "follow-up text",
    "allergies": ["allergies array"]
  }},
  "quality_analysis": {{
    "completeness_score": 0,
    "missing_information": ["list of important missing information"],
    "clarity_score": 0,
    "suggestions": ["suggestions for improvement"],
    "has_chief_complaint": true,
    "has_history": true,
    "has_examination": true,
    "has_diagnosis": true,
    "has_plan": true
  }}
}}

Use concise, medically accurate language. Prioritize extracting the actual medicines prescribed from the transcript. If information is missing, return empty arrays, empty strings, or false values rather than inventing details.
"""


_service: Optional[MedicalAIService] = None
_service_lock = threading.Lock()


def get_medical_ai_service() -> MedicalAIService:
    global _service
    with _service_lock:
        if _service is None:
            _service = MedicalAIService()
    return _service
