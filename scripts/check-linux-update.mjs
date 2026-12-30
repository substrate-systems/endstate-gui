// Proves what a Linux app does with an update that it finds, through the button that a person presses.
//
// An AppImage updates itself: version N finds version N+1, downloads and installs it with its own updater,
// relaunches, and the relaunched process is N+1. In a folder that cannot be written it offers the download.
// An installed deb always offers the download: it opens the release page, fetches no installer and starts none.
//
//   node scripts/check-linux-update.mjs <deb|appimage> --binary PATH --served DIR --from N --to N+1 --port PORT
//
// Run it under a virtual display with WebKitWebDriver on PATH. `--binary` is the installed app (a deb's
// /usr/bin/endstate-gui) or the AppImage file. `--served` holds N+1's installer and its `.sig` file, which the
// local endpoint serves. N was built with an updater override that points at 127.0.0.1:PORT, trusts the
// throwaway key that signed N+1, and allows plain http. The shipped configuration has none of these.
//
// The script drives the shipped buttons through WebDriver, so the release binary needs no test-only trigger.
// The relaunch ends the WebDriver session, so the script then watches the operating system: the new process
// runs N+1's executable. A second WebDriver session on the AppImage reads N+1's own version.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { AppSession, hermeticHome, isRunning, processesNamed, runningImage, sha256File, sleep, startDriver, waitUntil } from './linux-webdriver.mjs';

const APP = 'endstate-gui';
const RELEASE_PAGE = 'https://github.com/substrate-systems/endstate-gui/releases/latest';
const kind = process.argv[2];
const { values: options } = parseArgs({
  args: process.argv.slice(3),
  options: {
    binary: { type: 'string' },
    served: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    port: { type: 'string' },
  },
});
if (!['deb', 'appimage'].includes(kind) || ['binary', 'served', 'from', 'to', 'port'].some(name => !options[name])) {
  console.error('usage: check-linux-update.mjs <deb|appimage> --binary PATH --served DIR --from N --to N+1 --port PORT');
  process.exit(2);
}
const { binary, served, from, to } = options;
const port = Number(options.port);

const step = message => console.log(`==> ${message}`);

function run(command, args, spawnOptions = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...spawnOptions });
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited ${result.status}: ${result.error ?? result.stderr}`);
  return result.stdout;
}

// The app inside an AppImage, extracted without running it.
async function packagedAppSha256(file) {
  const directory = mkdtempSync(join(tmpdir(), 'packaged-app-'));
  chmodSync(file, 0o755);
  // The AppImage runs with another working directory, so its path must not be relative.
  run(resolve(file), ['--appimage-extract', `usr/bin/${APP}`], { cwd: directory });
  return sha256File(join(directory, 'squashfs-root/usr/bin', APP));
}

function fail(message) {
  throw new Error(message);
}

const installers = readdirSync(served).filter(name => name.endsWith('.deb') || name.endsWith('.AppImage'));
const appImageName = installers.find(name => name.endsWith('.AppImage'));
const debName = installers.find(name => name.endsWith('.deb'));
if (!appImageName || !debName) fail(`${served} must hold one .deb and one .AppImage; found ${installers.join(', ') || 'nothing'}`);
const signatureOf = name => readFileSync(join(served, `${name}.sig`), 'utf8').trim();

// Both installers are offered, as in a release, so that the app has to pick its own. The generic entry names the
// AppImage, as a release's does.
const endpoint = `http://127.0.0.1:${port}`;
const entry = name => ({ signature: signatureOf(name), url: `${endpoint}/${name}` });
const latest = {
  version: to,
  notes: 'Throwaway build for the in-app update check.',
  pub_date: new Date().toISOString(),
  platforms: {
    'linux-x86_64': entry(appImageName),
    'linux-x86_64-appimage': entry(appImageName),
    'linux-x86_64-deb': entry(debName),
  },
};

const requests = [];
const server = createServer((request, response) => {
  requests.push(request.url);
  const path = decodeURIComponent(new URL(request.url, endpoint).pathname.slice(1));
  if (path === 'latest.json') {
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(latest));
  } else if (installers.includes(path)) {
    const body = readFileSync(join(served, path));
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length }).end(body);
  } else {
    response.writeHead(404).end();
  }
});

