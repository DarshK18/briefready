import { useCallback, useState } from 'react';

type Toast = { show: (message: string) => void; node: React.ReactNode };

export function useToast(): Toast {
  const [message, setMessage] = useState<string | null>(null);

  const show = useCallback((text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage((current) => (current === text ? null : current)), 1800);
  }, []);

  const node = message ? <div className="toast">{message}</div> : null;
  return { show, node };
}
