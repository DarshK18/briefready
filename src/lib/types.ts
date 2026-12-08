export type Role = 'user' | 'admin';
export type Status = 'CONFIRMED' | 'UNCLEAR' | 'MISSING' | 'MANUAL_CHECK';
export type Channel = 'WhatsApp' | 'Slack' | 'Email';
export type Priority = 'P1' | 'P2' | 'P3';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  job_title: string;
  studio: string;
  default_channel: string;
  status: 'active' | 'disabled';
  must_change_password: boolean;
  is_guest?: boolean;
  last_login_at: string | null;
  created_at: string;
  analyses?: number;
  reset_requested_at?: string | null;
}

export interface AnalysisItem {
  id: string;
  dimension: string;
  status: Status;
  statement: string;
  quote: string | null;
  quote_verified: boolean;
  range: { start: number; end: number } | null;
  vague_term: string | null;
  dev_note: string | null;
  unsettled_decision: string | null;
  kind?: string;
  actor?: string;
  reading?: string;
  srs_section?: string;
  source?: { sender: string; time: string } | null;
  overridden_by_human?: boolean;
}

export interface Question {
  id: string;
  item_id: string;
  priority: Priority;
  text: string;
  category?: string;
}

export interface Segment {
  text: string;
  item?: { id: string; status: Status; source?: { sender: string; time: string } | null };
}

export interface ConflictFlag {
  id: string;
  topic: string;
  values: string[];
  senders: string[];
  item_ids: string[];
  quotes: string[];
  reason: string;
}

export interface MiniLmMatch {
  phrase: string;
  matched_term: string;
  meaning: string;
  status: string;
  score: number;
}

export interface UnknownTerm {
  term: string;
  reason: string;
}

export interface Analysis {
  id: string;
  project_id?: string;
  version?: number;
  title: string;
  project_name?: string;
  client_name?: string;
  date_received?: string;
  channel: string;
  created_at: string;
  sha256_hash?: string;
  ai_status?: 'analysed' | 'not_analysed_yet';
  ai_error?: string | null;
  ready: number | '-';
  counts: { confirmed: number; unclear: number; missing: number; manual_check?: number };
  items: AnalysisItem[];
  questions: Question[];
  draft?: DraftState | null;
  segments: Segment[];
  dimensions: string[];
  original_text: string;
  redacted_preview?: string;
  pii_counts?: { email: number; phone: number; id: number } | null;
  config_version: number;
  passes: number;
  profile?: {
    project_type: string;
    domain: string;
    size: string;
    reasoning: string;
  } | null;
  call_counts?: {
    call1: number;
    call2: number;
    missing: number;
  } | null;
  completeness_note?: string;
  messages?: { sender: string; time: string }[];
  source_export?: string | null;
  minilm_matches?: MiniLmMatch[];
  unknown_terms?: UnknownTerm[];
  minilm_mode?: string;
  conflicts?: ConflictFlag[];
  ai_provider?: string;
  read_only?: boolean;
}

export interface ProjectSummary {
  id: string;
  name: string;
  client_name: string;
  channel: string;
  date_received: string;
  created_at: string;
  updated_at: string;
  snapshot_count: number;
  latest_snapshot_id: string | null;
  latest_ready: number | null;
}

export interface ReviewLogEntry {
  id: string;
  item_id: string;
  action: string;
  old_status: string | null;
  new_status: string | null;
  reason: string;
  created_at: string;
}

export interface Preset {
  id: string;
  name: string;
  channel: string;
  text: string;
}

export interface Meta {
  dimensions: string[];
  presets: Preset[];
  max_chars: number;
  daily_quota: number;
  quota_used: number;
  api_key: { source: string; configured: boolean; model?: string; provider?: string };
  capabilities?: {
    minilm?: { model: string; mode: string; vector_dim: number };
    smtp_configured?: boolean;
    slack_configured?: boolean;
  };
}

export interface HistoryItem {
  id: string;
  project_id?: string;
  version?: number;
  title: string;
  channel: string;
  ready: number | null;
  counts: { confirmed: number; unclear: number; missing: number } | null;
  created_at: string;
}

export interface AnalyzeResponse {
  analysis: Analysis;
  from_cache: boolean;
  passes: number;
  gemini_calls: number;
  quota: { used: number; limit: number };
}

export interface DraftField {
  id: string;
  label: string;
  value: string;
  resolved: boolean;
}

export interface ChecklistRow {
  id: string;
  text: string;
  done: boolean;
}

export interface DecisionChecklistItem {
  key: string;
  label: string;
  status: Status;
}

export interface StructuredBriefFields {
  deliverable: string;
  pages: string;
  features: string;
  content_assets: string;
  responsibilities: string;
  deadline: string;
  budget: string;
  hosting: string;
  definition_of_done: string;
  additional_notes: string;
}

export interface DraftState {
  title: string;
  channel: string;
  sections: { name: string; fields: DraftField[] }[];
  checklist: ChecklistRow[];
  decisionChecklist?: DecisionChecklistItem[];
  structuredBrief?: StructuredBriefFields;
}

export interface QuestionRow {
  id: string;
  priority: Priority;
  text: string;
  done: boolean;
  category?: string;
}

export interface ConfigVersion {
  version: number;
  created_at: string;
  model: string;
  dimensions: number;
  presets: number;
  daily_quota: number;
  weights: { confirmed: number; unclear: number; missing: number };
  instructions_chars: number;
  has_stored_key: boolean;
}

export interface AdminConfig {
  version: number;
  analyst_instructions: string;
  dimensions: { id: string; name: string; enabled: boolean }[];
  gemini: { model: string; temperature: number; max_message_chars: number; timeout_seconds: number };
  weights: { confirmed: number; unclear: number; missing: number };
  presets: Preset[];
  daily_quota: number;
  daily_send_cap?: number;
  api_key: { source: string; masked: string };
}

export interface AuditEntry {
  created_at: string;
  actor_email: string | null;
  action: string;
  target: string;
}

export interface Contact {
  id: string;
  name: string;
  email: string;
  phone: string;
  slack_target?: string;
  project_id?: string | null;
  analysis_id?: string | null;
  created_at?: string;
}

export interface OutreachRecord {
  id: string;
  analysis_id: string;
  project_id?: string;
  contact_id: string;
  contact?: { name: string; email: string; phone: string; slack_target?: string } | null;
  channel: 'email' | 'whatsapp' | 'slack';
  final_text: string;
  text_hash: string;
  status: 'approved' | 'cancelled' | 'link opened' | 'sent';
  delivery_detail?: string;
  approved_at: string;
  sent_at: string | null;
}

export interface GlossaryTerm {
  id: string;
  term: string;
  meaning: string;
  status: 'vague' | 'clear';
}

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type TicketPriority = 'pending' | 'none' | 'low' | 'medium' | 'high' | 'critical';

export interface SupportTicketType {
  value: string;
  label: string;
  default_priority: TicketPriority;
  description: string;
}

export interface SupportChatTurn {
  role: 'user' | 'assistant' | 'guardrail' | 'system';
  text: string;
  at?: string;
}

export interface SupportTicket {
  id: string;
  ticket_code: string;
  user_id: string;
  user_seq: number;
  user_email: string;
  user_name: string;
  ticket_type: string;
  ticket_type_label: string;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  description: string;
  chat_transcript: SupportChatTurn[];
  admin_response: string;
  resolved_by: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface SupportMeta {
  ticket_types: SupportTicketType[];
  priorities: TicketPriority[];
  statuses: TicketStatus[];
  guardrail_notice: string;
}
