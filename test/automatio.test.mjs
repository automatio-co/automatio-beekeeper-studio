import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { run } from '../src/automatio.js';

const real = globalThis.fetch;
afterEach(() => (globalThis.fetch = real));

/** Answers in turn; an answer is [status, body] or an Error. */
const answers = (list) => {
  const seen = [];
  globalThis.fetch = async (url, options) => {
    seen.push({ url: String(url), ...options });
    const next = list.shift();
    if (next instanceof Error) throw next;
    return new Response(typeof next[1] === 'string' ? next[1] : JSON.stringify(next[1]), { status: next[0] });
  };
  return seen;
};
const start = (more = {}) => run({ key: 'k', job: { id: 'beekeeper-1', goal: 'g' }, pause: async () => {}, ...more });

test('starts a job, follows it and gives back its result', async () => {
  const seen = answers([
    [202, { jobId: 'j', status: 'running' }],
    [200, { jobId: 'j', status: 'running' }],
    [200, { jobId: 'j', status: 'completed', result: 'done', creditsSpent: 12 }],
  ]);
  const kept = [];
  assert.deepEqual(await start({ onStart: (job) => kept.push(job.jobId) }), { text: 'done', credits: 12 });
  assert.deepEqual(kept, ['j']);
  assert.deepEqual(JSON.parse(seen[0].body), { goal: 'g', idempotencyKey: 'beekeeper-1' });
  assert.equal(seen[0].headers.Authorization, 'Bearer k');
  assert.equal(seen[2].url, 'https://automatio.ai/api/v1/agent/j');
  assert.equal(seen[2].method, 'GET');
});

test('a job that was started before is only followed', async () => {
  const seen = answers([[200, { jobId: 'j', status: 'completed', result: 'r' }]]);
  await start({ job: { id: 'x', goal: 'g', jobId: 'j' } });
  assert.deepEqual(seen.map((s) => s.method), ['GET']);
});

test('a refusal is told with what to do about it, once', async () => {
  const seen = answers([[402, { error: 'Not enough credits', remedy: { action: 'Buy credits.' } }]]);
  await assert.rejects(start(), { message: 'Not enough credits. Buy credits.' });
  assert.equal(seen.length, 1);
});

test('a job that cannot be started is told after three tries', async () => {
  const seen = answers([new Error('x'), [503, 'down'], new Error('x')]);
  await assert.rejects(start(), { message: 'Could not reach Automatio. Check your internet connection.' });
  assert.equal(new Set(seen.map((s) => s.body)).size, 1);
});

test('a lost connection while it runs only delays it', async () => {
  answers([[202, { jobId: 'j', status: 'running' }], ...Array(9).fill(new Error('x')), [200, { jobId: 'j', status: 'completed', result: 'r' }]]);
  assert.equal((await start()).text, 'r');
});

test('a job that ended badly, was held back or has no text', async () => {
  answers([[202, { jobId: 'j', status: 'failed', error: 'Stopped at the limit.' }]]);
  await assert.rejects(start(), { message: 'Stopped at the limit.' });
  answers([[202, { jobId: 'j', status: 'canceled' }]]);
  await assert.rejects(start(), { message: 'The task ended as canceled.' });
  answers([[202, { jobId: 'j', status: 'completed', resultWithheld: 'no credits' }]]);
  await assert.rejects(start(), { message: 'The result is held back: no credits' });
  answers([[202, { jobId: 'j', status: 'completed', result: '' }]]);
  assert.equal((await start()).text, 'The agent left no text.');
});

test('answers that are not ours', async () => {
  answers([[401, '<html>']]);
  await assert.rejects(start(), { message: 'The API key is wrong or was deleted.' });
  answers([[200, { ok: true }]]);
  await assert.rejects(start(), { message: 'Automatio sent an answer that could not be read.' });
});
