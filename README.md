<div align="center">

<img src="docs/hero-banner.svg" alt="BriefReady — Evidence-Linked Scope & Brief Reviewer" width="100%" />

<br />
<br />

[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white)](pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-API-009688?style=flat-square&logo=fastapi&logoColor=white)](backend/main.py)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=121212)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](tsconfig.json)
[![SQLite + Qdrant](https://img.shields.io/badge/Storage-SQLite%20%2B%20Qdrant-03aa5c?style=flat-square)](backend/db.py)
[![Gemini 2-Pass](https://img.shields.io/badge/AI-Gemini%202--Pass%20%2B%20MiniLM-f386a1?style=flat-square)](backend/analyzer.py)

<p>
  <strong>BriefReady turns messy client messages into an evidence-linked brief you can quote from.</strong><br />
  No guessed deadlines. No invented page counts. Every requirement is proven against exact client quotes — or flagged honestly for confirmation.
</p>

[Why BriefReady](#what-is-briefready-plain-english-guide) ·
[Demo Walkthrough](#live-demo-walkthrough-try-in-60-seconds) ·
[3D Architecture](#3d-system-architecture) ·
[Component Workflow](#component-workflow) ·
[How to Run](#how-to-run-the-project-step-by-step) ·
[Configuration & Admin](#environment-variables--admin-guide) ·
[Tests & Eval](#testing-linting--evaluation)

</div>

---

## What Is BriefReady? (Plain-English Guide)

When a client sends a WhatsApp, Slack, or Email message like *"Make a modern website quickly for my business, budget is 2 lakh"*, project teams usually run into two traps: either they **assume details the client never agreed to**, or they miss **hidden scope gaps** until after quoting.

BriefReady fixes this inside a **3-pane side-by-side workspace**:

| What It Reads | What It Separates | Why Beginners & Teams Love It |
| :--- | :--- | :--- |
| Messy plain text **or** pasted WhatsApp / Slack exports | 🟢 **CONFIRMED** — concrete requirement verified character-for-character in the original text | Never turns vague wishes into fake facts; shows the **exact quote** + one-line reason |
| English **and** Hinglish terms (`jaldi`, `kal`, `kal tak`, `fatafat`) | 🩷 **UNCLEAR** — stated wording that is subjective, ambiguous, or lacks measurable metrics | Highlights vague phrases directly inside the original wording and links them to clarifying questions |
| Missing SRS / FRD project essentials | 🔴 **MISSING** — important decisions the client completely omitted (deadline, domain, pages, payments) | Marks unresolved items cleanly as **`To be confirmed`** and builds a ready-to-send client question list |

> [!TIP]
> **Works even with zero API key!** If you don't have a `GEMINI_API_KEY` yet, BriefReady still runs locally using its deterministic Unicode rules engine (`backend/rules.py`) and local multilingual MiniLM embeddings (`backend/embeddings.py`), tagging the snapshot as `not analysed yet` with a one-click **Retry** once you add a key.

---

## Live Demo Walkthrough (Try in 60 Seconds)

BriefReady has **no sign-in wall for the workspace**. As soon as you start the server and open **`http://127.0.0.1:8000`** (or `/app`), the backend creates an isolated guest session automatically.

<div align="center">
  <img src="docs/demo-preview.svg" alt="BriefReady 3-Pane Workspace Demo Preview" width="100%" />
</div>

### Copy-Paste Sample Request to Try Right Now

Paste this message into **Pane A**, leave **WhatsApp** selected, and click **Analyze Request**:

```text
Hi, I need a dental clinic booking website quickly.
It should have 4 pages: Home, Services, Doctors, Contact.
I will provide the clinic photos myself.
Payments by card and UPI. Budget is INR 2 lakh.
Please make it modern and simple.
```

### What Happens Across the 3 Panes

1. **Pane A — `Request & Original Wording`**
   - Pick **WhatsApp**, **Slack**, **Email**, or switch to **WhatsApp / Slack import** to paste raw chat threads, filter participants, and untick irrelevant banter.
   - Use **Auto-name / Match prompt…** (or **Create**, **Rename**, **Modify**, **Delete**) to organize requests into versioned projects (`v1`, `v2`, ...).
   - After analysis, your **original message remains read-only** below the editor with color-coded spans:
     - **Green underline** = verified `CONFIRMED` quote (`"4 pages: Home, Services, Doctors, Contact."`, `"Budget is INR 2 lakh."`)
     - **Pink highlight** = flagged `UNCLEAR` phrase (`"quickly"`, `"modern"`, `"simple"`)
   - Click any highlighted phrase in Pane A to scroll right to its review card in Pane B (and vice versa).

2. **Pane B — `Review (Confirmed · Unclear · Missing)`**
   - Displays detected project profile badges (project type, business domain, scope size) and your **Ready to Quote %** score.
   - Lists every extracted point with its label badge, dimension, exact quote, and a mandatory **one-line reason (`dev_note`)**.
   - Lets you refine the audit:
     - Click **Edit / override** on any card to update its wording or switch labels (`CONFIRMED` ↔ `UNCLEAR` ↔ `MISSING` — both UI and API require a non-empty one-line reason and log the change in **Review change log**).
     - Click **Reject** to drop false positives.
     - Click **Save term** or tag detected Hinglish/custom words as `vague` or `clear` inside your personal **Glossary** so future analyses recognize your team's terminology via MiniLM.

3. **Pane C — `Brief & Questions` & Outreach**
   - **Draft Brief & Deliverables Checklist tab**: Edit confirmed scope sections and deliverables inline; click **Confirm** on any `To be confirmed` gap once a client clarifies it on a call to resolve it into the confirmed brief.
   - **Prioritized Client Questions tab**: Organized automatically into **`P1` (Needed before quoting)**, **`P2` (Scope clarity)**, and **`P3` (Logistics)** so you never overwhelm the client.
   - **Approval-Gated Outreach (`OutreachPanel`)**: Choose a saved contact and channel (`Email`, `WhatsApp`, `Slack`), edit your message, approve the **exact message SHA-256 hash**, and dispatch safely — the backend blocks sending if a single character changed after approval.
   - **Export anytime**: Copy plain text / Markdown brief, or download the full project snapshot bundle as JSON (`GET /api/projects/{id}/export`).

- `backend/main.py` — `support_service.py`: Help chatbot, problem-only guardrails, typed support tickets & per-user ticket IDs (`support_tickets` table)
  - Note: **Node.js is used only at build/dev time** (`npm run build` / `vite`) to compile `src/` into `dist/`. Once built, FastAPI (`uvicorn backend.main:app`) runs and serves the entire app cleanly in Python without needing a Node.js backend process.

<details>
<summary><strong>Want to test WhatsApp/Slack multi-date or budget parsing too?</strong> Expand sample chat import</summary>

Switch Pane A to **WhatsApp / Slack import** and paste:

```text
[04/12/26, 10:15 AM] Priya (Clinic Owner): We need an online appointment portal for 2 branches in Pune.
[04/12/26, 10:17 AM] Priya (Clinic Owner): Doctors list and diagnostic report PDF download must be included.
[04/12/26, 10:20 AM] Dr. Kulkarni: Go-live on 15 March 2027. Domain is lotushealth.in.
[04/12/26, 10:22 AM] Dr. Kulkarni: Actually launch by 30 April 2027 instead, keep budget INR 8 to 10 lakh.
```

BriefReady parses each sender cleanly, detects contradictory deadlines (`15 March 2027` vs `30 April 2027`) as conflicts, treats budget ranges (`INR 8 to 10 lakh`) accurately without false conflict noise, and lets you filter items by sender.

</details>

---

## 3D System Architecture

BriefReady follows a **4-tier local-first architecture** designed so neither an unverified LLM output nor untrusted client input can leak across users or enter a quote unchecked.

<div align="center">
  <img src="docs/architecture-3d.svg" alt="BriefReady 3D Isometric System Architecture" width="100%" />
</div>

### How the 4 Architectural Tiers Fit Together

| Tier | Component & Tech Stack | Core Files | Key Responsibilities |
| :--- | :--- | :--- | :--- |
| **1. Presentation UI** | React 19, TypeScript, Vite (`:5173` dev / static `dist/`) | [`src/pages/Workspace.tsx`](src/pages/Workspace.tsx), [`Triage.tsx`](src/components/workspace/Triage.tsx), [`DraftPanel.tsx`](src/components/workspace/DraftPanel.tsx), [`OutreachPanel.tsx`](src/components/workspace/OutreachPanel.tsx), [`AnnotatedMessage.tsx`](src/components/workspace/AnnotatedMessage.tsx) | 3-pane split workspace, workspace-wide search bar, Light/Dark themes (`data-theme`), Guest workplace, Auth pages, and `/admin/*` management screens |
| **2. API & Security Gateway** | Python 3.12, FastAPI, Pydantic v2 (`:8000`) | [`backend/main.py`](backend/main.py), [`backend/security.py`](backend/security.py), [`backend/guardrails.py`](backend/guardrails.py) | `httpOnly` + `SameSite=Lax` cookie auth, CSRF checks, strict `user_id` tenant scoping, rate limits, 20k char cap, injection blocking, reversible PII masking (`email`, `phone`, `PAN`, `Aadhaar`, `card`) |
| **3. Hybrid AI & Rules Core** | Deterministic Regex, `MiniLM-L12-v2`, Gemini 2-Pass | [`backend/analyzer.py`](backend/analyzer.py), [`backend/rules.py`](backend/rules.py), [`backend/chat_import.py`](backend/chat_import.py), [`backend/embeddings.py`](backend/embeddings.py), [`backend/gemini_client.py`](backend/gemini_client.py), [`backend/quotes.py`](backend/quotes.py) | **Track 1** runs offline regex & MiniLM glossary/history matching; **Track 2** runs 2-pass Gemini (`Pass 1` explicit items -> `Pass 2` missing gaps & `P1`/`P2`/`P3` questions), followed by character-for-character quote verification, mandatory one-line reason enforcement, and readiness scoring |
| **4. Storage & Outreach** | Local SQLite, Disk Qdrant, SMTP / Slack / WhatsApp | [`backend/db.py`](backend/db.py), [`backend/outreach_service.py`](backend/outreach_service.py) | Stores projects, immutable versioned snapshots, review logs, versioned prompts/config, audit events in `./data/briefready.db`, user-scoped vectors in `./data/qdrant`, and SHA-256 verified outreach records |

---

## Component Workflow

This workflow shows how user interactions travel through React components, FastAPI guardrails, the hybrid rules + AI verification pipeline, and approval-gated outreach without mutating the original client wording.

<div align="center">
  <img src="docs/component-workflow.svg" alt="BriefReady End-to-End Component Workflow" width="100%" />
</div>

### Component Interaction Flow (Mermaid)

```mermaid
flowchart LR
  subgraph UI["Frontend Components (src/)"]
    A["Pane A: Workspace.tsx\n+ chatParser.ts"] -->|"POST /api/analyze"| API["FastAPI Gateway\nmain.py + security.py"]
    AM["AnnotatedMessage.tsx\n(Green & Pink Spans)"]
    B["Pane B: Triage.tsx\n(Confirmed / Unclear / Missing)"]
    C["Pane C: DraftPanel.tsx\n(Brief + Confirm + Questions)"]
    OP["OutreachPanel.tsx\n(SHA-256 Exact Approval)"]
  end

  subgraph CORE["Security & Hybrid Analysis (backend/)"]
    API --> G["guardrails.py\nSize Cap + Injection Scan\n+ Reversible PII Mask"]
    G --> R["Track 1 Offline\nrules.py + chat_import.py\n+ embeddings.py (MiniLM)"]
    R --> GEM["Track 2 AI (Optional Key)\ngemini_client.py\nPass 1 Stated -> Pass 2 Gaps"]
    GEM --> V["Verification Layer\nquotes.py + analyzer.py\n+ _ensure_one_line_reason"]
    R -.->|"Fallback if no API key:\nnot analysed yet"| V
  end

  subgraph DATA["Persistence & Delivery"]
    V --> DB["SQLite ./data/briefready.db\n& Qdrant ./data/qdrant"]
    DB --> AM
    DB --> B
    DB --> C
    B -->|"POST /api/snapshots/{id}/review\n(Reason Required)"| DB
    C -->|"PUT /api/snapshots/{id}/draft"| DB
    C --> OP
    OP -->|"POST /api/outreach\n(Hash == Approved Text)"| OUT["outreach_service.py\nSMTP Email / WhatsApp / Slack"]
  end
```

### Human Review & Safe Outreach Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User as User / Reviewer
  participant Triage as Triage.tsx (Pane B)
  participant Brief as DraftPanel.tsx (Pane C)
  participant Outreach as OutreachPanel.tsx
  participant API as FastAPI (backend/main.py)
  participant DB as SQLite + Audit Log

  User->>Triage: Click "Edit / override" -> change status + enter 1-line reason
  Triage->>API: POST /api/snapshots/{id}/review (action, status, dev_note, reason)
  alt Empty reason or blank statement
    API-->>Triage: HTTP 400 ("A nonempty one-line reason is required.")
  else Valid review
    API->>DB: Update snapshot items + counts + readiness + insert review_logs
    API-->>Triage: Return refreshed snapshot (UI keeps original_text immutable)
  end

  User->>Brief: Click "Confirm" on unresolved gap or edit deliverables
  Brief->>API: PUT /api/snapshots/{id}/draft
  API->>DB: Save updated draft_json & prioritized questions

  User->>Outreach: Generate reply -> review exact text -> Approve & Send
  Outreach->>API: POST /api/outreach (approved_text + approved_sha256)
  API->>API: Verify SHA-256(body) == approved_sha256
  API->>DB: Log outbound record + dispatch SMTP / Slack / WhatsApp link
  API-->>Outreach: Confirmed delivery status
```

---

## How to Run the Project (Step-by-Step)

Everything runs **100% locally inside this repository folder** using `./.venv` (Python) and `./node_modules` (Node). You do **not** need Postgres, Redis, Qdrant Cloud, or any external database server.

### Step 0 — Install Prerequisites (One-Time Setup)

Make sure these three tools are installed on your computer:

1. **Python `3.12.x`** — [python.org/downloads](https://www.python.org/downloads/)
2. **Node.js `20+` (includes `npm`)** — [nodejs.org](https://nodejs.org/)
3. **`uv` (fast Python package & `.venv` manager)**:
   - **Windows (PowerShell):**
     ```powershell
     powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
     ```
   - **macOS / Linux:**
     ```bash
     curl -LsSf https://astral.sh/uv/install.sh | sh
     ```

---

### Step 1 — Clone & Install Project Dependencies

Open your terminal inside the project directory:

```bash
git clone https://github.com/DarshK18/briefready.git
cd briefready
```

Install both backend Python packages (into `.venv/`) and frontend Node packages (into `node_modules/`):

```bash
uv sync
npm ci
```

---

### Step 2 — Create Your `.env` File

Copy the example configuration template:

- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```
- **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```

Open `.env` and customize if needed:
- **Want AI-powered 2-pass extraction?** Paste your key into `GEMINI_API_KEY=...` (or leave it empty and add it later inside the workspace setup prompt / **Admin → Config**).
- **Want to test immediately with NO API key?** Leave `GEMINI_API_KEY=` blank! BriefReady still launches cleanly and runs deterministic rules + Hinglish/MiniLM analysis locally.

---

### Step 3 — Start the Application (Choose One Mode)

#### Option A: Easiest Single-Command Run (Recommended for Beginners)

Builds the React UI into `dist/` and serves both the frontend and FastAPI API from one local port (`http://127.0.0.1:8000`):

```bash
npm run build
uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Now open your browser to **`http://127.0.0.1:8000`** — you will land straight inside the **Guest Workplace**.

#### Option B: Developer Mode (Hot Reload Across 2 Terminals)

Run the backend and Vite frontend dev server side-by-side (`:5173` automatically proxies `/api` requests to `:8000` via [`vite.config.ts`](vite.config.ts)):

```bash
# Terminal 1 — FastAPI backend (auto-reloads on Python edits)
uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

```bash
# Terminal 2 — React + Vite dev server (hot-reloads UI edits)
npm run dev
```

Now open **`http://localhost:5173`** in your browser.

#### Option C: Run with Docker

The repository includes a multi-stage [`Dockerfile`](Dockerfile) that compiles the React frontend and runs FastAPI with `uv` on port `7860` (or custom `PORT`):

```bash
docker build -t briefready .
docker run --rm -p 7860:7860 --env-file .env -v briefready_data:/app/data briefready
```

Then open **`http://localhost:7860`**.

---

## Environment Variables & Admin Guide

All supported environment variables live in [`.env.example`](.env.example) and are loaded by [`backend/config.py`](backend/config.py):

| Variable | Required? | Default / Example | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | Empty (rules fallback) | Server-side Gemini API key (can also be saved via Admin Config UI) |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Default Gemini model ID used for 2-pass extraction |
| `MINILM_MODEL` | Optional | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | Local multilingual sentence embedding model |
| `ADMIN_EMAIL` | For Admin | `your-admin@example.com` | Email used when seeding the initial admin on `/admin/login` |
| `ADMIN_PASSWORD` | For Admin | `replace-with-a-strong-password` | Password for initial admin (8–200 chars, includes letter + number) |
| `SESSION_SECRET` | Recommended | Random secret string | Pepper mixed into server-side session token hashes |
| `DATABASE_PATH` | Optional | `./data/briefready.db` | Path to local SQLite database file |
| `QDRANT_PATH` | Optional | `./data/qdrant` | Path to local disk Qdrant vector storage |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | Unset (`mailto:` fallback) | Direct SMTP credentials for sending approved client emails |
| `SLACK_BOT_TOKEN`, `SLACK_WEBHOOK_URL` | Optional | Unset | Direct Slack outreach integration after SHA-256 approval |

- `backend/main.py` — `support_service.py`: Help chatbot, problem-only guardrails, typed support tickets & per-user ticket IDs (`support_tickets` table)
  - Note: **Node.js is used only at build/dev time** (`npm run build` / `vite`) to compile `src/` into `dist/`. Once built, FastAPI (`uvicorn backend.main:app`) runs and serves the entire app cleanly in Python without needing a Node.js backend process.

<details>
<summary><strong>Deploying to Railway & Managing / Resetting Admin Login</strong></summary>

1. **Environment variables belong in Railway Settings, not Git:** Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, and `SESSION_SECRET` under **Railway → Service → Variables**. Pushing to GitHub never uploads `.env` because `.env` is git-ignored.
2. **First deploy behavior:** On startup (`lifespan` in `backend/main.py`), `ensure_admin_seed()` creates an admin user **only if zero admin accounts exist yet** (forcing a password update on first login at `/admin/login`). Leading/trailing spaces and wrapping quotes around env values are safely stripped.
3. **Updating an already-seeded admin account:** Changing `ADMIN_EMAIL` / `ADMIN_PASSWORD` after the database already has an admin will not overwrite the existing admin silently. To deliberately reset the single admin account against the active database:
   ```bash
   uv run --no-sync python -m backend.admin_reset
   ```
   This updates the sole admin email/password from environment variables, revokes active sessions, and requires a password change on next sign-in.

</details>

---

## Project Folder Structure & Key Routes

<details open>
<summary><strong>Repository Map</strong></summary>

```text
briefready/
├── backend/                     # FastAPI server, hybrid AI pipeline, guardrails & persistence
│   ├── main.py                  # FastAPI app lifecycle, REST endpoints, static SPA serving
│   ├── analyzer.py              # Hybrid orchestrator (rules + MiniLM + 2-pass Gemini + scoring)
│   ├── rules.py                 # Deterministic regex rules, Hinglish cues, missing baseline gaps
│   ├── chat_import.py           # WhatsApp/Slack parser, sender indexing & conflict detection
│   ├── embeddings.py            # Local MiniLM embedder + tenant-scoped Qdrant collections
│   ├── gemini_client.py         # Gemini REST wrapper & model listing/health checks
│   ├── quotes.py                # Verbatim quote locator, span segments & readiness scorer
│   ├── guardrails.py            # Size limits, prompt-injection scan, reversible PII redaction
│   ├── security.py              # Password hashing, cookie sessions, CSRF checks, rate limiter
│   ├── outreach_service.py      # SHA-256 text verification, SMTP, Slack & WhatsApp link builder
│   ├── support_service.py       # Problem-only help chatbot, guardrails & per-user ticket IDs
│   ├── eval_service.py          # Quote & missing-topic benchmark scoring (T1/T2)
│   ├── config.py                # Defaults, environment loading, versioned analyst prompts
│   ├── db.py                    # SQLite schema & transactions (projects, snapshots, audit)
│   └── admin_reset.py           # CLI helper to reset the sole admin account from env vars
├── src/                         # React 19 + TypeScript UI
│   ├── pages/
│   │   ├── Workspace.tsx        # Main 3-pane workspace + project search/versioning
│   │   ├── AdminLogin.tsx       # Admin login (+ env configuration indicator)
│   │   └── admin/               # Dashboard, Users, Tickets, Config, Audit, Evaluation
│   └── components/
│       ├── HelpDeskChat.tsx     # Guardrailed issue chatbot & typed ticket drawer
│       └── workspace/
│           ├── AnnotatedMessage.tsx # Read-only quote-highlighted client message
│           ├── Triage.tsx           # CONFIRMED / UNCLEAR / MISSING cards + reason-enforced review
│           ├── DraftPanel.tsx       # Editable brief, checklist, Confirm toggles & P1/P2/P3 Qs
│           └── OutreachPanel.tsx    # Contact selector, AI requirement draft & SHA-256 sender
├── docs/                        # Visual diagrams & assets referenced in this README
├── eval/requests.json           # 30-request evaluation benchmark dataset
├── scripts/run_eval.py          # CLI script to benchmark live Gemini extraction accuracy
├── tests_py/                    # Automated pytest suite (guardrails, rules, admin, API E2E)
├── Dockerfile                   # Production container build (Node 20 UI build + uv Python runtime)
├── pyproject.toml               # Python 3.12 dependencies & CPU PyTorch index for uv
├── package.json                 # Frontend scripts (dev, build, lint, test)
└── .env.example                 # Safe configuration template
```

</details>

- `backend/main.py` — `support_service.py`: Help chatbot, problem-only guardrails, typed support tickets & per-user ticket IDs (`support_tickets` table)
  - Note: **Node.js is used only at build/dev time** (`npm run build` / `vite`) to compile `src/` into `dist/`. Once built, FastAPI (`uvicorn backend.main:app`) runs and serves the entire app cleanly in Python without needing a Node.js backend process.

<details>
<summary><strong>Core FastAPI Endpoints</strong></summary>

| Group | Method & Path | Purpose |
| :--- | :--- | :--- |
| **Health & Meta** | `GET /api/health`, `GET /api/meta`, `GET /api/session` | Health check (`admin_configured`), active model & quota info, guest/user session bootstrap |
| **Analysis** | `POST /api/analyze`, `GET /api/analyses` | Run guardrails + rules + MiniLM + 2-pass Gemini pipeline (or cache hit) and list history |
| **Projects** | `GET/POST /api/projects`, `PATCH/GET/DELETE /api/projects/{id}`, `GET /api/projects/{id}/export` | Manage versioned client projects, fetch snapshot history, or export JSON/Markdown bundle |
| **Human Review** | `POST /api/snapshots/{id}/review`, `PUT /api/snapshots/{id}/draft` | Edit/override labels (non-empty reason enforced), reject items, or save brief/checklist/questions |
| **Glossary & Outreach** | `GET/POST/DELETE /api/glossary`, `GET/POST/DELETE /api/contacts`, `POST /api/outreach/draft`, `GET/POST/DELETE /api/outreach` | Save custom project terms, manage contacts, AI-draft requirement outreach, and send/delete SHA-256 approved records |
| **Support & Tickets** | `GET /api/support/meta`, `POST /api/support/chat`, `GET/POST /api/support/tickets`, `GET/PUT /api/admin/tickets` | Problem-only help chatbot, typed ticket creation with unique per-user IDs (`TKT-...`), and Admin/Dev resolution window |
| **Auth & Admin** | `POST /api/auth/*`, `POST /api/admin/login`, `GET/PUT/POST /api/admin/*` | Account auth, user/admin console, prompt/config versioning, audit logs, and model testing |

</details>

---

## Testing, Linting & Evaluation

Run the full automated verification suite locally before committing:

```bash
# Run all Python unit & end-to-end API tests (via package.json script or directly)
npm test
# or: uv run --no-sync pytest -v

# Check TypeScript & ESLint rules
npm run lint

# Build the production frontend bundle into dist/
npm run build
```

To run the **30-request live Gemini semantic & accuracy benchmark** (requires `GEMINI_API_KEY` set in `.env`):

```bash
uv run --no-sync python scripts/run_eval.py
```

---

## Security & Data Invariants Built In

- **Immutable Source Text:** `original_text` is stored once per snapshot and never altered by review overrides, brief edits, or outreach drafts.
- **Tenant Isolation:** Every project, snapshot, review log, glossary entry, contact, outreach record, and Qdrant vector query is scoped strictly by `user_id`.
- **Reversible PII Protection:** Emails, phone numbers, PAN, Aadhaar, and card numbers are redacted before sending prompts to Gemini and restored strictly for display/export inside your isolated snapshot.
- **Exact-Text Outreach Lock:** Outbound Email, WhatsApp, and Slack messages verify `SHA-256(message) == approved_hash` server-side so edited drafts can never silently bypass approval.
