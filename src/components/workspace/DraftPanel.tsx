import { useState } from 'react';
import { AutoTextarea } from '../AutoTextarea';
import { OutreachPanel } from './OutreachPanel';
import type {
  Analysis,
  DecisionChecklistItem,
  DraftState,
  QuestionRow,
  Status,
  StructuredBriefFields,
} from '../../lib/types';
import {
  briefToMarkdown,
  briefToText,
  copyText,
  deriveDecisionChecklist,
  deriveStructuredBrief,
  downloadMarkdownFile,
  fullBriefAndQuestionsMarkdown,
  localId,
  questionsToText,
  STATUS_DISPLAY_LABEL,
  STRUCTURED_BRIEF_FIELDS,
  UNRESOLVED,
} from '../../lib/format';
import { api } from '../../lib/api';

function checklistStatusBadge(status: Status): string {
  if (status === 'CONFIRMED') return '✓ Confirmed';
  if (status === 'UNCLEAR') return '⚠ Unclear';
  if (status === 'MANUAL_CHECK') return '⚑ Needs manual check';
  return '? Missing';
}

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
  onFocusItems,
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
  onFocusItems?: () => void;
  searchQuery?: string;
}) {
  const [tab, setTab] = useState<'brief' | 'questions' | 'outreach'>('brief');
  const [saving, setSaving] = useState(false);

  const persistEdits = async (nextDraft: DraftState, nextQuestions: QuestionRow[], quiet = false) => {
    setSaving(true);
    try {
      await api.saveDraft(analysis.id, { draft: nextDraft, questions: nextQuestions });
      if (!quiet) onToast('Saved draft');
    } catch {
      onToast('Could not save draft');
    } finally {
      setSaving(false);
    }
  };

  const decisionChecklist = draft.decisionChecklist?.length
    ? draft.decisionChecklist
    : deriveDecisionChecklist(analysis);
  const structuredBrief = draft.structuredBrief || deriveStructuredBrief(analysis);

  const checklistConfirmed = decisionChecklist.filter((c) => c.status === 'CONFIRMED').length;
  const checklistUnclear = decisionChecklist.filter((c) => c.status === 'UNCLEAR').length;
  const checklistMissing = decisionChecklist.filter((c) => c.status === 'MISSING').length;
  const checklistManual = decisionChecklist.filter((c) => c.status === 'MANUAL_CHECK').length;
  const activeQuestionsCount = questions.filter((r) => r.done && r.text.trim()).length;

  const copyBriefQuick = async () => {
    onCopyAction();
    const markdown = briefToMarkdown(draft, analysis.ready);
    if (await copyText(markdown)) onToast('Copied brief');
    else onCopyFail(markdown);
  };

  const copyQuestionsQuick = async () => {
    onCopyAction();
    const text = questionsToText(questions, 'structured', analysis.title);
    if (await copyText(text)) onToast('Copied questions');
    else onCopyFail(text);
  };

  const downloadFullMd = () => {
    onCopyAction();
    const slug = (draft.title || 'project-brief')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'project-brief';
    downloadMarkdownFile(`${slug}.md`, fullBriefAndQuestionsMarkdown(draft, questions, analysis.ready));
    onToast('Downloaded full brief (.md)');
  };

  const updateChecklistStatus = (key: string, nextStatus: Status) => {
    const nextChecklist: DecisionChecklistItem[] = decisionChecklist.map((c) =>
      c.key === key ? { ...c, status: nextStatus } : c
    );
    const nextDraft: DraftState = {
      ...draft,
      decisionChecklist: nextChecklist,
      structuredBrief,
    };
    setDraft(nextDraft);
    void persistEdits(nextDraft, questions, true);
  };

  const updateStructuredField = (key: keyof StructuredBriefFields, value: string) => {
    const nextBrief: StructuredBriefFields = {
      ...structuredBrief,
      [key]: value,
    };
    setDraft({
      ...draft,
      decisionChecklist,
      structuredBrief: nextBrief,
    });
  };

  const jumpToBriefSection = (elementId: string) => {
    setTab('brief');
    window.setTimeout(() => {
      document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  };

  return (
    <div className="draft">
      <div className="sr-header">
        <h3 className="sr-title">Structured Review &amp; Editable Brief</h3>
        <div className="sr-header-actions">
          <button type="button" className="btn btn-small" onClick={() => void copyBriefQuick()}>
            Copy brief
          </button>
          <button type="button" className="btn btn-small" onClick={downloadFullMd}>
            Download .md
          </button>
          <button
            type="button"
            className="btn btn-small btn-accent"
            onClick={() => void copyQuestionsQuick()}
          >
            Copy questions
          </button>
        </div>
      </div>

      <div className="sr-summary-card">
        <div className="sr-counts-row">
          <span className="sr-stat sr-stat-confirmed">✓ {checklistConfirmed} Confirmed</span>
          <span className="sr-stat sr-stat-unclear">⚠ {checklistUnclear} Unclear</span>
          <span className="sr-stat sr-stat-missing">? {checklistMissing} Missing</span>
          {checklistManual > 0 ? (
            <span className="sr-stat sr-stat-manual">⚑ {checklistManual} {STATUS_DISPLAY_LABEL.MANUAL_CHECK}</span>
          ) : null}
        </div>
        <div className="sr-nav-links">
          <button
            type="button"
            className={`sr-nav-link ${tab === 'brief' ? 'sr-nav-active' : ''}`}
            onClick={() => jumpToBriefSection('sec-decision-checklist')}
          >
            Checklist
          </button>
          <button
            type="button"
            className="sr-nav-link"
            onClick={() => onFocusItems?.()}
          >
            Items ({analysis.items.length})
          </button>
          <button
            type="button"
            className={`sr-nav-link ${tab === 'brief' ? 'sr-nav-active' : ''}`}
            onClick={() => jumpToBriefSection('sec-editable-brief')}
          >
            Brief
          </button>
          <button
            type="button"
            className={`sr-nav-link ${tab === 'questions' ? 'sr-nav-active' : ''}`}
            onClick={() => setTab('questions')}
          >
            Questions ({activeQuestionsCount})
          </button>
          <button
            type="button"
            className={`sr-nav-link ${tab === 'outreach' ? 'sr-nav-active' : ''}`}
            onClick={() => setTab('outreach')}
          >
            Reply Patcher
          </button>
        </div>
      </div>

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
        <button
          type="button"
          className={`tab ${tab === 'outreach' ? 'tab-active' : ''}`}
          onClick={() => setTab('outreach')}
        >
          Reply Patcher / Outreach
        </button>
      </div>

      {tab === 'brief' ? (
        <BriefTab
          analysis={analysis}
          draft={draft}
          setDraft={setDraft}
          questions={questions}
          decisionChecklist={decisionChecklist}
          structuredBrief={structuredBrief}
          onUpdateChecklist={updateChecklistStatus}
          onUpdateStructuredField={updateStructuredField}
          onSave={() => void persistEdits({ ...draft, decisionChecklist, structuredBrief }, questions)}
          onToggleConfirm={onToggleConfirm}
          saving={saving}
          onToast={onToast}
          onCopyFail={onCopyFail}
          onCopyAction={onCopyAction}
          searchQuery={searchQuery}
        />
      ) : tab === 'questions' ? (
        <QuestionsTab
          analysis={analysis}
          draft={draft}
          setDraft={setDraft}
          questions={questions}
          setQuestions={setQuestions}
          onSave={() => void persistEdits({ ...draft, decisionChecklist, structuredBrief }, questions)}
          onToggleConfirm={onToggleConfirm}
          saving={saving}
          onToast={onToast}
          onCopyFail={onCopyFail}
          onCopyAction={onCopyAction}
          searchQuery={searchQuery}
        />
      ) : (
        <div style={{ marginTop: 6 }}>
          <OutreachPanel key={analysis.id} analysis={analysis} rows={questions} />
        </div>
      )}
    </div>
  );
}

function BriefTab({
  analysis,
  draft,
  setDraft,
  questions,
  decisionChecklist,
  structuredBrief,
  onUpdateChecklist,
  onUpdateStructuredField,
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
  decisionChecklist: DecisionChecklistItem[];
  structuredBrief: StructuredBriefFields;
  onUpdateChecklist: (key: string, status: Status) => void;
  onUpdateStructuredField: (key: keyof StructuredBriefFields, value: string) => void;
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
    const markdown = briefToMarkdown({ ...draft, decisionChecklist, structuredBrief }, analysis.ready);
    if (await copyText(markdown)) onToast('Copied Markdown');
    else onCopyFail(markdown);
  };

  const copyPlainText = async () => {
    onCopyAction();
    const plain = briefToText({ ...draft, decisionChecklist, structuredBrief }, analysis.ready);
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
      decisionChecklist,
      structuredBrief,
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
      decisionChecklist,
      structuredBrief,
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
      decisionChecklist,
      structuredBrief,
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
      decisionChecklist,
      structuredBrief,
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
      decisionChecklist,
      structuredBrief,
      checklist: draft.checklist.map((row, i) => (i !== index ? row : { ...row, ...patch })),
    });
  };

  const q = searchQuery.trim().toLowerCase();

  return (
    <div className="brief">
      <div id="sec-decision-checklist" className="brief-section">
        <div className="brief-section-head">
          <h4 className="sr-subhead">8-Point Decision Checklist</h4>
        </div>
        <div className="decision-checklist-grid">
          {decisionChecklist
            .filter(
              (c) =>
                !q ||
                c.label.toLowerCase().includes(q) ||
                STATUS_DISPLAY_LABEL[c.status].toLowerCase().includes(q)
            )
            .map((item) => (
              <div className="decision-card" key={item.key}>
                <div className="decision-card-left">
                  <span className="decision-card-label">{item.label}</span>
                  <span className={`badge badge-${item.status}`}>
                    {checklistStatusBadge(item.status)}
                  </span>
                </div>
                <select
                  className="input decision-card-select"
                  aria-label={`${item.label} checklist status`}
                  value={item.status}
                  onChange={(e) => onUpdateChecklist(item.key, e.target.value as Status)}
                >
                  <option value="CONFIRMED">Confirmed</option>
                  <option value="UNCLEAR">Unclear</option>
                  <option value="MISSING">Missing</option>
                  <option value="MANUAL_CHECK">Needs manual check</option>
                </select>
              </div>
            ))}
        </div>
      </div>

      <div id="sec-editable-brief" className="brief-section">
        <div className="brief-section-head">
          <h4 className="sr-subhead">
            Editable Draft Brief (open fields marked &ldquo;To be confirmed&rdquo;)
          </h4>
        </div>
        <div className="structured-brief-list">
          {STRUCTURED_BRIEF_FIELDS.filter(
            (def) =>
              !q ||
              def.label.toLowerCase().includes(q) ||
              (structuredBrief[def.key] || '').toLowerCase().includes(q)
          ).map((def) => {
            const val = structuredBrief[def.key] ?? '';
            const isOpen = Boolean(def.openable) && (!val.trim() || val.trim() === UNRESOLVED);
            return (
              <div className="structured-field-card" key={def.key}>
                <div className="structured-field-head">
                  <label className="structured-field-label" htmlFor={`sb-${def.key}`}>
                    {def.label}
                  </label>
                  {isOpen ? <span className="structured-open-tag mono">Open</span> : null}
                </div>
                {def.multiline ? (
                  <AutoTextarea
                    className="input structured-field-input"
                    value={val}
                    onChange={(nextVal) => onUpdateStructuredField(def.key, nextVal)}
                    placeholder="Optional internal scoping notes..."
                  />
                ) : (
                  <input
                    id={`sb-${def.key}`}
                    type="text"
                    className={`input structured-field-input ${isOpen ? 'structured-field-open' : ''}`}
                    value={val}
                    onChange={(e) => onUpdateStructuredField(def.key, e.target.value)}
                    placeholder={def.openable ? UNRESOLVED : ''}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="brief-head">
        <AutoTextarea
          className="brief-title mono"
          value={draft.title}
          onChange={(value) => setDraft({ ...draft, decisionChecklist, structuredBrief, title: value })}
        />
        <span className="brief-meta mono">
          channel: {draft.channel} · readiness: {typeof analysis.ready === 'number' ? `${analysis.ready}%` : '—'}
        </span>
      </div>

      {draft.sections.map((section, si) => {
        const indexedFields = section.fields
          .map((field, fi) => ({ field, fi }))
          .filter(
            ({ field }) =>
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
          .filter(
            ({ row }) =>
              !searchQuery.trim() || row.text.toLowerCase().includes(searchQuery.trim().toLowerCase())
          )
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
                  setDraft({
                    ...draft,
                    decisionChecklist,
                    structuredBrief,
                    checklist: draft.checklist.filter((_, i) => i !== index),
                  })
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
              decisionChecklist,
              structuredBrief,
              checklist: [...draft.checklist, { id: localId('check'), text: '', done: false }],
            })
          }
        >
          + add deliverable
        </button>
      </div>

      <div className="outreach-actions">
        <button type="button" className="btn btn-accent" onClick={() => void copyMarkdown()}>
          Copy Brief (Markdown)
        </button>
        <button type="button" className="btn" onClick={() => void copyPlainText()}>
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
  const [format, setFormat] = useState<'concise' | 'structured' | 'email'>('concise');

  const copy = async () => {
    onCopyAction();
    const text = questionsToText(questions, format, analysis.title);
    if (await copyText(text)) onToast('Copied');
    else onCopyFail(text);
  };

  const update = (id: string, patch: Partial<QuestionRow>) => {
    setQuestions(questions.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const moveQuestionRow = (id: string, delta: -1 | 1) => {
    const idx = questions.findIndex((r) => r.id === id);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= questions.length) return;
    const copyList = [...questions];
    [copyList[idx], copyList[nextIdx]] = [copyList[nextIdx], copyList[idx]];
    setQuestions(copyList);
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

  const q = searchQuery.trim().toLowerCase();
  const visibleQuestions = [...questions]
    .filter(
      (row) =>
        !q ||
        row.text.toLowerCase().includes(q) ||
        (row.category || '').toLowerCase().includes(q) ||
        row.priority.toLowerCase().includes(q)
    );
  const selectedCount = questions.filter((r) => r.done && r.text.trim()).length;

  return (
    <div className="questions">
      <div className="brief-section-head" style={{ marginBottom: 10 }}>
        <h4 className="sr-subhead">
          Prioritised Client Questions ({selectedCount} / {questions.length})
        </h4>
        <div className="q-controls" style={{ marginBottom: 0 }}>
          <label className="mono">reply format</label>
          <select value={format} onChange={(e) => setFormat(e.target.value as 'concise' | 'structured' | 'email')}>
            <option value="concise">WhatsApp / Slack (concise)</option>
            <option value="structured">Email (structured P1/P2/P3)</option>
            <option value="email">Client follow-up message</option>
          </select>
        </div>
      </div>

      <div className="pq-list">
        {visibleQuestions.length ? (
          visibleQuestions.map((row, idx) => (
            <div className={`pq-card ${row.done ? 'pq-card-active' : ''}`} key={row.id}>
              <div className="pq-card-head">
                <div className="pq-card-meta">
                  <input
                    type="checkbox"
                    checked={row.done}
                    aria-label={`Include question ${idx + 1}`}
                    onChange={(e) => update(row.id, { done: e.target.checked })}
                  />
                  <span className="mono pq-index">
                    #{idx + 1} · {row.category || 'scope'}
                  </span>
                </div>
                <div className="pq-card-actions">
                  <select
                    className="input pq-priority-select"
                    aria-label={`Priority for question ${idx + 1}`}
                    value={row.priority}
                    onChange={(e) => update(row.id, { priority: e.target.value as QuestionRow['priority'] })}
                  >
                    <option value="P1">High</option>
                    <option value="P2">Medium</option>
                    <option value="P3">Low</option>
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
                    title="Move up"
                    aria-label={`Move question ${idx + 1} up`}
                    onClick={() => moveQuestionRow(row.id, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-small"
                    title="Move down"
                    aria-label={`Move question ${idx + 1} down`}
                    onClick={() => moveQuestionRow(row.id, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => setQuestions(questions.filter((r) => r.id !== row.id))}
                  >
                    remove
                  </button>
                </div>
              </div>
              <AutoTextarea
                className={`input pq-text ${row.done ? '' : 'q-done'}`}
                value={row.text}
                onChange={(value) => update(row.id, { text: value })}
                placeholder="Write client question..."
              />
            </div>
          ))
        ) : (
          <p className="dimension-empty mono">— no client questions yet —</p>
        )}
      </div>

      <div className="outreach-actions" style={{ marginTop: 10 }}>
        <button type="button" className="btn btn-accent" onClick={() => void copy()}>
          Copy Questions for Client
        </button>
        <button
          type="button"
          className="btn btn-small"
          onClick={() =>
            setQuestions([
              ...questions,
              { id: localId('q'), priority: 'P2', text: '', done: true, category: 'general' },
            ])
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
