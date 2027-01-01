import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { askAboutSaves, describeSkippedProfiles, describeUnreadableProfilesFolder, discoverProfiles, discoverProfileDescriptors, forgetSaveFileAnswers, getMetaPath, validateProfile, writtenAt, type SaveFileList } from './file-discovery';
import { AnswerShapeError } from './lib/answer-shape';
import { invoke } from './lib/tauri-bridge';

vi.mock('./lib/tauri-bridge', () => ({
  invoke: vi.fn(),
}));

// Helper to create a valid validation result
const validResult = (name = 'test', appCount = 1) => ({
  valid: true,
  errors: [],
  summary: { name, version: 1, appCount },
});

// Helper to create an invalid validation result
const invalidResult = (code = 'MISSING_VERSION', message = 'No version field') => ({
  valid: false,
  errors: [{ code, message }],
});

describe('file-discovery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('discoverProfiles', () => {
    it('returns empty array when directory is empty string', async () => {
      const { profiles } = await discoverProfiles('');
      
      expect(profiles).toEqual([]);
      expect(invoke).not.toHaveBeenCalled();
    });

    it('returns empty array when directory is whitespace', async () => {
      const { profiles } = await discoverProfiles('   ');
      
      expect(profiles).toEqual([]);
      expect(invoke).not.toHaveBeenCalled();
    });

    it('maps file paths to profile objects for valid profiles', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return [
            'C:\\manifests\\My-Laptop.jsonc',
            'C:\\manifests\\Test-Profile.json',
            'C:\\manifests\\Another.json5',
          ];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { profiles } = await discoverProfiles('C:\\manifests');

      expect(profiles).toHaveLength(3);
      expect(profiles.map(p => p.name)).toEqual(['My-Laptop', 'Test-Profile', 'Another']);
      expect(invoke).toHaveBeenCalledWith('list_manifest_files', { directory: 'C:\\manifests', includeAvailability: true });
    });

    it('handles Unix-style paths', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return [
            '/home/user/manifests/Profile1.jsonc',
            '/home/user/manifests/Profile2.json',
          ];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { profiles } = await discoverProfiles('/home/user/manifests');

      expect(profiles).toHaveLength(2);
      expect(profiles.map(p => p.name)).toEqual(['Profile1', 'Profile2']);
    });

    it('strips .jsonc extension', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return ['C:\\test\\MyProfile.jsonc'];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { profiles } = await discoverProfiles('C:\\test');

      expect(profiles[0].name).toBe('MyProfile');
    });

    it('strips .json extension', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return ['C:\\test\\MyProfile.json'];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { profiles } = await discoverProfiles('C:\\test');

      expect(profiles[0].name).toBe('MyProfile');
    });

    it('strips .json5 extension', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return ['C:\\test\\MyProfile.json5'];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { profiles } = await discoverProfiles('C:\\test');

      expect(profiles[0].name).toBe('MyProfile');
    });

    // A folder read failure used to look exactly like an empty folder.
    it('reports why the folder could not be read instead of returning an empty list', async () => {
      vi.mocked(invoke).mockRejectedValue(new Error("Tauri invoke failed for 'list_manifest_files': Access is denied. (os error 5)"));

      const discovery = await discoverProfiles('C:\\invalid');

      expect(discovery.profiles).toEqual([]);
      expect(discovery.error).toBe('Access is denied. (os error 5)');
    });

    // The backend repeats the folder path in its reason; default UX shows no paths.
    it('describes an unreadable folder with its reason but without its path', async () => {
      const folder = 'C:\\Users\\someone\\Documents\\Old Profiles';
      vi.mocked(invoke).mockRejectedValue(new Error(`Directory does not exist: ${folder}`));

      const discovery = await discoverProfiles(folder);
      const message = describeUnreadableProfilesFolder(folder, discovery.error!);

      expect(message).toBe("Couldn’t read the folder with your saves: Directory does not exist: the folder");
      expect(message).not.toContain('Users');
    });

    // A reason that carries the file's path must not repeat it.
    it('names a skipped file without repeating its path', () => {
      const file = 'C:\\Users\\someone\\Documents\\Endstate\\Setups\\gone.jsonc';

      const message = describeSkippedProfiles([{ path: file, reason: `File does not exist: ${file}` }]);

      expect(message).toBe("“gone.jsonc” in the folder with your saves is no save that Endstate can use, so it isn’t listed (File does not exist: gone.jsonc).");
    });

    it('handles empty result from invoke', async () => {
      vi.mocked(invoke).mockResolvedValue([]);

      const { profiles } = await discoverProfiles('C:\\empty');

      expect(profiles).toEqual([]);
    });

    it('excludes .meta.json files from profile list', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return [
            'C:\\manifests\\setup_laptop.json',
            'C:\\manifests\\setup_laptop.meta.json',
            'C:\\manifests\\setup_desktop.jsonc',
            'C:\\manifests\\setup_desktop.meta.json',
          ];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { profiles } = await discoverProfiles('C:\\manifests');

      // Should only include setup files, not .meta.json files
      expect(profiles).toHaveLength(2);
      expect(profiles.map(p => p.name)).toEqual(['setup_laptop', 'setup_desktop']);
      expect(profiles.map(p => p.path)).not.toContain('C:\\manifests\\setup_laptop.meta.json');
      expect(profiles.map(p => p.path)).not.toContain('C:\\manifests\\setup_desktop.meta.json');
    });
  });

  describe('discoverProfileDescriptors', () => {
    // Every captured bundle extracts metadata.json beside manifest.jsonc; it was
    // reported as "isn't a profile" after each import.
    it('lists an extracted capture bundle without a skip notice for its metadata', async () => {
      const bundleFixture = resolve(process.cwd(), 'tests/fixtures/profile-inspect-profile');
      const profilesDir = 'C:\\Setups';
      // The same one-level listing list_manifest_files returns for an extracted bundle.
      const listed = readdirSync(bundleFixture)
        .filter((name) => /\.(json|jsonc|json5)$/i.test(name))
        .map((name) => `${profilesDir}\\old-pc\\${name}`);
      expect(listed.map((path) => path.split('\\').pop())).toEqual(
        expect.arrayContaining(['manifest.jsonc', 'metadata.json']),
      );
      vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
        if (cmd === 'list_manifest_files') return listed;
        if (cmd === 'validate_profile') {
          const path = (args as { path: string }).path;
          return path.endsWith('manifest.jsonc')
            ? validResult('old-pc')
            : invalidResult('MISSING_VERSION', "No 'version' field present");
        }
        if (cmd === 'check_file_exists') return false;
        return null;
      });

      const discovery = await discoverProfileDescriptors(profilesDir);

      expect(discovery.descriptors.map((d) => d.id)).toEqual(['old-pc']);
      expect(discovery.skipped).toEqual([]);
      expect(describeSkippedProfiles(discovery.skipped)).toBeNull();
    });

    it('lists a setup by its name on one line, without control or direction characters', async () => {
      vi.mocked(invoke).mockImplementation(async (cmd: string) => {
        if (cmd === 'list_manifest_files') return ['C:\\Setups\\old\u202E\u200Bpc.jsonc'];
        if (cmd === 'validate_profile') return validResult('old-pc');
        if (cmd === 'check_file_exists') return false;
        return null;
      });

      const { profiles: [profile] } = await discoverProfiles('C:\\Setups');

      expect(profile.displayName).toBe('oldpc');
      // The name is also the key that selects the file, so it stays as it is.
      expect(profile.name).toBe('old\u202E\u200Bpc');
    });

    // Deleting a bundle's manifest.jsonc beside a sync conflict copy leaves the copy, which still reads
    // the bundle's metadata.json. The delete keeps that file, so the list must not call it a profile.
    it('keeps the metadata of a bundle folder out of the skip notice when its manifest.jsonc is gone', async () => {
      const profilesDir = 'C:\\Setups';
      const listed = [`${profilesDir}\\old-pc\\manifest (conflict).jsonc`, `${profilesDir}\\old-pc\\metadata.json`];
      vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
        if (cmd === 'list_manifest_files') return listed;
        if (cmd === 'validate_profile') {
          return (args as { path: string }).path.endsWith('metadata.json')
            ? invalidResult('MISSING_VERSION', "No 'version' field present")
            : validResult('old-pc');
        }
        if (cmd === 'check_file_exists') return false;
        return null;
      });

      const discovery = await discoverProfileDescriptors(profilesDir);

      expect(discovery.descriptors.map((d) => d.setupPath)).toEqual([listed[0]]);
      expect(discovery.skipped).toEqual([]);
    });

    it('still reports a metadata.json loose in the setups folder unless a manifest.jsonc sits beside it', async () => {
      const profilesDir = '/home/example/Setups/';
      const answer = (listed: string[]) => vi.mocked(invoke).mockImplementation(async (cmd: string, args?: unknown) => {
        if (cmd === 'list_manifest_files') return listed;
        if (cmd === 'validate_profile') {
          return (args as { path: string }).path.endsWith('metadata.json')
            ? invalidResult('MISSING_VERSION', "No 'version' field present")
            : validResult('loose');
        }
        if (cmd === 'check_file_exists') return false;
        return null;
      });

      answer([`${profilesDir}metadata.json`, `${profilesDir}laptop.jsonc`]);
      const alone = await discoverProfileDescriptors(profilesDir);
      expect(alone.skipped.map((file) => file.path)).toEqual([`${profilesDir}metadata.json`]);

      answer([`${profilesDir}metadata.json`, `${profilesDir}manifest.jsonc`]);
      const withManifest = await discoverProfileDescriptors(profilesDir);
      expect(withManifest.skipped).toEqual([]);
    });

    it('excludes .meta.json files and returns ProfileDescriptor objects', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return [
            'C:\\manifests\\setup_laptop.json',
            'C:\\manifests\\setup_laptop.meta.json',
            'C:\\manifests\\setup_desktop.jsonc',
          ];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { descriptors } = await discoverProfileDescriptors('C:\\manifests');

      expect(descriptors).toHaveLength(2);
      expect(descriptors[0]).toMatchObject({
        id: 'setup_laptop',
        setupPath: 'C:\\manifests\\setup_laptop.json',
        metaPath: 'C:\\manifests\\setup_laptop.meta.json',
        label: 'setup_laptop',
      });
      expect(descriptors[1]).toMatchObject({
        id: 'setup_desktop',
        setupPath: 'C:\\manifests\\setup_desktop.jsonc',
        metaPath: 'C:\\manifests\\setup_desktop.meta.json',
        label: 'setup_desktop',
      });
    });

    it('loads displayName from metadata file when present', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return ['C:\\manifests\\setup_laptop.json'];
          if (cmd === 'validate_profile') return validResult('setup_laptop');
          if (cmd === 'check_file_exists') return true;
          if (cmd === 'read_text_file') return JSON.stringify({ displayName: 'My Laptop' });
          return null;
        });

      const { descriptors } = await discoverProfileDescriptors('C:\\manifests');

      expect(descriptors).toHaveLength(1);
      expect(descriptors[0].displayName).toBe('My Laptop');
      expect(descriptors[0].label).toBe('My Laptop');
    });

    it('uses id as label when displayName is not present', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return ['C:\\manifests\\setup_laptop.json'];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { descriptors } = await discoverProfileDescriptors('C:\\manifests');

      expect(descriptors).toHaveLength(1);
      expect(descriptors[0].displayName).toBeUndefined();
      expect(descriptors[0].label).toBe('setup_laptop');
    });

    it('never includes .meta.json files as selectable profiles', async () => {
      // This is a critical test - .meta.json files must NEVER appear as profiles
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return [
            'C:\\manifests\\setup_work.json',
            'C:\\manifests\\setup_work.meta.json',
            'C:\\manifests\\config.meta.json',
            'C:\\manifests\\random.meta.json',
          ];
          if (cmd === 'validate_profile') return validResult();
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { descriptors } = await discoverProfileDescriptors('C:\\manifests');

      // Only setup_work.json should be included
      expect(descriptors).toHaveLength(1);
      expect(descriptors[0].id).toBe('setup_work');
      
      // Verify no .meta.json paths in setupPath
      for (const d of descriptors) {
        expect(d.setupPath.toLowerCase()).not.toContain('.meta.json');
      }
    });

    it('excludes invalid manifests from profile list', async () => {
      // Contract-based validation: invalid manifests should not appear
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
          if (cmd === 'list_manifest_files') return [
            'C:\\manifests\\valid_profile.json',
            'C:\\manifests\\invalid_no_version.json',
            'C:\\manifests\\invalid_no_apps.json',
          ];
          if (cmd === 'validate_profile') {
            const path = (args as { path: string })?.path || '';
            if (path.includes('valid_profile')) return validResult();
            return invalidResult();
          }
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { descriptors, skipped } = await discoverProfileDescriptors('C:\\manifests');

      // Only valid_profile.json should be included
      expect(descriptors).toHaveLength(1);
      expect(descriptors[0].id).toBe('valid_profile');
      // The invalid files are reported with the validator's reason, not dropped.
      expect(skipped).toEqual([
        { path: 'C:\\manifests\\invalid_no_version.json', reason: 'No version field' },
        { path: 'C:\\manifests\\invalid_no_apps.json', reason: 'No version field' },
      ]);
    });

    it('includes summary from validation result', async () => {
      vi.mocked(invoke)
        .mockImplementation(async (cmd: string) => {
          if (cmd === 'list_manifest_files') return ['C:\\manifests\\my_profile.jsonc'];
          if (cmd === 'validate_profile') return validResult('My Profile', 42);
          if (cmd === 'check_file_exists') return false;
          return null;
        });

      const { descriptors } = await discoverProfileDescriptors('C:\\manifests');

      expect(descriptors).toHaveLength(1);
      expect(descriptors[0].summary).toEqual({
        name: 'My Profile',
        version: 1,
        appCount: 42,
      });
    });
  });

  describe('validateProfile', () => {
    it('returns validation result from engine', async () => {
      vi.mocked(invoke).mockResolvedValue(validResult('test-profile', 5));

      const result = await validateProfile('C:\\test\\profile.json');

      expect(result.valid).toBe(true);
      expect(result.summary?.name).toBe('test-profile');
      expect(result.summary?.appCount).toBe(5);
      expect(invoke).toHaveBeenCalledWith('validate_profile', { path: 'C:\\test\\profile.json' });
    });

    // The reason reaches a user-facing notice, so the bridge prefix must not.
    it('returns error result on invoke failure', async () => {
      vi.mocked(invoke).mockRejectedValue(new Error("Tauri invoke failed for 'validate_profile': Engine not available"));

      const result = await validateProfile('C:\\test\\profile.json');

      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].code).toBe('VALIDATION_ERROR');
      expect(result.errors[0].message).toBe('Engine not available');
    });

    it('returns invalid result for missing version', async () => {
      vi.mocked(invoke).mockResolvedValue(invalidResult('MISSING_VERSION', 'No version field'));

      const result = await validateProfile('C:\\test\\no-version.json');

      expect(result.valid).toBe(false);
      expect(result.errors[0].code).toBe('MISSING_VERSION');
    });
  });

  describe('getMetaPath', () => {
    it('converts .json to .meta.json', () => {
      expect(getMetaPath('C:\\profiles\\setup.json')).toBe('C:\\profiles\\setup.meta.json');
    });

    it('converts .jsonc to .meta.json', () => {
      expect(getMetaPath('C:\\profiles\\setup.jsonc')).toBe('C:\\profiles\\setup.meta.json');
    });

    it('converts .json5 to .meta.json', () => {
      expect(getMetaPath('C:\\profiles\\setup.json5')).toBe('C:\\profiles\\setup.meta.json');
    });

    it('handles Unix paths', () => {
      expect(getMetaPath('/home/user/profiles/setup.json')).toBe('/home/user/profiles/setup.meta.json');
    });

    it('has none for a save file', () => {
      for (const save of ['C:\\profiles\\setup.endstate', '/home/user/profiles/setup.zip', '/home/user/profiles/Setup.ENDSTATE']) {
        expect(getMetaPath(save), save).toBeNull();
      }
    });
  });
});

