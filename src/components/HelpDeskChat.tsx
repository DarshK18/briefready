import { useCallback, useEffect, useState } from 'react';
import { api, type SavedHelpChat } from '../lib/api';
import { emitRealtimeLocal, subscribeRealtime } from '../lib/realtime';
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
  text: 'BriefReady Help Assistant — ask a technical question or troubleshoot an issue below. Use the Tickets tab to raise a support ticket.',
};

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

const chatSessionsKey = (userId: string) => `br_help_chat_sessions_u_${userId}`;
const chatActiveKey = (userId: string) => `br_help_active_chat_u_${userId}`;

function makeChatId(): string {
  return `chat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function createFreshSession(ticketType = 'analysis_bug', priority: TicketPriority = 'pending'): SavedHelpChat {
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

function parseChatArray(raw: string | null): SavedHelpChat[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s): s is SavedHelpChat =>
        Boolean(
          s &&
            typeof s === 'object' &&
            typeof (s as SavedHelpChat).id === 'string' &&
            Array.isArray((s as SavedHelpChat).messages)
        )
    );
  } catch {
    return [];
  }
}

function mergeChatLists(primary: SavedHelpChat[], secondary: SavedHelpChat[]): SavedHelpChat[] {
  const byId = new Map<string, SavedHelpChat>();
  for (const item of [...secondary, ...primary]) {
    const prev = byId.get(item.id);
    if (!prev || item.updatedAt > prev.updatedAt || item.messages.length > prev.messages.length) {
      byId.set(item.id, item);
    }
  }
  const all = Array.from(byId.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  // Avoid piling up multiple empty untouched "New chat" stubs when real history exists
  const nonEmpty = all.filter((c) => c.messages.length > 1 || c.title !== 'New chat');
  const emptyNewest = all.find((c) => c.messages.length <= 1 && c.title === 'New chat');
  const result = emptyNewest && (!nonEmpty.length || emptyNewest.id === all[0]?.id)
    ? [emptyNewest, ...nonEmpty]
    : nonEmpty.length
      ? nonEmpty
      : [createFreshSession()];
  return result.slice(0, 40);
}

function loadInitialChatState(userId: string, legacyKey: string): { sessions: SavedHelpChat[]; activeId: string } {
  const sKey = chatSessionsKey(userId);
  const aKey = chatActiveKey(userId);
  // Remove pre-fix unscoped keys so guest history never bleeds into registered accounts
  try {
    localStorage.removeItem('br_help_chat_sessions_v2');
    localStorage.removeItem('br_help_active_chat_id_v2');
  } catch {
    // Ignore storage access errors
  }
  const userList = parseChatArray(localStorage.getItem(sKey));
  const legacyList = parseChatArray(localStorage.getItem(legacyKey));
  const merged = mergeChatLists(userList, legacyList);
  const savedActive = localStorage.getItem(aKey);
  const validActive = merged.find((s) => s.id === savedActive)?.id || merged[0].id;
  try {
    localStorage.setItem(sKey, JSON.stringify(merged));
    localStorage.setItem(aKey, validActive);
  } catch {
    // Ignore storage quota errors
  }
  return { sessions: merged, activeId: validActive };
}

function persistChatState(userId: string, sessions: SavedHelpChat[], activeId: string) {
  try {
    localStorage.setItem(chatSessionsKey(userId), JSON.stringify(sessions.slice(0, 40)));
    localStorage.setItem(chatActiveKey(userId), activeId);
  } catch {
    // Ignore storage quota errors
  }
}

export function HelpDeskChat() {
  const { user } = useAuth();
  const userId = user?.id || 'guest';
  const legacyKey = `br_help_chat_history_${userId}`;
  return <HelpDeskChatInner key={userId} userId={userId} legacyKey={legacyKey} />;
}

function HelpDeskChatInner({ userId, legacyKey }: { userId: string; legacyKey: string }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'chat' | 'tickets'>('chat');
  const [ticketSubTab, setTicketSubTab] = useState<'raise' | 'list'>('raise');
  const [showHistory, setShowHistory] = useState(false);
  const [types, setTypes] = useState<SupportTicketType[]>(FALLBACK_TYPES);
  const [typePickedManually, setTypePickedManually] = useState(false);
  const [chatState, setChatState] = useState(() => loadInitialChatState(userId, legacyKey));
  const sessions = chatState.sessions;
  const activeChat = sessions.find((s) => s.id === chatState.activeId) || sessions[0];

  const savedSessions = sessions.filter((s) => s.messages.length > 1 || s.title !== 'New chat');
  const ticketType = activeChat.ticketType;
  const subject = activeChat.subject;
  const lastProblem = activeChat.lastProblem;
  const messages = activeChat.messages;

  const [input, setInput] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshTickets = useCallback(() => {
    api.support
      .listTickets()
      .then((res) => setTickets(res.tickets || []))
      .catch(() => {});
  }, []);

  // Load server-persisted chat sessions & tickets for this user on mount / user switch
  useEffect(() => {
    let cancelled = false;
    api.support
      .listChats()
      .then((res) => {
        if (cancelled || !res.chats?.length) return;
        setChatState((prev) => {
          const merged = mergeChatLists(prev.sessions, res.chats);
          const nextActive = merged.find((s) => s.id === prev.activeId)?.id || merged[0].id;
          persistChatState(userId, merged, nextActive);
          return { sessions: merged, activeId: nextActive };
        });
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
  }, [userId]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    api.support
      .meta()
      .then((res) => {
        if (!cancelled && res.ticket_types?.length) setTypes(res.ticket_types);
      })
      .catch(() => {});
    refreshTickets();
    return () => {
      cancelled = true;
    };
  }, [open, refreshTickets]);

  // Real-time ticket updates from /admin/tickets or other tabs (even when drawer is closed)
  useEffect(() => {
    const unsub = subscribeRealtime(['ticket.updated', 'ticket.created', '*'], () => {
      refreshTickets();
    });
    const poll = window.setInterval(() => {
      if (open) refreshTickets();
    }, 5000);
    return () => {
      unsub();
      window.clearInterval(poll);
    };
  }, [open, refreshTickets]);

  const updateSessions = (
    updater: (curr: { sessions: SavedHelpChat[]; activeId: string }) => {
      sessions: SavedHelpChat[];
      activeId: string;
    },
    syncChat?: SavedHelpChat
  ) => {
    setChatState((prev) => {
      const next = updater(prev);
      persistChatState(userId, next.sessions, next.activeId);
      const target = syncChat || next.sessions.find((s) => s.id === next.activeId);
      if (target && target.messages.length > 1) {
        api.support.saveChat(target).catch(() => {});
      }
      return next;
    });
  };

  const patchActiveSession = (updater: (curr: SavedHelpChat) => SavedHelpChat, persistRemote = false) => {
    setChatState((prev) => {
      const current = prev.sessions.find((s) => s.id === prev.activeId) || prev.sessions[0];
      const updatedItem = updater(current);
      const nextSessions = prev.sessions
        .map((s) => (s.id === current.id ? updatedItem : s))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      persistChatState(userId, nextSessions, updatedItem.id);
      if (persistRemote && updatedItem.messages.length > 1) {
        api.support.saveChat(updatedItem).catch(() => {});
      }
      return { sessions: nextSessions, activeId: updatedItem.id };
    });
  };

  const handleNewChat = () => {
    const isAlreadyBlank = activeChat.messages.length <= 1 && activeChat.title === 'New chat';
    if (!isAlreadyBlank) {
      const fresh = createFreshSession();
      updateSessions((prev) => ({
        sessions: [fresh, ...prev.sessions.filter((s) => s.messages.length > 1 || s.title !== 'New chat')].slice(0, 40),
        activeId: fresh.id,
      }));
    }
    setTypePickedManually(false);
    setInput('');
    setError(null);
    setShowHistory(false);
    setTab('chat');
  };

  const handleSelectSession = (id: string) => {
    updateSessions((prev) => ({ ...prev, activeId: id }));
    setTypePickedManually(false);
    setError(null);
    setShowHistory(false);
    setTab('chat');
  };

  const handleDeleteSession = (id: string) => {
    api.support.deleteChat(id).catch(() => {});
    updateSessions((prev) => {
      const remaining = prev.sessions.filter((s) => s.id !== id);
      const nextList = remaining.length ? remaining : [createFreshSession()];
      const nextActive = prev.activeId === id ? nextList[0].id : prev.activeId;
      return { sessions: nextList, activeId: nextActive };
    });
  };

  const onSelectType = (nextType: string) => {
    setTypePickedManually(true);
    patchActiveSession((curr) => ({
      ...curr,
      ticketType: nextType,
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

    patchActiveSession(
      (curr) => ({
        ...curr,
        title: autoTitle,
        messages: nextHistory,
        updatedAt: nowIso,
      }),
      true
    );
    setInput('');

    try {
      const res = await api.support.chat({
        message: clean,
        ticket_type: typePickedManually || autoRaise ? ticketType : '',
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
          text: `Ticket created: ${res.ticket.ticket_code} (${res.ticket.ticket_type_label}). Pending admin review.`,
        });
        setTickets((prev) => [res.ticket!, ...prev]);
        emitRealtimeLocal('ticket.created');
        nextSubject = '';
        nextLastProblem = '';
      }
      patchActiveSession(
        (curr) => ({
          ...curr,
          ticketType: typePickedManually ? curr.ticketType : res.suggested_type || curr.ticketType,
          priority: 'pending',
          subject: nextSubject,
          lastProblem: nextLastProblem,
          messages: [...nextHistory, ...added],
          updatedAt: new Date().toISOString(),
        }),
        true
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unable to send message.';
      setError(msg);
      patchActiveSession(
        (curr) => ({
          ...curr,
          messages: [...nextHistory, { role: 'guardrail', text: msg, at: new Date().toISOString() }],
          updatedAt: new Date().toISOString(),
        }),
        true
      );
    } finally {
      setBusy(false);
    }
  };

  const raiseExplicitTicket = async () => {
    const desc = (ticketDesc.trim() || lastProblem || subject.trim()).trim();
    if (!desc || busy) {
      setError('Describe your problem before raising a ticket.');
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
        chat_transcript: messages,
      });
      setTickets((prev) => [res.ticket, ...prev]);
      emitRealtimeLocal('ticket.created');
      setTicketDesc('');
      patchActiveSession(
        (curr) => ({
          ...curr,
          subject: '',
          lastProblem: '',
          messages: [
            ...curr.messages,
            {
              role: 'system',
              text: `Ticket raised: ${res.ticket.ticket_code} (${res.ticket.ticket_type_label}). Track admin review live under My Tickets.`,
            },
          ],
          updatedAt: new Date().toISOString(),
        }),
        true
      );
      setTab('tickets');
      setTicketSubTab('list');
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
                History ({savedSessions.length})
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
                onClick={() => {
                  setTab('tickets');
                  setError(null);
                  refreshTickets();
                }}
              >
                Tickets ({tickets.length})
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
                      {savedSessions.length ? (
                        savedSessions.map((s) => (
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
                        ))
                      ) : (
                        <p className="empty-note mono" style={{ padding: '6px 2px' }}>
                          No saved chats yet. Ask a question below to start a saved thread.
                        </p>
                      )}
                    </div>
                  </div>
                ) : null}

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

                <textarea
                  className="help-input"
                  placeholder="Ask a BriefReady question or troubleshoot an issue (e.g. 'Why did outreach return 409?')..."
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
                    className="btn btn-small btn-accent"
                    disabled={busy || !input.trim()}
                    onClick={() => void sendMessage(false)}
                  >
                    {busy ? 'Thinking…' : 'Ask Help Bot'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => {
                      if (input.trim() && !ticketDesc.trim()) {
                        setTicketDesc(input.trim());
                      }
                      setError(null);
                      setTab('tickets');
                      setTicketSubTab('raise');
                    }}
                  >
                    Need a Ticket?
                  </button>
                </div>
              </div>
            ) : (
              <div className="help-body">
                <div className="tabs" style={{ marginBottom: 6 }}>
                  <button
                    type="button"
                    className={`tab ${ticketSubTab === 'raise' ? 'tab-active' : ''}`}
                    onClick={() => {
                      setTicketSubTab('raise');
                      setError(null);
                    }}
                  >
                    Raise Ticket
                  </button>
                  <button
                    type="button"
                    className={`tab ${ticketSubTab === 'list' ? 'tab-active' : ''}`}
                    onClick={() => {
                      setTicketSubTab('list');
                      setError(null);
                      refreshTickets();
                    }}
                  >
                    My Tickets ({tickets.length})
                  </button>
                </div>

                {ticketSubTab === 'raise' ? (
                  <>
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
                    </div>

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
                      style={{ minHeight: 110 }}
                      placeholder="Describe the problem you ran into (e.g. 'The UI is too messy', 'Outreach returned 409')..."
                      value={ticketDesc}
                      onChange={(e) => setTicketDesc(e.target.value)}
                    />

                    {error ? <p className="error-line" style={{ margin: '4px 0' }}>{error}</p> : null}

                    <div className="outreach-actions">
                      <button
                        type="button"
                        className="btn btn-small btn-accent"
                        disabled={busy || !(ticketDesc.trim() || lastProblem || subject.trim())}
                        onClick={() => void raiseExplicitTicket()}
                      >
                        {busy ? 'Submitting…' : 'Raise Support Ticket'}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="help-tickets-list">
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
                              {STATUS_LABELS[t.status] || t.status}
                            </span>
                            <span className="card-srs">{t.ticket_type_label}</span>
                            {t.priority && t.priority !== 'pending' ? (
                              <span className="card-srs mono">
                                {t.priority === 'none' ? 'Admin: Not a problem' : `Admin: ${t.priority}`}
                              </span>
                            ) : null}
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
                        No tickets raised yet. Switch to Raise Ticket above to submit a problem.
                      </p>
                    )}
                  </div>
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
