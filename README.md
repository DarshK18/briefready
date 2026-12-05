# BriefReady

BriefReady turns vague client project messages (WhatsApp, Slack, Email) into an evidence-linked brief with **CONFIRMED**, **UNCLEAR**, and **MISSING** items, a deliverables checklist, prioritized client questions (`P1`/`P2`/`P3`), and an approval-gated outreach panel.

## Stack

- **Frontend:** React 19, TypeScript, Vite (`src/`)
- **Backend:** Python 3.12, FastAPI, Pydantic v2 (`backend/`, managed locally via `uv` in `.venv/`)
- **Hybrid AI & Rules Pipeline:**
  1. Input guardrails (20,000-char cap, empty/one-word rejection, prompt-injection scan, reversible PII redaction)
  2. Deterministic Unicode regex rules layer (`backend/rules.py`) for dates, budgets, counts, links, and English/Hinglish ambiguity (`jaldi`, `kal`, `kal tak`, `fatafat`, etc.)
  3. Local multilingual MiniLM (`paraphrase-multilingual-MiniLM-L12-v2` via `sentence-transformers`) + tenant-filtered **Qdrant** vector storage (`backend/embeddings.py`) for lexicon matching and project snapshot history
  4. Two-call **Gemini** pipeline (`backend/gemini_client.py` + `backend/analyzer.py`) with `MEANING FIRST` semantic instructions and deterministic quote verification against the original immutable snapshot (if Gemini is unavailable, rules results are shown with `not analysed yet` and Retry)
- **Persistence:** Local SQLite (`./data/briefready.db`) + local disk Qdrant (`./data/qdrant`), zero external cloud DB required locally

## Running Locally (Zero Global Pollution)

1. **Install local Python & Node dependencies:**
   ```powershell
   uv sync
   npm ci
   ```
2. **Create `.env` (optional for rules-only mode; set `GEMINI_API_KEY` for AI calls):**
   ```powershell
   Copy-Item .env.example .env
   ```
3. **Run in one command (FastAPI serving API + built React UI on `http://127.0.0.1:8000`):**
   ```powershell
   npm run build
   uv run uvicorn backend.main:app --host 127.0.0.1 --port 8000
   ```
   Or run backend + Vite HMR side by side during development:
   ```powershell
   # Terminal 1 (API on :8000)
   uv run uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
   # Terminal 2 (Frontend on :5173 proxying /api -> :8000)
   npm run dev
   ```
4. **Run tests & checks:**
   ```powershell
   uv run pytest -v
   npm run lint
   npm run build
   ```

## Deploying (Railway) & Admin Login

- **Admin credentials are environment variables, not code.** Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the platform's Variable settings (Railway: **Settings → Variables**, or the `RAILWAY_` service variables). They are read from the environment at startup — never from `.env`, and never from the Git repo (`.env` is git-ignored for a reason). Pushing code to GitHub does **not** update these on Railway.
- **First deploy:** the admin account is seeded only if the database has no `admin` role yet, and the seeded admin is forced to change the password on first sign-in. So use the Railway variables to set the email you want, then log in on `/admin/login` with that email and the variable's password — the app will ask you to set a new password.
- **Already-seeded database:** changing `ADMIN_EMAIL` / `ADMIN_PASSWORD` does not modify an existing admin automatically. To deliberately reset the sole admin account, update those values in `.env`, then run `uv run python -m backend.admin_reset` from the project directory. This resets the password, updates the email, invalidates the account's existing sessions, and requires a password change at next sign-in. It refuses to guess if the database has multiple admins or the email is already used. Run it against the same `DATABASE_PATH` as the app; for Railway, use the service's configured variables and the same attached database/volume.

## Access & Security Model

- **Judge / Guest Access:** Opening `/` or `/app` opens straight into the Workspace using an auto-provisioned, scoped guest session (`httpOnly`, `SameSite=Lax` cookie + CSRF token) with zero sign-in wall.
- **Registered Users & Admin:** Optional `/login`, `/register`, `/profile`, and `/admin/login` (seeded from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`, forcing password change on first sign-in).
- **Guardrails & Tenant Isolation:** Every project, snapshot, review log, contact, outreach record, glossary term, and Qdrant vector query is strictly isolated by verified `user_id`. Every outbound message requires exact-text SHA-256 approval before opening/sending (`Email` via SMTP or `mailto:`, `WhatsApp` prefilled link, `Slack` Web API/Webhook with `sent == approved` verification).
