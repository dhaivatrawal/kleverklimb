# Deploying KleverKlimb

Three pieces: **frontend** (Vercel, free), **backend** (Render), **database** (managed Postgres, free tier).

The backend is a long-running Python/FastAPI app — it CANNOT run on Vercel.
Vercel hosts the React frontend only.

---

## 0. Prerequisites
- Code pushed to GitHub (see the push steps below).
- An AI provider key (e.g. `ANTHROPIC_API_KEY`).
- Accounts: GitHub, Render, Vercel, and a Postgres provider (Supabase or Neon).

---

## 1. Database — managed Postgres (free)
Pick ONE:
- **Supabase** (supabase.com): New project → Settings → Database → copy the
  connection string (URI). It looks like `postgresql://...`.
- **Neon** (neon.tech): New project → copy the connection string.

Keep this URL — it goes into Render as `DATABASE_URL`.
The app creates its tables automatically on first boot (`init_db()`), so there
is no migration step to run.

---

## 2. Backend — Render
1. Render → **New +** → **Web Service** → connect your GitHub repo.
2. Settings:
   - **Root Directory:** (leave blank — repo root)
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn api.main:app --host 0.0.0.0 --port $PORT`
   - **Instance Type:** **Starter ($7/mo)** for always-on (no cold starts), or
     **Free** if you accept it sleeping after 15 min idle.
3. **Environment variables** (Environment tab) — see `.env.production.example`:
   - `ANTHROPIC_API_KEY` = your real key
   - `DEFAULT_PROVIDER` = `anthropic`
   - `DATABASE_URL` = the Postgres URL from step 1
   - `JWT_SECRET` = a long random string
     (`python -c "import secrets;print(secrets.token_hex(32))"`)
   - `CORS_ORIGINS` = your Vercel URL (fill in after step 3), e.g.
     `https://your-app.vercel.app`
4. Create the service. Note the URL, e.g. `https://kleverklimb-api.onrender.com`.
5. Health check: open `https://<your-render-url>/api/health` → should return
   `{"status":"ok"}`.

(Alternatively, use the included `render.yaml` via **New + → Blueprint**.)

---

## 3. Frontend — Vercel
1. Vercel → **Add New** → **Project** → import your GitHub repo.
2. Settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** Vite (auto-detected)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. **Environment variable:**
   - `VITE_API_BASE` = `https://<your-render-url>/api`
4. Deploy. Note the URL, e.g. `https://your-app.vercel.app`.
5. Go back to Render and set `CORS_ORIGINS` to this Vercel URL, then redeploy
   the backend (or it will block the browser's API calls).

---

## 4. Create an admin account (for the R&D Metrics area)
The R&D page is admin-only. After the backend is live, create an admin either
locally against the production DB, or add a one-off step. Locally:
```
DATABASE_URL="postgresql://...prod..." venv/bin/python scripts/make_admin.py you@example.com --password "yourpass" --create
```
Regular users just register through the app's login screen.

---

## Notes
- SQLite is for local dev only. On Render it would reset on every redeploy, so
  production MUST use the Postgres `DATABASE_URL`.
- Uploaded files (evidence / training docs) are stored on the backend's disk.
  Render's disk is ephemeral on redeploy; for a demo this is fine, for real
  persistence add a Render Disk or object storage later.
