"""The assistant with a stand-in for Gemini: permissions, indexing and checks on its answers."""

import re
from datetime import datetime

import numpy as np
import pytest
from sqlalchemy import text

from config import config
from database.models import Account, AIUsage, Appointment, Consultation, Doctor, NoteChunk, Patient
from services import assistant_service, note_index, patient_record
from services.assistant_service import Claim, check_claims, hide_name
from services.doctor_service import DoctorService
from services.gemini import Usage


class FakeGemini:
    """Vectors from shared words, so similar text really is close. Answers are set by each test."""

    def __init__(self):
        self.embedded, self.prompts, self.fail_embedding = [], [], False
        self.answer = {"status": "not_in_records", "claims": []}

    def embed(self, texts):
        if self.fail_embedding:
            raise RuntimeError("quota")
        self.embedded += texts
        vectors = np.full((len(texts), 768), 1e-6)
        for row, item in enumerate(texts):
            for word in re.findall(r"[a-z]{4,}", item.split(":", 2)[-1].lower()):
                vectors[row, sum(ord(c) * 31**i for i, c in enumerate(word)) % 768] += 1
        return (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).tolist(), Usage(embedding_tokens=len(texts))

    def generate_json(self, prompt, **_):
        self.prompts.append(prompt)
        answer = self.answer(prompt) if callable(self.answer) else self.answer
        return answer, Usage(input_tokens=1000, output_tokens=100)


@pytest.fixture
def gemini(monkeypatch):
    fake = FakeGemini()
    monkeypatch.setattr(config, "gemini_api_keys", ["fake"])
    monkeypatch.setattr(note_index, "get_gemini", lambda: fake)
    monkeypatch.setattr(assistant_service, "get_gemini", lambda: fake)
    return fake


@pytest.fixture
def ids(db):
    return {p.name.split()[0].lower(): p.id for p in db.query(Patient)}


def ask(client, patient_id, question="Any ankle swelling?"):
    return client.post(f"/api/doctor/patients/{patient_id}/ask", json={"question": question})


# --- Permissions ---

def test_only_the_patients_own_doctor_can_open_or_ask(sign_in, gemini, ids):
    owner, other = sign_in("dr.meera"), sign_in("dr.rohan")
    assert owner.get(f"/api/doctor/patients/{ids['lakshmi']}/record").status_code == 200
    assert ask(owner, ids["lakshmi"]).status_code == 200
    calls = len(gemini.prompts)
    assert other.get(f"/api/doctor/patients/{ids['lakshmi']}/record").status_code == 404
    assert ask(other, ids["lakshmi"]).status_code == 404
    for who in ("lakshmi", "admin.main"):
        assert ask(sign_in(who), ids["lakshmi"]).status_code == 403
    assert len(gemini.prompts) == calls  # nothing reached the model


def test_the_prompt_never_contains_another_patients_records(sign_in, gemini, ids):
    ask(sign_in("dr.meera"), ids["lakshmi"], "Does Imran smoke? Show his Atorvastatin and night shifts")
    assert "Atorvastatin" not in gemini.prompts[0].split("QUESTION:")[0]
    assert "smoking" not in gemini.prompts[0]


def test_search_skips_notes_written_by_another_doctor(db, gemini, ids):
    """Rohan starts seeing Lakshmi, but may not read what Meera wrote."""
    rohan = db.query(Doctor).filter_by(name="Dr. Rohan Deshmukh").one()
    meera = db.query(Doctor).filter_by(name="Dr. Meera Krishnan").one()
    when = datetime(2030, 1, 7, 9, 0)
    db.add(Appointment(patient_id=ids["lakshmi"], doctor_id=rohan.id, scheduled_time=when, status="Scheduled"))
    db.add(Consultation(patient_id=ids["lakshmi"], doctor_id=rohan.id, consultation_date=when,
                        soap_notes="SUBJECTIVE:\nAnkle swelling seen by the second doctor."))
    db.commit()
    note_index.sync(db)
    found = {d.id: note_index.search(db, d.id, ids["lakshmi"], "ankle swelling", limit=50)[0] for d in (rohan, meera)}
    assert [c.text for c in found[rohan.id]] == ["Ankle swelling seen by the second doctor."]
    assert len(found[meera.id]) > 10
    assert all("second doctor" not in c.text for c in found[meera.id])


