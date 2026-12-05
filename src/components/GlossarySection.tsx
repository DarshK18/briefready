import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { ErrorLine, NoteLine } from './ui';
import type { GlossaryTerm } from '../lib/types';

// The user's own terms. Passed to Gemini as context only.
export function GlossarySection() {
  const [terms, setTerms] = useState<GlossaryTerm[]>([]);
  const [term, setTerm] = useState('');
  const [meaning, setMeaning] = useState('');
  const [status, setStatus] = useState<'vague' | 'clear'>('vague');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.glossary
      .list()
      .then((res) => setTerms(res.terms))
      .catch(() => setTerms([]));
  }, []);

  const add = async () => {
    setError(null);
    setNote(null);
    setBusy(true);
    try {
      await api.glossary.save(term.trim(), meaning.trim(), status);
      const res = await api.glossary.list();
      setTerms(res.terms);
      setTerm('');
      setMeaning('');
      setNote('Term saved. It is now passed to Gemini as context only.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the term.');
    } finally {
      setBusy(false);
    }
  };

  const saveRow = async (row: GlossaryTerm) => {
    setError(null);
    try {
      await api.glossary.save(row.term, row.meaning, row.status);
      setNote('Term saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the term.');
    }
  };

  const remove = async (id: string) => {
    await api.glossary.remove(id).catch(() => {});
    const res = await api.glossary.list().catch(() => null);
    if (res) setTerms(res.terms);
  };

  return (
    <>
      <div className="divider" />
      <h4 className="subhead mono">Glossary</h4>
      <p className="panel-copy">
        Your own terms. They are passed to Gemini as context only — they never set a status and never change a quote.
      </p>
      {terms.length ? (
        terms.map((row) => (
          <div className="glossary-row" key={row.id}>
            <input
              className="input glossary-term"
              value={row.term}
              onChange={(e) => setTerms(terms.map((t) => (t.id === row.id ? { ...t, term: e.target.value } : t)))}
            />
            <input
              className="input glossary-meaning"
              value={row.meaning}
              placeholder="what it means here"
              onChange={(e) => setTerms(terms.map((t) => (t.id === row.id ? { ...t, meaning: e.target.value } : t)))}
            />
            <select
              className="input input-narrow"
              value={row.status}
              onChange={(e) =>
                setTerms(terms.map((t) => (t.id === row.id ? { ...t, status: e.target.value as 'vague' | 'clear' } : t)))
              }
            >
              <option value="vague">vague</option>
              <option value="clear">clear</option>
            </select>
            <button type="button" className="btn btn-small" onClick={() => void saveRow(row)}>
              save
            </button>
            <button type="button" className="btn btn-small" onClick={() => void remove(row.id)}>
              remove
            </button>
          </div>
        ))
      ) : (
        <p className="empty-note mono">No terms yet.</p>
      )}
      <div className="glossary-row">
        <input className="input glossary-term" placeholder="new term" value={term} onChange={(e) => setTerm(e.target.value)} />
        <input className="input glossary-meaning" placeholder="what it means here" value={meaning} onChange={(e) => setMeaning(e.target.value)} />
        <select className="input input-narrow" value={status} onChange={(e) => setStatus(e.target.value as 'vague' | 'clear')}>
          <option value="vague">vague</option>
          <option value="clear">clear</option>
        </select>
        <button type="button" className="btn btn-small" onClick={add} disabled={busy || !term.trim()}>
          add
        </button>
      </div>
      <ErrorLine message={error} />
      <NoteLine message={note} />
    </>
  );
}
