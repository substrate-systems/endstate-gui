import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import * as installerAudit from './audit-windows-installer.mjs';
import {
  PACKAGED_ENGINE_NOTICES, PACKAGED_LICENCES, requiredLicences, requireDescriptions, restoreDescriptions, stageDescriptions, stageEngineResources, stageLicences, validateEngineResources,
} from './engine-resources.mjs';

const { auditInventory } = installerAudit;

async function makeCatalog(root, count, { schema = true, payload = false } = {}) {
  if (schema) await writeFile(join(root, 'SCHEMA_VERSION'), '1\n');
  for (let index = 0; index < count; index += 1) {
    const moduleDir = join(root, 'modules', 'apps', `app-${String(index).padStart(3, '0')}`);
    await mkdir(moduleDir, { recursive: true });
    await writeFile(join(moduleDir, 'module.jsonc'), '{}\n');
  }
  if (payload) {
    const payloadDir = join(root, 'payload', 'apps', 'user-data');
    await mkdir(payloadDir, { recursive: true });
    await writeFile(join(payloadDir, 'secret.txt'), 'must not bundle\n');
  }
}

test('resource validation rejects incomplete engine catalogs', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'endstate-engine-source-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  await makeCatalog(root, 300, { schema: false });
  assert.throws(() => validateEngineResources(root), /SCHEMA_VERSION/);

  await writeFile(join(root, 'SCHEMA_VERSION'), '1\n');
  await rm(join(root, 'modules'), { recursive: true, force: true });
  await makeCatalog(root, 299);
  assert.throws(() => validateEngineResources(root), /at least 300/);
});

test('resource staging copies the shipped catalog and excludes captured payloads', async (t) => {
  const source = await mkdtemp(join(tmpdir(), 'endstate-engine-source-'));
  const destination = await mkdtemp(join(tmpdir(), 'endstate-engine-stage-'));
  t.after(() => Promise.all([
    rm(source, { recursive: true, force: true }),
    rm(destination, { recursive: true, force: true }),
  ]));
  await makeCatalog(source, 300, { payload: true });
  await mkdir(join(source, 'bundles'));
  await writeFile(join(source, 'bundles', 'essentials.jsonc'), '{}\n');
  await mkdir(join(source, 'catalog'));
  await writeFile(join(source, 'catalog', 'providers.jsonc'), '{}\n');

  const result = await stageEngineResources({ sourceRoot: source, destinationRoot: destination });

  assert.equal(result.moduleCount, 300);
  assert.equal((await readFile(join(destination, 'SCHEMA_VERSION'), 'utf8')).trim(), '1');
  assert.equal(await readFile(join(destination, 'bundles', 'essentials.jsonc'), 'utf8'), '{}\n');
  assert.equal(await readFile(join(destination, 'catalog', 'providers.jsonc'), 'utf8'), '{}\n');
  await assert.rejects(readFile(join(destination, 'payload', 'apps', 'user-data', 'secret.txt')), /ENOENT/);
  assert.equal(validateEngineResources(destination).moduleCount, 300);
});

