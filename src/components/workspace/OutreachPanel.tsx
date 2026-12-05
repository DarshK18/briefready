import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { draftOutreachMessage } from '../../lib/format';
import { AutoTextarea } from '../AutoTextarea';
import type { Analysis, Contact, OutreachRecord, QuestionRow } from '../../lib/types';

type Channel = 'email' | 'whatsapp' | 'slack';

export function OutreachPanel({ analysis, rows }: { analysis: Analysis; rows: QuestionRow[] }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactId, setContactId] = useState('');
  const [channel, setChannel] = useState<Channel>('email');
  const [draft, setDraft] = useState('');
  const [dirty, setDirty] = useState(false);
  const [approval, setApproval] = useState<{ id: string; hash: string } | null>(null);
  const [log, setLog] = useState<OutreachRecord[]>([]);
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newSlack, setNewSlack] = useState('');

  const contact = contacts.find((c) => c.id === contactId) || null;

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

  useEffect(() => {
    loadContacts();
    loadLog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysis.id]);

  const draftFromSelected = (chosen: Contact | null, ch: Channel) => {
    const name = chosen ? chosen.name : contact?.name || '';
    setDraft(draftOutreachMessage(name, rows, ch, analysis.title));
    setDirty(false);
    setApproval(null);
    setLink(null);
  };

  const editDraft = (value: string) => {
    setDraft(value);
    setDirty(true);
    setApproval(null);
    setLink(null);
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
      setNote('Contact saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the contact.');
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
      setNote('Approved. The exact text is stored with its SHA-256 hash; editing it cancels the approval.');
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
      setLink(res.link);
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
      <h4 className="subhead mono">Assistant · approved outreach</h4>

      <div className="outreach-controls">
        <select
          className="input outreach-select"
          value={contactId}
          onChange={(e) => {
            setContactId(e.target.value);
            const chosen = contacts.find((c) => c.id === e.target.value) || null;
            if (!dirty || !draft) draftFromSelected(chosen, channel);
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
            if (!dirty || !draft) draftFromSelected(contact, next);
          }}
        >
          <option value="email">Email</option>
          <option value="whatsapp">WhatsApp</option>
          <option value="slack">Slack</option>
        </select>
        <button type="button" className="btn btn-small" onClick={() => draftFromSelected(contact, channel)}>
          re-draft from selected questions
        </button>
        <button type="button" className="btn btn-small" onClick={() => setAdding((v) => !v)}>
          {adding ? 'cancel' : '+ add contact'}
        </button>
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

      <AutoTextarea
        className="outreach-draft"
        value={draft}
        onChange={editDraft}
        placeholder="Draft one message to this contact from the checked questions…"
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
          <span className="mono muted">send disabled until the exact text is approved</span>
        )}
      </div>

      {link ? (
        <p className="note-line mono">
          <a href={link} target="_blank" rel="noopener noreferrer">
            open the prefilled {channel === 'email' ? 'email' : 'WhatsApp'} message again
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
