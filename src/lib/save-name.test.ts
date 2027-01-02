import { describe, expect, it } from 'vitest';
import { cleanName, firstName, folderInWords, folderOfSaves, freeName, isOnOwnDisk, nameProblem, onThisDisk } from './save-name';

describe('the name of a save', () => {
  it('starts with the day', () => {
    expect(firstName(new Date(2031, 2, 4))).toBe('my-computer-4-mar');
  });

  it('takes the ending off when a person types it', () => {
    expect(cleanName('  holiday laptop.Endstate ')).toBe('holiday laptop');
    expect(cleanName('notes.v2')).toBe('notes.v2');
  });

  it.each([
    ['', 'Give the file a name'],
    ['a/b', 'A name cannot have / \\ : * ? " < > |'],
    ['a\u0007b', 'A name cannot have / \\ : * ? " < > |'],
    ['..', 'A name cannot end with a dot'],
    ['laptop.', 'A name cannot end with a dot'],
    ['con', 'Windows keeps this name for itself'],
    ['COM1.old', 'Windows keeps this name for itself'],
    ['ä'.repeat(121), 'This name is too long'],
  ])('refuses %j', (name, problem) => {
    expect(nameProblem(name)).toBe(problem);
  });

  it.each(['laptop', 'Küche 2', '仕事のPC', 'notes.v2', 'console'])('accepts %s', (name) => {
    expect(nameProblem(name)).toBeNull();
  });

  it('finds the next name that is free', async () => {
    const taken = new Set(['laptop', 'laptop-2']);
    expect(await freeName('laptop', async (name) => taken.has(name))).toBe('laptop-3');
    expect(await freeName('desk', async (name) => taken.has(name))).toBe('desk');
  });

  it('names a folder without the personal folder around it', () => {
    expect(folderInWords('C:\\Users\\example\\Documents\\Endstate\\Profiles')).toBe('Documents › Endstate › Profiles');
    expect(folderInWords('/home/example/Documents/Endstate/Profiles/')).toBe('Documents › Endstate › Profiles');
    expect(folderInWords('E:\\Saves')).toBe('E: › Saves');
    expect(folderInWords('/run/media/example/Stick/Old laptop')).toBe('Stick › Old laptop');
    expect(folderInWords('E:\\Saves\\2026\\January\\Old\\Laptop')).toBe('E: › … › Old › Laptop');
    expect(folderInWords('/home/example/Documents/Old/Laptop/Saves')).toBe('… › Old › Laptop › Saves');
    expect(folderInWords('/home/example/')).toBe('your own folder');
    // The card of this computer says the usual folder as a person does, and any other one as it is.
    expect(folderOfSaves('C:\\Users\\example\\Documents\\Endstate\\Profiles')).toBe('Documents, in the Endstate folder');
    expect(folderOfSaves('/home/example/Documents/Endstate')).toBe('Documents, in the Endstate folder');
    expect(folderOfSaves('E:\\Documents\\Endstate')).toBe('E: › Documents › Endstate');
    expect(folderOfSaves('/home/example/Documents/Endstate/Old')).toBe('Documents › Endstate › Old');
  });

  it('gives no name when a folder says of every name that it is taken', async () => {
    expect(await freeName('laptop', async () => true)).toBeNull();
  });

  const windows = 'C:\\Users\\example\\Documents\\Endstate';
  const linux = '/home/example/Documents/Endstate';
  it.each([
    ['C:\\Users\\example\\Desktop\\desk.endstate', windows, true],
    ['C:\\Saves\\desk.endstate', windows, true],
    ['E:\\Saves\\desk.endstate', windows, false],
    ['\\\\server\\share\\desk.endstate', windows, false],
    ['C:\\Users\\example\\OneDrive - Example\\desk.endstate', windows, false],
    ['/home/example/Desktop/desk.endstate', linux, true],
    ['/home/example/Dropbox/desk.endstate', linux, false],
    ['/run/media/example/Stick/desk.endstate', linux, false],
    ['/mnt/share/desk.endstate', linux, false],
  ])('says of %s whether it is on the own disk', (path, own, is) => {
    expect(isOnOwnDisk(path, own)).toBe(is);
  });

  it.each<[path: string, own: string[], is: boolean | undefined]>([
    ['C:\\Users\\example\\Desktop\\desk.endstate', [windows], true],
    // Windows moved the personal folders to another drive.
    ['C:\\Saves\\desk.endstate', ['D:\\Documents\\Endstate', 'C:\\Users\\example\\AppData\\Local'], true],
    ['E:\\Saves\\desk.endstate', [windows], false],
    ['\\\\server\\share\\desk.endstate', [windows], false],
    ['C:\\Users\\example\\OneDrive\\desk.endstate', [windows], false],
    ['C:\\Box\\desk.endstate', [windows], undefined],
    ['C:\\Users\\example\\Sync\\desk.endstate', [windows], undefined],
    ['/home/example/Mega/desk.endstate', [linux], undefined],
    ['/home/example/Desktop/desk.endstate', [linux], true],
    ['/home/example/Dropbox/desk.endstate', [linux], false],
    ['/run/media/example/Stick/desk.endstate', [linux], false],
    ['/Volumes/Stick/desk.endstate', ['/Users/example/Documents'], false],
    ['/srv/saves/desk.endstate', [linux], undefined],
    ['E:\\Saves\\desk.endstate', [], undefined],
  ])('says of %s that it is elsewhere only when its path says so', (path, own, is) => {
    expect(onThisDisk(path, own)).toBe(is);
  });
});