test('the packages take the descriptions from the engine release', async (t) => {
  const destination = await mkdtemp(join(tmpdir(), 'endstate-engine-stage-'));
  const keptRoot = await mkdtemp(join(tmpdir(), 'endstate-engine-kept-'));
  t.after(() => Promise.all([destination, keptRoot].map((folder) => rm(folder, { recursive: true, force: true }))));
  const file = join(destination, 'catalog', 'app-descriptions.json');
  mkdirSync(join(destination, 'catalog'));
  writeFileSync(file, '{"winget":{"Example.Paint":"Paints"}}');
  const releaseWith = (list, checksum) => (version, folder) => {
    assert.equal(version, '9.9.9');
    mkdirSync(join(folder, 'catalog'));
    writeFileSync(join(folder, 'catalog', 'app-descriptions.json'), list);
    execFileSync('tar', ['-czf', 'endstate-linux-amd64.tar.gz', './catalog'], { cwd: folder });
    rmSync(join(folder, 'catalog'), { recursive: true });
    const archive = readFileSync(join(folder, 'endstate-linux-amd64.tar.gz'));
    writeFileSync(join(folder, 'endstate-linux-amd64.tar.gz.sha256'), `${checksum ?? createHash('sha256').update(archive).digest('hex')}  endstate-linux-amd64.tar.gz\n`);
  };
  const stage = (download) => stageDescriptions({ destinationRoot: destination, engineVersion: '9.9.9', keptRoot, download });

  const list = '{"winget":{"Example.Paint":"Paints"},"brew":{"cask:paint":"Paints"}}';
  await assert.rejects(stage(releaseWith(list, '0'.repeat(64))), /checksum/);
  await assert.rejects(stage(releaseWith('{"winget":{}}')), /no descriptions/);
  await assert.rejects(stage(releaseWith('{"winget":{"Example.Paint":"Paints"}}')), /no descriptions beyond/);
  assert.equal(await readFile(file, 'utf8'), '{"winget":{"Example.Paint":"Paints"}}');
  assert.equal(await stage(releaseWith(list)), 2);
  assert.equal(await readFile(file, 'utf8'), list);

  // The build of the app stages the source again, and the list of the release has to be back after it.
  const restore = (engineVersion) => restoreDescriptions({ destinationRoot: destination, engineVersion, keptRoot });
  writeFileSync(file, '{}');
  assert.equal(await restore('9.9.8'), false);
  assert.throws(() => requireDescriptions(destination, 2), /package has 0 app descriptions/);
  assert.equal(await restore('9.9.9'), true);
  assert.equal(requireDescriptions(destination, 2), 2);

  // A list that failed its check does not stay from an earlier one.
  await assert.rejects(stage(releaseWith(list, '0'.repeat(64))), /checksum/);
  assert.equal(await restore('9.9.9'), false);
});

test('installer inventory rejects a two-executable package', () => {
  const result = auditInventory(['endstate-gui.exe', 'endstate.exe']);

  assert.equal(result.valid, false);
  assert.match(result.errors.join('\n'), /SCHEMA_VERSION/);
  assert.match(result.errors.join('\n'), /expected exactly 300/);
});

test('resource staging refuses an engine without its catalog', async (t) => {
  const source = await mkdtemp(join(tmpdir(), 'endstate-engine-source-'));
  const destination = await mkdtemp(join(tmpdir(), 'endstate-engine-stage-'));
  t.after(() => Promise.all([
    rm(source, { recursive: true, force: true }),
    rm(destination, { recursive: true, force: true }),
  ]));
  await makeCatalog(source, 300);
  await assert.rejects(stageEngineResources({ sourceRoot: source, destinationRoot: destination }), /missing catalog directory/);
});

test('installer inventory accepts sidecar, schema, and a sane module catalog', () => {
  const inventory = ['endstate-gui.exe', 'endstate.exe', 'engine/SCHEMA_VERSION', 'engine/catalog/native-packages.json', ...requiredLicences('99.0.0')];
  for (let index = 0; index < 300; index += 1) {
    inventory.push(`engine/modules/apps/app-${index}/module.jsonc`);
  }

  const result = auditInventory(inventory);

  assert.equal(result.valid, true, result.errors.join('\n'));
  assert.equal(result.moduleCount, 300);
});

test('installer inventory names each licence file that is missing', () => {
  const packaged = [...PACKAGED_LICENCES, PACKAGED_ENGINE_NOTICES];
  assert.deepEqual(requiredLicences('2.39.0'), PACKAGED_LICENCES);
  for (const version of ['2.39.1', '2.40.0', '3.0.0']) assert.deepEqual(requiredLicences(version), packaged);
  assert.throws(() => requiredLicences('unknown'), /engine version/);

  for (const missing of packaged) {
    const { errors } = auditInventory(packaged.filter(path => path !== missing), 300, packaged);
    assert.deepEqual(errors.filter(error => error.includes('licences/')), [`installer is missing ${missing}`]);
  }
});

test('staging collects the licences of the app and the engine, and needs the notices of a later engine', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'endstate-licences-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const [guiRoot, sourceRoot, destinationRoot] = ['app', 'engine', 'staged'].map(name => join(root, name));
  for (const [folder, names] of [[guiRoot, ['LICENSE', 'THIRD-PARTY-NOTICES']], [sourceRoot, ['LICENSE', 'NOTICE']]]) {
    await mkdir(folder);
    for (const name of names) await writeFile(join(folder, name), `${folder} ${name}`);
  }
  const stage = engineVersion => stageLicences({ sourceRoot, guiRoot, destinationRoot, engineVersion });
  const staged = path => readFile(join(destinationRoot, path), 'utf8');

  await stage('2.39.0');
  assert.equal(await staged('LICENSE.txt'), `${guiRoot} LICENSE`);
  assert.equal(await staged('engine/NOTICE.txt'), `${sourceRoot} NOTICE`);
  await assert.rejects(staged('engine/THIRD-PARTY-NOTICES.txt'), /ENOENT/);
  await assert.rejects(stage('2.40.0'), /licence file missing: .*THIRD-PARTY-NOTICES/);

  await writeFile(join(sourceRoot, 'THIRD-PARTY-NOTICES'), 'of the engine');
  await stage('2.40.0');
  assert.equal(await staged('engine/THIRD-PARTY-NOTICES.txt'), 'of the engine');

  await rm(join(guiRoot, 'THIRD-PARTY-NOTICES'));
  await assert.rejects(stage('2.40.0'), /licence file missing: .*THIRD-PARTY-NOTICES/);
});

