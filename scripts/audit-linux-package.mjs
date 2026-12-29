import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';
import { chmod, copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';

import engineTargets from './engine-target.cjs';
import { pinnedEngineVersion, requiredLicences, requireDescriptions, validateEngineResources } from './engine-resources.mjs';
import {
  isMainModule, parseAuditArguments, parseSuccessfulEnvelope, reportAuditResult, run, runCatalogSmokeApply,
  validateCatalogMappingEnvelope, validateScheduleRegistration,
} from './packaged-engine-checks.mjs';

// The engine release excludes these from the package (engine-bundling spec).
const EXCLUDED_ENGINE_DIRECTORIES = ['bin', 'engine', 'drivers', 'restorers', 'verifiers', 'payload', 'state', 'logs'];

function isElf(path) {
  const descriptor = openSync(path, 'r');
  try {
    const magic = Buffer.alloc(4);
    readSync(descriptor, magic, 0, 4, 0);
    return magic.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]));
  } finally {
    closeSync(descriptor);
  }
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

function desktopEntryBinary(applicationsDirectory) {
  if (!existsSync(applicationsDirectory)) return { error: `package has no ${applicationsDirectory}` };
  const entries = readdirSync(applicationsDirectory).filter(name => name.endsWith('.desktop'));
  if (entries.length !== 1) return { error: `expected exactly one .desktop entry, found ${entries.length}` };
  const exec = readFileSync(join(applicationsDirectory, entries[0]), 'utf8')
    .split(/\r?\n/)
    .find(line => line.startsWith('Exec='));
  const command = exec?.slice('Exec='.length).trim().split(/\s+/)[0];
  return command ? { name: basename(command.replaceAll('"', '')) } : { error: `${entries[0]} has no Exec= command` };
}

function missingLicences(resourceRoot, licences = requiredLicences(pinnedEngineVersion())) {
  return licences
    .filter(path => !statSync(join(resourceRoot, path), { throwIfNoEntry: false })?.size)
    .map(path => `package is missing ${path}: ${join(resourceRoot, path)}`);
}

// The libraries that the app's window needs from the system, and the Debian package that owns each. An rpm
// requires the library by its own name.
const SYSTEM_LIBRARIES = { 'libwebkit2gtk-4.1.so.0': 'libwebkit2gtk-4.1-0', 'libgtk-3.so.0': 'libgtk-3-0' };

// Every compiled program or library in the tree other than the app and its engine, relative to the root.
export function packedLibraries(root, programs) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath ?? entry.path, entry.name))
    .filter(path => !programs.includes(path) && isElf(path))
    .map(path => path.slice(root.length + 1).replaceAll('\\', '/'));
}

// A deb and an rpm must use the libraries of the system they are installed on: a packed copy would oblige the
// release to bring its licence text and its source. `dynamic` is what `readelf -d` prints for the app binary,
// `declared` what the package says it depends on.
export function systemLibraryProblems({ packed, dynamic, declared }) {
  const errors = packed.map(path => `package packs a library or program of its own: ${path}`);
  if (/\((?:RPATH|RUNPATH)\)/.test(dynamic)) errors.push('app binary names a library folder of its own (RPATH or RUNPATH)');
  for (const [library, debianPackage] of Object.entries(SYSTEM_LIBRARIES)) {
    if (!dynamic.includes(`[${library}]`)) errors.push(`app binary does not load ${library} from the system`);
    if (!declared.includes(library) && !declared.includes(debianPackage)) errors.push(`package does not depend on the system's ${library}`);
  }
  return errors;
}

function declaredDependencies(artifact) {
  return extname(artifact).toLowerCase() === '.deb'
    ? run('dpkg-deb', ['-f', resolve(artifact), 'Depends'], { stage: "read the deb's dependencies" }).stdout
    : run('rpm', ['-qpR', resolve(artifact)], { stage: "read the rpm's dependencies" }).stdout;
}

