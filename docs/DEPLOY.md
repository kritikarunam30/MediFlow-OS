# Deploying

The live site has three parts. [render.yaml](../render.yaml) describes the first two.

| Part | Host | Plan | Cost |
|---|---|---|---|
| API (FastAPI), as a Docker image | Render web service, Singapore | Free: 512 MB, 0.1 CPU | $0 |
| Website (React) | Render static site | Free | $0 |
| Database (Postgres with pgvector) | Neon, Singapore | Free: 1 GB, 100 compute-hours a month | $0 |

Prices and limits were read on 24 December 2026. Check them again before relying on them: [Render free plan](https://render.com/docs/free), [Render prices](https://render.com/pricing), [Neon prices](https://neon.com/pricing).

The database is not on Render because Render deletes free databases after 30 days.

Render builds the image from [backend/Dockerfile](../backend/Dockerfile) at every deploy. You do not need Docker on your computer or an account at an image registry. The website is not in Docker, because Render serves static files for free without a server that sleeps. In a container, visitors would wait for the home page too.

## Cold starts

Render stops a free API after 15 minutes without visitors. The next visitor waits while it starts, which Render says takes about a minute. The website itself never sleeps. The home page opens at once and wakes the API while the visitor reads, and the sign-in page says so if it is still starting.

The app's own share of that wait was about 40 seconds and is now about 20, measured on a laptop limited to a tenth of a core. The AI libraries and the forecast now load in the background after the API is answering, so the first AI answer or forecast after a wake-up can still be slow.

Before showing it to somebody, open the site five minutes early. To avoid cold starts altogether, change `plan: free` to `plan: 0.5c-512mb` in `render.yaml`. That costs $7 a month, charged by the second, so one week is about $1.60.

Neon also pauses the database after 5 idle minutes. It wakes in under a second.

## Steps

You need the repository on GitHub with `render.yaml` on `main`, and the checks on `main` green.

### 1. Database

1. Sign up at [neon.com](https://neon.com) and create a project. Region: **AWS Asia Pacific (Singapore)**. Postgres version: 16, the one the tests use.
2. Click **Connect** and turn **Connection pooling** off. The app keeps its own small pool.
3. Copy the connection string. It contains the password, so paste it only into Render and into the GitHub secret in step 4.

### 2. AI keys

Make new keys for the live site, so that you can revoke them without breaking your own computer.

1. Gemini: [aistudio.google.com/apikey](https://aistudio.google.com/apikey). On the free tier Google may use what is sent to improve its products, so the site must hold fictional data only. If you turn on billing, also set a budget alert.
2. Groq: [console.groq.com/keys](https://console.groq.com/keys).

### 3. API and website

1. Sign up at [render.com](https://render.com) with GitHub and allow access to this repository only.
2. Choose **New > Blueprint**, connect the repository and pick the branch `main`.
3. Render asks for three values: `DATABASE_URL` (from step 1), `GEMINI_API_KEYS` and `GROQ_API_KEY` (from step 2). It creates `SECRET_KEY` itself.
4. Click **Deploy Blueprint**. The first build takes several minutes, because the forecast library is large. The API runs the database migrations when it starts.
5. Look at the two addresses. If Render added letters to a name because it was taken, put the real addresses into `CORS_ORIGINS` and `VITE_API_URL` in `render.yaml` and push that to `main`.

### 4. The data

A nightly GitHub job, [restore-data.yml](../.github/workflows/restore-data.yml), fills the database with the fictional data and later puts it back in its original state. That undoes whatever visitors changed and moves the visits to today.

1. On GitHub, open the repository's **Settings > Secrets and variables > Actions** and click **New repository secret**. Name: `DATABASE_URL`. Value: the connection string from step 1.
2. Open **Actions > Restore the data** and click **Run workflow**. The site has no accounts before this has run once.

It then runs every night at about 2:00 in India. GitHub can start it late, and pauses schedules in a public repository after 60 days without activity. Run it by hand on the morning of an interview, but not during one: it signs everyone out and deletes new sign-ups.

### 5. Check it

```bash
cd backend
python scripts/check_live.py https://mediflow-os-api.onrender.com https://mediflow-os.onrender.com --ai
```

This signs in as every role, opens their screens, confirms they are refused the others, books, moves and cancels a visit, signs up a patient and declines them, and tries the forecast, the microphone connection, the assistant, the follow-up agent and the scribe. `--ai` uses a few AI requests.

## How it works

- **Deploying:** every push to `main` that passes the checks is deployed.
- **Migrations** run when the container starts, in [start.py](../backend/start.py), because Render's separate migration step needs a paid plan. If a migration fails, the new version does not start and the old one keeps running. While a new version starts, the old one runs on the new tables. Migrations should therefore only add things, or be split over two deploys.
- **Secrets** reach the API only when it runs. The Dockerfile never asks for them, so they are not in the image, and `.dockerignore` keeps `.env` files and local databases out of it.
- **Health checks:** Render asks `/live` every few seconds. It does not touch the database, so the database can still sleep, and a database outage does not restart a running API. An API that has to wake up during an outage cannot start until the database is back. `/health` also asks the database, for a person or a monitor.
- **One process:** request limits are kept in memory, so the API must stay a single instance with a single worker.
- **Visitor addresses:** sign-in limits use the address Cloudflare reports. `X-Forwarded-For` is ignored, because visitors can write anything in it.
- **Fresh data:** the nightly job rebuilds it in one transaction, so a failure leaves the old data in place. It refuses a database that holds people but not the original accounts.

## Rolling back

1. In Render, open the API service and its **Deploys** page. Click **Rollback** next to the last deploy that worked, then **Rollback to this deploy**. It reuses the old build, so it is quick. It also turns off automatic deploys.
2. Undo the change on GitHub: open the merged pull request, click **Revert** and merge the pull request it creates. Otherwise the next deploy brings the problem back.
3. When the checks on `main` pass, turn automatic deploys on again in the service's **Settings**.
4. Run the check from step 5 above.

If there is no **Rollback** button, start at step 2. Render keeps the builds of a free API for 7 days. Its documentation does not say whether websites can be rolled back, so for the website start at step 2 as well.

**The database stays as it is.** The old version sees that the database is ahead of it, writes that in the log and leaves it alone. Old code runs on newer tables as long as migrations only add things. If a migration itself is the problem, `alembic downgrade -1` with the live `DATABASE_URL` undoes the last one and **deletes the data in the tables it added**. Only fictional data is lost, and the nightly job fills it in again.

[Render's page about rollbacks](https://render.com/docs/rollbacks) was read on 24 December 2026.

## Trying the image on your computer

This is optional and needs [Docker Desktop](https://www.docker.com/products/docker-desktop/). GitHub builds the image and tests it with 512 MB of memory for every pull request.

```bash
cd backend
docker build -t mediflow-api .
docker run --rm --name mediflow -p 8000:10000 --env-file .env -e ENVIRONMENT=development -e DATABASE_URL=sqlite:////tmp/mediflow.db mediflow-api
```

Then, in a second terminal, add the fictional people with `docker exec mediflow python scripts/seed.py` and start the website with `npm run dev`. The data is inside the container and is gone when it stops.

## If something goes wrong

| What you see | Likely cause |
|---|---|
| The build works, but the API does not start | The last lines of the log name the problem: `DATABASE_URL` is wrong or missing, `SECRET_KEY` was removed, or a migration failed |
| The sign-in page keeps saying the server is starting | `VITE_API_URL` or `CORS_ORIGINS` does not match the real address |
| Every sign-in is refused | The data is missing: run **Restore the data** on GitHub (step 4) |
| The assistant says it is not set up | `GEMINI_API_KEYS` is empty |
| A page says "Something went wrong on our side" with a reference | Search the service's **Logs** for that reference. The error is on the lines next to it |
| A new version is broken | See [Rolling back](#rolling-back) |
