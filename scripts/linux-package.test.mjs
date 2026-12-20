import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { describeEngineTarget } from './engine-target.cjs';
import { reportAuditResult, validateCatalogMappingEnvelope } from './packaged-engine-checks.mjs';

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

test('an audit prints PASS for a clean package and FAIL with every error, and only a failure sets the exit code', (t) => {
  const printed = [];
  t.mock.method(console, 'log', (line) => printed.push(['log', line]));
  t.mock.method(console, 'error', (line) => printed.push(['error', line]));
  const previousExitCode = process.exitCode;
  t.after(() => { process.exitCode = previousExitCode; });

  process.exitCode = undefined;
  reportAuditResult({ artifact: '/p/one.deb', errors: [], summary: '12 files' });
  assert.equal(process.exitCode, undefined);

  reportAuditResult({ artifact: '/p/two.deb', errors: ['no sidecar', 'no catalogue'] });
  assert.equal(process.exitCode, 1);
  assert.deepEqual(printed, [
    ['log', 'PASS /p/one.deb: 12 files'],
    ['error', 'FAIL /p/two.deb: no sidecar; no catalogue'],
  ]);
});
