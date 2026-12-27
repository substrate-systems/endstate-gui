import assert from 'node:assert/strict';
import test from 'node:test';

import { checkReleaseAssets } from './verify-release-assets.mjs';

const TAG = 'gui-v9.9.9';
const REPO = 'substrate-systems/endstate-gui';
const INSTALLERS = {
  windows: ['Endstate_9.9.9_x64_en-US.msi', 'Endstate_9.9.9_x64-setup.exe'],
  linux: ['Endstate_9.9.9_amd64.deb', 'Endstate-9.9.9-1.x86_64.rpm'],
};
const ENTRIES = {
  'windows-x86_64': INSTALLERS.windows[1],
  'windows-x86_64-msi': INSTALLERS.windows[0],
  'windows-x86_64-nsis': INSTALLERS.windows[1],
  'linux-x86_64': INSTALLERS.linux[0],
  'linux-x86_64-deb': INSTALLERS.linux[0],
  'linux-x86_64-rpm': INSTALLERS.linux[1],
};
const urlOf = name => `https://github.com/${REPO}/releases/download/${TAG}/${encodeURIComponent(name)}`;

// A complete release for both platforms; each test breaks one thing in it.
function completeRelease() {
  const installers = [...INSTALLERS.windows, ...INSTALLERS.linux];
  return {
    tag: TAG,
    repo: REPO,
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
  for (const needed of ['.deb.sig signature', '.rpm installer', 'no linux-x86_64 entry', 'no linux-x86_64-deb entry', 'no linux-x86_64-rpm entry']) {
    assert.ok(errors.some(error => error.includes(needed)), `expected a problem naming "${needed}" in:\n${errors.join('\n')}`);
  }
});

test('a release whose packages have another version than its tag is a problem, and a rehearsal has no version in its tag', () => {
  const under = tag => {
    const release = completeRelease();
    for (const entry of Object.values(release.latest.platforms)) entry.url = entry.url.replace(`/${TAG}/`, `/${tag}/`);
    return checkReleaseAssets({ ...release, tag });
  };
  assert.deepEqual(under('gui-v9.9.8'), ['latest.json has version 9.9.9, and the tag is gui-v9.9.8']);
  assert.deepEqual(under('gui-v9.9.9-rc.1'), ['latest.json has version 9.9.9, and the tag is gui-v9.9.9-rc.1']);
  assert.deepEqual(under('gui-rehearsal-1'), []);
});

test('an AppImage on a release is a problem, because it packs system libraries', () => {
  const release = completeRelease();
  release.assetNames.push('Endstate_9.9.9_amd64.AppImage');
  assert.ok(checkReleaseAssets(release).some(error => error.startsWith('Endstate_9.9.9_amd64.AppImage must not be on a release')));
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
  draftUrl.latest.platforms['linux-x86_64-deb'].url = 'https://github.com/substrate-systems/endstate-gui/releases/download/untagged-1234/Endstate_9.9.9_amd64.deb';
  assert.ok(checkReleaseAssets(draftUrl).some(error => error.includes('url is not an https download')));

  const missingAsset = completeRelease();
  missingAsset.assetNames = missingAsset.assetNames.filter(name => name !== 'Endstate_9.9.9_amd64.deb.sig');
  assert.ok(checkReleaseAssets(missingAsset).some(error => error.includes('has no Endstate_9.9.9_amd64.deb.sig asset')));
});

test('an updater entry has to be an https download from this repository and this release', () => {
  const deb = encodeURIComponent(INSTALLERS.linux[0]);
  const path = `${REPO}/releases/download/${TAG}/${deb}`;
  const elsewhere = {
    'no TLS': `http://github.com/${path}`,
    'another host': `https://downloads.example/${path}`,
    'a host that only starts like GitHub': `https://github.com.example/${path}`,
    'a port': `https://github.com:8443/${path}`,
    'a user name in the address': `https://github.com@downloads.example/${path}`,
    'credentials on the right host': `https://${['name', 'word'].join(':')}@github.com/${path}`,
    'another repository': `https://github.com/example/endstate-gui/releases/download/${TAG}/${deb}`,
    'the release path below another repository': `https://github.com/example/mirror/${path}`,
    'another release': `https://github.com/${REPO}/releases/download/gui-v9.9.8/${deb}`,
    'a folder below the release': `https://github.com/${REPO}/releases/download/${TAG}/other/${deb}`,
    'an encoded slash': `https://github.com/${REPO}/releases/download/${TAG}/other%2F${deb}`,
    'a query': `https://github.com/${path}?from=mirror`,
    'a fragment': `https://github.com/${path}#mirror`,
    'no address': undefined,
  };
  for (const [what, url] of Object.entries(elsewhere)) {
    const release = completeRelease();
    release.latest.platforms['linux-x86_64-deb'].url = url;
    assert.ok(
      checkReleaseAssets(release).some(error => error.startsWith('latest.json linux-x86_64-deb url is not an https download')),
      `expected a problem for ${what}: ${url}`,
    );
  }
});

test('the check refuses to run without knowing which repository the release belongs to', () => {
  assert.throws(() => checkReleaseAssets({ ...completeRelease(), repo: '' }), /repository/);
});

test('a release without latest.json cannot update anything', () => {
  const release = completeRelease();
  release.assetNames = release.assetNames.filter(name => name !== 'latest.json');
  assert.deepEqual(checkReleaseAssets(release), ['latest.json is not a release asset']);
});
