import { describe, expect, it } from 'vitest';
import type { EndstateApplyData, RestoreEntryRow } from '@/types';
import { checkPreview, countOfEntries, entryText, ownEntries, staysAfterUndo } from './restore-entries';

const file: RestoreEntryRow = { type: 'copy', target: '/home/user/.demorc', source: './demorc' };
const home: RestoreEntryRow = { type: 'home-manager', source: './flake' };
const homeFile: RestoreEntryRow = { type: 'home-manager-file', target: '/home/user/.profile', source: './profile' };
const notes = (row: RestoreEntryRow) => entryText(row).notes;

describe('what Undo does not bring back', () => {
  it('is said on the row itself, and on no other row', () => {
    const rows: RestoreEntryRow[] = [
      file, home, homeFile,
      { ...file, folder: true }, { ...file, type: 'append' }, { ...file, type: 'merge-json' }, { ...file, type: 'merge-ini' },
      { type: 'delete-glob', target: '/home/user/.cache', pattern: '*' },
      { type: 'registry-set', target: 'HKCU\\Software\\Demo\\Theme', data: 'dark' },
      { type: 'registry-import', target: 'HKCU\\Software\\Demo' },
      { type: 'write-later', target: '/home/user/.later' },
    ];
    const marked = rows.filter((row) => notes(row).some((note) => /Undo (does|may) not bring/.test(note)));
    expect(marked.map((row) => row.type)).toEqual(['home-manager', 'home-manager-file', 'write-later']);
    expect(rows.filter(staysAfterUndo)).toEqual(marked);
  });

  it('comes first in the list, and the other rows keep their order', () => {
    const other = { ...file, target: '/home/user/.other' };
    expect(ownEntries([file, { ...file, module: 'apps.demo' }, other, { type: 'config-set', claimedModule: 'apps.unlisted' }, home, homeFile])).toEqual([home, homeFile, file, other]);
    expect(ownEntries(undefined)).toEqual([]);
  });
});

describe('countOfEntries', () => {
  it('counts files as files, and anything else as items', () => {
    expect(countOfEntries([file])).toBe('1 file');
    expect(countOfEntries([file, homeFile])).toBe('2 files');
    expect(countOfEntries([{ ...file, folder: true }])).toBe('1 item');
    expect(countOfEntries([file, { type: 'registry-set', target: 'HKCU\\Software\\Demo\\Theme' }])).toBe('2 items');
  });
});

describe('a place', () => {
  it('is on the row in full, so a long name cannot hide its folder', () => {
    const target = `C:\\Users\\user\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\${'notes '.repeat(40)}.txt`;
    expect(entryText({ ...file, target }).place).toBe(target);
    expect(notes({ ...file, otherTarget: target })).toEqual([`Or: ${target}`]);
    expect(entryText({ ...file, target: '/home/user/\n\u202E.demorc' }).place).toBe('/home/user/ .demorc');
    expect(entryText({ type: 'copy' }).place).toBe('Unknown place');
  });
});

