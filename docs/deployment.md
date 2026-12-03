# Deploying AirGuard on Vercel

The whole app (React frontend, Express API and risk model) runs as **one Vercel project**,
with a **Neon PostgreSQL** database from the Vercel Marketplace. Both have free tiers.

```
Browser ──▶ https://<your-app>.vercel.app
              ├── /            static React app   (frontend/dist)
              ├── /api/*       Express API        (api/index.js → backend/dist, one serverless function)
              │                  └── risk model runs in Node (backend/src/ml/riskModel.json)
              └── daily cron   /api/system/cron/refresh
                                  │
                                  ▼
                          Neon PostgreSQL (pooled connection)
```

## Why the model runs in Node on Vercel

The Python ML stack (scikit-learn, SciPy, pandas, NumPy) is about **320 MB**, which is more than
Vercel's 250 MB limit for a Python function. So:

1. Training stays in Python: `python ml/train.py`.
2. `train.py` exports the fitted Logistic Regression (all preprocessing statistics, coefficients,
   explanation groups and the model card) to `backend/src/ml/riskModel.json`.
3. The backend runs the identical calculations in TypeScript (`backend/src/services/localRiskModel.ts`).
4. `backend/tests/riskModelParity.test.ts` checks 302 cases against Python's own outputs:
   probabilities agree to within 10⁻⁹, and categories, scores and explanation text match exactly.

The Python FastAPI service still works locally (`ML_PROVIDER=remote`) for demonstrating the
Node ↔ Python REST design.

## What you need

- A GitHub account (to host the code), and a free **Vercel** account (sign in with GitHub).
- About 15 minutes.

## Step 1: Put the code on GitHub

```bash
cd airguard
git add .
git commit -m "AirGuard"
# Create an empty repository on github.com (private is fine), then:
git remote add origin https://github.com/<you>/airguard.git
git branch -M main
git push -u origin main
```

`.env` is in `.gitignore`, so your secrets are not uploaded. Check with `git status` before committing.

## Step 2: Create the Vercel project

1. On vercel.com, choose **Add New… → Project**, then **Import** your `airguard` repository.
2. **Root Directory:** leave it as the repository root (`./`). Do **not** choose `frontend`.
3. **Framework Preset:** *Other*. Leave Build, Output and Install settings as they are, because they come from `vercel.json`.
4. Open **Environment Variables** and add:

| Name | Value |
|---|---|
| `JWT_SECRET` | a long random string (see the command below) |
| `CRON_SECRET` | another long random string |
| `DEMO_ACCOUNT_ENABLED` | `true` |

Generate each secret with:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

5. Click **Deploy**. The build takes about 2 minutes. The site loads, but API calls fail until the
   database exists (Steps 3–4).

## Step 3: Add the database (Neon)

1. In the project, open **Storage → Create Database → Neon (Serverless Postgres) → Continue**.
2. Choose a region **close to India**, e.g. *Singapore (aws-ap-southeast-1)*, and the free plan.
3. Connect it to the project for **all environments**. Vercel adds `DATABASE_URL` (pooled; used by
   the app) and `DATABASE_URL_UNPOOLED` (direct; used for migrations).
4. The API runs in Singapore (`"regions": ["sin1"]` in `vercel.json`), next to the database. Keep both in the same
   region: across continents every request becomes about 1 s slower.

## Step 4: Create the tables (once, from your computer)

In the Neon/Vercel dashboard, copy the value of **`DATABASE_URL_UNPOOLED`**, then:

```powershell
# Windows PowerShell
cd airguard\backend
$env:DATABASE_URL = "postgresql://...unpooled connection string..."
npm run db:migrate
```
```bash
# macOS / Linux
cd airguard/backend
DATABASE_URL="postgresql://...unpooled connection string..." npm run db:migrate
```

Expected output:
```
[INFO] Applying schema.sql ...
[INFO] Schema created
[INFO] Migration applied: 001_rate_limits.sql
[INFO] Seed applied, 10 locations available
```

## Step 5: Redeploy and warm up

