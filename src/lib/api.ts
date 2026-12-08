import type {
  AdminConfig,
  Contact,
  Analysis,
  AnalyzeResponse,
  AuditEntry,
  ConfigVersion,
  DraftState,
  GlossaryTerm,
  HistoryItem,
  OutreachRecord,
  Meta,
  ProjectSummary,
  QuestionRow,
  ReviewLogEntry,
  SupportChatTurn,
  SupportMeta,
  SupportTicket,
  TicketPriority,
  TicketStatus,
  User,
} from './types';

export interface SavedHelpChat {
  id: string;
  title: string;
  ticketType: string;
  priority: TicketPriority;
  subject: string;
  lastProblem: string;
  messages: SupportChatTurn[];
  updatedAt: string;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface ServerOutageDetail {
  status: number;
  message: string;
  path?: string;
  at: number;
}

export function isServerDownError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.status === 0) return true;
  if (err.status === 502 || err.status === 503 || err.status === 504) return true;
  // Vite/reverse proxy returns empty 500 with generic client message when upstream FastAPI is unreachable.
  return err.status === 500 && err.message === 'Request failed (500).';
}

export interface HealthProbeResult {
  ok: boolean;
  status: number;
  latencyMs: number;
  stack?: string;
  error?: string;
}

let csrfToken: string | null = null;

function clearAuth() {
  csrfToken = null;
}

function errorMessage(status: number, data: unknown): string {
  const err =
    (data as { error?: string; detail?: string } | null)?.error ??
    (data as { detail?: string } | null)?.detail;
  if (typeof err === 'string' && err) return err;
  return `Request failed (${status}).`;
}