// Inspect an extracted deb, rpm or AppImage tree the way the installed app resolves it:
// the sidecar sits beside the app binary and the resources under ../lib/<productName>.
export function inspectPackageTree(root, { productName, sidecarName, expectedModuleCount }) {
  const errors = [];
  const binDirectory = join(root, 'usr', 'bin');
  const facts = { mainBinary: null, sidecar: null, engineRoot: null, moduleCount: 0 };

  const entry = desktopEntryBinary(join(root, 'usr', 'share', 'applications'));
  if (entry.error) {
    errors.push(entry.error);
  } else {
    facts.mainBinary = join(binDirectory, entry.name);
  }
  for (const [label, path] of [['app binary', facts.mainBinary], ['sidecar', join(binDirectory, sidecarName)]]) {
    if (!path) continue;
    if (!existsSync(path)) errors.push(`package is missing the ${label}: ${path}`);
    else if (!isElf(path)) errors.push(`${label} is not an ELF executable: ${path}`);
    else if ((statSync(path).mode & 0o111) === 0) errors.push(`${label} is not executable: ${path}`);
    else if (label === 'sidecar') facts.sidecar = path;
  }
  // The deb would otherwise shadow, or conflict with, a CLI install of the engine.
  if (existsSync(join(binDirectory, 'endstate'))) {
    errors.push('package installs usr/bin/endstate, which shadows a CLI install of the engine');
  }

  errors.push(...missingLicences(join(root, 'usr', 'lib', productName)));

  const engineRoot = join(root, 'usr', 'lib', productName, 'engine');
  try {
    const catalogue = validateEngineResources(engineRoot);
    facts.engineRoot = engineRoot;
    facts.moduleCount = catalogue.moduleCount;
    if (catalogue.moduleCount !== expectedModuleCount) {
      errors.push(`package has ${catalogue.moduleCount} engine modules; expected exactly ${expectedModuleCount}`);
    }
    const catalogDirectory = join(engineRoot, 'catalog');
    if (!existsSync(catalogDirectory) || readdirSync(catalogDirectory).length === 0) {
      errors.push(`package is missing engine/catalog/: ${catalogDirectory}`);
    }
    for (const name of EXCLUDED_ENGINE_DIRECTORIES) {
      if (existsSync(join(engineRoot, name))) errors.push(`package ships engine/${name}/, which the engine package excludes`);
    }
  } catch (error) {
    errors.push(error.message);
  }
  return { valid: errors.length === 0, errors, facts };
}

// Run the packaged sidecar against the packaged catalogue with a throwaway home.
// `appDirectory` is the AppImage mount root that the AppImage runtime exports as APPDIR.
async function smokePackagedSidecar({ sidecar, engineRoot, workDirectory, appDirectory }) {
  const home = join(workDirectory, 'home');
  await mkdir(home, { recursive: true });
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_DATA_HOME: join(home, '.local', 'share'),
    XDG_STATE_HOME: join(home, '.local', 'state'),
    XDG_CACHE_HOME: join(home, '.cache'),
    ENDSTATE_ROOT: engineRoot,
    ...(appDirectory ? { APPDIR: appDirectory } : {}),
  };

  const capabilities = parseSuccessfulEnvelope(
    run(sidecar, ['capabilities', '--json'], { env, cwd: workDirectory, timeout: 120_000, stage: 'run the packaged sidecar' }),
    'capabilities',
  );
  validateScheduleRegistration(capabilities, { insideAppImage: Boolean(appDirectory) });

  const apply = parseSuccessfulEnvelope(
    await runCatalogSmokeApply(sidecar, join(workDirectory, 'catalog-smoke.jsonc'), { env, cwd: workDirectory, timeout: 120_000, stage: 'map the catalogue with the packaged sidecar' }),
    'apply',
  );
  validateCatalogMappingEnvelope(apply);
  return { cliVersion: capabilities.cliVersion };
}

async function extractPackage(artifact, workDirectory) {
  const extension = extname(artifact).toLowerCase();
  if (extension === '.deb') {
    const root = join(workDirectory, 'deb-root');
    await mkdir(root, { recursive: true });
    run('dpkg-deb', ['-x', resolve(artifact), root], { stage: 'extract the deb' });
    return root;
  }
  if (extension === '.rpm') {
    // bsdtar reads the rpm directly, one tool and one exit status. A two-tool pipe failed in CI with no message.
    const root = join(workDirectory, 'rpm-root');
    await mkdir(root, { recursive: true });
    run('bsdtar', ['-xf', resolve(artifact), '-C', root], { stage: 'extract the rpm' });
    return root;
  }
  if (extension === '.appimage') {
    // The AppImage extracts into ./squashfs-root and needs no FUSE to do so.
    const copy = join(workDirectory, 'package.AppImage');
    await copyFile(resolve(artifact), copy);
    await chmod(copy, 0o755);
    run(copy, ['--appimage-extract'], { cwd: workDirectory, timeout: 300_000, stage: 'extract the AppImage' });
    return join(workDirectory, 'squashfs-root');
  }
  throw new Error(`unsupported package type: ${artifact}`);
}