describe('sync folder availability', () => {
  beforeEach(() => vi.clearAllMocks());
  it('does not validate or open online-only profiles or sidecars', async () => {
    vi.mocked(invoke).mockImplementation(async cmd => {
      if (cmd === 'list_manifest_files') return [
        { path: 'C:/Setups/offline.jsonc', availability: 'online-only', metadataAvailable: false },
        { path: 'C:/Setups/local.jsonc', availability: 'local', metadataAvailable: false },
      ];
      if (cmd === 'validate_profile') return validResult();
      throw new Error('Unexpected content read');
    });
    const { descriptors: profiles } = await discoverProfileDescriptors('C:/Setups');
    expect(profiles).toHaveLength(2);
    expect(profiles[0].availability).toBe('online-only');
    expect(invoke).toHaveBeenCalledWith('validate_profile', { path: 'C:/Setups/local.jsonc' });
    expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === 'validate_profile')).toHaveLength(1);
    expect(vi.mocked(invoke).mock.calls.some(([cmd]) => cmd === 'read_text_file' || cmd === 'check_file_exists')).toBe(false);
  });
  it('reports a storage folder that does not exist yet as empty, not as an error', async () => {
    vi.mocked(invoke).mockImplementation(async cmd => {
      if (cmd === 'list_manifest_files') return { entries: [], folderMissing: true };
      throw new Error('Unexpected command');
    });
    const discovery = await discoverProfileDescriptors('C:/OneDrive/Endstate');
    expect(discovery).toEqual({ descriptors: [], skipped: [], saves: [], error: null, folderMissing: true });
  });
  it('reads entries from the native object response', async () => {
    vi.mocked(invoke).mockImplementation(async cmd => {
      if (cmd === 'list_manifest_files') return { entries: [{ path: 'C:/Setups/local.jsonc', availability: 'local', metadataAvailable: false }], folderMissing: false };
      if (cmd === 'validate_profile') return validResult();
      return null;
    });
    const { descriptors, folderMissing } = await discoverProfileDescriptors('C:/Setups');
    expect(descriptors.map(d => d.setupPath)).toEqual(['C:/Setups/local.jsonc']);
    expect(folderMissing).toBeUndefined();
  });
  it('keeps duplicate conflict labels distinct by path and filename', async () => {
    vi.mocked(invoke).mockImplementation(async cmd => {
      if (cmd === 'list_manifest_files') return ['C:/Setups/setup.jsonc', 'C:/Setups/setup (conflicted copy).jsonc'];
      if (cmd === 'validate_profile') return validResult();
      if (cmd === 'check_file_exists') return true;
      if (cmd === 'read_text_file') return JSON.stringify({ displayName: 'My setup' });
      return null;
    });
    const { descriptors: profiles } = await discoverProfileDescriptors('C:/Setups');
    expect(profiles.map(p => p.setupPath)).toHaveLength(2);
    expect(profiles[0].label).toBe('My setup (setup.jsonc)');
    expect(profiles[1].label).toBe('My setup (setup (conflicted copy).jsonc)');
  });
});

