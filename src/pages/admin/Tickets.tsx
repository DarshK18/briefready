import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { emitRealtimeLocal, subscribeRealtime } from '../../lib/realtime';
import { AdminNav } from '../../components/AdminNav';
import { Panel } from '../../components/Panel';
import { ErrorLine, LoadingLine, NoteLine } from '../../components/ui';
import { fmtDate } from '../../lib/format';
import type {
  SupportTicket,
  SupportTicketType,
  TicketPriority,
  TicketStatus,
} from '../../lib/types';

const PRIORITY_LABELS: Record<TicketPriority, string> = {
  pending: 'Needs triage',
  none: 'Not a problem',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

const STATUS_LABELS: Record<TicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

export default function AdminTickets() {
  const [tickets, setTickets] = useState<SupportTicket[] | null>(null);
  const [counts, setCounts] = useState<Record<TicketStatus, number>>({
    open: 0,
    in_progress: 0,
    resolved: 0,
    closed: 0,
  });
  const [types, setTypes] = useState<SupportTicketType[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [nextStatus, setNextStatus] = useState<TicketStatus>('in_progress');
  const [nextPriority, setNextPriority] = useState<TicketPriority>('pending');
  const [responseNote, setResponseNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedIdRef = useRef<string | null>(null);
  const dirtyFormRef = useRef(false);
  const filtersRef = useRef({ status: '', ticket_type: '', q: '' });

  const loadTickets = useCallback(
    (opts?: { status?: string; ticket_type?: string; q?: string; quiet?: boolean }) => {
      if (!opts?.quiet) setError(null);
      const nextStatusFilter = opts?.status ?? filtersRef.current.status;
      const nextTypeFilter = opts?.ticket_type ?? filtersRef.current.ticket_type;
      const nextSearch = opts?.q ?? filtersRef.current.q;

      api.admin
        .tickets({
          status: nextStatusFilter,
          ticket_type: nextTypeFilter,
          q: nextSearch,
        })
        .then((res) => {
          setTickets(res.tickets);
          setCounts(res.counts);
          if (res.ticket_types?.length) setTypes(res.ticket_types);
          if (res.tickets.length) {
            const match = selectedIdRef.current
              ? res.tickets.find((t) => t.id === selectedIdRef.current)
              : res.tickets[0];
            const active = match || res.tickets[0];
            const changedSelection = selectedIdRef.current !== active.id;
            selectedIdRef.current = active.id;
            setSelected(active);
            if (changedSelection || !dirtyFormRef.current) {
              setNextStatus(active.status);
              setNextPriority(active.priority);
              setResponseNote(active.admin_response || '');
              dirtyFormRef.current = false;
            }
          } else {
            selectedIdRef.current = null;
            setSelected(null);
          }
        })
        .catch((e) => {
          if (!opts?.quiet) setError(e instanceof Error ? e.message : 'Could not load tickets.');
        });
    },
    []
  );

  useEffect(() => {
    filtersRef.current = { status: statusFilter, ticket_type: typeFilter, q: search };
  }, [statusFilter, typeFilter, search]);

  useEffect(() => {
    let cancelled = false;
    api.admin
      .tickets()
      .then((res) => {
        if (cancelled) return;
        setTickets(res.tickets);
        setCounts(res.counts);
        if (res.ticket_types?.length) setTypes(res.ticket_types);
        if (res.tickets.length) {
          const first = res.tickets[0];
          selectedIdRef.current = first.id;
          setSelected(first);
          setNextStatus(first.status);
          setNextPriority(first.priority);
          setResponseNote(first.admin_response || '');
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not load tickets.');
      });

    const unsub = subscribeRealtime(['ticket.created', 'ticket.updated', '*'], () => {
      if (!cancelled) loadTickets({ quiet: true });
    });
    const poll = window.setInterval(() => {
      if (!cancelled) loadTickets({ quiet: true });
    }, 5000);

    return () => {
      cancelled = true;
      unsub();
      window.clearInterval(poll);
    };
  }, [loadTickets]);

  const pickTicket = (t: SupportTicket) => {
    selectedIdRef.current = t.id;
    dirtyFormRef.current = false;
    setSelected(t);
    setNextStatus(t.status);
    setNextPriority(t.priority);
    setResponseNote(t.admin_response || '');
    setNotice(null);
    setError(null);
  };

  const saveTicket = async () => {
    if (!selected || busy) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await api.admin.updateTicket({
        id: selected.id,
        status: nextStatus,
        priority: nextPriority,
        admin_response: responseNote,
      });
      dirtyFormRef.current = false;
      selectedIdRef.current = res.ticket.id;
      setSelected(res.ticket);
      setNextStatus(res.ticket.status);
      setNextPriority(res.ticket.priority);
      setResponseNote(res.ticket.admin_response || '');
      setNotice(`Updated ${res.ticket.ticket_code} → ${STATUS_LABELS[res.ticket.status] || res.ticket.status}`);
      emitRealtimeLocal('ticket.updated');
      loadTickets({ quiet: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update ticket.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen">
      <AdminNav />
      <div className="screen-grid screen-grid-one">
        <Panel title="Admin · Developer Support Tickets">
          <div className="counts" style={{ marginBottom: 12 }}>
            <div className="count">
              <span className="count-value mono">{counts.open}</span>
              <span className="count-label mono">open</span>
            </div>
            <div className="count">
              <span className="count-value mono">{counts.in_progress}</span>
              <span className="count-label mono">in progress</span>
            </div>
            <div className="count">
              <span className="count-value mono">{counts.resolved}</span>
              <span className="count-label mono">resolved</span>
            </div>
            <div className="count">
              <span className="count-value mono">{counts.closed}</span>
              <span className="count-label mono">closed</span>
            </div>
          </div>

          <div className="outreach-controls" style={{ marginBottom: 12 }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 200 }}
              placeholder="Search by Ticket ID (TKT-...), user email, or issue..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="input input-narrow"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                loadTickets({ status: e.target.value });
              }}
            >
              <option value="">All statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
            <select
              className="input"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                loadTickets({ ticket_type: e.target.value });
              }}
            >
              <option value="">All problem types</option>
              {types.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-small" onClick={() => loadTickets()}>
              Search / Refresh
            </button>
          </div>

          <ErrorLine message={error} />
          <NoteLine message={notice} />

          {tickets ? (
            <div className="ticket-admin-split">
              <div className="ticket-list-col">
                {tickets.length ? (
                  tickets.map((t) => (
                    <div
                      key={t.id}
                      className={`ticket-list-row ${selected?.id === t.id ? 'ticket-row-active' : ''}`}
                      onClick={() => pickTicket(t)}
                    >
                      <div className="card-head">
                        <span className="mono" style={{ fontWeight: 700 }}>
                          {t.ticket_code}
                        </span>
                        <span
                          className={`badge ${
                            t.status === 'resolved' || t.status === 'closed'
                              ? 'badge-CONFIRMED'
                              : t.status === 'in_progress'
                                ? 'badge-UNCLEAR'
                                : 'badge-MISSING'
                          }`}
                        >
                          {STATUS_LABELS[t.status] || t.status}
                        </span>
                        <span className="card-srs mono">{PRIORITY_LABELS[t.priority] || t.priority}</span>
                      </div>
                      <div style={{ fontWeight: 600, marginTop: 4 }}>{t.subject}</div>
                      <div className="mono muted" style={{ fontSize: 11, marginTop: 4 }}>
                        {t.user_email || t.user_name} · {t.ticket_type_label} · {fmtDate(t.updated_at)}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="empty-note mono">No support tickets match the current filter.</p>
                )}
              </div>

              {selected ? (
                <div className="ticket-detail-col">
                  <div className="card-head">
                    <span className="mono" style={{ fontSize: 14, fontWeight: 700 }}>
                      {selected.ticket_code}
                    </span>
                    <span className="badge badge-UNCLEAR">{selected.ticket_type_label}</span>
                    <span className="card-srs mono">user #{selected.user_seq}</span>
                  </div>

                  <p className="mono muted" style={{ fontSize: 11.5, margin: '6px 0' }}>
                    Reporter: {selected.user_name} ({selected.user_email}) · Created {fmtDate(selected.created_at)}
                    {selected.resolved_at ? ` · Resolved ${fmtDate(selected.resolved_at)} by ${selected.resolved_by}` : ''}
                  </p>

                  <h4 style={{ margin: '8px 0 4px' }}>{selected.subject}</h4>
                  <pre className="outreach-text">{selected.description}</pre>

                  {selected.chat_transcript?.length ? (
                    <details style={{ marginBottom: 10 }}>
                      <summary className="mono muted" style={{ cursor: 'pointer', fontSize: 11.5 }}>
                        Chatbot transcript ({selected.chat_transcript.length} messages)
                      </summary>
                      <div className="stack" style={{ marginTop: 6 }}>
                        {selected.chat_transcript.map((m, i) => (
                          <div key={i} className="mono" style={{ fontSize: 11 }}>
                            <strong>[{m.role}]</strong> {m.text}
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}

                  <div className="stack" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--hair)' }}>
                    <div className="outreach-controls">
                      <label className="mono" style={{ fontSize: 11.5 }}>
                        Status
                      </label>
                      <select
                        className="input input-narrow"
                        value={nextStatus}
                        onChange={(e) => {
                          dirtyFormRef.current = true;
                          setNextStatus(e.target.value as TicketStatus);
                        }}
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                      <label className="mono" style={{ fontSize: 11.5 }}>
                        Problem level (Admin)
                      </label>
                      <select
                        className="input input-narrow"
                        value={nextPriority}
                        onChange={(e) => {
                          dirtyFormRef.current = true;
                          setNextPriority(e.target.value as TicketPriority);
                        }}
                      >
                        <option value="pending">Pending review</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="low">Low</option>
                        <option value="critical">Critical</option>
                        <option value="none">Not a problem</option>
                      </select>
                    </div>

                    <textarea
                      className="help-input"
                      placeholder="Write progress update or resolution note (required when status is Resolved or Closed)..."
                      value={responseNote}
                      onChange={(e) => {
                        dirtyFormRef.current = true;
                        setResponseNote(e.target.value);
                      }}
                    />

                    <div className="outreach-actions">
                      <button
                        type="button"
                        className="btn btn-accent"
                        disabled={busy}
                        onClick={() => void saveTicket()}
                      >
                        {busy ? 'Saving…' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <LoadingLine label={error ? '' : 'Loading tickets…'} />
          )}
        </Panel>
      </div>
    </div>
  );
}
