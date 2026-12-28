// Walks through the installed app on a Windows computer with many programs, as a person does, and times every wait.
//
//   node scripts/move/walk-on-windows.mjs --app PATH --driver PATH --out FOLDER [--limits FILE] [--entries 120]
//
// It takes a picture once a second while the app works, so that a person can see each state between two screens.
// `--limits` names a JSON file with the longest seconds for each step; a step above its limit fails the walk.
// It writes entries into the uninstall list, so it runs on a hosted Windows alone.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

import { AppSession, sleep, startDriver, windowsApp } from '../linux-webdriver.mjs';
import { clickOn, headingOf, installButton, isOn, keepEvidence, MINUTE, namesOf, press, pressTestId, undo } from './screens.mjs';

const { values: options } = parseArgs({ options: { app: { type: 'string' }, driver: { type: 'string' }, out: { type: 'string' }, limits: { type: 'string' }, entries: { type: 'string', default: '120' } } });
if (!options.app || !options.driver || !options.out) {
  console.error('usage: walk-on-windows.mjs --app PATH --driver PATH --out FOLDER [--limits FILE] [--entries 120]');
  process.exit(2);
}
if (process.platform !== 'win32' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted') {
  console.error('This changes the uninstall list, so it runs on a hosted Windows alone.');
  process.exit(2);
}
mkdirSync(options.out, { recursive: true });
const limits = options.limits ? JSON.parse(readFileSync(options.limits, 'utf8')) : {};

// Invented programs, a third of them without an icon. The icon of the others is that of a program of Windows.
function fillUninstallList(count) {
  const icons = ['notepad.exe', 'regedit.exe', 'explorer.exe'];
  const lines = ['Windows Registry Editor Version 5.00', ''];
  for (let i = 1; i <= count; i++) {
    const key = `HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\WalkExample${i}`;
    lines.push(`[${key}]`, `"DisplayName"="Example Program ${i}"`, `"DisplayVersion"="1.${i}"`, `"Publisher"="Example Maker ${(i % 9) + 1}"`, `"UninstallString"="C:\\\\Windows\\\\System32\\\\cmd.exe /c exit"`);
    if (i % 3) lines.push(`"DisplayIcon"="C:\\\\Windows\\\\${icons[i % 3]}"`);
    lines.push('');
  }
  const file = join(options.out, 'programs.reg');
  writeFileSync(file, `\ufeff${lines.join('\r\n')}`, 'utf16le');
  const done = spawnSync('reg.exe', ['import', file], { encoding: 'utf8' });
  if (done.status !== 0) throw new Error(`the list could not be filled: ${done.stderr}`);
}

// A program with a settings file. The person changes the file after the save, and the setup brings the saved one back.
const PROGRAM = 'sharkdp.bat';
const SETTINGS = join(process.env.APPDATA, 'bat', 'config');
const SAVED = '# As it was in the save\n--style=numbers\n';
const CHANGED = '# Changed after the save\n--style=plain\n';
function writeSettings(text) {
  mkdirSync(dirname(SETTINGS), { recursive: true });
  writeFileSync(SETTINGS, text);
}
const winget = (...args) => spawnSync('winget', [...args, '--id', PROGRAM, '--exact', '--source', 'winget', '--accept-source-agreements', '--disable-interactivity'], { encoding: 'utf8', timeout: 5 * MINUTE });
const isHere = () => winget('list').status === 0;

// What has to be true at a point, beside the time. A walk goes on after a false one, so that one run shows them all.
const facts = [];
function fact(words, holds) {
  facts.push({ words, holds });
  console.log(`   ${holds ? 'yes' : 'NO '} ${words}`);
}

const steps = [];
let session;

