import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { api } from '../lib/api';
import { useAuth } from '../state/auth';
import { Panel } from '../components/Panel';
import { ErrorLine, Field } from '../components/ui';
import { applyTheme, getStoredTheme, type ThemeMode } from '../lib/theme';

export function AuthShell({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  return (
    <div className="auth-screen">
      <div className="auth-window">
        <Panel
          title="BriefReady"
          right={
            <button type="button" className="theme-btn" onClick={toggleTheme} aria-label="Toggle color theme">
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          }
        >
          <div className="auth-body">{children}</div>
        </Panel>
        {footer ? <div className="auth-footer">{footer}</div> : null}
      </div>
    </div>
  );
}

export default function Login() {
  const navigate = useNavigate();
  const { user, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.login(email, password);
      api.setAuth(null, res.csrf);
      const session = await api.getSession();
      signIn(session.user);
      navigate(session.user.must_change_password ? '/change-password' : '/app');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  if (user && !user.is_guest && !user.must_change_password) return <Navigate to="/app" replace />;

  return (
    <AuthShell
      footer={
        <>
          <Link to="/app">Open workspace (guest)</Link>
          <Link to="/register">Create an account</Link>
          <Link to="/forgot-password">Forgot password?</Link>
          <Link to="/admin/login">Admin sign in</Link>
        </>
      }
    >
      <form onSubmit={submit} className="stack">
        <Field label="Email">
          <input
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>
        <Field label="Password">
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <ErrorLine message={error} />
        <button className="btn btn-accent btn-block" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  );
}