1. In **Deployments**, open the latest deployment and choose **⋯ → Redeploy**, so it picks up the database variables.
2. Optional, but makes the first visit fast: fill 31 days of history for all cities now:
   ```bash
   curl -H "Authorization: Bearer <your CRON_SECRET>" https://<your-app>.vercel.app/api/system/cron/refresh
   ```
   This takes 20–40 seconds and returns counts like `"demo":{"ok":10,...}`. Vercel then runs it
   automatically every day at 02:00 UTC (`vercel.json → crons`).

## Step 6: Check it works

| Check | Expected |
|---|---|
| `https://<app>.vercel.app/api/system/status` | `"database":"up"`, `"mlService":"up"`, `"mlProvider":"local"` |
| Open the site → **Try the demo account** | Dashboard with Delhi data, a DEMO banner and 3 example estimates |
| Register a new account → Profile → Health Risk → **Run risk estimate** | A score, category, factors and recommendations |
| Switch **LIVE** in the top bar | Real Open-Meteo data, labelled "LIVE · hourly source" |

## Updating

- **Code changes:** `git push`. Vercel deploys every push to `main` automatically.
- **Retrained model:** `cd ml && python train.py` (this also exports `riskModel.json`), then
  `cd ../backend && npm test` (the parity tests must pass), then commit and push.
- **Schema changes:** add a new file to `database/migrations/` and run `npm run db:migrate` against the unpooled URL.

## How it behaves on the free (Hobby) plan

| Topic | Behaviour |
|---|---|
| Data freshness | No always-on server, so air quality refreshes **when someone opens a page** (if older than ~15 min), plus the daily cron. The UI always shows when data was observed and fetched. |
| First request after idle | The function starts up (~1 s) and Neon wakes up (~1 s). Later requests are fast. |
| New city added | The first view fetches 31 days of history (a few seconds). |
| Rate limits | Login/register (5/min) and predictions (20/min) are counted **in PostgreSQL**, so they hold across all instances. The broad global limit is per instance. |
| Demo account | Shared and read-mostly. Its profile and deletion are locked. Visitors' estimates are visible to other demo visitors (the UI says so). Disable with `DEMO_ACCOUNT_ENABLED=false`. |
| Model | Only Logistic Regression can be exported. If retraining selects another model, the export stops with a clear message, and that model must be served with the Python API instead. |

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Every `/api` call returns 500; function logs say *Invalid environment configuration* | `JWT_SECRET` or `DATABASE_URL` is missing. Add it, then redeploy. |
| `/api/...` returns the website's HTML or 404 | The project's Root Directory is not the repository root, so `vercel.json` was not used. |
| Status shows `"database":"down"` | Neon is not connected to this environment, or Step 4 was skipped. |
| `npm run db:migrate` says the encoding must be UTF8 | Neon databases are UTF8 by default. Check that you used the Neon URL and not a local database. |
| Cron URL returns 401 | The `Authorization` header must be exactly `Bearer <CRON_SECRET>`. |
| "Live air-quality data is currently unavailable" | Open-Meteo did not respond. Switch to **DEMO**, or try again later. |
| Building locally with `vercel build` fails with `EPERM … symlink` on Windows | Windows needs Developer Mode for symlinks. Builds on Vercel run on Linux and are not affected. |

## Deploying from Windows with the Vercel CLI (no GitHub needed)

Recent CLI versions (68+) fail on Windows with
`EPERM … symlink` unless Developer Mode is enabled, and versions below 48 are rejected by Vercel.
Version **48.0.0** works:

```powershell
cd airguard
npx vercel@48.0.0 login              # once
npx vercel@48.0.0 deploy --prod      # build in the cloud and publish
npx vercel@48.0.0 inspect <url>      # status of a deployment
```

After deploying, the CLI prints your production URL (e.g. `https://airguard-xxxx.vercel.app`). Secrets (`JWT_SECRET`, `CRON_SECRET`) and the
Neon variables are stored encrypted in the Vercel project (Settings → Environment Variables).