test('installer inventory rejects catalog-shaped files outside runtime engine paths', () => {
  const inventory = ['endstate.exe', 'SCHEMA_VERSION'];
  for (let index = 0; index < 300; index += 1) {
    inventory.push(`decoy/modules/apps/app-${index}/module.jsonc`);
  }

  const result = auditInventory(inventory, 300);

  assert.equal(result.valid, false);
  assert.match(result.errors.join('\n'), /engine\/SCHEMA_VERSION/);
  assert.match(result.errors.join('\n'), /engine\/modules/);
});

test('installer inventory rejects a package without the engine catalog', () => {
  const inventory = ['endstate.exe', 'engine/SCHEMA_VERSION'];
  for (let index = 0; index < 300; index += 1) {
    inventory.push(`engine/modules/apps/app-${index}/module.jsonc`);
  }

  const result = auditInventory(inventory, 300);

  assert.equal(result.valid, false);
  assert.match(result.errors.join('\n'), /engine\/catalog/);
});

test('installer inventory requires the exact staged module count', () => {
  const inventory = ['endstate.exe', 'engine/SCHEMA_VERSION', 'engine/catalog/native-packages.json'];
  for (let index = 0; index < 300; index += 1) {
    inventory.push(`engine/modules/apps/app-${index}/module.jsonc`);
  }

  const result = auditInventory(inventory, 365);

  assert.equal(result.valid, false);
  assert.match(result.errors.join('\n'), /300.*exactly 365/);
});

test('MSI inventory reconstruction follows component and directory target paths', () => {
  assert.equal(typeof installerAudit.reconstructMsiInventory, 'function');
  const inventory = installerAudit.reconstructMsiInventory({
    files: [
      { component: 'main', fileName: 'endstate.exe' },
      { component: 'schema', fileName: 'SCHEMA_VERSION' },
      { component: 'git', fileName: 'module.jsonc' },
    ],
    components: [
      { component: 'main', directory: 'INSTALLDIR' },
      { component: 'schema', directory: 'ENGINE' },
      { component: 'git', directory: 'GIT' },
    ],
    directories: [
      { directory: 'INSTALLDIR', parent: 'ProgramFiles64Folder', defaultDir: 'Endstate' },
      { directory: 'ENGINE', parent: 'INSTALLDIR', defaultDir: 'engine' },
      { directory: 'MODULES', parent: 'ENGINE', defaultDir: 'modules' },
      { directory: 'APPS', parent: 'MODULES', defaultDir: 'apps' },
      { directory: 'GIT', parent: 'APPS', defaultDir: 'git' },
    ],
  });

  assert.deepEqual(inventory, [
    'endstate.exe',
    'engine/SCHEMA_VERSION',
    'engine/modules/apps/git/module.jsonc',
  ]);
});

test('catalog smoke envelope requires the catalog module of the package to load', () => {
  assert.equal(typeof installerAudit.validateCatalogSmokeEnvelope, 'function');
  assert.doesNotThrow(() => installerAudit.validateCatalogSmokeEnvelope({
    success: true,
    data: { packageModuleMap: { 'winget:Git.Git': ['apps.git'] } },
  }));
  for (const data of [
    {},
    { packageModuleMap: {} },
    { packageModuleMap: { 'winget:Git.Git': ['apps.other'] } },
    { packageModuleMap: { 'winget:Other.App': ['apps.git'] } },
    { restoreModulesAvailable: [{ id: 'apps.git' }] },
  ]) {
    assert.throws(
      () => installerAudit.validateCatalogSmokeEnvelope({ success: true, data }),
      /apps\.git/,
    );
  }
});
