import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { draftOutreachMessage } from '../../lib/format';
import { AutoTextarea } from '../AutoTextarea';
import type { Analysis, Contact, OutreachRecord, QuestionRow } from '../../lib/types';

type Channel = 'email' | 'whatsapp' | 'slack';

export function OutreachPanel({ analysis, rows }: { analysis: Analysis; rows: QuestionRow[] }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactId, setContactId] = useState('');
  const [channel, setChannel] = useState<Channel>('email');
  const [draft, setDraft] = useState(() => draftOutreachMessage('', rows, 'email', analysis.title, analysis));
  const [dirty, setDirty] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftSource, setDraftSource] = useState<'ai' | 'requirements_template' | null>('requirements_template');
  const [callerOpen, setCallerOpen] = useState(false);
  const [meetingDate, setMeetingDate] = useState(() => {
    const d = new Date(Date.now() + 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [meetingTime, setMeetingTime] = useState('11:00');
  const [meetingDuration, setMeetingDuration] = useState(30);
  const [meetingLink, setMeetingLink] = useState('');
  const [approval, setApproval] = useState<{ id: string; hash: string } | null>(null);
  const [log, setLog] = useState<OutreachRecord[]>([]);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [lastLink, setLastLink] = useState<{ url: string; channel: Channel } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newSlack, setNewSlack] = useState('');

  const dirtyRef = useRef(false);
  const draftReqSeq = useRef(0);

  const contact = contacts.find((c) => c.id === contactId) || null;

  const setDirtyFlag = (next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  };

  const loadContacts = () => {
    api.contacts
      .list()
      .then((res) => setContacts(res.contacts))
      .catch(() => setContacts([]));
  };

  const loadLog = () => {
    api.outreach
      .log(analysis.id)
      .then((res) => setLog(res.records))
      .catch(() => setLog([]));
  };

  const fetchAiDraft = async (
    chosen: Contact | null,
    ch: Channel,
    { forceOverwrite = false }: { forceOverwrite?: boolean } = {}
  ) => {
    const seq = ++draftReqSeq.current;
    setDrafting(true);
    try {
      const checked = rows.filter((r) => r.done && r.text.trim()).map((r) => ({ priority: r.priority, text: r.text }));
      const res = await api.outreach.draft({
        analysis_id: analysis.id,
        contact_id: chosen?.id || '',
        channel: ch,
        selected_questions: checked,
      });
      if (seq !== draftReqSeq.current) return;
      if (forceOverwrite || !dirtyRef.current) {
        setDraft(res.draft);
        setDirtyFlag(false);
        setDraftSource(res.source === 'ai' ? 'ai' : 'requirements_template');
        setApproval(null);
        setLastLink(null);
        if (forceOverwrite) {
          setNote(
            res.source === 'ai'
              ? 'AI drafted from project requirements. You can freely edit anything below before approving.'
              : 'Drafted from analyzed requirements. You can freely edit anything below before approving.'
          );
        }
      }
    } catch {
      if (seq === draftReqSeq.current && forceOverwrite) {
        setNote('Drafted locally from analyzed requirements. You can freely edit anything below.');
      }
    } finally {
      if (seq === draftReqSeq.current) {
        setDrafting(false);
      }
    }
  };

  const requestRequirementsDraft = async (
    chosen: Contact | null,
    ch: Channel,
    opts: { forceOverwrite?: boolean } = {}
  ) => {
    const name = chosen ? chosen.name : '';
    if (opts.forceOverwrite || !dirtyRef.current) {
      setDraft(draftOutreachMessage(name, rows, ch, analysis.title, analysis));
      setDirtyFlag(false);
      setApproval(null);
      setLastLink(null);
      setError(null);
    }
    await fetchAiDraft(chosen, ch, opts);
  };

  useEffect(() => {
    loadContacts();
    loadLog();
    let cancelled = false;
    const seq = ++draftReqSeq.current;
    const checked = rows.filter((r) => r.done && r.text.trim()).map((r) => ({ priority: r.priority, text: r.text }));
    api.outreach
      .draft({
        analysis_id: analysis.id,
        contact_id: '',
        channel: 'email',
        selected_questions: checked,
      })
      .then((res) => {
        if (cancelled || seq !== draftReqSeq.current || dirtyRef.current) return;
        setDraft(res.draft);
        setDirtyFlag(false);
        setDraftSource(res.source === 'ai' ? 'ai' : 'requirements_template');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis.id]);

  const editDraft = (value: string) => {
    setDraft(value);
    setDirtyFlag(true);
    setApproval(null);
    setLastLink(null);
    setError(null);
  };

  const addContact = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await api.contacts.create({
        name: newName,
        email: newEmail,
        phone: newPhone,
        slack_target: newSlack,
        analysis_id: analysis.id,
        project_id: analysis.project_id,
      });
      setContacts((prev) => [res.contact, ...prev]);
      setContactId(res.contact.id);
      setAdding(false);
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewSlack('');
      setApproval(null);
      setLastLink(null);
      setNote('Contact saved.');
      if (!dirty || !draft) {
        void requestRequirementsDraft(res.contact, channel, { forceOverwrite: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the contact.');
    } finally {
      setBusy(false);
    }
  };

  const deleteSelectedContact = async () => {
    if (!contact) return;
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await api.contacts.remove(contact.id);
      setContacts((prev) => prev.filter((c) => c.id !== contact.id));
      setLog((prev) => prev.filter((r) => r.contact_id !== contact.id));
      setContactId('');
      setApproval(null);
      setLastLink(null);
      setNote(`Deleted contact "${contact.name}".`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete contact.');
    } finally {
      setBusy(false);
    }
  };

  const deleteOutreachEntry = async (recordId: string) => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await api.outreach.remove(recordId);
      setLog((prev) => prev.filter((r) => r.id !== recordId));
      if (approval?.id === recordId) {
        setApproval(null);
      }
      if (openId === recordId) {
        setOpenId(null);
      }
      setNote('Outreach entry deleted.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete outreach entry.');
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (!contact || !draft.trim()) return;
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const res = await api.outreach.approve({
        analysis_id: analysis.id,
        contact_id: contact.id,
        channel,
        text: draft,
        snapshot: {
          title: analysis.title,
          questions: rows.filter((r) => r.done).map((r) => ({ priority: r.priority, text: r.text })),
        },
      });
      setApproval({ id: res.approval.id, hash: res.approval.text_hash });
      setLastLink(null);
      setNote('Approved. Exact text is locked with SHA-256; you can still edit the draft anytime (re-approve after editing).');
      loadLog();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not approve the message.');
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!approval || !contact) return;
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      const res = await api.outreach.send(approval.id, draft);
      setApproval(null);
      if (res.link) {
        setLastLink({ url: res.link, channel });
      } else {
        setLastLink(null);
      }
      if (res.status === 'sent') {
        setNote(res.detail || `Sent to ${contact.name} via ${channel} (verified sent == approved).`);
      } else {
        setNote(
          `Link opened for ${contact.name}. Sending happens in your own ${channel === 'email' ? 'mail app' : 'WhatsApp app'}; the log records that the link was opened.`
        );
        if (res.link) window.open(res.link, '_blank', 'noopener');
      }
      loadLog();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send message.');
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return log;
    return log.filter((r) => {
      const haystack = [
        r.contact?.name || '',
        r.channel,
        r.final_text,
        (r.sent_at || r.approved_at || '').slice(0, 10),
        r.status,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [log, search]);

  return (
    <div className="outreach-block">
      <div className="outreach-controls" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
        <h4 className="subhead mono" style={{ margin: 0 }}>
          Assistant · approved outreach
        </h4>
        {draftSource ? (
          <span className="mono muted" style={{ fontSize: 10.5 }}>
            {drafting
              ? 'Drafting from requirements…'
              : draftSource === 'ai'
                ? 'AI drafted from requirements · editable'
                : 'Requirements draft · editable'}
          </span>
        ) : null}
      </div>

      <div className="outreach-controls">
        <select
          className="input outreach-select"
          value={contactId}
          onChange={(e) => {
            const nextId = e.target.value;
            setContactId(nextId);
            setApproval(null);
            setLastLink(null);
            setError(null);
            setNote(null);
            const chosen = contacts.find((c) => c.id === nextId) || null;
            if (!dirty || !draft) void requestRequirementsDraft(chosen, channel, { forceOverwrite: true });
          }}
        >
          <option value="">Choose a saved contact…</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.email ? ` · ${c.email}` : c.phone ? ` · ${c.phone}` : c.slack_target ? ` · ${c.slack_target}` : ''}
            </option>
          ))}
        </select>
        <select
          className="input input-narrow"
          value={channel}
          onChange={(e) => {
            const next = e.target.value as Channel;
            setChannel(next);
            setApproval(null);
            setLastLink(null);
            setError(null);
            setNote(null);
            if (!dirty || !draft) void requestRequirementsDraft(contact, next, { forceOverwrite: true });
          }}
        >
          <option value="email">Email</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="slack">Slack</option>
        </select>
        <button
          type="button"
          className="btn btn-small"
          disabled={drafting || busy}
          onClick={() => void requestRequirementsDraft(contact, channel, { forceOverwrite: true })}
        >
          {drafting ? 'Drafting…' : 'AI draft from requirements'}
        </button>
        <button type="button" className="btn btn-small" onClick={() => setAdding((v) => !v)}>
          {adding ? 'cancel' : '+ add contact'}
        </button>
        {contact ? (
          <button
            type="button"
            className="btn btn-small"
            disabled={busy}
            onClick={() => void deleteSelectedContact()}
          >
            delete contact
          </button>
        ) : null}
      </div>

      {adding ? (
        <div className="outreach-add">
          <input className="input" placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <input className="input" placeholder="Email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <input className="input" placeholder="Phone (+91...)" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
          <input className="input" placeholder="Slack channel/ID" value={newSlack} onChange={(e) => setNewSlack(e.target.value)} />
          <button type="button" className="btn btn-small" onClick={addContact} disabled={busy}>
            save contact
          </button>
        </div>
      ) : null}

      <div className="direct-caller-card">
          <div className="direct-caller-head">
            <div>
              <span className="direct-caller-badge">direct_caller</span>
              <strong>Client Call &amp; Meeting Setup</strong>
            </div>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => setCallerOpen((prev) => !prev)}
            >
              {callerOpen ? 'Hide scheduler' : 'Schedule Call / Meeting'}
            </button>
          </div>
          {callerOpen ? (
            <div className="direct-caller-body">
              <div className="direct-caller-grid">
                <label>
                  <span>Date</span>
                  <input
                    type="date"
                    value={meetingDate}
                    onChange={(e) => setMeetingDate(e.target.value)}
                  />
                </label>
                <label>
                  <span>Time</span>
                  <input
                    type="time"
                    value={meetingTime}
                    onChange={(e) => setMeetingTime(e.target.value)}
                  />
                </label>
                <label>
                  <span>Duration</span>
                  <select
                    value={meetingDuration}
                    onChange={(e) => setMeetingDuration(Number(e.target.value))}
                  >
                    <option value={15}>15 mins</option>
                    <option value={30}>30 mins</option>
                    <option value={45}>45 mins</option>
                    <option value={60}>60 mins</option>
                  </select>
                </label>
                <label>
                  <span>Meet / Zoom Link (optional)</span>
                  <input
                    type="url"
                    value={meetingLink}
                    onChange={(e) => setMeetingLink(e.target.value)}
                    placeholder="https://meet.google.com/..."
                  />
                </label>
              </div>
              <div className="direct-caller-actions">
                {contact?.phone ? (
                  <a
                    className="ghost-btn"
                    href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                  >
                    Call {contact.phone}
                  </a>
                ) : null}
                <a
                  className="ghost-btn"
                  target="_blank"
                  rel="noreferrer"
                  href={(() => {
                    const start = new Date(`${meetingDate}T${meetingTime}:00`);
                    const end = new Date(start.getTime() + meetingDuration * 60000);
                    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
                    const agendaLines = rows
                      .filter((r) => !r.done && (r.priority === 'P1' || r.priority === 'P2'))
                      .slice(0, 6)
                      .map((r, i) => `${i + 1}. [${r.priority}] ${r.text}`);
                    const details = [
                      `Project: ${analysis.title}`,
                      meetingLink ? `Join Link: ${meetingLink}` : '',
                      agendaLines.length ? `Agenda:\n${agendaLines.join('\n')}` : 'Agenda: Scope alignment & open clarifications',
                    ]
                      .filter(Boolean)
                      .join('\n\n');
                    const params = new URLSearchParams({
                      action: 'TEMPLATE',
                      text: `Scope Alignment Call — ${analysis.title}`,
                      dates: `${fmt(start)}/${fmt(end)}`,
                      details,
                    });
                    if (contact?.email) params.set('add', contact.email);
                    return `https://calendar.google.com/calendar/render?${params.toString()}`;
                  })()}
                >
                  Open Google Calendar
                </a>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    const start = new Date(`${meetingDate}T${meetingTime}:00`);
                    const end = new Date(start.getTime() + meetingDuration * 60000);
                    const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
                    const agendaLines = rows
                      .filter((r) => !r.done && (r.priority === 'P1' || r.priority === 'P2'))
                      .slice(0, 6)
                      .map((r, i) => `${i + 1}. [${r.priority}] ${r.text}`)
                      .join('\\n');
                    const desc = `Project: ${analysis.title}${meetingLink ? `\\nJoin: ${meetingLink}` : ''}${agendaLines ? `\\n\\nAgenda:\\n${agendaLines}` : ''}`;
                    const ics = [
                      'BEGIN:VCALENDAR',
                      'VERSION:2.0',
                      'PRODID:-//BriefReady//direct_caller//EN',
                      'BEGIN:VEVENT',
                      `UID:briefready-${analysis.id}-${Date.now()}@briefready.local`,
                      `DTSTAMP:${fmt(new Date())}`,
                      `DTSTART:${fmt(start)}`,
                      `DTEND:${fmt(end)}`,
                      `SUMMARY:Scope Alignment Call - ${analysis.title}`,
                      `DESCRIPTION:${desc}`,
                      meetingLink ? `LOCATION:${meetingLink}` : '',
                      'END:VEVENT',
                      'END:VCALENDAR',
                    ]
                      .filter(Boolean)
                      .join('\r\n');
                    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `scope-call-${meetingDate}.ics`;
                    a.click();
                    URL.revokeObjectURL(url);
                    setNote('Downloaded .ics calendar invite.');
                  }}
                >
                  Download .ics Invite
                </button>
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => {
                    const agendaLines = rows
                      .filter((r) => !r.done && (r.priority === 'P1' || r.priority === 'P2'))
                      .slice(0, 5)
                      .map((r, i) => `${i + 1}. [${r.priority}] ${r.text}`);
                    const block = [
                      '',
                      '--- Proposed Scope Alignment Call (direct_caller) ---',
                      `Date & Time: ${meetingDate} at ${meetingTime} (${meetingDuration} mins)`,
                      meetingLink ? `Meeting Link: ${meetingLink}` : contact?.phone ? `Direct Phone: ${contact.phone}` : '',
                      agendaLines.length ? `Call Agenda:\n${agendaLines.join('\n')}` : '',
                    ]
                      .filter((line, idx) => idx === 0 || Boolean(line))
                      .join('\n');
                    setDraft((prev) => (prev ? `${prev.trimEnd()}\n${block}` : block.trimStart()));
                    setDirty(true);
                    setApproval(null);
                    setNote('Inserted direct_caller meeting invite into draft.');
                  }}
                >
                  Insert Invite into Draft
                </button>
              </div>
            </div>
          ) : null}
      </div>

      <AutoTextarea
        className="outreach-draft"
        value={draft}
        onChange={editDraft}
        placeholder="Drafting message from client requirements… You can edit any text here before approving."
      />

      <div className="outreach-actions">
        <button type="button" className="btn" onClick={approve} disabled={!contact || !draft.trim() || busy}>
          Approve this exact text
        </button>
        <button type="button" className="btn btn-accent" onClick={send} disabled={!approval || busy}>
          {channel === 'slack' ? 'Send via Slack' : channel === 'email' ? 'Send / Open Email' : 'Open WhatsApp link'}
        </button>
        {approval ? (
          <span className="mono muted outreach-hash">approved · {approval.hash.slice(0, 12)}…</span>
        ) : (
          <span className="mono muted">
            {!contact
              ? 'select a contact, edit draft as needed, then approve to send'
              : 'edit text freely, then click Approve this exact text'}
          </span>
        )}
      </div>

      {lastLink ? (
        <p className="note-line mono">
          <a href={lastLink.url} target="_blank" rel="noopener noreferrer">
            open the prefilled {lastLink.channel === 'email' ? 'email' : 'WhatsApp'} message again
          </a>
        </p>
      ) : null}
      {error ? <p className="error-line">{error}</p> : null}
      {note ? <p className="note-line">{note}</p> : null}

      <div className="outreach-log">
        <div className="outreach-controls">
          <input
            className="input outreach-search"
            placeholder="Search the send log by contact, channel, date or text…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {filtered.length ? (
          filtered.map((r) => (
            <div key={r.id}>
              <div className="outreach-row" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                <span className="mono">{(r.sent_at || r.approved_at || '').slice(0, 16).replace('T', ' ')}</span>
                <span>{r.contact?.name || '—'}</span>
                <span className="mono">{r.channel}</span>
                <span className={`badge ${r.status === 'sent' || r.status === 'link opened' ? 'badge-CONFIRMED' : 'badge-MISSING'}`}>
                  {r.status}
                </span>
                <span className="mono muted">hash {r.text_hash.slice(0, 10)}…</span>
                <button
                  type="button"
                  className="btn btn-small"
                  style={{ marginLeft: 'auto' }}
                  disabled={busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteOutreachEntry(r.id);
                  }}
                >
                  Delete
                </button>
              </div>
              {openId === r.id ? (
                <pre className="outreach-text">
                  {r.final_text}
                  {r.delivery_detail ? `\n\n[${r.delivery_detail}]` : ''}
                </pre>
              ) : null}
            </div>
          ))
        ) : (
          <p className="empty-note mono">No sends logged for this project yet.</p>
        )}
      </div>
    </div>
  );
}
