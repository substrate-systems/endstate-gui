import { describe, expect, it } from 'vitest';
import { parseSourceInventory } from './profile-packages';

describe('parseSourceInventory', () => {
  it('lists the packages per package manager, comments and all', () => {
    const manifest = `{
      // captured on a Debian machine
      "version": 2,
      "apps": [],
      "sourceInventory": { "apt": ["htop", "git"], "dnf": [] }
    }`;

    expect(parseSourceInventory(manifest)).toEqual({ apt: ['htop', 'git'] });
  });

  it('lists none for a manifest that records no packages', () => {
    expect(parseSourceInventory('{"version":1,"apps":[]}')).toEqual({});
    expect(parseSourceInventory('{"sourceInventory":{"apt":"htop","dnf":[1,"",null]}}')).toEqual({});
  });
});
