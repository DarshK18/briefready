export type RealtimeKind =
  | 'ticket.created'
  | 'ticket.updated'
  | 'analysis.created'
  | 'snapshot.reviewed'
  | 'outreach.updated'
  | 'chat.updated'
  | '*';

interface Listener {
  kinds: Set<RealtimeKind>;
  cb: (kind: RealtimeKind) => void;
}

const listeners = new Set<Listener>();
let source: EventSource | null = null;
let channel: BroadcastChannel | null = null;

function dispatch(kind: RealtimeKind) {
  for (const item of Array.from(listeners)) {
    if (item.kinds.has('*') || item.kinds.has(kind)) {
      try {
        item.cb(kind);
      } catch {
        // Ignore subscriber error
      }
    }
  }
}

function ensureStarted() {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel('briefready_rt');
      channel.onmessage = (ev) => {
        const k = (ev?.data as { kind?: RealtimeKind } | null)?.kind;
        if (k) dispatch(k);
      };
    } catch {
      channel = null;
    }
  }

  if (!source && typeof EventSource !== 'undefined') {
    try {
      source = new EventSource('/api/events', { withCredentials: true });
      source.addEventListener('update', (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data || '{}') as { kind?: RealtimeKind };
          if (parsed.kind) dispatch(parsed.kind);
        } catch {
          dispatch('*');
        }
      });
    } catch {
      source = null;
    }
  }
}

function stopIfUnused() {
  if (listeners.size > 0) return;
  if (source) {
    source.close();
    source = null;
  }
  if (channel) {
    channel.close();
    channel = null;
  }
}

export function emitRealtimeLocal(kind: RealtimeKind) {
  dispatch(kind);
  if (channel) {
    try {
      channel.postMessage({ kind, at: Date.now() });
    } catch {
      // Ignore BroadcastChannel post errors
    }
  }
}

export function resetRealtimeConnection() {
  if (source) {
    source.close();
    source = null;
  }
  if (listeners.size > 0) {
    ensureStarted();
  }
}

export function subscribeRealtime(
  kinds: RealtimeKind[],
  onUpdate: (kind: RealtimeKind) => void
): () => void {
  const entry: Listener = { kinds: new Set(kinds), cb: onUpdate };
  listeners.add(entry);
  ensureStarted();

  const onVisible = () => {
    if (document.visibilityState === 'visible') onUpdate('*');
  };
  const onFocus = () => onUpdate('*');
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onFocus);

  return () => {
    listeners.delete(entry);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', onFocus);
    stopIfUnused();
  };
}
