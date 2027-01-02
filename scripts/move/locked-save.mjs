// Takes a save with a password from Windows to Linux with the installed app, and looks for readable copies on the way.
//
//   node scripts/move/locked-save.mjs save --app PATH --driver PATH --out FOLDER     (on a hosted Windows)
//   node scripts/move/locked-save.mjs set-up --app PATH --save FILE --out FOLDER     (on a hosted Linux, under a virtual display)
//
// `save` installs one public program, writes invented settings for it and saves only that, with an invented password. It
// closes the app during a lock, after a save and during a look at the locked save that takes longer than the app waits.
// The file goes to FOLDER/locked.endstate.
// `set-up` opens that file with the password, ends the app during such a look, opens it again, sets up and ends the app.
// After each end of the app no readable part of the save may be left, other than the copy of a setup that began and the
// saves that Endstate keeps on this computer.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';

import { AppSession, hermeticHome, sleep, startDriver, waitUntil, windowsApp } from '../linux-webdriver.mjs';
import { Checks } from './checks.mjs';
import { isLocked, readableSaves } from './readable-saves.mjs';
import { cardOf, keepEvidence, lookedAgain, MINUTE, press, pressTestId, runSetup, takeOnly, typeInto, waitForHeading } from './screens.mjs';

const half = process.argv[2];
const { values: options } = parseArgs({ args: process.argv.slice(3), options: { app: { type: 'string' }, driver: { type: 'string' }, save: { type: 'string' }, out: { type: 'string' } } });
const isWindows = half === 'save';
if (!['save', 'set-up'].includes(half) || !options.app || !options.out || !(isWindows ? options.driver : options.save)) {
  console.error('usage: locked-save.mjs save --app PATH --driver PATH --out FOLDER | set-up --app PATH --save FILE --out FOLDER');
  process.exit(2);
}
if (process.platform !== (isWindows ? 'win32' : 'linux') || process.env.RUNNER_ENVIRONMENT !== 'github-hosted') {
  console.error('This installs a program and closes the app, so it runs on a hosted computer alone.');
  process.exit(2);
}

// All of this is invented.
const PASSWORD = 'seven quiet lamps';
const SECRET = '# Invented for the locked save';
const SETTINGS = `${SECRET}\n--style=numbers\n`;
const PROGRAM = { winget: 'sharkdp.bat', name: '^bat\\b' };

const LOCK = /endstate(?:-engine)?(?:\.exe)?"? lock /;
const LOOK = /endstate(?:-engine)?(?:\.exe)?"? apply .*--dry-run/;
const APP = isWindows ? 'endstate-gui.exe' : 'endstate-gui';

const checks = new Checks();
const { home, env } = isWindows ? {} : hermeticHome();
mkdirSync(options.out, { recursive: true });
const started = Date.now() - 1000;

// ── The processes of the app and of its engine ─────────────────────────────────────────────────────────────────

let seen = [];
let watcher;
if (isWindows) {
  // One question to Windows takes a moment and a new PowerShell takes seconds, so one PowerShell asks again and again.
  watcher = spawn('pwsh', ['-NoProfile', '-Command', `while ($true) {
    $all = @(Get-CimInstance Win32_Process -Filter "Name='endstate.exe' OR Name='endstate-gui.exe'" | ForEach-Object { @{ id = $_.ProcessId; name = $_.Name; says = "$($_.CommandLine)" } })
    [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject $all))
  }`], { stdio: ['ignore', 'pipe', 'inherit'] });
  createInterface({ input: watcher.stdout }).on('line', (line) => { seen = JSON.parse(line); });
}
const processes = () => {
  if (isWindows) {
    if (watcher.exitCode !== null) throw Object.assign(new Error('nothing watches the processes any more'), { final: true });
    return seen;
  }
  return readdirSync('/proc').filter((id) => /^\d+$/.test(id)).flatMap((id) => {
    try {
      const says = readFileSync(`/proc/${id}/cmdline`, 'utf8').replaceAll('\0', ' ');
      const name = says.split(' ')[0].split('/').pop();
      return ['endstate-gui', 'endstate-engine'].includes(name) ? [{ id, name, says }] : [];
    } catch {
      return []; // it ended while this read it
    }
  });
};

