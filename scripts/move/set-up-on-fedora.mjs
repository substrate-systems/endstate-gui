// The second half of the rehearsal of a move: a person sets up a new Fedora computer from the save, with the installed app.
//
//   node scripts/move/set-up-on-fedora.mjs --save FILE --out FOLDER [--plan FILE]
//
// Run it through fedora-vm.sh, which makes the computer that this one changes. With `--plan` the rehearsal knows what
// the save holds: which group each program belongs to, which counterpart the person takes, and the bytes of the settings.
// Without it any save will do: nothing is chosen, all that is ready is installed, and only what holds for every save is checked.
//
// The person double-clicks the save, which starts the app with its path. Everything after that is a click in the app.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

import { AppSession, sleep, startDriver } from '../linux-webdriver.mjs';
import {
  againProblems, askedAgainProblems, Checks, failedProblems, fileProblems, groupProblems, installedTwice, installProblems, labelProblems, menuCommand, menuProblems,
  oneTimeProblems, openedBy, questionProblems, readPlan, resultProblems, rowsOf, sameProblems, settingProblems, startProblems, undoProblems, whatChanged, wordProblems,
} from './checks.mjs';
import {
  agreeToOneTime, answerQuestions, installButton, installLabel, isOn, keepEvidence, lookedAgain, MINUTE, namesOf, oneTimeQuestion, openSave, press, pressTestId, readList, readSettings, runSetup, titleOf, undo,
} from './screens.mjs';

const { values: options } = parseArgs({ options: { save: { type: 'string' }, out: { type: 'string' }, plan: { type: 'string' } } });
if (!options.save || !options.out) {
  console.error('usage: set-up-on-fedora.mjs --save FILE --out FOLDER [--plan FILE]');
  process.exit(2);
}
// fedora-vm.sh writes this file into the computer that it makes and throws away.
if (!existsSync('/etc/endstate-rehearsal')) {
  console.error('This installs programs and changes settings, so it runs only on the computer that fedora-vm.sh makes.');
  process.exit(2);
}

// Without a plan `programs` is not there, and each check that needs it is named as one that did not run.
const { programs, settings } = options.plan ? readPlan(readFileSync(options.plan, 'utf8')) : {};
const crossing = (settings ?? []).filter(({ linux }) => linux);
const checks = new Checks();

const home = homedir();
const atHome = (path) => path.replace(/^~/, home);
const nixProfile = join(home, '.local/state/endstate/nix-profile');
const menus = [join(home, '.local/share/flatpak/exports/share/applications'), join(nixProfile, 'share/applications')];
const scratch = mkdtempSync(join(tmpdir(), 'rehearsal-'));
const hello = join(scratch, 'hello.txt');
writeFileSync(hello, 'hello\n');

const listOf = (folder) => (existsSync(folder) ? readdirSync(folder) : []);
function computer() {
  const flatpak = spawnSync('flatpak', ['list', '--app', '--columns=application'], { encoding: 'utf8' });
  if (flatpak.status !== 0) throw new Error(`flatpak list failed: ${flatpak.stderr}`);
  const files = {};
  for (const { linux } of crossing) files[linux] = existsSync(atHome(linux)) ? readFileSync(atHome(linux), 'utf8') : null;
  return {
    flatpaks: flatpak.stdout.split('\n').map((line) => line.trim()).filter(Boolean),
    commands: listOf(join(nixProfile, 'bin')),
    menu: menus.flatMap((folder) => listOf(folder).filter((file) => file.endsWith('.desktop')).map((file) => join(folder, file))),
    files,
  };
}

const problemsOf = (list, at) => groupProblems({ ...list, programs, at });
const IN_SETUP = 'In this setup';
const RESULT = 'The result';
const BRING = /^Bring back /;

// The processes with their command lines. One that ends while this reads is none.
const processes = () => listOf('/proc').filter((name) => /^\d+$/.test(name)).map((pid) => {
  try { return { pid: Number(pid), says: readFileSync(`/proc/${pid}/cmdline`, 'utf8') }; } catch { return { pid: Number(pid), says: '' }; }
});
// What a starter left running: the sandbox of its Flatpak, or a program outside it, as some editors do.
const inSandbox = (id) => spawnSync('flatpak', ['ps', '--columns=application'], { encoding: 'utf8' }).stdout.split('\n').includes(id);
const outside = (id, before) => openedBy(id, before, processes());
const runsNow = (id, before) => inSandbox(id) || outside(id, before).length > 0;

function askToEnd(id, before) {
  if (inSandbox(id)) spawnSync('flatpak', ['kill', id]);
  for (const pid of outside(id, before)) try { process.kill(pid, 'SIGTERM'); } catch { /* it ended before */ }
}

async function endOf(id, before) {
  for (let second = 0; second < 20; second += 1) {
    if (!runsNow(id, before)) return { code: 0, signal: null };
    await sleep(1_000);
  }
  return undefined;
}

