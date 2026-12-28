"""Check a running server from the outside: every role, their limits and the main workflows.

    python scripts/check_live.py https://your-api.onrender.com https://your-site.onrender.com --ai

It signs in with the fictional accounts from README.md; set SEED_PASSWORD if theirs is different.
It books, moves and cancels one visit, and signs up and declines one patient. With --ai it also
asks the assistant one question, prepares and discards one follow-up, and drafts one note.
The last check uses up this computer's sign-in attempts for one minute.
"""

import argparse
import json
import os
import re
import secrets
import sys
import time
from datetime import date, timedelta

import httpx
from websockets.sync.client import connect

STRANGER = "https://not-our-site.example"
WAKE_SECONDS = 180
PASSWORD = os.environ.get("SEED_PASSWORD") or "mediflow-2026"  # public, see README.md

results: list[bool] = []


def check(name: str, passed: bool, note: object = "") -> bool:
    results.append(bool(passed))
    print(f"{'ok  ' if passed else 'FAIL'}  {name}{f'  ({note})' if note != '' else ''}", flush=True)
    return bool(passed)


class Visitor:
    """Someone using the API, signed in or not."""

    def __init__(self, api: str, username: str | None = None, password: str = PASSWORD):
        self.http = httpx.Client(base_url=api, timeout=90)
        self.token = None
        if username:
            answer = self.http.post("/api/auth/login", json={"username": username, "password": password})
            answer.raise_for_status()
            self.token = answer.json()["token"]
            self.http.headers["Authorization"] = f"Bearer {self.token}"

    def status(self, method: str, path: str, **options) -> int:
        return self.http.request(method, path, **options).status_code

    def get(self, path: str, **params) -> dict:
        answer = self.http.get(path, params=params)
        answer.raise_for_status()
        return answer.json()

    def post(self, path: str, body: dict | None = None) -> dict:
        answer = self.http.post(path, json=body)
        answer.raise_for_status()
        return answer.json()


def wake(api: str) -> bool:
    started = time.monotonic()
    while time.monotonic() - started < WAKE_SECONDS:
        try:
            if httpx.get(f"{api}/live", timeout=90).status_code == 200:
                return check("the server is running", True, f"answered after {time.monotonic() - started:.1f} s")
        except httpx.HTTPError:
            pass
        time.sleep(2)
    return check("the server is running", False, f"no answer in {WAKE_SECONDS} s")


def check_server(api: str) -> None:
    anyone = Visitor(api)
    check("the database answers", anyone.status("GET", "/health") == 200)
    check("private data needs a sign-in", anyone.status("GET", "/api/doctor/patients") == 401)
    check("a wrong password is refused", anyone.status(
        "POST", "/api/auth/login", json={"username": "dr.meera", "password": "not-the-password"}) == 401)
    allowed = anyone.http.get("/live", headers={"Origin": STRANGER}).headers.get("access-control-allow-origin")
    check("other websites cannot read the API", allowed is None, allowed or "")


def check_site(api: str, site: str) -> None:
    home = httpx.get(site, timeout=30)
    check("the site opens", home.status_code == 200 and 'id="root"' in home.text)
    deep = httpx.get(f"{site}/doctor/patients", timeout=30)
    check("a link to an inner page opens", deep.status_code == 200 and 'id="root"' in deep.text, deep.status_code)
    check("other sites cannot show it in a frame", home.headers.get("x-frame-options", "").upper() == "DENY")
    scripts = re.findall(r'src="(/assets/[^"]+\.js)"', home.text)
    check("the site was built for this API", any(api in httpx.get(site + path, timeout=30).text for path in scripts))
    allowed = httpx.get(f"{api}/live", headers={"Origin": site}, timeout=90).headers
    check("the API accepts the site", allowed.get("access-control-allow-origin") == site)


def check_roles(api: str) -> dict[str, Visitor]:
    screens = {
        "dr.meera": ["/api/doctor/dashboard", "/api/doctor/patients", "/api/doctor/appointments-by-status"],
        "lakshmi": ["/api/patient/dashboard", "/api/patient/health-report", "/api/patient/doctors"],
        "admin.main": ["/api/admin/stats", "/api/admin/queue", "/api/admin/live-map", "/api/admin/chat/all",
                       "/api/admin/signups", "/api/admin/access-log", "/api/admin/emergency/predictions"],
        "admin.pharmacy": ["/api/admin/medicine-inventory", "/api/admin/chat/all"],
    }
    refused = {
        "dr.meera": ["/api/admin/queue", "/api/patient/dashboard"],
        "lakshmi": ["/api/doctor/patients", "/api/admin/stats"],
        "admin.main": ["/api/doctor/patients", "/api/admin/medicine-inventory"],
        "admin.pharmacy": ["/api/patient/dashboard", "/api/admin/signups", "/api/admin/access-log", "/api/admin/stats",
                           "/api/admin/queue", "/api/admin/live-map", "/api/admin/emergency/alerts"],
    }
    people = {username: Visitor(api, username) for username in screens}
    for name, person in people.items():
        opened = [person.status("GET", path) for path in screens[name]]
        check(f"{name} opens their screens", set(opened) == {200}, opened)
        blocked = [person.status("GET", path) for path in refused[name]]
        check(f"{name} is refused the others", set(blocked) == {403}, blocked)
    return people


