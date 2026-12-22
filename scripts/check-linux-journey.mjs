// Drives an installed Linux package through the journey a person takes: set up from a profile, verify the setup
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

const MINUTE = 60_000;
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

// The page's lines that match, for the log: a person reading it sees what the screens said.
async function logLines(session, pattern) {
  const lines = (await session.pageText()).split('\n').map(line => line.trim()).filter(line => pattern.test(line));
  console.log(`    screen: ${lines.join(' | ')}`);
}

async function pressButton(session, label) {
  const button = await waitUntil(`the "${label}" button`, () => session.button(label), { timeoutMs: MINUTE });
  await session.click(button);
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

  await session.click(await waitUntil('the Settings button', () => session.find('css selector', 'button[title="Settings"]'), { timeoutMs: MINUTE }));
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
  const setup = await waitUntil('the "Set up this computer" entry', () => session.testId('intent-setup'), { timeoutMs: 2 * MINUTE });

  step('import the stand-in profile');
  const profilesDir = await session.invoke('get_default_profiles_directory');
  if (!profilesDir.startsWith(home)) fail(`the profiles folder ${profilesDir} is outside the throwaway home`);
  const content = JSON.stringify({ version: 1, name: 'ci-stand-in', apps: [{ id: 'hello', refs: { linux: 'hello' } }] });
  const profilePath = await session.invoke('import_profile_text', { content, fileName: 'ci-stand-in.jsonc', profilesDir });
  const profileName = basename(profilePath, extname(profilePath));

  step('preview the setup');
  await session.click(setup);
  // The screen lists profiles when it opens, and it opened before this one existed.
  await pressButton(session, 'Refresh');
  await session.click(await waitUntil('the stand-in profile card', () => session.testId(`profile-card-${profileName}`), { timeoutMs: MINUTE }));
  await session.waitForText('the setup preview', { done: [/Preview complete(?!d)/], failed: ['Preview completed with errors', 'Preview result unknown'], timeoutMs: 10 * MINUTE });
  const apply = await session.testId('setup-flow-apply');
  if (!apply) fail(`the preview offers no "Apply changes": ${(await session.pageText()).slice(0, 1500)}`);
  if (existsSync(helloPath)) fail('the package is installed before the setup ran');

  step('apply the setup');
  await session.click(apply);
  await session.waitForText('the setup result', {
    done: ['Setup complete'],
    failed: ['Setup failed', 'Setup completed with errors', 'Setup partially completed', 'Setup result unknown'],
    timeoutMs: 10 * MINUTE,
  });
  const said = helloSays();
  if (said !== 'Hello, world!') fail(`the installed package does not run: ${said}`);
  console.log(`    ${helloPath} says: ${said}`);

  step('verify the setup');
  await pressButton(session, 'Verify setup');
  await session.waitForText('the verification result', {
    done: [/Verification complete(?!,)/],
    failed: ['Verification found issues', 'Verification incomplete', 'Verification unavailable', 'Verification result unavailable'],
    timeoutMs: 5 * MINUTE,
  });
  await logLines(session, /Verification|checks passed|apps? passed/);

  step('undo the setup');
  await pressButton(session, 'Preview undo');
  await session.waitForText('the undo preview', { done: ['Undo preview'], failed: ['Undo preview unavailable'], timeoutMs: 5 * MINUTE });
  await pressButton(session, 'Confirm undo');
  await session.waitForText('the undo result', {
    done: [/\bUndo finished\b/],
    failed: ['Partly undone', 'Nothing was undone', 'Undo ran into a problem', 'Undo result unavailable'],
    timeoutMs: 10 * MINUTE,
  });
  await logLines(session, /^Und|Removed|returned/);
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
