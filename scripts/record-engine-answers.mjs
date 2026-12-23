/**
 * Records what a real engine answers on Linux to the profiles in `src/test/engine-answers/`, for the fake engines of
 * the unit and browser tests. The profiles are invented; the answers are not edited.
 *
 *   npm run engine:record-answers -- <engine binary> <engine root with modules/ and catalog/>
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

const [binary, root] = process.argv.slice(2).map(argument => realpathSync(argument));
if (!binary || !root) throw new Error('Use: node scripts/record-engine-answers.mjs <engine binary> <engine root>');

/** One run on a computer that holds nothing but the profile, or not even that. An engine may refuse only where `refusable`. */
function run(name, args, { tools = TOOLS, choices, refusable = false } = {}) {
  const box = mkdtempSync(path.join(tmpdir(), 'engine-answer-'));
  try {
    mkdirSync(path.join(box, 'home/person/.local/bin'), { recursive: true });
    mkdirSync(path.join(box, 'bin'));
    for (const tool of tools) symlinkSync(`/usr/bin/${tool}`, path.join(box, 'bin', tool));
    if (name) cpSync(path.join(ANSWERS, name), path.join(box, 'profile'), { recursive: true });
    if (choices) writeFileSync(path.join(box, 'choices.json'), JSON.stringify({ version: 1, target: 'linux', apps: choices }));
    const { status, ...output } = spawnSync('bwrap', [
      '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/run', '--tmpfs', '/tmp', '--tmpfs', '/home',
      '--tmpfs', '/usr/lib/sysimage/rpm', '--tmpfs', '/var/lib/flatpak', '--bind', box, '/mnt', '--unshare-all', '--hostname', 'example',
      '--clearenv', '--setenv', 'PATH', '/mnt/bin:/mnt/home/person/.local/bin', '--setenv', 'HOME', '/mnt/home/person', '--setenv', 'USER', 'person',
      '--setenv', 'LANG', 'C.UTF-8', '--setenv', 'ENDSTATE_ROOT', root, '--chdir', '/mnt',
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

// Which commands and options the engine has. The rest of this answer is about the computer.
const { commands, features, platform } = run(null, ['capabilities']).data;
writeFileSync(path.join(ANSWERS, 'capabilities.json'), `${JSON.stringify({ commands, features: { profileInspection: features.profileInspection }, platform: { os: platform.os } }, null, 1)}\n`);

const MANIFEST = '/mnt/profile/manifest.jsonc';
/** What the app asks for before a setup: without the settings, and with them. */
const previews = (name, options) => ({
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
    ...previews(name),
    ...(ONLY[name] ? { only: Object.fromEntries(ONLY[name].map(ids => [ids, run(name, ['apply', '--dry-run', '--enable-restore', '--only', ids, '--profile', MANIFEST], { refusable: true })])) } : {}),
    ...(SKIPPED[name] ? { skipped: previews(name, { choices: { [SKIPPED[name]]: { skip: true } } }) } : {}),
    ...(BEFORE_SETUP.includes(name) ? { beforeSetup: previews(name, { tools: ['rpm', 'flatpak'] }) } : {}),
  };
  writeFileSync(path.join(ANSWERS, name, 'answers.json'), `${JSON.stringify(answers, null, 1)}\n`);
  console.log(`${name}: ${answers.apply.data.actions.length} rows, ${answers.restore.data.configResolutions?.length ?? 0} settings`);
}
