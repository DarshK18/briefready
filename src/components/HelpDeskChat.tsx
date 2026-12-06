import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type {
  SupportChatTurn,
  SupportTicket,
  SupportTicketType,
  TicketPriority,
} from '../lib/types';

const FALLBACK_TYPES: SupportTicketType[] = [
  { value: 'analysis_bug', label: 'Analysis / Quote Error', default_priority: 'high', description: 'Wrong labels or analysis error' },
  { value: 'ui_glitch', label: 'UI / Display Issue', default_priority: 'medium', description: 'Layout, theme, or button glitch' },
  { value: 'account_auth', label: 'Login / Account / Session', default_priority: 'high', description: 'Sign-in or session problem' },
  { value: 'outreach_delivery', label: 'Email / WhatsApp / Slack Outreach', default_priority: 'high', description: 'Outreach send or contact issue' },
  { value: 'export_data', label: 'Export / Project Versioning', default_priority: 'medium', description: 'Export or version mismatch' },
  { value: 'quota_config', label: 'API Key / Quota / Config', default_priority: 'medium', description: 'Quota or key setup issue' },
  { value: 'other_issue', label: 'Other App Problem', default_priority: 'low', description: 'Other product problem' },
];

export function HelpDeskChat() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'tickets'>('chat');
  const [types, setTypes] = useState<SupportTicketType[]>(FALLBACK_TYPES);
  const [ticketType, setTicketType] = useState<string>('analysis_bug');
  const [priority, setPriority] = useState<TicketPriority>('high');
  const [subject, setSubject] = useState('');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<SupportChatTurn[]>([
    {
      role: 'system',
      text: 'BriefReady Issue Assistant — describe a bug, error, or problem you faced. Off-topic general chat is blocked. Select the problem type below to raise a support ticket.',
    },
  ]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastProblem, setLastProblem] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api.support
      .meta()
      .then((res) => {
        if (!cancelled && res.ticket_types?.length) {
          setTypes(res.ticket_types);
        }
      })
      .catch(() => {});
    api.support
      .listTickets()
      .then((res) => {
        if (!cancelled) setTickets(res.tickets || []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  const onSelectType = (nextType: string) => {
    setTicketType(nextType);
    const meta = types.find((t) => t.value === nextType);
    if (meta) setPriority(meta.default_priority);
  };

  const sendMessage = async (autoRaise: boolean) => {
    const clean = input.trim();
    if (!clean || busy) return;
    setError(null);
    setBusy(true);
    const nowIso = new Date().toISOString();
    const nextHistory: SupportChatTurn[] = [...messages, { role: 'user', text: clean, at: nowIso }];
    setMessages(nextHistory);
    setInput('');

    try {
      const res = await api.support.chat({
        message: clean,
        ticket_type: ticketType,
        auto_raise: autoRaise,
        chat_transcript: nextHistory,
      });
      setLastProblem(clean);
      if (res.suggested_type && !ticketType) {
        onSelectType(res.suggested_type);
      }
      if (!subject.trim() && res.suggested_subject) {
        setSubject(res.suggested_subject);
      }
      const added: SupportChatTurn[] = [{ role: 'assistant', text: res.reply, at: new Date().toISOString() }];
      if (res.ticket) {
        added.push({
          role: 'system',
          text: `Ticket created: ${res.ticket.ticket_code} (${res.ticket.ticket_type_label} · ${res.ticket.priority}). Our developer/admin team can review and resolve it now.`,
        });
        setTickets((prev) => [res.ticket!, ...prev]);
        setSubject('');
        setLastProblem('');
      }
      setMessages((prev) => [...prev, ...added]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Request blocked by support guardrail.';
      setError(msg);
      setMessages((prev) => [...prev, { role: 'guardrail', text: msg, at: new Date().toISOString() }]);
    } finally {
      setBusy(false);
    }
  };

  const raiseExplicitTicket = async () => {
    const desc = (input.trim() || lastProblem).trim();
    if (!desc || busy) {
      setError('Describe your problem in the chat box before raising a ticket.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const chosenMeta = types.find((t) => t.value === ticketType);
      const res = await api.support.createTicket({
        ticket_type: ticketType,
        subject: subject.trim() || `[${chosenMeta?.label || 'Support'}] ${desc.slice(0, 72)}`,
        description: desc,
        priority,
        chat_transcript: messages,
      });
      setTickets((prev) => [res.ticket, ...prev]);
      setInput('');
      setSubject('');
      setLastProblem('');
      setMessages((prev) => [
        ...prev,
        {
          role: 'system',
          text: `Ticket raised: ${res.ticket.ticket_code} (${res.ticket.ticket_type_label} · ${res.ticket.priority}). Track status under My Tickets.`,
        },
      ]);
      setTab('tickets');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not create ticket.';
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="help-dock">
      {open ? (
        <div className="help-drawer" role="dialog" aria-label="Help Chatbot and Support Tickets">
          <div className="help-head">
            <div>
              <span className="mono help-title">Help Chatbot &amp; Tickets</span>
              <span className="help-pill mono">Problems Only Guardrail</span>
            </div>
            <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>

          <div className="tabs" style={{ margin: '0 10px' }}>
            <button
              type="button"
              className={`tab ${tab === 'chat' ? 'tab-active' : ''}`}
              onClick={() => setTab('chat')}
            >
              Issue Chat
            </button>
            <button
              type="button"
              className={`tab ${tab === 'tickets' ? 'tab-active' : ''}`}
              onClick={() => setTab('tickets')}
            >
              My Tickets ({tickets.length})
            </button>
          </div>

          {tab === 'chat' ? (
            <div className="help-body">
              <div className="help-type-row">
                <label className="mono help-label" htmlFor="help-ticket-type">
                  Problem type
                </label>
                <select
                  id="help-ticket-type"
                  className="input"
                  style={{ flex: 1 }}
                  value={ticketType}
                  onChange={(e) => onSelectType(e.target.value)}
                >
                  {types.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <select
                  className="input input-narrow"
                  aria-label="Ticket priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TicketPriority)}
                >
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                  <option value="critical">critical</option>
                </select>
              </div>

              <div className="help-messages">
                {messages.map((m, idx) => (
                  <div key={idx} className={`help-msg help-msg-${m.role}`}>
                    <span className="mono help-msg-role">
                      {m.role === 'user'
                        ? 'You'
                        : m.role === 'assistant'
                          ? 'Help Bot'
                          : m.role === 'guardrail'
                            ? 'Guardrail'
                            : 'Ticket System'}
                    </span>
                    <div className="help-msg-text">{m.text}</div>
                  </div>
                ))}
              </div>

              {error ? <p className="error-line" style={{ margin: '4px 0' }}>{error}</p> : null}

              <input
                className="input"
                placeholder="Ticket subject (optional — auto-filled if blank)"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />

              <textarea
                className="help-input"
                placeholder="Describe the error or problem you faced (e.g. 'Cannot export JSON' or 'Login fails with 401')..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(false);
                  }
                }}
              />

              <div className="outreach-actions">
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={busy || !input.trim()}
                  onClick={() => void sendMessage(false)}
                >
                  {busy ? 'Checking…' : 'Ask Help Bot'}
                </button>
                <button
                  type="button"
                  className="btn btn-small btn-accent"
                  disabled={busy || !(input.trim() || lastProblem)}
                  onClick={() => {
                    if (input.trim()) void sendMessage(true);
                    else void raiseExplicitTicket();
                  }}
                >
                  Raise Support Ticket
                </button>
              </div>
            </div>
          ) : (
            <div className="help-body help-tickets-list">
              {tickets.length ? (
                tickets.map((t) => (
                  <div key={t.id} className="help-ticket-card">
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
                        {t.status}
                      </span>
                      <span className="card-srs">{t.ticket_type_label}</span>
                      <span className="card-srs mono">{t.priority}</span>
                    </div>
                    <p className="card-statement">{t.subject}</p>
                    <p className="card-note" style={{ color: 'var(--muted)' }}>
                      {t.description}
                    </p>
                    {t.admin_response ? (
                      <div className="help-resolution">
                        <span className="mono" style={{ fontSize: 10.5, fontWeight: 700 }}>
                          Developer / Admin Response{t.resolved_by ? ` (${t.resolved_by})` : ''}:
                        </span>
                        <div>{t.admin_response}</div>
                      </div>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="empty-note mono">
                  No tickets raised yet. Report a BriefReady problem in Issue Chat to generate a tracked ticket ID.
                </p>
              )}
            </div>
          )}
        </div>
      ) : null}

      <button
        type="button"
        className="btn btn-accent help-fab"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? 'Hide Help' : 'Help · Raise Ticket'}
      </button>
    </div>
  );
}
