import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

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
