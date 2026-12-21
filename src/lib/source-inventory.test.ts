import { describe, expect, it } from 'vitest';
import { packageCountPhrases, packageRowIdentity, sourceInventoryTotal, splitPackageIdentity } from './source-inventory';

describe('source inventory counts', () => {
  it('names the count per package manager', () => {
    expect(packageCountPhrases({ apt: 12 })).toEqual(['12 apt packages']);
    expect(packageCountPhrases({ dnf: 1, apt: 3 })).toEqual(['1 dnf package', '3 apt packages']);
  });

  it('claims nothing when the engine reported no packages', () => {
    expect(packageCountPhrases(undefined)).toEqual([]);
    expect(packageCountPhrases({})).toEqual([]);
    expect(packageCountPhrases({ apt: 0 })).toEqual([]);
    expect(sourceInventoryTotal(undefined)).toBe(0);
    expect(sourceInventoryTotal({ apt: 12, dnf: 3 })).toBe(15);
  });
});

describe('splitPackageIdentity', () => {
  it('splits an identity at its first colon, whatever the manager', () => {
    expect(splitPackageIdentity('apt:nvidia-container-toolkit')).toEqual({ manager: 'apt', name: 'nvidia-container-toolkit' });
    expect(splitPackageIdentity('xbps:lib32:glibc')).toEqual({ manager: 'xbps', name: 'lib32:glibc' });
  });

  it('gives null for text with no manager or no name', () => {
    expect(splitPackageIdentity('Visual Studio Code')).toBeNull();
    expect(splitPackageIdentity('apt:')).toBeNull();
    expect(splitPackageIdentity(':htop')).toBeNull();
    expect(splitPackageIdentity(undefined)).toBeNull();
  });
});

describe('packageRowIdentity', () => {
  const identity = 'xbps:example-tool';

  it('takes a row the engine named by its identity alone, with or without the plan row sourceId', () => {
    expect(packageRowIdentity({ id: identity, name: identity })).toEqual({ manager: 'xbps', name: 'example-tool' });
    expect(packageRowIdentity({ id: identity, name: identity }, identity)).toEqual({ manager: 'xbps', name: 'example-tool' });
  });

  it('leaves every row with a display name of its own, or another source identity, as an app', () => {
    expect(packageRowIdentity({ id: 'winget:Example.Tool', name: 'Example Tool' })).toBeNull();
    expect(packageRowIdentity({ id: identity })).toBeNull();
    expect(packageRowIdentity({ id: identity, name: identity }, 'xbps:another')).toBeNull();
  });
});
