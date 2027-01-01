// A person sets up a Windows computer from a save, undoes it from the history and updates one app, with the installed app.
//
//   node scripts/move/prove-on-windows.mjs --app PATH --driver PATH --out FOLDER
//
// Every step is a click in the app. After each one the package manager, the registry and the files of the settings say
// whether the page told the truth. A check that fails does not end the walk, so that one run answers all questions.
// It installs programs, so it runs on a hosted Windows alone.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { AppSession, sleep, startDriver, waitUntil, windowsApp } from '../linux-webdriver.mjs';
import { Checks } from './checks.mjs';
import { checkSetup, headingOf, installButton, installLabel, isOn, lookedAgain, MINUTE, namesOf, openSave, press, pressTestId, readList, readSettings, takeOnly, titleOf, waitForHeading } from './screens.mjs';

const { values: options } = parseArgs({ options: { app: { type: 'string' }, driver: { type: 'string' }, out: { type: 'string' } } });
if (!options.app || !options.driver || !options.out) {
  console.error('usage: prove-on-windows.mjs --app PATH --driver PATH --out FOLDER');
  process.exit(2);
}
if (process.platform !== 'win32' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted') {
  console.error('This installs programs, so it runs on a hosted Windows alone.');
  process.exit(2);
}

options.out = resolve(options.out);

const OLD = [
  { id: 'PuTTY.PuTTY', version: '0.83.0.0', name: /^PuTTY\b/, registry: '^PuTTY' },
  { id: 'WinMerge.WinMerge', version: '2.16.58.0', name: /^WinMerge\b/, registry: '^WinMerge' },
];
const [TO_UPDATE, TO_LEAVE] = OLD;
const NEW = [
  { id: 'sharkdp.bat', name: /^bat\b/, registry: '^bat( |$)' },
  { id: 'Notepad++.Notepad++', name: /^Notepad\+\+/, registry: '^Notepad\\+\\+' },
  { id: 'Alacritty.Alacritty', name: /^Alacritty\b/, registry: '^Alacritty' },
];
const ALL = [...OLD, ...NEW];
const NOBODY = { id: 'Example.NoSuchProgram', name: /^No Such Program/, registry: '^No Such Program' };

const roaming = process.env.APPDATA;
const BAT = join(roaming, 'bat', 'config');
const SHORTCUTS = join(roaming, 'Notepad++', 'shortcuts.xml');
const SAVED = {
  [BAT]: '# Invented for the proof\n--style=numbers\n--color=never\n',
  [SHORTCUTS]: '<?xml version="1.0" encoding="UTF-8" ?>\n<NotepadPlus>\n    <InternalCommands />\n    <Macros>\n        <Macro name="Invented for the proof" Ctrl="no" Alt="no" Shift="no" Key="0" />\n    </Macros>\n    <UserDefinedCommands />\n    <PluginCommands />\n    <ScintillaKeys />\n</NotepadPlus>\n',
};
const EARLIER = '# This was here before the setup\n--style=plain\n';

const folder = (...names) => { const path = join(options.out, ...names); mkdirSync(path, { recursive: true }); return path; };
const pages = folder('pages');
const film = folder('film');
const truths = folder('windows-says');
const desk = folder('desktop');
const checks = new Checks();

// ── What Windows itself says ───────────────────────────────────────────────────────────────────────────────────

const winget = (minutes, ...args) => spawnSync('winget', [...args, '--source', 'winget', '--accept-source-agreements', '--disable-interactivity'], { encoding: 'utf8', timeout: minutes * MINUTE });
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function versionOf(id) {
  const { status, stdout } = winget(3, 'list', '--id', id, '--exact');
  return status === 0 ? new RegExp(`${escaped(id)}\\s+((?:[<>] )?\\S+)`).exec(stdout)?.[1] ?? `unclear: ${stdout.slice(-300)}` : null;
}

function registry() {
  const script = `$places = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
  ConvertTo-Json -Compress @(Get-ItemProperty $places -ErrorAction SilentlyContinue | Where-Object DisplayName | ForEach-Object { @{ name = $_.DisplayName; version = [string]$_.DisplayVersion; location = [string]$_.InstallLocation } })`;
  return JSON.parse(spawnSync('pwsh', ['-NoProfile', '-Command', script], { encoding: 'utf8', maxBuffer: 1e8 }).stdout);
}

function filesIn(place) {
  if (!existsSync(place)) return {};
  return Object.fromEntries(readdirSync(place, { recursive: true }).map(String).filter((name) => statSync(join(place, name)).isFile()).sort()
    .map((name) => [name, createHash('sha256').update(readFileSync(join(place, name))).digest('hex').slice(0, 12)]));
}

const textOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : null);

