import { useEffect, useRef } from 'react';

// A textarea that grows cleanly with its content and container width,
// so wrapped requirements, quotes, and questions never get clipped.
export function AutoTextarea({
  value,
  onChange,
  className = '',
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const resize = () => {
      el.style.height = 'auto';
      el.style.height = `${Math.max(el.scrollHeight + 2, 24)}px`;
    };

    resize();
    const raf = window.requestAnimationFrame(resize);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(el);

    return () => {
      window.cancelAnimationFrame(raf);
      observer?.disconnect();
    };
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      className={`auto-area ${className}`}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
