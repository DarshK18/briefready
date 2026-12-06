import { useState } from 'react';
import { AutoTextarea } from '../AutoTextarea';
import { OutreachPanel } from './OutreachPanel';
import type { DraftState, QuestionRow, Analysis } from '../../lib/types';
import {
  PRIORITY_LABEL,
  QUESTION_CAPS,
  briefToMarkdown,
  briefToText,
  copyText,
  localId,
  questionsToText,
  UNRESOLVED,
} from '../../lib/format';
import { api } from '../../lib/api';

export function DraftPanel({
  analysis,
  draft,
  setDraft,
  questions,
  setQuestions,
  onToast,
  onCopyFail,
  onCopyAction,
  onToggleConfirm,
  searchQuery = '',
}: {
  analysis: Analysis;
  draft: DraftState;
  setDraft: (next: DraftState) => void;
  questions: QuestionRow[];
  setQuestions: (next: QuestionRow[]) => void;
  onToast: (message: string) => void;
  onCopyFail: (text: string) => void;
  onCopyAction: () => void;
  onToggleConfirm?: (
    itemId: string,
    resolved: boolean,
    value: string,
    nextDraft: DraftState,
    nextQuestions: QuestionRow[]
  ) => Promise<void>;
  searchQuery?: string;
}) {
  const [tab, setTab] = useState<'brief' | 'questions'>('brief');
  const [saving, setSaving] = useState(false);

  const persistEdits = async (nextDraft: DraftState, nextQuestions: QuestionRow[]) => {
    setSaving(true);
    try {
      await api.saveDraft(analysis.id, { draft: nextDraft, questions: nextQuestions });
      onToast('Saved draft');
    } catch {
      onToast('Could not save draft');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="draft">
      <div className="tabs">
        <button
          type="button"
          className={`tab ${tab === 'brief' ? 'tab-active' : ''}`}
          onClick={() => setTab('brief')}
        >
          Draft Brief &amp; Deliverables Checklist
        </button>
        <button
          type="button"
          className={`tab ${tab === 'questions' ? 'tab-active' : ''}`}
          onClick={() => setTab('questions')}
        >
          Prioritized Client Questions
        </button>
      </div>

      {tab === 'brief' ? (
        <BriefTab
          analysis={analysis}
          draft={draft}
          setDraft={setDraft}
          questions={questions}
          onSave={() => void persistEdits(draft, questions)}
          onToggleConfirm={onToggleConfirm}
          saving={saving}
          onToast={onToast}
          onCopyFail={onCopyFail}
          onCopyAction={onCopyAction}
          searchQuery={searchQuery}
        />
      ) : (
        <QuestionsTab
          analysis={analysis}
          draft={draft}
          setDraft={setDraft}
          questions={questions}
          setQuestions={setQuestions}
          onSave={() => void persistEdits(draft, questions)}
          onToggleConfirm={onToggleConfirm}
          saving={saving}
          onToast={onToast}
          onCopyFail={onCopyFail}
          onCopyAction={onCopyAction}
          searchQuery={searchQuery}
        />
      )}
    </div>
  );
}

function BriefTab({
  analysis,
  draft,
  setDraft,
  questions,
  onSave,
  onToggleConfirm,
  saving,
  onToast,
  onCopyFail,
  onCopyAction,
  searchQuery = '',
}: {
  analysis: Analysis;
  draft: DraftState;
  setDraft: (next: DraftState) => void;
  questions: QuestionRow[];
  onSave: () => void;
  onToggleConfirm?: (
    itemId: string,
    resolved: boolean,
    value: string,
    nextDraft: DraftState,
    nextQuestions: QuestionRow[]
  ) => Promise<void>;
  saving: boolean;
  onToast: (message: string) => void;
  onCopyFail: (text: string) => void;
  onCopyAction: () => void;
  searchQuery?: string;
}) {
  const copyMarkdown = async () => {
    onCopyAction();
    const markdown = briefToMarkdown(draft, analysis.ready);
    if (await copyText(markdown)) onToast('Copied Markdown');
    else onCopyFail(markdown);
  };

  const copyPlainText = async () => {
    onCopyAction();
    const plain = briefToText(draft, analysis.ready);
    if (await copyText(plain)) onToast('Copied plain text');
    else onCopyFail(plain);
  };

  const update = (
    sectionIndex: number,
    fieldIndex: number,
    patch: Partial<DraftState['sections'][0]['fields'][0]>
  ) => {
    const next: DraftState = {
      ...draft,
      sections: draft.sections.map((section, si) =>
        si !== sectionIndex
          ? section
          : {
              ...section,
              fields: section.fields.map((field, fi) =>
                fi !== fieldIndex ? field : { ...field, ...patch }
              ),
            }
      ),
    };
    setDraft(next);
  };

  const toggleConfirmField = (
    sectionIndex: number,
    fieldIndex: number,
    field: DraftState['sections'][0]['fields'][0]
  ) => {
    const nextResolved = !field.resolved;
    const rawVal = field.value.trim();
    const nextValue = nextResolved
      ? rawVal && rawVal !== UNRESOLVED
        ? rawVal
        : 'Confirmed with client'
      : rawVal === 'Confirmed with client'
        ? UNRESOLVED
        : rawVal || UNRESOLVED;
    const nextDraft: DraftState = {
      ...draft,
      sections: draft.sections.map((section, si) =>
        si !== sectionIndex
          ? section
          : {
              ...section,
              fields: section.fields.map((f, fi) =>
                fi !== fieldIndex ? f : { ...f, resolved: nextResolved, value: nextValue }
              ),
            }
      ),
    };
    setDraft(nextDraft);
    if (onToggleConfirm) {
      void onToggleConfirm(field.id, nextResolved, nextValue, nextDraft, questions);
    }
  };

  const removeField = (sectionIndex: number, fieldIndex: number) => {
    setDraft({
      ...draft,
      sections: draft.sections.map((section, si) =>
        si !== sectionIndex
          ? section
          : { ...section, fields: section.fields.filter((_, fi) => fi !== fieldIndex) }
      ),
    });
  };

  const addField = (sectionIndex: number) => {
    setDraft({
      ...draft,
      sections: draft.sections.map((section, si) =>
        si !== sectionIndex
          ? section
          : {
              ...section,
              fields: [
                ...section.fields,
                { id: localId('field'), label: 'New field', value: UNRESOLVED, resolved: false },
              ],
            }
      ),
    });
  };

  const moveChecklist = (index: number, patch: Partial<DraftState['checklist'][0]>) => {
    setDraft({
      ...draft,
      checklist: draft.checklist.map((row, i) => (i !== index ? row : { ...row, ...patch })),
    });
  };

  return (
    <div className="brief">
      <div className="brief-head">
        <AutoTextarea
          className="brief-title mono"
          value={draft.title}
          onChange={(value) => setDraft({ ...draft, title: value })}
        />
        <span className="brief-meta mono">
          channel: {draft.channel} · readiness: {typeof analysis.ready === 'number' ? `${analysis.ready}%` : '—'}
        </span>
      </div>

      {draft.sections.map((section, si) => {
        const q = searchQuery.trim().toLowerCase();
        const indexedFields = section.fields
          .map((field, fi) => ({ field, fi }))
          .filter(({ field }) =>
            !q ||
            section.name.toLowerCase().includes(q) ||
            field.label.toLowerCase().includes(q) ||
            field.value.toLowerCase().includes(q)
          );
        if (q && !indexedFields.length) return null;
        return (
          <div className="brief-section" key={section.name}>
            <div className="brief-section-head">
              <h4 className="brief-section-name mono">{section.name}</h4>
              <span className="brief-count mono">
                {section.fields.filter((f) => f.resolved).length} confirmed ·{' '}
                {section.fields.filter((f) => !f.resolved).length} to be confirmed
              </span>
            </div>
            {indexedFields.map(({ field, fi }) => (
              <div className={`brief-row ${field.resolved ? '' : 'brief-row-open'}`} key={field.id}>
                <div className="brief-row-head">
                  <span className="brief-kind mono">{field.resolved ? 'confirmed' : 'to be confirmed'}</span>
                  <AutoTextarea
                    className="brief-label"
                    value={field.label}
                    onChange={(value) => update(si, fi, { label: value })}
                  />
                  <button
                    type="button"
                    className={`btn btn-small ${field.resolved ? '' : 'btn-confirm'}`}
                    onClick={() => toggleConfirmField(si, fi, field)}
                  >
                    {field.resolved ? 'Reopen' : 'Confirm'}
                  </button>
                  <button type="button" className="btn btn-small" onClick={() => removeField(si, fi)}>
                    remove
                  </button>
                </div>
                <AutoTextarea
                  className={`brief-value ${field.resolved ? '' : 'brief-unresolved'}`}
                  value={field.value}
                  onChange={(value) => update(si, fi, { value })}
                />
              </div>
            ))}
            <button type="button" className="btn btn-small" onClick={() => addField(si)}>
              + add field
            </button>
          </div>
        );
      })}

      <div className="brief-section">
        <h4 className="brief-section-name mono">Deliverables checklist</h4>
        {draft.checklist
          .map((row, index) => ({ row, index }))
          .filter(({ row }) => !searchQuery.trim() || row.text.toLowerCase().includes(searchQuery.trim().toLowerCase()))
          .map(({ row, index }) => (
          <div className="check-row" key={row.id}>
            <input
              type="checkbox"
              checked={row.done}
              onChange={(e) => moveChecklist(index, { done: e.target.checked })}
            />
            <AutoTextarea
              className="check-text"
              value={row.text}
              onChange={(value) => moveChecklist(index, { text: value })}
            />
            <button
              type="button"
              className="btn btn-small"
              onClick={() =>
                setDraft({ ...draft, checklist: draft.checklist.filter((_, i) => i !== index) })
              }
            >
              remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-small"
          onClick={() =>
            setDraft({
              ...draft,
              checklist: [...draft.checklist, { id: localId('check'), text: '', done: false }],
            })
          }
        >
          + add deliverable
        </button>
      </div>

      <div className="outreach-actions">
        <button type="button" className="btn btn-accent" onClick={copyMarkdown}>
          Copy Brief (Markdown)
        </button>
        <button type="button" className="btn" onClick={copyPlainText}>
          Copy Brief (Text)
        </button>
        <button type="button" className="btn" onClick={onSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save Edits'}
        </button>
      </div>
    </div>
  );
}

function QuestionsTab({
  analysis,
  draft,
  setDraft,
  questions,
  setQuestions,
  onSave,
  onToggleConfirm,
  saving,
  onToast,
  onCopyFail,
  onCopyAction,
  searchQuery = '',
}: {
  analysis: Analysis;
  draft: DraftState;
  setDraft: (next: DraftState) => void;
  questions: QuestionRow[];
  setQuestions: (next: QuestionRow[]) => void;
  onSave: () => void;
  onToggleConfirm?: (
    itemId: string,
    resolved: boolean,
    value: string,
    nextDraft: DraftState,
    nextQuestions: QuestionRow[]
  ) => Promise<void>;
  saving: boolean;
  onToast: (message: string) => void;
  onCopyFail: (text: string) => void;
  onCopyAction: () => void;
  searchQuery?: string;
}) {
  const [format, setFormat] = useState<'concise' | 'structured'>('concise');

  const copy = async () => {
    onCopyAction();
    const text = questionsToText(questions, format, analysis.title);
    if (await copyText(text)) onToast('Copied');
    else onCopyFail(text);
  };

  const update = (id: string, patch: Partial<QuestionRow>) => {
    setQuestions(questions.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const getLinkedItemId = (row: QuestionRow): string => {
    const matched = (analysis.questions || []).find(
      (q) => q.text.trim().toLowerCase() === row.text.trim().toLowerCase()
    );
    return matched?.item_id || '';
  };

  const isRowConfirmed = (row: QuestionRow): boolean => {
    const linkedId = getLinkedItemId(row);
    if (!linkedId) return !row.done;
    for (const sec of draft.sections) {
      const found = sec.fields.find((f) => f.id === linkedId);
      if (found) return found.resolved;
    }
    return false;
  };

  const confirmFromQuestion = (row: QuestionRow) => {
    const currentlyConfirmed = isRowConfirmed(row);
    const nextConfirmed = !currentlyConfirmed;
    const nextInclude = !nextConfirmed;
    const nextQuestions = questions.map((r) => (r.id === row.id ? { ...r, done: nextInclude } : r));
    setQuestions(nextQuestions);

    const linkedItemId = getLinkedItemId(row);
    const nextDraft: DraftState = {
      ...draft,
      sections: draft.sections.map((section) => ({
        ...section,
        fields: section.fields.map((f) => {
          if (!linkedItemId || f.id !== linkedItemId) return f;
          const val = f.value.trim();
          return {
            ...f,
            resolved: nextConfirmed,
            value: nextConfirmed
              ? val && val !== UNRESOLVED
                ? val
                : 'Confirmed with client'
              : val === 'Confirmed with client'
                ? UNRESOLVED
                : val || UNRESOLVED,
          };
        }),
      })),
    };
    setDraft(nextDraft);
    if (onToggleConfirm && linkedItemId) {
      void onToggleConfirm(
        linkedItemId,
        nextConfirmed,
        nextConfirmed ? 'Confirmed with client' : UNRESOLVED,
        nextDraft,
        nextQuestions
      );
    } else if (onToggleConfirm) {
      void persistEditsLocal(nextDraft, nextQuestions);
    }
  };

  const persistEditsLocal = async (nextDraft: DraftState, nextQuestions: QuestionRow[]) => {
    try {
      await api.saveDraft(analysis.id, { draft: nextDraft, questions: nextQuestions });
      onToast('Saved question confirmation');
    } catch {
      onToast('Could not save confirmation');
    }
  };

  return (
    <div className="questions">
      <div className="q-controls">
        <label className="mono">reply format</label>
        <select value={format} onChange={(e) => setFormat(e.target.value as 'concise' | 'structured')}>
          <option value="concise">WhatsApp / Slack (concise)</option>
          <option value="structured">Email (structured)</option>
        </select>
      </div>

      {(['P1', 'P2', 'P3'] as const).map((priority) => {
        const q = searchQuery.trim().toLowerCase();
        const all = questions
          .filter((row) => row.priority === priority)
          .filter((row) => !q || row.text.toLowerCase().includes(q) || priority.toLowerCase().includes(q));
        const hidden = Math.max(0, all.length - QUESTION_CAPS[priority]);
        const rows = all.slice(0, QUESTION_CAPS[priority]);
        return (
          <div className="q-group" key={priority}>
            <h4 className="q-group-name mono">
              {priority} — {PRIORITY_LABEL[priority]}
            </h4>
            {rows.length ? (
              rows.map((row, idx) => (
                <div className={`q-row ${row.done ? 'q-row-selected' : ''}`} key={row.id}>
                  <input
                    type="checkbox"
                    checked={row.done}
                    onChange={(e) => update(row.id, { done: e.target.checked })}
                  />
                  <span className="mono muted" style={{ fontSize: 11, minWidth: 20 }}>
                    {idx + 1}.
                  </span>
                  <AutoTextarea
                    className={`q-text ${row.done ? 'q-done' : ''}`}
                    value={row.text}
                    onChange={(value) => update(row.id, { text: value })}
                  />
                  <select
                    value={row.priority}
                    onChange={(e) => update(row.id, { priority: e.target.value as QuestionRow['priority'] })}
                  >
                    <option value="P1">P1</option>
                    <option value="P2">P2</option>
                    <option value="P3">P3</option>
                  </select>
                  <button
                    type="button"
                    className={`btn btn-small ${isRowConfirmed(row) ? '' : 'btn-confirm'}`}
                    onClick={() => confirmFromQuestion(row)}
                  >
                    {isRowConfirmed(row) ? 'Confirmed ✓' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => setQuestions(questions.filter((r) => r.id !== row.id))}
                  >
                    remove
                  </button>
                </div>
              ))
            ) : (
              <p className="dimension-empty mono">— none —</p>
            )}
            {hidden > 0 ? (
              <p className="q-more mono">
                + {hidden} more {priority} question{hidden === 1 ? '' : 's'} not shown (cap {QUESTION_CAPS[priority]})
              </p>
            ) : null}
          </div>
        );
      })}

      <div className="outreach-actions">
        <button type="button" className="btn btn-accent" onClick={copy}>
          Copy Questions for Client
        </button>
        <button
          type="button"
          className="btn btn-small"
          onClick={() =>
            setQuestions([...questions, { id: localId('q'), priority: 'P2', text: '', done: false }])
          }
        >
          + add question
        </button>
        <button type="button" className="btn btn-small" onClick={onSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save question edits'}
        </button>
      </div>

      <details className="compact-drawer" style={{ marginTop: 10 }}>
        <summary className="compact-summary">
          <span>Send directly via Email / WhatsApp / Slack</span>
          <span className="compact-hint">outreach</span>
        </summary>
        <div className="compact-body">
          <OutreachPanel key={analysis.id} analysis={analysis} rows={questions} />
        </div>
      </details>
    </div>
  );
}