// Starts a program from the command of its menu entry and gives it some seconds to live.
async function start({ id, command }) {
  const before = processes().map(({ pid }) => pid);
  const child = spawn('sh', ['-c', `exec ${command}`], { cwd: home, stdio: ['ignore', 'ignore', 'pipe'], detached: true });
  let says = '';
  child.stderr.on('data', (chunk) => { says = (says + chunk).slice(-4000); });
  const exit = new Promise((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
    child.once('error', (error) => resolve({ code: null, signal: error.message }));
  });
  const early = await Promise.race([exit, sleep(20_000)]);
  // Some programs come with a starter that opens the real program and ends without an error.
  const handedOver = early?.code === 0 && (await sleep(20_000), runsNow(id, before));
  if (handedOver) askToEnd(id, before);
  else if (!early) process.kill(-child.pid, 'SIGTERM');
  const end = handedOver ? await endOf(id, before) : early ?? await Promise.race([exit, sleep(20_000)]);
  // What it started can live on in its group, and hold the pipe.
  try { process.kill(-child.pid, 'SIGKILL'); } catch { /* nothing of it is left */ }
  child.stderr.destroy();
  return startProblems({ name: id, asked: !early || handedOver, ended: !!end, ...end, says });
}

function runCommand({ command, args, prints, makes }) {
  const fill = (text) => text.replace('{hello}', hello).replace('{scratch}', scratch);
  const { status, signal, stdout, stderr, error } = spawnSync(join(nixProfile, 'bin', command), args.map(fill), { encoding: 'utf8', cwd: home, timeout: MINUTE });
  if (status !== 0) return [`${command} ended with ${signal ?? error?.message ?? `code ${status}`}: ${stderr}`];
  if (makes && !existsSync(fill(makes))) return [`${command} did not make its file`];
  return prints && !new RegExp(prints, 'm').test(stdout) ? [`${command} did not print what its settings ask for: ${stdout}`] : [];
}

