# MediFlow OS

A hospital management demo with separate workspaces for admins, doctors and patients: appointments, a waiting queue, consultation notes and an AI-assisted scribe.

This is a demonstration project. It uses fictional data only, makes no claim of regulatory compliance and is not for real medical use.

## What works

**Patients** sign up, book, reschedule and cancel appointments, and view their health report.

**Doctors** see a calendar and the records of patients who have an appointment with them, update appointment status, and use the AI Scribe.

**Admins** manage the waiting queue, chat between departments and view a demand forecast. Creating accounts is limited to the Administration department, and the medicine list to Pharmacy.

**AI Scribe** drafts SOAP notes from typed text, an uploaded audio file or a recording. The recording is transcribed after it is stopped. Notes are saved to the patient's record only after the doctor reviews and approves them. If no AI provider is available, it opens a blank template and says so.

## What is simulated

These screens are labelled in the app:

- Emergency alerts, contacts, incidents and vitals are sample data. Risk scores come from fixed rules, and nobody is contacted.
- The surge forecast is a real Prophet time-series model trained on generated patient counts, not hospital data.
- The medicine list is a fixed sample.

Department patient counts and wait times come from the seed script.

## Stack

- Frontend: React 18, React Router, Vite, Tailwind CSS
- Backend: FastAPI, SQLAlchemy, Alembic; SQLite locally, Postgres supported
- AI: Google Gemini for notes; Groq Whisper or IBM Watson for transcription; Prophet for the forecast

## Run it locally

Needs Python 3.11 and Node 22 or later.

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # optional: add AI keys
alembic upgrade head            # create the tables
python scripts/seed.py          # add fictional data; prints the usernames and password
uvicorn main:app --reload
```

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. The API reference is at http://localhost:8000/docs. Run `python scripts/seed.py --reset` to start over with fresh data.

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && ruff check . && pytest
cd frontend && npm run lint && npm test && npm run build
```

Backend tests use a temporary SQLite database. Set `TEST_DATABASE_URL` to an empty Postgres database to run them there.

## Access rules

- Passwords are hashed with scrypt, and login returns a signed token that lasts 8 hours.
- The server takes the user's identity from the token, never from an ID sent by the browser, and checks the role on every request.
- A doctor can open only the records of patients with a non-cancelled appointment with them.
- A unique database index stops two people from booking the same slot.

## Known limitations

- Rate limits and the daily AI cap are kept in memory, so they reset on restart and assume one server process.
- Signing out clears the token from the browser. There is no server-side revocation or password reset.
- Speech recognition can invent words when a recording is silent or unclear, so transcripts need checking.
- WhatsApp support is off by default because it messages real phones.

## Contributors

Built by [kritikarunam30](https://github.com/kritikarunam30) and [Ajay-phx7](https://github.com/Ajay-phx7).
