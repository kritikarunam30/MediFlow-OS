import pytest

from database.models import Consultation, Patient, PrescriptionItem
from services.allergy_check import warning


@pytest.mark.parametrize("allergies,medicine", [
    ("Penicillin", "Amoxicillin 500 mg"), ("penicilin (rash as a child)", "Tab. Ampicillin"),
    ("Penicillin", "Co-amoxiclav"), ("Amoxicillin", "Cloxacillin"), ("Sulfa drugs", "Co-trimoxazole"),
    ("Sulfa drugs", "Sulfasalazine"), ("Aspirin", "Ibuprofen 400 mg"), ("NSAIDs", "Diclofenac gel"),
    ("Cephalosporins", "Cefixime"), ("Erythromycin", "azithromycin"), ("Dust, Quinolones", "Ciprofloxacin"),
    ("Paracetamol", "PARACETAMOL syrup"), ("Allergic to atorvastatin", "Atorvastatin 10 mg"),
])
def test_warns(allergies, medicine):
    text = warning(allergies, medicine)
    # The AI often writes a medicine without a capital, but the warning is a sentence.
    assert allergies in text and text.startswith(medicine[0].upper() + medicine[1:])


@pytest.mark.parametrize("allergies,medicine", [
    (None, "Amoxicillin"), ("", "Amoxicillin"), ("None", "Amoxicillin"), ("Peanuts", "Salbutamol inhaler"),
    ("Penicillin", "Azithromycin"), ("Dust", "Cetirizine 10 mg"), ("Cough syrup", "Iron syrup"),
    # Sulfates are not sulfa medicines, and penicillamine is not a penicillin.
    ("Sulfa drugs", "Ferrous sulfate"), ("Sulfa drugs", "Magnesium sulphate"), ("Penicillin", "Penicillamine"),
])
def test_does_not_cry_wolf(allergies, medicine):
    assert warning(allergies, medicine) is None


@pytest.fixture
def lakshmi(db):
    return db.query(Patient).filter_by(name="Lakshmi Narayanan").one().id  # allergic to penicillin


def test_the_server_refuses_a_clash_without_a_reason(sign_in, db, lakshmi):
    doctor, notes = sign_in("dr.meera"), db.query(Consultation).count()

    def save(**medicine):
        return doctor.post("/api/doctor/consultations", json={
            "patient_id": lakshmi, "soap_notes": "PLAN: antibiotic",
            "medications": [{"name": "Cetirizine", "allergy_reason": "Not needed"}, {"name": "Amoxicillin", **medicine}]})

    for reason in ({}, {"allergy_reason": "  "}):
        refused = save(**reason)
        assert refused.status_code == 409 and "Amoxicillin is a penicillin" in refused.json()["detail"]
    assert db.query(Consultation).count() == notes

    assert save(allergy_reason="Tolerated it in 2024").status_code == 201
    kept = {i.medication_name: i for i in db.query(PrescriptionItem).order_by(PrescriptionItem.id.desc()).limit(2)}
    assert kept["Amoxicillin"].allergy_reason == "Tolerated it in 2024"
    assert "Penicillin" in kept["Amoxicillin"].allergy_warning
    assert (kept["Cetirizine"].allergy_warning, kept["Cetirizine"].allergy_reason) == (None, None)
    shown = doctor.get("/api/doctor/dashboard").json()["recent_prescriptions"][0]["medications"]
    assert "Tolerated it in 2024" in str(shown)


def test_the_check_while_writing_is_for_own_patients_only(sign_in, lakshmi):
    path, body = f"/api/doctor/patients/{lakshmi}/allergy-check", {"names": ["Amoxicillin", "Cetirizine"]}
    found = sign_in("dr.meera").post(path, json=body).json()["warnings"]
    assert [w["name"] for w in found] == ["Amoxicillin"]
    assert sign_in("dr.rohan").post(path, json=body).status_code == 404