// Stops a run where it is and lets it go on. So a look takes longer than the app waits at its end, on a computer of any speed.
let pauser;
if (isWindows) {
  pauser = spawn('pwsh', ['-NoProfile', '-Command', `
    $nt = Add-Type -PassThru -Name Nt -Namespace Check -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h); [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr h);'
    while ($line = [Console]::In.ReadLine()) {
      $verb, $id = $line.Split(' ')
      $handle = (Get-Process -Id $id).Handle
      [Console]::Out.WriteLine($(if ($verb -eq 'pause') { $nt::NtSuspendProcess($handle) } else { $nt::NtResumeProcess($handle) }))
    }`], { stdio: ['pipe', 'pipe', 'inherit'] });
}
async function tell(verb, id) {
  if (!isWindows) return void process.kill(Number(id), verb === 'pause' ? 'SIGSTOP' : 'SIGCONT');
  const answer = new Promise((resolve) => { pauser.stdout.once('data', (said) => resolve(String(said).trim())); });
  pauser.stdin.write(`${verb} ${id}\n`);
  const said = await Promise.race([answer, sleep(30_000)]);
  if (said !== '0') throw new Error(`Windows could not ${verb} the run: ${said}`);
}

const isAppOpen = () => processes().some(({ name }) => name === APP);
const runs = () => processes().filter(({ name }) => name !== APP);
const engineIsDone = (what, timeoutMs) => waitUntil(what, () => runs().length === 0, { timeoutMs, intervalMs: 100, stopOn: (error) => error.final });

// ── The app ────────────────────────────────────────────────────────────────────────────────────────────────────

let driver;
let session;

async function openApp() {
  session = await AppSession.launch(driver, { binary: options.app, ...(isWindows && { capabilities: windowsApp }) });
  // The driver answers before the page of the app is there.
  await waitUntil('the first page', () => session.testId('intent-save'), { timeoutMs: 2 * MINUTE });
}

// On Windows the window gets the message of its own close button. Linux has no window manager here, so the page asks for the
// end as it does after the question "Close anyway".
function askToClose() {
  if (!isWindows) return void session.invoke('plugin:process|exit', { code: 0 }).catch(() => {});
  const said = spawnSync('taskkill', ['/IM', APP], { encoding: 'utf8' });
  if (said.status !== 0) throw new Error(`Windows could not ask the window to close: ${said.stderr}`);
}

// Closes the app and waits until it and every run of its engine are gone. Returns how long each took, in milliseconds.
async function closeApp(during, isPaused = false) {
  const before = Date.now();
  askToClose();
  await waitUntil('the app to end', () => !isAppOpen(), { timeoutMs: MINUTE, intervalMs: 50, stopOn: (error) => error.final });
  const app = Date.now() - before;
  const outlived = during !== undefined && runs().some(({ id }) => id === during);
  if (outlived && isPaused) await tell('resume', during);
  await engineIsDone('the engine to end after the app', 10 * MINUTE);
  const engine = Date.now() - before;
  await session.quit();
  session = undefined;
  console.log(`    the app ended after ${app} ms, and its engine after ${engine} ms`);
  return outlived;
}

// Presses something that starts a run of the engine, and closes the app as soon as that run is there. With `pauses` the run
// stands still until the app is gone. Returns whether the run was there longer than the app.
async function closeDuring(run, start, { pauses = false } = {}) {
  await start();
  const { id } = await waitUntil(`the run ${run}`, () => runs().find(({ says }) => run.test(says)), { timeoutMs: MINUTE, intervalMs: 10, stopOn: (error) => error.final });
  if (pauses) await tell('pause', id);
  return closeApp(id, pauses);
}

// The one save of the list that says that it is locked.
async function openLocked() {
  await pressTestId(session, 'intent-setup', 2 * MINUTE);
  // The page can have read the saves before this one was there. It reads them again when a person comes back to the window.
  await session.read("window.dispatchEvent(new Event('focus'));");
  const card = await waitUntil('the locked save in the list', () => session.read(
    "return [...document.querySelectorAll('li[data-testid^=profile-card-]')].find((one) => /Locked, from /.test(one.innerText))?.dataset.testid;"), { timeoutMs: 2 * MINUTE });
  const { button } = await cardOf(session, card);
  await session.click(button);
  await typeInto(session, 'Password', PASSWORD);
  return () => press(session, 'Open');
}

