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
  const sourceQuestions = checked.length ? checked : rows.filter((r) => r.text.trim()).slice(0, 6);
  const groups = (['P1', 'P2', 'P3'] as Priority[])
    .map((p) => ({ p, items: sourceQuestions.filter((r) => r.priority === p).slice(0, QUESTION_CAPS[p]) }))
    .filter((g) => g.items.length);

  const confirmed = (analysis?.items || [])
    .filter((i) => i.status === 'CONFIRMED' && i.statement.trim())
    .slice(0, 6);
  const cleanTitle = title || 'your project';
  const lines: string[] = [];

  if (channel === 'email') {
    lines.push(`Subject: Requirements Review & Quick Questions — ${cleanTitle}`);
    lines.push('');
  }

  lines.push(`Hi ${contactName || 'there'},`);
  lines.push('');

  if (channel === 'email') {
    lines.push(
      `Thank you for sharing the requirements for ${cleanTitle}. Below is a quick summary of what we have confirmed so far and the remaining details needed before sharing our quote and timeline.`
    );
  } else {
    lines.push(`Thanks for sharing your requirements for ${cleanTitle}!`);
  }

  if (confirmed.length) {
    lines.push('');
    lines.push(channel === 'email' ? 'Confirmed Requirements:' : '*Confirmed Requirements:*');
    confirmed.forEach((item) => lines.push(`- ${item.statement.replace(/\.+$/, '')}`));
  }

  if (groups.length) {
    lines.push('');
    lines.push(
      channel === 'email'
        ? 'Questions to Finalize Quote & Scope:'
        : 'Quick questions before we finalize the quote:'
    );
    for (const g of groups) {
      lines.push(channel === 'email' ? `${g.p} — ${PRIORITY_LABEL[g.p]}:` : `*${g.p} — ${PRIORITY_LABEL[g.p]}:*`);
      g.items.forEach((r, i) => lines.push(`${i + 1}. ${r.text}`));
      lines.push('');
    }
  } else if (!confirmed.length) {
    lines.push('');
    lines.push('Could you share a few more details on scope, timeline, and deliverables so we can prepare a quote?');
    lines.push('');
  }

  if (channel === 'email') {
    lines.push('Please reply with your confirmation or any edits to the requirements above.');
    lines.push('');
    lines.push('Best regards,');
  } else {
    lines.push('Once you confirm these, I can share the quote and timeline right away!');
  }

  return lines.join('\n').trim();
}
