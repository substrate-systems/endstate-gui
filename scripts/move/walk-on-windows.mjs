// Walks through the installed app on a Windows computer with many programs, as a person does, and times every wait.
//
//   node scripts/move/walk-on-windows.mjs --app PATH --driver PATH --out FOLDER [--limits FILE] [--entries 120]
//
// It takes a picture once a second while the app works, so that a person can see each state between two screens.
// `--limits` names a JSON file with the longest seconds for each step; a step above its limit fails the walk.
// It writes entries into the uninstall list, so it runs on a hosted Windows alone.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { AppSession, sleep, startDriver, windowsApp } from '../linux-webdriver.mjs';
import { headingOf, keepEvidence, MINUTE, namesOf, press, pressTestId } from './screens.mjs';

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

const steps = [];
let session;

// Presses, and then looks once a second until `done` holds. The answer has the time until the first app and until the end.
async function walk(name, start, done, { timeoutMs = 6 * MINUTE } = {}) {
  console.log(`== ${name}`);
  const began = Date.now();
  const seconds = () => Math.round((Date.now() - began) / 100) / 10;
  const step = { name, headings: [] };
  steps.push(step);
  await start();
  for (let picture = 0; ; picture++) {
    const heading = await headingOf(session);
    const [tiles, icons] = await session.read(`const tray = [...document.querySelectorAll('[data-tray]')].find((one) => one.getClientRects().length);
      return tray ? [tray.querySelectorAll('[data-app], li').length, tray.querySelectorAll('img').length] : [0, 0];`);
    if (step.headings.at(-1)?.heading !== heading) step.headings.push({ at: seconds(), heading });
    if (tiles && step.firstApp === undefined) step.firstApp = seconds();
    if (icons && step.firstIcon === undefined) step.firstIcon = seconds();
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
  await walk('save-write', () => press(session, 'Save'), async () => !!(await session.testId('save-receipt-name')));
  await backToStart();
  await walk('setup-start', () => pressTestId(session, 'intent-setup'), async () => (await namesOf(session, 'li[data-testid] button')).length > 0);
  await walk('setup-look', async () => session.click(await session.findBy(`return [...document.querySelectorAll('li[data-testid] button')].find((one) => one.getClientRects().length) ?? null;`)),
    async () => (await session.read(`return [...document.querySelectorAll('[role=status]')].map((one) => one.textContent).join(' ');`)).includes('ready to look at'));
} catch (error) {
  failed = error;
  console.error(error);
  if (session) await keepEvidence(session, join(options.out, 'evidence'), 'walk', join(process.env.LOCALAPPDATA, 'Endstate'));
} finally {
  writeFileSync(join(options.out, 'times.json'), JSON.stringify({ steps, failed: failed?.message }, null, 2));
  await session?.quit().catch(() => {});
  await driver?.stop();
}
console.table(steps.map(({ name, firstApp, firstIcon, done, tiles, icons, problem }) => ({ name, firstApp, firstIcon, done, tiles, icons, problem })));
process.exit(failed || steps.some(({ problem }) => problem) ? 1 : 0);
