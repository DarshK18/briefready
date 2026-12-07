import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PasswordInput } from '../components/PasswordInput';
import { api } from '../lib/api';
import { useAuth } from '../state/auth';
import { Panel } from '../components/Panel';
import { ErrorLine, Field, NoteLine } from '../components/ui';
import { GlossarySection } from '../components/GlossarySection';
import { fmtDate } from '../lib/format';

const CHANNELS = ['WhatsApp', 'Slack', 'Email'];

export function ProfilePage({ variant }: { variant: 'user' | 'admin' }) {
  const { user, setUser, signOut } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [jobTitle, setJobTitle] = useState(user?.job_title || '');
  const [studio, setStudio] = useState(user?.studio || '');
  const [channel, setChannel] = useState(user?.default_channel || 'WhatsApp');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNote, setProfileNote] = useState<string | null>(null);

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwNote, setPwNote] = useState<string | null>(null);

  const [deleteEmail, setDeleteEmail] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!user) return null;

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileError(null);
    setProfileNote(null);
    try {
      const res = await api.updateProfile({
        name,
        job_title: jobTitle,
        studio,
        default_channel: channel,
      });
      setUser(res.user);
      setProfileNote('Profile saved.');
    } catch (e) {
      setProfileError(e instanceof Error ? e.message : 'Could not save the profile.');
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPwError(null);
    setPwNote(null);
    if (next !== repeat) {
      setPwError('The two new passwords do not match.');
      return;
    }
    try {
      const res = await api.changePassword(current, next);
      setUser(res.user);
      setCurrent('');
      setNext('');
      setRepeat('');
      setPwNote('Password changed.');
    } catch (e) {
      setPwError(e instanceof Error ? e.message : 'Could not change the password.');
    }
  };

  const exportData = async () => {
    try {
      const data = await api.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'briefready-export.json';
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setProfileError(e instanceof Error ? e.message : 'Export failed.');
    }
  };

  const deleteAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setDeleteError(null);
    try {
      await api.deleteAccount(deleteEmail);
      api.setAuth(null, null);
      signOut();
      navigate('/login');
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : 'Could not delete the account.');
    }
  };

  const signOutEverywhere = async () => {
    try {
      await api.admin.signOutEverywhere();
      api.setAuth(null, null);
      signOut();
      navigate('/login');
    } catch (e) {
      setProfileError(e instanceof Error ? e.message : 'Could not sign out other sessions.');
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      /* ignore */
    }
    api.setAuth(null, null);
    signOut();
    navigate('/login');
  };

  return (
    <div className="screen">
      <div className="screen-head mono">
        <span>{variant === 'admin' ? '/admin/profile' : '/profile'}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link to="/app">← back to workspace</Link>
          <button type="button" className="btn btn-small" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </div>

      <div className="screen-grid">
        <Panel title="Account">
          <div className="kv">
            <span className="kv-key mono">name</span>
            <span>{user.name}</span>
            <span className="kv-key mono">email</span>
            <span className="mono">{user.email}</span>
            <span className="kv-key mono">role</span>
            <span>
              {user.role}
              {variant === 'admin' ? <span className="badge badge-admin">ADMIN</span> : null}
            </span>
            {variant === 'admin' ? (
              <>
                <span className="kv-key mono">last login</span>
                <span>{fmtDate(user.last_login_at)}</span>
              </>
            ) : null}
            <span className="kv-key mono">member since</span>
            <span>{fmtDate(user.created_at)}</span>
          </div>
          <form className="stack" onSubmit={saveProfile}>
            <Field label="Name">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} minLength={2} required />
            </Field>
            <Field label="Job title">
              <input className="input" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
            </Field>
            <Field label="Studio">
              <input className="input" value={studio} onChange={(e) => setStudio(e.target.value)} />
            </Field>
            <Field label="Default channel">
              <select className="input" value={channel} onChange={(e) => setChannel(e.target.value)}>
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <ErrorLine message={profileError} />
            <NoteLine message={profileNote} />
            <div className="outreach-actions">
              <button className="btn btn-accent" type="submit">
                Save profile
              </button>
              <button className="btn" type="button" onClick={handleLogout}>
                Logout
              </button>
            </div>
          </form>
        </Panel>

        <div className="stack-panels">
          <Panel title="Change password">
            <form className="stack" onSubmit={changePassword}>
              <Field label="Current password">
                <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" />
              </Field>
              <Field label="New password" hint="At least 8 characters, with a letter and a number.">
                <PasswordInput value={next} onChange={setNext} autoComplete="current-password" />
              </Field>
              <Field label="Repeat new password">
                <PasswordInput value={repeat} onChange={setRepeat} autoComplete="current-password" />
              </Field>
              <ErrorLine message={pwError} />
              <NoteLine message={pwNote} />
              <button className="btn" type="submit">
                Change password
              </button>
            </form>
          </Panel>

          <Panel title="My data">
            <p className="panel-copy">Download everything this account owns as JSON.</p>
            <button className="btn" type="button" onClick={exportData}>
              Export my data
            </button>
            <div className="divider" />
            <p className="panel-copy">Deleting the account removes its sessions and analyses. Type your email to confirm.</p>
            <form className="stack" onSubmit={deleteAccount}>
              <input
                className="input mono"
                placeholder={user.email}
                value={deleteEmail}
                onChange={(e) => setDeleteEmail(e.target.value)}
                required
              />
              <ErrorLine message={deleteError} />
              <button className="btn btn-danger" type="submit">
                Delete my account
              </button>
            </form>
            <GlossarySection />

            {variant === 'admin' ? (
              <>
                <div className="divider" />
                <p className="panel-copy">End every active session for this account.</p>
                <button className="btn" type="button" onClick={signOutEverywhere}>
                  Sign out everywhere
                </button>
              </>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}

export default ProfilePage;
