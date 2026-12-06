import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { api } from '../lib/api';
import { useAuth } from '../state/auth';
import { AuthShell } from './Login';
import { ErrorLine, Field } from '../components/ui';

export default function AdminLogin() {
  const navigate = useNavigate();
  const { user, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adminConfigured, setAdminConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    fetch('/api/health', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.admin_configured === 'boolean') {
          setAdminConfigured(d.admin_configured);
        }
      })
      .catch(() => {});
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.adminLogin(email, password);
      api.setAuth(null, res.csrf);
      const session = await api.getSession();
      signIn(session.user);
      navigate(session.user.must_change_password ? '/change-password' : '/admin');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  if (user && !user.is_guest && !user.must_change_password) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/app'} replace />;
  }

  return (
    <AuthShell
      footer={
        <>
          <Link to="/app">Open workspace</Link>
          <Link to="/login">User sign in</Link>
        </>
      }
    >
      <form onSubmit={submit} className="stack">
        <Field label="Admin email">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password">
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <ErrorLine message={error} />
        <button className="btn btn-accent btn-block" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Admin sign in'}
        </button>
      </form>
      <p className="panel-copy">
        {adminConfigured === false
          ? 'ADMIN_EMAIL and ADMIN_PASSWORD are not set on this server yet. Add them in Railway → Service → Variables (or local .env) and redeploy.'
          : 'Admin account is configured via ADMIN_EMAIL / ADMIN_PASSWORD in .env (or Railway → Service → Variables).'}
      </p>
    </AuthShell>
  );
}
