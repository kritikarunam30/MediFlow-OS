"""Validated request bodies."""

import re
from datetime import date
from typing import Annotated, Literal, Optional

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints, field_validator

import clock

_SOAP_HEADING = re.compile(r"\b(subjective|objective|assessment|plan)\s*:", re.IGNORECASE)


def _blank_to_none(value):
    return None if isinstance(value, str) and not value.strip() else value


def text(max_length: int, pattern: str | None = None):
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length, pattern=pattern),
    ]


def optional_text(max_length: int, pattern: str | None = None):
    return Annotated[Optional[text(max_length, pattern)], BeforeValidator(_blank_to_none)]


Username = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, to_lower=True, min_length=3, max_length=120, pattern=r"^[A-Za-z0-9._@+-]+$"
    ),
]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
TimeOfDay = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LoginRequest(Body):
    username: Annotated[str, StringConstraints(max_length=120)]
    password: Annotated[str, StringConstraints(max_length=128)]


class NewPatient(Body):
    username: Username
    password: Password
    name: text(120)
    date_of_birth: date
    blood_group: Annotated[
        Optional[Literal["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]], BeforeValidator(_blank_to_none)
    ] = None
    allergies: optional_text(500) = None
    phone: optional_text(20, r"^\+?[0-9][0-9 -]{6,18}$") = None
    email: optional_text(200, r"^[^@\s]+@[^@\s]+\.[^@\s]+$") = None
    address: optional_text(500) = None

    @field_validator("date_of_birth")
    @classmethod
    def plausible_birth_date(cls, value: date) -> date:
        if not 0 <= clock.today().year - value.year <= 120 or value > clock.today():
            raise ValueError("Enter a valid date of birth")
        return value


class NewDoctor(Body):
    username: Username
    password: Password
    name: text(120)
    department_id: int
    specialization: optional_text(120) = None
    is_available: bool = True


class BookAppointment(Body):
    doctor_id: int
    appointment_date: date
    appointment_time: TimeOfDay
    complaint: optional_text(1000) = None


class RescheduleAppointment(Body):
    appointment_date: date
    appointment_time: TimeOfDay


class AppointmentStatusUpdate(Body):
    status: Literal["Scheduled", "In Progress", "Completed", "Cancelled"]


class ScribeRequest(Body):
    transcript: text(20_000)
    patient_id: int


class AskQuestion(Body):
    question: text(500)


class ApproveFollowUp(Body):
    # Both are left out for a reminder of a visit that is already booked.
    appointment_date: Optional[date] = None
    appointment_time: Optional[TimeOfDay] = None
    note: optional_text(1000) = None


class PrescribedMedication(Body):
    name: text(200)
    dosage: optional_text(200) = None
    frequency: optional_text(200) = None
    duration: optional_text(200) = None
    instructions: optional_text(1000) = None
    # Needed if the medicine clashes with an allergy on file.
    allergy_reason: optional_text(500) = None


class CheckMedicines(Body):
    names: Annotated[list[text(200)], Field(max_length=30)]


class NewResult(Body):
    name: text(100)
    value: text(40)
    unit: optional_text(20) = None


class SaveConsultation(Body):
    patient_id: int
    # The visit this note is about. Saving the note completes it.
    appointment_id: Optional[int] = None
    soap_notes: text(20_000)
    transcript: optional_text(20_000) = None
    medications: Annotated[list[PrescribedMedication], Field(max_length=30)] = []
    stopped_medications: Annotated[list[int], Field(max_length=50)] = []
    diagnoses: Annotated[list[text(200)], Field(max_length=10)] = []
    results: Annotated[list[NewResult], Field(max_length=20)] = []

    @field_validator("soap_notes")
    @classmethod
    def more_than_headings(cls, value: str) -> str:
        """The blank form already holds the four headings, so they do not count as a note."""
        if not re.search(r"\w", _SOAP_HEADING.sub("", value)):
            raise ValueError("Write something in the note")
        return value


class CheckIn(Body):
    appointment_id: int


class ChatMessage(Body):
    message_text: text(2000)


class SurgeForecastRequest(Body):
    days: Annotated[int, Field(ge=1, le=60)] = 7
