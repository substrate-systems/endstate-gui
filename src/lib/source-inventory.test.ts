import { describe, expect, it } from 'vitest';
import { packageCountPhrases, sourceInventoryTotal, splitPackageIdentity } from './source-inventory';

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
  it('splits a native package identity into manager and name', () => {
    expect(splitPackageIdentity('apt:nvidia-container-toolkit')).toEqual({ manager: 'apt', name: 'nvidia-container-toolkit' });
    expect(splitPackageIdentity('pacman:lib32-glibc')).toEqual({ manager: 'pacman', name: 'lib32-glibc' });
  });

  it('leaves every other identity whole', () => {
    expect(splitPackageIdentity('winget:Example.ObscureTool')).toBeNull();
    expect(splitPackageIdentity('Visual Studio Code')).toBeNull();
    expect(splitPackageIdentity('apt:')).toBeNull();
    expect(splitPackageIdentity(undefined)).toBeNull();
  });
});
