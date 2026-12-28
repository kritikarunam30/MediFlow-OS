# MediFlow OS

A hospital management app with separate workspaces for admins, doctors and patients: appointments, a waiting queue, consultation notes and an AI-assisted scribe.

**Live site: https://mediflow-os.onrender.com** ([sign-in details](#sign-in) are below). It runs on a free server that sleeps when nobody uses it, so the first sign-in can take about a minute.

This is a portfolio project. It uses fictional data only, makes no claim of regulatory compliance and is not for real medical use.

## Sign in

Everybody uses the same sign-in page, and the account decides which workspace opens. All of these accounts have the password `mediflow-2026`:

| Username | Who | What to look at |
|---|---|---|
| `dr.meera` | Dr. Meera Krishnan, Cardiology | Today's visits, patient records, MediFlow Assistant, follow-ups, AI Scribe |
| `lakshmi` | Lakshmi Narayanan, patient | Upcoming visits, booking, health report |
| `admin.main` | Administration | New sign-ups to approve, creating accounts, access log, queue, forecast, emergency page |
| `admin.pharmacy` | Pharmacy | Medicines to reorder, medicine list, department chat |

The same password also opens the doctors `dr.arvind` (Orthopaedics), `dr.farah` (Paediatrics) and `dr.rohan` (General Medicine), the admins `admin.radiology` and `admin.ward`, and the other seven patients below.

New patients can create a profile, but they cannot sign in until `admin.main` approves it under **Approvals**. Declining deletes the profile.

These sign-in details are public on purpose, because every person and record is invented. Visitors share the accounts and see each other's changes. A nightly job puts the original data back, which also deletes new sign-ups. Please do not enter real medical details.

## The data

[backend/scripts/seed.py](backend/scripts/seed.py) creates it. Dates count from the day it runs, so there is always a visit today.

| Patient | Username | Doctor | Condition | Past visits |
|---|---|---|---|---|
| Lakshmi Narayanan, 62 | `lakshmi` | Dr. Meera Krishnan | Hypertension | 12 over three years |
| Imran Qureshi, 55 | `imran` | Dr. Meera Krishnan | Raised cholesterol | 12 over three years |
| Kavya Subramaniam, 31 | `kavya` | Dr. Arvind Reddy | Ankle sprain | 3 |
| Harish Patil, 68 | `harish` | Dr. Arvind Reddy | Knee osteoarthritis | 3 |
| Ananya Bose, 9 | `ananya` | Dr. Farah Siddiqui | Mild asthma | 3 |
| Vihaan Chatterjee, 7 | `vihaan` | Dr. Farah Siddiqui | Iron deficiency | 3 |
| Sunita Jadhav, 47 | `sunita` | Dr. Rohan Deshmukh | Type 2 diabetes | 3 |
| Joseph Fernandes, 38 | `joseph` | Dr. Rohan Deshmukh | Seasonal allergy | 3 |

Each past visit has a note, a test result and a prescription. Everyone except Imran has a visit booked, so the follow-up agent has one to prepare. There are also six departments and three chat messages. Lakshmi, Kavya, Ananya and Sunita have a visit today, so the front desk can check them in.

## What works

**Patients** sign up and, once an admin has approved them, book, reschedule and cancel appointments, and view their health report.

**Doctors** see a calendar, who has checked in, and the records of patients who have an appointment with them. A record shows test results as a chart over time.

**An approved note updates the record.** With the note, the doctor can prescribe or stop medicines and add diagnoses and test results, and the visit is completed. The patient's medicine list, health report and charts change at once. Everything is saved together or not at all.

**Allergy warnings** appear while the doctor writes. If a medicine clashes with an allergy on file, the note can be saved only with a reason, which is kept with the prescription. The server checks this too. It uses fixed rules, not AI.

**MediFlow Assistant** answers a doctor's question about one patient, such as "What changed since the last visit?" Every statement links to the visit note, test result or medicine it came from. If the records do not contain the answer, it says so. It gives no diagnosis or treatment advice.

**Prepare a follow-up** is a small AI agent. It reads the doctor's latest notes, checks booked visits and free times, and drafts a visit and a message to the patient, showing each step. The doctor can edit, approve or discard the draft. Nothing is booked before approval, and messages are simulated and never sent.

**Admins** check patients in for today's visits, manage the waiting queue, chat between departments and view a demand forecast that says in three lines why the numbers go up or down. Waiting times and department load are worked out from the people waiting. Approving sign-ups, creating accounts and the access log are limited to the Administration department. Pharmacy sees the medicine list and the chat, but not the queue, forecast, department load or emergency page. The server enforces this, not only the menu.