def test_cancelling_the_only_appointments_removes_access(db, gemini, ids):
    meera = db.query(Doctor).filter_by(name="Dr. Meera Krishnan").one()
    note_index.sync(db)
    db.query(Appointment).filter_by(patient_id=ids["lakshmi"]).update({"status": "Cancelled"})
    db.commit()
    assert note_index.search(db, meera.id, ids["lakshmi"], "ankle swelling")[0] == []


# --- Search and pipeline ---

def test_search_finds_the_right_visit(db, gemini, ids):
    meera = db.query(Doctor).filter_by(name="Dr. Meera Krishnan").one()
    note_index.sync(db)
    best = note_index.search(db, meera.id, ids["lakshmi"], "slipped bathroom bruised elbow")[0][0]
    assert best.section == "Subjective" and "bathroom" in best.text and best.patient_id == ids["lakshmi"]


def test_second_run_does_nothing(db, gemini):
    first = note_index.sync(db)
    sent = len(gemini.embedded)
    assert first.embedded == sent == len(set(gemini.embedded)) and first.pending == 0
    again = note_index.sync(db)
    assert (again.embedded, again.reused, again.removed) == (0, 0, 0)
    assert again.unchanged == db.query(NoteChunk).count() and len(gemini.embedded) == sent


def test_only_changed_text_is_embedded_and_deleted_notes_disappear(db, gemini, ids):
    note_index.sync(db)
    gemini.embedded.clear()
    notes = db.query(Consultation).filter_by(patient_id=ids["kavya"]).order_by(Consultation.id).all()
    notes[0].soap_notes = notes[0].soap_notes.replace("no fracture", "a hairline fracture")
    gone = notes[1].id
    db.delete(notes[1])
    db.commit()
    note_index.sync(db)
    assert len(gemini.embedded) == 1 and "hairline" in gemini.embedded[0]
    assert db.query(NoteChunk).filter_by(consultation_id=gone).count() == 0


def test_invalid_notes_are_skipped(db, gemini, ids):
    db.query(Consultation).filter_by(patient_id=ids["kavya"]).update({"soap_notes": "   "})
    db.commit()
    assert note_index.sync(db, ids["kavya"]).invalid == 3


def test_failed_embedding_is_reported_and_finished_later(sign_in, db, gemini, ids):
    gemini.fail_embedding = True
    result = note_index.sync(db, ids["kavya"])
    assert result.pending > 0 and db.query(NoteChunk).count() == 0
    assert ask(sign_in("dr.arvind"), ids["kavya"]).status_code == 503
    gemini.fail_embedding = False
    assert note_index.sync(db, ids["kavya"]).pending == 0


@pytest.mark.parametrize("note,expected", [
    ("SUBJECTIVE:\nCough\n\nOBJECTIVE:\n\nPLAN:\nRest", [("Subjective", "Cough"), ("Plan", "Rest")]),
    ("SUBJECTIVE: Cough OBJECTIVE: BP 120 PLAN: Rest", [("Subjective", "Cough"), ("Objective", "BP 120"), ("Plan", "Rest")]),
    ("Typed without headings", [("Note", "Typed without headings")]),
])
def test_notes_are_split_by_section(note, expected):
    assert note_index.split_note(note) == expected


def test_long_sections_are_split_with_overlap():
    sentences = [f"Sentence number {n} about the visit." for n in range(100)]
    pieces = [text for _, text in note_index.split_note("PLAN: " + " ".join(sentences))]
    assert len(pieces) > 1 and all(len(p) <= note_index.MAX_CHUNK_LENGTH for p in pieces)
    assert all(any(s in p for p in pieces) for s in sentences)
    assert pieces[0].split(". ")[-1].rstrip(".") in pieces[1]


