<div align="center">

<img src="docs/hero-banner.svg" alt="BriefReady — Evidence-Linked Scope & Brief Reviewer" width="100%" />

<br />
<br />

[![Python 3.12](https://img.shields.io/badge/Python-3.12-f386a1?style=flat-square&logo=python&logoColor=111114)](pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-REST%20%2B%20SSE-03aa5c?style=flat-square&logo=fastapi&logoColor=white)](backend/main.py)
[![React 19](https://img.shields.io/badge/React-19-f386a1?style=flat-square&logo=react&logoColor=111114)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-111114?style=flat-square&logo=typescript&logoColor=f386a1)](tsconfig.json)
[![SQLite + Qdrant](https://img.shields.io/badge/Storage-SQLite%20(15%20tables)%20%2B%20Qdrant-03aa5c?style=flat-square)](backend/db.py)
[![Gemini + Mistral + Groq](https://img.shields.io/badge/AI-Mistral%20%7C%20Gemini%202--Pass%20%2B%20MiniLM-f386a1?style=flat-square)](backend/gemini_client.py)
[![Tests](https://img.shields.io/badge/Pytest-44%20Passing-03aa5c?style=flat-square)](tests_py)

<p>
  <strong>BriefReady turns messy client messages into an evidence-linked brief you can quote from.</strong><br />
  No guessed deadlines. No invented page counts. Every requirement is pinned to exact verbatim quotes, reviewed via an 8-Point Decision Checklist &amp; 10-Field Brief, dispatched via SHA-256 locked Email/WhatsApp/Slack outreach, and synced in real time via SSE.
</p>

[Install &amp; Run Locally](#how-to-install--run-locally-quick-start) ·
[Live Preview &amp; Upgrades](#live-workspace-preview--recent-upgrades) ·
[Why BriefReady](#what-is-briefready-plain-english-guide) ·
[3D Architecture](#3d-system-architecture) ·
[Component Workflow](#component-workflow) ·
[Components Deep Dive](#component-by-component-deep-dive--architecture) ·
[Admin &amp; Env](#environment-variables--admin-guide) ·
[Tests](#testing-linting--evaluation)

</div>

---

## How to Install &amp; Run Locally (Quick Start)

Everything runs **100% locally inside this repository folder** using `./.venv` (Python) + SQLite &amp; Disk Qdrant (`./data/`). You do **not** need Postgres, Redis, Qdrant Cloud, or any external database server.

> [!NOTE]
> **Runtime vs Frontend Build:** At runtime, FastAPI (`uvicorn backend.main:app`) runs and serves the compiled React frontend (`dist/`) purely in Python. Node.js (`package.json`, `vite.config.ts`) is only used to compile `src/` → `dist/` (`npm run build`) or run hot reload in dev (`npm run dev`).

### 1. Install Prerequisites & Run by OS (Windows, macOS, Ubuntu)

#### Windows 10 / 11 (PowerShell)

```powershell
# 1. Install uv (one-time)
powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"

# 2. Clone, install dependencies & configure .env
git clone https://github.com/DarshK18/BriefReady.git
cd BriefReady
Copy-Item .env.example .env
uv sync
npm ci

# 3. Build UI & run FastAPI locally on http://127.0.0.1:8000
npm run build
uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

#### macOS (Apple Silicon / Intel)

```bash
# 1. Install uv (one-time via Homebrew or official script)
brew install uv node python@3.12

# 2. Clone, install dependencies & configure .env
git clone https://github.com/DarshK18/BriefReady.git && cd BriefReady
cp .env.example .env
uv sync && npm ci

# 3. Build UI & run FastAPI locally on http://127.0.0.1:8000
npm run build && uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

#### Ubuntu / Debian Linux (22.04+ / 24.04)

```bash
# 1. Install system prerequisites & uv
sudo apt update && sudo apt install -y git curl python3 python3-venv nodejs npm
curl -LsSf https://astral.sh/uv/install.sh | sh

# 2. Clone, install dependencies & configure .env
git clone https://github.com/DarshK18/BriefReady.git && cd BriefReady
cp .env.example .env
uv sync && npm ci

# 3. Build UI & run FastAPI locally on http://127.0.0.1:8000
npm run build && uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

> [!TIP]
> **Works even with zero API key!** Leaving `GEMINI_API_KEY=`, `MISTRAL_API_KEY=`, and `GROQ_API_KEY=` blank in `.env` runs offline using BriefReady's Unicode rules engine (`backend/rules.py`) + local cached MiniLM embeddings (`backend/embeddings.py`). Add a key later (or via `/admin/config`) for full multi-pass AI extraction and outreach drafting.

### 4. Run Locally

#### Option A: Single-Command Production Local Server (Recommended)

Compiles `src/` into `dist/` and serves both the API and UI on **`http://127.0.0.1:8000`**:

```bash
npm run build
uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

#### Option B: Developer Mode (Hot Reload Across 2 Terminals)

```bash
# Terminal 1 — FastAPI backend (:8000)
uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

```bash
# Terminal 2 — React + Vite dev server (:5173 proxying /api -> :8000)
npm run dev
```

#### Option C: Docker Container

```bash
docker build -t briefready .
docker run --rm -p 7860:7860 --env-file .env -v briefready_data:/app/data briefready
```

Then open **`http://localhost:7860`**.

---

## Live Workspace Preview &amp; Recent Upgrades

BriefReady opens directly into an isolated **3-pane side-by-side workspace** (`http://127.0.0.1:8000`, no login wall required) styled in a **Matte Obsidian-Black Dark / Rose-Pearl Light** UI accented with **`#f386a1` Signature Pink**.

<div align="center">
  <img src="docs/workspace-preview.png" alt="BriefReady Live 3-Pane Workspace Preview (Matte Black & Signature Pink)" width="100%" />
</div>

<br />

<div align="center">
  <img src="docs/demo-preview.svg" alt="BriefReady 3-Pane Workspace Annotated Overview" width="100%" />
</div>

### Key Capabilities &amp; Latest Fixes

- **Multi-Provider AI (`Mistral` + `Gemini` + `Groq`) & Numeric Quote Verification:**
  - Supports **Mistral** (`MISTRAL_API_KEY`, `mistral-small-latest`), **Gemini** (`GEMINI_API_KEY`), and **Groq** fallback (`GROQ_API_KEY`) via [`backend/gemini_client.py`](backend/gemini_client.py), with an inline **Add AI reading pass** checkbox (`Ctrl+Enter` shortcut) and **`numbers_match_quote()`** guarding against hallucinated numbers.
- **Browser Document Attachment (`PDF / DOCX / TXT / MD`) & 1-Click Example Chips (`Workspace.tsx`):**
  - Attach `.pdf` (up to 30 pages / 5 MB), `.docx`, `.txt`, or `.md` directly inside Pane A (`src/lib/extractFile.ts`), clear drafts cleanly, or test in 1 click using quick example chips (including the 12-point **Bakery ordering website** brief).
- **Brief Readiness Card, 12 Decision-Area Coverage Chips & `3-Col Board` View (`Triage.tsx`):**
  - Interactive **Brief readiness** bar with clickable decision-area coverage chips (`Deliverable`, `Pages & scope`, `Deadline`, `Budget`, `Platform & gateway`, `Audience & scale`, `Content & assets`, `Design direction`, `Definition of done`, `Revisions`, `Hosting & domain`, `Payment terms`) and a switcher between **`By Dimension`** and a side-by-side **`3-Col Board`**, plus **10-gap deep scope auditing** (`detect_extended_scope_gaps()`).
- **Anthropic-Style In-App Documentation Portal (`/docs` &amp; `/api/docs`):**
  - Open **`/docs`** from the top bar (`DocsPage.tsx`) for an editorial, Anthropic-inspired documentation hub with sticky left navigation, **Windows / macOS / Ubuntu** quickstart tabs with one-click copy, API endpoint reference, and a full **How to Set Up &amp; Customize Rules** guide backed by `GET /api/docs` (Swagger UI &amp; ReDoc remain accessible at `/api/swagger` and `/api/redoc`).
- **How to Set Up &amp; Customize Rules (4 Layers):**
  1. **Environment &amp; Providers (`.env`):** Set `AI_PROVIDER` (`groq`, `mistral`, `gemini`), API keys, and channel credentials.
  2. **Deterministic Rule Engine (`backend/rules.py`):** Tune the 10-gap audit detectors, ambiguity/contradiction rules, PII redaction, and `P1`/`P2`/`P3` weights.
  3. **Quote Guardrails &amp; Checklists (`backend/quotes.py`):** Configure quote readiness scoring, status transitions, and 8-Point Decision Checklist mappings.
  4. **Live Config &amp; Glossary (`/admin/config` &amp; `/profile`):** Update runtime thresholds and domain glossary terms without restarting the server.
- **`direct_caller` Client Call &amp; Meeting Setup (`OutreachPanel.tsx`):**
  - Built directly into Pane C &rarr; Outreach: launch a 1-click **Phone Call (`tel:`)**, open a pre-filled **Google Calendar** meeting invite with unresolved `P1`/`P2` agenda items, download a standard RFC 5545 **`.ics`** calendar file, or click **Insert Invite into Draft** before sending.
- **Structured Review &amp; Editable Brief (Pane B + Pane C):**
  - **Variable Extracted Items (`Triage.tsx`):** Dynamically lists extracted clauses (e.g., 8, 9, or 12+ depending on client input) with inline summary editing and a 4-state status dropdown (`Confirmed`, `Unclear`, `Missing`, `Needs manual check`), plus full `Edit / override`, `Reject`, and `Save term` actions.
  - **8-Point Decision Checklist (`DraftPanel.tsx`):** Tracks `Pages / Screens`, `Features`, `Content &amp; Assets`, `Responsibilities`, `Deadline`, `Budget`, `Hosting &amp; Domain`, and `Definition of Done` with instant status dropdowns synchronized with your review items.
  - **10-Field Editable Draft Brief:** Structured inputs for `Deliverable`, `Pages / Screens`, `Features`, `Content &amp; Assets`, `Responsibilities`, `Deadline`, `Budget`, `Hosting &amp; Domain`, `Definition of Done`, and `Additional Notes`, marking unsettled open fields cleanly as **`To be confirmed`**, plus customizable Deliverables checklist rows.
  - **Prioritized Client Questions (`High` / `Medium` / `Low`):** Edit, add, or delete questions, toggle **`Confirm`** to resolve `To be confirmed` fields directly, and switch urgency across `High` (`P1`), `Medium` (`P2`), and `Low` (`P3`).
- **Unobstructed Direct Outreach (`Email / WhatsApp / Slack`):**
  - Reach **`OutreachPanel`** directly via the top **`Reply Patcher / Outreach`** tab in Pane C or scroll the bottom drawer cleanly — `.pane .panel-body` reserves **`88px` bottom scroll padding** so Email / WhatsApp / Slack actions never hide behind the floating `Help · Raise Ticket` button.
- **Non-Blocking `"Analyze Request"` Pipeline (Zero Hang on New Prompts):**
  - [`backend/embeddings.py`](backend/embeddings.py) loads SentenceTransformer MiniLM strictly from local cache (`local_files_only=True`, switching immediately in `<1ms` to deterministic `_fallback_embed` when uncached instead of blocking startup/requests on remote downloads).
  - [`backend/analyzer.py`](backend/analyzer.py) offloads MiniLM &amp; Qdrant vector work to worker threads via `await asyncio.to_thread(...)` so PyTorch never stalls FastAPI's event loop or `/api/events` SSE, and caps live Gemini calls at **`18s`** with single fallback (`retries=1`).
  - [`src/pages/Workspace.tsx`](src/pages/Workspace.tsx) enforces a **`60000ms` (`60s`) client `AbortController` timeout** so `"Analyzing..."` always clears cleanly with actionable feedback on timeout/errors.
- **Isolated Help Chatbot, Clean History &amp; Real-Time Admin Queue:**
  - `HelpDeskChat` counts and renders only real user conversations inside **Saved Chat History** (empty `New chat` stubs with `0` user messages are excluded, showing `History (0)` cleanly until you chat).
  - Sessions isolate strictly per `userId` (`br_help_chat_sessions_u_${userId}` &amp; SQLite `support_chat_sessions`), so Guest conversations never bleed into registered accounts.
  - `sanitize_bot_reply()` strips internal ticket format templates, `Problem level` triage stays restricted to Admins on `/admin/tickets`, and SSE (`/api/events`) + `BroadcastChannel('briefready_rt')` push `Open` / `In Progress` / `Resolved` / `Closed` changes instantaneously to **My Tickets**.
  - Visible **Logout** buttons across [`TopBar.tsx`](src/components/TopBar.tsx), [`Profile.tsx`](src/pages/Profile.tsx), and [`AdminNav.tsx`](src/components/AdminNav.tsx), plus an auto-recovering `/status` probe screen ([`ServerStatusPage.tsx`](src/components/ServerStatusPage.tsx)).

---

## What Is BriefReady? (Plain-English Guide)

When a client sends a WhatsApp, Slack, or Email message like *"Make a modern website quickly for my business, budget is 2 lakh"*, teams usually fall into two traps: either they **assume details the client never agreed to**, or they miss **hidden scope gaps** until after quoting.

BriefReady inspects every message inside a **3-pane side-by-side workspace**:

| What It Reads | How It Classifies | Why Teams Love It |
| :--- | :--- | :--- |
| Plain text across **WhatsApp**, **Slack**, or **Email** (plus multi-sender conflict parsing) | 🟢 **Confirmed** — concrete requirement verified character-for-character in original text | Never invents fake specs; links every item to an **exact quote** + one-line reason |
| English **and** Hinglish terms (`jaldi`, `kal`, `kal tak`, `fatafat`, `sasta`) | 🩷 **Unclear** — subjective, ambiguous, or missing measurable criteria | Highlights vague wording inline inside Pane A and maps it directly to follow-up questions |
| Omitted essentials across scope dimensions + **`Needs manual check`** edge cases | 🔴 **Missing** — key project decisions left out of the prompt (dates, budget, pages, assets, hosting/domain, DoD) | Keeps unresolved brief rows marked **`To be confirmed`** and builds client questions |

### Copy-Paste Sample Request to Try in 60 Seconds

Paste into **Pane A** and click **Analyze Request**:

```text
Hi, I need a dental clinic booking website quickly.
It should have 4 pages: Home, Services, Doctors, Contact.
I will provide the clinic photos myself.
Payments by card and UPI. Budget is INR 2 lakh.
Please make it modern and simple.
```

---

## 3D System Architecture

BriefReady runs a **4-tier local-first architecture** with zero LangChain/LangGraph bloat, non-blocking MiniLM + 2-pass Gemini execution, real-time SSE messaging, and strict `user_id` isolation.

<div align="center">
  <img src="docs/architecture-3d.svg" alt="BriefReady 3D Isometric System Architecture" width="100%" />
</div>

| Tier | Component &amp; Tech Stack | Core Files | Key Responsibilities |
| :--- | :--- | :--- | :--- |
| **1. Presentation UI** | React 19, TypeScript, Vite (`:5173` dev / static `dist/`) | [`Workspace.tsx`](src/pages/Workspace.tsx), [`TopBar.tsx`](src/components/TopBar.tsx), [`Triage.tsx`](src/components/workspace/Triage.tsx), [`DraftPanel.tsx`](src/components/workspace/DraftPanel.tsx), [`OutreachPanel.tsx`](src/components/workspace/OutreachPanel.tsx), [`AnnotatedMessage.tsx`](src/components/workspace/AnnotatedMessage.tsx), [`HelpDeskChat.tsx`](src/components/HelpDeskChat.tsx), [`ServerStatusPage.tsx`](src/components/ServerStatusPage.tsx), [`Tickets.tsx`](src/pages/admin/Tickets.tsx) | 3-pane split workspace, 8-Point Decision Checklist, 10-Field Brief, High/Med/Low questions, Matte-Black Pink &amp; Rose-Pearl themes (`data-theme`), Guest workplace, visible **Logout**, SSE live sync, `/status` health recovery, Help Chatbot, and `/admin/*` management screens |
| **2. API &amp; Security Gateway** | Python 3.12, FastAPI, Pydantic v2, SSE (`:8000`) | [`backend/main.py`](backend/main.py), [`backend/security.py`](backend/security.py), [`backend/guardrails.py`](backend/guardrails.py), [`backend/support_service.py`](backend/support_service.py) | `httpOnly` + `SameSite=Lax` cookie auth, CSRF check, strict `user_id` tenant scoping, rate limits, 20k char cap, injection &amp; off-topic blocking, SSE pub/sub (`/api/events`), ticket reply sanitizer, admin-only ticket severity/status triage, and reversible PII masking |
| **3. Hybrid AI &amp; Rules Core** | Unicode Regex, `MiniLM-L12-v2`, Gemini 2-Pass (`asyncio.to_thread`) | [`backend/analyzer.py`](backend/analyzer.py), [`backend/rules.py`](backend/rules.py), [`backend/chat_import.py`](backend/chat_import.py), [`backend/embeddings.py`](backend/embeddings.py), [`backend/gemini_client.py`](backend/gemini_client.py), [`backend/quotes.py`](backend/quotes.py) | **Track 1:** offline Unicode regex + cache-only MiniLM matching offloaded to worker threads; **Track 2:** bounded 18s 2-pass Gemini (`Pass 1` explicit items → `Pass 2` gaps &amp; prioritized questions), verbatim character-offset matching, and 9 baseline gap detectors |
| **4. Storage &amp; Delivery** | Local SQLite (15 tables), Disk Qdrant, SMTP / Slack / WhatsApp | [`backend/db.py`](backend/db.py), [`backend/outreach_service.py`](backend/outreach_service.py) | Stores accounts, sessions, projects, immutable snapshots, review logs, versioned config, contacts, `support_tickets` (`TKT-<HASH6>-<SEQ:04d>`), per-user `support_chat_sessions`, and `audit_log` in `./data/briefready.db`, user vectors in `./data/qdrant`, and SHA-256 verified outreach records |

---

## Component Workflow

<div align="center">
  <img src="docs/component-workflow.svg" alt="BriefReady End-to-End Component Workflow" width="100%" />
</div>

### Component Tree &amp; Data Flow (Mermaid)

```mermaid
flowchart LR
  subgraph UI["React Component Hierarchy (src/)"]
    AUTH["AuthProvider\n(state/auth.tsx)"] --> TOP["TopBar.tsx\nReadiness + Theme + Logout"]
    AUTH --> STAT["ServerStatusPage.tsx\n/api/health + Recovery"]
    AUTH --> WS["Workspace.tsx (keyed by user.id)\n3-Pane Split + 60s Timeout"]
    WS --> AM["AnnotatedMessage.tsx\nVerbatim Span Highlighter"]
    WS --> TR["Triage.tsx + TriageCard\nExtracted Items + Dropdown"]
    WS --> DP["DraftPanel.tsx\n8-Pt Checklist + 10-Field Brief + High/Med/Low Qs"]
    DP --> OP["OutreachPanel.tsx\nReply Patcher + SHA-256 Lock"]
    WS --> HD["HelpDeskChat.tsx (keyed by user.id)\nClean History + Multi-Turn Bot + My Tickets"]
    AUTH --> ADM["Admin Console\nDashboard / Tickets / Users / Config / Eval / Audit"]
    RT["realtime.ts\nSSE + BroadcastChannel"] -. live sync .-> WS
    RT -. live sync .-> HD
    RT -. live sync .-> ADM
  end

  subgraph API["FastAPI Services (backend/)"]
    WS -->|"POST /api/analyze"| AN["analyzer.py\nguardrails + rules + to_thread(MiniLM) + Gemini 2x"]
    TR -->|"POST /api/snapshots/{id}/review"| REV["main.py\n400 if blank reason + review_logs"]
    DP -->|"PUT /api/snapshots/{id}/draft"| DR["db.py\nChecklist + Brief + Questions JSON"]
    OP -->|"POST /api/outreach/draft\nPOST & DELETE /api/outreach"| OS["outreach_service.py\n4-section draft + SHA-256 send"]
    HD -->|"POST /api/support/chat\nGET/PUT/DELETE /api/support/chats\nPOST /api/support/tickets"| SS["support_service.py\nContextual Bot + Sanitizer + pending tickets"]
    ADM -->|"GET/PUT /api/admin/tickets\nGET/PUT /api/admin/config"| ADMS["main.py\nAdmin Severity & Status + SSE emit"]
    ADMS -->|"GET /api/events"| RT
  end
```

### Human Review, Outreach Lock &amp; Live Admin Ticket Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User as User / Guest
  participant UI as Workspace / Outreach / HelpBot
  participant Guard as Guardrails & Sanitizer
  participant Backend as FastAPI + AI Pipeline
  participant SSE as Live SSE + BroadcastChannel
  participant Admin as Admin Console (/admin/tickets)

  User->>UI: Pick status in Extracted Items / Checklist or Edit / override
  UI->>Guard: Require non-empty statement & 1-line dev_note reason
  Guard->>Backend: POST /api/snapshots/{id}/review
  Backend-->>SSE: Persist snapshot + review_logs -> emit snapshot.reviewed

  User->>UI: Open Reply Patcher / Outreach -> Approve Exact Text -> Send
  UI->>Backend: POST /api/outreach (SHA-256 hash check -> 409 if edited)
  Backend-->>User: Verify hash == approved text_hash -> SMTP / Slack / wa.me / mailto

  User->>UI: Ask Help Bot -> Click Raise Support Ticket
  UI->>Guard: POST /api/support/chat (block off-topic & sanitize replies)
  Guard->>Backend: Allocate unique per-user code with priority pending
  Backend-->>SSE: emit ticket.created -> live update Admin queue & count
  Admin->>Backend: Choose Status (Open/In Progress/Resolved/Closed) & Level -> Save Changes
  Backend-->>SSE: emit ticket.updated -> live update My Tickets in User Drawer
```

---

## Component-by-Component Deep Dive &amp; Architecture

Every React component and backend service is typed across [`src/lib/types.ts`](src/lib/types.ts) and Pydantic v2 models in [`backend/main.py`](backend/main.py), and scoped per `user_id`.

### 1. Intake, Non-Blocking Analysis &amp; Evidence Components (`TopBar` · `Workspace` · `ServerStatusPage` · `AnnotatedMessage`)

<div align="center">
  <img src="docs/comp-pane-a-intake.svg" alt="Component Architecture: TopBar, Workspace Intake, ServerStatusPage, and AnnotatedMessage" width="100%" />
</div>

- **`TopBar`** ([`src/components/TopBar.tsx`](src/components/TopBar.tsx), [`src/lib/theme.ts`](src/lib/theme.ts)): Shows live **Ready to Quote %**, `Confirmed` / `Unclear` / `Missing` / `Needs manual check` indicators, `History`, Dark/Light toggle (`data-theme` in `localStorage['br_theme']`), visible **Logout** chip when signed in, and auth/admin navigation.
- **`Workspace` Controller** ([`src/pages/Workspace.tsx`](src/pages/Workspace.tsx), [`src/lib/realtime.ts`](src/lib/realtime.ts)): Keyed per `user.id`, manages 3 resizable panes, search across projects/quotes/cards/checklist/brief/questions, project CRUD (`+ Create Project`, `Rename`, `Modify`, `Delete`, `Versions (v1..vN)`, `Export JSON`), channel switcher (`WhatsApp`, `Slack`, `Email`), `F5` draft recovery (`br_ws_state_${userId}`), and a **`60s` `AbortController` timeout** so `Analyzing...` never hangs.
- **`AnnotatedMessage`** ([`src/components/workspace/AnnotatedMessage.tsx`](src/components/workspace/AnnotatedMessage.tsx)): Renders read-only verbatim evidence spans (Green confirmed underlines, Pink unclear highlights, search marks) and cross-scrolls between Pane A and Pane B.
- **`ServerStatusPage`** ([`src/components/ServerStatusPage.tsx`](src/components/ServerStatusPage.tsx)): Auto-recovers on `/api/health` outages with elapsed timer, escalating retry delays (`5s → 8s → 12s → 15s`), latency metrics, and `/status` diagnostic route.

---

### 2. Extracted Items &amp; Triage Review (`Triage` · `TriageCard` · `HighlightedQuote`)

<div align="center">
  <img src="docs/comp-pane-b-triage.svg" alt="Component Architecture: Triage, Extracted Items, and Quick-Status Review" width="100%" />
</div>

- **`Triage` &amp; Extracted Items** ([`src/components/workspace/Triage.tsx`](src/components/workspace/Triage.tsx)): Displays completeness indicator, sender filter &amp; chronological conflict timeline (`backend/chat_import.py`), status tabs (`All`, `Confirmed`, `Unclear`, `Missing`, `Needs manual check`), and dynamically extracted item cards (`9`, `12`, or `N` depending on prompt detail).
- **Inline Edit &amp; Quick-Status Dropdown (`TriageCard`):** Edit any extracted item summary inline or switch status directly (`Confirmed`, `Unclear`, `Missing`, `Needs manual check`), inspect verbatim highlighted quotes + mandatory 1-line reason, click **`Edit / override`** (`POST /api/snapshots/{id}/review`), **`Reject`**, or **`Save term`** to personal MiniLM/Qdrant glossary.

---

### 3. Checklist, 10-Field Brief, Prioritized Questions &amp; Outreach (`DraftPanel` · `OutreachPanel`)

<div align="center">
  <img src="docs/comp-pane-c-brief-outreach.svg" alt="Component Architecture: DraftPanel Checklist, 10-Field Brief, Prioritized Questions, and OutreachPanel" width="100%" />
</div>

- **`DraftPanel`** ([`src/components/workspace/DraftPanel.tsx`](src/components/workspace/DraftPanel.tsx), [`src/lib/format.ts`](src/lib/format.ts)):
  - **Quick Section Links:** Jump across `Checklist`, `Items`, `Brief`, `Questions`, and `Reply Patcher`, or copy brief / questions in one click.
  - **8-Point Decision Checklist:** Interactive status cards (`Confirmed`, `Unclear`, `Missing`, `Needs manual check`) for all 8 scoping dimensions.
  - **Editable Draft Brief (10 Fields) + Deliverables:** Editable fields for `Deliverable`, `Pages / Screens`, `Features`, `Content &amp; Assets`, `Responsibilities`, `Deadline`, `Budget`, `Hosting &amp; Domain`, `Definition of Done`, and `Additional Notes` (`To be confirmed` open tags) + add/remove deliverables &amp; Markdown/Text export (`PUT /api/snapshots/{id}/draft`).
  - **Prioritized Client Questions:** Edit, add (`+ add question`), remove questions, switch priority dropdown (`High`, `Medium`, `Low`), or toggle **`Confirm`** to settle open brief items (`P1`/`P2`/`P3` client copy formats).
- **`OutreachPanel`** ([`src/components/workspace/OutreachPanel.tsx`](src/components/workspace/OutreachPanel.tsx), [`backend/outreach_service.py`](backend/outreach_service.py)):
  - Opens directly in the top **`Reply Patcher / Outreach`** tab or below Questions (`88px` scroll clearance prevents overlap with `.help-dock`).
  - Generates 4-section outreach drafts across **Email**, **WhatsApp**, and **Slack**, locks approval via `SHA-256` (`HTTP 409` if edited afterward), and lets you delete contacts or sent outreach logs.

---

### 4. Help Chatbot &amp; Admin / Developer Console (`HelpDeskChat` · `/admin/*`)

<div align="center">
  <img src="docs/comp-helpdesk-admin.svg" alt="Component Architecture: HelpDeskChat and Admin Console" width="100%" />
</div>

- **`HelpDeskChat` Floating Assistant** ([`src/components/HelpDeskChat.tsx`](src/components/HelpDeskChat.tsx), [`backend/support_service.py`](backend/support_service.py)):
  - Strictly keyed per `userId` (`br_help_chat_sessions_u_${userId}` &amp; SQLite `support_chat_sessions`), preventing guest↔account history leaks.
  - **Clean Saved Chat History:** Excludes unstarted empty `New chat (0 msgs)` stubs from `History (N)` so the history counter and list only track actual conversations.
  - **Context-Aware Bot &amp; Ticket Sanitizer:** Multi-turn diagnostics with `sanitize_bot_reply()` stripping internal ID formats, `400` blocking on off-topic/injection inputs, user-facing `Problem type` selector, and real-time **My Tickets** status/level updates (`Open`, `In Progress`, `Resolved`, `Closed`).
- **Admin Governance Console (`/admin/*`):**
  - [`Tickets.tsx`](src/pages/admin/Tickets.tsx): Live SSE ticket queue preserving unsaved edits (`dirtyFormRef`), admin-only **Problem level** (`Pending review`, `Low`, `Medium`, `High`, `Critical`, `Not a problem`) &amp; status dropdowns (`Open`, `In Progress`, `Resolved`, `Closed`) saved with one **Save Changes** action.
  - [`AdminNav.tsx`](src/components/AdminNav.tsx), [`AdminLogin.tsx`](src/pages/AdminLogin.tsx), [`Dashboard.tsx`](src/pages/admin/Dashboard.tsx), [`Users.tsx`](src/pages/admin/Users.tsx), [`UserDetail.tsx`](src/pages/admin/UserDetail.tsx), [`Config.tsx`](src/pages/admin/Config.tsx), [`Evaluation.tsx`](src/pages/admin/Evaluation.tsx), [`Audit.tsx`](src/pages/admin/Audit.tsx).

---

### 5. Shared UI Primitives, Auth State &amp; Backend Modules

| Category | Module | Responsibility |
| :--- | :--- | :--- |
| **Auth &amp; Profile** | [`auth.tsx`](src/state/auth.tsx), [`Login.tsx`](src/pages/Login.tsx), [`Register.tsx`](src/pages/Register.tsx), [`ForgotPassword.tsx`](src/pages/ForgotPassword.tsx), [`AdminLogin.tsx`](src/pages/AdminLogin.tsx), [`ChangePassword.tsx`](src/pages/ChangePassword.tsx), [`Profile.tsx`](src/pages/Profile.tsx) | Session bootstrap (`/api/session`), CSRF header injection (`api.ts`), SSE reset (`resetRealtimeConnection()`), account JSON export/deletion, per-user glossary, and visible **Logout** controls |
| **UI Primitives** | [`Panel.tsx`](src/components/Panel.tsx), [`AutoTextarea.tsx`](src/components/AutoTextarea.tsx), [`PasswordInput.tsx`](src/components/PasswordInput.tsx), [`Toast.tsx`](src/components/Toast.tsx), [`ui.tsx`](src/components/ui.tsx), [`GlossarySection.tsx`](src/components/GlossarySection.tsx), [`ServerStatusPage.tsx`](src/components/ServerStatusPage.tsx) | Resizable panes, auto-sizing textareas, password toggle, toasts, error/status banners, MiniLM glossary CRUD, and live health probe recovery |
| **AI &amp; Core API** | [`main.py`](backend/main.py), [`analyzer.py`](backend/analyzer.py), [`rules.py`](backend/rules.py), [`quotes.py`](backend/quotes.py), [`gemini_client.py`](backend/gemini_client.py), [`embeddings.py`](backend/embeddings.py), [`chat_import.py`](backend/chat_import.py) | Non-blocking `asyncio.to_thread` vector work, cache-only MiniLM loading, bounded 18s Gemini 2-pass orchestration, verbatim quote pinning, readiness calculation, SSE `/api/events`, and static SPA serving |
| **Storage &amp; Guardrails** | [`db.py`](backend/db.py), [`security.py`](backend/security.py), [`guardrails.py`](backend/guardrails.py), [`outreach_service.py`](backend/outreach_service.py), [`support_service.py`](backend/support_service.py), [`eval_service.py`](backend/eval_service.py), [`config.py`](backend/config.py), [`admin_reset.py`](backend/admin_reset.py) | WAL SQLite (15 tables: `accounts`, `sessions`, `login_attempts`, `projects`, `snapshots`, `review_logs`, `app_config`, `usage_events`, `audit_log`, `contacts`, `outreach_records`, `glossary`, `t3_timings`, `support_tickets`, `support_chat_sessions`), bcrypt auth, reversible PII masking, and admin reset CLI |

---

## Environment Variables &amp; Admin Guide

All supported environment variables live in [`.env.example`](.env.example) and [`backend/config.py`](backend/config.py):

| Variable | Required? | Default / Example | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | Empty (rules fallback) | Server-side Gemini API key (or configured live in Admin Config) |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Default Gemini model ID |
| `MINILM_MODEL` | Optional | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | Local multilingual embedding model (cache-only on request threads) |
| `ADMIN_EMAIL` | For Admin | `your-admin@example.com` | Email used when seeding the initial admin on `/admin/login` |
| `ADMIN_PASSWORD` | For Admin | `replace-with-a-strong-password` | Initial admin password (8–200 chars, letter + number) |
| `SESSION_SECRET` | Recommended | Random secret string | Pepper mixed into server-side session token hashes |
| `DATABASE_PATH` | Optional | `./data/briefready.db` | Local SQLite database path |
| `QDRANT_PATH` | Optional | `./data/qdrant` | Local disk Qdrant storage path |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | Unset (`mailto:` fallback) | Direct SMTP delivery for approved email outreach |
| `SLACK_BOT_TOKEN`, `SLACK_WEBHOOK_URL` | Optional | Unset | Direct Slack delivery after SHA-256 verification |

<details>
<summary><strong>Deploying &amp; Resetting Admin Credentials</strong></summary>

1. Configure `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, and `SESSION_SECRET` in environment variables (never commit `.env`).
2. `ensure_admin_seed()` creates an initial admin only when zero admins exist.
3. To update an existing admin's credentials after changing `.env`:
   ```bash
   uv run --no-sync python -m backend.admin_reset
   ```

</details>

---

## Testing, Linting &amp; Evaluation

```bash
# Run all 44 automated Python tests across guardrails, rules, admin reset, API workflow & support tickets
npm test
# or: uv run --no-sync pytest -v

# Check TypeScript & ESLint rules
npm run lint

# Build production frontend bundle into dist/
npm run build

# Run the 30-request live Gemini accuracy benchmark (requires GEMINI_API_KEY)
uv run --no-sync python scripts/run_eval.py
```

Current test modules inside [`tests_py/`](tests_py):
- [`test_admin_reset.py`](tests_py/test_admin_reset.py) — Admin CLI reset &amp; seed safety tests
- [`test_api_workflow.py`](tests_py/test_api_workflow.py) — Guest workspace, 2-pass analysis, review, manual check, 8-point checklist / 10-field brief draft persistence, outreach SHA-256 lock, versioning &amp; delete tests
- [`test_guardrails_and_rules.py`](tests_py/test_guardrails_and_rules.py) — Input caps, prompt-injection blocks, PII redaction/restoration, Hinglish rules, MiniLM tenant isolation &amp; baseline gap detectors
- [`test_support_tickets.py`](tests_py/test_support_tickets.py) — Problem-only chatbot guardrails, placeholder sanitization, per-user ticket codes, admin-only severity assignment, chat persistence &amp; guest↔account isolation

---

## Security &amp; Data Invariants Built In

- **Immutable Source Text:** `original_text` is stored once per snapshot and never altered by review overrides, brief edits, or outreach drafts.
- **Tenant &amp; Account Isolation:** Every project, snapshot, review log, glossary entry, contact, outreach record, support ticket, chatbot session (`support_chat_sessions` + `br_help_chat_sessions_u_${userId}`), and Qdrant vector query is scoped strictly by `user_id`.
- **Reversible PII Protection:** Emails, phone numbers, PAN, Aadhaar, and card numbers are redacted before sending prompts to Gemini and restored strictly inside your isolated snapshot or outreach draft.
- **Exact-Text Outreach Lock:** Outbound Email, WhatsApp, and Slack messages verify `SHA-256(message) == approved_hash` server-side (`HTTP 409` on mismatch).
- **Support Sanitizer &amp; Admin Governance:** `sanitize_bot_reply()` strips internal ticket templates before reaching users, off-topic/injection prompts return `400`, ticket priority triage (`pending` → `none`/`low`/`medium`/`high`/`critical`) is strictly admin-only, and marking tickets `resolved`/`closed` requires a developer/admin resolution note.