describe('a source outside the setup', () => {
  const CONTACT = 'Contacts another computer';

  it('is on the row, and counts as an item', () => {
    const outside = ['/srv/files/demorc', 'C:\\files\\demorc', 'C:files', '\\files\\demorc', '../demorc', './configs/../../demorc', '..\\demorc', '~/demorc', '%APPDATA%\\demorc', '$HOME/demorc', '${HOME}/demorc', '\\\\?\\C:\\demorc'];
    for (const source of outside) {
      expect(notes({ ...file, source }), source).toEqual([`Copies from outside this setup: ${source}`]);
      expect(countOfEntries([{ ...file, source }])).toBe('1 item');
    }
    for (const source of ['./demorc', 'configs/demorc', 'configs\\..\\demorc', './100%/a.txt', './cost$/a.txt', undefined]) {
      expect(notes({ ...file, source }), source).toEqual([]);
      expect(countOfEntries([{ ...file, source }])).toBe('1 file');
    }
  });

  it('says for a share that the restore contacts another computer', () => {
    for (const source of ['\\\\server\\share\\demorc', '//server/share/demorc', '\\\\?\\UNC\\server\\share\\demorc', '/\\server\\share', '\\??\\UNC\\server\\share', '\\\\?\\GLOBALROOT\\demorc']) {
      expect(notes({ ...file, source }), source).toEqual([`Copies from outside this setup: ${source}`, CONTACT]);
    }
    for (const source of ['\\\\?\\C:\\demorc', '\\??\\C:\\demorc', '\\\\.\\C:\\demorc']) expect(notes({ ...file, source }), source).not.toContain(CONTACT);
  });

  it('is also the place that a link in the setup leads to', () => {
    const linked = { ...file, source: './demorc', sourceLeadsTo: '/srv/files/demorc' };
    expect(notes(linked)).toEqual(['Copies from outside this setup: /srv/files/demorc']);
    expect(countOfEntries([linked])).toBe('1 item');
    expect(notes({ ...file, source: './demorc', sourceLeadsTo: '\\\\server\\share\\demorc' })).toContain(CONTACT);
    expect(entryText({ type: 'home-manager', source: './flake', sourceLeadsTo: '/srv/flake' })).toMatchObject({
      place: 'Home Manager: /srv/flake', notes: expect.arrayContaining(['Setting this part up runs program code that this setup names']),
    });
  });

  it('says of a Home Manager part with a source that it runs program code, wherever the source is', () => {
    const from = (source?: string) => notes({ type: 'home-manager', source }).filter((note) => !/Undo/.test(note));
    for (const source of ['./flake', 'home.nix', '/home/user/dotfiles#user', 'path:/home/user/dotfiles', 'git+file:///home/user/dotfiles', '~/dotfiles', 'dotfiles#user',
      'github:example/dotfiles', 'git+https://example.org/dotfiles', 'https://example.org/dotfiles.tar.gz']) {
      expect(from(source), source).toEqual(['Setting this part up runs program code that this setup names']);
    }
    expect(from('//server/share/dotfiles')).toEqual(['Setting this part up runs program code that this setup names', CONTACT]);
    expect(entryText({ type: 'home-manager', source: 'github:example/dotfiles' }).place).toBe('Home Manager: github:example/dotfiles');
  });

  it('says of a Home Manager part without a source what Endstate does not check', () => {
    for (const source of [undefined, '']) {
      expect(entryText({ type: 'home-manager', source })).toEqual({
        place: 'Home Manager',
        notes: ['This part is for Home Manager. Endstate does not check whether it runs commands as you.', 'Replaces your current Home Manager setup, and Undo does not bring it back'],
      });
    }
  });

  it('says nothing of where the programs come from', () => {
    for (const source of ['./flake', '/srv/flake', 'github:example/dotfiles', undefined]) {
      expect(notes({ type: 'home-manager', source }).join(' '), source).not.toMatch(/Runs programs|from this setup|outside this setup|the internet/);
    }
  });
});

describe('Windows settings from a file', () => {
  it('says that the row does not list them', () => {
    expect(notes({ type: 'registry-import', target: 'HKCU\\Software\\Demo', source: './demo.reg' })).toEqual(['Windows settings from a file. This list does not name them.']);
  });
});

describe('a text of the setup', () => {
  const LONG = `start ${'middle '.repeat(60)}end`;
  /** Every field of a row that the screen can say, on each type that says it. */
  const FIELDS: Array<[keyof RestoreEntryRow, RestoreEntryRow]> = [
    ...(['copy', 'append', 'merge-json', 'home-manager-file', 'delete-glob', 'registry-set', 'registry-import', 'write-later'].map((type) => ['target', { type }] as [keyof RestoreEntryRow, RestoreEntryRow])),
    ['otherTarget', file], ['pattern', { type: 'delete-glob', target: '/tmp' }], ['data', { type: 'registry-set', target: 'HKCU\\Demo' }],
    ['source', { type: 'home-manager' }], ['source', file], ['type', { type: '', target: '/home/user/.later' }],
  ];

  it.each(FIELDS)('is on the row in full: %s of %o', (field, row) => {
    // Only a source outside the setup is worth a line.
    const text = field === 'source' && row.type === 'copy' ? `/srv/${LONG}` : LONG;
    const { place, notes: lines } = entryText({ ...row, [field]: text });
    expect([place, ...lines].some((line) => line.includes(text)), [place, ...lines].join(' | ')).toBe(true);
    // Whatever it has in it, it is one line.
    for (const line of Object.values(entryText({ ...row, [field]: `${text}\n\u202Eend` })).flat()) expect(line).not.toMatch(/[\n\u202E]/);
  });

  it('has a word for a pattern that shows nothing', () => {
    expect(notes({ type: 'delete-glob', target: '/tmp' })).toEqual(['Deletes files: unknown']);
  });
});

describe('the answer of a look', () => {
  const row = { id: 'notes', status: 'to_install', selected: true };
  const checked = (data: unknown) => () => checkPreview(data as EndstateApplyData);

  it('is an error when a list has another shape, or a row that does not say whether it is in the run', () => {
    expect(checked({ actions: [row], restoreEntries: [{ type: 'copy', selected: false }], settings: [{ selected: false }], configResolutions: [{ selected: true }] })).not.toThrow();
    expect(checked({ actions: [] })).not.toThrow();
    for (const wrong of [
      undefined, {}, { actions: null }, { actions: {} }, { actions: [null] }, { actions: [{ ...row, selected: undefined }] }, { actions: [{ selected: true }] },
      { actions: [row], restoreEntries: [{ type: 'copy' }] }, { actions: [row], restoreEntries: [{ selected: true }] }, { actions: [row], settings: [{}] }, { actions: [row], configResolutions: 'none' },
    ]) {
      expect(checked(wrong), JSON.stringify(wrong)).toThrow();
    }
  });
});