it('says when a file of the folder was written, and nothing when the system does not know', async () => {
  const at = Date.UTC(2026, 1, 14, 14, 2);
  vi.mocked(invoke).mockResolvedValue({ entries: [
    { path: 'C:\\saves\\laptop.endstate', availability: 'local', metadataAvailable: true, modified: at },
    { path: 'C:\\saves\\desk.endstate', availability: 'local', metadataAvailable: false },
  ] });
  expect(await writtenAt('C:\\saves', 'C:/saves/Laptop.endstate')).toBe(new Date(at).toISOString());
  expect(await writtenAt('C:\\saves', 'C:\\saves\\desk.endstate')).toBeNull();
  expect(await writtenAt('C:\\saves', 'C:\\saves\\other.endstate')).toBeNull();
});

describe('save files in the list', () => {
  const save = (path: string, more: Record<string, unknown> = {}) => ({ path, availability: 'local', metadataAvailable: false, size: 10, modified: 1000, ...more });
  const listing = (entries: unknown[]) => vi.mocked(invoke).mockImplementation(async cmd => {
    if (cmd === 'list_manifest_files') return { entries, folderMissing: false };
    if (cmd === 'validate_profile') return validResult();
    throw new Error(`Unexpected ${cmd}`);
  });
  const accepting = (): SaveFileList => ({ block: null, validate: vi.fn(async () => ({ valid: true, errors: [] })) });

  /** The list, and then what the engine says about its saves, as the app shows both. */
  const listAndAsk = async (engine: SaveFileList | (() => Promise<SaveFileList>)) => {
    const list = await discoverProfiles('/Setups');
    const problems = new Map<string, string | undefined>();
    await askAboutSaves(list.saves, typeof engine === 'function' ? engine : async () => engine, (path, problem) => { problems.set(path, problem); }, () => true);
    return { ...list, profiles: list.profiles.map((row) => problems.has(row.path) ? { ...row, problem: problems.get(row.path) } : row) };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    forgetSaveFileAnswers();
  });

  it('knows a file with a password by its content, and gives it to no engine that is too old for one', async () => {
    listing([save('/Setups/photo.zip'), save('/Setups/work (locked).endstate')]);
    const { saves } = await discoverProfiles('/Setups');
    const told = async (more: Partial<SaveFileList>) => {
      const engine = { ...accepting(), lockedAmong: async () => ['/Setups/photo.zip'], ...more };
      const rows: unknown[] = [];
      await askAboutSaves(saves, async () => engine, (...row) => { rows.push(row); }, () => true);
      return { rows: rows.sort(), asked: vi.mocked(engine.validate).mock.calls.flat() };
    };
    expect(await told({ lockBlock: 'Update Endstate.' })).toEqual({
      rows: [['/Setups/photo.zip', 'Update Endstate.', true], ['/Setups/work (locked).endstate', undefined, false]], asked: ['/Setups/work (locked).endstate'],
    });
    forgetSaveFileAnswers();
    expect((await told({ lockBlock: null })).asked).toEqual(['/Setups/photo.zip', '/Setups/work (locked).endstate']);
  });

  it('gives each save file a row and asks the engine about it, not the validator of the app', async () => {
    listing([save('/Setups/work.endstate'), save('/Setups/old.zip'), save('/Setups/plain.jsonc')]);
    const saveFiles = accepting();

    const { profiles, skipped } = await listAndAsk(saveFiles);

    expect(profiles.map(({ name, path, problem }) => ({ name, path, problem }))).toEqual([
      { name: 'work.endstate', path: '/Setups/work.endstate', problem: undefined },
      { name: 'old.zip', path: '/Setups/old.zip', problem: undefined },
      { name: 'plain', path: '/Setups/plain.jsonc', problem: undefined },
    ]);
    expect(skipped).toEqual([]);
    expect(vi.mocked(saveFiles.validate).mock.calls).toEqual([['/Setups/work.endstate'], ['/Setups/old.zip']]);
    expect(vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === 'validate_profile')).toEqual([['validate_profile', { path: '/Setups/plain.jsonc' }]]);
  });

  it('opens no file for a save, also when a file with the name of a sidecar is there', async () => {
    listing([save('/Setups/work.endstate', { metadataAvailable: true })]);
    await listAndAsk(accepting());
    expect(vi.mocked(invoke).mock.calls.map(([cmd]) => cmd)).toEqual(['list_manifest_files']);
  });

  it('keeps the row of a save that the engine refuses, with the message of the engine', async () => {
    listing([save('/Setups/broken.endstate'), save('/Setups/work.endstate')]);
    const saveFiles: SaveFileList = {
      block: null,
      validate: vi.fn(async (path: string) => path.includes('broken')
        ? { valid: false, errors: [{ code: 'MANIFEST_PARSE_ERROR', message: 'The stand-in engine does not take this file.' }] }
        : { valid: true, errors: [] }),
    };

    const { profiles, skipped } = await listAndAsk(saveFiles);

    expect(profiles.map(({ name, problem }) => [name, problem])).toEqual([
      ['broken.endstate', 'The stand-in engine does not take this file.'],
      ['work.endstate', undefined],
    ]);
    expect(skipped).toEqual([]);
  });

  it('asks about one save at a time', async () => {
    listing([save('/Setups/a.endstate'), save('/Setups/b.endstate'), save('/Setups/c.zip')]);
    let asking = 0;
    let most = 0;
    const saveFiles: SaveFileList = {
      block: null,
      validate: vi.fn(async () => {
        asking += 1;
        most = Math.max(most, asking);
        await new Promise(resolve => setTimeout(resolve, 5));
        asking -= 1;
        return { valid: true, errors: [] };
      }),
    };

    await Promise.all([listAndAsk(saveFiles), listAndAsk(saveFiles)]);

    expect(most).toBe(1);
  });

  it('keeps an answer while the path, the size and the time of the file stay the same', async () => {
    const saveFiles = accepting();
    const asked = () => vi.mocked(saveFiles.validate).mock.calls.length;

    listing([save('/Setups/work.endstate')]);
    await listAndAsk(saveFiles);
    await listAndAsk(saveFiles);
    expect(asked()).toBe(1);

    listing([save('/Setups/work.endstate', { size: 11 })]);
    await listAndAsk(saveFiles);
    expect(asked()).toBe(2);

    listing([save('/Setups/work.endstate', { size: 11, modified: 2000 })]);
    await listAndAsk(saveFiles);
    expect(asked()).toBe(3);

    listing([save('/Setups/other.endstate', { size: 11, modified: 2000 })]);
    await listAndAsk(saveFiles);
    expect(asked()).toBe(4);
  });

  it('keeps a refusal as it keeps a yes', async () => {
    listing([save('/Setups/broken.endstate')]);
    const saveFiles: SaveFileList = { block: null, validate: vi.fn(async () => ({ valid: false, errors: [{ code: 'X', message: 'The stand-in engine cannot read this file.' }] })) };
    await listAndAsk(saveFiles);
    const { profiles } = await listAndAsk(saveFiles);
    expect(profiles[0].problem).toBe('The stand-in engine cannot read this file.');
    expect(saveFiles.validate).toHaveBeenCalledTimes(1);
  });

  it('asks again each time when the list gives no size or no time', async () => {
    listing(['/Setups/work.endstate']);
    const saveFiles = accepting();
    await listAndAsk(saveFiles);
    await listAndAsk(saveFiles);
    expect(saveFiles.validate).toHaveBeenCalledTimes(2);
  });

  it('does not keep it when the engine gave no answer, and says so on the row', async () => {
    listing([save('/Setups/work.endstate')]);
    const saveFiles: SaveFileList = { block: null, validate: vi.fn(async () => { throw new Error('exit 3'); }) };
    const first = await listAndAsk(saveFiles);
    await listAndAsk(saveFiles);
    expect(first.profiles.map(({ name, problem }) => [name, problem])).toEqual([['work.endstate', 'The engine gave no answer.']]);
    expect(saveFiles.validate).toHaveBeenCalledTimes(2);
  });

  it('says on the row when the answer of the engine cannot be read', async () => {
    listing([save('/Setups/work.endstate')]);
    const saveFiles: SaveFileList = { block: null, validate: vi.fn(async () => { throw new AnswerShapeError('yes or no'); }) };
    const { profiles } = await listAndAsk(saveFiles);
    expect(profiles.map(({ problem }) => problem)).toEqual(['Endstate cannot read the answer of its engine.']);
  });

  it('does not open an online-only save and lists it by name', async () => {
    listing([save('/Setups/away.endstate', { availability: 'online-only' })]);
    const saveFiles = accepting();

    const { descriptors } = await discoverProfileDescriptors('/Setups');
    await listAndAsk(saveFiles);

    expect(descriptors).toEqual([{ id: 'away.endstate', setupPath: '/Setups/away.endstate', metaPath: null, label: 'away.endstate', availability: 'online-only' }]);
    expect(saveFiles.validate).not.toHaveBeenCalled();
    expect(vi.mocked(invoke).mock.calls.map(([cmd]) => cmd)).toEqual(['list_manifest_files', 'list_manifest_files']);
  });

  it.each([
    'The engine of Endstate is too old for save files. Update Endstate.',
    'The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings.',
  ])('gives no save to an engine that is too old, and says so on each row: %s', async (block) => {
    listing([save('/Setups/work.endstate'), save('/Setups/old.zip'), save('/Setups/plain.jsonc')]);
    const saveFiles: SaveFileList = { block, validate: vi.fn(async () => ({ valid: true, errors: [] })) };

    const { profiles } = await listAndAsk(saveFiles);

    expect(profiles.map(({ name, problem }) => [name, problem])).toEqual([['work.endstate', block], ['old.zip', block], ['plain', undefined]]);
    expect(saveFiles.validate).not.toHaveBeenCalled();
  });

  it('waits for the engine only when the folder holds a save file, and once for the whole list', async () => {
    const saveFiles = accepting();
    const whenKnown = vi.fn(async () => saveFiles);

    listing([save('/Setups/plain.jsonc'), save('/Setups/away.endstate', { availability: 'online-only' })]);
    const without = await listAndAsk(whenKnown);
    expect(without.profiles.map(({ name }) => name)).toEqual(['plain', 'away.endstate']);
    expect(whenKnown).not.toHaveBeenCalled();

    listing([save('/Setups/work.endstate'), save('/Setups/old.zip'), save('/Setups/plain.jsonc')]);
    const { profiles } = await listAndAsk(whenKnown);
    expect(profiles.map(({ name, problem }) => [name, problem])).toEqual([['work.endstate', undefined], ['old.zip', undefined], ['plain', undefined]]);
    expect(whenKnown).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveFiles.validate).mock.calls).toEqual([['/Setups/work.endstate'], ['/Setups/old.zip']]);
  });

  it('has every row before the engine answers', async () => {
    listing([save('/Setups/work.endstate'), save('/Setups/plain.jsonc')]);
    const { profiles, saves } = await discoverProfiles('/Setups');
    expect(profiles.map(({ name, problem }) => [name, problem])).toEqual([['work.endstate', undefined], ['plain', undefined]]);
    expect(saves.map(({ path }) => path)).toEqual(['/Setups/work.endstate']);
  });

  it('shows what the engine said before at once, while the file is the same', async () => {
    listing([save('/Setups/broken.endstate')]);
    await listAndAsk({ block: null, validate: async () => ({ valid: false, errors: [{ code: 'X', message: 'The stand-in engine cannot read this file.' }] }) });
    expect((await discoverProfiles('/Setups')).profiles[0].problem).toBe('The stand-in engine cannot read this file.');
    listing([save('/Setups/broken.endstate', { modified: 2000 })]);
    expect((await discoverProfiles('/Setups')).profiles[0].problem).toBeUndefined();
  });

  it('asks the engine of now, and neither waits for the one before nor keeps its late answer', async () => {
    listing([save('/Setups/work.endstate')]);
    let answer!: () => void;
    const before = listAndAsk({ block: null, validate: () => new Promise((resolve) => {
      answer = () => resolve({ valid: false, errors: [{ code: 'X', message: 'The engine before does not take this file.' }] });
    }) });
    await vi.waitFor(() => expect(answer).toBeDefined());

    forgetSaveFileAnswers();
    const now = accepting();
    expect((await listAndAsk(now)).profiles[0].problem).toBeUndefined();
    expect(now.validate).toHaveBeenCalledTimes(1);

    answer();
    expect((await before).profiles[0].problem).toBeUndefined();
    expect((await discoverProfiles('/Setups')).profiles[0].problem).toBeUndefined();
  });

  it('asks nothing more once a newer list took over', async () => {
    listing([save('/Setups/a.endstate'), save('/Setups/b.endstate')]);
    const { saves } = await discoverProfiles('/Setups');
    let isCurrent = true;
    const saveFiles: SaveFileList = { block: null, validate: vi.fn(async () => { isCurrent = false; return { valid: true, errors: [] }; }) };
    const tell = vi.fn();
    await askAboutSaves(saves, async () => saveFiles, tell, () => isCurrent);
    expect(vi.mocked(saveFiles.validate).mock.calls).toEqual([['/Setups/a.endstate']]);
    expect(tell).not.toHaveBeenCalled();
  });

  it('names a save by its file with the ending, so that it is not the name of a setup beside it', async () => {
    listing([save('/Setups/work.endstate'), save('/Setups/work.zip'), save('/Setups/work.jsonc'), save('/Setups/work/manifest.jsonc')]);
    const { descriptors } = await discoverProfileDescriptors('/Setups');
    expect(descriptors.map(({ id, label }) => [id, label])).toEqual([
      ['work.endstate', 'work.endstate'], ['work.zip', 'work.zip'], ['work', 'work (work.jsonc)'], ['work', 'work (work/manifest.jsonc)'],
    ]);
  });

  it('tells two saves of one name apart by their folders', async () => {
    listing([save('/Setups/work.endstate'), save('/Setups/kept/work.endstate')]);
    const { descriptors } = await discoverProfileDescriptors('/Setups');
    expect(descriptors.map(({ label }) => label)).toEqual(['work.endstate (work.endstate)', 'work.endstate (kept/work.endstate)']);
  });
});
