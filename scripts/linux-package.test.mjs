import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { inspectPackageTree, packedLibraries, systemLibraryProblems } from './audit-linux-package.mjs';
import { pinnedEngineVersion, requiredLicences } from './engine-resources.mjs';
import { describeEngineTarget } from './engine-target.cjs';
import {
  reportAuditResult, run, validateCatalogMappingEnvelope, validateScheduleRegistration,
} from './packaged-engine-checks.mjs';

test('each platform keeps its sidecar name, and a deb sidecar cannot shadow a CLI install', async () => {
  const linux = describeEngineTarget('x86_64-unknown-linux-gnu');
  assert.equal(linux.installed, 'endstate-engine');
  assert.equal(linux.sidecar, 'endstate-engine-x86_64-unknown-linux-gnu');
  assert.equal(linux.releaseAsset, 'endstate-linux-amd64');

  const windows = describeEngineTarget('x86_64-pc-windows-msvc');
  assert.equal(windows.installed, 'endstate.exe');
  assert.equal(windows.sidecar, 'endstate-x86_64-pc-windows-msvc.exe');
  assert.equal(describeEngineTarget('aarch64-apple-darwin').installed, 'endstate');

  // Tauri stages the externalBin entry named in these files; a different name than engine-target.cjs fails the build late.
  const base = JSON.parse(await readFile('src-tauri/tauri.conf.json', 'utf8'));
  const override = JSON.parse(await readFile('src-tauri/tauri.linux.conf.json', 'utf8'));
  assert.deepEqual(base.bundle.externalBin, ['binaries/endstate']);
  assert.deepEqual(override.bundle.externalBin, [`binaries/${linux.installed}`]);
});

test('a Linux package without one of the licence files fails its audit', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'endstate-linux-licences-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const missing = () => inspectPackageTree(root, { productName: 'Endstate', sidecarName: 'endstate-engine', expectedModuleCount: 300 })
    .errors.flatMap(error => /^package is missing (licences\/[^:]+):/.exec(error)?.[1] ?? []);
  const packaged = requiredLicences(pinnedEngineVersion());
  assert.deepEqual(missing(), packaged);

  for (const path of packaged) {
    const file = join(root, 'usr', 'lib', 'Endstate', path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, 'text');
  }
  assert.deepEqual(missing(), []);
  await writeFile(join(root, 'usr', 'lib', 'Endstate', packaged[1]), '');
  assert.deepEqual(missing(), [packaged[1]]);
});

test('the Linux bundles share a desktop entry that accepts a link or save as one operand', async () => {
  const { bundle } = JSON.parse(await readFile('src-tauri/tauri.linux.conf.json', 'utf8'));
  assert.ok(bundle.linux, 'expected Linux packaging settings');
  const { deb, rpm, appimage } = bundle.linux;
  assert.equal(deb.desktopTemplate, rpm.desktopTemplate);
  const desktop = await readFile(join('src-tauri', deb.desktopTemplate), 'utf8');
  assert.match(desktop, /^Exec=\{\{exec\}\} %u$/m);
  assert.match(desktop, /^MimeType=\{\{mime_type\}\};$/m);
  // The tool that packs the AppImage refuses an entry without a category.
  assert.match(desktop, /^Categories=\w+;$/m);

  const mimePath = '/usr/share/mime/packages/endstate.xml';
  assert.equal(deb.files[mimePath], rpm.files[mimePath]);
  assert.equal(deb.files[mimePath], appimage.files[mimePath]);
  const mime = await readFile(join('src-tauri', deb.files[mimePath]), 'utf8');
  assert.match(mime, /<glob pattern="\*\.endstate"\/>/);
  // A general type, such as a ZIP file, belongs to the program that the person chose for it.
  assert.deepEqual(bundle.fileAssociations.map(type => type.mimeType), ['application/x-endstate']);
});

test('catalogue smoke rejects an engine that reports success without loading its catalogue', () => {
  const loaded = {
    success: true,
    data: { actions: [{ id: 'git', mapping: { sourceId: 'winget:Git.Git', class: 'exact', moduleId: 'apps.git' } }] },
  };
  assert.doesNotThrow(() => validateCatalogMappingEnvelope(loaded));

  const unloaded = {
    success: true,
    data: {
      actions: [{ id: 'git', mapping: { sourceId: 'winget:Git.Git', class: 'unsupported', moduleId: '' } }],
      warnings: [{ code: 'module_catalog_unavailable' }],
    },
  };
  assert.throws(() => validateCatalogMappingEnvelope(unloaded), /could not load its module catalog/);
  assert.throws(() => validateCatalogMappingEnvelope({ success: true, data: { actions: [] } }), /apps\.git/);
});

