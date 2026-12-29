import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { cp, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const MIN_MODULE_COUNT = 300;

function countFilesNamed(root, wantedName) {
  if (!existsSync(root)) return 0;
  let count = 0;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const entryPath = join(root, entry.name);
    if (entry.isDirectory()) count += countFilesNamed(entryPath, wantedName);
    else if (entry.isFile() && entry.name === wantedName) count += 1;
  }
  return count;
}

export function validateEngineResources(root, minimumModules = MIN_MODULE_COUNT) {
  const resolvedRoot = resolve(root);
  const schemaPath = join(resolvedRoot, 'SCHEMA_VERSION');
  const modulesPath = join(resolvedRoot, 'modules');
  if (!existsSync(schemaPath) || !statSync(schemaPath).isFile()) {
    throw new Error(`engine resources missing SCHEMA_VERSION: ${schemaPath}`);
  }
  const schemaVersion = readFileSync(schemaPath, 'utf8').trim();
  if (!schemaVersion) throw new Error(`engine SCHEMA_VERSION is empty: ${schemaPath}`);
  if (!existsSync(modulesPath) || !statSync(modulesPath).isDirectory()) {
    throw new Error(`engine resources missing modules directory: ${modulesPath}`);
  }
  const moduleCount = countFilesNamed(modulesPath, 'module.jsonc');
  if (moduleCount < minimumModules) {
    throw new Error(`engine module catalog has ${moduleCount} module.jsonc files; expected at least ${minimumModules}`);
  }
  return { root: resolvedRoot, schemaVersion, moduleCount };
}

export function resolveEngineSourceRoot({ guiRoot, override } = {}) {
  const repositoryRoot = resolve(guiRoot ?? fileURLToPath(new URL('..', import.meta.url)));
  const explicit = override ?? process.env.ENDSTATE_ENGINE_SOURCE;
  const candidates = explicit
    ? [resolve(explicit)]
    : [join(repositoryRoot, 'endstate'), resolve(repositoryRoot, '..', 'endstate')];
  const sourceRoot = candidates.find(candidate => existsSync(join(candidate, 'modules')));
  if (!sourceRoot) {
    throw new Error(`unable to locate engine resources; checked: ${candidates.join(', ')}. Set ENDSTATE_ENGINE_SOURCE or pass --engine-root.`);
  }
  return sourceRoot;
}

export async function stageEngineResources({ sourceRoot, destinationRoot } = {}) {
  const source = resolve(sourceRoot ?? resolveEngineSourceRoot());
  const destination = resolve(destinationRoot ?? fileURLToPath(new URL('../src-tauri/engine', import.meta.url)));
  if (source === destination) throw new Error('engine resource source and destination must differ');

  const sourceFacts = validateEngineResources(source);
  // The catalogue carries the alternatives and native package mappings the cross-system setup reads; without it those silently vanish.
  if (!existsSync(join(source, 'catalog'))) throw new Error(`engine resources missing catalog directory: ${join(source, 'catalog')}`);
  await rm(destination, { recursive: true, force: true });
  await mkdir(destination, { recursive: true });
  await copyFile(join(source, 'SCHEMA_VERSION'), join(destination, 'SCHEMA_VERSION'));
  await cp(join(source, 'modules'), join(destination, 'modules'), { recursive: true });
  await cp(join(source, 'catalog'), join(destination, 'catalog'), { recursive: true });
  if (existsSync(join(source, 'bundles'))) await cp(join(source, 'bundles'), join(destination, 'bundles'), { recursive: true });
  const stagedFacts = validateEngineResources(destination);
  if (stagedFacts.moduleCount !== sourceFacts.moduleCount) {
    throw new Error(`staged module count ${stagedFacts.moduleCount} does not match source count ${sourceFacts.moduleCount}`);
  }
  return { ...stagedFacts, sourceRoot: source, destinationRoot: destination };
}

// What a package holds under licences/, for the app and for the engine beside it.
export const PACKAGED_LICENCES = [
  'licences/LICENSE.txt',
  'licences/THIRD-PARTY-NOTICES.txt',
  'licences/engine/LICENSE.txt',
  'licences/engine/NOTICE.txt',
];
export const PACKAGED_ENGINE_NOTICES = 'licences/engine/THIRD-PARTY-NOTICES.txt';
// The last engine release that came without THIRD-PARTY-NOTICES.
const LAST_ENGINE_WITHOUT_NOTICES = [2, 39, 0];

// The licence files that a package with this engine version has to hold.
export function requiredLicences(engineVersion) {
  const parts = /^(\d+)\.(\d+)\.(\d+)/.exec(String(engineVersion).trim())?.slice(1).map(Number);
  if (!parts) throw new Error(`cannot read the engine version "${engineVersion}"`);
  const changed = parts.findIndex((part, index) => part !== LAST_ENGINE_WITHOUT_NOTICES[index]);
  const later = changed >= 0 && parts[changed] > LAST_ENGINE_WITHOUT_NOTICES[changed];
  return later ? [...PACKAGED_LICENCES, PACKAGED_ENGINE_NOTICES] : PACKAGED_LICENCES;
}

export function pinnedEngineVersion() {
  return readFileSync(new URL('../ENGINE_VERSION', import.meta.url), 'utf8').trim();
}

