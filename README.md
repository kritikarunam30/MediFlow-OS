# MediFlow OS

A hospital management demo with separate workspaces for admins, doctors and patients: appointments, a waiting queue, consultation notes and an AI-assisted scribe.

This is a demonstration project. It uses fictional data only, makes no claim of regulatory compliance and is not for real medical use.

## What works

**Patients** sign up, book, reschedule and cancel appointments, and view their health report.

**Doctors** see a calendar and the records of patients who have an appointment with them, update appointment status, and use the AI Scribe.

**Admins** manage the waiting queue, chat between departments and view a demand forecast. Creating accounts is limited to the Administration department, and the medicine list to Pharmacy.

**AI Scribe** drafts SOAP notes from typed text, an uploaded audio file or a recording. The recording is transcribed after it is stopped. Notes are saved to the patient's record only after the doctor reviews and approves them. If no AI provider is available, it opens a blank template and says so.

## Demo mode

With `DEMO_MODE=true` the app shows a "Demo: fictional data" label on every page and offers one-click sign-in as a doctor, a patient, an Administration admin or a Pharmacy admin. No password is needed.

- Demo visitors get the normal limits of their role. In addition, the demo admin cannot create accounts, and WhatsApp stays off.
- An Administration admin can reset the data from the label at the top. A reset signs everyone out.
- An empty database is filled on the first demo sign-in, and data from an earlier day is rebuilt, so the calendar always has appointments.

Rebuilding deletes everything in the database, so never use demo mode with real data.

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
cp .env.example .env            # turns on demo mode; add AI keys if you have them
alembic upgrade head            # create the tables
uvicorn main:app --reload
```

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173 and choose a demo account. The API reference is at http://localhost:8000/docs.

To use passwords instead, set `DEMO_MODE=false` and run `python scripts/seed.py`, which adds the fictional data and prints the usernames and password. Add `--reset` to start over.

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
- Demo visitors share the same accounts, so they see each other's changes until the next reset.
- Signing out clears the token from the browser. There is no server-side revocation or password reset.
- Speech recognition can invent words when a recording is silent or unclear, so transcripts need checking.
- WhatsApp support is off by default because it messages real phones.

## Contributors

Built by [kritikarunam30](https://github.com/kritikarunam30) and [Ajay-ch7](https://github.com/Ajay-ch7).
