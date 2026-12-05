import type { Analysis } from './types';

export interface ExpectedEval {
  confirmed_quotes: string[];
  unclear_quotes: string[];
  missing_topics: string[];
}

export interface EvalRequestEntry {
  id: string;
  text: string;
  expected: ExpectedEval;
}

export function normQuote(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function quoteMatches(returned: string | null | undefined, expectedEntry: string): boolean {
  const a = normQuote(returned);
  const b = normQuote(expectedEntry);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

const STOPWORDS = new Set([
  'and', 'or', 'of', 'the', 'a', 'an', 'to', 'for', 'in', 'on', 'with', 'not', 'is', 'are', 'be',
]);

function topicWords(topic: string): string[] {
  return normQuote(topic)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

function topicFound(topic: string, missingItems: Analysis['items']): boolean {
  const words = topicWords(topic);
  if (!words.length) return false;
  return (missingItems || []).some((item) => {
    const bag = new Set(
      normQuote(`${item.unsettled_decision || ''} ${item.statement || ''}`)
        .split(/[^a-z0-9]+/)
        .filter(Boolean)
    );
    return words.every((word) => bag.has(word));
  });
}

function ratio(matched: number, total: number, returnedCount: number): number {
  if (total === 0) return returnedCount === 0 ? 1 : 0;
  return matched / total;
}

export function scoreRequest(analysis: Analysis, expected: ExpectedEval) {
  const items = analysis?.items || [];
  const confirmed = items.filter((i) => i.status === 'CONFIRMED');
  const unclear = items.filter((i) => i.status === 'UNCLEAR');
  const missing = items.filter((i) => i.status === 'MISSING');

  const expConfirmed = expected?.confirmed_quotes || [];
  const expUnclear = expected?.unclear_quotes || [];
  const expMissing = expected?.missing_topics || [];

  const confirmedMatched = confirmed.filter((item) =>
    expConfirmed.some((entry) => quoteMatches(item.quote, entry))
  );
  const expectedMatched = expConfirmed.filter((entry) =>
    confirmed.some((item) => quoteMatches(item.quote, entry))
  );
  const precision =
    confirmed.length === 0
      ? expConfirmed.length === 0
        ? 1
        : 0
      : confirmedMatched.length / confirmed.length;
  const recall = ratio(expectedMatched.length, expConfirmed.length, confirmed.length);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  const unclearMatched = expUnclear.filter((entry) =>
    unclear.some((item) => quoteMatches(item.quote, entry) || quoteMatches(item.vague_term, entry))
  );
  const unclearRecall = ratio(unclearMatched.length, expUnclear.length, unclear.length);

  const missingMatched = expMissing.filter((topic) => topicFound(topic, missing));
  const missingRecall = ratio(missingMatched.length, expMissing.length, missing.length);

  return {
    precision,
    recall,
    f1,
    unclearRecall,
    missingRecall,
    unverified: confirmed.filter((item) => !item.quote_verified).length,
    counts: { confirmed: confirmed.length, unclear: unclear.length, missing: missing.length },
    agreement: (f1 + unclearRecall) / 2,
  };
}

export function validateEvalFile(raw: Record<string, unknown>): {
  requests: EvalRequestEntry[];
  errors: string[];
} {
  const errors: string[] = [];
  const list = raw && Array.isArray(raw.requests) ? (raw.requests as Record<string, unknown>[]) : null;
  if (!list) errors.push('the file must be an object with a "requests" array');
  const requests: EvalRequestEntry[] = [];

  (list || []).forEach((entry, index) => {
    const at = `request ${index + 1}`;
    if (!entry || typeof entry !== 'object') {
      errors.push(`${at}: must be an object`);
      return;
    }
    if (typeof entry.id !== 'string' || !entry.id.trim()) errors.push(`${at}: "id" must be a non-empty string`);
    if (typeof entry.text !== 'string' || entry.text.trim().length < 3)
      errors.push(`${at}: "text" must be a non-empty string`);
    if (typeof entry.text === 'string' && entry.text.length > 20000)
      errors.push(`${at}: "text" exceeds 20000 characters`);

    const exp = entry.expected as Record<string, unknown> | undefined;
    if (!exp || typeof exp !== 'object') {
      errors.push(`${at}: "expected" must be an object with confirmed_quotes, unclear_quotes and missing_topics`);
      return;
    }
    for (const key of ['confirmed_quotes', 'unclear_quotes', 'missing_topics'] as const) {
      const value = exp[key];
      if (!Array.isArray(value)) {
        errors.push(`${at}: "expected.${key}" must be an array`);
        continue;
      }
      value.forEach((item, i) => {
        if (typeof item !== 'string' || !item.trim())
          errors.push(`${at}: "expected.${key}[${i}]" must be a non-empty string`);
      });
    }
    requests.push({
      id: typeof entry.id === 'string' ? entry.id.trim() : `request_${index + 1}`,
      text: typeof entry.text === 'string' ? entry.text : '',
      expected: {
        confirmed_quotes: Array.isArray(exp.confirmed_quotes) ? (exp.confirmed_quotes as string[]) : [],
        unclear_quotes: Array.isArray(exp.unclear_quotes) ? (exp.unclear_quotes as string[]) : [],
        missing_topics: Array.isArray(exp.missing_topics) ? (exp.missing_topics as string[]) : [],
      },
    });
  });

  return { requests, errors };
}
