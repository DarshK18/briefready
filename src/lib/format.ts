import type {
  Analysis,
  AnalysisItem,
  DecisionChecklistItem,
  DraftState,
  Priority,
  QuestionRow,
  Status,
  StructuredBriefFields,
} from './types';

export const PRIORITY_LABEL: Record<Priority, string> = {
  P1: 'High',
  P2: 'Medium',
  P3: 'Low',
};

export const STATUS_DISPLAY_LABEL: Record<Status, string> = {
  CONFIRMED: 'Confirmed',
  UNCLEAR: 'Unclear',
  MISSING: 'Missing',
  MANUAL_CHECK: 'Needs manual check',
};

export const CHECKLIST_POINTS: { key: keyof Omit<StructuredBriefFields, 'deliverable' | 'additional_notes'>; label: string }[] = [
  { key: 'pages', label: 'Pages / Screens' },
  { key: 'features', label: 'Features' },
  { key: 'content_assets', label: 'Content & Assets' },
  { key: 'responsibilities', label: 'Responsibilities' },
  { key: 'deadline', label: 'Deadline' },
  { key: 'budget', label: 'Budget' },
  { key: 'hosting', label: 'Hosting & Domain' },
  { key: 'definition_of_done', label: 'Definition of Done' },
];

export const STRUCTURED_BRIEF_FIELDS: { key: keyof StructuredBriefFields; label: string; openable?: boolean; multiline?: boolean }[] = [
  { key: 'deliverable', label: 'Deliverable', openable: true },
  { key: 'pages', label: 'Pages / Screens', openable: true },
  { key: 'features', label: 'Features', openable: true },
  { key: 'content_assets', label: 'Content & Assets', openable: true },
  { key: 'responsibilities', label: 'Responsibilities', openable: true },
  { key: 'deadline', label: 'Deadline', openable: true },
  { key: 'budget', label: 'Budget', openable: true },
  { key: 'hosting', label: 'Hosting & Domain', openable: true },
  { key: 'definition_of_done', label: 'Definition of Done', openable: true },
  { key: 'additional_notes', label: 'Additional Notes', openable: false, multiline: true },
];

export interface DecisionAreaCoverage {
  key: string;
  label: string;
  status: 'settled' | 'open';
  openCount: number;
  searchHint: string;
}

const COVERAGE_AREAS: { key: string; label: string; slugs: string[]; keywordRe: RegExp; searchHint: string }[] = [
  { key: 'deliverable', label: 'Deliverable', slugs: ['deliverable'], keywordRe: /\b(?:deliverable|website|platform|out\s+of\s+scope)\b/i, searchHint: 'deliverable' },
  { key: 'scope', label: 'Pages & scope', slugs: ['pages', 'features'], keywordRe: /\b(?:pages?|screens?|features?|workflow|upload|cart|store|catalog|admin\s+panel|loyalty)\b/i, searchHint: 'pages' },
  { key: 'deadline', label: 'Deadline', slugs: ['deadline'], keywordRe: /\b(?:deadline|launch|timeline|date|calendar|milestone|quickly|asap|jaldi|kal)\b/i, searchHint: 'deadline' },
  { key: 'budget', label: 'Budget', slugs: ['budget'], keywordRe: /\b(?:budget|inr|lakh|crore|\$|pricing|cost|milestone|approver)\b/i, searchHint: 'budget' },
  { key: 'platform', label: 'Platform & gateway', slugs: ['hosting'], keywordRe: /\b(?:platform|stack|cms|wordpress|shopify|razorpay|cashfree|payment\s+gateway|framework)\b/i, searchHint: 'platform' },
  { key: 'audience', label: 'Audience & scale', slugs: ['responsibilities'], keywordRe: /\b(?:audience|traffic|volume|daily\s+orders?|hindi|english|languages?|scale|users?)\b/i, searchHint: 'volume' },
  { key: 'content', label: 'Content & assets', slugs: ['content_assets', 'responsibilities'], keywordRe: /\b(?:photos?|images?|copy|copywriting|content|assets?|banners?)\b/i, searchHint: 'content' },
  { key: 'design', label: 'Design direction', slugs: ['deliverable', 'pages'], keywordRe: /\b(?:design|brand|colours?|colors?|logo|figma|mockup|modern|clean|reference)\b/i, searchHint: 'design' },
  { key: 'dod', label: 'Definition of done', slugs: ['definition_of_done'], keywordRe: /\b(?:definition\s+of\s+done|testing|uat|qa|acceptance|seconds?\s+on|4g)\b/i, searchHint: 'definition' },
  { key: 'revisions', label: 'Revisions', slugs: ['definition_of_done'], keywordRe: /\b(?:revisions?|rounds?\s+of)\b/i, searchHint: 'revision' },
  { key: 'hosting', label: 'Hosting & domain', slugs: ['hosting'], keywordRe: /\b(?:host|hosting|domain|aws|cloud|ssl|deploy|maintenance)\b/i, searchHint: 'hosting' },
  { key: 'payment_terms', label: 'Payment terms', slugs: ['budget', 'features'], keywordRe: /\b(?:payment|upi|cod|advance|milestone|gst|invoicing|refund|cancellation)\b/i, searchHint: 'payment' },
];