// The state of the computer, without one word of the app.
function windowsSays(when) {
  const entries = registry();
  const truth = {
    apps: Object.fromEntries([...ALL, NOBODY].map(({ id, registry: name }) => [id, { winget: versionOf(id), registry: entries.filter((entry) => new RegExp(name).test(entry.name)) }])),
    files: { [BAT]: textOf(BAT), [SHORTCUTS]: textOf(SHORTCUTS) },
    folders: { bat: filesIn(dirname(BAT)), notepad: filesIn(dirname(SHORTCUTS)) },
  };
  writeFileSync(join(truths, `${when}.json`), JSON.stringify(truth, null, 2));
  writeFileSync(join(truths, `${when}-winget-list.txt`), winget(3, 'list').stdout);
  for (const [id, { winget: version, registry: [entry] }] of Object.entries(truth.apps)) console.log(`    Windows: ${id} winget ${version ?? '-'}, registry ${entry ? `${entry.name} ${entry.version}` : '-'}`);
  for (const [file, text] of Object.entries(truth.files)) console.log(`    Windows: ${file.replace(roaming, '%APPDATA%')} ${text === null ? 'is not there' : text === SAVED[file] ? 'has the bytes of the save' : text === EARLIER ? 'has its earlier bytes' : `has other bytes: ${JSON.stringify(text.slice(0, 200))}`}`);
  return truth;
}

const isHere = (truth, id) => truth.apps[id].winget !== null || truth.apps[id].registry.length > 0;
const hereProblems = (truth, apps) => apps.flatMap(({ id }) => {
  const { winget: version, registry: entries } = truth.apps[id];
  return version && entries.length > 0 ? [] : [`${id}: winget says ${version ?? 'not installed'}, the registry has ${entries.length} entries`];
});
const sameVersions = (before, after, apps) => apps.flatMap(({ id }) => (after.apps[id].winget === before.apps[id].winget ? [] : [`${id} had ${before.apps[id].winget} and has ${after.apps[id].winget}`]));

// ── The evidence of the pages ──────────────────────────────────────────────────────────────────────────────────

let session;
let shots = 0;

// What a person cannot read in full: text that its own box or one around it cuts, and text beyond the window.
const CUT = `
  const flat = (text) => (text ?? '').replace(/\\s+/g, ' ').trim();
  const cut = [];
  for (const element of document.body.querySelectorAll('*')) {
    const own = flat([...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join(''));
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (!own || box.width < 3 || box.height < 3 || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
    const clips = (value) => value === 'hidden' || value === 'clip';
    if (clips(style.overflowX) && element.scrollWidth > element.clientWidth + 1) cut.push({ text: own, how: 'its box is too narrow' });
    if (clips(style.overflowY) && element.scrollHeight > element.clientHeight + 3) cut.push({ text: own, how: 'its box is too low' });
    if (box.right > innerWidth + 1 || box.left < -1) cut.push({ text: own, how: 'it goes beyond the window' });
    for (let around = element.parentElement; around && around !== document.body; around = around.parentElement) {
      const edge = getComputedStyle(around);
      if (/auto|scroll/.test(edge.overflowX)) break;
      if (!clips(edge.overflowX)) continue;
      const room = around.getBoundingClientRect();
      if (room.width > 3 && (box.right > room.right + 2 || box.left < room.left - 2)) { cut.push({ text: own, how: 'a box around it cuts it' }); break; }
    }
  }
  const main = document.querySelector('main');
  return { cut, window: [innerWidth, innerHeight, devicePixelRatio], wide: document.documentElement.scrollWidth - innerWidth, hidden: main ? main.scrollHeight - main.clientHeight : 0, heading: flat(document.querySelector('h1')?.innerText) };`;
const SCROLL = `
  const places = [...document.querySelectorAll('*')].filter((one) => one.scrollHeight > one.clientHeight + 8 && /auto|scroll/.test(getComputedStyle(one).overflowY) && one.clientHeight > 80);
  const place = places.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0];
  if (!place) return false;
  if (arguments[0] === 'top') { place.scrollTop = 0; return true; }
  const before = place.scrollTop;
  place.scrollTop = before + place.clientHeight * 0.85;
  return place.scrollTop > before + 4;`;

// A picture of the page, its words, and what of them is cut. What needs scrolling comes in more pictures.
async function shoot(name) {
  shots += 1;
  const path = join(pages, `${String(shots).padStart(2, '0')}-${name}`);
  try {
    await sleep(700); // what comes in with a motion has to stand still
    const text = await session.pageText();
    const facts = await session.read(CUT);
    writeFileSync(`${path}.txt`, text);
    writeFileSync(`${path}.json`, JSON.stringify({ ...facts, buttons: await namesOf(session, 'button, [role=switch], summary') }, null, 2));
    writeFileSync(`${path}.png`, await session.screenshot());
    console.log(`    page ${shots} ${name}: "${facts.heading}", window ${facts.window.join(' x ')}, ${facts.hidden} px below the window`);
    for (const { text: words, how } of facts.cut) console.log(`      cut? ${how}: ${words.slice(0, 120)}`);
    for (let more = 2; more <= 4 && await session.read(SCROLL, 'on'); more += 1) {
      await sleep(300);
      writeFileSync(`${path}-${more}.png`, await session.screenshot());
    }
    await session.read(SCROLL, 'top');
    return text;
  } catch (error) {
    console.log(`    no picture ${name}: ${error.message}`);
    return '';
  }
}

