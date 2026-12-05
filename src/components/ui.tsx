import type { ReactNode } from 'react';

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-name">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="error-line">{message}</p>;
}

export function NoteLine({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="note-line">{message}</p>;
}

export function LoadingLine({ label }: { label: string }) {
  return <p className="loading-line">{label}</p>;
}
