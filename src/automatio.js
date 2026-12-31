// SPDX-License-Identifier: MIT
// The calls to automatio.ai: start a task, follow it to its end.

export const SITE = 'https://automatio.ai';
export const KEYS_URL = `${SITE}/integrations?tab=api-keys`;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const failure = (message, isPassing = false) => Object.assign(new Error(message), { isPassing });

const call = async (key, path, body) => {
  let response;
  try {
    response = await fetch(`${SITE}/api/v1${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw failure('Could not reach Automatio. Check your internet connection.', true);
  }
  const answer = await response.json().catch(() => null);
  if (response.ok && answer) return answer;
  const isPassing = response.status === 429 || response.status >= 500;
  if (typeof answer?.error === 'string' && answer.error.trim()) {
    const action = answer.remedy?.action;
    throw failure(
      typeof action === 'string' && action.trim()
        ? `${answer.error.replace(/[.!?]?\s*$/, '.')} ${action}`
        : answer.error,
      isPassing,
    );
  }
  throw failure(
    response.status === 401
      ? 'The API key is wrong or was deleted.'
      : `Automatio answered with error ${response.status}.`,
    isPassing,
  );
};

/**
 * Starts the job, or follows the one that has a jobId already, and gives back its result.
 * `job` is { id, goal, jobId? }; onStart is called once the job has a jobId.
 * Returns null when isStopped() turns true.
 */
export const run = async ({ key, job, onStart = () => {}, isStopped = () => false, pause = sleep }) => {
  let looks = 0;
  let missed = 0;
  while (!isStopped()) {
    try {
      // The same idempotencyKey again never starts a second job.
      const state = job.jobId
        ? await call(key, `/agent/${job.jobId}`)
        : await call(key, '/agent', { goal: job.goal, idempotencyKey: job.id });
      missed = 0;
      if (typeof state.jobId !== 'string') throw failure('Automatio sent an answer that could not be read.');
      if (!job.jobId) {
        job.jobId = state.jobId;
        await onStart(job);
      }
      if (state.status === 'completed') {
        if (!state.result && state.resultWithheld) throw failure(`The result is held back: ${state.resultWithheld}`);
        return { text: state.result || 'The agent left no text.', credits: state.creditsSpent };
      }
      if (state.status !== 'running') throw failure(state.error || `The task ended as ${state.status}.`);
    } catch (e) {
      if (!e.isPassing) throw e;
      missed += 1;
      // Tell at once when it does not even start; later on, just keep trying.
      if (!job.jobId && missed === 3) throw e;
    }
    looks += 1;
    await pause(missed ? Math.min(60000, 3000 * missed) : looks < 40 ? 3000 : 15000);
  }
  return null;
};
