import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { applyTheme, getStoredTheme, type ThemeMode } from '../lib/theme';

type OsKey = 'windows' | 'macos' | 'ubuntu';

interface DocsPayload {
  product: {
    name: string;
    version: string;
    tagline: string;
    active_provider?: string;
    active_model?: string;
  };
  endpoints: { method: string; path: string; purpose: string }[];
  platforms: Record<OsKey, string[]>;
  rules_setup: {
    regex_engine: string;
    numeric_guard: string;
    admin_config: string;
    personal_glossary: string;
  };
  direct_caller: {
    description: string;
  };
}

const PLATFORM_META: Record<OsKey, { title: string; prerequisites: string[] }> = {
  windows: {
    title: 'Windows 10 / 11 (PowerShell)',
    prerequisites: ['Python 3.12+ & uv', 'Node.js 20+ & npm', 'Git for Windows'],
  },
  macos: {
    title: 'macOS (Apple Silicon / Intel)',
    prerequisites: ['Homebrew, Python 3.12+ & uv', 'Node.js 20+ & npm', 'Xcode Command Line Tools'],
  },
  ubuntu: {
    title: 'Ubuntu / Debian Linux (22.04+ / 24.04)',
    prerequisites: ['python3.12, python3.12-venv, curl, git', 'Node.js 20+ LTS & npm', 'uv'],
  },
};

const FALLBACK_DOCS: DocsPayload = {
  product: {
    name: 'BriefReady',
    version: '2.0.0',
    tagline: 'Evidence-linked scope reviewer, 10-gap SRS auditor, and verified client outreach workspace.',
  },
  endpoints: [
    { method: 'GET', path: '/api/health', purpose: 'Liveness, MiniLM mode, Qdrant & active AI provider status' },
    { method: 'GET', path: '/api/docs', purpose: 'Full structured documentation & platform setup JSON' },
    { method: 'GET', path: '/api/session', purpose: 'Auto-provision guest httpOnly cookie + CSRF token' },
    { method: 'POST', path: '/api/analyze', purpose: 'Run guardrails + rules + MiniLM + 2-pass AI analysis (supports use_ai toggle)' },
    { method: 'POST', path: '/api/snapshots/{id}/review', purpose: 'Human item edit/override/reject with mandatory 1-line reason' },
    { method: 'PUT', path: '/api/snapshots/{id}/draft', purpose: 'Persist 8-Point Decision Checklist, 10-Field Brief & Prioritized Questions' },
    { method: 'POST', path: '/api/outreach', purpose: 'Approve exact SHA-256 hash and send via Email, WhatsApp, or Slack' },
    { method: 'POST', path: '/api/support/chat', purpose: 'Guarded problem-only Help Chatbot + per-user ticket allocation' },
  ],
  platforms: {
    windows: [
      'powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"',
      'git clone https://github.com/DarshK18/BriefReady.git; cd BriefReady',
      'uv sync; npm ci; Copy-Item .env.example .env',
      'npm run build; uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000',
    ],
    macos: [
      'brew install python@3.12 node uv',
      'git clone https://github.com/DarshK18/BriefReady.git && cd BriefReady',
      'uv sync && npm ci && cp .env.example .env',
      'npm run build && uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000',
    ],
    ubuntu: [
      'sudo apt update && sudo apt install -y python3.12 python3.12-venv nodejs npm curl libgomp1 git',
      'curl -LsSf https://astral.sh/uv/install.sh | sh',
      'git clone https://github.com/DarshK18/BriefReady.git && cd BriefReady',
      'uv sync && npm ci && cp .env.example .env',
      'npm run build && uv run --no-sync uvicorn backend.main:app --host 127.0.0.1 --port 8000',
    ],
  },
  rules_setup: {
    regex_engine:
      'backend/rules.py — Deterministic Unicode regex rules for English & Hinglish vague terms, impossible calendar dates, outside-context cues, brand comparisons, budget ceilings, and 10+ extended gap checks.',
    numeric_guard:
      'backend/quotes.py — verify_quote() + numbers_match_quote() ensure AI statements never introduce unquoted figures or altered units.',
    admin_config:
      '/admin/config — Edit analyst_instructions, discovery_instructions, dimensions, readiness weights, daily quotas, and AI keys live with 10-version rollback.',
    personal_glossary:
      '/profile — Add custom Hinglish/domain terms indexed into per-user Qdrant vectors (MiniLM-L12-v2).',
  },
  direct_caller: {
    description:
      'In Pane C (Reply Patcher / Outreach), open Setup Client Call / Meeting (direct_caller) to dial clients directly (tel:), generate Google Calendar invites, download .ics calendar files, or insert a scheduled call agenda derived from unresolved P1/P2 questions.',
  },
};