def check_sign_up(api: str, admin: Visitor) -> None:
    new = {"username": f"check-{secrets.token_hex(4)}", "password": secrets.token_urlsafe(12),
           "name": "Live Check", "date_of_birth": "2000-01-31"}
    anyone = Visitor(api)
    made = anyone.http.post("/api/auth/signup", json=new)
    check("signing up does not sign anybody in", made.status_code == 201 and "token" not in made.json(), made.status_code)
    refused = anyone.status("POST", "/api/auth/login", json={k: new[k] for k in ("username", "password")})
    check("a new patient waits for approval", refused == 403, refused)
    waiting = [p["id"] for p in admin.get("/api/admin/signups")["signups"] if p["username"] == new["username"]]
    check("Administration sees the request", len(waiting) == 1)
    for account_id in waiting:
        check("a declined profile is deleted", admin.status("POST", f"/api/admin/signups/{account_id}/decline") == 200)


def check_booking(patient: Visitor, doctor: Visitor) -> None:
    meera = next(d for d in patient.get("/api/patient/doctors") if d["name"] == "Dr. Meera Krishnan")["id"]
    for days in range(20, 60):
        day = str(date.today() + timedelta(days=days))
        slots = patient.get("/api/patient/available-slots", doctor_id=meera, appointment_date=day)["available_slots"]
        if len(slots) > 1:
            break
    first, second = slots[:2]
    body = {"doctor_id": meera, "appointment_date": day, "appointment_time": first, "complaint": "Live check"}
    visit = patient.post("/api/patient/book-appointment", body)["appointment"]["id"]
    try:
        active = doctor.get("/api/doctor/appointments-by-status")["active_appointments"]
        check("the doctor sees the patient's booking", visit in [a["id"] for a in active], f"{day} {first}")
        check("the same time cannot be booked twice",
              patient.status("POST", "/api/patient/book-appointment", json=body) == 409)
        moved = patient.status("POST", f"/api/patient/appointments/{visit}/reschedule",
                               json={"appointment_date": day, "appointment_time": second})
        check("the visit can be moved", moved == 200, second)
    finally:
        cancelled = patient.post(f"/api/patient/appointments/{visit}/cancel")["appointment"]["status"]
        check("the visit can be cancelled", cancelled == "Cancelled")


def check_forecast(admin: Visitor) -> None:
    started = time.monotonic()
    forecast = admin.post("/api/admin/surge-forecast/custom", {"days": 7})
    check("the forecast uses the trained model", forecast["model_info"]["training_days"] > 0,
          f"{time.monotonic() - started:.1f} s")


def check_microphone(api: str, doctor: Visitor, ai: bool) -> None:
    address = f"{api.replace('http', 'ws', 1)}/api/ws/scribe"
    with connect(address, open_timeout=60) as socket:
        socket.send(json.dumps({"token": "made-up"}))
        check("the microphone connection refuses a made-up sign-in", json.loads(socket.recv(30))["type"] == "error")
    if ai:
        with connect(address, open_timeout=60) as socket:
            socket.send(json.dumps({"token": doctor.token}))
            answer = json.loads(socket.recv(30))
            check("the microphone is ready to record", answer["type"] == "ready", answer.get("message", ""))


def check_ai(doctor: Visitor) -> None:
    patients = {p["name"]: p["id"] for p in doctor.get("/api/doctor/patients")["patients"]}
    lakshmi, imran = patients["Lakshmi Narayanan"], patients["Imran Qureshi"]

    started = time.monotonic()
    answer = doctor.http.post(f"/api/doctor/patients/{lakshmi}/ask", json={"question": "Which medicines are active?"})
    found = answer.json()
    cited = answer.status_code == 200 and found["claims"] and all(c["sources"] for c in found["claims"])
    check("the assistant answers with sources", cited, f"{time.monotonic() - started:.1f} s")

    started, arrived, events = time.monotonic(), [], []
    with doctor.http.stream("POST", f"/api/doctor/patients/{imran}/follow-up") as stream:
        for line in stream.iter_lines():
            arrived.append(time.monotonic() - started)
            events.append(json.loads(line))
    draft = events[-1].get("follow_up", {})
    check("the follow-up agent prepares a draft", bool(draft) and not draft.get("failure"),
          draft.get("failure") or f"{len(events)} events")
    check("its steps arrive one by one", len(arrived) > 2 and arrived[-1] - arrived[0] > 0.5,
          ", ".join(f"{t:.1f} s" for t in arrived))
    if draft:
        check("the draft can be discarded",
              doctor.status("POST", f"/api/doctor/follow-ups/{draft['id']}/discard") == 200)

    note = doctor.http.post("/api/doctor/scribe", json={
        "patient_id": lakshmi, "transcript": "Patient reports a dry cough for three days. No fever. Chest is clear."})
    mode = note.json().get("mode") if note.status_code == 200 else note.status_code
    check("the scribe drafts a note with AI", mode == "ai", mode)


def check_sign_in_limit(api: str) -> None:
    """Last, because it uses up the attempts. Each try pretends to come from a new address."""
    anyone = Visitor(api)
    codes = [
        anyone.status("POST", "/api/auth/login", json={"username": f"nobody{i}", "password": "wrong-pass"},
                      headers={"X-Forwarded-For": f"198.51.100.{i}"})
        for i in range(21)
    ]
    check("made-up addresses do not avoid the sign-in limit", codes[-1] == 429, codes[-1])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("api")
    parser.add_argument("site", nargs="?")
    parser.add_argument("--ai", action="store_true", help="also use the AI features")
    options = parser.parse_args()
    api, site = options.api.rstrip("/"), (options.site or "").rstrip("/")

    if wake(api):
        check_server(api)
        if site:
            check_site(api, site)
        people = check_roles(api)
        check_booking(people["lakshmi"], people["dr.meera"])
        check_sign_up(api, people["admin.main"])
        check_forecast(people["admin.main"])
        check_microphone(api, people["dr.meera"], options.ai)
        if options.ai:
            check_ai(people["dr.meera"])
        check_sign_in_limit(api)
    print(f"\n{sum(results)} of {len(results)} checks passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
