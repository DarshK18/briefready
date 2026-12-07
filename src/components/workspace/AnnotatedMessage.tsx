import type { Analysis } from '../../lib/types';

function renderHighlightedText(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let idx = lower.indexOf(needle, cursor);
  let key = 0;
  while (idx !== -1) {
    if (idx > cursor) parts.push(text.slice(cursor, idx));
    parts.push(
      <mark key={`sq_${key++}`} className="hl-search">
        {text.slice(idx, idx + needle.length)}
      </mark>
    );
    cursor = idx + needle.length;
    idx = lower.indexOf(needle, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.length ? parts : text;
}

export function AnnotatedMessage({
  analysis,
  activeId,
  onSelect,
  searchQuery = '',
}: {
  analysis: Analysis;
  activeId: string | null;
  onSelect?: (id: string) => void;
  searchQuery?: string;
}) {
  return (
    <div className="annotated">
      {analysis.segments.map((segment, index) =>
        segment.item ? (
          <mark
            key={`${index}-${segment.item.id}`}
            id={`hl-${segment.item.id}`}
            className={`hl hl-${segment.item.status} ${activeId === segment.item.id ? 'hl-active' : ''}`}
            title={segment.item.source ? `${segment.item.source.sender} · ${segment.item.source.time}` : undefined}
            onClick={onSelect ? () => onSelect(segment.item!.id) : undefined}
          >
            {renderHighlightedText(segment.text, searchQuery)}
          </mark>
        ) : (
          <span key={index}>{renderHighlightedText(segment.text, searchQuery)}</span>
        )
      )}
    </div>
  );
}

export function Legend() {
  return (
    <p className="legend mono">
      <span className="legend-confirmed">green underline</span> = confirmed quote ·{' '}
      <span className="legend-unclear">pink highlight</span> = unclear quote · plain = not quoted
    </p>
  );
}