**AI Scribe** drafts SOAP notes from typed text or a recording. The doctor finds the patient by typing part of the name. The recording is transcribed after it is stopped. Notes are saved to the patient's record only after the doctor reviews and approves them. If no AI provider is available, it opens a blank template and says so.

## What is simulated

These screens are labelled in the app:

- Emergency alerts, contacts, incidents and vitals are sample data. Risk scores come from fixed rules, and nobody is contacted.
- The surge forecast is a real Prophet time-series model trained on generated patient counts, not hospital data. The numbers in its explanation come from the model. The causes, such as clinics closing at the weekend, are general knowledge added to them.
- The medicine list is a fixed sample.

## How the assistant works

1. The server checks that the patient has an appointment with this doctor. The note search repeats that check inside the database query, so it can return only notes this doctor wrote for this patient.
2. Medicines, test results, dates and changes between the last two visits come from ordinary database queries. The visit notes are searched by meaning.
3. Gemini receives only those records, without the patient's name on file, and must name a source for each statement. Text typed inside a note is sent as it is.
4. The server removes any statement that cites a record it did not send, or that has a number missing from the cited record. This catches invented numbers and sources, not every wrong sentence, so doctors should open the source.

Notes are split by SOAP section and stored as vectors in the same database: pgvector on Postgres, and a small Python comparison on SQLite. Each question first updates that patient's index, and only new or changed text is sent to Gemini. `python scripts/index_notes.py` indexes everyone at once.

Each question is logged with its sources, time and estimated cost. Gemini stops for the day at `AI_DAILY_BUDGET_USD`.

[docs/EVALUATION.md](docs/EVALUATION.md) has the measured results on a fixed set of questions, with every answer. To repeat it with your own key: `python scripts/evaluate_assistant.py --database eval.db --report ../docs/EVALUATION.md`.

## How the follow-up agent works

The model chooses which of four tools to call next: read the latest visits, list booked visits, find free times, or submit a draft. No tool can book, save to the record or send, and none accepts a patient ID. Booking has its own endpoint, which only the doctor's approval calls.

In early tests the model made up dates and advice, so the server checks its work instead of trusting the prompt:

- **Dates:** the model must quote the words in the doctor's plan that say when, such as "in three months". The server checks the quote and works out the date. Without such words, the doctor chooses.
- **Message:** the server writes the name, date and time. Each extra line needs a quote from the plan, and is refused if it adds other words or numbers, mentions medicines, or repeats a time such as "in two weeks", which counts from the visit and not from the day the patient reads it. The server also checks which parts of the plan no line covers. The model gets one chance to correct its draft. After that, refused lines are left out and gaps are shown to the doctor.
- **Limits:** 5 model calls and 8 tool calls per run, within the daily spending cap.
- **Failure:** if the AI is unavailable, the doctor gets a blank draft to finish by hand.

Each run is stored with its steps and the doctor's decision. [docs/EVALUATION_FOLLOW_UP.md](docs/EVALUATION_FOLLOW_UP.md) has the results of live test scenarios.

Most of this could be a fixed sequence of steps. The agent is useful where the next step depends on what the last one found, such as a visit that is already booked.

## Stack

- Frontend: React 18, React Router, Vite, Tailwind CSS
- Backend: FastAPI, SQLAlchemy, Alembic; SQLite locally, Postgres with pgvector supported
- AI: Google Gemini for notes, the assistant and embeddings; Groq Whisper for transcription; Prophet for the forecast

## Run it locally

