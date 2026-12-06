import type { Analysis, DraftState, Priority, QuestionRow } from './types';

export const PRIORITY_LABEL: Record<Priority, string> = {
  P1: 'before quoting',
  P2: 'scope clarity',
  P3: 'logistics',
};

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
    return analysis.draft;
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

  return { title: analysis.title, channel: analysis.channel, sections, checklist };
}

export function buildQuestionRows(analysis: Analysis): QuestionRow[] {
  const rawQuestions = analysis.questions || [];
  if (rawQuestions.length && 'done' in rawQuestions[0]) {
    return rawQuestions as unknown as QuestionRow[];
  }
  const rank = (itemId: string) =>
    srsRank(analysis.items.find((item) => item.id === itemId)?.srs_section);
  const rows: QuestionRow[] = [];
  for (const priority of ['P1', 'P2', 'P3'] as Priority[]) {
    const group = rawQuestions
      .filter((q) => q.priority === priority)
      .sort((a, b) => rank(a.item_id) - rank(b.item_id));
    group.forEach((q, index) => {
      rows.push({ id: `row_${rows.length}_${index}_${q.id}`, priority, text: q.text, done: false });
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
  format: 'concise' | 'structured',
  title: string
): string {
  const open = rows.filter((r) => r.done && r.text.trim());
  const groups = (['P1', 'P2', 'P3'] as Priority[])
    .map((p) => ({ p, items: open.filter((r) => r.priority === p).slice(0, QUESTION_CAPS[p]) }))
    .filter((g) => g.items.length);

  if (!open.length) {
    return 'No questions selected — tick the ones you want to send to the client.';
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