async function auditArtifact(artifact, { productName, stageRoot, target }) {
  const workDirectory = await mkdtemp(join(tmpdir(), 'endstate-linux-audit-'));
  try {
    const root = await extractPackage(artifact, workDirectory);
    const staged = validateEngineResources(stageRoot);
    requireDescriptions(join(root, 'usr', 'lib', productName, 'engine'));
    const inspection = inspectPackageTree(root, {
      productName,
      sidecarName: target.installed,
      expectedModuleCount: staged.moduleCount,
    });
    if (!inspection.valid) return { artifact: resolve(artifact), errors: inspection.errors };

    const pinned = resolve('src-tauri', 'binaries', target.sidecar);
    if (sha256(inspection.facts.sidecar) !== sha256(pinned)) {
      return { artifact: resolve(artifact), errors: [`packaged sidecar differs from the pinned engine at ${pinned}`] };
    }
    const isAppImage = extname(artifact).toLowerCase() === '.appimage';
    const packed = packedLibraries(root, [inspection.facts.mainBinary, inspection.facts.sidecar]);
    if (!isAppImage) {
      const dynamic = run('readelf', ['-d', '--wide', inspection.facts.mainBinary], { stage: 'read the libraries of the app binary' }).stdout;
      const errors = systemLibraryProblems({ packed, dynamic, declared: declaredDependencies(artifact) });
      if (errors.length > 0) return { artifact: resolve(artifact), errors };
    }
    const smoke = await smokePackagedSidecar({
      sidecar: inspection.facts.sidecar,
      engineRoot: inspection.facts.engineRoot,
      workDirectory,
      appDirectory: isAppImage ? root : undefined,
    });
    const relativePath = path => path.slice(root.length + 1);
    return {
      artifact: resolve(artifact),
      errors: [],
      summary: `app ${relativePath(inspection.facts.mainBinary)}, sidecar ${relativePath(inspection.facts.sidecar)} `
        + `(engine ${smoke.cliVersion}, identical to the pinned binary), engine resources ${relativePath(inspection.facts.engineRoot)} `
        + `with ${inspection.facts.moduleCount} modules; sidecar mapped git to apps.git from the packaged catalogue`
        + (isAppImage ? `; schedule registration refused inside the AppImage mount; packs ${packed.length} libraries and programs of the build system, so it is not for a release`
          : '; schedule registration not refused; packs no library and uses those of the system'),
    };
  } finally {
    await rm(workDirectory, { recursive: true, force: true });
  }
}

// The installed package, as the app resolves it: the sidecar in /usr/bin and the resources in /usr/lib/<productName>.
async function auditInstalled({ productName, target }) {
  const workDirectory = await mkdtemp(join(tmpdir(), 'endstate-installed-audit-'));
  try {
    const sidecar = join('/usr', 'bin', target.installed);
    const engineRoot = join('/usr', 'lib', productName, 'engine');
    const catalogue = validateEngineResources(engineRoot);
    requireDescriptions(engineRoot);
    const missing = missingLicences(join('/usr', 'lib', productName));
    if (missing.length > 0) return { artifact: sidecar, errors: missing };
    const smoke = await smokePackagedSidecar({ sidecar, engineRoot, workDirectory });
    return {
      artifact: sidecar,
      errors: [],
      summary: `installed sidecar ran from its installed path (engine ${smoke.cliVersion}), engine resources ${engineRoot} `
        + `with ${catalogue.moduleCount} modules; sidecar mapped git to apps.git from the installed catalogue; schedule registration not refused`,
    };
  } finally {
    await rm(workDirectory, { recursive: true, force: true });
  }
}

async function main() {
  if (process.argv[2] === '--installed') {
    const { productName } = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
    // The machine that holds an installed package needs no Rust toolchain, so its target comes from its own CPU.
    const architecture = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];
    const target = engineTargets.describeEngineTarget(`${architecture}-unknown-linux-gnu`);
    reportAuditResult(await auditInstalled({ productName, target }).catch(error => ({
      artifact: 'installed package',
      errors: [error instanceof Error ? error.message : String(error)],
    })));
    return;
  }
  const { stageRoot, packages: artifacts } = parseAuditArguments(process.argv);
  if (artifacts.length === 0) throw new Error('usage: node scripts/audit-linux-package.mjs <package.deb|package.rpm|package.AppImage> [...] | --installed');
  const { productName } = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
  const target = engineTargets.engineTarget();
  if (target.goos !== 'linux') throw new Error(`the Linux package audit needs a Linux target, got ${target.goos}`);

  // A package that cannot be audited fails on its own line, and the packages after it are still audited.
  for (const artifact of artifacts) {
    reportAuditResult(await auditArtifact(artifact, { productName, stageRoot, target }).catch(error => ({
      artifact: resolve(artifact),
      errors: [error instanceof Error ? error.message : String(error)],
    })));
  }
}

if (isMainModule(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