// The app keeps its state under a throwaway home, so the run touches nothing of the runner's own.
const { home, env } = hermeticHome();

// Stand-ins come first on the app's PATH and write down each call: the opener for the release page, and what an
// install would start to gain administrator rights or to ask for a password. They open nothing and grant nothing.
const standIns = join(home, 'stand-ins');
const callLog = join(home, 'calls');
mkdirSync(standIns);
for (const name of ['xdg-open', 'pkexec', 'sudo', 'zenity', 'kdialog']) {
  const answer = name === 'xdg-open' ? 0 : 1;
  writeFileSync(join(standIns, name), `#!/bin/sh\nprintf '%s\\n' "${name} $*" >> '${callLog}'\nexit ${answer}\n`, { mode: 0o755 });
}
env.PATH = `${standIns}:${process.env.PATH}`;
const calls = () => (existsSync(callLog) ? readFileSync(callLog, 'utf8').trim().split('\n') : []);

async function stopApps() {
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    for (const pid of processesNamed(APP)) {
      try {
        process.kill(pid, signal);
      } catch {
        // The process ended after the scan.
      }
    }
    if (await waitUntil('the app to stop', () => processesNamed(APP).length === 0, { timeoutMs: 10_000 }).catch(() => false)) return;
  }
}

let driver;
let sessions = 0;
async function launch() {
  driver = await startDriver({ port: 4444 + sessions++, env });
  return AppSession.launch(driver, { binary });
}
async function closeDriver() {
  await driver?.stop();
  driver = undefined;
}

// What the start screen says of the new version: the words of the line with their button, and the version, which a person
// sees who points at the line.
const offerLine = session => session.read(`
  const line = document.querySelector('[data-testid=start-line-own-update]');
  return line?.getClientRects().length ? { says: line.innerText.replace(/\\s+/g, ' ').trim(), title: line.title } : null;`);

// Starts N and waits for the offer of N+1 with this one button.
async function offerOf(label, notOffered) {
  const session = await launch();
  const reported = await session.invoke('plugin:app|version');
  if (reported !== from) fail(`the launched app reports version ${reported}, not ${from}`);
  const button = await waitUntil(`the "${label}" button`, () => session.button(label), { timeoutMs: 120_000 });
  const offer = await offerLine(session);
  if (offer?.says !== `A new version of Endstate is ready ${label}`) fail(`the start screen does not offer the update with "${label}": ${offer?.says ?? (await session.pageText()).slice(0, 300)}`);
  if (offer.title !== `Version ${to}`) fail(`the update offer does not name ${to}: ${offer.title || 'it names no version'}`);
  if (await session.button(notOffered)) fail(`the app also offers "${notOffered}"`);
  return { session, button };
}

// The offer is a line that slides in, and WebKit refuses a click on it as "not interactable" until it settles.
// Retry only that refusal, and return any other error: a restart ends the WebDriver session, so a click on
// "Restart to update" can end in an error that is not a failure.
async function press({ session, button }) {
  let clickError = null;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    clickError = await session.click(button).then(() => null, error => error);
    if (!clickError || !/not interactable/.test(clickError.message)) break;
    await sleep(500);
  }
  return clickError;
}

async function offersOnlyTheDownload() {
  step(`launch ${from} and wait for it to offer ${to} as a download`);
  const offer = await offerOf('Download', 'Restart to update');
  const pids = processesNamed(APP);
  if (pids.length === 0) fail('no running app process');

  step('press Download');
  const clickError = await press(offer);
  if (clickError) throw clickError;
  await waitUntil('the release page to open', () => calls().includes(`xdg-open ${RELEASE_PAGE}`), { timeoutMs: 30_000 });
  await sleep(10_000);

  const started = calls().filter(call => call !== `xdg-open ${RELEASE_PAGE}`);
  if (started.length > 0) fail(`the app started ${started.join(', ')}`);
  if (!pids.every(pid => isRunning(pid))) fail('the app did not stay up');
  const installed = run('dpkg-query', ['-W', '-f=${Version}', 'endstate']).trim();
  if (installed !== from) fail(`dpkg reports endstate ${installed}, not ${from}`);
  step(`${from} offered ${to} as a download and installed nothing; requests: ${requests.join(' ')}`);
}

