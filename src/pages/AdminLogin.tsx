import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { api } from '../lib/api';
import { useAuth } from '../state/auth';
import { AuthShell } from './Login';
import { ErrorLine, Field } from '../components/ui';

const JUDGE_ADMIN_EMAIL = 'admin@briefready.dev';
const JUDGE_ADMIN_PASSWORD = 'Darshan@123';

export default function AdminLogin() {
  const navigate = useNavigate();
  const { user, signIn } = useAuth();
  const [email, setEmail] = useState(JUDGE_ADMIN_EMAIL);
  const [password, setPassword] = useState(JUDGE_ADMIN_PASSWORD);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      <div className="judge-cred-box">
        <div className="mono judge-cred-head">Judge Admin Credentials</div>
        <div className="mono judge-cred-row">Email: {JUDGE_ADMIN_EMAIL}</div>
        <div className="mono judge-cred-row">Password: {JUDGE_ADMIN_PASSWORD}</div>
        <button
          type="button"
          className="btn btn-small"
          style={{ marginTop: 6 }}
          onClick={() => {
            setEmail(JUDGE_ADMIN_EMAIL);
            setPassword(JUDGE_ADMIN_PASSWORD);
            setError(null);
          }}
        >
          Fill credentials
        </button>
      </div>
    </AuthShell>
  );
}
