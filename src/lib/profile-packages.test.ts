import { describe, expect, it, vi } from 'vitest';
import { inventoryOf, parseSourceInventory, readProfilePackages } from './profile-packages';
import { invoke } from './tauri-bridge';

vi.mock('./tauri-bridge', () => ({ invoke: vi.fn() }));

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

describe('readProfilePackages', () => {
  it('reads the packages of a plain setup file from its text', async () => {
    vi.mocked(invoke).mockResolvedValue('{"version":1,"apps":[],"sourceInventory":{"apt":["htop"]}}');
    expect(await readProfilePackages('/Setups/work.jsonc')).toEqual({ apt: ['htop'] });
    expect(invoke).toHaveBeenCalledWith('read_text_file', { path: '/Setups/work.jsonc' });
  });

  it('does not open a save file, and so does not know its packages', async () => {
    vi.mocked(invoke).mockClear();
    for (const save of ['/Setups/work.endstate', 'C:\\Setups\\old.ZIP']) expect(await readProfilePackages(save), save).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('inventoryOf', () => {
  it('takes the packages that an answer of the engine names', () => {
    expect(inventoryOf({ apt: ['htop', 'git'], dnf: [], pacman: [1, '', 'vim'] })).toEqual({ apt: ['htop', 'git'], pacman: ['vim'] });
  });

  it('knows none when the answer names none', () => {
    for (const none of [undefined, null, 'apt', ['htop'], {}]) expect(inventoryOf(none), JSON.stringify(none)).toBeNull();
  });
});
