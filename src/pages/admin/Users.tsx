import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { AdminNav } from '../../components/AdminNav';
import { Panel } from '../../components/Panel';
import { ErrorLine, LoadingLine } from '../../components/ui';
import { fmtDate } from '../../lib/format';
import type { User } from '../../lib/types';

export default function AdminUsers() {
  const navigate = useNavigate();
  const [users, setUsers] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.admin
      .users()
      .then((res) => setUsers(res.users))
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load users.'));
  }, []);

  return (
    <div className="screen">
      <AdminNav />
      <div className="screen-grid screen-grid-one">
        <Panel title="Admin · Users">
          <ErrorLine message={error} />
          {users ? (
            <table className="table">
              <thead>
                <tr>
                  <th>email</th>
                  <th>name</th>
                  <th>role</th>
                  <th>status</th>
                  <th>last login</th>
                  <th>analyses</th>
                  <th>reset</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="row-link" onClick={() => navigate(`/admin/users/${u.id}`)}>
                    <td className="mono">{u.email}</td>
                    <td>{u.name}</td>
                    <td className="mono">{u.role}</td>
                    <td>
                      <span className={`badge badge-${u.status === 'active' ? 'CONFIRMED' : 'MISSING'}`}>
                        {u.status}
                      </span>
                    </td>
                    <td>{fmtDate(u.last_login_at)}</td>
                    <td className="mono">{u.analyses ?? 0}</td>
                    <td>
                      {u.reset_requested_at ? (
                        <span className="badge badge-UNCLEAR">requested</span>
                      ) : (
                        <span className="mono muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <LoadingLine label={error ? '' : 'Loading…'} />
          )}
        </Panel>
      </div>
    </div>
  );
}