async function updatesItself() {
  const toSha256 = await packagedAppSha256(join(served, appImageName));
  const servedInstallerSha256 = await sha256File(join(served, appImageName));
  const fromSha256 = await packagedAppSha256(binary);
  if (fromSha256 === toSha256) fail('versions N and N+1 hold the same executable, so the check could not tell them apart');

  step(`launch ${from} in a folder that cannot be written and wait for it to offer the download`);
  const folder = dirname(resolve(binary));
  chmodSync(folder, 0o555);
  try {
    await offerOf('Download', 'Restart to update');
    await closeDriver();
    await stopApps();
  } finally {
    chmodSync(folder, 0o755);
  }

  step(`launch ${from} in a folder of its own and wait for it to offer the install`);
  const offer = await offerOf('Restart to update', 'Download');
  const { session } = offer;
  const oldPids = processesNamed(APP);
  if (oldPids.length === 0) fail('no running app process to update');
  const oldImage = await runningImage(oldPids[0]);
  if (oldImage.sha256 !== fromSha256) fail(`the running app is not the ${from} executable`);

  step('press Restart to update');
  const clickError = await press(offer);
  if (clickError) console.error(`the click ended with: ${clickError.message}`);
  let relaunched;
  try {
    relaunched = await waitUntil('a relaunched app process', () => {
      const fresh = processesNamed(APP).filter(pid => !oldPids.includes(pid));
      return fresh.length > 0 ? fresh : null;
    }, { timeoutMs: 300_000, intervalMs: 1_000 });
  } catch (error) {
    // The screen says whether the download or the install failed, so print it with the timeout.
    const page = await session.pageText().catch(pageError => `unreadable (${pageError.message})`);
    fail(`${error.message}; the app shows: ${page.slice(0, 600)}`);
  }
  const newImage = await runningImage(relaunched[0]);
  if (newImage.sha256 !== toSha256) fail(`the relaunched process does not run the ${to} executable (${newImage.path})`);
  await waitUntil('the old process to exit', () => oldPids.every(pid => !isRunning(pid)), { timeoutMs: 30_000 });
  await sleep(10_000);
  for (const pid of relaunched) if (!isRunning(pid)) fail(`the relaunched process ${pid} did not stay up`);

  if (await sha256File(binary) !== servedInstallerSha256) fail(`the AppImage at ${binary} is not the served ${to} AppImage`);

  step(`start the AppImage again and read its version`);
  await closeDriver();
  await stopApps();
  const again = await launch();
  const updated = await again.invoke('plugin:app|version');
  if (updated !== to) fail(`the AppImage reports version ${updated}, not ${to}`);
  if (calls().length > 0) fail(`the app started ${calls().join(', ')}`);
  step(`${from} updated itself to ${to}; requests: ${requests.join(' ')}`);
}

try {
  step(`serve ${to} for ${kind} on ${endpoint}`);
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  if (kind === 'deb') await offersOnlyTheDownload();
  else await updatesItself();

  const checks = requests.filter(url => url.startsWith('/latest.json'));
  const parameter = (url, name) => new URL(url, endpoint).searchParams.get(name);
  if (!checks.some(url => parameter(url, 'current') === from)) fail(`${from} never checked the endpoint: ${requests.join(' ')}`);
  for (const url of checks) {
    if (parameter(url, 'bundle') !== kind) fail(`an update check reports bundle ${parameter(url, 'bundle')}, not ${kind}: ${url}`);
  }
  const downloads = requests.filter(url => installers.includes(decodeURIComponent(url.slice(1))));
  const expected = kind === 'deb' ? [] : [`/${appImageName}`];
  if (decodeURIComponent(downloads.join(' ')) !== expected.join(' ')) {
    fail(`expected the downloads ${expected.join(' ') || 'none'}, saw ${downloads.join(' ') || 'none'}`);
  }
} catch (error) {
  console.error(`::error::${error.message}`);
  console.error(`requests: ${requests.join(' ') || 'none'}`);
  console.error(`app processes: ${processesNamed(APP).join(' ') || 'none'}`);
  process.exitCode = 1;
} finally {
  await closeDriver();
  await stopApps();
  server.close();
}
