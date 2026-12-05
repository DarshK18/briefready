import type { ReactNode } from 'react';

export function Panel({
  title,
  right,
  children,
  className = '',
  bodyClass = '',
}: {
  title: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-title">
        <span className="panel-title-text">{title}</span>
        {right ? <span className="panel-title-right">{right}</span> : null}
      </header>
      <div className={`panel-body ${bodyClass}`}>{children}</div>
    </section>
  );
}
