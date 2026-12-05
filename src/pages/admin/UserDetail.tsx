import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../lib/api';
import { AdminNav } from '../../components/AdminNav';
import { Panel } from '../../components/Panel';
import { ErrorLine, LoadingLine, NoteLine } from '../../components/ui';
import { copyText, fmtDate } from '../../lib/format';
import type { HistoryItem, User } from '../../lib/types';

export default function AdminUserDetail() {
  const { id = '' } = useParams();

  const [user, setUser] = useState<User | null>(null);
  const [analyses, setAnalyses] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [role, setRole] = useState('user');
  const [status, setStatus] = useState('active');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [tempPassword, setTempPassword] = useState<string | null>(null);

  const load = () => {
    api.admin
      .user(id)
      .then((res) => {
        setUser(res.user);
        setAnalyses(res.analyses);
        setName(res.user.name);
        setRole(res.user.role);
        setStatus(res.user.status);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load that user.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, [id]);

  const act = async (fn: () => Promise<unknown>, message: string) => {
    setError(null);
    setNote(null);
    try {
      await fn();
      setNote(message);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.');
    }
  };

  if (loading) {
    return (
      <div className="screen">
        <AdminNav />
        <LoadingLine label="Loading…" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="screen">
        <AdminNav />
        <ErrorLine message={error || 'User not found.'} />
        <Link to="/admin/users">← all users</Link>
      </div>
    );
  }

  return (
    <div className="screen">
      <AdminNav />
      <div className="screen-head mono">
        <span>/admin/users/{user.email}</span>
        <Link to="/admin/users">← all users</Link>
      </div>

      <div className="screen-grid">
        <Panel title="User">
          <div className="kv">
            <span className="kv-key mono">email</span>
            <span className="mono">{user.email}</span>
            <span className="kv-key mono">id</span>
            <span className="mono small">{user.id}</span>
            <span className="kv-key mono">status</span>
            <span className="mono">{user.status}</span>
            <span className="kv-key mono">role</span>
            <span className="mono">{user.role}</span>
            <span className="kv-key mono">last login</span>
            <span>{fmtDate(user.last_login_at)}</span>
            <span className="kv-key mono">created</span>
            <span>{fmtDate(user.created_at)}</span>
            <span className="kv-key mono">snapshots</span>
            <span className="mono">{analyses.length}</span>
          </div>

          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void act(() => api.admin.updateUser(user.id, { name }), 'Name saved.');
            }}
          >
            <label className="field">
              <span className="field-name">Name</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} minLength={2} required />
            </label>
            <button className="btn" type="submit">
              Save name
            </button>
          </form>

          <div className="divider" />

          <div className="inline-actions">
            <label className="mono">role</label>
            <select className="input input-narrow" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="user">user</option>
              <option value="admin">admin</option>
            </select>
            <button
              className="btn"
              type="button"
              onClick={() => void act(() => api.admin.updateUser(user.id, { role }), 'Role saved.')}
            >
              Apply role
            </button>
          </div>

          <div className="inline-actions">
            <label className="mono">status</label>
            <select className="input input-narrow" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="active">active</option>
              <option value="disabled">disabled</option>
            </select>
            <button
              className="btn"
              type="button"
              onClick={() => void act(() => api.admin.updateUser(user.id, { status }), 'Status saved.')}
            >
              Apply status
            </button>
          </div>

          <div className="divider" />

          <button
            className="btn"
            type="button"
            onClick={() =>
              void act(async () => {
                const res = await api.admin.tempPassword(user.id);
                setTempPassword(res.temp_password);
              }, 'Temporary password issued. Shown once.')
            }
          >
            Issue one-time temporary password
          </button>
          {tempPassword ? (
            <div className="temp-password">
              <span className="mono">{tempPassword}</span>
              <button
                className="btn btn-small"
                type="button"
                onClick={async () => {
                  if (await copyText(tempPassword)) setNote('Copied');
                }}
              >
                copy
              </button>
            </div>
          ) : null}

          <div className="divider" />

          <p className="panel-copy">Deleting removes this user&apos;s sessions, analyses, and Qdrant vectors. Type their email to confirm.</p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void act(() => api.admin.deleteUser(user.id, confirmEmail), 'User deleted.');
            }}
          >
            <input
              className="input mono"
              placeholder={user.email}
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
              required
            />
            <button className="btn btn-danger" type="submit">
              Delete user
            </button>
          </form>

          <ErrorLine message={error} />
          <NoteLine message={note} />
        </Panel>

        <div className="stack-panels">
          <Panel title="Snapshots metadata (tenant-isolated)">
            {analyses.length ? (
              <table className="table">
                <thead>
                  <tr>
                    <th>title</th>
                    <th>channel</th>
                    <th>ready</th>
                    <th>when</th>
                  </tr>
                </thead>
                <tbody>
                  {analyses.map((row) => (
                    <tr key={row.id}>
                      <td>{row.title}</td>
                      <td className="mono">{row.channel}</td>
                      <td className="mono">{typeof row.ready === 'number' ? `${row.ready}%` : '—'}</td>
                      <td>{fmtDate(row.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="empty-note mono">No snapshots yet.</p>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