let driver;
let session;
try {
  checks.step('a new computer');
  for (const { linux, earlier } of crossing) {
    mkdirSync(dirname(atHome(linux)), { recursive: true });
    writeFileSync(atHome(linux), earlier);
  }
  const fresh = computer();
  console.log(`    Nix is ${existsSync('/nix/store') ? 'here' : 'not here'}, and ${fresh.flatpaks.length} Flatpaks are here`);

  checks.step('open the save with a double-click');
  driver = await startDriver({ port: 4444 });
  session = await AppSession.launch(driver, { binary: '/usr/bin/endstate-gui', args: [options.save] });
  const card = await openSave(session);

  checks.step('look at the setup');
  const before = await readList(session, IN_SETUP);
  console.log(`    the screen: ${before.words}`);
  checks.report('every program stands in one group, and each that does not come says why', problemsOf(before, 'before'));
  if (programs) checks.report('the rows say what the person has to know', wordProblems(rowsOf(before.groups), programs, 'says'));

  checks.step('say yes to the one-time setup');
  // Settings whose program waits for it have their switch after the yes.
  const offBefore = (await isOn(session, BRING)) !== true;
  const question = await oneTimeQuestion(session);
  if (question || programs) checks.report('the app asks for the one-time setup, and says what it is for', oneTimeProblems({ question, agreed: question && await agreeToOneTime(session), rows: rowsOf(before.groups) }));
  else checks.skip('the one-time setup', 'the app does not ask for it');
  const settingsOn = await isOn(session, BRING);
  const hasSettings = settingsOn !== null;
  if (hasSettings || programs) checks.report('the settings are off before the person turns them on', offBefore && settingsOn === false ? [] : ['the switch for the settings is on, or not there']);

  checks.step('answer the questions');
  const asked = [];
  for (const begin of [/^Choose \d+ replacements?$/, /^Go through \d+ licences?$/]) {
    if (!(await namesOf(session, 'button')).some((name) => begin.test(name))) continue;
    const isLicence = begin.source.includes('licence');
    asked.push(...await answerQuestions(session, begin, (name) => {
      const program = programs?.find((one) => new RegExp(one.name).test(name));
      if (!program || (isLicence && !program.acceptLicence)) return undefined;
      return program.choose === 'leave out' ? 'leave out' : program.choose && new RegExp(program.choose);
    }));
  }
  if (programs || asked.length > 0) checks.report('the app asks, and nothing is marked before the person marks it', questionProblems(asked, programs));
  else checks.skip('the questions', 'the app put none');
  const chosen = await readList(session, IN_SETUP);
  console.log(`    the screen: ${chosen.words}`);
  if (question) checks.report('one yes to the one-time setup is for every program', askedAgainProblems(await oneTimeQuestion(session), rowsOf(chosen.groups)));
  if (programs) checks.report('a counterpart for the administrator says what to do', wordProblems(rowsOf(chosen.groups), programs, 'saysAfterChoice'));

  checks.step('turn the settings on');
  if (hasSettings) {
    await lookedAgain(session, () => press(session, BRING, { selector: '[role=switch]' }));
    checks.report('the settings are on after the click', (await isOn(session, BRING)) ? [] : ['the switch is still off']);
    checks.report('the list names the settings that come and those that stay', settingProblems(await readSettings(session), settings));
  } else {
    checks.skip('the settings', 'the screen has no switch for them');
  }

  checks.step('install');
  const label = await installLabel(session);
  console.log(`    the button: ${label}`);
  if (programs) checks.report('the button counts what the person said yes to', labelProblems(label, programs));
  await runSetup(session);
  const result = await readList(session, RESULT);
  const title = await titleOf(session);
  console.log(`    the screen: ${title.heading}. ${title.line}. ${result.words}`);
  const ends = rowsOf(result.groups);
  checks.report('the screen says that the setup is done', resultProblems(title, programs));
  checks.report('every program has one end, and each that did not come says why', problemsOf(result, 'after'));
  checks.report('no install failed', failedProblems(ends));
  if (programs) {
    checks.report('the rows still say what the person has to know', wordProblems(ends, programs.filter(({ after }) => after === 'Get these yourself').map((one) => ({ ...one, words: one.saysAfterChoice ?? one.says })), 'words'));
  }

  checks.step('look at the disk');
  const after = computer();
  console.log(`    ${whatChanged(fresh, after).join('\n    ')}`);
  checks.report('what the screen calls installed is on the disk', installProblems(fresh, after, programs));
  if (settings) checks.report('the settings have the bytes of the save', fileProblems(after.files, settings, 'saved'));

  checks.step('start each installed program once');
  const entries = after.menu.filter((file) => !fresh.menu.includes(file)).map((file) => ({ id: basename(file, '.desktop'), command: menuCommand(readFileSync(file, 'utf8')) }));
  checks.report('each new Flatpak is in the menu', menuProblems(after.flatpaks.filter((id) => !fresh.flatpaks.includes(id)), entries));
  for (const entry of entries) {
    if (entry.command) checks.report(`${entry.id} started and ended`, await start(entry));
    else checks.skip(entry.id, 'its entry is hidden or needs a terminal');
  }
  for (const { start: once } of programs?.filter((program) => program.start) ?? []) checks.report(`${once.command} works`, runCommand(once));
  // A first start can write files of its own. The second run must not touch any.
  const used = computer();

  checks.step('run the same save again');
  await press(session, 'Done');
  await pressTestId(session, 'intent-setup');
  await openSave(session, card);
  const again = await readList(session, IN_SETUP);
  console.log(`    the screen: ${again.words}`);
  checks.report('what was installed is here now', againProblems(ends, rowsOf(again.groups)));
  if (hasSettings && !(await isOn(session, BRING))) await lookedAgain(session, () => press(session, BRING, { selector: '[role=switch]' }));
  if (await installButton(session)) {
    await runSetup(session);
    const second = await readList(session, RESULT);
    const secondTitle = await titleOf(session);
    console.log(`    the screen: ${secondTitle.heading}. ${secondTitle.line}. ${second.words}`);
    checks.report('the screen says that the second run is done', resultProblems(secondTitle, programs));
    checks.report('the second run installed nothing', installedTwice(rowsOf(second.groups)));
    await press(session, 'Done');
    await pressTestId(session, 'intent-setup');
  } else {
    checks.skip('the result of a second run', 'the app has nothing more to do');
    await pressTestId(session, 'setup-flow-back');
  }
  checks.report('the second run changed nothing on the disk', sameProblems({ fresh, after, before: used, now: computer(), when: 'after the second run' }));

  checks.step('undo');
  // Undo goes from the newest setup back, and the second run can have written something down.
  const undone = [];
  while (undone.length < 3 && whatChanged(fresh, computer()).length > 0) undone.push(await undo(session, 'Undo changes'));
  checks.report('the screen says that each undo is done', undoProblems(undone));
  checks.report('the computer is as it was before the setup', sameProblems({ fresh, after, before: fresh, now: computer(), when: 'after the undo' }));
  if (settings) {
    checks.report('the settings have their earlier bytes', fileProblems(computer().files, settings, 'earlier'));
    checks.report('the program that was here before is still here', spawnSync('git', ['--version']).status === 0 ? [] : ['the undo took Git, which was here before the setup']);
  }
} catch (error) {
  checks.stop(error);
} finally {
  if (session && checks.failed.length > 0) await keepEvidence(session, options.out, 'fedora', join(home, '.local/state/endstate'));
  await session?.quit();
  await driver?.stop();
}
// A program that is still open would keep this process.
process.exit(checks.finish('The setup on Fedora'));