export function deriveDecisionAreaCoverage(analysis: Analysis): DecisionAreaCoverage[] {
  const items = analysis.items || [];
  const areas: DecisionAreaCoverage[] = [];
  for (const area of COVERAGE_AREAS) {
    const matched = items.filter((item) => {
      const slug = inferItemCategorySlug(item);
      const blob = `${item.statement} ${item.quote || ''} ${item.unsettled_decision || ''}`;
      if (area.key === 'platform') return area.keywordRe.test(blob);
      if (area.key === 'design') return area.keywordRe.test(blob);
      if (area.key === 'revisions') return area.keywordRe.test(blob);
      if (area.key === 'payment_terms') return area.keywordRe.test(blob);
      if (area.key === 'audience') return area.keywordRe.test(blob) || item.dimension === 'Target Audience & Scale';
      if (area.key === 'content') return slug === 'content_assets' || area.keywordRe.test(blob);
      if (area.key === 'hosting') return /\b(?:host|hosting|domain|aws|cloud|ssl|deploy)\b/i.test(blob);
      return area.slugs.includes(slug);
    });
    if (!matched.length) continue;
    const openCount = matched.filter((m) => m.status !== 'CONFIRMED').length;
    areas.push({
      key: area.key,
      label: area.label,
      status: openCount > 0 ? 'open' : 'settled',
      openCount,
      searchHint: area.searchHint,
    });
  }
  return areas;
}

export function inferItemCategorySlug(item: Partial<AnalysisItem>): string {
  // Inspect actual statement/quote/decision text FIRST so composite dimension titles
  // like "Deliverables & Pages", "Content & Assets Ownership", or "Budget & Timeline" don't skew classification.
  const blob = `${item.statement || ''} ${item.quote || ''} ${item.unsettled_decision || ''} ${item.vague_term || ''}`.toLowerCase();
  if (/\b(?:pages?|screens?|views?|sitemap|sections?)\b/.test(blob)) return 'pages';
  if (/\b(?:budget|inr|rs\.?|lakh|lac|crore|\$|€|£|pricing\s+limit|cost\s+ceiling|payment\s+schedule|milestones?|approver)\b/.test(blob)) return 'budget';
  if (/\b(?:deadline|launch\s+date|go[- ]live|timeline|calendar\s+date|weeks?|months?|asap|jaldi|kal|quickly|urgency)\b/.test(blob)) return 'deadline';
  if (/\b(?:host|hosting|domain|aws|gcp|azure|vercel|netlify|railway|server|cloudflare|wordpress|shopify|platform|payment\s+gateway)\b/.test(blob)) return 'hosting';
  if (/\b(?:definition\s+of\s+done|revisions?|uat|acceptance|testing|qa|sign[- ]off|post[- ]launch\s+support|under\s+\d+\s+seconds?)\b/.test(blob)) return 'definition_of_done';
  if (/\b(?:mainten|responsibilit|client\s+task|ongoing\s+support|administer|order\s+volume|traffic|daily\s+orders?|hindi)\b/.test(blob) || item.kind === 'client_task') return 'responsibilities';
  if (/\b(?:images?|photos?|pictures?|banners?|copy|copywriting|descriptions?|logo|content|assets)\b/.test(blob) || item.kind === 'client_content') return 'content_assets';
  if (/\b(?:out\s+of\s+scope|design\s+direction|brand\s+colou?rs?|reference\s+websites?|website|application|portal|store|deliverable)\b/.test(blob) && !/\b(?:upi|razorpay|stripe|login|upload|booking|cod|payment|catalog|refund)\b/.test(blob)) return 'deliverable';
  if (/\b(?:features?|workflows?|upi|razorpay|stripe|payment|login|upload|booking|loyalty|cod|notification|search|filter|dashboard|admin\s+panel|accounts?|catalog|delivery|refund|cancellation)\b/.test(blob) || item.kind === 'feature') return 'features';
  const dimLow = (item.dimension || '').toLowerCase();
  if (dimLow.includes('deliverable')) return 'deliverable';
  if (dimLow.includes('feature')) return 'features';
  if (dimLow.includes('content')) return 'content_assets';
  if (dimLow.includes('budget')) return 'budget';
  if (dimLow.includes('technical') || dimLow.includes('host')) return 'hosting';
  if (dimLow.includes('done')) return 'definition_of_done';
  if (dimLow.includes('audience')) return 'responsibilities';
  return 'features';
}

