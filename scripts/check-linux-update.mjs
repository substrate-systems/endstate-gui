// Proves that an installed Linux app updates itself: the installed version N finds version N+1, downloads and
// installs it with its own updater, relaunches, and the relaunched process is N+1.
//
//   node scripts/check-linux-update.mjs <deb|appimage> --binary PATH --served DIR --from N --to N+1 --port PORT
//
// Run it under a virtual display with WebKitWebDriver on PATH. `--binary` is the installed app (a deb's
// /usr/bin/endstate-gui) or the AppImage file. `--served` holds N+1's installer and its `.sig` file, which the
// local endpoint serves. N was built with an updater override that points at 127.0.0.1:PORT, trusts the
// throwaway key that signed N+1, and allows plain http. The shipped configuration has none of these.
//
// The script drives the shipped "Install and restart" button through WebDriver, so the release binary needs
// no test-only trigger. The relaunch ends the WebDriver session, so the script then watches the operating
// system: the new process runs N+1's executable. A second WebDriver session on the installed app reads N+1's
// own version.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { AppSession, hermeticHome, isRunning, processesNamed, runningImage, sha256File, sleep, startDriver, waitUntil } from './linux-webdriver.mjs';

const APP = 'endstate-gui';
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

// The app inside a package, extracted without installing or running it.
async function packagedAppSha256(file) {
  const directory = mkdtempSync(join(tmpdir(), 'packaged-app-'));
  if (kind === 'deb') {
    run('dpkg-deb', ['-x', file, directory]);
    return sha256File(join(directory, 'usr/bin', APP));
  }
  chmodSync(file, 0o755);
  // The AppImage runs with another working directory, so its path must not be relative.
  run(resolve(file), ['--appimage-extract', `usr/bin/${APP}`], { cwd: directory });
  return sha256File(join(directory, 'squashfs-root/usr/bin', APP));
}

function fail(message) {
  throw new Error(message);
}

const extension = kind === 'deb' ? '.deb' : '.AppImage';
const installers = readdirSync(served).filter(name => name.endsWith('.deb') || name.endsWith('.AppImage'));
const installerName = installers.find(name => name.endsWith(extension));
const otherName = installers.find(name => !name.endsWith(extension));
if (!installerName || !otherName) fail(`${served} must hold one .deb and one .AppImage; found ${installers.join(', ') || 'nothing'}`);
const signatureOf = name => readFileSync(join(served, `${name}.sig`), 'utf8').trim();

// Both installers are offered, as in a release, so that the app has to pick its own. The generic entry names the
// AppImage, as a release's does, so an app that read it for a deb would be handed the wrong package.
const endpoint = `http://127.0.0.1:${port}`;
const appImageName = installers.find(name => name.endsWith('.AppImage'));
const debName = installers.find(name => name.endsWith('.deb'));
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
const { env } = hermeticHome();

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

try {
  step(`serve ${to} for ${kind} on ${endpoint}`);
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  const toSha256 = await packagedAppSha256(join(served, installerName));
  const servedInstallerSha256 = await sha256File(join(served, installerName));
  const fromSha256 = kind === 'deb' ? await sha256File(binary) : await packagedAppSha256(binary);
  if (fromSha256 === toSha256) fail('versions N and N+1 hold the same executable, so the check could not tell them apart');

  step(`launch ${from} and wait for it to offer ${to}`);
  const session = await launch();
  const reported = await session.invoke('plugin:app|version');
  if (reported !== from) fail(`the launched app reports version ${reported}, not ${from}`);
  const install = await waitUntil('the "Install and restart" button', () => session.button('Install and restart'), { timeoutMs: 120_000 });
  const offer = await session.pageText();
  if (!offer.includes(`Endstate ${to} is available`)) fail(`the update offer does not name ${to}: ${offer.slice(0, 300)}`);

  const oldPids = processesNamed(APP);
  if (oldPids.length === 0) fail('no running app process to update');
  const oldImage = await runningImage(oldPids[0]);
  if (oldImage.sha256 !== fromSha256) fail(`the running app is not the installed ${from} executable`);

  step('install and restart');
  // The restart ends the WebDriver session, so the click can end in an error that is not a failure.
  // The offer is a toast that slides in, and WebKit refuses a click on it as "not interactable" until it settles.
  // Retry only that refusal. Any other error can come from the restart ending the session, which is not a failure.
  let clickError = null;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    clickError = await session.click(install).then(() => null, error => error);
    if (!clickError || !/not interactable/.test(clickError.message)) break;
    await sleep(500);
  }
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

  if (kind === 'deb') {
    const installed = run('dpkg-query', ['-W', '-f=${Version}', 'endstate']).trim();
    if (installed !== to) fail(`dpkg reports endstate ${installed}, not ${to}`);
    if (await sha256File(binary) !== toSha256) fail(`/usr/bin/${APP} is not the ${to} executable`);
  } else if (await sha256File(binary) !== servedInstallerSha256) {
    fail(`the AppImage at ${binary} is not the served ${to} AppImage`);
  }

  step(`start the installed app again and read its version`);
  await closeDriver();
  await stopApps();
  const again = await launch();
  const updated = await again.invoke('plugin:app|version');
  if (updated !== to) fail(`the installed app reports version ${updated}, not ${to}`);

  const checks = requests.filter(url => url.startsWith('/latest.json'));
  const parameter = (url, name) => new URL(url, endpoint).searchParams.get(name);
  if (!checks.some(url => parameter(url, 'current') === from)) fail(`${from} never checked the endpoint: ${requests.join(' ')}`);
  for (const url of checks) {
    if (parameter(url, 'bundle') !== kind) fail(`an update check reports bundle ${parameter(url, 'bundle')}, not ${kind}: ${url}`);
  }
  const downloads = requests.filter(url => installers.includes(decodeURIComponent(url.slice(1))));
  if (downloads.length !== 1 || decodeURIComponent(downloads[0].slice(1)) !== installerName) {
    fail(`expected one download of ${installerName}, saw ${downloads.join(' ') || 'none'} (the other installer is ${otherName})`);
  }
  step(`${from} updated itself to ${to} as a ${kind}; requests: ${requests.join(' ')}`);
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
