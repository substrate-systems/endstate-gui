import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const SCRIPT = resolve('scripts/sign-installers.mjs');
const TAURI = resolve('node_modules/@tauri-apps/cli/tauri.js');
const VERSION = '0.0.2';

/** The files that `tauri build` leaves for each package type. */
const INSTALLERS = {
  msi: `msi/Endstate_${VERSION}_x64_en-US.msi`,
  nsis: `nsis/Endstate_${VERSION}_x64-setup.exe`,
  appimage: `appimage/Endstate_${VERSION}_amd64.AppImage`,
  deb: `deb/Endstate_${VERSION}_amd64.deb`,
};

/** Runs the check in a throwaway folder that holds a bundle folder with the given installers. */
async function withBundle(bundles, body) {
  const directory = await mkdtemp(join(resolve(tmpdir()), 'sign-installers-'));
  const file = (bundle) => join(directory, 'src-tauri/target/release/bundle', INSTALLERS[bundle]);
  try {
    for (const bundle of bundles) {
      await mkdir(join(file(bundle), '..'), { recursive: true });
      await writeFile(file(bundle), `installer ${bundle}`);
    }
    const run = (args, env = {}) => {
      const { TAURI_SIGNING_PRIVATE_KEY: _key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: _password, ...inherited } = process.env;
      const result = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: directory, encoding: 'utf8', env: { ...inherited, ...env } });
      return { status: result.status, output: result.stdout + result.stderr };
    };
    await body({ directory, file, run });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** A key that exists only for one test. */
async function throwawayKey(directory) {
  const path = join(directory, 'key');
  const made = spawnSync(process.execPath, [TAURI, 'signer', 'generate', '--ci', '-p', '', '-w', path], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  return { TAURI_SIGNING_PRIVATE_KEY: await readFile(path, 'utf8'), TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '' };
}

test('every installer gets a signature that names its file and version, and the check then passes', async () => {
  await withBundle(['msi', 'nsis'], async ({ directory, file, run }) => {
    const signed = run(['--bundles', 'msi,nsis', '--app-version', VERSION], await throwawayKey(directory));
    assert.equal(signed.status, 0, signed.output);

    for (const bundle of ['msi', 'nsis']) {
      const signature = Buffer.from(await readFile(`${file(bundle)}.sig`, 'utf8'), 'base64').toString('utf8');
      assert.match(signature, /^untrusted comment: /);
      assert.ok(signature.includes(`file:${INSTALLERS[bundle].split('/')[1]}`), signature);
      assert.ok(signature.includes(VERSION), signature);
    }

    // tauri-action adds `build` and its own arguments to the command it runs before the upload.
    const checked = run(['--check', 'build', '--bundles', 'msi,nsis']);
    assert.equal(checked.status, 0, checked.output);
  });
});

test('signing fails without a key and leaves no signature', async () => {
  await withBundle(['deb'], async ({ file, run }) => {
    const { status, output } = run(['--bundles', 'deb', '--app-version', VERSION]);
    assert.notEqual(status, 0, output);
    assert.equal(existsSync(`${file('deb')}.sig`), false);
  });
});

test('the check fails when an installer or its signature is missing', async () => {
  await withBundle(['appimage', 'deb'], async ({ file, run }) => {
    await writeFile(`${file('appimage')}.sig`, 'signature');
    const unsigned = run(['--check', 'build', '--bundles', 'appimage,deb']);
    assert.notEqual(unsigned.status, 0);
    assert.match(unsigned.output, /Endstate_0\.0\.2_amd64\.deb has no signature/);

    await writeFile(`${file('deb')}.sig`, '');
    assert.match(run(['--check', 'build', '--bundles', 'appimage,deb']).output, /Endstate_0\.0\.2_amd64\.deb has no signature/);

    await writeFile(`${file('deb')}.sig`, 'signature');
    assert.equal(run(['--check', 'build', '--bundles', 'appimage,deb']).status, 0);

    const absent = run(['--check', 'build', '--bundles', 'appimage,deb,rpm']);
    assert.notEqual(absent.status, 0);
    assert.match(absent.output, /Expected one rpm installer, found 0/);
  });
});

test('a package type that Endstate does not ship is refused', async () => {
  await withBundle(['deb'], async ({ run }) => {
    for (const bundles of ['dmg', '', 'deb,']) {
      assert.notEqual(run(['--check', '--bundles', bundles]).status, 0, bundles);
    }
    assert.notEqual(run(['--check']).status, 0);
  });
});