export function deriveDecisionChecklist(analysis: Analysis): DecisionChecklistItem[] {
  const existingMap = new Map<string, Status>(
    (analysis.draft?.decisionChecklist || []).map((c) => [c.key, c.status])
  );
  const items = analysis.items || [];

  return CHECKLIST_POINTS.map((pt) => {
    const matching = items.filter((it) => {
      const slug = inferItemCategorySlug(it);
      if (pt.key === 'pages') return slug === 'pages' || (slug === 'deliverable' && /\b(?:pages?|screens?|layout|sections?|modern|simple)\b/i.test(`${it.statement} ${it.quote || ''}`));
      return slug === pt.key;
    });

    if (existingMap.has(pt.key)) {
      return { key: pt.key, label: pt.label, status: existingMap.get(pt.key)! };
    }

    let status: Status = 'MISSING';
    if (matching.length > 0) {
      if (matching.some((m) => m.status === 'MANUAL_CHECK')) status = 'MANUAL_CHECK';
      else if (matching.some((m) => m.status === 'UNCLEAR')) status = 'UNCLEAR';
      else if (matching.some((m) => m.status === 'CONFIRMED') && matching.some((m) => m.status === 'MISSING')) status = 'UNCLEAR';
      else if (matching.some((m) => m.status === 'CONFIRMED')) status = 'CONFIRMED';
      else status = 'MISSING';
    }
    return { key: pt.key, label: pt.label, status };
  });
}

export function deriveStructuredBrief(analysis: Analysis): StructuredBriefFields {
  const saved = analysis.draft?.structuredBrief;
  const items = analysis.items || [];

  const collectFor = (slugs: string[]): string => {
    const matched = items.filter(
      (it) =>
        it.status === 'CONFIRMED' &&
        slugs.includes(inferItemCategorySlug(it))
    );
    if (!matched.length) return UNRESOLVED;
    const parts = Array.from(
      new Set(
        matched.map((it) => (it.quote && it.quote_verified ? it.quote : it.statement).trim().replace(/\s+/g, ' '))
      )
    );
    return parts.join('; ');
  };

  const defaults: StructuredBriefFields = {
    deliverable: collectFor(['deliverable']),
    pages: collectFor(['pages']),
    features: collectFor(['features']),
    content_assets: collectFor(['content_assets']),
    responsibilities: collectFor(['responsibilities']),
    deadline: collectFor(['deadline']),
    budget: collectFor(['budget']),
    hosting: collectFor(['hosting']),
    definition_of_done: collectFor(['definition_of_done']),
    additional_notes: '',
  };

  if (!saved) return defaults;
  return { ...defaults, ...saved };
}

const UNRESOLVED = 'To be confirmed';

let counter = 0;
function localId(prefix: string) {
  counter += 1;
  return `${prefix}_${Date.now().toString(36)}_${counter}`;
}

function asLabel(text: string) {
  return text.replace(/\s+/g, ' ').trim().replace(/[.:;]+$/, '');
}

