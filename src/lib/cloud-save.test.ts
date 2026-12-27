import { describe, expect, it } from 'vitest';
import type { BackupListItem } from '@/types';
import { cloudSaveFolder, isBelow } from './cloud-save';

const item = (more: Partial<BackupListItem> = {}): BackupListItem => ({ id: 'b1', name: 'Work laptop', versionCount: 2, totalSize: 1, updatedAt: '2031-03-04T05:06:07Z', ...more });

describe('the folder of a save that comes from online', () => {
  it('has the name and the state of the save, so that a later state gets another one', () => {
    expect(cloudSaveFolder(item(), '/home/example/Saves')).toBe('/home/example/Saves/Work laptop 2031-03-04 05.06.07');
    expect(cloudSaveFolder(item({ updatedAt: '2031-03-05T05:06:07Z' }), 'C:\\Saves')).toBe('C:\\Saves\\Work laptop 2031-03-05 05.06.07');
  });

  it.each([
    ['a/b\\c: "d"', 'a-b-c- -d- 2031-03-04 05.06.07'], ['..', 'save 2031-03-04 05.06.07'], ['  ', 'save 2031-03-04 05.06.07'], ['con', 'con 2031-03-04 05.06.07'],
  ])('is a name for every system, also for %j', (name, folder) => {
    expect(cloudSaveFolder(item({ name }), '/saves')).toBe(`/saves/${folder}`);
  });

  it('never gets longer than a file system allows', () => {
    expect(cloudSaveFolder(item({ name: '統合'.repeat(200) }), '/saves').length).toBeLessThan(100);
  });

  it('has the version when the time cannot be read', () => {
    expect(cloudSaveFolder(item({ updatedAt: 'soon', latestVersionId: '../v 7' }), '/saves')).toBe('/saves/Work laptop -v-7');
  });
});

it('knows what is in a folder', () => {
  expect(isBelow('C:\\Saves\\Work\\a.endstate', 'c:/saves/work')).toBe(true);
  expect(isBelow('/saves/Work 2/a.endstate', '/saves/Work')).toBe(false);
  expect(isBelow('/saves/work/a.endstate', '/saves/Work')).toBe(false);
});
