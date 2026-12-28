// Drives an installed Linux package through the journey a person takes: set up from a profile, check the setup
// and undo it, all through the shipped screens and the packaged engine.
//
//   node scripts/check-linux-journey.mjs <deb|appimage> --binary PATH
//
// Run it under a virtual display with WebKitWebDriver and Nix on PATH. `--binary` is the installed app (a deb's
// /usr/bin/endstate-gui) or the AppImage file. The app runs with a throwaway home and XDG folders, so the run
// reads and writes none of the runner's own state; the last step proves nothing leaked into it.
//
// The profile installs one small package into the engine's own Nix profile. The AppImage leg also asks the engine
// to register a schedule: an AppImage runs from a mount that disappears when the app closes, so the engine must
// refuse, and nothing may point into that mount.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { parseArgs } from 'node:util';

import { EPHEMERAL_EXECUTABLE_REASON } from './packaged-engine-checks.mjs';
import { AppSession, hermeticHome, processesNamed, startDriver, waitUntil } from './linux-webdriver.mjs';
import { groupProblems, rowsOf } from './move/checks.mjs';
import { checkSetup, MINUTE, openSave, press, pressTestId, readList, runSetup, undo } from './move/screens.mjs';

const APP = 'endstate-gui';
const kind = process.argv[2];
const { values: options } = parseArgs({ args: process.argv.slice(3), options: { binary: { type: 'string' } } });
if (!['deb', 'appimage'].includes(kind) || !options.binary) {
  console.error('usage: check-linux-journey.mjs <deb|appimage> --binary PATH');
  process.exit(2);
}
const { binary } = options;

const step = message => console.log(`==> ${message}`);
const fail = message => {
  throw new Error(message);
};

const runnerHome = homedir();
// Everything the run creates in the runner's own home is newer than this file.
const marker = join(mkdtempSync(join(tmpdir(), 'journey-')), 'start');
writeFileSync(marker, '');

const { home, env } = hermeticHome();
const nixProfile = join(env.XDG_STATE_HOME, 'endstate', 'nix-profile');
const helloPath = join(nixProfile, 'bin', 'hello');

// What the app's own engine says to a command, the way the screens ask it.
async function engine(session, ...args) {
  const result = await session.invoke('endstate_exec', { exe: '__bundled__', args });
  return { ...result, envelope: JSON.parse(result.stdout) };
}

