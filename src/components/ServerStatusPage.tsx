import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { applyTheme, getStoredTheme, type ThemeMode } from '../lib/theme';

export interface ServerStatusPageProps {
  mode?: 'loading' | 'down';
  errorStatus?: number;
  errorMessage?: string;
  errorPath?: string;
  onRetry?: () => Promise<boolean> | void;
  preview?: boolean;
}

const BACKOFF_SECONDS = [5, 8, 12, 15];

function formatDuration(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ServerStatusPage({
  mode = 'loading',
  errorStatus,
  errorMessage,
  errorPath = '/api/session',
  onRetry,
  preview = false,
}: ServerStatusPageProps) {
  const navigate = useNavigate();
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [previewMode, setPreviewMode] = useState<'loading' | 'down'>(mode);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [countdown, setCountdown] = useState<number>(BACKOFF_SECONDS[0]);
  const [probing, setProbing] = useState(false);
  const [lastProbeText, setLastProbeText] = useState<string>('Waiting to check backend…');
  const [lastLatency, setLastLatency] = useState<number | null>(null);
  const probingRef = useRef(false);

  const activeMode = preview ? previewMode : mode;

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  const runProbe = useCallback(async () => {
    if (probingRef.current) return;
    probingRef.current = true;
    setProbing(true);
    try {
      const probe = await api.checkHealth();
      setLastLatency(probe.latencyMs);
      if (probe.ok) {
        setLastProbeText(`Healthy at ${formatClock(Date.now())} (${probe.latencyMs} ms)`);
        if (onRetry && !preview) {
          await onRetry();
        }
      } else {
        setLastProbeText(
          `${probe.error || `HTTP ${probe.status || 'NET_ERR'}`} · checked ${formatClock(Date.now())}`
        );
      }
    } finally {
      probingRef.current = false;
      setProbing(false);
    }
  }, [onRetry, preview]);

  // Live boot timer & automatic recovery polling loop
  useEffect(() => {
    const startedAt = Date.now();
    let ticks = 0;
    let currentAttempt = 0;
    let nextRetryIn = BACKOFF_SECONDS[0];

    const id = window.setInterval(() => {
      ticks += 1;
      setElapsedMs(Date.now() - startedAt);

      if (activeMode === 'down' && !preview && ticks % 5 === 0) {
        nextRetryIn -= 1;
        if (nextRetryIn <= 0) {
          currentAttempt += 1;
          setAttempt(currentAttempt);
          const nextDelay = BACKOFF_SECONDS[Math.min(currentAttempt, BACKOFF_SECONDS.length - 1)];
          nextRetryIn = nextDelay;
          setCountdown(nextDelay);
          void runProbe();
        } else {
          setCountdown(nextRetryIn);
        }
      }
    }, 200);

    return () => window.clearInterval(id);
  }, [activeMode, preview, runProbe]);

  const handleManualRetry = () => {
    setAttempt((n) => n + 1);
    setCountdown(BACKOFF_SECONDS[0]);
    void runProbe();
  };

  const isDown = activeMode === 'down';
  const slowBoot = activeMode === 'loading' && elapsedMs >= 3500;
  const codeTag = isDown
    ? errorStatus && errorStatus > 0
      ? `HTTP ${errorStatus}`
      : 'NET_UNREACHABLE'
    : slowBoot
      ? 'COLD_START'
      : 'BOOT_SEQUENCE';

  const subsystemRows = [
    {
      index: '01',
      name: 'Client UI & TypeScript Shell',
      detail: 'React 19 workspace bundle & theme tokens loaded locally',
      badge: 'READY',
      tone: 'ok',
    },
    {
      index: '02',
      name: 'FastAPI Session & API Gateway',
      detail: isDown
        ? `${errorPath} unavailable (${codeTag})`
        : 'Establishing httpOnly session & CSRF token via /api/session',
      badge: isDown ? (probing ? 'PROBING' : 'OFFLINE') : 'CONNECTING',
      tone: isDown ? (probing ? 'warn' : 'down') : 'active',
    },
    {
      index: '03',
      name: 'Hybrid AI & MiniLM Vector Engine',
      detail: 'Deterministic regex rules, MiniLM-L12-v2 & Qdrant index',
      badge: isDown ? 'STANDBY' : 'QUEUED',
      tone: 'muted',
    },
    {
      index: '04',
      name: 'Immutable Request & Draft Vault',
      detail: 'Server snapshots & audit records isolated cleanly per tenant',
      badge: 'PRESERVED',
      tone: 'ok',
    },
  ];

  return (
    <main className="tsafe-screen" role="status" aria-live="polite" data-mode={activeMode}>
      <div className="tsafe-grid-bg" aria-hidden="true" />

      <section className="tsafe-sheet">
        {/* Corner crop marks echoing engineering manual layout */}
        <span className="tsafe-crop tsafe-crop-tl" aria-hidden="true">+</span>
        <span className="tsafe-crop tsafe-crop-tr" aria-hidden="true">+</span>
        <span className="tsafe-crop tsafe-crop-bl" aria-hidden="true">+</span>
        <span className="tsafe-crop tsafe-crop-br" aria-hidden="true">+</span>

        {/* Calibration spectrum strip */}
        <div className="tsafe-spectrum" aria-hidden="true">
          <span className="spec-blue" />
          <span className="spec-green" />
          <span className="spec-rose" />
          <span className="spec-amber" />
        </div>

        {/* Retro Unix / Manual Header Bar */}
        <header className="tsafe-topbar">
          <div className="tsafe-brand">
            <span className={`tsafe-dot ${isDown ? 'tsafe-dot-down' : 'tsafe-dot-live'}`} />
            <span className="mono tsafe-sys-id">SYS // BRIEFREADY-CORE</span>
            <span className="tsafe-sep">/</span>
            <span className="mono tsafe-code-chip">{codeTag}</span>
          </div>
          <div className="tsafe-top-actions">
            {preview ? (
              <div className="tsafe-preview-switch" role="group" aria-label="Preview status mode">
                <button
                  type="button"
                  className={`tsafe-mini-btn ${previewMode === 'loading' ? 'tsafe-mini-active' : ''}`}
                  onClick={() => setPreviewMode('loading')}
                >
                  Loading view
                </button>
                <button
                  type="button"
                  className={`tsafe-mini-btn ${previewMode === 'down' ? 'tsafe-mini-active' : ''}`}
                  onClick={() => setPreviewMode('down')}
                >
                  Server down view
                </button>
                <button
                  type="button"
                  className="tsafe-mini-btn"
                  onClick={() => navigate('/app')}
                >
                  Back to App
                </button>
              </div>
            ) : null}
            <button
              type="button"
              className="tsafe-mini-btn"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
        </header>

        {/* Primary Manual Statement + Vector Circuit Schematic */}
        <div className="tsafe-hero">
          <div className="tsafe-hero-copy">
            <div className="mono tsafe-kicker">
              {isDown
                ? 'INCIDENT // SERVICE TEMPORARILY UNAVAILABLE'
                : slowBoot
                  ? 'WARMING UP // BACKEND INITIALIZATION IN PROGRESS'
                  : 'HANDSHAKE // INITIALIZING WORKSPACE SESSION'}
            </div>
            <h1 className="tsafe-title">
              {isDown
                ? 'Server is temporarily offline or restarting.'
                : 'Booting BriefReady engine & session.'}
            </h1>
            <p className="tsafe-desc">
              {isDown
                ? errorMessage ||
                  'The backend API did not respond in time. This usually means the container is restarting or temporarily unreachable.'
                : slowBoot
                  ? 'The server is taking slightly longer than usual to wake up and load NLP embeddings. Hold tight — automatic handoff is active.'
                  : 'Verifying your isolated workspace session, loading deterministic rules, and synchronizing project snapshots.'}
            </p>
          </div>

          {/* Crisp SVG architectural signal schematic */}
          <div className="tsafe-schematic" aria-hidden="true">
            <svg viewBox="0 0 280 86" className="tsafe-svg">
              <rect x="6" y="16" width="66" height="52" className="svg-node svg-node-ok" />
              <text x="39" y="38" textAnchor="middle" className="svg-label">UI</text>
              <text x="39" y="53" textAnchor="middle" className="svg-sub">READY</text>

              <line x1="72" y1="42" x2="108" y2="42" className="svg-wire" />
              <circle
                cx="90"
                cy="42"
                r="3.5"
                className={isDown ? 'svg-pulse-down' : 'svg-pulse-live'}
              />

              <rect
                x="108"
                y="16"
                width="74"
                height="52"
                className={`svg-node ${isDown ? 'svg-node-down' : 'svg-node-active'}`}
              />
              <text x="145" y="38" textAnchor="middle" className="svg-label">API</text>
              <text x="145" y="53" textAnchor="middle" className="svg-sub">
                {isDown ? 'OFFLINE' : 'SYNC'}
              </text>

              <line x1="182" y1="42" x2="210" y2="42" className="svg-wire svg-wire-dim" />
              <rect x="210" y="16" width="64" height="52" className="svg-node svg-node-dim" />
              <text x="242" y="38" textAnchor="middle" className="svg-label">VAULT</text>
              <text x="242" y="53" textAnchor="middle" className="svg-sub">SAFE</text>
            </svg>
          </div>
        </div>

        {/* Continuous / Recovery Scan Bar */}
        <div className="tsafe-track-wrap" aria-hidden="true">
          <div className={`tsafe-track ${isDown && !probing ? 'tsafe-track-down' : 'tsafe-track-live'}`}>
            <div className="tsafe-track-beam" />
          </div>
        </div>

        {/* 4-Cell Engineering Telemetry Grid */}
        <div className="tsafe-metrics">
          <div className="tsafe-metric">
            <span className="mono tsafe-m-key">STATUS</span>
            <span className={`mono tsafe-m-val ${isDown ? 'tone-down' : 'tone-active'}`}>
              {isDown ? (probing ? 'PROBING…' : 'UNREACHABLE') : 'LOADING'}
            </span>
          </div>
          <div className="tsafe-metric">
            <span className="mono tsafe-m-key">TARGET</span>
            <span className="mono tsafe-m-val">{errorPath}</span>
          </div>
          <div className="tsafe-metric">
            <span className="mono tsafe-m-key">{isDown ? 'LAST PROBE' : 'ELAPSED'}</span>
            <span className="mono tsafe-m-val">
              {isDown
                ? lastLatency !== null
                  ? `${lastLatency} ms`
                  : errorStatus
                    ? `HTTP ${errorStatus}`
                    : 'TIMEOUT'
                : formatDuration(elapsedMs)}
            </span>
          </div>
          <div className="tsafe-metric">
            <span className="mono tsafe-m-key">AUTO-RETRY</span>
            <span className="mono tsafe-m-val">
              {isDown
                ? preview
                  ? 'PREVIEW MODE'
                  : probing
                    ? 'CHECKING…'
                    : `IN ${countdown}S (#${attempt + 1})`
                : 'ACTIVE'}
            </span>
          </div>
        </div>

        {/* Structured Subsystem Verification Matrix */}
        <div className="tsafe-table" role="table" aria-label="System subsystems status">
          <div className="tsafe-row tsafe-row-head" role="row">
            <span className="mono">IDX</span>
            <span className="mono">SUBSYSTEM / MODULE</span>
            <span className="mono">STATE</span>
          </div>
          {subsystemRows.map((row) => (
            <div className="tsafe-row" role="row" key={row.index}>
              <span className="mono tsafe-idx">{row.index}</span>
              <div className="tsafe-sub-main">
                <strong>{row.name}</strong>
                <span className="tsafe-sub-detail">{row.detail}</span>
              </div>
              <span className={`mono tsafe-state-pill tsafe-pill-${row.tone}`}>
                {row.badge}
              </span>
            </div>
          ))}
        </div>

        {/* Recovery Controls & Live Diagnostic Footnote */}
        <footer className="tsafe-footer">
          <div className="tsafe-foot-note mono">
            {isDown
              ? preview
                ? 'Previewing outage state. Stop backend server to verify live fallback on /app.'
                : lastProbeText
              : 'Waiting cleanly for /api/session handshake…'}
          </div>
          <div className="tsafe-foot-actions">
            {(isDown || slowBoot || preview) && (
              <>
                <button
                  type="button"
                  className="btn btn-accent tsafe-action-btn"
                  onClick={handleManualRetry}
                  disabled={probing}
                >
                  {probing ? 'Checking server…' : 'Retry connection'}
                </button>
                <button
                  type="button"
                  className="btn tsafe-action-btn"
                  onClick={() => window.location.reload()}
                >
                  Reload page
                </button>
              </>
            )}
          </div>
        </footer>
      </section>
    </main>
  );
}
