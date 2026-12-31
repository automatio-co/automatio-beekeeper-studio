// SPDX-License-Identifier: MIT
import '@beekeeperstudio/plugin/dist/eventForwarder';
import {
  addNotificationListener,
  appStorage,
  clipboard,
  getAppInfo,
  getViewContext,
  getViewState,
  openExternal,
  setTabTitle,
  setViewState,
} from '@beekeeperstudio/plugin';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { KEYS_URL, run } from './automatio.js';
import { buildGoal, describe, readContext } from './rows.js';

const $ = (id) => document.getElementById(id);
const show = (id, isShown) => ($(id).hidden = !isShown);

let key = '';
let source = null;
let state = {}; // { question, isWithout, job, result, credits }: kept by Beekeeper Studio with this tab
let isRunning = false;

const keep = (change) => {
  state = { ...state, ...change };
  return setViewState(state);
};

const say = (text, isError = false) => {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
};

const preview = () => {
  const { data, sent } = buildGoal($('question').value, source);
  $('source').textContent = describe(source, sent);
  $('data').textContent = data;
  show('source-box', Boolean(source));
  $('ask').disabled = isRunning || !$('question').value.trim() || (source?.kind === 'rows' && sent === 0);
};

const showKeyForm = (isShown) => {
  show('key-form', isShown);
  show('ask-form', !isShown);
  $(isShown ? 'key' : 'question').focus();
};

/** The answer is text from the web, written by an AI: no scripts, no pictures from other servers, links open outside. */
const showResult = () => {
  show('result-box', Boolean(state.result));
  if (!state.result) return;
  const html = marked.parse(state.result.replace(/!\[/g, '['), { async: false });
  $('result').innerHTML = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['img', 'picture', 'video', 'audio', 'style', 'form', 'input', 'button', 'textarea', 'select'],
    FORBID_ATTR: ['style', 'id', 'class'],
  });
  $('credits').textContent = typeof state.credits === 'number' ? `${state.credits} credits` : '';
};

const work = async (job) => {
  isRunning = true;
  preview();
  say('Automatio is working on it. This can take some minutes.');
  try {
    const answer = await run({ key, job, onStart: () => keep({ job }) });
    await keep({ job: null, result: answer.text, credits: answer.credits });
    say('');
    showResult();
  } catch (e) {
    await keep({ job: null });
    say(e.message, true);
  }
  isRunning = false;
  preview();
};

const ask = async () => {
  if ($('ask').disabled) return;
  const question = $('question').value.trim();
  const { goal } = buildGoal(question, source);
  await keep({ question, result: '', credits: null });
  showResult();
  await setTabTitle(question.length > 40 ? `${question.slice(0, 40)}...` : question);
  await work({ id: `beekeeper-${crypto.randomUUID()}`, goal });
};

const theme = (appTheme) => {
  if (!appTheme) return;
  $('app-theme').textContent = `:root { ${appTheme.cssString} }`;
  document.documentElement.dataset.theme = appTheme.type;
};

$('ask-form').addEventListener('submit', (e) => {
  e.preventDefault();
  ask();
});
$('question').addEventListener('input', preview);
$('question').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ask();
});
$('without').addEventListener('click', () => {
  source = null;
  keep({ isWithout: true });
  preview();
});
$('key-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = $('key').value.trim();
  if (!value) return;
  key = value;
  $('key').value = '';
  await appStorage.setItem('apiKey', key, { encrypted: true });
  say('');
  showKeyForm(false);
});
$('change-key').addEventListener('click', () => showKeyForm(true));
$('get-key').addEventListener('click', () => openExternal(KEYS_URL));
$('copy').addEventListener('click', async () => {
  await clipboard.writeText(state.result);
  $('copy').textContent = 'Copied';
  setTimeout(() => ($('copy').textContent = 'Copy'), 1500);
});
$('result').addEventListener('click', (e) => {
  const link = e.target.closest('a');
  if (!link) return;
  e.preventDefault();
  const url = link.getAttribute('href') ?? '';
  if (/^https?:\/\//i.test(url)) openExternal(url);
});

const start = async () => {
  addNotificationListener('themeChanged', theme);
  getAppInfo().then((info) => theme(info.theme), () => {});
  key = (await appStorage.getItem('apiKey', { encrypted: true })) || '';
  state = (await getViewState()) || {};
  $('question').value = state.question ?? '';
  source = state.isWithout ? null : readContext(await getViewContext());
  showKeyForm(!key);
  preview();
  showResult();
  // A question that was open when the app was closed.
  if (state.job && key) await work(state.job);
};

start().catch((e) => say(e.message, true));
