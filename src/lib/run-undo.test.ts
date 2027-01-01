import { describe, expect, it } from 'vitest';
import { areSettingsPlaces } from './run-undo';

describe('whether an undo stays away from the documents of the person', () => {
  it.each([
    'C:\\Users\\example\\AppData\\Roaming\\Example\\settings.json', 'C:\\ProgramData\\Example\\settings.ini', 'C:\\Users\\example\\.examplerc',
    'HKCU\\Software\\Example', '/home/example/.config/example/settings.json', '/Users/example/Library/Preferences/org.example.plist', '~/.examplerc',
  ])('knows %s as a place of settings', (path) => expect(areSettingsPlaces([path])).toBe(true));

  it.each([
    'C:\\Users\\example\\Documents\\Example\\profile.ini', '/home/example/Pictures/one.png', '/home/example/notes.txt', '/home/example/.config/../notes.txt',
    '/Users/example/Library/Mobile Documents/one.txt', 'D:\\Example\\settings.ini', 'org.example.desktop key', '',
  ])('says nothing of the documents beside %s', (path) => expect(areSettingsPlaces(['/home/example/.examplerc', path])).toBe(false));

  it('holds when no file goes back', () => expect(areSettingsPlaces([])).toBe(true));
});
