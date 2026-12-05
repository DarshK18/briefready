import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { HistoryItem, Preset, User, Analysis } from '../lib/types';
import { applyTheme, getStoredTheme, type ThemeMode } from '../lib/theme';

export function TopBar({
  user,
  analysis,
  presets,
  history,
  onPreset,
  onHistory,
  onSignOut,
}: {
  user: User;
  analysis: Analysis | null;
  presets: Preset[];
  history: HistoryItem[];
  onPreset: (preset: Preset) => void;
  onHistory: (id: string) => void;
  onSignOut: () => void;
}) {
  const counts = analysis?.counts;
  const ready = analysis && typeof analysis.ready === 'number' ? analysis.ready : null;
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  return (
    <div className="topbar">
      <span className="brand">
        BriefReady<span className="brand-sub"> · Scope &amp; Brief Reviewer</span>
      </span>

      <span className={`readiness ${ready === null ? 'muted' : ''}`}>
        {typeof ready === 'number' ? `${ready}% Ready to Quote` : 'Ready to Quote: —'}
      </span>

      <span className="pills">
        <span className="pill pill-confirmed">Confirmed: {counts ? counts.confirmed : 0}</span>
        <span className="pill pill-unclear">Unclear: {counts ? counts.unclear : 0}</span>
        <span className="pill pill-missing">Missing: {counts ? counts.missing : 0}</span>
      </span>

      <label className="topbar-select">
        <span className="sr-only">Preset</span>
        <select
          value=""
          onChange={(e) => {
            const preset = presets.find((p) => p.id === e.target.value);
            if (preset) onPreset(preset);
            e.target.value = '';
          }}
        >
          <option value="">Presets…</option>
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <label className="topbar-select">
        <span className="sr-only">History</span>
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) onHistory(e.target.value);
            e.target.value = '';
          }}
        >
          <option value="">History ({history.length})</option>
          {history.map((h) => (
            <option key={h.id} value={h.id}>
              {h.title} — {typeof h.ready === 'number' ? `${h.ready}%` : '—'}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        className="theme-btn"
        onClick={toggleTheme}
        title="Switch light / dark theme"
        aria-label="Toggle color theme"
      >
        {theme === 'dark' ? 'Light' : 'Dark'}
      </button>

      <details className="menu">
        <summary className="menu-summary">{user.name}</summary>
        <div className="menu-list">
          {user.is_guest ? (
            <>
              <Link to="/login">Sign in</Link>
              <Link to="/register">Create account</Link>
              <Link to="/admin/login">Admin sign in</Link>
            </>
          ) : (
            <>
              <Link to="/profile">Profile</Link>
              {user.role === 'admin' ? <Link to="/admin">Admin</Link> : null}
              <button type="button" onClick={onSignOut}>
                Logout
              </button>
            </>
          )}
        </div>
      </details>
    </div>
  );
}