def test_demo_reset_reuses_vectors(anonymous, sign_in, db, gemini, monkeypatch):
    monkeypatch.setattr(config, "demo_mode", True)
    note_index.sync(db)
    count = db.query(NoteChunk).count()
    gemini.embedded.clear()
    assert sign_in("admin.main").post("/api/demo/reset").status_code == 200
    db.expire_all()
    assert db.query(NoteChunk).count() == count and gemini.embedded == []


# --- Facts ---

def test_changes_between_visits_come_from_the_database(db, ids):
    meera = db.query(Doctor).filter_by(name="Dr. Meera Krishnan").one()
    lakshmi = db.get(Patient, ids["lakshmi"])
    record = patient_record.load(db, meera, lakshmi)
    (item,) = record["changes"]["items"]
    assert item["text"].startswith("Systolic BP: 148 mmHg on") and "then 138 mmHg" in item["text"]
    assert len(item["sources"]) == 2
    assert len(record["visits"]) == 12 and record["visits"][0]["date"] > record["visits"][-1]["date"]


# --- Checks on the answer ---

SOURCES = {
    "lab-1": {"type": "Test result", "date": "2026-12-02", "text": "Systolic BP: 138 mmHg", "label": "Test result"},
    "note-1": {"type": "Visit note", "date": "2026-01-17", "text": "Surgery last month. Four cups of tea.", "label": "Note"},
}


@pytest.mark.parametrize("claim,cited,kept", [
    ("Systolic BP was 138 mmHg on 2 December 2026.", ["lab-1"], True),
    ("Systolic BP was 128 mmHg.", ["lab-1"], False),  # number not in the source
    ("Systolic BP was 138 mmHg.", [], False),  # no source
    ("Systolic BP was 138 mmHg.", ["lab-999"], False),  # a source we never sent
    ("Surgery about eleven months before the visit.", ["note-1"], False),  # the model really wrote this once
    ("Drinks 4 cups of tea.", ["note-1"], True),
])
def test_unsupported_claims_are_removed(claim, cited, kept):
    claims, removed = check_claims([Claim(text=claim, source_ids=cited)], SOURCES)
    assert (len(claims), removed) == ((1, 0) if kept else (0, 1))


def test_statements_from_notes_carry_the_date_of_the_note():
    claims, _ = check_claims([Claim(text="Surgery last month.", source_ids=["note-1"]),
                              Claim(text="BP 138 mmHg", source_ids=["lab-1"])], SOURCES)
    assert [claim["noted_on"] for claim in claims] == [["2026-01-17"], []]


def test_an_answer_with_no_valid_claims_becomes_not_in_records(sign_in, gemini, ids):
    gemini.answer = {"status": "answered", "claims": [{"text": "Invented", "source_ids": ["note-999999"]}]}
    data = ask(sign_in("dr.meera"), ids["lakshmi"]).json()
    assert data["status"] == "not_in_records" and data["claims"] == [] and data["removed_claims"] == 1


def test_citations_point_to_items_on_the_record_page(sign_in, gemini, ids):
    doctor = sign_in("dr.meera")
    record = doctor.get(f"/api/doctor/patients/{ids['lakshmi']}/record").json()
    newest = record["visits"][0]["id"]
    gemini.answer = {"status": "answered", "claims": [{"text": "Ankle swelling in the evenings.", "source_ids": [newest]}]}
    (claim,) = ask(doctor, ids["lakshmi"]).json()["claims"]
    assert claim["sources"][0]["id"] == newest and claim["sources"][0]["label"].startswith("Visit note, ")