function helloSays() {
  const result = spawnSync(helloPath, [], { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : `exited ${result.status}: ${result.stderr}`;
}

// A schedule that registers from an AppImage would point at its mount, which is gone after the app closes.
async function checkAppImageSchedule(session, profilePath) {
  step('an AppImage cannot register a schedule');
  const appDir = readFileSync(`/proc/${processesNamed(APP)[0]}/environ`, 'utf8').split('\0').find(entry => entry.startsWith('APPDIR='))?.slice('APPDIR='.length);
  if (!appDir) fail('the launched AppImage has no APPDIR, so it did not run as an AppImage');

  await press(session, 'Settings');
  const block = await waitUntil('the schedule registration block', () => session.testId('continuous-protection-registration-block'), { timeoutMs: MINUTE });
  const shown = await session.text(block);
  if (!shown.includes('Scheduled checks cannot be turned on from an AppImage.')) fail(`the Settings screen explains the block as: ${shown}`);

  const enable = await engine(session, 'schedule', 'enable', '--manifest', profilePath, '--json');
  const error = enable.envelope.error;
  if (enable.exitCode === 0 || enable.envelope.success !== false) fail(`the engine registered a schedule from the AppImage: ${enable.stdout}`);
  if (error?.code !== 'NOT_SUPPORTED' || error.detail?.reason !== EPHEMERAL_EXECUTABLE_REASON) fail(`the engine refused for another reason: ${enable.stdout}`);
  if (!String(error.detail.executable).startsWith(`${appDir}/`)) fail(`the refused executable is not inside the AppImage mount ${appDir}: ${error.detail.executable}`);

  console.log(`    the engine refused: ${error.code} ${error.detail.reason} for ${error.detail.executable}`);

  const status = await engine(session, 'schedule', 'status', '--json');
  if (status.envelope.data?.enabled !== false) fail(`a schedule is enabled after the refusal: ${status.stdout}`);

  const units = join(env.XDG_CONFIG_HOME, 'systemd', 'user');
  const written = existsSync(units) ? readdirSync(units) : [];
  if (written.length > 0) fail(`the refusal still wrote scheduler units: ${written.join(', ')}`);
  const crontab = spawnSync('crontab', ['-l'], { encoding: 'utf8' });
  if (/endstate|\.mount_|appimage_extracted/i.test(crontab.stdout ?? '')) fail(`the runner's crontab names Endstate or the AppImage mount:\n${crontab.stdout}`);
}

// Nothing the run did may show up in the runner's own home.
function checkRunnerHomeUntouched() {
  step("the runner's own home holds no new Endstate state");
  const found = spawnSync('find', [runnerHome, '-path', join(runnerHome, 'work'), '-prune', '-o', '-newer', marker, '-iname', '*endstate*', '-print'], { encoding: 'utf8' }).stdout.trim();
  if (found) fail(`the run wrote into the runner's own home:\n${found}`);
}

let driver;
let session;
try {
  step(`launch the installed ${kind}`);
  driver = await startDriver({ port: 4444, env });
  session = await AppSession.launch(driver, { binary });
  await waitUntil('the "Set up this computer" entry', () => session.testId('intent-setup'), { timeoutMs: 2 * MINUTE });

  // An installed package opens the links with its own desktop entry. An AppImage has to make one.
  const linkEntry = join(env.XDG_DATA_HOME, 'applications', 'endstate-gui-handler.desktop');
  if (existsSync(linkEntry) !== (kind === 'appimage')) fail(`the ${kind} ${kind === 'appimage' ? 'made no' : 'made a needless'} link handler at ${linkEntry}`);

  step('import the stand-in profile');
  const profilesDir = await session.invoke('get_default_profiles_directory');
  if (!profilesDir.startsWith(home)) fail(`the profiles folder ${profilesDir} is outside the throwaway home`);
  const content = JSON.stringify({ version: 1, name: 'ci-stand-in', apps: [{ id: 'hello', refs: { linux: 'hello' } }] });
  const profilePath = await session.invoke('import_profile_text', { content, fileName: 'ci-stand-in.jsonc', profilesDir });
  const profileName = basename(profilePath, extname(profilePath));

  step('look at the setup');
  await pressTestId(session, 'intent-setup');
  // The page read the saves before this one existed. It reads them again when a person comes back to the window.
  await session.read("window.dispatchEvent(new Event('focus'));");
  await openSave(session, `profile-card-${profileName}`);
  const wrong = groupProblems(await readList(session, 'In this setup'));
  if (wrong.length > 0) fail(wrong.join('\n'));
  if (existsSync(helloPath)) fail('the package is installed before the setup ran');

  step('run the setup');
  await runSetup(session);
  const [app, ...others] = rowsOf((await readList(session, 'The result')).groups);
  if (app?.group !== 'Installed' || others.length > 0) fail(`the result does not show one installed app: ${(await session.pageText()).slice(0, 1500)}`);
  const said = helloSays();
  if (said !== 'Hello, world!') fail(`the installed package does not run: ${said}`);
  console.log(`    ${helloPath} says: ${said}`);

  step('check the setup');
  const found = await checkSetup(session);
  if (!found.includes('Everything that was checked is here')) fail(`the check says: ${found}`);

  step('undo the setup');
  const end = await undo(session, 'Undo this setup');
  if (end !== 'Undo finished') fail(`the undo ended with "${end}"`);
  if (existsSync(helloPath)) fail('the package is still installed after the undo');

  if (kind === 'appimage') await checkAppImageSchedule(session, profilePath);

  await session.quit();
  await driver.stop();
  driver = undefined;
  checkRunnerHomeUntouched();
  step(`the ${kind} set up, verified and undid the stand-in profile`);
} catch (error) {
  console.error(`::error::${error.message}`);
  process.exitCode = 1;
} finally {
  await driver?.stop();
  for (const pid of processesNamed(APP)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // The process ended after the scan.
    }
  }
}
