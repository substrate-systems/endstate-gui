/**
 * Records what a real engine answers on Linux to the profiles in `src/test/engine-answers/`, for the fake engines of
 * the unit and browser tests. The profiles are invented; the answers are not edited.
 *
 *   node scripts/record-engine-answers.mjs <engine binary> <engine root with modules/ and catalog/>
 *
 * Needs bwrap, nix, rpm and flatpak. The engine sees an empty home, no installed package, no network and no other
 * program of this computer, so an answer says nothing about the computer that recorded it. Every run is a dry run.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ANSWERS = fileURLToPath(new URL('../src/test/engine-answers/', import.meta.url));
const TOOLS = ['nix', 'rpm', 'flatpak'];

const [binary, root] = process.argv.slice(2).map(argument => realpathSync(argument));
if (!binary || !root) throw new Error('Use: node scripts/record-engine-answers.mjs <engine binary> <engine root>');

/** One run on a computer that holds nothing but the profile, or not even that. */
function run(name, args, tools = TOOLS) {
  const box = mkdtempSync(path.join(tmpdir(), 'engine-answer-'));
  try {
    mkdirSync(path.join(box, 'home/person/.local/bin'), { recursive: true });
    mkdirSync(path.join(box, 'bin'));
    for (const tool of tools) symlinkSync(`/usr/bin/${tool}`, path.join(box, 'bin', tool));
    if (name) cpSync(path.join(ANSWERS, name), path.join(box, 'profile'), { recursive: true });
    const { status, ...output } = spawnSync('bwrap', [
      '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/run', '--tmpfs', '/tmp', '--tmpfs', '/home',
      '--tmpfs', '/usr/lib/sysimage/rpm', '--tmpfs', '/var/lib/flatpak', '--bind', box, '/mnt', '--unshare-all', '--hostname', 'example',
      '--clearenv', '--setenv', 'PATH', '/mnt/bin:/mnt/home/person/.local/bin', '--setenv', 'HOME', '/mnt/home/person', '--setenv', 'USER', 'person',
      '--setenv', 'LANG', 'C.UTF-8', '--setenv', 'ENDSTATE_ROOT', root, '--chdir', '/mnt',
      binary, ...args, ...(name ? ['--profile', '/mnt/profile/manifest.jsonc'] : []), '--json', '--events', 'jsonl',
    ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    // The folder where it unpacks settings has a new number every time.
    const [stdout, stderr] = [output.stdout, output.stderr].map(text => text.replace(/\.endstate-stage-\d+/g, '.endstate-stage-0'));
    const envelope = JSON.parse(stdout);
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
const { commands, platform } = run(null, ['capabilities']).data;
writeFileSync(path.join(ANSWERS, 'capabilities.json'), `${JSON.stringify({ commands, platform: { os: platform.os } }, null, 1)}\n`);

/** Runs that name a part of the profile, as Set up does when the person leaves an app out. */
const PARTS = {
  'windows-settings': [['--only', 'vscodium-vscodium', '--restore-filter', 'apps.vscodium']],
  'linux-source-list': [['--only', 'bat,neovim,ripgrep,jq']],
  'linux-settings': [
    ['--only', 'aria2,com-vscodium-codium', '--restore-filter', 'apps.aria2,apps.vscodium'],
    ['--only', 'aria2,conda', '--restore-filter', 'apps.aria2'],
    ['--only', 'aria2,apps.vscodium', '--restore-filter', 'apps.aria2,apps.vscodium'],
    ['--only', 'apps.conda', '--restore-filter', 'apps.conda'],
  ],
  'linux-settings-by-version': [['--only', 'ripgrep', '--restore-filter', 'apps.ripgrep'], ['--only', 'poetry', '--restore-filter', 'apps.poetry']],
};

/** Profiles whose apps come through nix. Without it they wait for its one-time setup, and the engine cannot look for them. */
const BEFORE_SETUP = ['linux-settings', 'linux-settings-by-version'];

for (const entry of readdirSync(ANSWERS, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const answers = {
    plan: run(entry.name, ['plan', '--target', 'linux']),
    apply: run(entry.name, ['apply', '--dry-run']),
    restore: run(entry.name, ['apply', '--dry-run', '--enable-restore']),
    parts: (PARTS[entry.name] ?? []).map(args => ({ args, ...run(entry.name, ['apply', '--dry-run', '--enable-restore', ...args]) })),
    ...(BEFORE_SETUP.includes(entry.name) ? {
      beforeSetup: {
        apply: run(entry.name, ['apply', '--dry-run'], ['rpm', 'flatpak']),
        restore: run(entry.name, ['apply', '--dry-run', '--enable-restore'], ['rpm', 'flatpak']),
      },
    } : {}),
  };
  writeFileSync(path.join(ANSWERS, entry.name, 'answers.json'), `${JSON.stringify(answers, null, 1)}\n`);
  console.log(`${entry.name}: ${answers.apply.data.actions.length} rows, ${answers.restore.data.configResolutions?.length ?? 0} settings`);
}