// Reads the page every second while the walk goes on, and keeps a picture of what changed. It says how long a page stood still.
let filming = false;
async function startFilm() {
  filming = true;
  let last = '';
  let changed = Date.now();
  let pictured = 0;
  let pictures = 0;
  while (filming) {
    await sleep(1000);
    const watched = session;
    if (!watched) { last = ''; changed = Date.now(); continue; }
    try {
      const text = await watched.pageText();
      if (text === last) continue;
      const still = last ? Math.round((Date.now() - changed) / 1000) : 0;
      changed = Date.now();
      const at = new Date().toISOString();
      const line = { at, stoodStillSeconds: still, heading: await headingOf(watched), text };
      last = text;
      if (Date.now() - pictured > 6000 && pictures < 160) {
        pictured = Date.now();
        pictures += 1;
        line.picture = `${at.slice(11, 19).replaceAll(':', '')}.png`;
        writeFileSync(join(film, line.picture), await watched.screenshot());
      }
      appendFileSync(join(film, 'film.jsonl'), `${JSON.stringify(line)}\n`);
    } catch { /* the app starts or ends just now */ }
  }
}

// ── The steps ──────────────────────────────────────────────────────────────────────────────────────────────────

let driver;
async function openApp() {
  await closeApp();
  // The driver gives each start an empty store of its own. A person's app keeps what it knew.
  const opened = await AppSession.launch(driver, { binary: options.app, args: [`--user-data-dir=${join(process.env.RUNNER_TEMP, 'app-store')}`], capabilities: windowsApp });
  session = opened;
  await waitUntil('the start page', () => opened.testId('intent-save'), { timeoutMs: 2 * MINUTE });
  // The doors stand there before the engine has answered.
  await waitUntil('the free door', async () => (await opened.read('return !document.querySelector(\'[data-testid="intent-save"]\').disabled;')), { timeoutMs: 2 * MINUTE });
}
async function closeApp() {
  const open = session;
  session = undefined;
  await open?.quit();
  if (open) await sleep(3000);
}

// One part of the walk. When it stops, the next part starts with the app opened again.
async function part(name, walk) {
  checks.step(name);
  console.log(`    at ${new Date().toISOString()}`);
  try {
    await walk();
    return true;
  } catch (error) {
    checks.stop(error);
    if (session) await shoot(`stopped-${name.replace(/\W+/g, '-')}`);
    await openApp().catch((again) => console.log(`    the app did not open again: ${again.message}`));
    return false;
  }
}

// What a person counts on a page with groups: the numbers below the apps, and the apps on the page of each number.
function countProblems({ counts, groups, words }, apps) {
  const rows = groups.reduce((sum, { rows: list }) => sum + list.length, 0);
  const sum = counts.reduce((all, one) => all + one, 0);
  return [
    ...(sum === apps ? [] : [`the numbers "${words}" add up to ${sum}, and the save has ${apps} apps`]),
    ...(rows === apps ? [] : [`the pages of the numbers have ${rows} apps, and the save has ${apps}`]),
    ...groups.flatMap(({ title, rows: list }, index) => (counts[index] === list.length ? [] : [`"${title}" lists ${list.length}, and its number is ${counts[index]}`])),
  ];
}
const print = ({ groups, words }) => {
  console.log(`    the numbers: ${words}`);
  for (const { title, rows } of groups) for (const { name, says } of rows) console.log(`    ${title} | ${name} | ${says}`);
};
const groupOf = (list, { name }) => list.groups.find(({ rows }) => rows.some((row) => name.test(row.name)))?.title ?? 'no group';
const inGroup = (list, apps, title) => apps.flatMap((app) => (title.test(groupOf(list, app)) ? [] : [`${app.id} stands in "${groupOf(list, app)}"`]));

const stopWatch = join(desk, 'STOP');
const save = join(options.out, 'save');
const given = join(process.env.USERPROFILE, 'Downloads', 'My old computer.endstate');
let before;
let done;

