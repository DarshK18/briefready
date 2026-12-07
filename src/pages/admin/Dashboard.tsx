import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { subscribeRealtime } from '../../lib/realtime';
import { AdminNav } from '../../components/AdminNav';
import { Panel } from '../../components/Panel';
import { ErrorLine, LoadingLine } from '../../components/ui';

interface Stats {
  users: number;
  analyses: number;
  gemini_calls_today: number;
  analyses_today: number;
  open_tickets?: number;
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      api.admin
        .stats()
        .then((next) => {
          if (alive) setStats(next);
        })
        .catch((e) => {
          if (alive) setError(e instanceof Error ? e.message : 'Could not load stats.');
        });
    };
    refresh();
    const unsub = subscribeRealtime(['ticket.created', 'ticket.updated', 'analysis.created', '*'], refresh);
    const poll = window.setInterval(refresh, 5000);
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
        <Panel title="Admin · Dashboard">
          <ErrorLine message={error} />
          {stats ? (
            <div className="counts">
              <div className="count">
                <span className="count-value mono">{stats.users}</span>
                <span className="count-label mono">users</span>
              </div>
              <div className="count">
                <span className="count-value mono">{stats.analyses}</span>
                <span className="count-label mono">analyses</span>
              </div>
              <div className="count">
                <span className="count-value mono">{stats.gemini_calls_today}</span>
                <span className="count-label mono">gemini calls today</span>
              </div>
              <div className="count">
                <span className="count-value mono">{stats.analyses_today}</span>
                <span className="count-label mono">analyses today</span>
              </div>
              <div className="count">
                <span className="count-value mono">{stats.open_tickets ?? 0}</span>
                <span className="count-label mono">open tickets</span>
              </div>
            </div>
          ) : (
            <LoadingLine label={error ? '' : 'Loading…'} />
          )}
          <p className="panel-copy">Counts only. Open Users, Tickets, Config or Audit above.</p>
        </Panel>
      </div>
    </div>
  );
}
