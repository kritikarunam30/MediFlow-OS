"""Compares a prescribed medicine with the allergies on file. Fixed rules, no AI.

It looks for words, so it warns and never decides: the doctor can prescribe anyway with a
reason. It knows the common families below. It does not know rarer medicines, brand names
outside the list, doses or how two medicines act together.
"""

import re

# The pattern finds a family both in "Penicillin" on the allergy list and in "Amoxicillin 500 mg".
FAMILIES = {
    "a penicillin": r"\w*cill?ins?|\w*amoxiclav|augmentin",
    # Sulfa medicines, but not sulfates such as iron or magnesium sulfate, which are unrelated.
    "a sulfa medicine": r"sul(?:f|ph)a(?!te)\w*|sul(?:f|ph)onamides?|(?:co)?trimoxazole|septran|bactrim",
    "an NSAID painkiller": (
        r"nsaids?|aspirin|ibuprofen|diclofenac|aceclofenac|naproxen|ketorolac|indomethacin|mefenamic|piroxicam"
    ),
    "a cephalosporin": r"cephalosporins?|cepha\w+|cef\w+",
    "a macrolide antibiotic": r"macrolides?|azithromycin|erythromycin|clarithromycin",
    "a quinolone antibiotic": r"\w*quinolones?|\w+floxacin",
    "a tetracycline": r"\w*cyclines?",
}
# Words that say nothing about which medicine is meant.
COMMON_WORDS = set(
    "allergic allergies allergy antibiotic antibiotics capsule cream drops drug drugs food inhaler injection "
    "known medicine medicines mild none ointment patient rash reaction recorded severe since syrup tablet tablets with"
    .split()
)


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z]+", text.lower())


def warning(allergies: str | None, medicine: str) -> str | None:
    """Why this medicine may be a problem for somebody with these allergies, or None."""
    recorded, prescribed = _words(allergies or ""), _words(medicine)
    name = medicine[:1].upper() + medicine[1:]  # starts the sentence; the AI often writes it small
    for family, pattern in FAMILIES.items():
        if any(re.fullmatch(pattern, w) for w in recorded) and any(re.fullmatch(pattern, w) for w in prescribed):
            return f"{name} is {family}. Allergies on file: {allergies}."
    if any(len(word) > 3 and word not in COMMON_WORDS and word in recorded for word in prescribed):
        return f"{name} is on the allergy list. Allergies on file: {allergies}."
    return None
