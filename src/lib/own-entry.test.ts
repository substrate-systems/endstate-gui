import { describe, expect, it } from 'vitest';
import { ownEntry, plainList } from './own-entry';

const NAMES = ['constructor', 'toString', 'hasOwnProperty', 'valueOf', '__proto__', '__defineGetter__'];

describe('an entry of a list', () => {
  it('is what the list has under this text, and nothing that every object has', () => {
    expect(ownEntry({ notes: 'Notes' }, 'notes')).toBe('Notes');
    for (const name of NAMES) expect(ownEntry({ notes: 'Notes' }, name)).toBeUndefined();
    for (const none of [null, undefined]) {
      expect(ownEntry(none, 'notes')).toBeUndefined();
      expect(ownEntry({ notes: 'Notes' }, none)).toBeUndefined();
    }
  });

  it('can have any text as its key', () => {
    for (const name of NAMES) {
      const list = plainList([[name, 'its value']]);
      expect(ownEntry(list, name)).toBe('its value');
      expect(ownEntry({ ...list }, name)).toBe('its value');
      expect(plainList()[name]).toBeUndefined();
      expect(ownEntry(JSON.parse(`{"${name}":"its value"}`), name)).toBe('its value');
    }
  });
});
