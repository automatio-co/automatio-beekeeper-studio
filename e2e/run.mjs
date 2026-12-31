// Puts the packed plugin into the real desktop app and uses it with mouse and keyboard on a small SQLite database.
// The packed plugin is tested as it is. Its calls to automatio.ai are answered here, so nothing leaves this computer.
// usage: node e2e/run.mjs <path of the app> <plugin.zip> <folder for pictures>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron } from 'playwright';

const [executablePath, zip, shots] = process.argv.slice(2);
const HOME = join(homedir(), '.config', 'beekeeper-studio');
const plugin = join(HOME, 'plugins', 'automatio');

// ---- The stand-in
const sent = [];
let looksNeeded = 2;
let looks = 0;
const standIn = async (route) => {
  const request = route.request();
  const url = new URL(request.url());
  sent.push({ method: request.method(), url: url.pathname, body: request.postDataJSON() });
  const answer = (status, value) => route.fulfill({ status, json: value, headers: { 'Access-Control-Allow-Origin': '*' } });
  if (request.headers().authorization !== 'Bearer key-for-tests') {
    return answer(401, { error: 'This API key is not valid.', remedy: { action: 'Make a new key.' } });
  }
  if (url.pathname === '/api/v1/agent') {
    looks = 0;
    return answer(202, { jobId: 'job-1', status: 'running' });
  }
  looks += 1;
  if (looks < looksNeeded) return answer(200, { jobId: 'job-1', status: 'running' });
  return answer(200, {
    jobId: 'job-1',
    status: 'completed',
    creditsSpent: 41,
    result: `| Company | Website |\n|---|---|\n| Bolt | [bolt.eu](https://bolt.eu) |\n| Wise | [wise.com](https://wise.com) |\n\n![x](https://pictures.example/picture.png)<img src="https://pictures.example/picture2.png" onerror="document.title='bad'">`,
  });
};
const pictures = [];

// ---- The plugin, the settings of the app, a database
mkdirSync(plugin, { recursive: true });
execFileSync('unzip', ['-qo', resolve(zip), '-d', plugin]);
writeFileSync(join(HOME, 'user.config.ini'), '[pluginSystem]\ndisabled = false\nunlistedDisabled = false\n');
const database = resolve(shots, '..', 'companies.db');
const db = new DatabaseSync(database);
db.exec(`drop table if exists companies; create table companies (id integer primary key, name text, city text);
  insert into companies (name, city) values ('Bolt', 'Tallinn'), ('Wise', 'London'), ('Pipedrive', 'New York');`);
db.close();

// ---- The app
let shot = 0;
let page;
const picture = (name) => page.screenshot({ path: join(shots, `${String(++shot).padStart(2, '0')}-${name}.png`) });
const start = async () => {
  console.log('starting the app');
  const started = await _electron.launch({ executablePath, args: ['--no-sandbox'] });
  await started.context().route('https://automatio.ai/**', standIn);
  await started.context().route('https://pictures.example/**', (route) => {
    pictures.push(route.request().url());
    return route.abort();
  });
  page = await started.firstWindow();
  console.log('its window is open');
  page.setDefaultTimeout(20000);
  page.on('console', (m) => m.type() === 'error' && console.log('app:', m.text().slice(0, 300)));
  await page.waitForTimeout(8000);
  return started;
};
/** A query that is not saved: the app asks before it closes. */
const quit = async () => {
  const closed = app.close();
  await page.getByRole('button', { name: 'Close Window', exact: true }).click({ timeout: 5000 }).catch(() => {});
  await closed;
};
const plug = () => page.frameLocator('iframe >> visible=true');
const until = async (test, what) => {
  for (let i = 0; i < 60; i += 1) {
    if (await test()) return;
    await page.waitForTimeout(500);
  }
  throw new Error(`waited in vain: ${what}`);
};

