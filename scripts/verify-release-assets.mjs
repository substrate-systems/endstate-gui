// Verifies that a GitHub release holds what every platform's installer and updater needs, before it is published:
// each installer with its signature, a latest.json entry per installer and per platform, and a signature that
// verifies against the updater public key in tauri.conf.json.
//
//   node scripts/verify-release-assets.mjs --tag <tag> --platform windows --platform linux [--repo owner/name]
//
// Needs the `gh` CLI (authenticated) and, to check signatures, the `minisign` CLI.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isMainModule } from './packaged-engine-checks.mjs';

// The updater picks `<os>-<arch>-<bundle>` first and `<os>-<arch>` after it, so a platform needs both forms.
// Each bundle type maps to the extension of the installer file it produces.
export const PLATFORMS = {
  windows: { key: 'windows-x86_64', bundles: { msi: '.msi', nsis: '.exe' } },
  linux: { key: 'linux-x86_64', bundles: { deb: '.deb', rpm: '.rpm' } },
};

// An AppImage carries copies of the system's libraries, whose licences ask for their texts and their exact source
// beside it. Until a release brings those, an AppImage on it is a mistake.
const WITHHELD = '.AppImage';

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

// The asset that an updater entry points at, or null when the address is anything other than an https download
// of this repository's release: another host, repository or tag, a port, credentials, a query or a fragment.
function assetNameOf(url, { repo, tag }) {
  const release = `https://github.com/${repo}/releases/download/${tag}/`;
  try {
    const { href } = new URL(url);
    if (!href.startsWith(release)) return null;
    const name = decodeURIComponent(href.slice(release.length));
    return /^[^/\\?#]+$/.test(name) ? name : null;
  } catch {
    return null;
  }
}

// Pure check of one release of `repo` (owner/name). `assetNames` lists the release assets, `signatures` maps an installer's asset
// name to the text of its `.sig` asset, and `latest` is the parsed latest.json. Returns every problem found.
export function checkReleaseAssets({ repo, tag, platforms, assetNames, signatures, latest }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw new Error(`the repository is not an owner/name pair: ${repo}`);
  const errors = [];
  const names = new Set(assetNames);
  if (!names.has('latest.json')) return ['latest.json is not a release asset'];
  if (!latest || typeof latest !== 'object' || typeof latest.platforms !== 'object') {
    return ['latest.json has no platforms object'];
  }
  if (!SEMVER.test(String(latest.version))) errors.push(`latest.json version is not a bare semver: ${latest.version}`);

  // A build that somebody starts by hand can take newer code than the tag. A rehearsal has a tag of its own kind.
  if (tag.startsWith('gui-v') && tag !== `gui-v${latest.version}`) errors.push(`latest.json has version ${latest.version}, and the tag is ${tag}`);

  for (const name of names) {
    if (name.endsWith(WITHHELD)) errors.push(`${name} must not be on a release: it packs system libraries without their licence texts and source`);
  }

  // `extensions` is the one installer extension a bundle entry must point at, or the list a generic entry may use.
  function checkEntry(key, entry, extensions) {
    if (!entry) {
      errors.push(`latest.json has no ${key} entry`);
      return;
    }
    const name = assetNameOf(entry.url, { repo, tag });
    if (!name) {
      errors.push(`latest.json ${key} url is not an https download from release ${tag} of ${repo}: ${entry.url}`);
      return;
    }
    if (![extensions].flat().some(extension => name.endsWith(extension))) {
      errors.push(`latest.json ${key} points at ${name}, which is not a ${[extensions].flat().join(' or ')} installer`);
    }
    if (!names.has(name)) errors.push(`latest.json ${key} points at ${name}, which is not a release asset`);
    if (!names.has(`${name}.sig`)) errors.push(`${name} has no ${name}.sig asset`);
    else if (String(entry.signature ?? '').trim() !== String(signatures[name] ?? '').trim()) {
      errors.push(`latest.json ${key} signature differs from the ${name}.sig asset`);
    }
    if (latest.version && !name.includes(latest.version)) errors.push(`${name} does not carry latest.json version ${latest.version}`);
  }

  for (const platformName of platforms) {
    const platform = PLATFORMS[platformName];
    if (!platform) {
      errors.push(`unknown platform: ${platformName}`);
      continue;
    }
    const installers = Object.values(platform.bundles);
    for (const [bundle, extension] of Object.entries(platform.bundles)) {
      if (![...names].some(name => name.endsWith(extension))) errors.push(`${platformName}: no ${extension} installer asset`);
      if (![...names].some(name => name.endsWith(`${extension}.sig`))) errors.push(`${platformName}: no ${extension}.sig signature asset`);
      const key = `${platform.key}-${bundle}`;
      checkEntry(key, latest.platforms[key], extension);
    }
    checkEntry(platform.key, latest.platforms[platform.key], installers);
  }
  return errors;
}

function gh(args, options = {}) {
  const result = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')} failed: ${(result.stderr || result.stdout || result.error?.message || '').trim()}`);
  return result.stdout;
}

// Tauri stores the minisign key and each signature as base64 of the minisign file's text.
function decodeMinisignFile(base64) {
  return Buffer.from(base64.trim(), 'base64').toString('utf8');
}

function verifySignature({ file, signature, pubkey, workDirectory }) {
  const signatureFile = join(workDirectory, 'installer.minisig');
  const pubkeyFile = join(workDirectory, 'updater.pub');
  writeFileSync(signatureFile, decodeMinisignFile(signature));
  writeFileSync(pubkeyFile, decodeMinisignFile(pubkey));
  const result = spawnSync('minisign', ['-V', '-p', pubkeyFile, '-x', signatureFile, '-m', file], { encoding: 'utf8' });
  if (result.error) throw new Error(`could not run minisign: ${result.error.message}`);
  if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim() || `minisign exited ${result.status}`);
}

