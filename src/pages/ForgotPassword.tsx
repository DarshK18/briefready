import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { AuthShell } from './Login';
import { ErrorLine, Field, NoteLine } from '../components/ui';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const res = await api.forgotPassword(email);
      setNote(res.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell footer={<Link to="/login">Back to sign in</Link>}>
      <p className="panel-copy">Enter the email you sign in with. This deployment has no mail service, so an administrator sees the request and issues a one-time password that you must change at first sign-in.</p>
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
        <ErrorLine message={error} />
        <NoteLine message={note} />
        <button className="btn btn-accent btn-block" type="submit" disabled={busy}>
          {busy ? 'Sending…' : 'Request password reset'}
        </button>
      </form>
    </AuthShell>
  );
}