const among = (paths, folder) => paths.filter((path) => path.startsWith(`${folder}${sep}`));
const isLeft = (paths) => paths.map((path) => `a readable part of the save is left at ${path}`);

// ── On Windows ─────────────────────────────────────────────────────────────────────────────────────────────────

async function saveOnWindows() {
  checks.step('prepare a Windows computer with one program');
  const winget = (...args) => spawnSync('winget', [...args, '--id', PROGRAM.winget, '--exact', '--source', 'winget', '--accept-source-agreements', '--disable-interactivity'], { encoding: 'utf8', timeout: 10 * MINUTE });
  const said = winget('install', '--silent', '--accept-package-agreements').stdout;
  if (winget('list').status !== 0) throw new Error(`the check could not install ${PROGRAM.winget}, so this says nothing of the app: ${said}`);
  const own = join(process.env.APPDATA, 'bat', 'config');
  mkdirSync(dirname(own), { recursive: true });
  writeFileSync(own, SETTINGS);

  driver = await startDriver({ port: 4444, command: options.driver });
  await openApp();
  const folder = await session.invoke('get_default_profiles_directory');
  const captures = await session.invoke('get_capture_cache_directory');
  const kept = join(process.env.LOCALAPPDATA, 'Endstate', 'saves');
  const readable = () => readableSaves([process.env.LOCALAPPDATA, process.env.APPDATA, folder, realpathSync.native(tmpdir())], { secrets: [SECRET], since: started, except: [own, kept] });
  const saves = () => (existsSync(folder) ? readdirSync(folder).filter((name) => /\.endstate|^Endstate locks/.test(name)) : []);

  const toTheLock = async () => {
    await pressTestId(session, 'intent-save', 2 * MINUTE);
    await waitForHeading(session, /^Save \d/, { timeoutMs: 25 * MINUTE });
    const [found] = await takeOnly(session, [PROGRAM.name]);
    if (found.length !== 1) throw new Error(`the page has ${found.length} apps with the name ${PROGRAM.name}`);
    await press(session, 'Save');
    await waitForHeading(session, /^Lock the file with a password$/, { timeoutMs: 10 * MINUTE });
    await typeInto(session, 'Password', PASSWORD);
    await typeInto(session, 'Type it again', PASSWORD);
  };

  checks.step('close the app during a lock');
  for (let attempt = 1; ; attempt += 1) {
    await toTheLock();
    checks.report('the capture is readable while the page holds it', among(readable(), captures).length > 0 ? [] : ['the search finds no capture, so it would find none that is left either']);
    await closeDuring(LOCK, () => press(session, 'Lock and save'));
    const made = saves();
    await openApp();
    // A lock that was done before the app closed is no lock that the end of the app met.
    if (made.length !== 1 || !isLocked(join(folder, made[0])) || attempt === 3) {
      checks.report('no file is at the chosen place', made.map((name) => `${name} is there`));
      break;
    }
    console.log('    the lock was done before the app closed, so this goes once more');
    rmSync(join(folder, made[0]));
  }
  checks.report('nothing readable is left after that', isLeft(readable()));

  checks.step('save with a password');
  await toTheLock();
  await press(session, 'Lock and save');
  await waitUntil('the page after the save', async () => {
    const error = await session.testId('save-flow-error');
    if (error) throw Object.assign(new Error(await session.text(error)), { final: true });
    return session.testId('save-receipt');
  }, { timeoutMs: 5 * MINUTE, intervalMs: 500, stopOn: (error) => error.final });
  await waitForHeading(session, /locked/, { timeoutMs: MINUTE });
  const [name, ...others] = saves();
  checks.report('one file is at the chosen place, and it is locked', name && others.length === 0 && isLocked(join(folder, name)) ? [] : [`the folder has ${saves().join(', ') || 'no save'}`]);
  copyFileSync(join(folder, name), join(options.out, 'locked.endstate'));
  await engineIsDone('the engine to keep the save', 5 * MINUTE);
  const held = readable();
  checks.report('the readable capture is in the folder of the app and nowhere else', held.length > 0 && among(held, captures).length === held.length ? [] : [`readable: ${held.join(', ') || 'nothing'}`]);
  await closeApp();
  checks.report('nothing readable is left after the app closed', isLeft(readable()));

  checks.step('close the app during the look at the locked save');
  await openApp();
  const outlived = await closeDuring(LOOK, await openLocked(), { pauses: true });
  checks.report('the look went on without the app', outlived ? [] : ['the look ended before the app did']);
  checks.report('nothing readable is left after the look ended', isLeft(readable()));
}