const NAV_SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'quickstart', label: 'Quickstart (Win / Mac / Ubuntu)' },
  { id: 'architecture', label: 'Project Architecture' },
  { id: 'rules-setup', label: 'Setting Up Rules' },
  { id: 'providers', label: 'AI Providers & Fallback' },
  { id: 'direct-caller', label: 'direct_caller Meetings' },
  { id: 'api-reference', label: 'API & Endpoints' },
];

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button type="button" className="docs-copy-btn" onClick={handleCopy}>
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

export default function DocsPage() {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };
  const [docs, setDocs] = useState<DocsPayload>(FALLBACK_DOCS);
  const [activeOs, setActiveOs] = useState<OsKey>('windows');
  const [activeSection, setActiveSection] = useState<string>('overview');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/docs')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data === 'object' && data.platforms) {
          setDocs(data as DocsPayload);
        }
      })
      .catch(() => {
        // Keep static fallback if backend is offline during static preview
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const currentCommands = docs.platforms[activeOs] || FALLBACK_DOCS.platforms[activeOs];
  const currentMeta = PLATFORM_META[activeOs];
  const commandBlock = currentCommands.join('\n');

  const ruleLayers = [
    { layer: '1. Deterministic Rule Engine', location: 'backend/rules.py', description: docs.rules_setup.regex_engine },
    { layer: '2. Quote & Numeric Guardrails', location: 'backend/quotes.py', description: docs.rules_setup.numeric_guard },
    { layer: '3. Live Admin Rules & Quotas', location: '/admin/config', description: docs.rules_setup.admin_config },
    { layer: '4. Personal Domain Glossary', location: '/profile', description: docs.rules_setup.personal_glossary },
  ];

  return (
    <div className="docs-shell">
      <header className="docs-topbar">
        <div className="docs-topbar-left">
          <Link to="/" className="docs-brand">
            <span className="docs-brand-mark" aria-hidden="true" />
            <span>{docs.product.name}</span>
          </Link>
          <span className="docs-badge">Documentation · v{docs.product.version}</span>
        </div>
        <div className="docs-topbar-actions">
          <a href="/api/docs" target="_blank" rel="noreferrer" className="docs-top-link">
            JSON Schema
          </a>
          <a href="/api/swagger" target="_blank" rel="noreferrer" className="docs-top-link">
            OpenAPI
          </a>
          <button type="button" className="theme-btn" onClick={toggleTheme}>
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
          <Link to="/" className="docs-cta-btn">
            Open Workspace
          </Link>
        </div>
      </header>

      <div className="docs-layout">
        <aside className="docs-sidebar" aria-label="Documentation navigation">
          <div className="docs-sidebar-group">GET STARTED</div>
          <nav className="docs-nav">
            {NAV_SECTIONS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={`docs-nav-link ${activeSection === item.id ? 'is-active' : ''}`}
                onClick={() => setActiveSection(item.id)}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="docs-sidebar-card">
            <div className="docs-sidebar-card-title">Live Config</div>
            <p className="docs-sidebar-card-copy">
              Need to inspect Swagger UI or adjust thresholds live?
            </p>
            <div className="docs-sidebar-links">
              <Link to="/admin/config">Admin Config</Link>
              <Link to="/profile">User Glossary</Link>
            </div>
          </div>
        </aside>

        <main className="docs-main">
          <section id="overview" className="docs-section">
            <div className="docs-eyebrow">GUIDE &amp; REFERENCE</div>
            <h1 className="docs-h1">{docs.product.name} Documentation</h1>
            <p className="docs-lead">{docs.product.tagline}</p>

            <div className="docs-callout docs-callout-info">
              <div className="docs-callout-title">Core Principle: Evidence-Anchored Scoping</div>
              <p>
                Every extracted item, contradiction, and missing requirement is linked to an exact verbatim quote
                from the client&apos;s raw WhatsApp, Slack, or Email message. BriefReady combines multi-pass LLM
                analysis with deterministic guardrails so agencies never quote on unverified assumptions.
              </p>
            </div>

            <div className="docs-grid-3">
              <div className="docs-card">
                <h3>Pane A · Client Input</h3>
                <p>
                  Paste WhatsApp, Slack, or Email requirements, manage project versions, and inspect inline
                  annotated quotes highlighting confirmed facts and ambiguities.
                </p>
              </div>
              <div className="docs-card">
                <h3>Pane B · Structured Review</h3>
                <p>
                  8-Point Decision Checklist, Extracted Items (9–12+ items per note) with inline status overrides,
                  and a 10-field Editable Draft Brief marked &ldquo;To be confirmed&rdquo; where gaps exist.
                </p>
              </div>
              <div className="docs-card">
                <h3>Pane C · Questions &amp; Outreach</h3>
                <p>
                  Prioritised P1/P2/P3 client questions, approved Email/WhatsApp/Slack outreach drafts, and
                  <strong> direct_caller</strong> instant call &amp; calendar invite scheduling.
                </p>
              </div>
            </div>
          </section>

          <section id="quickstart" className="docs-section">
            <h2 className="docs-h2">Quickstart: Windows, macOS &amp; Ubuntu</h2>
            <p className="docs-p">
              Select your operating system below to copy the exact setup and run sequence. BriefReady runs as a
              single FastAPI + React/Vite server on port <code>8000</code> (or Vite dev server on <code>5173</code>).
            </p>

            <div className="docs-os-tabs" role="tablist" aria-label="Operating System">
              {(['windows', 'macos', 'ubuntu'] as OsKey[]).map((os) => (
                <button
                  key={os}
                  type="button"
                  role="tab"
                  aria-selected={activeOs === os}
                  className={`docs-os-tab ${activeOs === os ? 'is-active' : ''}`}
                  onClick={() => setActiveOs(os)}
                >
                  {os === 'windows' ? 'Windows' : os === 'macos' ? 'macOS' : 'Ubuntu / Linux'}
                </button>
              ))}
            </div>

            <div className="docs-os-panel">
              <div className="docs-os-meta">
                <strong>{currentMeta.title}</strong>
                <span>Prerequisites: {currentMeta.prerequisites.join(' · ')}</span>
              </div>
              <div className="docs-codeblock">
                <div className="docs-codeblock-head">
                  <span>{activeOs === 'windows' ? 'powershell' : 'bash'}</span>
                  <CopyButton text={commandBlock} />
                </div>
                <pre>
                  <code>{commandBlock}</code>
                </pre>
              </div>
            </div>

            <div className="docs-callout docs-callout-tip">
              <div className="docs-callout-title">Development Hot-Reload Mode</div>
              <p>
                During UI development, run the backend with <code>uv run uvicorn backend.main:app --reload</code> and
                the frontend in a second terminal with <code>npm run dev</code> (proxies <code>/api</code> to port{' '}
                <code>8000</code> automatically).
              </p>
            </div>
          </section>

          <section id="architecture" className="docs-section">
            <h2 className="docs-h2">Project Architecture</h2>
            <p className="docs-p">
              BriefReady separates deterministic verification from generative extraction so rules remain auditable,
              fast, and safe to customize.
            </p>
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Directory / File</th>
                  <th>Responsibility</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><code>backend/main.py</code></td>
                  <td>FastAPI entrypoint, auth/session cookies, SPA serving, <code>/api/docs</code>, and API routes.</td>
                </tr>
                <tr>
                  <td><code>backend/ai.py</code></td>
                  <td>Multi-provider AI router (Groq Llama-3.3-70B, Mistral, Gemini) with deterministic fallback.</td>
                </tr>
                <tr>
                  <td><code>backend/rules.py</code></td>
                  <td>Deterministic 10-gap audit engine, quote matching, priority classification, and redaction rules.</td>
                </tr>
                <tr>
                  <td><code>backend/quotes.py</code></td>
                  <td>Quote readiness score calculation, Confirmed/Unclear/Missing counts, and decision checklist sync.</td>
                </tr>
                <tr>
                  <td><code>src/pages/Workspace.tsx</code></td>
                  <td>3-pane scoping workbench coordinating Pane A, Pane B, and Pane C state.</td>
                </tr>
                <tr>
                  <td><code>src/components/workspace/OutreachPanel.tsx</code></td>
                  <td>Channel drafting, <strong>direct_caller</strong> call/meeting scheduler, and audited dispatch.</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section id="rules-setup" className="docs-section">
            <h2 className="docs-h2">How to Set Up &amp; Customize Rules</h2>
            <p className="docs-p">
              Rules in BriefReady are organized in four clear layers—from environment keys to domain terminology—so
              teams can tune strictness without breaking core analysis.
            </p>

            <div className="docs-steps">
              {ruleLayers.map((item) => (
                <div key={item.layer} className="docs-step">
                  <div className="docs-step-head">
                    <strong>{item.layer}</strong>
                    <code>{item.location}</code>
                  </div>
                  <p>{item.description}</p>
                </div>
              ))}
            </div>

            <div className="docs-codeblock">
              <div className="docs-codeblock-head">
                <span>.env — Recommended Rule &amp; Provider Configuration</span>
                <CopyButton
                  text={`AI_PROVIDER=groq\nGROQ_API_KEY=gsk_...\nMISTRAL_API_KEY=mstrl_...\nGEMINI_API_KEY=AIza...\nSESSION_SECRET=change-me-in-production`}
                />
              </div>
              <pre>
                <code>{`AI_PROVIDER=groq\nGROQ_API_KEY=gsk_...\nMISTRAL_API_KEY=mstrl_...\nGEMINI_API_KEY=AIza...\nSESSION_SECRET=change-me-in-production`}</code>
              </pre>
            </div>
          </section>

          <section id="providers" className="docs-section">
            <h2 className="docs-h2">AI Providers &amp; Automatic Fallback</h2>
            <p className="docs-p">
              BriefReady checks the configured primary provider first and transparently falls back across available
              keys or the local deterministic rule engine if a quota limit (HTTP 402/429) occurs.
            </p>
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Env Variable</th>
                  <th>Default Model / Behavior</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Groq</strong></td>
                  <td><code>GROQ_API_KEY</code></td>
                  <td><code>llama-3.3-70b-versatile</code> — ultra-low latency multi-pass extraction</td>
                </tr>
                <tr>
                  <td><strong>Mistral</strong></td>
                  <td><code>MISTRAL_API_KEY</code></td>
                  <td><code>mistral-large-latest</code> — structured JSON brief &amp; gap review</td>
                </tr>
                <tr>
                  <td><strong>Gemini</strong></td>
                  <td><code>GEMINI_API_KEY</code></td>
                  <td><code>gemini-2.5-flash</code> — fallback reasoning &amp; outreach drafting</td>
                </tr>
                <tr>
                  <td><strong>Deterministic</strong></td>
                  <td>None required</td>
                  <td>Zero-dependency local rule engine in <code>backend/rules.py</code></td>
                </tr>
              </tbody>
            </table>
          </section>

          <section id="direct-caller" className="docs-section">
            <h2 className="docs-h2">direct_caller — Client Meeting &amp; Call Setup</h2>
            <p className="docs-p">{docs.direct_caller.description}</p>
            <ul className="docs-list">
              <li>One-click Phone Call (<code>tel:</code>) launch directly from the selected client contact.</li>
              <li>Pre-filled Google Calendar meeting link with auto-generated P1/P2 &amp; open brief agenda.</li>
              <li>Downloadable RFC 5545 <code>.ics</code> calendar invite compatible with Outlook, Apple Calendar, and Google Calendar.</li>
              <li>Insert Meeting Invite directly into the Email / WhatsApp / Slack outreach draft before sending.</li>
            </ul>
            <div className="docs-callout docs-callout-info">
              <div className="docs-callout-title">Zero External Calendar Auth Needed</div>
              <p>
                <strong>direct_caller</strong> generates standard <code>tel:</code> URIs, pre-populated Google
                Calendar links, and RFC 5545 <code>.ics</code> files directly in the browser—no OAuth setup
                required.
              </p>
            </div>
          </section>

          <section id="api-reference" className="docs-section">
            <h2 className="docs-h2">API &amp; Documentation Endpoints</h2>
            <p className="docs-p">
              Interactive OpenAPI documentation is hosted at <code>/api/swagger</code> and ReDoc at{' '}
              <code>/api/redoc</code>, while this editorial guide is served at <code>/docs</code> backed by{' '}
              <code>/api/docs</code>.
            </p>
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Endpoint</th>
                  <th>Purpose</th>
                </tr>
              </thead>
              <tbody>
                {docs.endpoints.map((ep) => (
                  <tr key={ep.path}>
                    <td>
                      <span className="docs-method">{ep.method}</span>
                    </td>
                    <td>
                      <code>{ep.path}</code>
                    </td>
                    <td>{ep.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </main>
      </div>
    </div>
  );
}
