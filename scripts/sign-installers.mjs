// Signs the installers that `tauri build` has finished, for the in-app update.
//
//   node scripts/sign-installers.mjs --bundles msi,nsis
//     writes a `.sig` next to each installer. The key comes from TAURI_SIGNING_PRIVATE_KEY and
//     TAURI_SIGNING_PRIVATE_KEY_PASSWORD, which no other step of a release receives.
//
//   node scripts/sign-installers.mjs --check build --bundles msi,nsis
//     builds and signs nothing; it fails unless each installer has its `.sig`. tauri-action runs a build
//     command before it uploads, and a release gives it this one (`build` is the word the action adds).
//
// --app-version is the version that the signature names; without it, the one in tauri.conf.json.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const BUNDLE_ROOT = 'src-tauri/target/release/bundle';
const TAURI_CLI = fileURLToPath(new URL('../node_modules/@tauri-apps/cli/tauri.js', import.meta.url));
const TAURI_CONFIG = new URL('../src-tauri/tauri.conf.json', import.meta.url);

/** The installer's extension for each package type; the type is also the name of its folder. */
const EXTENSIONS = new Map([['msi', '.msi'], ['nsis', '.exe'], ['appimage', '.AppImage'], ['deb', '.deb'], ['rpm', '.rpm']]);

function findInstaller(bundle) {
  const extension = EXTENSIONS.get(bundle);
  if (!extension) throw new Error(`Unknown package type: '${bundle}'`);
  const folder = join(BUNDLE_ROOT, bundle);
  const found = existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    : [];
  if (found.length !== 1) throw new Error(`Expected one ${bundle} installer, found ${found.length} in ${folder}`);
  return join(folder, found[0].name);
}

function requireSignature(installer) {
  if (!statSync(`${installer}.sig`, { throwIfNoEntry: false })?.size) throw new Error(`${basename(installer)} has no signature`);
}

function sign(installer, version) {
  const { status } = spawnSync(process.execPath, [TAURI_CLI, 'signer', 'sign', '--app-version', version, installer], { stdio: 'inherit' });
  if (status !== 0) throw new Error(`${basename(installer)} was not signed`);
}

try {
  const { values } = parseArgs({
    allowPositionals: true,
    options: { bundles: { type: 'string', default: '' }, check: { type: 'boolean' }, 'app-version': { type: 'string' } },
  });
  const installers = values.bundles.split(',').map(findInstaller);
  if (!values.check) {
    const version = values['app-version'] ?? JSON.parse(readFileSync(TAURI_CONFIG, 'utf8')).version;
    for (const installer of installers) sign(installer, version);
  }
  installers.forEach(requireSignature);
  console.log(`${values.check ? 'Found' : 'Wrote'} the signature of ${installers.map((path) => basename(path)).join(', ')}`);
} catch (error) {
  console.error(`::error::${error.message}`);
  process.exitCode = 1;
}