async function refreshCsrf(): Promise<boolean> {
  try {
    const res = await fetch('/api/session', { credentials: 'include' });
    if (!res.ok) return false;
    const data = await res.json();
    if (typeof data?.csrf === 'string' && data.csrf) {
      csrfToken = data.csrf;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function emitServerDown(status: number, message: string, path: string) {
  window.dispatchEvent(
    new CustomEvent<ServerOutageDetail>('br:server-down', {
      detail: { status, message, path, at: Date.now() },
    })
  );
}

async function request<T>(path: string, init: RequestInit = {}, csrfRetried = false): Promise<T> {
  const headers: Record<string, string> = {};
  const extra = init.headers as Record<string, string> | undefined;
  if (extra) Object.assign(headers, extra);
  if (init.body) headers['Content-Type'] = 'application/json';
  if (csrfToken) headers['x-csrf-token'] = csrfToken;

  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, credentials: 'include' });
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') throw e;
    const err = new ApiError('Network error. Unable to reach BriefReady backend.', 0);
    emitServerDown(0, err.message, path);
    throw err;
  }

  if (res.status === 401) {
    clearAuth();
    window.dispatchEvent(new CustomEvent('br:unauthorized'));
  }

  let data: unknown = null;
  const body = await res.text();
  if (body) {
    try {
      data = JSON.parse(body);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const message = errorMessage(res.status, data);
    if (res.status === 403 && !csrfRetried && /CSRF/i.test(message)) {
      if (await refreshCsrf()) return request<T>(path, init, true);
    }
    const err = new ApiError(message, res.status);
    if (isServerDownError(err)) {
      emitServerDown(err.status, err.message, path);
    }
    throw err;
  }
  window.dispatchEvent(new CustomEvent('br:server-up'));
  return data as T;
}

function post<T>(path: string, body: unknown, signal?: AbortSignal) {
  return request<T>(path, { method: 'POST', body: JSON.stringify(body), signal });
}

export const api = {
  setAuth(_token: string | null, csrf: string | null) {
    csrfToken = csrf;
  },

  keepFallback() {
    // Session lives strictly in the httpOnly brsid cookie.
  },

  getSession: () => request<{ user: User; csrf: string; cookie_ok: boolean }>('/api/session'),

  checkHealth: async (): Promise<HealthProbeResult> => {
    const start = performance.now();
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch('/api/health', {
        cache: 'no-store',
        credentials: 'include',
        signal: ctrl.signal,
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          latencyMs,
          error: `Health endpoint returned HTTP ${res.status}`,
        };
      }
      const data = (await res.json().catch(() => null)) as { ok?: boolean; stack?: string } | null;
      return {
        ok: Boolean(data?.ok ?? true),
        status: res.status,
        latencyMs,
        stack: typeof data?.stack === 'string' ? data.stack : undefined,
      };
    } catch (e) {
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      const timedOut = (e as DOMException)?.name === 'AbortError';
      return {
        ok: false,
        status: 0,
        latencyMs,
        error: timedOut ? 'Health check timed out (8s).' : 'Backend server is unreachable.',
      };
    } finally {
      window.clearTimeout(timer);
    }
  },

  login: (email: string, password: string) =>
    post<{ user: User; csrf: string }>('/api/auth/login', { email, password }),

  adminLogin: (email: string, password: string) =>
    post<{ user: User; csrf: string }>('/api/admin/login', { email, password }),

  register: (name: string, email: string, password: string) =>
    post<{ user: User; csrf: string }>('/api/auth/register', { name, email, password }),

  forgotPassword: (email: string) => post<{ message: string }>('/api/auth/forgot', { email }),

  logout: () => post<{ ok: boolean }>('/api/auth/logout', {}),

  changePassword: (current_password: string, new_password: string) =>
    post<{ user: User }>('/api/auth/password', { current_password, new_password }),

  getProfile: () => request<{ user: User }>('/api/profile'),

  updateProfile: (patch: Record<string, string>) =>
    request<{ user: User }>('/api/profile', { method: 'PUT', body: JSON.stringify(patch) }),

  exportData: () => request<unknown>('/api/profile?export=1'),

  deleteAccount: (confirm_email: string) =>
    request<{ ok: boolean }>('/api/profile', { method: 'DELETE', body: JSON.stringify({ confirm_email }) }),

  setupGemini: (api_key: string, model: string, provider = '') =>
    post<{ ok: boolean; api_key: { source: string; configured: boolean; model?: string; provider?: string } }>(
      '/api/setup/gemini',
      {
        api_key,
        model,
        provider,
      }
    ),

  projects: {
    list: () => request<{ projects: ProjectSummary[] }>('/api/projects'),
    create: (payload: { name: string; client_name: string; channel: string; date_received: string }) =>
      post<{ project: ProjectSummary }>('/api/projects', payload),
    update: (
      projectId: string,
      payload: { name?: string; client_name?: string; channel?: string; date_received?: string }
    ) =>
      request<{ project: ProjectSummary }>(`/api/projects/${encodeURIComponent(projectId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    detail: (projectId: string) =>
      request<{ project: ProjectSummary; snapshots: Analysis[]; review_logs: ReviewLogEntry[] }>(
        `/api/projects/${encodeURIComponent(projectId)}`
      ),
    exportJson: (projectId: string) =>
      request<unknown>(`/api/projects/${encodeURIComponent(projectId)}/export`),
    remove: (projectId: string) =>
      request<{ ok: boolean }>(`/api/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE' }),
  },

  analyze: (
    text: string,
    channel: string,
    consent: boolean,
    signal?: AbortSignal,
    messages?: { sender: string; time: string; text: string }[],
    sourceExport?: string,
    projectMeta?: { project_id?: string; project_name?: string; client_name?: string; date_received?: string },
    useAi = true
  ) =>
    post<AnalyzeResponse>(
      '/api/analyze',
      { text, channel, consent, messages, source_export: sourceExport, use_ai: useAi, ...projectMeta },
      signal
    ),

  reviewItem: (
    snapshotId: string,
    payload: {
      item_id: string;
      action: 'edit' | 'override' | 'reject';
      status?: string;
      statement?: string;
      dev_note?: string;
      reason?: string;
    }
  ) => post<{ analysis: Analysis }>(`/api/snapshots/${encodeURIComponent(snapshotId)}/review`, payload),

  saveDraft: (snapshotId: string, payload: { draft?: DraftState; questions?: QuestionRow[] }) =>
    request<{ ok: boolean }>(`/api/snapshots/${encodeURIComponent(snapshotId)}/draft`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listAnalyses: () => request<{ analyses: HistoryItem[] }>('/api/analyses'),

  getAnalysis: (id: string) =>
    request<{ analysis: Analysis }>(`/api/analyses?id=${encodeURIComponent(id)}`),

  contacts: {
    list: () => request<{ contacts: Contact[] }>('/api/contacts'),
    create: (patch: {
      name: string;
      email: string;
      phone: string;
      slack_target?: string;
      analysis_id?: string;
      project_id?: string;
    }) => post<{ contact: Contact }>('/api/contacts', patch),
    remove: (id: string) =>
      request<{ ok: boolean }>('/api/contacts', { method: 'DELETE', body: JSON.stringify({ id }) }),
  },

  outreach: {
    log: (analysisId: string) =>
      request<{ records: OutreachRecord[] }>(`/api/outreach?analysis_id=${encodeURIComponent(analysisId)}`),
    draft: (payload: {
      analysis_id: string;
      contact_id?: string;
      channel: 'email' | 'whatsapp' | 'slack';
      selected_questions?: { priority: string; text: string }[];
    }) => post<{ draft: string; subject: string; source: string }>('/api/outreach/draft', payload),
    approve: (payload: {
      analysis_id: string;
      contact_id: string;
      channel: string;
      text: string;
      snapshot?: unknown;
    }) =>
      post<{ approval: { id: string; text_hash: string; approved_at: string } }>('/api/outreach', {
        action: 'approve',
        ...payload,
      }),
    send: (approvalId: string, text: string) =>
      post<{ link: string | null; status: string; detail?: string }>('/api/outreach', {
        action: 'send',
        approval_id: approvalId,
        text,
      }),
    remove: (id: string) =>
      request<{ ok: boolean }>('/api/outreach', { method: 'DELETE', body: JSON.stringify({ id }) }),
  },

  timings: {
    record: (analysisId: string, seconds: number) =>
      post<{ ok: boolean }>('/api/timings', { analysis_id: analysisId, seconds }),
    summary: () => request<{ count: number; median: number | null }>('/api/timings'),
  },

  glossary: {
    list: () => request<{ terms: GlossaryTerm[] }>('/api/glossary'),
    save: (term: string, meaning: string, status: 'vague' | 'clear') =>
      post<{ term: GlossaryTerm }>('/api/glossary', { term, meaning, status }),
    remove: (id: string) =>
      request<{ ok: boolean }>('/api/glossary', { method: 'DELETE', body: JSON.stringify({ id }) }),
  },

  meta: () => request<Meta>('/api/meta'),

  support: {
    meta: () => request<SupportMeta>('/api/support/meta'),
    listChats: () => request<{ chats: SavedHelpChat[] }>('/api/support/chats'),
    saveChat: (chat: SavedHelpChat) =>
      request<{ ok: boolean; id: string }>(`/api/support/chats/${encodeURIComponent(chat.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: chat.title,
          ticket_type: chat.ticketType,
          priority: chat.priority,
          subject: chat.subject,
          last_problem: chat.lastProblem,
          messages: chat.messages,
          updated_at: chat.updatedAt,
        }),
      }),
    deleteChat: (chatId: string) =>
      request<{ ok: boolean }>(`/api/support/chats/${encodeURIComponent(chatId)}`, { method: 'DELETE' }),
    chat: (payload: {
      message: string;
      ticket_type?: string;
      auto_raise?: boolean;
      chat_transcript?: { role: string; text: string; at?: string }[];
    }) =>
      post<{
        reply: string;
        suggested_type: string;
        suggested_priority: TicketPriority;
        suggested_subject: string;
        ticket: SupportTicket | null;
      }>('/api/support/chat', payload),
    listTickets: () => request<{ tickets: SupportTicket[] }>('/api/support/tickets'),
    createTicket: (payload: {
      ticket_type: string;
      subject: string;
      description: string;
      priority?: TicketPriority;
      chat_transcript?: { role: string; text: string; at?: string }[];
    }) => post<{ ticket: SupportTicket }>('/api/support/tickets', payload),
  },

  admin: {
    stats: () =>
      request<{
        users: number;
        analyses: number;
        gemini_calls_today: number;
        analyses_today: number;
        open_tickets?: number;
      }>('/api/admin/stats'),

    tickets: (params?: { status?: string; ticket_type?: string; q?: string }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.ticket_type) qs.set('ticket_type', params.ticket_type);
      if (params?.q) qs.set('q', params.q);
      const qStr = qs.toString();
      return request<{
        tickets: SupportTicket[];
        counts: Record<TicketStatus, number>;
        ticket_types: SupportMeta['ticket_types'];
      }>(`/api/admin/tickets${qStr ? `?${qStr}` : ''}`);
    },

    updateTicket: (payload: {
      id: string;
      status?: TicketStatus;
      priority?: TicketPriority;
      admin_response?: string;
    }) =>
      request<{ ticket: SupportTicket }>('/api/admin/tickets', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),

    users: () => request<{ users: User[] }>('/api/admin/users'),

    user: (id: string) =>
      request<{ user: User; analyses: HistoryItem[] }>(`/api/admin/users?id=${encodeURIComponent(id)}`),

    updateUser: (id: string, patch: Record<string, string>) =>
      request<{ user: User }>('/api/admin/users', {
        method: 'PUT',
        body: JSON.stringify({ id, ...patch }),
      }),

    tempPassword: (id: string) =>
      post<{ temp_password: string; user: User }>('/api/admin/users', {
        action: 'temp_password',
        id,
      }),

    deleteUser: (id: string, confirm_email: string) =>
      request<{ ok: boolean }>('/api/admin/users', {
        method: 'DELETE',
        body: JSON.stringify({ id, confirm_email }),
      }),

    models: () => request<{ models: string[]; note?: string }>('/api/admin/models'),

    checkModel: (model: string) =>
      post<{ ok: boolean; status: number; message: string }>('/api/admin/models', { model }),

    config: () => request<{ config: AdminConfig }>('/api/admin/config'),

    configVersions: () => request<{ versions: ConfigVersion[] }>('/api/admin/config?versions=1'),

    saveConfig: (config: unknown, clear_api_key: boolean) =>
      request<{ config: AdminConfig }>('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({ config, clear_api_key }),
      }),

    restoreConfig: (version: number) =>
      request<{ config: AdminConfig }>('/api/admin/config', {
        method: 'POST',
        body: JSON.stringify({ version }),
      }),

    audit: () => request<{ entries: AuditEntry[] }>('/api/admin/audit'),

    signOutEverywhere: () => post<{ ok: boolean }>('/api/admin/sessions', {}),
  },
};