export function buildDraft(analysis: Analysis): DraftState {
  if (analysis.draft && Array.isArray(analysis.draft.sections)) {
    return {
      ...analysis.draft,
      decisionChecklist: analysis.draft.decisionChecklist?.length
        ? analysis.draft.decisionChecklist
        : deriveDecisionChecklist(analysis),
      structuredBrief: analysis.draft.structuredBrief || deriveStructuredBrief(analysis),
    };
  }

  const dims = analysis.dimensions.length
    ? analysis.dimensions
    : Array.from(new Set(analysis.items.map((i) => i.dimension)));

  const sections = dims.map((name) => ({
    name,
    fields: analysis.items
      .filter((i) => i.dimension === name)
      .map((item) => {
        if (item.status === 'CONFIRMED') {
          return {
            id: item.id,
            label: asLabel(item.statement),
            value: item.quote || UNRESOLVED,
            resolved: true,
          };
        }
        if (item.status === 'UNCLEAR') {
          return { id: item.id, label: asLabel(item.statement), value: UNRESOLVED, resolved: false };
        }
        return {
          id: item.id,
          label: asLabel(item.unsettled_decision || item.statement),
          value: UNRESOLVED,
          resolved: false,
        };
      }),
  }));

  const firstDimension = dims[0];
  const checklist = analysis.items
    .filter((i) => i.status === 'CONFIRMED' && (i.dimension === firstDimension || i.kind === 'feature'))
    .map((i) => ({ id: `check_${i.id}`, text: asLabel(i.statement), done: false }));

  return {
    title: analysis.title,
    channel: analysis.channel,
    sections,
    checklist,
    decisionChecklist: deriveDecisionChecklist(analysis),
    structuredBrief: deriveStructuredBrief(analysis),
  };
}

export function buildQuestionRows(analysis: Analysis): QuestionRow[] {
  const rawQuestions = analysis.questions || [];
  if (rawQuestions.length && 'done' in rawQuestions[0]) {
    return rawQuestions as unknown as QuestionRow[];
  }
  const findItem = (itemId: string) => analysis.items.find((item) => item.id === itemId);
  const rank = (itemId: string) => srsRank(findItem(itemId)?.srs_section);
  const rows: QuestionRow[] = [];
  for (const priority of ['P1', 'P2', 'P3'] as Priority[]) {
    const group = rawQuestions
      .filter((q) => q.priority === priority)
      .sort((a, b) => rank(a.item_id) - rank(b.item_id));
    group.forEach((q, index) => {
      const linked = findItem(q.item_id);
      const category = q.category || (linked ? inferItemCategorySlug(linked) : 'scope');
      rows.push({
        id: `row_${rows.length}_${index}_${q.id}`,
        priority,
        text: q.text,
        done: false,
        category,
      });
    });
  }
  return rows.map((row, index) => ({ ...row, done: index < 5 }));
}

export const QUESTION_CAPS: Record<Priority, number> = { P1: 8, P2: 10, P3: 8 };

export const SRS_RANK: Record<string, number> = {
  Scope: 0,
  Functional: 1,
  'External Interfaces': 2,
  'Non-functional': 2,
  'Overall Description': 3,
  Other: 4,
};

export function srsRank(section?: string): number {
  return SRS_RANK[section ?? ''] ?? 4;
}

export function completenessLabel(ready: number | '-'): 'High' | 'Medium' | 'Low' {
  if (typeof ready !== 'number') return 'Low';
  if (ready >= 70) return 'High';
  if (ready >= 40) return 'Medium';
  return 'Low';
}

export function profileLine(profile?: Analysis['profile']): string {
  if (!profile) return '';
  return `Analyst reading (not from the client): ${[profile.project_type, profile.domain, profile.size]
    .filter(Boolean)
    .join(', ')}`;
}

