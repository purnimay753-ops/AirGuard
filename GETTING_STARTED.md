# Getting started with AirGuard

AirGuard is an air-quality monitoring and **model-estimated** respiratory-risk web app
(React + Express + PostgreSQL, with an ML model trained in Python).
It is not a medical diagnosis tool.

This guide gets you from the zip file to a running app on your computer, then to your own Vercel deployment.

---

## 1. What you need

| Tool | Why | Check |
|---|---|---|
| **Node.js 20 or newer** | runs the backend and frontend | `node -v` |
| **PostgreSQL 16** (either **Docker Desktop** *or* a normal PostgreSQL install) | the database | `docker -v` or `psql --version` |
| Python 3.12+ (*optional*) | only to retrain the ML model | `python --version` |

The trained model is included, so **Python is not needed to run the app**.

---

## 2. Run it on your computer

Open a terminal in the unzipped `airguard` folder.

### Step 1: Create your settings file

```bash
node scripts/create-env.mjs
```

This creates `.env` with new random secrets. Never share or upload `.env`.

### Step 2: Start the database

**Option A: Docker (easiest)**

```bash
docker compose up -d db
```

**Option B: PostgreSQL installed normally.** Open `.env` and copy the value after `POSTGRES_PASSWORD=`. Then, in `psql`
or pgAdmin, logged in as the `postgres` superuser, run:

```sql
CREATE ROLE airguard LOGIN PASSWORD 'paste-the-password-from-.env';
CREATE DATABASE airguard OWNER airguard ENCODING 'UTF8' TEMPLATE template0;
```

`ENCODING 'UTF8'` matters on Windows. Without it, saving some results fails.

### Step 3: Start the backend (terminal 1)

```bash
cd backend
npm install
npm run db:migrate
npm run dev
```

You should see:

```
[INFO] Connected to PostgreSQL
[INFO] AirGuard API listening on http://localhost:4000 (development)
[INFO] Refresh cycle done: demo 10 ok/0 failed …
```

The first start downloads and generates 31 days of history (about 15 seconds).

### Step 4: Start the frontend (terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**. Click **Try the demo account**, or create an account.
Use the **LIVE / DEMO** switch in the top bar to change data source. Live data comes from Open-Meteo, so it needs internet access.

### Optional: run the tests

```bash
cd backend && npm test                      # needs the database running
cd ml && python -m pytest -q                # needs the Python setup in ml/README.md
```

---

## 3. Deploy it on your own Vercel account (free)

Everything (website, API and model) runs as **one Vercel project**, with a free **Neon** PostgreSQL database.
The full guide is in **[docs/deployment.md](docs/deployment.md)**. In short:

1. Create a free account at vercel.com.
2. Put the code on Vercel, in one of two ways:
   - **GitHub:** upload the project to a GitHub repository, then in Vercel choose **Add New → Project → Import**.
     Keep **Root Directory** as the repository root.
   - **CLI:** in the `airguard` folder, run `npx vercel@48.0.0 login`, then `npx vercel@48.0.0 deploy --prod`.
     On Windows use version 48.0.0 exactly; newer versions fail there unless Developer Mode is on.
3. In the Vercel project, open **Storage → Create Database → Neon** (free plan) and connect it to the project.
4. In **Settings → Environment Variables**, add `JWT_SECRET` and `CRON_SECRET`, each a long random string:
   `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
5. Create the tables once from your computer, using the database's **`DATABASE_URL_UNPOOLED`** value:
   ```powershell
   cd backend
   $env:DATABASE_URL = "postgresql://...unpooled..."   # macOS/Linux: DATABASE_URL="..." npm run db:migrate
   npm run db:migrate
   ```
6. **Redeploy.** Your site is live at the URL Vercel shows.

**Region:** `vercel.json` runs the API in Singapore (`"regions": ["sin1"]`). Create the Neon database in
the **same region**. If you are far from Singapore, change both to a region near you. A database on
another continent makes every request about 1 second slower.

---

## 4. Where things are

| Folder | Contents |
|---|---|
| `frontend/` | React + TypeScript + Tailwind dashboard |
| `backend/` | Express + TypeScript API, AQI engine, alerts, and the exported risk model (`src/ml/riskModel.json`) |
| `ml/` | Python training pipeline, synthetic dataset generator and data card, notebook, FastAPI service |
| `database/` | PostgreSQL schema, seed data, migrations |
| `docs/` | deployment guide |
| `api/index.js`, `vercel.json` | Vercel configuration |

---

## 5. Common problems

| Problem | Fix |
|---|---|
| `Invalid environment configuration` when starting the backend | Run `node scripts/create-env.mjs` in the project folder (Step 1). |
| `PostgreSQL is not reachable` | Start the database (Step 2), and check that `DATABASE_URL` in `.env` matches its password and port. |
| `db:migrate` says the encoding must be UTF8 | Recreate the database with `ENCODING 'UTF8' TEMPLATE template0` (Step 2, Option B). |
| Port 5432 is already in use (Docker) | Another PostgreSQL is running. Stop it, or change `POSTGRES_PORT` and `DATABASE_URL` in `.env`. |
| "Live air-quality data is currently unavailable" | Open-Meteo could not be reached. Switch to **DEMO** mode. |
| Risk estimate needs a profile | Fill in the **Profile** page first (not needed for the demo account). |