test('a clean audit leaves the exit status alone, and each failing package sets it and is reported once', (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const error = t.mock.method(console, 'error', () => {});
  const previousExitCode = process.exitCode;
  t.after(() => { process.exitCode = previousExitCode; });

  process.exitCode = undefined;
  reportAuditResult({ artifact: '/p/one.deb', errors: [], summary: '12 files' });
  assert.equal(process.exitCode, undefined);
  assert.equal(error.mock.callCount(), 0);

  reportAuditResult({ artifact: '/p/two.deb', errors: ['no sidecar', 'no catalogue'] });
  assert.equal(process.exitCode, 1);
  // One report per package, however many errors it has, and a passing package prints no failure.
  assert.equal(error.mock.callCount(), 1);
  assert.equal(log.mock.callCount(), 1);
});

test('a tool that fails without a message still fails with the stage it ran in', () => {
  assert.throws(
    () => run(process.execPath, ['-e', 'process.exit(1)'], { stage: 'extract the rpm' }),
    error => error.message.startsWith('extract the rpm: ') && error.message.includes('exited 1'),
  );
  assert.throws(() => run('endstate-no-such-tool', [], { stage: 'extract the rpm' }), /^Error: extract the rpm: /);
});

test('a schedule cannot be registered into the AppImage mount, and an installed package may register one', () => {
  const capabilities = registration => ({ data: { features: { schedule: { registration } } } });
  const refused = capabilities({ supported: false, reason: 'EPHEMERAL_EXECUTABLE' });
  const available = capabilities({ supported: true, backend: 'systemd' });
  // A runner without a user service manager is no reason to fault the package.
  const unavailableHere = capabilities({ supported: false, reason: 'USER_MANAGER_UNAVAILABLE' });

  assert.doesNotThrow(() => validateScheduleRegistration(refused, { insideAppImage: true }));
  assert.throws(() => validateScheduleRegistration(available, { insideAppImage: true }), /temporary AppImage mount/);
  assert.throws(() => validateScheduleRegistration(unavailableHere, { insideAppImage: true }), /temporary AppImage mount/);

  assert.doesNotThrow(() => validateScheduleRegistration(available, { insideAppImage: false }));
  assert.doesNotThrow(() => validateScheduleRegistration(unavailableHere, { insideAppImage: false }));
  assert.throws(() => validateScheduleRegistration(refused, { insideAppImage: false }), /installed package/);

  // An engine that predates the handshake says nothing, and silence is not a pass.
  assert.throws(() => validateScheduleRegistration({ data: { features: {} } }, { insideAppImage: true }), /registration state/);
});

test('a deb or rpm that brings a library of its own is refused, and so is one that does not depend on the system\'s', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'endstate-packed-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const elf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2]);
  await mkdir(join(root, 'usr/bin'), { recursive: true });
  await mkdir(join(root, 'usr/lib/Endstate'), { recursive: true });
  const app = join(root, 'usr/bin/endstate-gui');
  await writeFile(app, elf);
  await writeFile(join(root, 'usr/lib/Endstate/notes.so'), 'text');
  assert.deepEqual(packedLibraries(root, [app]), []);
  await copyFile(app, join(root, 'usr/lib/libgtk-3.so.0'));
  assert.deepEqual(packedLibraries(root, [app]), ['usr/lib/libgtk-3.so.0']);

  const dynamic = '(NEEDED) Shared library: [libwebkit2gtk-4.1.so.0]\n(NEEDED) Shared library: [libgtk-3.so.0]\n';
  const deb = 'libwebkit2gtk-4.1-0, libgtk-3-0';
  const rpm = 'libwebkit2gtk-4.1.so.0()(64bit)\nlibgtk-3.so.0()(64bit)\n';
  assert.deepEqual(systemLibraryProblems({ packed: [], dynamic, declared: deb }), []);
  assert.deepEqual(systemLibraryProblems({ packed: [], dynamic, declared: rpm }), []);
  assert.match(systemLibraryProblems({ packed: ['usr/lib/libgtk-3.so.0'], dynamic, declared: deb }).join(), /packs a library/);
  assert.match(systemLibraryProblems({ packed: [], dynamic: `${dynamic}(RUNPATH) Library runpath: [$ORIGIN/../lib]`, declared: deb }).join(), /RUNPATH/);
  assert.match(systemLibraryProblems({ packed: [], dynamic, declared: 'libgtk-3-0' }).join(), /does not depend on the system's libwebkit2gtk/);
  assert.match(systemLibraryProblems({ packed: [], dynamic: '', declared: deb }).join(), /does not load libgtk-3/);
});
