import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../state/auth';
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

const STARTER_TURN: SupportChatTurn = {
  role: 'system',
  text: 'BriefReady Help Assistant — describe your issue or select a problem type below to raise a support ticket.',
};

interface HelpChatSession {
  id: string;
  title: string;
  ticketType: string;
  priority: TicketPriority;
  subject: string;
  lastProblem: string;
  messages: SupportChatTurn[];
  updatedAt: string;
}

function makeChatId(): string {
  return `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function createFreshSession(ticketType = 'analysis_bug', priority: TicketPriority = 'high'): HelpChatSession {
  return {
    id: makeChatId(),
    title: 'New chat',
    ticketType,
    priority,
    subject: '',
    lastProblem: '',
    messages: [{ ...STARTER_TURN }],
    updatedAt: new Date().toISOString(),
  };
}

function readStoredSessions(storageKey: string): HelpChatSession[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [createFreshSession()];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return [createFreshSession()];
    const clean = parsed.filter(
      (s): s is HelpChatSession =>
        Boolean(s && typeof s === 'object' && typeof (s as HelpChatSession).id === 'string' && Array.isArray((s as HelpChatSession).messages))
    );
    return clean.length ? clean : [createFreshSession()];
  } catch {
    return [createFreshSession()];
  }
}

function writeStoredSessions(storageKey: string, sessions: HelpChatSession[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(sessions.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

export function HelpDeskChat() {
  const { user } = useAuth();
  const storageKey = `br_help_chat_history_${user?.id || 'guest'}`;
  return <HelpDeskChatInner key={storageKey} storageKey={storageKey} />;
}

function HelpDeskChatInner({ storageKey }: { storageKey: string }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'tickets'>('chat');
  const [showHistory, setShowHistory] = useState(false);
  const [types, setTypes] = useState<SupportTicketType[]>(FALLBACK_TYPES);
  const [sessions, setSessions] = useState<HelpChatSession[]>(() => readStoredSessions(storageKey));
  const [activeChatId, setActiveChatId] = useState<string>(() => readStoredSessions(storageKey)[0].id);

  const activeChat = sessions.find((s) => s.id === activeChatId) || sessions[0];
  const ticketType = activeChat.ticketType;
  const priority = activeChat.priority;
  const subject = activeChat.subject;
  const lastProblem = activeChat.lastProblem;
  const messages = activeChat.messages;

  const [input, setInput] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    writeStoredSessions(storageKey, sessions);
  }, [sessions, storageKey]);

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

  const patchActiveSession = (updater: (curr: HelpChatSession) => HelpChatSession) => {
    setSessions((prev) => {
      const updated = prev.map((s) => (s.id === activeChat.id ? updater(s) : s));
      return [...updated].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
  };

  const handleNewChat = () => {
    const fresh = createFreshSession();
    setSessions((prev) => [fresh, ...prev].slice(0, 30));
    setActiveChatId(fresh.id);
    setInput('');
    setError(null);
    setShowHistory(false);
    setTab('chat');
  };

  const handleSelectSession = (id: string) => {
    setActiveChatId(id);
    setError(null);
    setShowHistory(false);
    setTab('chat');
  };

  const handleDeleteSession = (id: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      const nextList = remaining.length ? remaining : [createFreshSession()];
      if (id === activeChat.id) {
        setActiveChatId(nextList[0].id);
      }
      return nextList;
    });
  };

  const onSelectType = (nextType: string) => {
    const meta = types.find((t) => t.value === nextType);
    patchActiveSession((curr) => ({
      ...curr,
      ticketType: nextType,
      priority: meta ? meta.default_priority : curr.priority,
    }));
  };

  const sendMessage = async (autoRaise: boolean) => {
    const clean = input.trim();
    if (!clean || busy) return;
    setError(null);
    setBusy(true);
    const nowIso = new Date().toISOString();
    const nextHistory: SupportChatTurn[] = [...messages, { role: 'user', text: clean, at: nowIso }];
    const autoTitle =
      activeChat.title === 'New chat' || !activeChat.title
        ? clean.slice(0, 48) + (clean.length > 48 ? '…' : '')
        : activeChat.title;

    patchActiveSession((curr) => ({
      ...curr,
      title: autoTitle,
      messages: nextHistory,
      updatedAt: nowIso,
    }));
    setInput('');

    try {
      const res = await api.support.chat({
        message: clean,
        ticket_type: ticketType,
        auto_raise: autoRaise,
        chat_transcript: nextHistory,
      });
      const added: SupportChatTurn[] = [{ role: 'assistant', text: res.reply, at: new Date().toISOString() }];
      let nextSubject = subject;
      if (!subject.trim() && res.suggested_subject) {
        nextSubject = res.suggested_subject;
      }
      let nextLastProblem = clean;
      if (res.ticket) {
        added.push({
          role: 'system',
          text: `Ticket created: ${res.ticket.ticket_code} (${res.ticket.ticket_type_label} · ${res.ticket.priority}). Our developer/admin team can review and resolve it now.`,
        });
        setTickets((prev) => [res.ticket!, ...prev]);
        nextSubject = '';
        nextLastProblem = '';
      }
      patchActiveSession((curr) => ({
        ...curr,
        ticketType: res.suggested_type && !curr.ticketType ? res.suggested_type : curr.ticketType,
        subject: nextSubject,
        lastProblem: nextLastProblem,
        messages: [...nextHistory, ...added],
        updatedAt: new Date().toISOString(),
      }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to send message.';
      setError(msg);
      patchActiveSession((curr) => ({
        ...curr,
        messages: [...nextHistory, { role: 'guardrail', text: msg, at: new Date().toISOString() }],
        updatedAt: new Date().toISOString(),
      }));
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
      patchActiveSession((curr) => ({
        ...curr,
        subject: '',
        lastProblem: '',
        messages: [
          ...curr.messages,
          {
            role: 'system',
            text: `Ticket raised: ${res.ticket.ticket_code} (${res.ticket.ticket_type_label} · ${res.ticket.priority}). Track status under My Tickets.`,
          },
        ],
        updatedAt: new Date().toISOString(),
      }));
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
            </div>
            <div className="help-head-actions">
              <button type="button" className="btn btn-small" onClick={handleNewChat}>
                + New Chat
              </button>
              <button
                type="button"
                className={`btn btn-small ${showHistory ? 'btn-accent' : ''}`}
                onClick={() => {
                  setTab('chat');
                  setShowHistory((v) => !v);
                }}
              >
                History ({sessions.length})
              </button>
              <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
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
              {showHistory ? (
                <div className="help-history-panel">
                  <div className="help-history-head">
                    <span className="mono help-label">Saved Chat History</span>
                    <button type="button" className="btn btn-small" onClick={() => setShowHistory(false)}>
                      Back to chat
                    </button>
                  </div>
                  <div className="help-history-list">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className={`help-history-item ${s.id === activeChat.id ? 'help-history-active' : ''}`}
                      >
                        <button
                          type="button"
                          className="help-history-select"
                          onClick={() => handleSelectSession(s.id)}
                        >
                          <span className="help-history-title">{s.title}</span>
                          <span className="mono help-history-meta">
                            {Math.max(0, s.messages.length - 1)} msgs · {s.updatedAt.slice(0, 16).replace('T', ' ')}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-small"
                          aria-label={`Delete chat ${s.title}`}
                          onClick={() => handleDeleteSession(s.id)}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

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
                  onChange={(e) =>
                    patchActiveSession((curr) => ({ ...curr, priority: e.target.value as TicketPriority }))
                  }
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
                        : m.role === 'assistant' || m.role === 'guardrail'
                          ? 'Help Bot'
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
                onChange={(e) =>
                  patchActiveSession((curr) => ({ ...curr, subject: e.target.value }))
                }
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