// Collect the licence files of the app and of the engine at `sourceRoot` in one folder.
export async function stageLicences({ sourceRoot, guiRoot, destinationRoot, engineVersion } = {}) {
  const app = resolve(guiRoot ?? fileURLToPath(new URL('..', import.meta.url)));
  const destination = resolve(destinationRoot ?? join(app, 'src-tauri', 'licences'));
  const required = requiredLicences(engineVersion ?? pinnedEngineVersion());
  await rm(destination, { recursive: true, force: true });
  await mkdir(join(destination, 'engine'), { recursive: true });
  for (const packaged of [...PACKAGED_LICENCES, PACKAGED_ENGINE_NOTICES]) {
    const [owner, name] = packaged.startsWith('licences/engine/')
      ? [resolve(sourceRoot), packaged.slice('licences/engine/'.length)]
      : [app, packaged.slice('licences/'.length)];
    // .txt, so that a click opens the file on Windows.
    const source = join(owner, name.replace(/\.txt$/, ''));
    if (existsSync(source)) await copyFile(source, join(destination, packaged.slice('licences/'.length)));
    else if (required.includes(packaged)) throw new Error(`licence file missing: ${source}`);
  }
  return destination;
}

// Every archive of an engine release has the same list, and tar reads this one on each system.
const ARCHIVE = 'endstate-linux-amd64.tar.gz';
const DESCRIPTIONS = 'catalog/app-descriptions.json';

// A package with fewer lines has the short list of the engine's source.
const MIN_DESCRIPTION_COUNT = 2000;

/** The files of a release are public, so this needs no token: the job that builds a release has one that can write. */
async function downloadArchive(version, folder) {
  for (const name of [ARCHIVE, `${ARCHIVE}.sha256`]) {
    const url = `https://github.com/substrate-systems/endstate/releases/download/v${version}/${name}`;
    for (let tries = 3; ; tries -= 1) {
      try {
        const answer = await fetch(url, { signal: AbortSignal.timeout(120_000) });
        if (!answer.ok) throw new Error(`${answer.status} ${answer.statusText}`);
        await writeFile(join(folder, name), Buffer.from(await answer.arrayBuffer()));
        break;
      } catch (error) {
        if (tries === 1) throw new Error(`could not download ${url}: ${error.message}`, { cause: error });
      }
    }
  }
}

function countDescriptions(file) {
  const { winget = {}, brew = {} } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  return Object.keys(winget).length + Object.keys(brew).length;
}

/** Fails for a package without the descriptions of the engine release. */
export function requireDescriptions(engineRoot, minimum = MIN_DESCRIPTION_COUNT) {
  const count = countDescriptions(join(engineRoot, DESCRIPTIONS));
  if (count < minimum) throw new Error(`package has ${count} app descriptions; expected at least ${minimum}`);
  return count;
}

const keptDescriptions = (engineVersion, keptRoot) =>
  join(keptRoot ?? fileURLToPath(new URL('../src-tauri/engine-release', import.meta.url)), engineVersion ?? pinnedEngineVersion(), DESCRIPTIONS);

/** Puts the descriptions that `stageDescriptions` kept into resources that were staged again from the source. */
export async function restoreDescriptions({ destinationRoot, engineVersion, keptRoot } = {}) {
  const kept = keptDescriptions(engineVersion, keptRoot);
  if (!existsSync(kept)) return false;
  await copyFile(kept, join(destinationRoot, DESCRIPTIONS));
  return true;
}

/**
 * The release of the engine has a line for nearly every app. Its source has only those of a few. Returns the number of
 * lines. The build of the app stages the source again (scripts/rebuild-engine.cjs), so the list is kept outside of it.
 */
export async function stageDescriptions({ destinationRoot, engineVersion, keptRoot, download = downloadArchive } = {}) {
  const kept = keptDescriptions(engineVersion, keptRoot);
  await rm(kept, { force: true });
  const work = await mkdtemp(join(tmpdir(), 'endstate-descriptions-'));
  try {
    await download(engineVersion ?? pinnedEngineVersion(), work);
    const expected = readFileSync(join(work, `${ARCHIVE}.sha256`), 'utf8').trim().split(/\s+/)[0].toLowerCase();
    if (createHash('sha256').update(readFileSync(join(work, ARCHIVE))).digest('hex') !== expected) {
      throw new Error(`the checksum of ${ARCHIVE} is wrong`);
    }
    // In the folder itself, because some versions of tar take the C: of a path for another computer.
    execFileSync('tar', ['-xzf', ARCHIVE, `./${DESCRIPTIONS}`], { cwd: work });
    const lines = countDescriptions(join(work, DESCRIPTIONS));
    // A release that was built without the public catalogues carries the short list of the source.
    if (lines <= countDescriptions(join(destinationRoot, DESCRIPTIONS))) throw new Error('the engine release has no descriptions beyond those of its source');
    await mkdir(dirname(kept), { recursive: true });
    await copyFile(join(work, DESCRIPTIONS), kept);
    await restoreDescriptions({ destinationRoot, engineVersion, keptRoot });
    return lines;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

function readOption(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const sourceRoot = resolveEngineSourceRoot({ override: readOption('--engine-root') });
  const result = await stageEngineResources({
    sourceRoot,
    destinationRoot: readOption('--destination'),
  });
  if (process.argv.includes('--release-descriptions')) {
    console.log(`Staged ${await stageDescriptions({ destinationRoot: result.destinationRoot })} descriptions from the engine release`);
  }
  const licences = await stageLicences({ sourceRoot });
  console.log(`Staged the licences to ${licences}`);
  console.log(`Staged ${result.moduleCount} engine modules and SCHEMA_VERSION ${result.schemaVersion} from ${result.sourceRoot} to ${result.destinationRoot}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