try {
  spawn('pwsh', ['-NoProfile', '-File', join(import.meta.dirname, 'windows-watch.ps1'), '-Out', desk], { stdio: 'inherit' });
  checks.step('before: two old apps, and three that the save brings');
  const install = (id, ...more) => {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const said = winget(10, 'install', '--id', id, '--exact', ...more, '--silent', '--accept-package-agreements').stdout;
      if (versionOf(id)) return;
      console.log(`    ${id} did not install: ${said?.trim().split('\n').slice(-4).join(' | ')}`);
    }
    throw new Error(`${id} did not install, so this says nothing of the app`);
  };
  for (const { id, version } of OLD) install(id, '--version', version.replace(/^(2\.16\.58)\.0$/, '$1'));
  for (const { id } of NEW) install(id);
  for (const [file, text] of Object.entries(SAVED)) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); }
  windowsSays('1-the-old-computer');
  const details = spawnSync('winget', ['list', '--id', TO_UPDATE.id, '--exact', '--details', '--disable-interactivity'], { encoding: 'utf8' });
  console.log(`    winget ${spawnSync('winget', ['--version'], { encoding: 'utf8' }).stdout.trim()}, with --details it ends with ${details.status}: ${details.stdout.trim().split('\n').slice(0, 3).join(' | ')}`);
  checks.report('the two old apps have their old version', OLD.flatMap(({ id, version }) => (versionOf(id) === version ? [] : [`${id} has ${versionOf(id)}`])));

  driver = await startDriver({ port: 4444, command: options.driver });
  void startFilm();

  const isSaved = await part('save this computer', async () => {
    await openApp();
    await shoot('start');
    await pressTestId(session, 'intent-save');
    await waitForHeading(session, /^Save \d/, { timeoutMs: 25 * MINUTE });
    await shoot('save-before');
    const found = await takeOnly(session, ALL.map(({ name }) => name.source));
    checks.report('each of the five apps is there to save, once', found.flatMap((ticks, index) => (ticks.length === 1 ? [] : [`${ALL[index].id}: ${ticks.join(', ') || 'nothing'}`])));
    await shoot('save-five');
    await press(session, 'Save');
    await waitUntil('the receipt', async () => {
      const error = await session.testId('save-flow-error');
      if (error) throw Object.assign(new Error(await session.text(error)), { final: true });
      return session.testId('save-receipt');
    }, { timeoutMs: 25 * MINUTE, intervalMs: 1000, stopOn: (error) => error.final });
    await session.testId('save-receipt-contents');
    await shoot('save-receipt');
    const lacks = await namesOf(session, 'section[aria-label="What this save may lack"]');
    const receipt = await session.pageText();
    checks.report('all five apps are in, and the receipt does not say that something may be missing', /not everything|may be missing/.test(receipt) ? [`the receipt says: ${receipt.replace(/\s+/g, ' ').slice(0, 420)} ${lacks.length}`] : []);
    mkdirSync(save, { recursive: true });
    copyFileSync(join(await session.invoke('get_default_profiles_directory'), await session.text(await session.testId('save-receipt-name'))), join(save, 'as-saved.endstate'));
  });
  if (!isSaved) throw new Error('without a save there is nothing to set up');

  await closeApp();
  checks.step('before: the computer that the save goes to');
  for (const { id } of NEW) {
    const { stdout } = winget(5, 'uninstall', '--id', id, '--exact', '--silent');
    await waitUntil(`${id} to go`, () => versionOf(id) === null, { timeoutMs: MINUTE, intervalMs: 3000 }).catch((error) => { throw new Error(`${error.message}: ${stdout}`); });
  }
  for (const file of Object.keys(SAVED)) rmSync(dirname(file), { recursive: true, force: true });
  // One place has a file already, and the other one has nothing.
  mkdirSync(dirname(BAT), { recursive: true });
  writeFileSync(BAT, EARLIER);

  // The same save, with one more app that the package manager does not know, as a save of another computer.
  const zip = join(save, 'given.zip');
  copyFileSync(join(save, 'as-saved.endstate'), zip);
  const inside = (script) => {
    const { status, stdout, stderr } = spawnSync('pwsh', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.IO.Compression.FileSystem; $zip = [IO.Compression.ZipFile]::Open('${zip}', 'Update'); ${script}; $zip.Dispose()`], { encoding: 'utf8', maxBuffer: 1e8 });
    if (status !== 0) throw new Error(`the save could not be changed: ${stderr}`);
    return stdout;
  };
  const manifestFile = join(save, 'manifest.jsonc');
  inside(`[IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry('manifest.jsonc'), '${manifestFile}', $true)`);
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
  manifest.apps.push({ id: 'example-nosuchprogram', refs: { windows: NOBODY.id }, displayName: 'No Such Program', seenVersion: '1.0', seenSource: 'winget' });
  if (manifest.computerId) manifest.computerId = createHash('md5').update('another computer').digest('hex');
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  inside(`$zip.GetEntry('manifest.jsonc').Delete(); [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, '${manifestFile}', 'manifest.jsonc')`);
  mkdirSync(dirname(given), { recursive: true });
  copyFileSync(zip, given);

  before = windowsSays('2-before-the-setup');
  checks.report('the three apps are gone before the setup', NEW.flatMap(({ id }) => (isHere(before, id) ? [`${id} is still here`] : [])));
  checks.report('the two old apps are here', hereProblems(before, OLD));

  const IN_SETUP = 'In this setup';
  const BRING = /^Bring back /;
  const COUNT = ALL.length + 1;
  await part('set up this computer', async () => {
    await openApp();
    // A double-click on the file, which Windows gives to the app that is open.
    const click = spawnSync('pwsh', ['-NoProfile', '-Command', `Start-Process '${given}'`], { encoding: 'utf8' });
    if (click.status !== 0) throw new Error(`Windows does not open the save: ${click.stderr}`);
    await waitUntil('the page with the saves', async () => (await namesOf(session, 'li[data-testid]')).length > 0, { timeoutMs: 2 * MINUTE }).catch(async () => {
      checks.report('a double-click on the save opens it in the app', ['the app shows no page with the save']);
      await shoot('double-click-did-nothing');
    });
    await shoot('setup-from-what');
    await openSave(session);
    await shoot('setup-overview');
    const list = await readList(session, IN_SETUP);
    print(list);
    checks.report('the numbers before the setup add up', countProblems(list, COUNT));
    checks.report('the apps that are here stand as here', inGroup(list, OLD, /^Already here$/));
    checks.report('the apps that are not here stand as ready', inGroup(list, NEW, /^Ready/));
    console.log(`    the unknown package stands in "${groupOf(list, NOBODY)}"`);

    checks.report('the settings are off before the person turns them on', (await isOn(session, BRING)) === false ? [] : ['the switch for the settings is on, or not there']);
    await lookedAgain(session, () => press(session, BRING, { selector: '[role=switch]' }));
    checks.report('the settings are on after the click', (await isOn(session, BRING)) ? [] : ['the switch is still off']);
    await shoot('setup-settings-on');
    for (const { name, ticked, says } of await readSettings(session)) console.log(`    settings of ${name}: ${ticked === null ? 'no tick' : ticked ? 'on' : 'off'}. ${says}`);
    console.log(`    the button: ${await installLabel(session)}`);
    writeFileSync(join(options.out, 'run-began.txt'), new Date().toISOString());
    await session.click(await installButton(session));
    await sleep(4000);
    await shoot('setup-runs');
    const ends = '[role=group][aria-label="The result"]';
    await waitUntil('the result of the setup', async () => (await namesOf(session, ends)).length > 0 || /went wrong|Nothing was done|did not finish/i.test(await headingOf(session)), { timeoutMs: 45 * MINUTE, intervalMs: 2000 });
    done = true;
    await shoot('setup-result');
    const title = await titleOf(session);
    console.log(`    the result: ${title.heading}. ${title.line}`);

    const after = windowsSays('3-after-the-setup');
    const result = await readList(session, 'The result');
    print(result);
    checks.report('the numbers after the setup add up', countProblems(result, COUNT));
    for (const app of [...ALL, NOBODY]) {
      const group = groupOf(result, app);
      const claims = /^(Installed|Already here|Need a restart|Installed with a problem)/.test(group);
      checks.report(`${app.id}: "${group}" is what Windows says`, claims === isHere(after, app.id) ? [] : [`the page says "${group}", and Windows ${isHere(after, app.id) ? 'has' : 'does not have'} ${app.id}`]);
    }
    checks.report('each of the three apps is installed', hereProblems(after, NEW));
    checks.report('the unknown package stands as one that did not install', inGroup(result, [NOBODY], /^Didn’t install$/));
    checks.report('the setup did not touch the version of the old apps', sameVersions(before, after, OLD));
    checks.report('the settings have the bytes of the save', Object.entries(SAVED).flatMap(([file, text]) => (after.files[file] === text ? [] : [`${file.replace(roaming, '%APPDATA%')} has ${JSON.stringify(after.files[file]?.slice(0, 200) ?? null)}`])));
    await press(session, 'List');
    await shoot('setup-result-list');
    await press(session, 'Icons');
    const closed = () => waitUntil('the dialog to close', async () => (await namesOf(session, '[role=dialog]')).length === 0, { timeoutMs: 5000 });
    await press(session, /^See (them|the)/, { timeoutMs: 8000 }).then(async () => {
      await shoot('setup-result-settings');
      await session.press('\uE00C');
      await closed();
    }).catch((error) => console.log(`    the line of the settings: ${error.message}`));
    await press(session, NOBODY.name, { selector: '[data-app]', timeoutMs: 8000 }).then(async () => {
      await shoot('setup-result-card');
      await session.press('\uE00C');
      await closed();
    }).catch((error) => console.log(`    the card of the app: ${error.message}`));
    await press(session, /^Try again/, { timeoutMs: 8000 }).then(async () => {
      await sleep(1000);
      await shoot('setup-tries-again');
      await waitUntil('the end of the second try', async () => (await namesOf(session, 'button')).some((name) => /^Try again/.test(name)), { timeoutMs: 5 * MINUTE });
      await shoot('setup-tried-again');
    }).catch((error) => console.log(`    the second try: ${error.message}`));
    // What a new window of the command line finds, with the places that Windows gives to programs now.
    const fresh = spawnSync('pwsh', ['-NoProfile', '-Command', `$old = $env:PATH; $env:PATH = [Environment]::GetEnvironmentVariable('PATH', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('PATH', 'User'); "now: $((Get-Command bat -CommandType Application -ErrorAction SilentlyContinue).Source) $(bat --version)"; $env:PATH = $old; "with the places from the start of the app: $((Get-Command bat -CommandType Application -ErrorAction SilentlyContinue).Source)"`], { encoding: 'utf8' });
    console.log(`    the command bat, ${fresh.stdout.trim().replace(/\s*\n/g, ' | ')}`);
    const check = await checkSetup(session).catch((error) => error.message);
    console.log(`    the check: ${check}`);
    checks.report('the check finds the command of an app that is installed', /Command not found: .bat/.test(check) && /now: \S+bat\.exe/.test(fresh.stdout) ? [`the page says "${check}", and Windows starts bat`] : []);
    const inSight = await session.read('const box = document.querySelector("section[aria-label=\\"Check of this setup\\"] p").getBoundingClientRect(); const at = document.elementFromPoint((box.left + box.right) / 2, (box.top + box.bottom) / 2); return { top: box.top, high: innerHeight, seen: !!at?.closest("section[aria-label=\\"Check of this setup\\"]") };');
    checks.report('the answer of the check is in sight after the press', inSight.seen ? [] : [`its title is at ${Math.round(inSight.top)} of ${inSight.high}, behind something else or below the window`]);
    await shoot('setup-result-checked');
    console.log(`    the buttons: ${(await namesOf(session, 'button')).join(' | ')}`);
    await press(session, 'Done');
    await sleep(1500);
    await shoot('after-the-setup');
  });

  await part('undo from the history', async () => {
    if (!done) throw new Error('there was no setup to undo');
    await openApp(); // a person who comes back later
    await shoot('start-after-the-setup');
    await press(session, 'History');
    const lines = 'nav[aria-label="What changed"] li button';
    await waitUntil('the history', async () => (await namesOf(session, lines)).length > 0);
    await shoot('history');
    const entries = await namesOf(session, lines);
    console.log(`    the history: ${entries.join(' || ')}`);
    checks.report('the history has the setup, with three apps', entries.some((line) => /^Set up from .*3 apps/.test(line)) ? [] : [`the history has: ${entries.join(' || ')}`]);
    await press(session, /^Set up from .*3 apps/, { selector: lines }); // a second try stands above it
    await shoot('history-of-the-setup');
    console.log(`    the page of the setup: ${await session.read('return document.querySelector("[data-testid=history-screen] section").innerText.replace(/\\s+/g, " ");')}`);
    await press(session, /^Undo/, { selector: '[data-testid=history-screen] section button' });
    const question = await waitForHeading(session, /^Undo .+\?$|^Nothing|can.t undo|^Settings that have to wait$/, { timeoutMs: 10 * MINUTE });
    console.log(`    the question: ${question}`);
    await press(session, 'Show the files', { selector: 'summary', timeoutMs: 5000 }).catch(() => console.log('    the question has no list of the files'));
    await shoot('undo-question');
    const go = (await namesOf(session, '[data-testid=step-buttons] button')).find((name) => /^Undo/.test(name));
    if (!go) throw new Error(`the app offers no undo: ${(await session.pageText()).slice(0, 1500)}`);
    await press(session, go);
    const end = await waitForHeading(session, /^Back to how it was$|^The (settings|apps) are back|^Partly undone$|^Nothing |^Undo ran into/, { timeoutMs: 20 * MINUTE });
    await shoot('undo-answer');
    console.log(`    the answer: ${end}`);
    const after = windowsSays('4-after-the-undo');
    checks.report('the undo says that it is done', /^Back to how it was$|^The settings are back/.test(end) ? [] : [end]);
    checks.report('the settings file that was there has its earlier bytes', after.files[BAT] === EARLIER ? [] : [`%APPDATA%\\bat\\config has ${JSON.stringify(after.files[BAT])}`]);
    checks.report('the settings file that was not there is gone', after.files[SHORTCUTS] === null ? [] : [`shortcuts.xml ${after.files[SHORTCUTS] === SAVED[SHORTCUTS] ? 'still has the bytes of the save' : 'has other bytes'}`]);
    checks.report('the old apps are here, in their version', [...hereProblems(after, OLD), ...sameVersions(before, after, OLD)]);
    console.log(`    the apps of the setup after the undo: ${NEW.map(({ id }) => `${id} ${isHere(after, id) ? 'is here' : 'is gone'}`).join(', ')}`);
    await press(session, /^(See it in History|Done)$/);
    await sleep(2500);
    await shoot('history-after-the-undo');
  });

  await part('a setup that the computer cuts off', async () => {
    // Nobody opened the save just now, so the page does not mark it. A person knows its name.
    const givenCard = () => waitUntil('the save "My old computer"', () => session.read('return [...document.querySelectorAll("li[data-testid]")].find((one) => one.innerText.includes("My old computer"))?.dataset.testid;'), { timeoutMs: 2 * MINUTE });
    for (const { id } of NEW) winget(5, 'uninstall', '--id', id, '--exact', '--silent');
    const gone = windowsSays('5-before-the-cut');
    checks.report('the three apps are gone before the setup that is cut off', NEW.flatMap(({ id }) => (isHere(gone, id) ? [`${id} is still here`] : [])));
    await openApp();
    checks.report('the start page names no setup without an end yet', /did not finish/.test(await session.pageText()) ? ['it names one'] : []);
    await pressTestId(session, 'intent-setup');
    await openSave(session, await givenCard());
    const runs = join(await session.invoke('get_default_profiles_directory'), 'Runs');
    const open = () => (existsSync(runs) ? readdirSync(runs) : []).flatMap((run) => {
      try { const said = JSON.parse(readFileSync(join(runs, run, 'summary.json'), 'utf8')); return said.unfinished ? [said] : []; } catch { return []; }
    });
    checks.report('no file of an earlier setup says that it has no end', open().length === 0 ? [] : [`${open().length} do`]);
    console.log(`    the button: ${await installLabel(session)}`);
    await session.click(await installButton(session));
    await waitUntil('the first app in the file of the setup', () => open()[0]?.apps?.length > 0, { timeoutMs: 20 * MINUTE, intervalMs: 200 });
    // As when the power fails: nobody can write anything after this.
    for (const name of ['endstate-gui.exe', 'endstate.exe', 'winget.exe']) spawnSync('taskkill', ['/F', '/T', '/IM', name], { encoding: 'utf8' });
    const [told] = open();
    console.log(`    the file at the cut: ${JSON.stringify({ apps: told.apps, outcome: told.outcome, stateRunId: told.stateRunId })}`);
    await closeApp().catch(() => {});
    await sleep(20_000); // an installer of Windows itself can still be at work
    const after = windowsSays('5-after-the-cut');

    await openApp();
    const starts = await waitUntil('the line of the start page', async () => /The setup from .+ did not finish/.exec(await session.pageText())?.[0], { timeoutMs: MINUTE });
    console.log(`    the start page: ${starts}`);
    await shoot('start-after-the-cut');
    await press(session, 'See it');
    const lines = 'nav[aria-label="What changed"] li button';
    await waitUntil('the history', async () => (await namesOf(session, lines)).length > 0);
    await sleep(1500);
    await shoot('history-after-the-cut');
    const entries = await namesOf(session, lines);
    const page = await session.read('return document.querySelector("[data-testid=history-screen] section").innerText.replace(/\\s+/g, " ");');
    console.log(`    the history: ${entries.join(' || ')}`);
    console.log(`    the page of the setup: ${page}`);
    console.log(`    its buttons: ${(await namesOf(session, '[data-testid=history-screen] section button')).join(' | ')}; icons: ${await session.read('return document.querySelectorAll("[data-testid=history-screen] section img").length;')}`);
    checks.report('the history says that the setup is not finished', /not finished/.test(entries[0]) ? [] : [`its first line is "${entries[0]}"`]);
    checks.report('each app that the history names is on this computer', told.apps.flatMap(({ name, ref }) => [
      ...(page.includes(name.split(' ')[0]) ? [] : [`the page does not name ${name}`]), ...(after.apps[ref] && !isHere(after, ref) ? [`Windows does not have ${ref}`] : []),
    ]));

    await openApp();
    await pressTestId(session, 'intent-setup');
    await openSave(session, await givenCard());
    console.log(`    the button: ${await installLabel(session)}`);
    await session.click(await installButton(session));
    await waitUntil('the result of the setup', async () => (await namesOf(session, '[role=group][aria-label="The result"]')).length > 0, { timeoutMs: 45 * MINUTE, intervalMs: 2000 });
    await shoot('setup-after-the-cut');
    checks.report('the same save brings the rest', hereProblems(windowsSays('5-after-the-rest'), NEW));
    await openApp();
    await sleep(4000);
    checks.report('the start page is free of the old setup after a new one', /did not finish/.test(await session.pageText()) ? ['it still names it'] : []);
    await shoot('start-after-the-rest');
  });

  await part('update one app from Manage', async () => {
    await openApp();
    await pressTestId(session, 'intent-manage');
    await sleep(2500);
    await shoot('manage-looks');
    await waitForHeading(session, /^\d+ apps? can be updated$/, { timeoutMs: 20 * MINUTE });
    await waitUntil('the end of the look', async () => (await namesOf(session, 'button')).includes('Check again'), { timeoutMs: 15 * MINUTE, intervalMs: 1000 });
    await shoot('manage');
    const offered = Number(/^\d+/.exec(await headingOf(session))[0]);
    const numbers = await namesOf(session, '[role=group][aria-label="How many"] button');
    console.log(`    the numbers of Manage: ${numbers.join(' | ')}`);
    checks.report('the heading has the number below the apps', numbers.some((words) => words === `${offered} can be updated`) ? [] : [`the heading says ${offered}, the numbers say ${numbers.join(' | ')}`]);
    writeFileSync(join(truths, '5-winget-upgrade.txt'), winget(5, 'upgrade').stdout);
    const tiles = (await namesOf(session, '[data-app]')).length;
    const onThis = Number(/(\d+) on this computer/.exec(numbers.join(' | '))?.[1]);
    checks.report('the number of apps on this computer is the number of icons', !onThis || onThis === tiles ? [] : [`the page says "${onThis} on this computer" below ${tiles} icons`]);
    await press(session, 'List');
    await shoot('manage-list');
    console.log(`    the groups of the list: ${(await namesOf(session, '[data-tray] h2, [data-tray] h3')).join(' | ')}`);
    await press(session, 'Icons');
    await press(session, TO_LEAVE.name, { selector: '[data-app]' });
    await shoot('manage-card-of-the-other');
    await session.press('\uE00C');
    await sleep(700);
    if (await session.findBy('return [...document.querySelectorAll("button")].find((one) => one.innerText.trim() === "Pick several") ?? null;')) await press(session, 'Pick several');
    await press(session, TO_UPDATE.name, { selector: '[data-app]' });
    await shoot('manage-picked');
    checks.report('one app is picked', (await headingOf(session)) === '1 app picked' ? [] : [`the heading is "${await headingOf(session)}"`]);
    await press(session, 'Update 1');
    const ENDS = /(was|were) updated$|did not update$|^Restart the computer|without a clear result|^Nothing was updated|^No app was updated|up to date|^Nothing can be updated now/;
    const now = await waitUntil('the question or the update', async () => { const heading = await headingOf(session); return (/^Update .*\?$|^Updating /.test(heading) || ENDS.test(heading)) && heading; }, { timeoutMs: 5 * MINUTE });
    console.log(`    after the press: ${now}`);
    await shoot('update-begins');
    if (now.endsWith('?')) await press(session, 'Update 1 app');
    const end = await waitUntil('the end of the update', async () => { const heading = await headingOf(session); return ENDS.test(heading) && heading; }, { timeoutMs: 20 * MINUTE, intervalMs: 1000 });
    await shoot('update-result');
    console.log(`    the result: ${end}. ${(await titleOf(session)).line}`);
    const after = windowsSays('5-after-the-update');
    const isNew = after.apps[TO_UPDATE.id].winget !== TO_UPDATE.version && hereProblems(after, [TO_UPDATE]).length === 0;
    checks.report('the page and Windows agree on the update', /^1 app was updated$/.test(end) === isNew ? [] : [`the page says "${end}", and Windows has ${after.apps[TO_UPDATE.id].winget}`]);
    checks.report('the picked app has a new version', isNew ? [] : [`${TO_UPDATE.id} has ${after.apps[TO_UPDATE.id].winget}`]);
    checks.report('the other old app has its old version', sameVersions(before, after, [TO_LEAVE]));
    await press(session, 'List');
    await shoot('update-result-list');
    await press(session, 'Done');
    await sleep(1500);
    await shoot('manage-looks-again');
    await waitUntil('the apps', async () => (await namesOf(session, 'button')).includes('Icons'), { timeoutMs: 20 * MINUTE });
    await press(session, 'Icons');
    await waitForHeading(session, /^\d+ apps? can be updated$/, { timeoutMs: 20 * MINUTE });
    await waitUntil('the end of the look', async () => (await namesOf(session, 'button')).includes('Check again'), { timeoutMs: 15 * MINUTE, intervalMs: 1000 });
    await sleep(20_000); // some package managers answer later than others
    await shoot('manage-after-the-update');
    const left = Number(/^\d+/.exec(await headingOf(session))[0]);
    checks.report('one app less can be updated', left === offered - 1 ? [] : [`${offered} could be updated, and after one update ${left} can`]);
    await press(session, 'History');
    await sleep(2500);
    await shoot('history-after-the-update');
    await press(session, 'Back');
    await press(session, 'Back');
    await sleep(1000);
    await shoot('start-at-the-end');
  });
  windowsSays('6-at-the-end');
} catch (error) {
  checks.stop(error);
  if (session) await shoot('stopped');
} finally {
  const profiles = await session?.invoke('get_default_profiles_directory').catch(() => null);
  filming = false;
  await closeApp();
  await driver?.stop();
  writeFileSync(stopWatch, '');
  // What the engine and the app wrote down. The programs, their pictures and the store of the browser stay out.
  for (const [name, from] of [['app', profiles], ['local', join(process.env.LOCALAPPDATA, 'Endstate')], ['roaming', join(roaming, 'Endstate')]]) {
    if (!from || !existsSync(from)) continue;
    for (const file of readdirSync(from, { recursive: true }).map(String)) {
      if (/(^|\\)(EBWebView|engine|modules|licences|bin)\\/i.test(file) || !/^\.(json|jsonl|jsonc|log|txt|ndjson)$/i.test(extname(file))) continue;
      const source = join(from, file);
      if (!statSync(source).isFile() || statSync(source).size > 4e6) continue;
      const target = join(options.out, 'engine-says', name, relative(from, source));
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(source, target);
    }
  }
}

// ── What stood on the desktop and how long a page stood still ──────────────────────────────────────────────────

checks.step('the whole walk');
await sleep(1500);
const linesOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line.replace(/^\uFEFF/, ''))) : []);
const opened = linesOf(join(desk, 'windows.jsonl'));
const firstApp = opened.find(({ process: owner }) => owner === 'endstate-gui.exe')?.at ?? '';
for (const { at, before: was, class: kind, title, process: owner, parent, width, height } of opened) console.log(`    window ${at} ${was ? '(was there)' : ''} ${owner} of ${parent}: "${title}" ${kind} ${width} x ${height}`);
const consoles = opened.filter(({ at, before: was, class: kind }) => !was && at > firstApp && /ConsoleWindowClass|CASCADIA/i.test(kind));
checks.report('no console window opened', opened.length === 0 ? ['nobody watched the desktop'] : consoles.map(({ at, title, process: owner, parent }) => `${at}: ${owner} of ${parent}, "${title}"`));
for (const { at, stoodStillSeconds, heading } of linesOf(join(film, 'film.jsonl')).filter((line) => line.stoodStillSeconds >= 20)) console.log(`    until ${at} the page stood still for ${stoodStillSeconds} s, and then "${heading}" came`);

process.exit(checks.finish('The proof on Windows'));