export function briefToMarkdown(
  draft: DraftState,
  ready: number | '-'
): string {
  const lines: string[] = [];
  lines.push(`# ${draft.title || 'Client request'}`);
  lines.push('');
  lines.push(`**Channel:** ${draft.channel}`);
  lines.push(`**Readiness:** ${typeof ready === 'number' ? `${ready}% ready to quote` : 'not assessed'}`);
  lines.push('');

  if (draft.structuredBrief) {
    lines.push('## Editable Draft Brief');
    for (const def of STRUCTURED_BRIEF_FIELDS) {
      const val = (draft.structuredBrief[def.key] || '').trim();
      if (def.key === 'additional_notes' && !val) continue;
      lines.push(`- **${def.label}:** ${val || UNRESOLVED}`);
    }
    lines.push('');
  }

  for (const section of draft.sections) {
    const confirmed = section.fields.filter((field) => field.resolved && field.value.trim());
    const open = section.fields.filter((field) => !field.resolved);
    if (!confirmed.length && !open.length) continue;
    lines.push(`## ${section.name}`);
    if (confirmed.length) {
      lines.push('');
      lines.push('**Confirmed requirements (client\u2019s exact words)**');
      for (const field of confirmed) lines.push(`- ${field.label}: "${field.value}"`);
    }
    if (open.length) {
      lines.push('');
      lines.push('**To be confirmed**');
      for (const field of open) lines.push(`- ${field.label || 'Open item'}: ${field.value || UNRESOLVED}`);
    }
    lines.push('');
  }

  if (draft.checklist.length) {
    lines.push('## Deliverables checklist');
    for (const row of draft.checklist) lines.push(`- [${row.done ? 'x' : ' '}] ${row.text || 'item'}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function briefToText(
  draft: DraftState,
  ready: number | '-'
): string {
  const lines: string[] = [];
  lines.push((draft.title || 'Client request').toUpperCase());
  lines.push(`Channel: ${draft.channel}`);
  lines.push(`Readiness: ${typeof ready === 'number' ? `${ready}% ready to quote` : 'not assessed'}`);
  lines.push('');

  if (draft.structuredBrief) {
    lines.push('EDITABLE DRAFT BRIEF');
    for (const def of STRUCTURED_BRIEF_FIELDS) {
      const val = (draft.structuredBrief[def.key] || '').trim();
      if (def.key === 'additional_notes' && !val) continue;
      lines.push(`  - ${def.label}: ${val || UNRESOLVED}`);
    }
    lines.push('');
  }

  for (const section of draft.sections) {
    const confirmed = section.fields.filter((field) => field.resolved && field.value.trim());
    const open = section.fields.filter((field) => !field.resolved);
    if (!confirmed.length && !open.length) continue;
    lines.push(section.name.toUpperCase());
    if (confirmed.length) {
      lines.push('  Confirmed:');
      for (const field of confirmed) lines.push(`  - ${field.label}: "${field.value}"`);
    }
    if (open.length) {
      lines.push('  To be confirmed:');
      for (const field of open) lines.push(`  - ${field.label || 'Open item'}: ${field.value || UNRESOLVED}`);
    }
    lines.push('');
  }

  if (draft.checklist.length) {
    lines.push('DELIVERABLES CHECKLIST');
    for (const row of draft.checklist) lines.push(`  [${row.done ? 'x' : ' '}] ${row.text || 'item'}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function questionsToText(
  rows: QuestionRow[],
  format: 'concise' | 'structured' | 'email',
  title: string
): string {
  const open = rows.filter((r) => r.done && r.text.trim());
  const groups = (['P1', 'P2', 'P3'] as Priority[])
    .map((p) => ({ p, items: open.filter((r) => r.priority === p).slice(0, QUESTION_CAPS[p]) }))
    .filter((g) => g.items.length);

  if (!open.length) {
    return 'No questions selected — tick the ones you want to send to the client.';
  }

  if (format === 'email') {
    const flat = groups.flatMap((g) => g.items);
    const out = [
      `Subject: Quick questions before we finalize the brief — ${title || 'client request'}`,
      '',
      'Thanks for the details. Before I start, I need a few answers so we both expect the same result:',
      '',
      ...flat.map((row, i) => `${i + 1}. ${row.text}`),
      '',
      'Once I have these I can send a firm brief and estimate.',
    ];
    return out.join('\n');
  }

  if (format === 'structured') {
    const out = [
      `Subject: Questions before we quote — ${title || 'client request'}`,
      '',
      'Hi,',
      '',
      'Thanks for your message. Before I send a proposal, could you confirm a few things?',
      '',
    ];
    for (const group of groups) {
      out.push(`${group.p} — ${PRIORITY_LABEL[group.p]}:`);
      group.items.forEach((row, i) => out.push(`${i + 1}. ${row.text}`));
      out.push('');
    }
    out.push('Once I have these, I will send the quote and timeline.', '', 'Thanks,', '');
    return out.join('\n');
  }

  const out = ['Hi! Thanks for your message. A few quick questions before I quote:', ''];
  for (const group of groups) {
    out.push(`*${group.p} — ${PRIORITY_LABEL[group.p]}*`);
    group.items.forEach((row, i) => out.push(`${i + 1}. ${row.text}`));
    out.push('');
  }
  return out.join('\n');
}

export function fullBriefAndQuestionsMarkdown(
  draft: DraftState,
  questions: QuestionRow[],
  ready: number | '-'
): string {
  const md = briefToMarkdown(draft, ready).trim();
  const active = questions.filter((q) => q.done && q.text.trim());
  const qLines = active.length
    ? active.map((q, idx) => `${idx + 1}. [${PRIORITY_LABEL[q.priority]}] ${q.text.trim()}`).join('\n')
    : '- None remaining';
  return `${md}\n\n## Prioritized Questions for the Client\n${qLines}\n`;
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* clipboard permission denied — fall through */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export { localId, UNRESOLVED };

export function draftOutreachMessage(
  contactName: string,
  rows: QuestionRow[],
  channel: 'email' | 'whatsapp' | 'slack',
  title: string,
  analysis?: Analysis
): string {
  const checked = rows.filter((r) => r.done && r.text.trim());
  const sourceQuestions = checked.length ? checked : rows.filter((r) => r.text.trim());
  const groups = (['P1', 'P2', 'P3'] as Priority[])
    .map((p) => ({ p, items: sourceQuestions.filter((r) => r.priority === p).slice(0, QUESTION_CAPS[p]) }))
    .filter((g) => g.items.length);

  const items = analysis?.items || [];
  const confirmed = items.filter((i) => i.status === 'CONFIRMED' && i.statement.trim());
  const unclear = items.filter((i) => i.status === 'UNCLEAR' && i.statement.trim());
  const missing = items.filter((i) => i.status === 'MISSING' && (i.unsettled_decision || i.statement).trim());

  const cleanTitle = title || 'your project';
  const isEmail = channel === 'email';
  const hdr = (t: string) => (isEmail ? `\n${t}` : `\n*${t}*`);
  const sub = (t: string) => (isEmail ? `${t}:` : `*${t}:*`);
  const lines: string[] = [];

  if (isEmail) {
    lines.push(`Subject: Detailed Requirements Review & Open Questions — ${cleanTitle}`);
    lines.push('');
  }

  lines.push(`Hi ${contactName || 'there'},`);
  lines.push('');

  const profileBits = [
    analysis?.profile?.project_type,
    analysis?.profile?.domain,
    analysis?.profile?.size ? `${analysis.profile.size} scope` : '',
  ].filter(Boolean);
  const readyStr = typeof analysis?.ready === 'number' ? `${analysis.ready}%` : 'pending confirmation';

  lines.push(
    `Thank you for sharing the requirements for ${cleanTitle}${profileBits.length ? ` (${profileBits.join(', ')})` : ''}. ` +
      `Current quote readiness is ${readyStr}. Below is the detailed summary of confirmed items, clarifications needed, missing decisions, and open questions.`
  );

  if (confirmed.length) {
    lines.push(hdr(`1. Confirmed Requirements & Deliverables (${confirmed.length})`));
    const dims = Array.from(new Set(confirmed.map((c) => c.dimension || 'General')));
    for (const dim of dims) {
      lines.push(sub(`  ${dim}`));
      confirmed
        .filter((c) => (c.dimension || 'General') === dim)
        .forEach((item) => {
          const stmt = item.statement.trim().replace(/\.+$/, '');
          const quote = (item.quote || '').trim();
          lines.push(
            quote && quote.toLowerCase() !== stmt.toLowerCase()
              ? `  - ${stmt} (Client wording: "${quote}")`
              : `  - ${stmt}`
          );
        });
    }
  }

  if (unclear.length) {
    lines.push(hdr(`2. Points Needing Clarification (${unclear.length})`));
    unclear.forEach((item) => {
      const stmt = item.statement.trim().replace(/\.+$/, '');
      const quote = (item.quote || '').trim();
      const note = (item.dev_note || '').trim();
      lines.push(`  - ${stmt}${quote ? ` — "${quote}"` : ''}${note ? ` | Note: ${note}` : ''}`);
    });
  }

  if (missing.length) {
    lines.push(hdr(`3. Missing Scope Decisions — To Be Confirmed (${missing.length})`));
    missing.forEach((item) => {
      const issue = (item.unsettled_decision || item.statement).trim().replace(/\.+$/, '');
      const note = (item.dev_note || '').trim();
      lines.push(`  - ${issue}${note ? ` | Why needed: ${note}` : ''}`);
    });
  }

  if (groups.length) {
    lines.push(hdr('4. Prioritized Questions to Finalize Estimate & Timeline'));
    for (const g of groups) {
      lines.push(sub(`  ${g.p} — ${PRIORITY_LABEL[g.p]}`));
      g.items.forEach((r, i) => lines.push(`  ${i + 1}. ${r.text}`));
    }
  }

  lines.push('');
  lines.push(isEmail ? 'Next Steps:' : '*Next Steps:*');
  lines.push(
    isEmail
      ? 'Please reply inline with your confirmations or edits for the unclear/missing items above. Once confirmed, we will share the finalized proposal, milestone schedule, and estimate.'
      : 'Please reply directly here with answers or corrections to the open items above. Once confirmed, I will share the finalized estimate and timeline right away.'
  );
  if (isEmail) {
    lines.push('');
    lines.push('Best regards,');
  }

  return lines.join('\n').trim();
}
