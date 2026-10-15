# Deploying KleverKlimb

Stack: **backend + frontend on Render**, **database on Supabase** (free Postgres).

- Backend = a long-running Python/FastAPI process → Render **Web Service** ($7/mo always-on).
- Frontend = the React build → Render **Static Site** (free, never sleeps).
- Database = Supabase Postgres (free tier, does not expire).

You can deploy either by pointing Render at the included `render.yaml`
(New + → Blueprint), or by creating the two services manually as below.

---

## 0. Prerequisites
- Code pushed to GitHub (done): https://github.com/dhaivatrawal/kleverklimb
- An AI provider key (e.g. `ANTHROPIC_API_KEY`).
- Accounts: Render and Supabase.

---

## 1. Database — Supabase Postgres (free)
1. Go to supabase.com → **New project**. Pick a region (London/EU for a UK app).
2. Set a strong database password (save it).
3. After it provisions: **Project Settings → Database → Connection string → URI**.
   Copy the `postgresql://...` string. It looks like:
   `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-0-eu-west-2.pooler.supabase.com:6543/postgres`
4. Replace `[YOUR-PASSWORD]` in that string with the password from step 2.
   This full string is your `DATABASE_URL`.

The app creates all its tables automatically on first boot (`init_db()`), so
there is no migration to run.

> Tip: use the connection string labelled **"Connection pooling" / "Transaction"**
> (port 6543) for a web app — it handles many short connections well.

---

## 2. Backend — Render Web Service
1. Render → **New +** → **Web Service** → connect the GitHub repo.
2. Settings:
   - **Root Directory:** (leave blank — repo root)
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn api.main:app --host 0.0.0.0 --port $PORT`
   - **Instance Type:** **Starter ($7/mo)** (always-on). "Free" also works but
     sleeps after 15 min idle → slow first load for unattended reviewers.
3. **Environment variables** (see `.env.production.example`):
   - `ANTHROPIC_API_KEY` = your real key
   - `DEFAULT_PROVIDER` = `anthropic`
   - `DATABASE_URL` = the Supabase URL from step 1
   - `JWT_SECRET` = a long random string
     (`python -c "import secrets;print(secrets.token_hex(32))"`)
   - `JWT_EXPIRE_MINUTES` = `10080`
   - `CORS_ORIGINS` = your frontend URL (fill in after step 3)
4. Create. Note the URL, e.g. `https://kleverklimb-api.onrender.com`.
5. Check health: open `https://<backend-url>/api/health` → `{"status":"ok"}`.

---

## 3. Frontend — Render Static Site (free)
1. Render → **New +** → **Static Site** → same GitHub repo.
2. Settings:
   - **Root Directory:** `frontend`
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `dist`
3. **Environment variable:**
   - `VITE_API_BASE` = `https://<backend-url>/api`  (from step 2)
4. **Redirect/Rewrite rule** (so React Router routes work):
   - Add a rule: **Source** `/*` → **Destination** `/index.html` → **Action** Rewrite.
   (The `render.yaml` already includes this if you used the Blueprint.)
5. Create. Note the URL, e.g. `https://kleverklimb-web.onrender.com`.

---

## 4. Connect the two (CORS)
Go back to the **backend** service → Environment → set:
- `CORS_ORIGINS` = your static site URL from step 3 (no trailing slash),
  e.g. `https://kleverklimb-web.onrender.com`

Save → the backend redeploys. Without this the browser blocks the frontend's
API calls.

---

## 5. Create an admin account (for the R&D Metrics area)
The R&D page is admin-only; normal users just register in the app. To make an
admin against the production database, run locally with the prod DATABASE_URL:
```
DATABASE_URL="postgresql://...supabase..." venv/bin/python scripts/make_admin.py you@example.com --password "yourpass" --create
```

---

## Notes
- SQLite is for local dev only. Production MUST use the Supabase `DATABASE_URL`
  (Render's disk resets on redeploy).
- Uploaded files (evidence / training docs) sit on the backend's disk, which is
  ephemeral on Render redeploys. Fine for a demo; add a Render Disk or object
  storage for durable file persistence later.
- Order matters: database (1) → backend (2) → frontend (3) → set CORS (4).
