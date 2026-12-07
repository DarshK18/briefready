import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { subscribeRealtime } from '../../lib/realtime';
import { AdminNav } from '../../components/AdminNav';
import { Panel } from '../../components/Panel';
import { ErrorLine } from '../../components/ui';
import { fmtDate } from '../../lib/format';
import type { AuditEntry } from '../../lib/types';

export default function AdminAudit() {
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<AuditEntry[]>([]);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      api.admin
        .audit()
        .then((res) => {
          if (alive) setRows(res.entries);
        })
        .catch((e) => {
          if (alive) setError(e instanceof Error ? e.message : 'Could not load the audit log.');
        });
    };
    refresh();
    const unsub = subscribeRealtime(['*'], refresh);
    const poll = window.setInterval(refresh, 8000);
    return () => {
      alive = false;
      unsub();
      window.clearInterval(poll);
    };
  }, []);

  return (
    <div className="screen">
      <AdminNav />
      <div className="screen-grid screen-grid-one">
        <Panel title="Admin · Audit log">
          <ErrorLine message={error} />
          <table className="table">
            <thead>
              <tr>
                <th>time</th>
                <th>actor</th>
                <th>action</th>
                <th>target</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  <td className="mono">{fmtDate(row.created_at)}</td>
                  <td className="mono">{row.actor_email || '—'}</td>
                  <td className="mono">{row.action}</td>
                  <td className="mono small">{row.target || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length ? <p className="empty-note mono">No entries yet.</p> : null}
        </Panel>
      </div>
    </div>
  );
}
