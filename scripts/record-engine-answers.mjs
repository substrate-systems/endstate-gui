/**
 * Records what a real engine answers on Linux to the profiles in `src/test/engine-answers/`, for the fake engines of
 * the unit and browser tests. The profiles are invented; the answers are not edited.
 *
 *   npm run engine:record-answers -- <engine binary> <engine root with modules/ and catalog/> [lists]
 *
 * With `lists` it records only `lists.json`: what `--only` and `--restore-filter` decide, in a look at all rows and in a
 * run, which is what the fake engine in `src/test/fake-setup-engine.ts` has to do as well.
 *
 * The engine must be the release that this app ships, `ENGINE_VERSION`: an answer of another version proves nothing about
 * the app. Its release archive, `endstate-linux-amd64.tar.gz`, unpacks to such a root with the binary in it.
 *
 * Needs bwrap, nix, rpm and flatpak. The engine sees an empty home, no installed package, no network and no other
 * program of this computer, so an answer says nothing about the computer that recorded it. Every run is a dry run.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ANSWERS = fileURLToPath(new URL('../src/test/engine-answers/', import.meta.url));
const VERSION = readFileSync(new URL('../ENGINE_VERSION', import.meta.url), 'utf8').trim();
const TOOLS = ['nix', 'rpm', 'flatpak'];

const [binary, root] = process.argv.slice(2, 4).map(argument => realpathSync(argument));
const onlyLists = process.argv[4] === 'lists';
if (!binary || !root) throw new Error('Use: node scripts/record-engine-answers.mjs <engine binary> <engine root>');

/**
 * One run on a computer that holds nothing but the profile, or not even that. An engine may refuse only where
 * `refusable`. `files`: what the profile has instead of, or beside, the files of its folder.
 */
