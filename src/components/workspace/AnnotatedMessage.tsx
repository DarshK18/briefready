import type { Analysis } from '../../lib/types';

export function AnnotatedMessage({
  analysis,
  activeId,
  onSelect,
}: {
  analysis: Analysis;
  activeId: string | null;
  onSelect?: (id: string) => void;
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
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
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
