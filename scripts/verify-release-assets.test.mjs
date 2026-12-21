import assert from 'node:assert/strict';
import test from 'node:test';

import { checkReleaseAssets } from './verify-release-assets.mjs';

const TAG = 'gui-v9.9.9';
const INSTALLERS = {
  windows: ['Endstate_9.9.9_x64_en-US.msi', 'Endstate_9.9.9_x64-setup.exe'],
  linux: ['Endstate_9.9.9_amd64.AppImage', 'Endstate_9.9.9_amd64.deb', 'Endstate-9.9.9-1.x86_64.rpm'],
};
const ENTRIES = {
  'windows-x86_64': INSTALLERS.windows[1],
  'windows-x86_64-msi': INSTALLERS.windows[0],
  'windows-x86_64-nsis': INSTALLERS.windows[1],
  'linux-x86_64': INSTALLERS.linux[0],
  'linux-x86_64-appimage': INSTALLERS.linux[0],
  'linux-x86_64-deb': INSTALLERS.linux[1],
  'linux-x86_64-rpm': INSTALLERS.linux[2],
};
const urlOf = name => `https://github.com/substrate-systems/endstate-gui/releases/download/${TAG}/${encodeURIComponent(name)}`;

// A complete release for both platforms; each test breaks one thing in it.
function completeRelease() {
  const installers = [...INSTALLERS.windows, ...INSTALLERS.linux];
  return {
    tag: TAG,
    platforms: ['windows', 'linux'],
    assetNames: [...installers, ...installers.map(name => `${name}.sig`), 'latest.json'],
    signatures: Object.fromEntries(installers.map(name => [name, `sig-of-${name}`])),
    latest: {
      version: '9.9.9',
      platforms: Object.fromEntries(Object.entries(ENTRIES).map(([key, name]) => [key, { url: urlOf(name), signature: `sig-of-${name}` }])),
    },
  };
}

test('a release with every installer, signature and updater entry has no problem', () => {
  assert.deepEqual(checkReleaseAssets(completeRelease()), []);
});

test('a release that only the Windows build finished is not ready for Linux', () => {
  const release = completeRelease();
  release.assetNames = release.assetNames.filter(name => !INSTALLERS.linux.some(installer => name.startsWith(installer)));
  for (const key of Object.keys(release.latest.platforms).filter(key => key.startsWith('linux'))) delete release.latest.platforms[key];

  assert.deepEqual(checkReleaseAssets({ ...release, platforms: ['windows'] }), []);
  const errors = checkReleaseAssets(release);
  for (const needed of ['.AppImage installer', '.deb.sig signature', '.rpm installer', 'no linux-x86_64 entry', 'no linux-x86_64-appimage entry', 'no linux-x86_64-deb entry', 'no linux-x86_64-rpm entry']) {
    assert.ok(errors.some(error => error.includes(needed)), `expected a problem naming "${needed}" in:\n${errors.join('\n')}`);
  }
});

test('a Linux updater entry that cannot install what it points at is a problem', () => {
  const release = completeRelease();
  // The deb entry carries the rpm's installer: the updater would run dpkg on an rpm.
  release.latest.platforms['linux-x86_64-deb'] = release.latest.platforms['linux-x86_64-rpm'];
  assert.ok(checkReleaseAssets(release).some(error => error.includes('linux-x86_64-deb points at') && error.includes('.deb installer')));

  const stale = completeRelease();
  stale.latest.platforms['linux-x86_64-rpm'].signature = 'sig-of-an-earlier-build';
  assert.ok(checkReleaseAssets(stale).some(error => error.includes('linux-x86_64-rpm signature differs')));

  const draftUrl = completeRelease();
  draftUrl.latest.platforms['linux-x86_64-appimage'].url = 'https://github.com/substrate-systems/endstate-gui/releases/download/untagged-1234/Endstate_9.9.9_amd64.AppImage';
  assert.ok(checkReleaseAssets(draftUrl).some(error => error.includes('does not point into release')));

  const missingAsset = completeRelease();
  missingAsset.assetNames = missingAsset.assetNames.filter(name => name !== 'Endstate_9.9.9_amd64.deb.sig');
  assert.ok(checkReleaseAssets(missingAsset).some(error => error.includes('has no Endstate_9.9.9_amd64.deb.sig asset')));
});

test('a release without latest.json cannot update anything', () => {
  const release = completeRelease();
  release.assetNames = release.assetNames.filter(name => name !== 'latest.json');
  assert.deepEqual(checkReleaseAssets(release), ['latest.json is not a release asset']);
});