function run(name, args, { tools = TOOLS, choices, files = {}, refusable = false } = {}) {
  const box = mkdtempSync(path.join(tmpdir(), 'engine-answer-'));
  try {
    mkdirSync(path.join(box, 'home/person/.local/bin'), { recursive: true });
    mkdirSync(path.join(box, 'bin'));
    // The engine keeps its state beside its catalogue, also in a dry run.
    mkdirSync(path.join(box, 'engine'));
    for (const part of ['modules', 'catalog']) symlinkSync(path.join(root, part), path.join(box, 'engine', part));
    for (const tool of tools) symlinkSync(`/usr/bin/${tool}`, path.join(box, 'bin', tool));
    if (name) cpSync(path.join(ANSWERS, name), path.join(box, 'profile'), { recursive: true });
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(box, 'profile', file)), { recursive: true });
      writeFileSync(path.join(box, 'profile', file), text);
    }
    if (choices) writeFileSync(path.join(box, 'choices.json'), JSON.stringify({ version: 1, target: 'linux', apps: choices }));
    const { status, ...output } = spawnSync('bwrap', [
      '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/run', '--tmpfs', '/tmp', '--tmpfs', '/home',
      '--tmpfs', '/usr/lib/sysimage/rpm', '--tmpfs', '/var/lib/flatpak', '--bind', box, '/mnt', '--unshare-all', '--hostname', 'example',
      // The engine finds the nix of the system without PATH too.
      ...(tools.includes('nix') ? [] : ['--ro-bind', '/dev/null', '/usr/bin/nix']),
      '--clearenv', '--setenv', 'PATH', '/mnt/bin:/mnt/home/person/.local/bin', '--setenv', 'HOME', '/mnt/home/person', '--setenv', 'USER', 'person',
      '--setenv', 'LANG', 'C.UTF-8', '--setenv', 'ENDSTATE_ROOT', '/mnt/engine', '--chdir', '/mnt',
      binary, ...args, ...(choices ? ['--choices', '/mnt/choices.json'] : []), '--json', '--events', 'jsonl',
    ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    // The folder where it unpacks settings has a new number every time.
    const [stdout, stderr] = [output.stdout, output.stderr].map(text => text.replace(/\.endstate-stage-\d+/g, '.endstate-stage-0'));
    const envelope = JSON.parse(stdout);
    if (envelope.cliVersion !== VERSION) throw new Error(`This engine is ${envelope.cliVersion}. The app ships ${VERSION}; record with that one.`);
    if (refusable && !envelope.success) return { error: envelope.error };
    if (status !== 0 || !envelope.success) throw new Error(`${name} ${args.join(' ')}: ${stdout}${stderr}`);
    // When it ran is no part of the answer.
    const events = stderr.split('\n').filter(line => line.startsWith('{')).map(line => {
      const { version: _version, runId: _runId, timestamp: _timestamp, ...event } = JSON.parse(line);
      return event;
    });
    return { data: envelope.data, events };
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
}

const MANIFEST = '/mnt/profile/manifest.jsonc';

/** Setups for the lists, and the lists of each: the ids for `--only`, and what `--restore-filter` names. */
const own = [{ type: 'copy', source: './files/notes.ini', target: '~/.config/example/notes.ini' }];
const settingsOf = (name, file, target) => [{ type: 'copy', source: `./configs/${name}/${file}`, target, backup: true, optional: true, fromModule: `apps.${name}` }];
const [tmux, wezterm] = [settingsOf('tmux', '.tmux.conf', '~/.tmux.conf'), settingsOf('wezterm', '.wezterm.lua', '~/.wezterm.lua')];
/** The catalogue does not know this place, so the file belongs to the setup and not to the app that it names. */
const claimed = settingsOf('wezterm', '.wezterm.lua', '~/.config/example/wezterm.lua');
const preference = (appId, moduleId, id, value) => ({ appId, moduleId, id, sourceOs: 'linux', value });
const app = (id, ref = id) => ({ id, refs: { linux: ref } });
const unknownSet = JSON.parse(readFileSync(new URL('../e2e/fixtures/capture_v2_bundle.fixture.json', import.meta.url), 'utf8'));
const LISTS = {
  'system-packages': { from: 'linux-source-list', lists: [[['git']], [['bat', 'jq']], [['nothing']], [['']]] },
  'settings-of-apps': {
    apps: [app('tmux'), app('wezterm')], configModules: ['apps.tmux', 'apps.wezterm'], restore: [...tmux, ...wezterm], lists: [
      [undefined, ['apps.tmux']], [['tmux']], [['tmux'], ['apps.tmux']], [['tmux'], ['apps.tmux', 'apps.wezterm']],
      [['tmux', 'apps.wezterm'], ['apps.tmux', 'apps.wezterm']], [['apps.tmux'], ['apps.tmux']],
    ],
  },
  'settings-without-app': { apps: [app('wezterm')], configModules: ['apps.tmux', 'apps.wezterm'], restore: [...tmux, ...wezterm], lists: [[['wezterm']], [['wezterm'], ['apps.wezterm']], [['wezterm'], ['apps.tmux', 'apps.wezterm']], [['wezterm', 'apps.tmux'], ['apps.tmux']]] },
  // The engine adds a row for a module that it finds by its folder, when no app of the setup has it.
  'row-for-settings': { apps: [app('hello')], configModules: ['apps.ripgrep'], lists: [[['hello']], [['hello', 'ripgrep']], [['ripgrep']]] },
  'one-package-twice': { apps: [app('hello'), app('ripgrep'), { id: 'search', refs: { windows: 'BurntSushi.ripgrep.MSVC' } }], lists: [[['hello', 'ripgrep']], [['hello', 'search']], [['hello', 'ripgrep', 'search']]] },
  'other-source': { apps: [app('hello'), app('tool', 'github:example/tools#tool')], lists: [[['hello']]] },
  'saved-sets': { from: 'linux-settings-by-version', lists: [[undefined, ['apps.ripgrep']], [['ripgrep']], [['ripgrep'], ['apps.ripgrep']], [['ripgrep'], ['apps.ripgrep', 'apps.poetry']]] },
  // Its app is in no catalogue, so the engine has a row for the set and does not know whose it is.
  'unknown-set': { ...unknownSet.manifest, captureOs: undefined, payload: unknownSet.bundleFiles, lists: [[undefined, ['apps.fixture-stable']]] },
  'own-files': { apps: [app('hello'), app('jq')], restore: own, lists: [[undefined, ['_manifest']], [['hello']], [['hello'], ['_manifest']]] },
  'no-apps': { apps: [], restore: own, lists: [[undefined, ['_manifest']]] },
  'claimed-files': { apps: [app('tmux'), app('wezterm')], configModules: ['apps.tmux', 'apps.wezterm'], restore: [...tmux, ...claimed], lists: [
    [undefined, ['_manifest']], [undefined, ['apps.wezterm']], [['wezterm'], ['apps.wezterm']], [['tmux'], ['apps.tmux', '_manifest']], [['tmux', 'apps.wezterm'], ['apps.tmux']],
  ] },
  // Only what leaves the configuration out: without a network no engine can evaluate it.
  'home-manager': { apps: [app('hello'), app('tmux')], configModules: ['apps.tmux'], restore: [...tmux, ...own], homeManager: { settings: { git: { userName: 'example' } } }, lists: [[['hello']], [['tmux'], ['apps.tmux']]] },
  'preferences': {
    apps: [{ ...app('code', 'com.visualstudio.code'), driver: 'flatpak' }, app('hello')],
    settings: [preference('code', 'apps.vscode', 'editor.tabSize', 4), preference('music', 'apps.strawberry', 'audio.directPlayback', true)], lists: [
      [['hello']], [['code'], ['apps.vscode']], [['hello'], ['apps.vscode', 'apps.strawberry']], [['hello', 'apps.vscode', 'apps.strawberry']], [undefined, ['apps.strawberry']],
    ],
  },
};

/** What the lists decide in an answer. */
const decided = ({ data, error }) => (error ? { error: error.code } : {
  actions: (data.actions ?? []).map(({ id, ref, driver, name, status, reason, standsFor, mapping, selected }) => (
    { id, ref, driver, name, status, reason, standsFor, ...(mapping?.carriedBy ? { carriedBy: mapping.carriedBy } : {}), selected })),
  restoreEntries: (data.restoreEntries ?? []).map(({ module, claimedModule, type, source, target, captureId, configSetId, selected }) => ({ module, claimedModule, type, source, target, captureId, configSetId, selected })),
  restoreModulesAvailable: data.restoreModulesAvailable,
  configResolutions: (data.configResolutions ?? []).map(({ moduleId, captureId, configSetId, resolution, status, reason, selected }) => ({ moduleId, captureId, configSetId, resolution, status, reason, selected })),
  settings: (data.settings ?? []).map(({ appId, moduleId, id, status, reason, selected }) => ({ appId, moduleId, id, status, reason, selected })),
  homeManager: !!data.homeManager,
  warnings: (data.warnings ?? []).filter(({ code }) => /_left_out$|_not_selected$/.test(code)).map(({ code, moduleId }) => ({ code, moduleId })),
});

function recordLists() {
  const record = ({ from, lists, payload = {}, ...manifest }) => {
    const files = from ? {} : {
      'manifest.jsonc': JSON.stringify({ version: 1, name: 'example', captureOs: 'linux', ...manifest }), 'files/notes.ini': 'example',
      'configs/tmux/.tmux.conf': 'example', 'configs/wezterm/.wezterm.lua': 'example', ...payload,
    };
    const ask = (options, only, filter) => decided(run(from ?? null, [
      'apply', '--dry-run', ...options, ...(filter ? ['--enable-restore', '--restore-filter', filter.join(',')] : []), ...(only ? ['--only', only.join(',')] : []), '--profile', MANIFEST,
    ], { files, refusable: true }));
    // The first look has no lists, so the fake engine gets the setup from its rows.
    return [[], ...lists].map(([only, filter]) => ({ only, filter, look: ask(['--show-left-out'], only, filter), run: ask([], only, filter) }));
  };
  // One line for each pair of lists.
  const text = Object.entries(LISTS).map(([name, setup]) => ` ${JSON.stringify(name)}: [\n${record(setup).map((lists) => `  ${JSON.stringify(lists)}`).join(',\n')}\n ]`);
  writeFileSync(path.join(ANSWERS, 'lists.json'), `{\n${text.join(',\n')}\n}\n`);
}
recordLists();
if (onlyLists) process.exit(0);

// Which commands and options the engine has. The rest of this answer is about the computer.
const { commands, features, platform } = run(null, ['capabilities']).data;
writeFileSync(path.join(ANSWERS, 'capabilities.json'), `${JSON.stringify({ commands, features: { profileInspection: features.profileInspection }, platform: { os: platform.os } }, null, 1)}\n`);

/** Before a setup: the look of the app at every row, and a dry run without the settings and with them. */
const previews = (name, options) => ({
  look: run(name, ['apply', '--dry-run', '--show-left-out', '--profile', MANIFEST], options),
  apply: run(name, ['apply', '--dry-run', '--profile', MANIFEST], options),
  restore: run(name, ['apply', '--dry-run', '--enable-restore', '--profile', MANIFEST], options),
});

/** Setups in which the person unticked an app. */
const ONLY = { 'linux-source-list': ['bat,neovim,ripgrep,jq'], 'linux-settings': ['aria2,conda'] };

/** An app that the person skips in the review. */
const SKIPPED = { 'windows-settings-older': 'winget:VSCodium.VSCodium' };

/** Profiles whose apps come through nix. Without it they wait for its one-time setup, and the engine cannot look for them. */
const BEFORE_SETUP = ['linux-settings', 'linux-settings-by-version'];

for (const { name } of readdirSync(ANSWERS, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
  const answers = {
    inspect: run(name, ['profile', 'inspect', MANIFEST]).data,
    // Of the plan the browser specs need only what stays in the save.
    plan: { staying: run(name, ['plan', '--profile', MANIFEST]).data.staying },
    ...previews(name),
    ...(ONLY[name] ? { only: Object.fromEntries(ONLY[name].map(ids => [ids, run(name, ['apply', '--dry-run', '--enable-restore', '--only', ids, '--profile', MANIFEST], { refusable: true })])) } : {}),
    ...(SKIPPED[name] ? { skipped: previews(name, { choices: { [SKIPPED[name]]: { skip: true } } }) } : {}),
    ...(BEFORE_SETUP.includes(name) ? { beforeSetup: previews(name, { tools: ['rpm', 'flatpak'] }) } : {}),
  };
  writeFileSync(path.join(ANSWERS, name, 'answers.json'), `${JSON.stringify(answers, null, 1)}\n`);
  console.log(`${name}: ${answers.apply.data.actions.length} rows, ${answers.restore.data.configResolutions?.length ?? 0} settings`);
}