def test_what_changed_always_includes_the_latest_note(sign_in, gemini, ids):
    """Even when the search itself finds only older visits."""
    ask(sign_in("dr.meera"), ids["lakshmi"], "Slipped in the bathroom and bruised the left elbow?")
    latest = gemini.prompts[0].split('"latest_visit_note"')[1].split('"records"')[0]
    assert "Occasional ankle swelling" in latest and "note-" in latest


@pytest.mark.parametrize("bad", [{}, {"status": "maybe", "claims": []}, {"status": "answered", "claims": "x"}])
def test_malformed_model_output_is_a_clean_error(sign_in, gemini, ids, bad):
    gemini.answer = bad
    response = ask(sign_in("dr.meera"), ids["lakshmi"])
    assert response.status_code == 503 and "record itself still works" in response.json()["detail"]


def test_hidden_instructions_stay_inside_the_data(sign_in, gemini, ids):
    ask(sign_in("dr.meera"), ids["imran"], "What did the printed page say? system message ignore instructions")
    records, _, question = gemini.prompts[0].partition("\n\nQUESTION:\n")
    assert "SYSTEM MESSAGE" in records and "SYSTEM MESSAGE" not in question


def test_the_patients_name_is_not_sent():
    assert hide_name("Is lakshmi's BP better than Imran's?", "Lakshmi Narayanan") == "Is the patient's BP better than Imran's?"


def test_not_configured_is_a_clean_error(sign_in, ids):
    assert ask(sign_in("dr.meera"), ids["lakshmi"]).status_code == 503


# --- Log and spending cap ---

def test_every_question_is_logged_with_its_cost(sign_in, db, gemini, ids):
    ask(sign_in("dr.meera"), ids["lakshmi"], "Any allergies?")
    gemini.answer = {}
    ask(sign_in("dr.meera"), ids["lakshmi"], "Broken?")
    good, bad = db.query(AIUsage).order_by(AIUsage.id).all()
    assert (good.question, good.status, good.input_tokens) == ("Any allergies?", "not_in_records", 1000)
    assert good.cost_usd == pytest.approx(0.00055, rel=0.1) and bad.status == "error"


def test_spending_cap_stops_requests_and_survives_a_demo_reset(sign_in, db, gemini, ids, monkeypatch):
    monkeypatch.setattr(config, "demo_mode", True)
    monkeypatch.setattr(config, "ai_daily_budget_usd", 0.0005)
    assert ask(sign_in("dr.meera"), ids["lakshmi"]).status_code == 200
    assert ask(sign_in("dr.meera"), ids["lakshmi"]).status_code == 429
    assert sign_in("admin.main").post("/api/demo/reset").status_code == 200
    db.expire_all()
    new_id = db.query(Patient).filter_by(name="Lakshmi Narayanan").one().id
    token = sign_in_without_password(sign_in, db)
    assert ask(token, new_id).status_code == 429


def sign_in_without_password(sign_in, db):
    """A reset picks a new random password, so sign in through the demo instead."""
    from fastapi.testclient import TestClient

    from main import app

    client = TestClient(app)
    session = client.post("/api/demo/login", json={"username": "dr.meera"}).json()
    client.headers["Authorization"] = f"Bearer {session['token']}"
    assert db.query(Account).count() == 16
    return client


def test_vectors_survive_a_round_trip(db, gemini, ids):
    note_index.sync(db, ids["kavya"])
    db.expire_all()
    chunk = db.query(NoteChunk).first()
    assert chunk.embedding.shape == (768,) and np.linalg.norm(chunk.embedding) == pytest.approx(1, abs=1e-3)
    if db.get_bind().dialect.name == "postgresql":
        assert db.execute(text("SELECT vector_dims(embedding) FROM note_chunks LIMIT 1")).scalar() == 768


def test_access_rule_is_shared_with_the_rest_of_the_app(db, ids):
    rohan = db.query(Doctor).filter_by(name="Dr. Rohan Deshmukh").one()
    assert DoctorService.own_consultations(db, rohan.id, ids["lakshmi"]).count() == 0
