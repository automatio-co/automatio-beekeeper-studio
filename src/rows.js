// SPDX-License-Identifier: MIT
// What the menu of Beekeeper Studio hands over, as text for the question.

export const LONGEST_GOAL = 25000;
const LONGEST_CELL = 2000;

const cell = (value) => {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (text.length > LONGEST_CELL) text = `${text.slice(0, LONGEST_CELL)}...`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const line = (values) => values.map(cell).join(',');
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The rows as CSV, as many as fit in `room` characters. */
export const toCsv = (columns, rows, room) => {
  const lines = [line(columns)];
  let length = lines[0].length;
  for (const row of rows) {
    const next = line(row);
    if (length + next.length + 1 > room) break;
    lines.push(next);
    length += next.length + 1;
  }
  return { text: lines.join('\n'), sent: lines.length - 1 };
};

const isTable = (value) => Array.isArray(value) && value.every(Array.isArray);

/**
 * { kind: 'rows', columns, rows, truncated } | { kind: 'query', text } | null
 */
export const readContext = (context) => {
  const params = context?.params;
  if (!params) return null;
  if (typeof params.selectedText === 'string' || typeof params.text === 'string') {
    const text = params.selectedText || params.selectedQuery || params.text || '';
    return text.trim() ? { kind: 'query', text: text.trim() } : null;
  }
  const { target, activeRange } = params;
  // A row header hands over the whole row in its target; several selected rows are in the active range.
  if (target?.type === 'row' && !(activeRange?.rows?.length > 1)) {
    return { kind: 'rows', columns: target.columns, rows: [target.value], truncated: false };
  }
  const range = activeRange && isTable(activeRange.value) ? activeRange : target;
  if (!range || !isTable(range.value) || !range.value.length) return null;
  return { kind: 'rows', columns: range.columns, rows: range.value, truncated: Boolean(params.truncated) };
};

/** What the person sees above the question. */
export const describe = (source, sent) => {
  if (!source) return '';
  if (source.kind === 'query') return 'The query is sent with your question.';
  const all = source.rows.length;
  const what = `${count(all, 'row')} with ${count(source.columns.length, 'column')}`;
  if (sent === 0) return `${what}: too large to send. Select fewer columns.`;
  if (sent < all) return `The first ${sent} of ${what} are sent with your question. The rest does not fit.`;
  return `${what} ${all === 1 ? 'is' : 'are'} sent with your question${source.truncated ? ' (the query has more)' : ''}.`;
};

/** The whole text that is sent. */
export const buildGoal = (question, source) => {
  const asked = question.trim();
  if (!source) return { goal: asked, data: '', sent: 0 };
  const head =
    source.kind === 'query' ? '\n\nThe SQL query I mean:\n\n' : '\n\nThe rows I mean, from my database, as CSV:\n\n';
  const room = LONGEST_GOAL - asked.length - head.length;
  const part =
    source.kind === 'query'
      ? { text: source.text.slice(0, Math.max(0, room)), sent: 0 }
      : toCsv(source.columns, source.rows, room);
  return { goal: `${asked}${head}${part.text}`, data: part.text, sent: part.sent };
};
