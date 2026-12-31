import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LONGEST_GOAL, buildGoal, describe, readContext, toCsv } from '../src/rows.js';

const range = { rows: [1, 2], columns: ['id', 'name'], value: [[1, 'Ada'], [2, 'Bo']] };

test('a selection from a cell, a column header or the corner', () => {
  for (const target of [
    { type: 'cell', row: 1, column: 'name', value: 'Ada' },
    { type: 'column', rows: [1, 2], column: 'name', value: range.value },
    { type: 'corner', ...range },
  ]) {
    assert.deepEqual(readContext({ command: 'x', params: { target, activeRange: range } }), {
      kind: 'rows',
      columns: ['id', 'name'],
      rows: range.value,
      truncated: false,
    });
  }
});

test('a row header hands over the whole row, or the selected rows', () => {
  const target = { type: 'row', row: 1, columns: ['id', 'name', 'city'], value: [1, 'Ada', 'Tallinn'] };
  assert.deepEqual(readContext({ params: { target, activeRange: { rows: [1], columns: ['id'], value: [[1]] } } }).rows, [
    [1, 'Ada', 'Tallinn'],
  ]);
  assert.deepEqual(readContext({ params: { target, activeRange: range } }).rows, range.value);
});

test('the query editor: the selected text, the statement under the cursor, or all of it', () => {
  const all = { text: 'select 1; select 2', selectedText: '', selectedQuery: '' };
  assert.equal(readContext({ params: all }).text, 'select 1; select 2');
  assert.equal(readContext({ params: { ...all, selectedQuery: 'select 2' } }).text, 'select 2');
  assert.equal(readContext({ params: { ...all, selectedText: '1' } }).text, '1');
  assert.equal(readContext({ params: { text: ' ', selectedText: '', selectedQuery: '' } }), null);
});

test('the menu bar and an empty result hand over nothing', () => {
  assert.equal(readContext({ command: 'ask' }), null);
  assert.equal(readContext({ params: { source: 'result', target: { type: 'corner', rows: [], columns: [], value: [] } } }), null);
});

test('CSV: quotes, line ends, empty values, JSON', () => {
  assert.equal(
    toCsv(['a', 'b,c'], [['x "y"', null], ['two\nlines', { k: 1 }], [0, false]], 1000).text,
    'a,"b,c"\n"x ""y""",\n"two\nlines","{""k"":1}"\n0,false',
  );
});

test('rows that do not fit are left out whole, and it is said', () => {
  const rows = Array.from({ length: 5000 }, (_, i) => [i, 'some company name']);
  const source = { kind: 'rows', columns: ['id', 'name'], rows, truncated: false };
  const { goal, data, sent } = buildGoal('Which of these are in Estonia?', source);
  assert.ok(goal.length <= LONGEST_GOAL && goal.length > LONGEST_GOAL - 40);
  assert.equal(data.split('\n').length, sent + 1);
  assert.equal(data.split('\n').at(-1), `${sent - 1},some company name`);
  assert.equal(describe(source, sent), `The first ${sent} of 5000 rows with 2 columns are sent with your question. The rest does not fit.`);
});

test('what is said above the question', () => {
  const one = { kind: 'rows', columns: ['id'], rows: [[1]], truncated: false };
  assert.equal(describe(one, 1), '1 row with 1 column is sent with your question.');
  assert.equal(describe({ ...one, rows: [[1], [2]], truncated: true }, 2), '2 rows with 1 column are sent with your question (the query has more).');
  assert.equal(describe({ kind: 'query', text: 'x' }, 0), 'The query is sent with your question.');
  assert.equal(describe(null, 0), '');
});

test('a question alone is sent as it is', () => {
  assert.equal(buildGoal('  Who runs example.com? ', null).goal, 'Who runs example.com?');
});
