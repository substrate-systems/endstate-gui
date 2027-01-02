import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { isLocked, readableSaves } from './readable-saves.mjs';

test('finds every form of a readable save, and nothing that is locked, older or named', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'readable-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const at = (...parts) => join(root, ...parts);
  const write = (path, text) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text); return path; };
  const save = write(at('cache', 'capture_1.endstate'), 'PK\x03\x04 manifest.jsonc');
  const unpacked = write(at('temp', 'unpacked', 'config'), 'line\n# an invented line\n');
  const locked = write(at('saves', 'a (locked).endstate'), 'age-encryption.org/v1\n-> scrypt manifest.jsonc');
  write(at('temp', 'other.zip'), 'PK\x03\x04 readme.txt');
  write(at('kept', 'kept.endstate'), 'PK\x03\x04 manifest.jsonc');
  const older = write(at('old', 'save.endstate'), 'PK\x03\x04 manifest.jsonc');
  utimesSync(older, 1, 1);
  if (process.platform !== 'win32') symlinkSync(at('kept'), at('temp', 'link'));

  assert.deepEqual(readableSaves([root, at('no such folder')], { secrets: ['# an invented line'], since: 5_000, except: [at('kept')] }), [save, unpacked].sort());
  assert.equal(isLocked(locked), true);
  assert.equal(isLocked(save), false);
});