function parseArguments(argv) {
  const parsed = { tag: '', repo: process.env.GITHUB_REPOSITORY ?? '', platforms: [] };
  for (let index = 2; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (!value) throw new Error(`${flag} needs a value`);
    if (flag === '--tag') parsed.tag = value;
    else if (flag === '--repo') parsed.repo = value;
    else if (flag === '--platform') parsed.platforms.push(value);
    else throw new Error(`unknown argument: ${flag}`);
  }
  if (!parsed.tag || !parsed.repo || parsed.platforms.length === 0) {
    throw new Error('usage: node scripts/verify-release-assets.mjs --tag <tag> --platform windows|linux [--platform ...] [--repo owner/name]');
  }
  return parsed;
}

function main() {
  const { tag, repo, platforms } = parseArguments(process.argv);
  const { plugins } = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
  const pubkey = plugins?.updater?.pubkey;
  if (!pubkey) throw new Error('src-tauri/tauri.conf.json has no plugins.updater.pubkey');

  const workDirectory = mkdtempSync(join(tmpdir(), 'endstate-release-verify-'));
  try {
    const assetNames = JSON.parse(gh(['release', 'view', tag, '--repo', repo, '--json', 'assets'])).assets.map(asset => asset.name);
    console.log(`Assets on ${tag}: ${assetNames.join(' ')}`);
    gh(['release', 'download', tag, '--repo', repo, '--dir', workDirectory, '--clobber', '--pattern', '*']);

    const latest = JSON.parse(readFileSync(join(workDirectory, 'latest.json'), 'utf8'));
    const signatures = Object.fromEntries(
      assetNames.filter(name => name.endsWith('.sig')).map(name => [name.slice(0, -'.sig'.length), readFileSync(join(workDirectory, name), 'utf8')]),
    );
    const errors = checkReleaseAssets({ repo, tag, platforms, assetNames, signatures, latest });

    const verified = [];
    if (errors.length === 0) {
      for (const platformName of platforms) {
        const platform = PLATFORMS[platformName];
        for (const [bundle] of Object.entries(platform.bundles)) {
          const entry = latest.platforms[`${platform.key}-${bundle}`];
          const name = assetNameOf(entry.url, { repo, tag });
          try {
            verifySignature({ file: join(workDirectory, name), signature: entry.signature, pubkey, workDirectory });
            verified.push(`${platform.key}-${bundle}: ${name}`);
          } catch (error) {
            errors.push(`${name} does not verify against the updater public key: ${error.message}`);
          }
        }
      }
    }

    if (errors.length > 0) {
      console.error(`::error::Release ${tag} is not ready to publish:\n- ${errors.join('\n- ')}`);
      process.exitCode = 1;
      return;
    }
    console.log(`Verified ${platforms.join(' + ')} on ${tag}: installers, signatures and latest.json entries are present and every signature verifies.`);
    for (const line of verified) console.log(`  signature verified for ${line}`);
  } finally {
    rmSync(workDirectory, { recursive: true, force: true });
  }
}

if (isMainModule(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