Needs Python 3.11 and Node 22 or later.

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # add AI keys if you have them
alembic upgrade head            # create the tables
python scripts/seed.py          # add the fictional people and records
uvicorn main:app --reload
```

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173 and [sign in](#sign-in). The API reference is at http://localhost:8000/docs.

`python scripts/seed.py --reset` puts the original data back and moves the visits to today. It deletes every change, and refuses to touch a database that holds other people.

## Settings

The API reads these from the environment or from `backend/.env`. [backend/.env.example](backend/.env.example) explains each one. Never commit the real file.

| Variable | Needed | What it does |
|---|---|---|
| `ENVIRONMENT` | In production | `production` makes the API refuse to start without the next two |
| `SECRET_KEY` | In production | Signs sign-in tokens, 32 characters or more. Changing it signs everyone out |
| `DATABASE_URL` | In production | Postgres address. Empty means a local SQLite file |
| `CORS_ORIGINS` | In production | Address of the website, so that browsers let it use the API |
| `CLIENT_IP_HEADER` | Behind a proxy | Header with the visitor's real address, for the sign-in limits |
| `GEMINI_API_KEYS` | For AI | Notes, assistant and follow-up agent. Separate several keys with commas |
| `GROQ_API_KEY` | For AI | Turns recordings into text |
| `AI_DAILY_LIMIT`, `AI_DAILY_BUDGET_USD` | No | Most AI requests a day (200) and Gemini's estimated daily cost ($0.50) |
| `APP_TIMEZONE`, `TOKEN_HOURS` | No | Hospital time (`Asia/Kolkata`) and length of a sign-in (8 hours) |
| `SEED_PASSWORD` | No | Password of the fictional accounts, `mediflow-2026` in the example file. Empty means a random one |
| `WHATSAPP_ENABLED`, `WHATSAPP_WEBHOOK_URL`, `TWILIO_*` | No | WhatsApp messages. Also needs `pip install -r requirements-whatsapp.txt` |

The website has one setting, `VITE_API_URL`: the address of the API, read when it is built. It ends up in the page, so it is not a place for secrets.

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && ruff check . && pytest
cd frontend && npm run lint && npm test && npm run build
cd frontend && npx playwright install chromium && npm run test:browser
```

Backend tests use a temporary SQLite database. Set `TEST_DATABASE_URL` to an empty Postgres database with pgvector available to run them there. No test calls a real AI service.

The last line runs two journeys in a real browser, against the real build and its own temporary database: a new patient from sign-up to the finished health report, and today's patient from check-in to an empty queue. It needs the Python environment to be active.

`python scripts/check_live.py <api address>` checks a running server from the outside. GitHub Actions also builds the Docker image of the live server, starts it and runs this check on it.

## Deploy

[docs/DEPLOY.md](docs/DEPLOY.md) has the steps, costs and cold-start times for Render and Neon. The API runs as a Docker image, built from [backend/Dockerfile](backend/Dockerfile). [render.yaml](render.yaml) holds the rest of the configuration.

If a new version is broken, use **Rollback** next to the last good deploy on Render's **Deploys** page, then undo the change in Git. The database is not rolled back. [The full steps](docs/DEPLOY.md#rolling-back) cover both, and older versions.

## Logs

The API writes one line per request with the time, a request ID, the path, the status and the duration, but no visitor addresses or search terms. When something breaks, the visitor sees that ID as a reference. Search the log for it to find the error.

## Access rules

- Passwords are hashed with scrypt, and login returns a signed token that lasts 8 hours.
- Somebody who signs up gets no token until an admin approves the profile. Ten wrong passwords lock a username for five minutes.
- The server takes the user's identity from the token, never from an ID sent by the browser, and checks the role on every request.
- A doctor can open only the records of patients with a non-cancelled appointment with them.
- A unique database index stops two people from booking the same slot, and another stops a second note or check-in for the same visit.
- The access log has a line for each time a doctor opened a record, asked the assistant about it, prepared or approved a follow-up, saved a note, or was refused. The line is written before the record is shown. It holds no medical details, and no endpoint changes or deletes it.

## Known limitations

- Request limits are kept in memory, so they reset on restart and assume one server process. The daily spending cap is kept in the database. It is an estimate checked before each request, so requests already running can pass it slightly. It does not cover Groq.
- The follow-up agent understands times written like "in three months", "after ten days" or "next week". For other wording, the doctor chooses the date.
- The assistant can still leave something out or word it badly. The evaluation is small and uses fictional notes.
- On Google's free tier, Google may use what is sent to improve its products. Use fictional data only.
- The allergy check knows seven common medicine families and medicines named on the allergy list. It misses other brands and rarer medicines, and does not check doses or how two medicines act together.
- A medicine stays on the patient's list until a doctor stops it or changes the dose, even if it was prescribed for five days.
- The doctor's dashboard shows a short summary of each of their own patients. The access log does not count this as opening a record.
- Visitors share the published accounts, so they see each other's changes until the nightly restore. Anyone can also block a published username for a few minutes with wrong passwords.
- A patient is not told when their profile is approved, because the app sends no email. They have to try again.
- Signing out clears the token from the browser. There is no server-side revocation or password reset.
- Speech recognition can invent words when a recording is silent or unclear, so transcripts need checking.
- WhatsApp support is off by default because it messages real phones.

## Contributors

Built by [kritikarunam30](https://github.com/kritikarunam30) and [Ajay-ch7](https://github.com/Ajay-ch7).
