# AirGuard — AQI Monitoring & Respiratory Health Risk Estimation

> **Disclaimer:** AirGuard provides an environmental and respiratory-risk *estimate* for
> educational/informational purposes. It is **not** a medical diagnosis and must not replace
> professional medical advice.

> **New here? Start with [GETTING_STARTED.md](GETTING_STARTED.md)**: run it locally in 4 steps, then deploy to your own Vercel.

B.Tech final-year project: a full-stack platform that monitors air quality (live or simulated),
and uses a trained machine-learning model to estimate a user's respiratory health risk with
explanations and preventive recommendations.

| Layer | Stack |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, Recharts, Lucide |
| Backend | Node.js, Express, TypeScript, zod, JWT, bcrypt |
| Database | PostgreSQL 16 |
| ML | Python 3.12, scikit-learn, pandas, FastAPI, joblib, SHAP |

## Project status

| Phase | Scope | Status |
|---|---|---|
| 0 | Monorepo, database schema, Docker (DB) | ✅ Done |
| 1 | Backend core: config, errors, validation, security, auth | ✅ Done |
| 2 | Air-quality engine (CPCB AQI, live + demo providers, scheduler, alerts) | ✅ Done |
| 3 | ML training pipeline | ✅ Done |
| 4 | ML service + prediction API | ✅ Done |
| 5–6 | Frontend: shell, auth, Dashboard, Air Quality | ✅ Done |
| 7–8 | Frontend: Health Risk, Profile, History, Analytics, Alerts, Settings | ✅ Done |
| 9 | Deployment: Vercel + Neon, model exported to Node, demo account | ✅ Done |
| 10 | Documentation, report, viva | ⏳ Next |

## Prerequisites

- Node.js 20+ (`node -v`)
- **One of:** Docker Desktop **or** PostgreSQL 16 installed locally
- Python 3.12 (from Phase 3)

## Setup

### 1. Environment file

```bash
node scripts/create-env.mjs
```

This creates `.env` from `.env.example` with fresh random secrets (`JWT_SECRET`, database password, etc.).

### 2. Database

**Option A — Docker (recommended)**

```bash
docker compose up -d db
docker compose ps          # STATUS should show "healthy"
```

The schema and seed data are applied automatically on first start.

**Option B — Local PostgreSQL**

Create the role and database (in `psql` as the postgres superuser, using your own password):

```sql
CREATE ROLE airguard LOGIN PASSWORD 'your_password';
CREATE DATABASE airguard OWNER airguard ENCODING 'UTF8' TEMPLATE template0;  -- UTF8 is required
```

Then apply the schema:

```bash
cd backend
npm install
npm run db:migrate
```

Expected output: `Schema created` and `Seed applied, 10 locations available`.

### 3. ML (training; the Python service is optional)

By default (`ML_PROVIDER=local`) the backend runs the exported model itself, so **no Python
process is needed to use the app**. Python is used to train/export the model, and optionally to run
the FastAPI service (`ML_PROVIDER=remote`) to demonstrate the Node ↔ Python REST design.

```bash
cd ml
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python generate_data.py && python train.py     # trains AND exports backend/src/ml/riskModel.json
python -m uvicorn src.api:app --port 8000      # only for ML_PROVIDER=remote
```

Expected output: `Loaded model rsk-…-logistic (Logistic Regression)` and `Uvicorn running on http://127.0.0.1:8000`.
The service reads `ML_SERVICE_TOKEN` from the root `.env`, so it only accepts calls from the backend.

### 4. Backend (in a second terminal)

```bash
cd backend
npm install
npm run dev
```

Expected output:

```
[INFO] Connected to PostgreSQL
[INFO] AirGuard API listening on http://localhost:4000 (development)
[INFO] Scheduler started: refreshing every 10 minutes
[INFO] ML model registered: rsk-…-logistic (Logistic Regression)
[INFO] Refresh cycle done: demo 10 ok/0 failed …, live 10 ok/0 failed …
```

With `ML_PROVIDER=remote`, if the Python service is not running, everything except new risk estimates keeps working.

### 5. Frontend (third terminal)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173**, create an account, and use the **LIVE / DEMO** switch in the top bar.
In development, Vite forwards `/api` to the backend on port 4000, so no API URL or key appears in frontend code.

## Deployment

The app is deployed on **Vercel** (frontend, API and model in one project) with a **Neon** PostgreSQL
database. Step-by-step guide: **[docs/deployment.md](docs/deployment.md)**.

## Quick API test

```bash
curl http://localhost:4000/api/system/status

curl -X POST http://localhost:4000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@example.com","password":"Airguard123","displayName":"Demo"}'

curl http://localhost:4000/api/auth/me -H "Authorization: Bearer <token from register>"

# Air quality (uses your selected mode: demo by default)
curl "http://localhost:4000/api/air-quality/current?locationId=3" -H "Authorization: Bearer <token>"
curl "http://localhost:4000/api/air-quality/history?range=7d" -H "Authorization: Bearer <token>"

# Switch to live data and make Delhi your home location (enables alerts for it)
curl -X PUT http://localhost:4000/api/settings -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d '{"dataMode":"live","defaultLocationId":3}'

curl http://localhost:4000/api/alerts -H "Authorization: Bearer <token>"

# Health profile, then a risk estimate (requires the ML service)
curl -X PUT http://localhost:4000/api/health-profile -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d '{"age":58,"gender":"male","smokingStatus":"current",
  "activityLevel":"light","occupationExposure":"outdoor","outdoorHoursPerDay":7,"hasAsthma":false,
  "hasCopd":true,"hasAllergies":false,"priorRespiratoryIssues":true}'

curl -X POST http://localhost:4000/api/predictions -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" -d '{"symptoms":{"coughFrequency":2,"shortnessOfBreath":true,
  "wheezing":false,"chestDiscomfort":false,"recentSymptoms":true}}'
```

## Data modes

| Mode | Source | Resolution | Notes |
|---|---|---|---|
| **Live** | [Open-Meteo](https://open-meteo.com) air-quality + weather APIs (no key) | Hourly | CAMS model data (~11–40 km grid), not ground stations. PM10 is often underestimated by the model. |
| **Demo** | Built-in deterministic simulator | 10 minutes | Clearly labelled "DEMO DATA". Realistic daily/seasonal patterns. Not real measurements. |

On first start the server backfills **31 days** of history for every tracked city in both modes
(takes ~15 s), then refreshes every `AQ_FETCH_INTERVAL_MINUTES`. AQI is computed with the
**CPCB (Indian NAQI)** method from 24-hour (PM2.5, PM10, NO₂, SO₂) and 8-hour (CO, O₃) averages.

## Tests

```bash
cd backend
npm test        # requires the database to be running and migrated
```

## Repository layout

```
airguard/
├── backend/     Express + TypeScript REST API
├── frontend/    React dashboard (Phase 5+)
├── ml/          Training pipeline + FastAPI inference service (Phase 3+)
├── database/    schema.sql, seed.sql
├── docs/        Architecture, API, ML, report, viva (Phase 10)
└── docker-compose.yml
```
