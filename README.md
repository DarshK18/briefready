<div align="center">

<img src="docs/hero-banner.svg" alt="BriefReady — Evidence-Linked Scope & Brief Reviewer" width="100%" />

<br />
<br />

[![Python 3.12](https://img.shields.io/badge/Python-3.12-f386a1?style=flat-square&logo=python&logoColor=111114)](pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-REST%20%2B%20SSE-03aa5c?style=flat-square&logo=fastapi&logoColor=white)](backend/main.py)
[![React 19](https://img.shields.io/badge/React-19-f386a1?style=flat-square&logo=react&logoColor=111114)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-111114?style=flat-square&logo=typescript&logoColor=f386a1)](tsconfig.json)
[![SQLite + Qdrant](https://img.shields.io/badge/Storage-SQLite%20(15%20tables)%20%2B%20Qdrant-03aa5c?style=flat-square)](backend/db.py)
[![Gemini 2-Pass](https://img.shields.io/badge/AI-Gemini%202--Pass%20%2B%20MiniLM-f386a1?style=flat-square)](backend/analyzer.py)
[![Tests](https://img.shields.io/badge/Pytest-41%20Passing-03aa5c?style=flat-square)](tests_py)

<p>
  <strong>BriefReady turns messy client messages into an evidence-linked brief you can quote from.</strong><br />
  No guessed deadlines. No invented page counts. Every requirement is proven against exact client quotes — or flagged honestly for confirmation, followed by detailed client outreach, real-time SSE sync, resilient server-recovery status UI, and guarded support ticketing.
</p>

[Why BriefReady](#what-is-briefready-plain-english-guide) ·
[Demo Walkthrough](#live-demo-walkthrough-try-in-60-seconds) ·
[What's New](#recent-platform-upgrades) ·
[3D Architecture](#3d-system-architecture) ·
[Component Workflow](#component-workflow) ·
[Components Deep Dive](#component-by-component-deep-dive--architecture) ·
[How to Run](#how-to-run-the-project-step-by-step) ·
[Admin & Env](#environment-variables--admin-guide) ·
[Tests](#testing-linting--evaluation)

</div>

---

## What Is BriefReady? (Plain-English Guide)

When a client sends a WhatsApp, Slack, or Email message like *"Make a modern website quickly for my business, budget is 2 lakh"*, project teams usually run into two traps: either they **assume details the client never agreed to**, or they miss **hidden scope gaps** until after quoting.

BriefReady solves this inside a **3-pane side-by-side workspace** styled in a crisp **Signature Pink & Rose-Pearl Light / Matte Obsidian-Black Dark** theme:

| What It Reads | What It Separates | Why Beginners & Teams Love It |
| :--- | :--- | :--- |
| Messy plain text across **WhatsApp**, **Slack**, or **Email** (plus structured thread conflict parsing in the backend) | 🟢 **CONFIRMED** — concrete requirement verified character-for-character in the original text | Never turns vague wishes into fake facts; shows the **exact quote** + one-line reason |
| English **and** Hinglish terms (`jaldi`, `kal`, `kal tak`, `fatafat`, `sasta`) | 🩷 **UNCLEAR** — stated wording that is subjective, ambiguous, or lacks measurable metrics | Highlights vague phrases directly inside the original wording and links them to clarifying questions |
| Missing SRS / FRD project essentials across all 7 dimensions | 🔴 **MISSING** — important decisions omitted from the request (deadline with year, budget ceiling, pages/screens, content ownership, payments, audience, hosting/domain, DoD) | Never silently drops gaps; marks unresolved items cleanly as **`To be confirmed`** and builds client questions |

> [!TIP]
> **Works even with zero API key!** If you don't have a `GEMINI_API_KEY` yet, BriefReady still runs locally using its deterministic Unicode rules engine (`backend/rules.py`) and local multilingual MiniLM embeddings (`backend/embeddings.py`), tagging the snapshot as `not analysed yet` with a one-click **Retry** once you add a key.

---

## Recent Platform Upgrades

- **Matte Black + Signature Pink Dark Mode & Rose-Pearl Light Mode:** Clean `#f5eff4` rose-pearl light mode and `#09090b` / `#111114` matte obsidian dark mode accented with `#f386a1` pink (`data-theme` persisted in `localStorage['br_theme']`).
- **Full Refresh (`F5`) Persistence + Strict Per-User Isolation:**
  - Active workspace project, channel, snapshot, and unsaved draft prompt persist across page reloads per user (`br_ws_state_${userId}`).
  - Help Chatbot sessions (`+ New Chat` and `History`) persist both in SQLite (`support_chat_sessions`) and strictly per-user `localStorage` (`br_help_chat_sessions_u_${userId}`), preventing guest chat history from leaking into newly registered or logged-in accounts.
- **Real-Time Live Sync (Zero Manual Refresh):** Server-Sent Events (`GET /api/events`) + `BroadcastChannel('briefready_rt')` + visibility/focus sync keep `/admin/tickets`, `/admin`, `/admin/audit`, `/app`, and **My Tickets** synchronized instantaneously without refreshing.
- **Query-Aware Multi-Turn Help Bot & Admin-Only Ticket Triage:**
  - Context-aware answers across HTTP errors (`400`–`503`), 8 BriefReady feature topic matchers, and multi-turn transcripts (`sanitize_bot_reply()` prevents internal placeholder leaks such as `TKT-<USER6>-<SEQ>`).
  - Severity selection (`Pending review`, `Medium`, `High`, `Low`, `Critical`, `Not a problem`) is restricted strictly to Admins in `/admin/tickets`, with single-button **Save Changes** respecting `Open`, `In Progress`, `Resolved`, and `Closed` dropdown states.
- **TypeSafe-Inspired Resilient Server Status Screen (`/status`):** Automatically intercepts backend startup/outages via `/api/health`, tracks uptime/latency/backoff retries (`5s → 8s → 12s → 15s`), and auto-recovers once FastAPI is healthy (`src/components/ServerStatusPage.tsx`).
- **Clear Account Controls & Logout Anywhere:** Directly visible **Logout** buttons across [`TopBar.tsx`](src/components/TopBar.tsx), [`Profile.tsx`](src/pages/Profile.tsx), and [`AdminNav.tsx`](src/components/AdminNav.tsx), plus seamless guest re-provisioning when returning to `/app`, and 1-click judge demo admin sign-in on `/admin/login`.

---

## Live Demo Walkthrough (Try in 60 Seconds)

BriefReady has **no sign-in wall for the workspace**. As soon as you start the server and open **`http://127.0.0.1:8000`** (or `/app`), the backend provisions an isolated `httpOnly` cookie session (`brsid`) automatically.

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

### What Happens Across the Workspace

1. **Pane A — `Request & Original Wording`**
   - Pick **WhatsApp**, **Slack**, or **Email**, manage versioned projects (**`Auto-name / Match prompt…`**, **`+ Create Project`**, **`Rename`**, **`Modify`**, **`Delete`**, **`Versions (v1..vN)`**, **`Export JSON`**), and keep your draft & active analysis saved across `F5` refreshes.
   - After analysis, your **original message remains read-only** below the editor with color-coded spans:
     - **Green highlight/underline** = verified `CONFIRMED` quote (`"4 pages: Home, Services, Doctors, Contact."`, `"Budget is INR 2 lakh."`)
     - **Pink highlight** = flagged `UNCLEAR` phrase (`"quickly"`, `"modern"`, `"simple"`)
   - Click any highlighted phrase in Pane A to scroll right to its review card in Pane B (and vice versa).

2. **Pane B — `Review (Confirmed · Unclear · Missing)`**
   - Displays detected project profile badges (`project_type`, `domain`, `size`) and your **Ready to Quote %** score.
   - Guarantees all 7 dimensions cover omitted scope cleanly as **`MISSING`** with a non-empty one-line reason (`dev_note`), and hides empty dimensions under filtered tabs (`Confirmed`, `Unclear`, `Missing`).
   - Click **Edit / override** (enforces non-empty one-line reason), **Reject**, or **Save term** (stores custom/Hinglish terms in Qdrant/MiniLM).

3. **Pane C — `Brief & Questions` + Detailed Multi-Channel Outreach**
   - **Draft Brief & Deliverables Checklist tab**: Edit confirmed scope sections live, toggle **Confirm** on `To be confirmed` fields, and **Save Edits** (`PUT /api/snapshots/{id}/draft`).
   - **Prioritized Client Questions tab**: Organized automatically into **`P1`** (before quoting, max 8), **`P2`** (scope clarity, max 10), and **`P3`** (logistics, max 8).
   - **Detailed Approved Outreach (`OutreachPanel`)**: Auto-drafts a structured 4-section client message (Greeting & Context → `1. Confirmed Requirements` by dimension → `2. Clarifications` → `3. Missing Decisions` → `4. P1/P2/P3 Questions` & Next Steps) across **Email**, **WhatsApp**, and **Slack**. You must click **Approve this exact text** (`SHA-256` lock) before sending; any edit clears prior approval cleanly.

4. **Floating Bottom-Right `Help · Raise Ticket`**
   - Opens the **Help Chatbot & Tickets** drawer with `+ New Chat`, persistent per-user **History**, context-aware troubleshooting, and real-time **My Tickets** status tracking (live `Open`, `In Progress`, `Resolved`, `Closed`, admin-assigned severity level, and developer resolution notes).

---

## 3D System Architecture

BriefReady follows a **4-tier local-first architecture** with zero LangChain/LangGraph dependency bloat, deterministic + 2-pass Gemini REST execution, SSE real-time messaging, and strict server-side tenant isolation.

<div align="center">
  <img src="docs/architecture-3d.svg" alt="BriefReady 3D Isometric System Architecture" width="100%" />
</div>

### How the 4 Architectural Tiers Fit Together

| Tier | Component & Tech Stack | Core Files | Key Responsibilities |
| :--- | :--- | :--- | :--- |
| **1. Presentation UI** | React 19, TypeScript, Vite (`:5173` dev / static `dist/`) | [`Workspace.tsx`](src/pages/Workspace.tsx), [`TopBar.tsx`](src/components/TopBar.tsx), [`Triage.tsx`](src/components/workspace/Triage.tsx), [`DraftPanel.tsx`](src/components/workspace/DraftPanel.tsx), [`OutreachPanel.tsx`](src/components/workspace/OutreachPanel.tsx), [`AnnotatedMessage.tsx`](src/components/workspace/AnnotatedMessage.tsx), [`HelpDeskChat.tsx`](src/components/HelpDeskChat.tsx), [`ServerStatusPage.tsx`](src/components/ServerStatusPage.tsx), [`Tickets.tsx`](src/pages/admin/Tickets.tsx) | 3-pane split workspace with refresh persistence, Rose-Pearl Light / Matte Black-Pink Dark themes (`data-theme`), Guest workplace, visible **Logout** controls, SSE live sync, TypeSafe-style `/status` recovery page, guarded multi-turn Help Chatbot, Auth pages, and `/admin/*` management screens |
| **2. API & Security Gateway** | Python 3.12, FastAPI, Pydantic v2, SSE (`:8000`) | [`backend/main.py`](backend/main.py), [`backend/security.py`](backend/security.py), [`backend/guardrails.py`](backend/guardrails.py), [`backend/support_service.py`](backend/support_service.py) | `httpOnly` + `SameSite=Lax` cookie auth, CSRF verification, strict `user_id` tenant scoping, rate limits, 20k char cap, prompt-injection & off-topic blocking, SSE pub/sub stream (`/api/events`), ticket sanitizer, admin-only ticket severity/status workflow, and reversible PII masking (`email`, `phone`, `PAN`, `Aadhaar`, `card`) |
| **3. Hybrid AI & Rules Core** | Deterministic Unicode Regex, `MiniLM-L12-v2`, Gemini 2-Pass | [`backend/analyzer.py`](backend/analyzer.py), [`backend/rules.py`](backend/rules.py), [`backend/chat_import.py`](backend/chat_import.py), [`backend/embeddings.py`](backend/embeddings.py), [`backend/gemini_client.py`](backend/gemini_client.py), [`backend/quotes.py`](backend/quotes.py) | **Track 1** runs offline Unicode regex + MiniLM glossary/project matching; **Track 2** runs 2-pass Gemini (`Pass 1` explicit items -> `Pass 2` missing gaps & `P1`/`P2`/`P3` questions), followed by character-for-character quote verification, mandatory one-line reason enforcement, and 9 baseline gap detectors |
| **4. Storage & Delivery** | Local SQLite (15 tables), Disk Qdrant, SMTP / Slack / WhatsApp | [`backend/db.py`](backend/db.py), [`backend/outreach_service.py`](backend/outreach_service.py) | Stores accounts, sessions, projects, immutable snapshots, review logs, versioned config, contacts, `support_tickets` (`TKT-<HASH6>-<SEQ:04d>`), per-user `support_chat_sessions`, and audit logs in `./data/briefready.db`, user-scoped vectors in `./data/qdrant`, and SHA-256 verified outreach records |

---

## Component Workflow

<div align="center">
  <img src="docs/component-workflow.svg" alt="BriefReady End-to-End Component Workflow" width="100%" />
</div>

### Component Tree & Data Flow (Mermaid)

```mermaid
flowchart LR
  subgraph UI["React Component Hierarchy (src/)"]
    AUTH["AuthProvider\n(state/auth.tsx)"] --> TOP["TopBar.tsx\nReadiness + Theme + Logout"]
    AUTH --> STAT["ServerStatusPage.tsx\n/api/health + Recovery"]
    AUTH --> WS["Workspace.tsx (keyed by user.id)\n3-Pane Split + Search + Projects"]
    WS --> AM["AnnotatedMessage.tsx\nVerbatim Span Highlighter"]
    WS --> TR["Triage.tsx + TriageCard\nReason-Enforced Review"]
    WS --> DP["DraftPanel.tsx\nBriefTab + QuestionsTab"]
    DP --> OP["OutreachPanel.tsx\nDetailed AI Draft + SHA-256"]
    WS --> HD["HelpDeskChat.tsx (keyed by user.id)\nHistory + Multi-Turn Bot + My Tickets"]
    AUTH --> ADM["Admin Console\nDashboard / Tickets / Users / Config / Eval / Audit"]
    RT["realtime.ts\nSSE + BroadcastChannel"] -. live sync .-> WS
    RT -. live sync .-> HD
    RT -. live sync .-> ADM
  end

  subgraph API["FastAPI Services (backend/)"]
    WS -->|"POST /api/analyze"| AN["analyzer.py\nguardrails + rules + MiniLM + Gemini 2x"]
    TR -->|"POST /api/snapshots/{id}/review"| REV["main.py\n400 if blank reason + review_logs"]
    DP -->|"PUT /api/snapshots/{id}/draft"| DR["db.py\nsave brief & questions JSON"]
    OP -->|"POST /api/outreach/draft\nPOST & DELETE /api/outreach"| OS["outreach_service.py\n4-section draft + SHA-256 send"]
    HD -->|"POST /api/support/chat\nGET/PUT/DELETE /api/support/chats\nPOST /api/support/tickets"| SS["support_service.py\nContextual Bot + Sanitizer + pending tickets"]
    ADM -->|"GET/PUT /api/admin/tickets\nGET/PUT /api/admin/config"| ADMS["main.py\nAdmin Severity & Status + SSE emit"]
    ADMS -->|"GET /api/events"| RT
  end
```

### Human Review, Outreach Lock & Live Admin Ticket Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User as User / Guest
  participant UI as Workspace / Outreach / HelpBot
  participant Guard as Guardrails & Sanitizer
  participant Backend as FastAPI + AI Pipeline
  participant SSE as Live SSE + BroadcastChannel
  participant Admin as Admin Console (/admin/tickets)

  User->>UI: Click Edit / override in TriageCard (change label)
  UI->>Guard: Require non-empty statement & 1-line dev_note reason
  Guard->>Backend: POST /api/snapshots/{id}/review
  Backend-->>SSE: Persist snapshot + review_logs -> emit snapshot.reviewed

  User->>UI: Switch Outreach Channel -> Edit Detailed AI Draft -> Approve -> Send
  UI->>Backend: POST /api/outreach (SHA-256 hash check -> 409 if edited)
  Backend-->>User: Verify hash == approved text_hash -> SMTP / Slack / wa.me / mailto

  User->>UI: Ask Help Bot -> Click Raise Support Ticket
  UI->>Guard: POST /api/support/chat (block off-topic/injection; sanitize templates)
  Guard->>Backend: Allocate unique per-user code & priority='pending'
  Backend-->>SSE: emit ticket.created -> live update Admin queue & count
  Admin->>Backend: Choose Status (Open/In Progress/Resolved/Closed) & Level -> Save Changes
  Backend-->>SSE: emit ticket.updated -> live update My Tickets in User Drawer
```

---

## Component-by-Component Deep Dive & Architecture

Every React component and backend service is modularly typed via TypeScript interfaces in [`src/lib/types.ts`](src/lib/types.ts) and Pydantic v2 models in [`backend/main.py`](backend/main.py), and strictly scoped per `user_id`.

### 1. Intake & Evidence Components (`TopBar` · `Workspace` · `ServerStatusPage` · `AnnotatedMessage`)

<div align="center">
  <img src="docs/comp-pane-a-intake.svg" alt="Component Image and Architecture: TopBar, Workspace Intake, and AnnotatedMessage" width="100%" />
</div>

- **`TopBar`** ([`src/components/TopBar.tsx`](src/components/TopBar.tsx), [`src/lib/theme.ts`](src/lib/theme.ts)):
  - Displays live **Ready to Quote %**, `Confirmed` / `Unclear` / `Missing` pills, snapshot `History` selector, **Dark / Light** theme toggle (`localStorage['br_theme']` via `data-theme`), a directly visible **Logout** chip (`!user.is_guest`), and user navigation menu (`/login`, `/register`, `/profile`, `/admin/login`, `/admin`).
- **`Workspace` Controller & Persistence** ([`src/pages/Workspace.tsx`](src/pages/Workspace.tsx), [`src/lib/realtime.ts`](src/lib/realtime.ts)):
  - Wrapped by `user.id` (`<WorkspaceInner key={user?.id || 'guest'} />`) so guest data never leaks into registered accounts.
  - Manages the 3 resizable columns (`--col-a`, `--col-b`), live workspace search across projects/quotes/cards/brief/questions, project CRUD (`+ Create Project`, `Rename`, `Modify`, `Delete`, `Versions (v1..vN)`, `Export JSON`), channel switcher (`WhatsApp`, `Slack`, `Email`), and automatic `localStorage` draft + snapshot persistence (`br_ws_state_${userId}`) synced with SSE `analysis.created` / `snapshot.reviewed` events.
  - Auto-project matching in [`backend/analyzer.py`](backend/analyzer.py) checks Jaccard token overlap + MiniLM similarity so edited retries become `v2`, `v3` automatically.
- **`AnnotatedMessage` & `Legend`** ([`src/components/workspace/AnnotatedMessage.tsx`](src/components/workspace/AnnotatedMessage.tsx)):
  - Maps `analysis.segments` verbatim over immutable `original_text` (Confirmed vs Unclear spans plus nested search highlights) and cross-scrolls between Pane A and Pane B cards.
- **`ServerStatusPage`** ([`src/components/ServerStatusPage.tsx`](src/components/ServerStatusPage.tsx)):
  - Automatic health probe UI shown during boot loading or network/server errors (`502`/`503`/timeout), with live elapsed timer, escalating auto-retry countdown, latency display, and `/status` diagnostic preview route.

---

### 2. Review & Triage Components (`Triage` · `TriageCard` · `HighlightedQuote`)

<div align="center">
  <img src="docs/comp-pane-b-triage.svg" alt="Component Image and Architecture: Triage and TriageCard" width="100%" />
</div>

- **`Triage` Container** ([`src/components/workspace/Triage.tsx`](src/components/workspace/Triage.tsx)):
  - Renders conflict warnings (`analysis.conflicts` via [`backend/chat_import.py`](backend/chat_import.py)), sender filter dropdown, per-person chronological timeline toggle, and status filters (`All`, `Confirmed`, `Unclear`, `Missing`).
  - Groups cards cleanly across enabled dimensions (`orderGroup()`), hiding empty dimensions under filtered tabs while guaranteeing omitted dimensions surface explicit `MISSING` cards under `All`.
- **`TriageCard` & `HighlightedQuote`** ([`src/components/workspace/Triage.tsx`](src/components/workspace/Triage.tsx#L225-L441)):
  - Renders every item card with status badge, dimension, kind chip, verbatim quote (`vague_term` highlighted), and mandatory one-line `dev_note` reason.
  - Inline **Edit / override** enforces non-empty statement/reason on `POST /api/snapshots/{id}/review`, persists to `review_logs`, recomputes counts & readiness, and broadcasts real-time updates.

---

### 3. Brief Builder & Detailed Multi-Channel Outreach (`DraftPanel` · `OutreachPanel`)

<div align="center">
  <img src="docs/comp-pane-c-brief-outreach.svg" alt="Component Image and Architecture: DraftPanel and OutreachPanel" width="100%" />
</div>

- **`DraftPanel` (`BriefTab` & `QuestionsTab`)** ([`src/components/workspace/DraftPanel.tsx`](src/components/workspace/DraftPanel.tsx), [`src/lib/format.ts`](src/lib/format.ts)):
  - **`BriefTab`:** Converts confirmed items into resolved brief rows and uncertain/omitted items into `To be confirmed` rows alongside a Deliverables checklist, inline `AutoTextarea` editing, **Confirm / Reopen** live sync (`PUT /api/snapshots/{id}/review`), Markdown/Text copy, and `Save Edits` (`PUT /api/snapshots/{id}/draft`).
  - **`QuestionsTab`:** Prioritizes clarifying questions into `P1` (max 8 before quoting), `P2` (max 10 scope clarity), and `P3` (max 8 logistics) ordered by SRS relevance.
- **`OutreachPanel` & `outreach_service`** ([`src/components/workspace/OutreachPanel.tsx`](src/components/workspace/OutreachPanel.tsx), [`backend/outreach_service.py`](backend/outreach_service.py)):
  - Builds a full 4-section client outreach draft across **Email**, **WhatsApp**, and **Slack**, upgrading asynchronously via PII-redacted `POST /api/outreach/draft` unless already edited (`dirtyRef.current`).
  - Locking via **Approve this exact text** stores `SHA-256(text)` server-side; sending verifies exact hash equality (`HTTP 409` on mismatch) before dispatching via SMTP/`mailto:`, `wa.me`, or Slack.

---

### 4. Help Chatbot & Admin / Developer Console (`HelpDeskChat` · `/admin/*`)

<div align="center">
  <img src="docs/comp-helpdesk-admin.svg" alt="Component Image and Architecture: HelpDeskChat and Admin Console" width="100%" />
</div>

- **`HelpDeskChat` Floating Assistant** ([`src/components/HelpDeskChat.tsx`](src/components/HelpDeskChat.tsx), [`backend/support_service.py`](backend/support_service.py)):
  - Scoped strictly per `userId` (`key={userId}`, `br_help_chat_sessions_u_${userId}`) and backed by SQLite `support_chat_sessions` (`GET/PUT/DELETE /api/support/chats`), with **+ New Chat** and **History** management that survives `F5` refreshes cleanly without leaking across Guest ↔ Registered accounts.
  - **Multi-Turn Query-Specific Replies & Sanitizer:** `generate_support_chat_reply()` combines `chat_transcript`, HTTP code diagnostics (`400`–`503`), and 8 domain matchers (with PII-redacted Gemini support when configured). `sanitize_bot_reply()` strips internal format templates such as `(TKT-<USER6>-<SEQ>)` before display, and `validate_support_chat_message()` blocks greetings, off-topic requests, and prompt injections (`400`).
  - **Admin-Only Severity Assignment:** Users pick only **Problem type** in `Issue Chat` — severity selection is intentionally absent from the user form, and newly created tickets initialize with `priority = "pending"` and per-user IDs formatted **`TKT-{SHA256(user_id)[:6]}-{user_seq:04d}`**.
- **Developer / Admin Ticket Queue (`/admin/tickets`)** ([`src/pages/admin/Tickets.tsx`](src/pages/admin/Tickets.tsx)):
  - Protected by `<RequireAdmin />` and `require_admin()`. Streams live updates via SSE (`/api/events`) and `BroadcastChannel`, preserving unsaved form edits (`dirtyFormRef`) across background refreshes.
  - Admins filter by Ticket ID/email/status/problem type, decide **Problem level (Admin)** (`Pending review`, `Medium`, `High`, `Low`, `Critical`, `Not a problem`), set **Status** (`Open`, `In Progress`, `Resolved`, `Closed`), optionally add progress updates or required resolution notes (when `Resolved`/`Closed`), and click **Save Changes** — pushing updates straight to the user's **My Tickets** tab in real time.
- **Full Admin & Governance Suite:**
  - [`AdminNav.tsx`](src/components/AdminNav.tsx): Shared navigation across **Dashboard | Users | Tickets | Config | Audit | Evaluation | My profile** plus direct **Logout**.
  - [`AdminLogin.tsx`](src/pages/AdminLogin.tsx): Standard admin login plus judge demo credential helper (`admin@briefready.dev` / `Darshan@123`) when configured/seeded.
  - [`Dashboard.tsx`](src/pages/admin/Dashboard.tsx): Real-time metrics (`users`, `analyses`, `gemini_calls_today`, `analyses_today`, `open_tickets`).
  - [`Users.tsx`](src/pages/admin/Users.tsx) & [`UserDetail.tsx`](src/pages/admin/UserDetail.tsx): Account status toggles, temporary password issuance, and user activity drilldown.
  - [`Config.tsx`](src/pages/admin/Config.tsx): Live prompt editor (`analyst_instructions`), dimension toggles, readiness weights, Gemini model discovery/test, API key status, quota/send caps, and 1-click config rollback.
  - [`Evaluation.tsx`](src/pages/admin/Evaluation.tsx) & [`eval.ts`](src/lib/eval.ts): In-browser benchmark over [`eval/requests.json`](eval/requests.json) measuring precision/recall/F1 and JSON/CSV export.
  - [`Audit.tsx`](src/pages/admin/Audit.tsx): Real-time security, review override, ticket resolution, and outreach event audit viewer (`audit_log`).

---

### 5. Shared UI Primitives, Auth State & Backend Modules

| Category | Module | Internal Design & Responsibility |
| :--- | :--- | :--- |
| **Auth & Profile Pages** | [`auth.tsx`](src/state/auth.tsx), [`Login.tsx`](src/pages/Login.tsx), [`Register.tsx`](src/pages/Register.tsx), [`ForgotPassword.tsx`](src/pages/ForgotPassword.tsx), [`AdminLogin.tsx`](src/pages/AdminLogin.tsx), [`ChangePassword.tsx`](src/pages/ChangePassword.tsx), [`Profile.tsx`](src/pages/Profile.tsx) | `AuthProvider` bootstraps `/api/session` (auto guest provisioning), injects `x-csrf-token` in `api.ts`, resets SSE cleanly on login/logout (`resetRealtimeConnection()`), and tracks backend availability (`serverDown`). `Profile` supports profile updates, password changes, personal `GlossarySection`, account JSON export, account deletion, and visible **Logout** buttons. |
| **Reusable UI Atoms** | [`Panel.tsx`](src/components/Panel.tsx), [`AutoTextarea.tsx`](src/components/AutoTextarea.tsx), [`PasswordInput.tsx`](src/components/PasswordInput.tsx), [`Toast.tsx`](src/components/Toast.tsx), [`ui.tsx`](src/components/ui.tsx), [`GlossarySection.tsx`](src/components/GlossarySection.tsx), [`ServerStatusPage.tsx`](src/components/ServerStatusPage.tsx) | Bordered OS-window `Panel` shell; `ResizeObserver` + `requestAnimationFrame` `AutoTextarea`; eye-toggle `PasswordInput`; timed `useToast`; `ErrorLine`/`NoteLine`; CRUD `GlossarySection` synced to MiniLM/Qdrant; live server status/retry screen. |
| **Core Backend** | [`main.py`](backend/main.py), [`analyzer.py`](backend/analyzer.py), [`rules.py`](backend/rules.py), [`quotes.py`](backend/quotes.py), [`gemini_client.py`](backend/gemini_client.py), [`embeddings.py`](backend/embeddings.py), [`chat_import.py`](backend/chat_import.py) | Hybrid orchestrator combining Unicode regex (`rules.py`), conflict detection (`chat_import.py`), local multilingual MiniLM + disk Qdrant (`embeddings.py`), 2-pass Gemini schema generation (`gemini_client.py`), verbatim span verification + readiness math (`quotes.py`), SSE streaming (`/api/events`), and static SPA serving (`main.py`). |
| **Security, Data & Eval** | [`db.py`](backend/db.py), [`security.py`](backend/security.py), [`guardrails.py`](backend/guardrails.py), [`outreach_service.py`](backend/outreach_service.py), [`support_service.py`](backend/support_service.py), [`eval_service.py`](backend/eval_service.py), [`config.py`](backend/config.py), [`admin_reset.py`](backend/admin_reset.py) | WAL SQLite (`briefready.db`) with foreign keys & 15 tables (`accounts`, `sessions`, `login_attempts`, `projects`, `snapshots`, `review_logs`, `app_config`, `usage_events`, `audit_log`, `contacts`, `outreach_records`, `glossary`, `t3_timings`, `support_tickets`, `support_chat_sessions`), bcrypt password hashing, rate limiting, reversible PII masking, and admin reset CLI. |

---

## How to Run the Project (Step-by-Step)

Everything runs **100% locally inside this repository folder** using `./.venv` (Python) and SQLite + Disk Qdrant (`./data/`). You do **not** need Postgres, Redis, Qdrant Cloud, or any external database server.

> [!NOTE]
> **Python Runtime vs Frontend Build Tooling:** At runtime, FastAPI (`uvicorn backend.main:app`) runs and serves the compiled frontend (`dist/`) purely in Python — there is **no Node.js backend process**. Node.js (`package.json`, `vite.config.ts`) is only used to compile the React/TypeScript UI (`src/` → `dist/`) or run hot reload during frontend development (`npm run dev`).

### Step 0 — Install Prerequisites (One-Time Setup)

1. **Python `3.12.x`** — [python.org/downloads](https://www.python.org/downloads/)
2. **Node.js `20+` (includes `npm`, used to build `src/` → `dist/`)** — [nodejs.org](https://nodejs.org/)
3. **`uv` (fast Python package & `.venv` manager)**:
   - **Windows (PowerShell):**
     ```powershell
     powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
     ```
   - **macOS / Linux:**
     ```bash
     curl -LsSf https://astral.sh/uv/install.sh | sh
     ```

### Step 1 — Clone & Install Dependencies

```bash
git clone https://github.com/DarshK18/briefready.git
cd briefready
uv sync
npm ci
```

### Step 2 — Create Your `.env` File

- **Windows (PowerShell):** `Copy-Item .env.example .env`
- **macOS / Linux:** `cp .env.example .env`

Leave `GEMINI_API_KEY=` blank for instant offline rules + MiniLM mode, or add your Gemini API key for full 2-pass extraction and AI outreach drafting.

### Step 3 — Start the Application

#### Option A: Single-Command Local Server (Recommended for Judges & Demos)

Compiles `src/` into `dist/` and serves everything on **`http://127.0.0.1:8000`**:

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

## Environment Variables & Admin Guide

All supported environment variables live in [`.env.example`](.env.example) and [`backend/config.py`](backend/config.py):

| Variable | Required? | Default / Example | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | Optional | Empty (rules fallback) | Server-side Gemini API key (or save via Admin Config UI) |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Default Gemini model ID for 2-pass extraction, outreach, and diagnostics |
| `MINILM_MODEL` | Optional | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | Local multilingual embedding model |
| `ADMIN_EMAIL` | For Admin | `your-admin@example.com` | Email used when seeding the initial admin on `/admin/login` |
| `ADMIN_PASSWORD` | For Admin | `replace-with-a-strong-password` | Initial admin password (8–200 chars, letter + number) |
| `SESSION_SECRET` | Recommended | Random secret string | Pepper mixed into server-side session token hashes |
| `DATABASE_PATH` | Optional | `./data/briefready.db` | Local SQLite database file path |
| `QDRANT_PATH` | Optional | `./data/qdrant` | Local disk Qdrant storage path |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | Unset (`mailto:` fallback) | Direct SMTP credentials for sending approved emails |
| `SLACK_BOT_TOKEN`, `SLACK_WEBHOOK_URL` | Optional | Unset | Direct Slack delivery after SHA-256 verification |

<details>
<summary><strong>Deploying to Railway, Judge Demo Credentials & Resetting Admin Login</strong></summary>

1. **Set secrets in Railway Service Variables (not Git):** Configure `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, and `SESSION_SECRET` inside **Railway → Service → Variables**.
2. **Judge Admin Demo Access (`/admin/login`):** When the database is seeded with the judge credentials configured for evaluation, `/admin/login` also displays a 1-click **Fill credentials** helper card for reviewers.
3. **First deploy seeding:** `ensure_admin_seed()` creates an admin user on startup **only if zero admins exist**, trimming whitespace/wrapping quotes and requiring password update cleanly when flagged.
4. **Resetting an existing seeded admin:** Update `ADMIN_EMAIL` / `ADMIN_PASSWORD` and run:
   ```bash
   uv run --no-sync python -m backend.admin_reset
   ```

</details>

---

## Testing, Linting & Evaluation

```bash
# Run all 41 automated Python tests across guardrails, rules, admin reset, API workflow & support tickets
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
- [`test_admin_reset.py`](tests_py/test_admin_reset.py) — Admin CLI reset & seed safety tests
- [`test_api_workflow.py`](tests_py/test_api_workflow.py) — End-to-end guest workspace, 2-pass analysis, review, outreach SHA-256 lock, project versioning & export/delete tests
- [`test_guardrails_and_rules.py`](tests_py/test_guardrails_and_rules.py) — Input caps, prompt-injection blocks, PII redaction/restoration, Hinglish rules, MiniLM tenant isolation & 9 baseline gap detectors
- [`test_support_tickets.py`](tests_py/test_support_tickets.py) — Problem-only chatbot guardrails, placeholder sanitization, per-user sequential ticket IDs, admin-only severity assignment, chat persistence & guest↔account isolation

---

## Security & Data Invariants Built In

- **Immutable Source Text:** `original_text` is stored once per snapshot and never altered by review overrides, brief edits, or outreach drafts.
- **Tenant & Account Isolation:** Every project, snapshot, review log, glossary entry, contact, outreach record, support ticket, chatbot session (`support_chat_sessions` + `br_help_chat_sessions_u_${userId}`), and Qdrant vector query is scoped strictly by `user_id`.
- **Reversible PII Protection:** Emails, phone numbers, PAN, Aadhaar, and card numbers are redacted before sending prompts to Gemini and restored strictly inside your isolated snapshot or outreach draft.
- **Exact-Text Outreach Lock:** Outbound Email, WhatsApp, and Slack messages verify `SHA-256(message) == approved_hash` server-side (`HTTP 409` if edited).
- **Support Sanitizer & Admin Governance:** `sanitize_bot_reply()` strips internal ticket format templates before reaching users, off-topic/injection prompts return `400`, ticket priority triage (`pending` → `none`/`low`/`medium`/`high`/`critical`) is strictly admin-only, and marking tickets `resolved`/`closed` requires a developer/admin resolution note.
