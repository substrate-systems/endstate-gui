import { describe, it, expect, beforeEach } from 'vitest';
import { loadLastUpdateCheck, saveLastUpdateCheck } from './last-update-check';
import { setItem } from './storage';

describe('the last look for updates', () => {
  beforeEach(() => localStorage.clear());

  it('is nothing before the first look, not a zero', () => {
    expect(loadLastUpdateCheck()).toBeNull();
  });

  it('keeps the number and the time of the answer', () => {
    saveLastUpdateCheck({ checkedAt: '2031-05-04T09:10:00Z', count: 3 });
    expect(loadLastUpdateCheck()).toEqual({ checkedAt: '2031-05-04T09:10:00Z', count: 3 });
  });

  it.each(['no json', '3', '{"count":3}', '{"checkedAt":"x","count":3}', '{"checkedAt":"2031-05-04T09:10:00Z","count":-1}'])(
    'is nothing when the stored text is damaged: %s', (text) => {
      setItem('endstate-last-update-check', text);
      expect(loadLastUpdateCheck()).toBeNull();
    });
});