// Presses, and then looks once a second until `done` holds. The answer has the time until the first app and until the end.
async function walk(name, start, done, { timeoutMs = 6 * MINUTE } = {}) {
  console.log(`== ${name}`);
  const began = Date.now();
  const seconds = () => Math.round((Date.now() - began) / 100) / 10;
  const step = { name, began: new Date(began).toISOString(), headings: [] };
  steps.push(step);
  await start();
  for (let picture = 0; ; picture++) {
    const heading = await headingOf(session);
    const [tiles, icons] = await session.read(`const tray = [...document.querySelectorAll('[data-tray]')].find((one) => one.getClientRects().length);
      return tray ? [tray.querySelectorAll('[data-app], li').length, tray.querySelectorAll('img').length] : [0, 0];`);
    if (step.headings.at(-1)?.heading !== heading) step.headings.push({ at: seconds(), heading });
    if (tiles && step.firstApp === undefined) step.firstApp = seconds();
    if (icons && step.firstIcon === undefined) step.firstIcon = seconds();
    if (step.firstUpdate === undefined && (await updateButtons()).length) Object.assign(step, { firstUpdate: seconds(), stillLooks: !!(await session.testId('manage-still-looks')) });
    Object.assign(step, { tiles, icons });
    writeFileSync(join(options.out, `${String(steps.length).padStart(2, '0')}-${name}-${String(picture).padStart(3, '0')}.png`), await session.screenshot());
    if (await done(heading)) break;
    if (Date.now() - began > timeoutMs) {
      step.problem = `not done after ${seconds()} seconds. The heading is "${heading}"`;
      break;
    }
    await sleep(700);
  }
  step.done = seconds();
  const limit = limits[name];
  if (limit && step.done > limit.done) step.problem ??= `took ${step.done} seconds, and ${limit.done} are allowed`;
  if (limit?.firstApp && !(step.firstApp <= limit.firstApp)) step.problem ??= `showed the first app after ${step.firstApp ?? 'no'} seconds, and ${limit.firstApp} are allowed`;
  console.log(JSON.stringify(step));
  return step;
}

// The app says for a screen reader when its look at this computer is done.
const looked = async () => (await session.read(`return [...document.querySelectorAll('[role=status]')].map((one) => one.textContent).join(' ');`)).includes('ready to look at');

const UPDATE = /^Update \d+ apps?$/;
const updateButtons = async () => (await namesOf(session, 'button:not([disabled])')).filter((name) => UPDATE.test(name));

const backToStart = async () => {
  for (let i = 0; i < 4 && !(await session.testId('intent-save')); i++) {
    await press(session, 'Back');
    await sleep(500);
  }
};