// ── On Linux ───────────────────────────────────────────────────────────────────────────────────────────────────

async function setUpOnLinux() {
  const own = join(env.XDG_CONFIG_HOME, 'bat', 'config');
  const kept = join(env.XDG_DATA_HOME, 'endstate', 'saves');
  const readable = () => readableSaves([tmpdir()], { secrets: [SECRET], since: started, except: [own, kept] });

  checks.step('bring the locked save to a Linux computer');
  checks.report('the file is locked', isLocked(options.save) ? [] : ['the file from Windows is not locked']);
  driver = await startDriver({ port: 4444, env });
  await openApp();
  const folder = await session.invoke('get_default_profiles_directory');
  if (!folder.startsWith(home)) throw new Error(`the saves are at ${folder}, which is outside the throwaway home`);
  mkdirSync(folder, { recursive: true });
  const name = 'From Windows (locked).endstate';
  copyFileSync(options.save, join(folder, name));

  checks.step('end the app during the look at the locked save');
  const outlived = await closeDuring(LOOK, await openLocked(), { pauses: true });
  checks.report('the look went on without the app', outlived ? [] : ['the look ended before the app did']);
  checks.report('nothing readable is left after the look ended', isLeft(readable()));

  checks.step('open it again and look at it');
  await openApp();
  await lookedAgain(session, await openLocked());
  const opened = readable();
  const places = new Set(opened.map((path) => path.match(/^.*\/opened-saves\/[^/]+/)?.[0]));
  checks.report('the readable copy is in one folder of the app and nowhere else', places.size === 1 && !places.has(undefined) ? [] : [`readable: ${opened.join(', ') || 'nothing'}`]);
  const [copy] = places;
  checks.report('the page says that a readable copy is there', (await session.pageText()).includes('A copy without a password is in Endstate’s own folder. It goes after you leave this save or close Endstate') ? [] : ['the page does not say it']);

  checks.step('set it up with its settings');
  const BRING = /^Bring back /;
  await lookedAgain(session, () => press(session, BRING, { selector: '[role=switch]' }));
  await runSetup(session);
  checks.report('the program is installed', existsSync(join(env.XDG_STATE_HOME, 'endstate', 'nix-profile', 'bin', 'bat')) ? [] : [`bat is not there. The page says: ${(await session.pageText()).slice(0, 800)}`]);
  checks.report('its settings are there', existsSync(own) && readFileSync(own, 'utf8').includes(SECRET) ? [] : [`${own} does not have them`]);
  checks.report('the result names the copy', (await session.pageText()).includes('A copy of your save, without a password') ? [] : ['the result does not name it']);

  checks.step('end the app after the setup');
  await closeApp();
  const left = readable();
  checks.report('the copy of the setup stays, with its mark', existsSync(join(copy, 'setup-started')) && among(left, copy).length > 0 ? [] : ['it is gone']);
  checks.report('nothing else readable is left', isLeft(left.filter((path) => !path.startsWith(`${copy}/`))));
}

try {
  await (isWindows ? saveOnWindows() : setUpOnLinux());
} catch (error) {
  checks.stop(error);
} finally {
  if (session && checks.failed.length > 0) await keepEvidence(session, join(options.out, 'evidence'), half, isWindows ? join(process.env.LOCALAPPDATA, 'Endstate') : home);
  await session?.quit();
  await driver?.stop();
  watcher?.kill();
  pauser?.kill();
}
process.exit(checks.finish(isWindows ? 'The locked save on Windows' : 'The locked save on Linux'));