setTimeout(async () => {
  console.error('This takes too long.');
  await Promise.race([picture('late').catch(() => {}), new Promise((done) => setTimeout(done, 5000))]);
  process.exit(1);
}, 300000).unref();
let app = await start();
try {
  await picture('start');
  // Beekeeper Studio brings tabs back only for a saved connection
  await page.getByTestId('new-connection').click();
  await page.getByTestId('connection-type-sqlite').click();
  await page.getByTestId('connection-type-picker-next').click();
  await page.locator('#Database').fill(database);
  await page.getByPlaceholder('Connection Name').fill('Companies');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Connect', exact: false }).first().click();
  await page.waitForTimeout(5000);
  const box = page.locator('#tab-0 .cm-content');
  await box.click();
  await page.keyboard.type('select id, name, city from companies order by id');
  await page.keyboard.press('Control+Enter');
  await page.getByRole('gridcell', { name: 'Pipedrive' }).waitFor();
  await picture('query');

  // Two rows, two columns
  await page.getByRole('gridcell', { name: 'Bolt' }).click();
  await page.getByRole('gridcell', { name: 'London' }).click({ modifiers: ['Shift'] });
  await page.getByRole('gridcell', { name: 'London' }).click({ button: 'right' });
  await page.waitForTimeout(500);
  await picture('menu');
  await page.getByText('Ask Automatio about this', { exact: true }).last().click();

  await plug().locator('#key').fill('wrong');
  await picture('key');
  await plug().getByRole('button', { name: 'Save key' }).click();
  await plug().locator('#question').fill('Find the website of each company.');
  assert.equal(await plug().locator('#source').textContent(), '2 rows with 2 columns are sent with your question.');
  await plug().locator('summary').click();
  assert.equal(await plug().locator('#data').textContent(), 'name,city\nBolt,Tallinn\nWise,London');
  await picture('question');
  assert.equal(sent.length, 0, 'nothing is sent before Ask');
  await plug().getByRole('button', { name: 'Ask', exact: true }).click();
  await plug().getByText('This API key is not valid. Make a new key.').waitFor();
  await picture('wrong-key');
  console.log('ok: the selected rows are shown; a wrong key is refused with the reason');

  await plug().getByRole('button', { name: 'Change key' }).click();
  await plug().locator('#key').fill('key-for-tests');
  await plug().getByRole('button', { name: 'Save key' }).click();
  await plug().locator('#question').waitFor();
  await plug().locator('#question').press('Control+Enter');
  await plug().getByText('Automatio is working on it').waitFor();
  await plug().getByRole('cell', { name: 'wise.com' }).waitFor();
  await picture('answer');
  assert.equal(
    sent[1].body.goal,
    'Find the website of each company.\n\nThe rows I mean, from my database, as CSV:\n\nname,city\nBolt,Tallinn\nWise,London',
  );
  assert.match(sent[1].body.idempotencyKey, /^beekeeper-/);
  assert.equal(await plug().locator('#result img').count(), 0);
  assert.deepEqual(pictures, [], 'a picture of a result was loaded');
  console.log('ok: the question and the rows are sent, the answer is shown, no picture is loaded');

  await plug().getByRole('button', { name: 'Copy' }).click();
  await plug().getByRole('button', { name: 'Copied' }).waitFor();
  assert.match(await app.evaluate(({ clipboard }) => clipboard.readText()), /^\| Company \| Website \|/);
  console.log('ok: the answer can be copied');

  // The app is closed while the agent works
  looksNeeded = 5;
  await plug().getByRole('button', { name: 'Send without it' }).click();
  await plug().locator('#question').fill('A question alone');
  await plug().getByRole('button', { name: 'Ask', exact: true }).click();
  await until(() => sent.some((r) => r.body?.goal === 'A question alone'), 'the second job');
  await page.waitForTimeout(2000);
  await quit();
  app = await start();
  await page.getByText('Companies').first().dblclick();
  await page.waitForTimeout(5000);
  await picture('restart');
  const tab = page.getByText('A question alone').first();
  await tab.click();
  await plug().getByRole('cell', { name: 'wise.com' }).waitFor({ timeout: 40000 });
  await picture('after-restart');
  assert.equal(await plug().locator('#source-box').isVisible(), false, 'rows that were taken out came back');
  assert.equal(sent.filter((r) => r.method === 'POST').length, 3, 'a restart must not start a second job');
  console.log('ok: a job is followed after a restart of the app, and the key was kept');

  // The menu of the query editor
  await page.getByText('Query #1').click();
  await page.waitForTimeout(1000);
  await page.locator('#tab-0 .cm-content').click({ button: 'right' });
  await page.getByText('Ask Automatio about this query', { exact: true }).last().click();
  await plug().getByText('The query is sent with your question.').waitFor();
  assert.equal(await plug().locator('#data').textContent(), 'select id, name, city from companies order by id');
  await picture('query-question');
  console.log('ok: the query of the editor is handed over');
  console.log('All checks passed');
} catch (e) {
  await picture('failed').catch(() => {});
  console.error('sent:', JSON.stringify(sent, null, 1));
  console.error(e);
  process.exitCode = 1;
} finally {
  await quit().catch(() => {});
}
process.exit();
