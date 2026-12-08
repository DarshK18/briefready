import { useState } from 'react';
import type { Analysis, AnalysisItem, Status } from '../../lib/types';
import {
  deriveDecisionAreaCoverage,
  inferItemCategorySlug,
  srsRank,
  STATUS_DISPLAY_LABEL,
} from '../../lib/format';

export type Filter = 'All' | Status;

function statusBadgeIcon(status: Status): string {
  if (status === 'CONFIRMED') return '✓ Confirmed';
  if (status === 'UNCLEAR') return '⚠ Unclear';
  if (status === 'MANUAL_CHECK') return '⚑ Needs manual check';
  return '? Missing';
}

function formatKindLabel(kind?: string): string {
  if (!kind) return '';
  const cleaned = kind.replace(/_/g, ' ');
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function Triage({
  analysis,
  filter,
  onFilter,
  activeId,
  onSelect,
  personFilter,
  onPersonFilter,
  onAddToGlossary,
  onReviewItem,
  onSearchTag,
  searchQuery = '',
}: {
  analysis: Analysis;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  activeId: string | null;
  onSelect?: (id: string) => void;
  personFilter?: string;
  onPersonFilter?: (person: string) => void;
  onAddToGlossary?: (term: string, meaning: string, status?: 'vague' | 'clear') => void;
  onReviewItem?: (
    itemId: string,
    payload: {
      action: 'edit' | 'override' | 'reject';
      status?: Status;
      statement?: string;
      dev_note?: string;
      reason?: string;
    }
  ) => Promise<void>;
  onSearchTag?: (keyword: string) => void;
  searchQuery?: string;
}) {
  const [timelineMode, setTimelineMode] = useState(false);
  const [boardView, setBoardView] = useState(false);

  const counts = analysis.counts;
  const totalItems = analysis.items.length;
  const settledItems = counts.confirmed;
  const readyPct = typeof analysis.ready === 'number' ? analysis.ready : 0;
  const coverageAreas = deriveDecisionAreaCoverage(analysis);
  const manualCount =
    counts.manual_check ?? analysis.items.filter((i) => i.status === 'MANUAL_CHECK').length;
  const filters: { key: Filter; label: string; count: number }[] = [
    { key: 'All', label: 'All', count: analysis.items.length },
    { key: 'CONFIRMED', label: 'Confirmed', count: counts.confirmed },
    { key: 'UNCLEAR', label: 'Unclear', count: counts.unclear },
    { key: 'MISSING', label: 'Missing', count: counts.missing },
    ...(manualCount > 0
      ? [{ key: 'MANUAL_CHECK' as Filter, label: 'Manual check', count: manualCount }]
      : []),
  ];

  const people = Array.from(
    new Set(
      [
        ...(analysis.items || []).map((i) => i.source?.sender),
        ...(analysis.messages || []).map((m) => m.sender),
      ].filter(Boolean) as string[]
    )
  );
  const visible = filter === 'All' ? analysis.items : analysis.items.filter((i) => i.status === filter);
  const byPerson =
    people.length && personFilter && personFilter !== 'All'
      ? visible.filter((i) => i.source?.sender === personFilter)
      : visible;

  const q = searchQuery.trim().toLowerCase();
  const filteredItems = q
    ? byPerson.filter((i) => {
        const hay = [
          i.statement,
          i.quote,
          i.unsettled_decision,
          i.dev_note,
          i.dimension,
          i.vague_term,
          i.source?.sender,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      })
    : byPerson;

  const dims = analysis.dimensions.length
    ? analysis.dimensions
    : Array.from(new Set(analysis.items.map((i) => i.dimension)));

  const orderGroup = (items: AnalysisItem[]) => {
    const stated = items.filter((i) => i.status !== 'MISSING');
    const missing = items
      .filter((i) => i.status === 'MISSING')
      .sort((a, b) => srsRank(a.srs_section) - srsRank(b.srs_section));
    return [...stated, ...missing];
  };

  const conflicts = analysis.conflicts || [];

  return (
    <div className="triage">
      {conflicts.length ? (
        <div className="warn-line" style={{ marginBottom: 10 }}>
          <strong>Conflict flags ({conflicts.length}):</strong>
          {conflicts.map((c) => (
            <div key={c.id} className="mono" style={{ fontSize: 11.5, marginTop: 4 }}>
              • {c.topic} ({c.senders.join(', ') || 'multiple points'}): {c.reason}
            </div>
          ))}
        </div>
      ) : null}

      <div className="readiness-summary-card">
        <div className="readiness-top-row">
          <div>
            <span className="mono readiness-label">Brief readiness</span>
            <strong className="readiness-pct mono">{readyPct}%</strong>
          </div>
          <span className="mono muted" style={{ fontSize: 11 }}>
            {settledItems} of {totalItems} points need no follow-up
          </span>
        </div>
        <div
          className="readiness-bar"
          role="progressbar"
          aria-valuenow={readyPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Brief readiness percentage"
        >
          <div className="readiness-bar-fill" style={{ width: `${Math.min(100, Math.max(0, readyPct))}%` }} />
        </div>
        {coverageAreas.length ? (
          <div className="coverage-chips">
            {coverageAreas.map((area) => (
              <button
                key={area.key}
                type="button"
                className={`coverage-chip ${area.status === 'settled' ? 'coverage-chip-settled' : 'coverage-chip-open'}`}
                onClick={() => {
                  onFilter(area.status === 'open' ? 'All' : 'CONFIRMED');
                  onSearchTag?.(area.searchHint);
                }}
                title={
                  area.status === 'settled'
                    ? `${area.label}: confirmed`
                    : `${area.label}: ${area.openCount} open item(s) — click to inspect`
                }
              >
                {area.status === 'settled' ? '✓' : '•'} {area.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="mono muted" style={{ fontSize: 10.5, marginTop: 6 }}>
          {analysis.ai_status === 'analysed'
            ? `AI pass (${analysis.ai_provider || 'AI'}${typeof analysis.passes === 'number' ? `, ${analysis.passes}x` : ''}) verified quotes · rules audit active`
            : `Rules & 10-gap audit active (${analysis.ai_provider || 'rules-only'})`}
        </div>
      </div>

      <div className="extracted-items-head">
        <span className="extracted-items-title">Extracted Items ({analysis.items.length})</span>
        <div className="view-mode-switch">
          <button
            type="button"
            className={`btn btn-small ${!boardView ? 'btn-accent' : ''}`}
            onClick={() => setBoardView(false)}
          >
            By Dimension
          </button>
          <button
            type="button"
            className={`btn btn-small ${boardView ? 'btn-accent' : ''}`}
            onClick={() => setBoardView(true)}
          >
            3-Col Board
          </button>
        </div>
      </div>

      {people.length > 0 ? (
        <div className="filters">
          {people.length > 1 && onPersonFilter ? (
            <select
              className="input input-narrow"
              value={personFilter || 'All'}
              onChange={(e) => onPersonFilter(e.target.value)}
            >
              <option value="All">All people</option>
              {people.map((person) => (
                <option key={person} value={person}>
                  {person}
                </option>
              ))}
            </select>
          ) : null}
          <button
            type="button"
            className={`filter ${timelineMode ? 'filter-active' : ''}`}
            onClick={() => setTimelineMode((v) => !v)}
          >
            {timelineMode ? 'Group by dimension' : 'Per-person timeline'}
          </button>
        </div>
      ) : null}

      <div className="filters">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`filter ${filter === f.key ? 'filter-active' : ''}`}
            onClick={() => onFilter(f.key)}
          >
            {f.label} · {f.count}
          </button>
        ))}
      </div>

      {boardView ? (
        <div className="triage-board-grid">
          {(['CONFIRMED', 'UNCLEAR', 'MISSING'] as Status[]).map((colStatus) => {
            const colItems = filteredItems.filter((i) =>
              colStatus === 'UNCLEAR'
                ? i.status === 'UNCLEAR' || i.status === 'MANUAL_CHECK'
                : i.status === colStatus
            );
            return (
              <div key={colStatus} className={`triage-board-col triage-board-${colStatus}`}>
                <div className="triage-board-col-head">
                  <span className={`badge badge-${colStatus}`}>{STATUS_DISPLAY_LABEL[colStatus]}</span>
                  <span className="mono muted" style={{ fontSize: 11 }}>
                    {colItems.length}
                  </span>
                </div>
                <div className="triage-board-list">
                  {colItems.length ? (
                    colItems.map((item) => (
                      <TriageCard
                        key={item.id}
                        item={item}
                        active={activeId === item.id}
                        onSelect={onSelect}
                        onAddToGlossary={onAddToGlossary}
                        onReviewItem={onReviewItem}
                      />
                    ))
                  ) : (
                    <p className="dimension-empty mono">— empty —</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : timelineMode && people.length ? (
        <div>
          {(personFilter && personFilter !== 'All' ? [personFilter] : people).map((person) => {
            const personItems = visible
              .filter((i) => i.source?.sender === person)
              .sort((a, b) => (a.range?.start ?? 0) - (b.range?.start ?? 0));
            return (
              <div className="dimension" key={person}>
                <h4 className="dimension-name mono">{person} · chronological timeline</h4>
                {personItems.length ? (
                  personItems.map((item) => (
                    <TriageCard
                      key={item.id}
                      item={item}
                      active={activeId === item.id}
                      onSelect={onSelect}
                      onAddToGlossary={onAddToGlossary}
                      onReviewItem={onReviewItem}
                    />
                  ))
                ) : (
                  <p className="dimension-empty mono">— no quoted items for {person} in this tab —</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        dims.map((name) => {
          const group = orderGroup(filteredItems.filter((i) => i.dimension === name));
          if ((q || filter !== 'All') && !group.length) return null;
          return (
            <div className="dimension" key={name}>
              <h4 className="dimension-name mono">{name}</h4>
              {group.length ? (
                group.map((item) => (
                  <TriageCard
                    key={item.id}
                    item={item}
                    active={activeId === item.id}
                    onSelect={onSelect}
                    onAddToGlossary={onAddToGlossary}
                    onReviewItem={onReviewItem}
                  />
                ))
              ) : (
                <p className="dimension-empty mono">— nothing in this dimension —</p>
              )}
            </div>
          );
        })
      )}
      {filteredItems.length === 0 ? (
        <p className="empty-note mono">
          {q ? (
            <>No review items match &ldquo;{searchQuery.trim()}&rdquo;.</>
          ) : (
            <>No {filter.toLowerCase()} items found in this analysis.</>
          )}
        </p>
      ) : null}
    </div>
  );
}

function HighlightedQuote({ quote, vagueTerm }: { quote: string; vagueTerm: string | null }) {
  if (!vagueTerm) return <>{quote}</>;
  const at = quote.toLowerCase().indexOf(vagueTerm.toLowerCase());
  if (at < 0) return <>{quote}</>;
  return (
    <>
      {quote.slice(0, at)}
      <span className="vague-term">{quote.slice(at, at + vagueTerm.length)}</span>
      {quote.slice(at + vagueTerm.length)}
    </>
  );
}

function fallbackItemReason(item: AnalysisItem): string {
  if (item.status === 'CONFIRMED') {
    return 'Concrete requirement verified verbatim in the client request.';
  }
  if (item.status === 'UNCLEAR') {
    return item.vague_term
      ? `Subjective or ambiguous wording ('${item.vague_term}') needs clarification before quoting.`
      : 'Stated wording lacks concrete criteria; confirm with client.';
  }
  return `Decision omitted from request (${item.unsettled_decision || item.statement}); confirm before finalizing scope.`;
}

function TriageCard(props: {
  item: AnalysisItem;
  active: boolean;
  onSelect?: (id: string) => void;
  onAddToGlossary?: (term: string, meaning: string, status?: 'vague' | 'clear') => void;
  onReviewItem?: (
    itemId: string,
    payload: {
      action: 'edit' | 'override' | 'reject';
      status?: Status;
      statement?: string;
      dev_note?: string;
      reason?: string;
    }
  ) => Promise<void>;
}) {
  const { item } = props;
  const cardKey = `${item.id}:${item.status}:${item.statement}:${item.unsettled_decision || ''}`;
  return <TriageCardInner key={cardKey} {...props} />;
}

function TriageCardInner({
  item,
  active,
  onSelect,
  onAddToGlossary,
  onReviewItem,
}: {
  item: AnalysisItem;
  active: boolean;
  onSelect?: (id: string) => void;
  onAddToGlossary?: (term: string, meaning: string, status?: 'vague' | 'clear') => void;
  onReviewItem?: (
    itemId: string,
    payload: {
      action: 'edit' | 'override' | 'reject';
      status?: Status;
      statement?: string;
      dev_note?: string;
      reason?: string;
    }
  ) => Promise<void>;
}) {
  const displaySummary =
    item.status === 'MISSING' ? item.unsettled_decision || item.statement : item.statement;
  const [summaryDraft, setSummaryDraft] = useState(displaySummary);
  const [editing, setEditing] = useState(false);
  const [nextStatus, setNextStatus] = useState<Status>(item.status);
  const [nextStatement, setNextStatement] = useState(item.statement);
  const [nextNote, setNextNote] = useState(item.dev_note || '');
  const [reason, setReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const oneLineReason = (item.dev_note || '').replace(/\s+/g, ' ').trim() || fallbackItemReason(item);
  const categorySlug = inferItemCategorySlug(item);

  const handleQuickStatusChange = async (chosen: Status) => {
    if (!onReviewItem || chosen === item.status || busy) return;
    setBusy(true);
    setEditError(null);
    try {
      const cleanSummary = summaryDraft.replace(/\s+/g, ' ').trim() || item.statement;
      await onReviewItem(item.id, {
        action: 'override',
        status: chosen,
        statement: cleanSummary,
        dev_note: oneLineReason,
        reason: `Status set to ${STATUS_DISPLAY_LABEL[chosen]}`,
      });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setBusy(false);
    }
  };

  const commitInlineSummary = async () => {
    if (!onReviewItem || busy) return;
    const clean = summaryDraft.replace(/\s+/g, ' ').trim();
    if (!clean || clean === displaySummary) {
      if (!clean) setSummaryDraft(displaySummary);
      return;
    }
    setBusy(true);
    try {
      await onReviewItem(item.id, {
        action: 'edit',
        statement: clean,
        dev_note: oneLineReason,
        reason: 'Edited extracted item summary',
      });
    } catch {
      setSummaryDraft(displaySummary);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onReviewItem) return;
    const cleanStatement = nextStatement.replace(/\s+/g, ' ').trim();
    const cleanNote = nextNote.replace(/\s+/g, ' ').trim();
    const cleanReason = reason.replace(/\s+/g, ' ').trim();
    if (!cleanStatement) {
      setEditError('Statement cannot be empty.');
      return;
    }
    if (!cleanNote && !cleanReason) {
      setEditError('Enter a nonempty one-line reason before saving.');
      return;
    }
    setEditError(null);
    setBusy(true);
    try {
      const isStatusChange = nextStatus !== item.status;
      await onReviewItem(item.id, {
        action: isStatusChange ? 'override' : 'edit',
        status: nextStatus,
        statement: cleanStatement,
        dev_note: cleanNote || cleanReason,
        reason: cleanReason || cleanNote,
      });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not save review.');
    } finally {
      setBusy(false);
    }
  };

  const reject = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onReviewItem) return;
    setBusy(true);
    try {
      await onReviewItem(item.id, { action: 'reject', reason: 'Rejected during human review' });
    } catch {
      // Toast already surfaced by Workspace handler.
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      id={`card-${item.id}`}
      className={`card card-status-${item.status} ${active ? 'card-active' : ''}`}
      onClick={onSelect ? () => onSelect(item.id) : undefined}
    >
      <div className="extracted-card-top" onClick={(e) => e.stopPropagation()}>
        {onReviewItem ? (
          <input
            type="text"
            className="input extracted-summary-input"
            aria-label="Editable summary"
            value={summaryDraft}
            disabled={busy}
            onChange={(e) => setSummaryDraft(e.target.value)}
            onBlur={() => void commitInlineSummary()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void commitInlineSummary();
              }
            }}
          />
        ) : (
          <span className="card-statement" style={{ flex: '1 1 100%' }}>
            {displaySummary}
          </span>
        )}
        <div className="extracted-card-controls">
          <span className={`badge badge-${item.status}`}>{statusBadgeIcon(item.status)}</span>
          {onReviewItem ? (
            <select
              className="input input-narrow extracted-status-select"
              aria-label="Item review status"
              value={item.status}
              disabled={busy}
              onChange={(e) => void handleQuickStatusChange(e.target.value as Status)}
            >
              <option value="CONFIRMED">Confirmed</option>
              <option value="UNCLEAR">Unclear</option>
              <option value="MISSING">Missing</option>
              <option value="MANUAL_CHECK">Needs manual check</option>
            </select>
          ) : null}
        </div>
      </div>

      <div className="card-head" style={{ marginTop: 6 }}>
        <span className="card-srs mono">{categorySlug}</span>
        <span className="card-dim mono">{item.dimension}</span>
        {item.kind ? <span className="card-srs">{formatKindLabel(item.kind)}</span> : null}
        {item.source ? (
          <span className="card-srs mono">
            {item.source.sender} · {item.source.time}
          </span>
        ) : null}
        {item.overridden_by_human ? <span className="card-srs mono">reviewed</span> : null}
      </div>

      {item.quote && item.quote_verified ? (
        <blockquote className="quote quote-chip">
          &#10077; &ldquo;<HighlightedQuote quote={item.quote} vagueTerm={item.vague_term} />&rdquo;
        </blockquote>
      ) : null}
      <p className="card-note">{oneLineReason}</p>

      {onReviewItem || (item.status === 'UNCLEAR' && onAddToGlossary) ? (
        <div className="card-footer-actions" onClick={(e) => e.stopPropagation()}>
          {onReviewItem ? (
            <>
              <button
                type="button"
                className="btn btn-small"
                disabled={busy}
                onClick={() => {
                  setNextStatus(item.status);
                  setNextStatement(item.statement);
                  setNextNote(oneLineReason);
                  setEditError(null);
                  setEditing((v) => !v);
                }}
              >
                {editing ? 'Cancel' : 'Edit / override'}
              </button>
              <button type="button" className="btn btn-small" disabled={busy} onClick={reject}>
                Reject
              </button>
            </>
          ) : null}
          {item.status === 'UNCLEAR' && onAddToGlossary ? (
            <button
              type="button"
              className="btn btn-small"
              onClick={() => onAddToGlossary(item.vague_term || item.statement, item.dev_note || '', 'vague')}
            >
              Save term
            </button>
          ) : null}
        </div>
      ) : null}

      {editing ? (
        <form
          onSubmit={saveEdit}
          onClick={(e) => e.stopPropagation()}
          className="stack"
          style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--hair)' }}
        >
          <select
            className="input input-narrow"
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value as Status)}
          >
            <option value="CONFIRMED">Confirmed</option>
            <option value="UNCLEAR">Unclear</option>
            <option value="MISSING">Missing</option>
            <option value="MANUAL_CHECK">Needs manual check</option>
          </select>
          <input
            className="input"
            value={nextStatement}
            onChange={(e) => setNextStatement(e.target.value)}
            placeholder="Statement"
            required
          />
          <input
            className="input"
            value={nextNote}
            onChange={(e) => setNextNote(e.target.value)}
            placeholder="One-line reason (required)"
            required
          />
          <input
            className="input"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Audit log note (optional)"
          />
          {editError ? <p className="error-line">{editError}</p> : null}
          <button type="submit" className="btn btn-small btn-accent" disabled={busy}>
            {busy ? 'Saving…' : 'Save review'}
          </button>
        </form>
      ) : null}
    </article>
  );
}