let driver;
let failed;
try {
  fillUninstallList(Number(options.entries));
  winget('install', '--silent', '--accept-package-agreements');
  if (!isHere()) throw new Error(`winget could not install ${PROGRAM}, so this says nothing of the app`);
  writeSettings(SAVED);
  driver = await startDriver({ port: 4444, command: options.driver });
  session = await AppSession.launch(driver, { binary: options.app, capabilities: windowsApp });
  await walk('start', async () => {}, async () => !!(await session.testId('intent-save')), { timeoutMs: 2 * MINUTE });

  await walk('manage', () => pressTestId(session, 'intent-manage'), (heading) => /can be updated|Your \d|up to date/.test(heading));
  await backToStart();
  // A person who changes their mind: the look of Manage may still go on when Save begins.
  await walk('manage-left-early', () => pressTestId(session, 'intent-manage'), async () => true);
  await backToStart();
  await walk('save-look', () => pressTestId(session, 'intent-save'), (heading) => /^Save \d/.test(heading));
  await walk('save-list', () => press(session, 'List'), async () => true);
  await walk('save-write', () => press(session, 'Save'), async () => !!(await session.testId('save-receipt')));
  await backToStart();
  await walk('setup-start', () => pressTestId(session, 'intent-setup'), async () => (await namesOf(session, 'li[data-testid] button')).length > 0);
  // What the board shows of the save. The answer of the engine must not take an app away.
  const onBoard = () => session.read(`return [...document.querySelectorAll('[data-tray] [data-app]')].map((one) => ({ key: one.dataset.app, name: (one.getAttribute('aria-label') ?? one.textContent).trim() }));`);
  let before = [];
  await walk('setup-look', async () => session.click(await session.findBy(`return [...document.querySelectorAll('li[data-testid] button')].find((one) => one.getClientRects().length) ?? null;`)),
    async (heading) => {
      if (await looked(heading)) return true;
      const now = await onBoard();
      if (now.length > before.length) before = now;
      return false;
    });
  // Two packages of one app become one row with the answer, so each app that goes needs its other one on the board.
  const after = await onBoard();
  const lost = before.filter(({ key }) => !after.some((one) => one.key === key));
  writeFileSync(join(options.out, 'lost.json'), JSON.stringify({ before: before.length, after: after.length, lost, whole: after }, null, 1));
  console.log(`   gone with the answer: ${JSON.stringify(lost)}`);

  // The same save on a computer without the program and with other settings.
  await backToStart();
  writeSettings(CHANGED);
  winget('uninstall', '--silent');
  fact('the program is gone before the setup', !isHere());
  await walk('setup-again', async () => {
    await pressTestId(session, 'intent-setup');
    await sleep(1500);
    await session.click(await session.findBy(`return [...document.querySelectorAll('li[data-testid] button')].find((one) => one.getClientRects().length) ?? null;`));
  }, looked);
  const BRING = 'Bring the settings';
  fact('the settings are off before the person turns them on', (await isOn(session, BRING)) === false);
  await walk('settings-on', () => press(session, BRING, { selector: '[role=switch]' }), async (heading) => (await isOn(session, BRING)) && looked(heading));
  await walk('install', async () => session.click(await installButton(session)), async () => (await namesOf(session, '[role=group][aria-label="The result"]')).length > 0, { timeoutMs: 15 * MINUTE });
  fact('the program is installed', isHere());
  fact('the settings are the saved ones', existsSync(SETTINGS) && readFileSync(SETTINGS, 'utf8') === SAVED);
  await undo(session, 'Undo the settings');
  fact('after the undo, the settings are the ones from before', readFileSync(SETTINGS, 'utf8') === CHANGED);

  // A person opens an old save, deletes it while the app still looks, and opens the other one at once.
  await backToStart();
  const folder = await session.invoke('get_default_profiles_directory');
  const save = readdirSync(folder).find((name) => name.endsWith('.endstate'));
  const old = join(folder, 'an-old-one.endstate');
  copyFileSync(join(folder, save), old);
  // A person copies a file in another window, and the app reads the folder again when they come back.
  await session.read("window.dispatchEvent(new Event('focus'));");
  // By the name that a person reads: a copy has the technical name of the save that it was made from.
  const openCard = (name) => clickOn(session, `the save ${name}`, () => session.findBy(`return [...document.querySelectorAll('li[data-testid^="profile-card-"] button:not([disabled])')].find((one) => [...one.querySelectorAll('span')].some((part) => part.textContent.trim() === arguments[0])) ?? null;`, name));
  await walk('delete-in-look', async () => {
    await pressTestId(session, 'intent-setup');
    await sleep(1500);
    await openCard('an-old-one');
    await press(session, 'About this save');
    await press(session, 'Delete it');
    fact('the app still looks when the person deletes the save', !(await looked()));
    await press(session, 'Delete');
  }, async () => !existsSync(old), { timeoutMs: MINUTE });
  fact('the old save is gone', !existsSync(old));
  fact('the other save is still there', existsSync(join(folder, save)));
  await walk('open-after-delete', async () => {
    await sleep(500);
    await openCard(save.replace(/\.endstate$/, ''));
  }, looked);

  // The update starts while a slow package manager may still look. The walk ends with the start of it.
  await backToStart();
  await walk('manage-again', () => pressTestId(session, 'intent-manage'), async () => (await updateButtons()).length > 0);
  await walk('update-start', () => press(session, UPDATE), (heading) => !/can be updated|Checking|Finding|Your \d/.test(heading), { timeoutMs: MINUTE });
} catch (error) {
  failed = error;
  console.error(error);
  if (session) await keepEvidence(session, join(options.out, 'evidence'), 'walk', join(process.env.LOCALAPPDATA, 'Endstate'));
} finally {
  writeFileSync(join(options.out, 'times.json'), JSON.stringify({ steps, facts, failed: failed?.message }, null, 2));
  await session?.quit().catch(() => {});
  await driver?.stop();
}
console.table(steps.map(({ name, firstApp, firstIcon, firstUpdate, done, tiles, icons, problem }) => ({ name, firstApp, firstIcon, firstUpdate, done, tiles, icons, problem })));
process.exit(failed || steps.some(({ problem }) => problem) || facts.some(({ holds }) => !holds) ? 1 : 0);
