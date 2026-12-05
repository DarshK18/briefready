import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { api } from '../lib/api';
import { useAuth } from '../state/auth';
import { AuthShell } from './Login';
import { ErrorLine, Field } from '../components/ui';

export default function ChangePassword() {
  const navigate = useNavigate();
  const { user, setUser } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (next !== repeat) {
      setError('The two new passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.changePassword(current, next);
      setUser(res.user);
      navigate(user?.role === 'admin' ? '/admin' : '/app');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Password change failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <p className="forced-note">Your password must be changed before you continue.</p>
      <form onSubmit={submit} className="stack">
        <Field label="Current password">
          <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
        </Field>
        <Field label="New password" hint="At least 8 characters, with a letter and a number.">
          <PasswordInput value={next} onChange={setNext} autoComplete="new-password" />
        </Field>
        <Field label="Repeat new password">
          <PasswordInput value={repeat} onChange={setRepeat} autoComplete="new-password" />
        </Field>
        <ErrorLine message={error} />
        <button className="btn btn-accent btn-block" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </AuthShell>
  );
}
