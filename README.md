<div align="center">

<img src="docs/hero-banner.svg" alt="BriefReady — Evidence-Linked Scope & Brief Reviewer" width="100%" />

<br />
<br />

[![Python 3.12](https://img.shields.io/badge/Python-3.12-2563EB?style=flat-square&logo=python&logoColor=white)](pyproject.toml)
[![FastAPI](https://img.shields.io/badge/FastAPI-API-03aa5c?style=flat-square&logo=fastapi&logoColor=white)](backend/main.py)
[![React 19](https://img.shields.io/badge/React-19-3b82f6?style=flat-square&logo=react&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-2563EB?style=flat-square&logo=typescript&logoColor=white)](tsconfig.json)
[![SQLite + Qdrant](https://img.shields.io/badge/Storage-SQLite%20%2B%20Qdrant-03aa5c?style=flat-square)](backend/db.py)
[![Gemini 2-Pass](https://img.shields.io/badge/AI-Gemini%202--Pass%20%2B%20MiniLM-3b82f6?style=flat-square)](backend/analyzer.py)

<p>
  <strong>BriefReady turns messy client messages into an evidence-linked brief you can quote from.</strong><br />
  No guessed deadlines. No invented page counts. Every requirement is proven against exact client quotes — or flagged honestly for confirmation, followed by detailed client outreach and guarded support ticketing.
</p>

[Why BriefReady](#what-is-briefready-plain-english-guide) ·
[Demo Walkthrough](#live-demo-walkthrough-try-in-60-seconds) ·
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

BriefReady fixes this inside a **3-pane side-by-side workspace** (styled in a clean Blue & Dark/Light OS-window theme):

| What It Reads | What It Separates | Why Beginners & Teams Love It |
| :--- | :--- | :--- |
| Messy plain text **or** pasted WhatsApp / Slack exports | 🟢 **CONFIRMED** — concrete requirement verified character-for-character in the original text | Never turns vague wishes into fake facts; shows the **exact quote** + one-line reason |
| English **and** Hinglish terms (`jaldi`, `kal`, `kal tak`, `fatafat`) | 🔵 **UNCLEAR** — stated wording that is subjective, ambiguous, or lacks measurable metrics | Highlights vague phrases directly in blue inside the original wording and links them to clarifying questions |
| Missing SRS / FRD project essentials across all 7 dimensions | 🔴 **MISSING** — important decisions omitted from the request (deadline, budget, pages, assets, payments/workflows, audience/scale, hosting/domain, DoD) | Never silently shows empty gaps; marks unresolved items cleanly as **`To be confirmed`** and builds client questions |

> [!TIP]
> **Works even with zero API key!** If you don't have a `GEMINI_API_KEY` yet, BriefReady still runs locally using its deterministic Unicode rules engine (`backend/rules.py`) and local multilingual MiniLM embeddings (`backend/embeddings.py`), tagging the snapshot as `not analysed yet` with a one-click **Retry** once you add a key.

---

## Live Demo Walkthrough (Try in 60 Seconds)

BriefReady has **no sign-in wall for the workspace**. As soon as you start the server and open **`http://127.0.0.1:8000`** (or `/app`), the backend creates an isolated guest session automatically.

<div align="center">
  <img src="docs/demo-preview.svg" alt="BriefReady Blue UI 3-Pane Workspace Demo Preview" width="100%" />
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
   - Pick **WhatsApp**, **Slack**, **Email**, or switch to **WhatsApp / Slack import** to paste raw chat threads, filter participants, and untick irrelevant banter.
   - Use **Auto-name / Match prompt…** (or **Create**, **Rename**, **Modify**, **Delete**) to organize requests into versioned projects (`v1`, `v2`, ...).
   - After analysis, your **original message remains read-only** below the editor with color-coded spans:
     - **Green underline** = verified `CONFIRMED` quote (`"4 pages: Home, Services, Doctors, Contact."`, `"Budget is INR 2 lakh."`)
     - **Blue highlight** = flagged `UNCLEAR` phrase (`"quickly"`, `"modern"`, `"simple"`)
   - Click any highlighted phrase in Pane A to scroll right to its review card in Pane B (and vice versa).

2. **Pane B — `Review (Confirmed · Unclear · Missing)`**
   - Displays detected project profile badges (`project_type`, `domain`, `size`) and your **Ready to Quote %** score.
   - Guarantees all 7 dimensions cover omitted scope cleanly as **`MISSING`** with a non-empty one-line reason (`dev_note`), and hides irrelevant empty dimensions under filtered tabs (`Confirmed`, `Unclear`, `Missing`).
   - Click **Edit / override** (enforces non-empty one-line reason), **Reject**, or **Save term** (stores custom/Hinglish terms in Qdrant/MiniLM).

3. **Pane C — `Brief & Questions` + Detailed Multi-Channel Outreach**
   - **Draft Brief & Deliverables Checklist tab**: Edit confirmed scope sections live and resolve `To be confirmed` fields with the green **Confirm** button.
   - **Prioritized Client Questions tab**: Organized automatically into **`P1`** (before quoting), **`P2`** (scope clarity), and **`P3`** (logistics).
   - **Detailed Approved Outreach (`OutreachPanel`)**: Auto-drafts a comprehensive 4-section client message (Greeting & Context → `1. Confirmed Requirements` by dimension → `2. Clarifications` → `3. Missing Decisions` → `4. P1/P2/P3 Questions` & Next Steps) across **Email**, **WhatsApp**, and **Slack**. You can edit any line before locking with **Approve this exact text** (SHA-256), and delete contacts or outreach history rows anytime.

4. **Floating Bottom-Right `Help · Raise Ticket`**
   - Opens the **Problem-Only Guardrailed Help Bot** to diagnose BriefReady issues or raise a typed support ticket with a unique per-user Ticket ID (`TKT-<USER6>-0001`). Admins/developers check and resolve tickets under `/admin/tickets`.

---

## 3D System Architecture

BriefReady follows a **4-tier local-first Blue architecture** designed so neither unverified LLM outputs nor untrusted inputs can leak across tenants or silently enter client quotes.

<div align="center">
  <img src="docs/architecture-3d.svg" alt="BriefReady 3D Isometric System Architecture" width="100%" />
</div>

### How the 4 Architectural Tiers Fit Together

| Tier | Component & Tech Stack | Core Files | Key Responsibilities |
| :--- | :--- | :--- | :--- |
| **1. Presentation UI** | React 19, TypeScript, Vite (`:5173` dev / static `dist/`) | [`src/pages/Workspace.tsx`](src/pages/Workspace.tsx), [`Triage.tsx`](src/components/workspace/Triage.tsx), [`DraftPanel.tsx`](src/components/workspace/DraftPanel.tsx), [`OutreachPanel.tsx`](src/components/workspace/OutreachPanel.tsx), [`AnnotatedMessage.tsx`](src/components/workspace/AnnotatedMessage.tsx), [`HelpDeskChat.tsx`](src/components/HelpDeskChat.tsx), [`Tickets.tsx`](src/pages/admin/Tickets.tsx) | 3-pane split workspace, workspace-wide search, Blue Light/Dark themes (`data-theme`), Guest workplace, guarded Help Chatbot, Auth pages, and `/admin/*` management screens |
| **2. API & Security Gateway** | Python 3.12, FastAPI, Pydantic v2 (`:8000`) | [`backend/main.py`](backend/main.py), [`backend/security.py`](backend/security.py), [`backend/guardrails.py`](backend/guardrails.py), [`backend/support_service.py`](backend/support_service.py) | `httpOnly` + `SameSite=Lax` cookie auth, CSRF checks, strict `user_id` tenant scoping, rate limits, 20k char cap, injection blocking, off-topic chatbot rejection, and reversible PII masking (`email`, `phone`, `PAN`, `Aadhaar`, `card`) |
| **3. Hybrid AI & Rules Core** | Deterministic Regex, `MiniLM-L12-v2`, Gemini 2-Pass | [`backend/analyzer.py`](backend/analyzer.py), [`backend/rules.py`](backend/rules.py), [`backend/chat_import.py`](backend/chat_import.py), [`backend/embeddings.py`](backend/embeddings.py), [`backend/gemini_client.py`](backend/gemini_client.py), [`backend/quotes.py`](backend/quotes.py) | **Track 1** runs offline regex & MiniLM glossary/history matching; **Track 2** runs 2-pass Gemini (`Pass 1` explicit items -> `Pass 2` missing gaps & `P1`/`P2`/`P3` questions), followed by character-for-character quote verification, mandatory one-line reason enforcement, and 9 baseline gap detectors |
| **4. Storage & Delivery** | Local SQLite, Disk Qdrant, SMTP / Slack / WhatsApp | [`backend/db.py`](backend/db.py), [`backend/outreach_service.py`](backend/outreach_service.py) | Stores projects, immutable versioned snapshots, review logs, versioned prompts/config, `support_tickets` (unique per-user IDs), audit events in `./data/briefready.db`, user-scoped vectors in `./data/qdrant`, and SHA-256 verified outreach records |

---

## Component Workflow

<div align="center">
  <img src="docs/component-workflow.svg" alt="BriefReady End-to-End Component Workflow" width="100%" />
</div>

### Component Tree & Data Flow (Mermaid)

```mermaid
flowchart LR
  subgraph UI["React Component Hierarchy (src/)"]
    AUTH["AuthProvider\n(state/auth.tsx)"] --> TOP["TopBar.tsx\nReadiness + Theme + Menu"]
    AUTH --> WS["Workspace.tsx\n3-Pane Split + Search + Projects"]
    WS --> AM["AnnotatedMessage.tsx\nVerbatim Span Highlighter"]
    WS --> TR["Triage.tsx + TriageCard\nReason-Enforced Review"]
    WS --> DP["DraftPanel.tsx\nBriefTab + QuestionsTab"]
    DP --> OP["OutreachPanel.tsx\nDetailed AI Draft + SHA-256"]
    WS --> HD["HelpDeskChat.tsx\nProblem Bot + Ticket Drawer"]
    AUTH --> ADM["Admin Console\nDashboard / Tickets / Users / Config / Eval / Audit"]
  end

  subgraph API["FastAPI Services (backend/)"]
    WS -->|"POST /api/analyze"| AN["analyzer.py\nguardrails + rules + MiniLM + Gemini 2x"]
    TR -->|"POST /api/snapshots/{id}/review"| REV["main.py\n400 if blank reason + review_logs"]
    DP -->|"PUT /api/snapshots/{id}/draft"| DR["db.py\nsave brief & questions JSON"]
    OP -->|"POST /api/outreach/draft\nPOST & DELETE /api/outreach"| OS["outreach_service.py\n4-section draft + SHA-256 send"]
    HD -->|"POST /api/support/chat\nPOST /api/support/tickets"| SS["support_service.py\nOff-topic block + TKT-USER-SEQ"]
    ADM -->|"GET/PUT /api/admin/tickets\nGET/PUT /api/admin/config"| ADMS["main.py\nAdmin Resolution & Eval"]
  end
```

### Human Review, Outreach Lock & Ticket Resolution Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User as User / Guest / Admin
  participant UI as Workspace / Outreach / HelpBot
  participant Guard as Guardrails & Validation
  participant Backend as FastAPI + AI Pipeline
  participant DB as SQLite & Audit Log

  User->>UI: Click Edit / override in TriageCard (change label)
  UI->>Guard: Require non-empty statement & 1-line dev_note reason
  Guard->>Backend: POST /api/snapshots/{id}/review
  Backend->>DB: Reject empty reason (400) OR update snapshot + review_logs

  User->>UI: Switch Outreach Channel -> Edit Detailed AI Draft
  UI->>Backend: POST /api/outreach/draft -> 4-section Email / WA / Slack
  User->>UI: Approve Exact Text -> Send
  UI->>Backend: POST /api/outreach (SHA-256 hash check -> 409 if edited)
  Backend->>DB: Verify hash == approved text_hash -> SMTP / Slack / wa.me / mailto

  User->>UI: Open Help Bot -> Select Problem Type -> Report Bug
  UI->>Guard: POST /api/support/chat (block casual/off-topic chat -> 400)
  Guard->>Backend: Allocate unique per-user TKT-<HASH6>-0001 -> save support_tickets
  User->>UI: Admin opens /admin/tickets -> Write Fix Note -> Solve & Resolve
  UI->>Backend: PUT /api/admin/tickets (require note -> status='resolved')
```

---

## Component-by-Component Deep Dive & Architecture

Every React component and backend service below is modularly isolated, typed with TypeScript interfaces in [`src/lib/types.ts`](src/lib/types.ts) and Pydantic v2 models in [`backend/main.py`](backend/main.py), and strictly isolated per `user_id`.

### 1. Intake & Evidence Components (`TopBar` · `Workspace` · `chatParser` · `AnnotatedMessage`)

<div align="center">
  <img src="docs/comp-pane-a-intake.svg" alt="Component Image and Architecture: TopBar, Workspace Intake, and AnnotatedMessage" width="100%" />
</div>

- **`TopBar`** ([`src/components/TopBar.tsx`](src/components/TopBar.tsx), [`src/lib/theme.ts`](src/lib/theme.ts)):
  - **How it works:** Receives `{ user, analysis, history, onHistory, onSignOut }`. Displays live **Ready to Quote %**, color-coded `Confirmed` / `Unclear` / `Missing` count pills, historical snapshot dropdown, Blue **Dark / Light** theme switcher (`initTheme()` persists `'dark'` default or `'light'` in `localStorage['br_theme']` via `data-theme` on `<html>`), and user menu (`/login`, `/register`, `/profile`, `/admin/login`, `/admin`).
  - **Architectural design:** Pure presentational header decoupled from workspace state; all counts derive directly from backend `analysis.counts` and `analysis.ready`.
- **`Workspace` Controller & `chatParser`** ([`src/pages/Workspace.tsx`](src/pages/Workspace.tsx), [`src/lib/chatParser.ts`](src/lib/chatParser.ts)):
  - **How it works:** Manages the 3 resizable panes (`Pane A`, `Pane B`, `Pane C` using CSS custom properties `--col-a` / `--col-b` and pointer drag splitters), workspace-wide live search across projects/quotes/cards/brief/questions, project CRUD controls (`Create`, `Rename`, `Modify`, `Delete`, `Versions v1..vN`), and channel switching (`WhatsApp`, `Slack`, `Email`, `WhatsApp / Slack import`).
  - **Chat import parser:** `parseChatExport()` parses iOS `[DD/MM/YY, HH:MM] Sender: msg`, Android `DD/MM/YY, HH:MM - Sender: msg`, and Slack multiline/inline headers using regex, rendering tickboxes so excluded banter never pollutes analysis.
  - **Auto-project matching:** When submitting without selecting a project, `backend/analyzer.py` (`_find_matching_project_for_modification`) checks Jaccard token overlap + MiniLM vector similarity so edited retries become `v2`, `v3` while distinct domains stay separate projects.
- **`AnnotatedMessage` & `Legend`** ([`src/components/workspace/AnnotatedMessage.tsx`](src/components/workspace/AnnotatedMessage.tsx)):
  - **How it works:** Maps `analysis.segments` verbatim over immutable `original_text`. Confirmed quotes render green bottom borders (`hl-CONFIRMED`), ambiguous quotes render blue highlight fills (`hl-UNCLEAR`), and search queries wrap nested matches (`hl-search`). Clicking any annotated span switches mobile tabs cleanly (`setPane('B')`) and scrolls `card-{id}` into view.

---

### 2. Review & Triage Components (`Triage` · `TriageCard` · `HighlightedQuote`)

<div align="center">
  <img src="docs/comp-pane-b-triage.svg" alt="Component Image and Architecture: Triage and TriageCard" width="100%" />
</div>

- **`Triage` Container** ([`src/components/workspace/Triage.tsx`](src/components/workspace/Triage.tsx)):
  - **How it works:** Renders conflict warnings (`analysis.conflicts` from `chat_import.py`), sender dropdown filter, **Per-person chronological timeline** toggle, and 4 status filter pills (`All`, `Confirmed`, `Unclear`, `Missing`).
  - **Smart dimension rendering:** Groups cards across enabled dimensions via `orderGroup()` (`CONFIRMED`/`UNCLEAR` first, `MISSING` ordered by `srsRank()`). Under filtered tabs (`Confirmed`, `Unclear`, `Missing`) or active search, hides dimensions with `0` matching items so only relevant cards appear; under `All`, backend `rules.py` + `analyzer.py` ensure omitted dimensions surface explicit `MISSING` cards.
- **`TriageCard` & `HighlightedQuote`** ([`src/components/workspace/Triage.tsx`](src/components/workspace/Triage.tsx#L225-L441)):
  - **How it works:** Renders every card with status badge, dimension, kind chip, optional chat sender badge, verbatim quote (`HighlightedQuote` marks `vague_term` inside the quote), and a mandatory single-line reason (`dev_note` with `fallbackItemReason()` guarantee).
  - **Inline Review Override Architecture:** Clicking **Edit / override** reveals status (`CONFIRMED` | `UNCLEAR` | `MISSING`), statement input, required one-line reason input prefilled with `oneLineReason`, and optional audit note. Submitting validates non-empty statement/reason client-side, then calls `POST /api/snapshots/{id}/review`, which collapses multi-line whitespace, rejects blank reasons on `override` with HTTP `400`, logs the transition inside SQLite `review_logs`, recomputes counts & readiness, and surfaces any API error cleanly inside `editError`.

---

### 3. Brief Builder & Detailed Multi-Channel Outreach (`DraftPanel` · `OutreachPanel`)

<div align="center">
  <img src="docs/comp-pane-c-brief-outreach.svg" alt="Component Image and Architecture: DraftPanel and OutreachPanel" width="100%" />
</div>

- **`DraftPanel` (`BriefTab` & `QuestionsTab`)** ([`src/components/workspace/DraftPanel.tsx`](src/components/workspace/DraftPanel.tsx), [`src/lib/format.ts`](src/lib/format.ts)):
  - **How it works (`BriefTab`):** `buildDraft()` converts confirmed items into resolved brief fields (`value = item.quote`) and `UNCLEAR`/`MISSING` items into unresolved rows marked `'To be confirmed'`, plus a Deliverables checklist. Every row supports inline `AutoTextarea` editing, add/remove field, **Confirm / Reopen** live confirmation toggle (`handleToggleBriefConfirm` syncs draft + persists review), Markdown/Text copy, and `Save Edits` (`PUT /api/snapshots/{id}/draft`).
  - **How it works (`QuestionsTab`):** Groups questions under `P1` (max 8 before quoting), `P2` (max 10 scope clarity), and `P3` (max 8 logistics) ordered by `srsRank`. Supports priority reassignment, custom questions, WhatsApp/Slack concise vs Email structured formatting, and **Confirm** toggles linked directly back to Draft Brief fields.
- **`OutreachPanel` & `outreach_service`** ([`src/components/workspace/OutreachPanel.tsx`](src/components/workspace/OutreachPanel.tsx), [`backend/outreach_service.py`](backend/outreach_service.py)):
  - **How it works:** Auto-generates a **comprehensive, multi-section client draft** identically detailed across **Email**, **WhatsApp** (`*bold*` headings), and **Slack**:
    1. Personalized greeting & readiness context,
    2. **Confirmed Requirements & Deliverables** (all items grouped by dimension with client quotes),
    3. **Points Needing Clarification** (vague phrases & risks),
    4. **Missing Scope Decisions (To Be Confirmed)**,
    5. **Prioritized Questions (`P1`/`P2`/`P3`)** & Next Steps.
  - **Editable & Safe Lifecycle:** Mounts with synchronous detailed draft (`draftOutreachMessage`), upgrades asynchronously via `POST /api/outreach/draft` (AI-generated with PII redaction/restoration when Gemini key exists, skipping overwrite if `dirtyRef.current` shows user typing). Editing text clears `approval` and `lastLink`; switching `contact` or `channel` resets stale approvals cleanly; **`delete contact`** (`DELETE /api/contacts`) and **`Delete`** per send-log row (`DELETE /api/outreach`) clean up records cleanly.
  - **Cryptographic SHA-256 Lock:** `Approve this exact text` persists `sha256(text)` on the server; `Send` re-verifies exact hash equality (`HTTP 409` on mismatch), extracts `Subject:` header into SMTP or `mailto:`, or opens `wa.me` / dispatches Slack Web API/Webhook with echoed integrity check.

---

### 4. Guarded Help Chatbot & Admin / Developer Console (`HelpDeskChat` · `/admin/*`)

<div align="center">
  <img src="docs/comp-helpdesk-admin.svg" alt="Component Image and Architecture: HelpDeskChat and Admin Console" width="100%" />
</div>

- **`HelpDeskChat` Floating Assistant** ([`src/components/HelpDeskChat.tsx`](src/components/HelpDeskChat.tsx), [`backend/support_service.py`](backend/support_service.py)):
  - **How it works:** Anchored globally in the workspace corner (`Help · Raise Ticket`) with two tabs: **Issue Chat** and **My Tickets**. Users select a **Problem Type** from the dropdown (`Analysis / Quote Error`, `UI / Display Issue`, `Login / Account / Session`, `Email / WhatsApp / Slack Outreach`, `Export / Project Versioning`, `API Key / Quota / Config`, `Other App Problem`) and priority (`low` | `medium` | `high` | `critical`).
  - **Problem-Only Guardrail Architecture:** Every message runs `validate_support_chat_message()` on the backend, rejecting empty/short messages, casual greetings (`"hi how are you"`, `"hello"`), off-topic requests (jokes, poems, general trivia, coding homework), and prompt injections (`enforce_no_injection`) with HTTP `400` rendered inline as a `Guardrail` warning bubble. Valid app problem reports return tailored diagnostics (offline playbook or PII-redacted Gemini help) and can raise tracked tickets via `POST /api/support/chat` (`auto_raise=true`) or `POST /api/support/tickets`.
  - **Unique Per-User Ticket Codes:** `allocate_user_ticket_code()` generates deterministic per-user IDs formatted **`TKT-{SHA256(user_id)[:6]}-{user_seq:04d}`** (enforced by SQLite `UNIQUE(ticket_code)` and `UNIQUE(user_id, user_seq)`).
- **Developer / Admin Ticket Resolution Window (`/admin/tickets`)** ([`src/pages/admin/Tickets.tsx`](src/pages/admin/Tickets.tsx)):
  - **How it works:** Guarded by `<RequireAdmin />` and backend `require_admin()`, displays `open`, `in_progress`, `resolved`, and `closed` summary KPIs, search by Ticket ID/email/text, problem-type & status filters, full reporter metadata, and expanded chatbot transcript. Developers/admins inspect tickets, update status/priority, and are required to enter a resolution note (`PUT /api/admin/tickets` enforces non-empty `admin_response` before solving/closing), which immediately appears inside the user's **My Tickets** tab.
- **Full Admin & Governance Suite:**
  - [`AdminNav.tsx`](src/components/AdminNav.tsx): Shared admin navigation strip linking **Dashboard | Users | Tickets | Config | Audit | Evaluation | My profile**.
  - [`Dashboard.tsx`](src/pages/admin/Dashboard.tsx): Real-time metadata counters (`users`, `analyses`, `gemini_calls_today`, `analyses_today`, `open_tickets`).
  - [`Users.tsx`](src/pages/admin/Users.tsx) & [`UserDetail.tsx`](src/pages/admin/UserDetail.tsx): Account table, active/disabled toggle, temp password generator, and single-user drilldown.
  - [`Config.tsx`](src/pages/admin/Config.tsx): Live prompt editor (`analyst_instructions`), dimension toggles, readiness score weights, Gemini model discovery/test, API key status (`env` vs `config`), daily quota/send caps, and 1-click config rollback (`config_versions`).
  - [`Evaluation.tsx`](src/pages/admin/Evaluation.tsx) & [`eval.ts`](src/lib/eval.ts): Runs [`eval/requests.json`](eval/requests.json) (30 requests) in-browser measuring quote precision/recall/F1, unverified quote count, unclear/missing recall, and JSON/CSV report export.
  - [`Audit.tsx`](src/pages/admin/Audit.tsx): Immutable security, review override, ticket resolution, and outreach event audit viewer (`audit_log`).

---

### 5. Shared UI Primitives, Auth State & Backend Modules

| Category | Module | Internal Design & Responsibility |
| :--- | :--- | :--- |
| **Auth & Profile Pages** | [`auth.tsx`](src/state/auth.tsx), [`Login.tsx`](src/pages/Login.tsx), [`Register.tsx`](src/pages/Register.tsx), [`ForgotPassword.tsx`](src/pages/ForgotPassword.tsx), [`AdminLogin.tsx`](src/pages/AdminLogin.tsx), [`ChangePassword.tsx`](src/pages/ChangePassword.tsx), [`Profile.tsx`](src/pages/Profile.tsx) | `AuthProvider` bootstraps `/api/session` (auto guest provisioning), injects `x-csrf-token` in `api.ts`, and listens to `br:unauthorized`. `Profile` supports updating studio metadata, changing password, embedding personal `GlossarySection`, exporting account JSON, and account deletion. |
| **Reusable UI Atoms** | [`Panel.tsx`](src/components/Panel.tsx), [`AutoTextarea.tsx`](src/components/AutoTextarea.tsx), [`PasswordInput.tsx`](src/components/PasswordInput.tsx), [`Toast.tsx`](src/components/Toast.tsx), [`ui.tsx`](src/components/ui.tsx), [`GlossarySection.tsx`](src/components/GlossarySection.tsx) | Square OS-window `Panel` shell; `ResizeObserver` + `requestAnimationFrame` `AutoTextarea` preventing clipped requirements; eye-toggle `PasswordInput`; timed `useToast`; `ErrorLine`/`NoteLine`; CRUD `GlossarySection` synced to MiniLM/Qdrant. |
| **Core Backend** | [`main.py`](backend/main.py), [`analyzer.py`](backend/analyzer.py), [`rules.py`](backend/rules.py), [`quotes.py`](backend/quotes.py), [`gemini_client.py`](backend/gemini_client.py), [`embeddings.py`](backend/embeddings.py), [`chat_import.py`](backend/chat_import.py) | Hybrid orchestrator combining Unicode regex (`rules.py`), conflict detection (`chat_import.py`), local multilingual MiniLM + Qdrant (`embeddings.py`), 2-pass Gemini schema generation (`gemini_client.py`), verbatim span verification + readiness math (`quotes.py`), and FastAPI REST + built SPA serving (`main.py`). |
| **Security, Data & Eval** | [`db.py`](backend/db.py), [`security.py`](backend/security.py), [`guardrails.py`](backend/guardrails.py), [`outreach_service.py`](backend/outreach_service.py), [`support_service.py`](backend/support_service.py), [`eval_service.py`](backend/eval_service.py), [`config.py`](backend/config.py), [`admin_reset.py`](backend/admin_reset.py) | WAL SQLite (`briefready.db`) with foreign keys & 13 tables (`accounts`, `sessions`, `projects`, `snapshots`, `review_logs`, `outreach_records`, `contacts`, `support_tickets`, `glossary`, `app_config`, `audit_log`, etc.), bcrypt password hashing, per-IP/email rate limiter, reversible PII masking, and CLI admin credential reset. |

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

#### Option A: Single-Command Local Server (Recommended for Beginners)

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
<summary><strong>Deploying to Railway & Managing / Resetting Admin Login</strong></summary>

1. **Set secrets in Railway Service Variables (not Git):** Configure `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GEMINI_API_KEY`, and `SESSION_SECRET` inside **Railway → Service → Variables**.
2. **First deploy seeding:** `ensure_admin_seed()` creates an admin user on startup **only if zero admins exist**, trimming whitespace/wrapping quotes and requiring password change on first login at `/admin/login`.
3. **Resetting an existing seeded admin:** Update `ADMIN_EMAIL` / `ADMIN_PASSWORD` and run:
   ```bash
   uv run --no-sync python -m backend.admin_reset
   ```

</details>

---

## Testing, Linting & Evaluation

```bash
# Run all automated Python tests (guardrails, rules, admin reset, API workflow, support tickets)
npm test
# or: uv run --no-sync pytest -v

# Check TypeScript & ESLint rules
npm run lint

# Build production frontend bundle into dist/
npm run build

# Run the 30-request live Gemini accuracy benchmark (requires GEMINI_API_KEY)
uv run --no-sync python scripts/run_eval.py
```

---

## Security & Data Invariants Built In

- **Immutable Source Text:** `original_text` is stored once per snapshot and never altered by review overrides, brief edits, or outreach drafts.
- **Tenant Isolation:** Every project, snapshot, review log, glossary entry, contact, outreach record, support ticket, and Qdrant vector query is scoped strictly by `user_id`.
- **Reversible PII Protection:** Emails, phone numbers, PAN, Aadhaar, and card numbers are redacted before sending prompts to Gemini and restored strictly inside your isolated snapshot or outreach draft.
- **Exact-Text Outreach Lock:** Outbound Email, WhatsApp, and Slack messages verify `SHA-256(message) == approved_hash` server-side so edited drafts cannot bypass approval.
- **Strict Support Guardrail & Admin Enforcement:** The help chatbot rejects off-topic chitchat and prompt injections (`400`), maintains unique per-user Ticket IDs (`TKT-<HASH6>-<SEQ:04d>`), and requires developer resolution notes when resolving tickets in `/admin/tickets`.
