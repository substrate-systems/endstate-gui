// The first half of the rehearsal of a move: a person saves a Windows computer with the installed app.
//
//   node scripts/move/save-on-windows.mjs --app PATH --driver PATH --out FOLDER
//
// It installs the public programs of plan.json, writes their invented settings and then only clicks: open Save, leave
// out everything that the runner had by itself, save. `--driver` is the msedgedriver of the installed WebView2.
// The save goes to FOLDER/move.endstate for the second half. It runs on a hosted Windows alone, because it installs programs.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

import { AppSession, startDriver, waitUntil, windowsApp } from '../linux-webdriver.mjs';
import { Checks, foundProblems, headingProblems, linuxProblems, readPlan, receiptProblems } from './checks.mjs';
import { headingOf, keepEvidence, MINUTE, namesOf, press, pressTestId, readLinux, takeOnly, waitForHeading } from './screens.mjs';

const { values: options } = parseArgs({ options: { app: { type: 'string' }, driver: { type: 'string' }, out: { type: 'string' } } });
if (!options.app || !options.driver || !options.out) {
  console.error('usage: save-on-windows.mjs --app PATH --driver PATH --out FOLDER');
  process.exit(2);
}
if (process.platform !== 'win32' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted') {
  console.error('This installs programs, so it runs on a hosted Windows alone.');
  process.exit(2);
}

const { programs, settings } = readPlan(readFileSync(new URL('./plan.json', import.meta.url), 'utf8'));
const checks = new Checks();

// All installs together have to leave the job time for the app, and for the evidence when something goes wrong.
const installsEnd = Date.now() + 40 * MINUTE;
function winget(minutes, ...args) {
  const timeout = Math.min(minutes * MINUTE, installsEnd - Date.now());
  if (timeout <= 0) throw new Error('winget took too long for all programs together, so this says nothing of the app');
  return spawnSync('winget', [...args, '--exact', '--source', 'winget', '--accept-source-agreements', '--disable-interactivity'], { encoding: 'utf8', timeout });
}

// The exit code of an install says "failed" also for a program that is here in its newest version, so the list decides.
function installProgram(id) {
  let said = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    said = winget(10, 'install', '--id', id, '--silent', '--accept-package-agreements').stdout;
    if (winget(2, 'list', '--id', id).status === 0) return;
  }
  throw new Error(`the rehearsal could not install ${id}, so this says nothing of the app: ${said?.trim().split('\n').slice(-3).join(' | ')}`);
}

function writeSettings({ windows, saved }) {
  const file = windows.replace(/%(\w+)%/g, (_, name) => process.env[name]);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, saved);
}

function startsLikeZip(file) {
  const first = Buffer.alloc(2);
  readSync(openSync(file, 'r'), first, 0, 2, 0);
  return first.toString() === 'PK';
}

let driver;
let session;
try {
  checks.step('prepare a Windows computer with ten programs');
  for (const { winget: id } of programs) installProgram(id);
  settings.forEach(writeSettings);

  checks.step('open the installed app');
  driver = await startDriver({ port: 4444, command: options.driver });
  session = await AppSession.launch(driver, { binary: options.app, capabilities: windowsApp });
  await pressTestId(session, 'intent-save', 2 * MINUTE);

  checks.step('look at this computer');
  await waitForHeading(session, /^Save \d/, { timeoutMs: 25 * MINUTE });

  checks.step('leave out what the runner had by itself');
  const found = await takeOnly(session, programs.map(({ name }) => name));
  checks.report('each program is there to save, once', foundProblems(programs, found));
  checks.report('the heading counts the programs', headingProblems(await headingOf(session), new RegExp(`^Save ${programs.length} apps`)));
  // The app asks the engine about other systems after the look, so the answer comes a moment later.
  let linux = '';
  await waitUntil('the line about Linux', async () => {
    linux = await readLinux(session);
    return linuxProblems(linux).length === 0;
  }, { timeoutMs: 2 * MINUTE }).catch(() => {});
  checks.report(`the screen says what comes to Linux: ${linux}`, linuxProblems(linux));

  checks.step('save');
  await press(session, 'Save');
  await waitUntil('the receipt of the save', async () => {
    const error = await session.testId('save-flow-error');
    if (error) throw Object.assign(new Error(await session.text(error)), { final: true });
    return session.testId('save-receipt-name');
  }, { timeoutMs: 25 * MINUTE, intervalMs: 1000, stopOn: (error) => error.final });
  const contents = await session.text(await session.testId('save-receipt-contents'));
  checks.report('the receipt counts the programs, and nothing that was left out is in the file', receiptProblems(contents, await namesOf(session, 'section'), programs.length));

  checks.step('find the file');
  const folder = await session.invoke('get_default_profiles_directory');
  const name = await session.text(await session.testId('save-receipt-name'));
  mkdirSync(options.out, { recursive: true });
  copyFileSync(join(folder, name), join(options.out, 'move.endstate'));
  checks.report('the receipt names a save that is on the disk', startsLikeZip(join(options.out, 'move.endstate')) ? [] : [`${name} is no save file`]);
} catch (error) {
  checks.stop(error);
} finally {
  if (session && checks.failed.length > 0) await keepEvidence(session, join(options.out, 'evidence'), 'windows', join(process.env.LOCALAPPDATA, 'Endstate'));
  await session?.quit();
  await driver?.stop();
}
// A program that is still open would keep this process.
process.exit(checks.finish('The save on Windows'));
