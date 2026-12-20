import { describe, expect, it } from 'vitest';
import { anotherComputer, computerNoun, hostOsFromCapabilities, thisComputer } from './host-os';

describe('host OS', () => {
  it('reads the OS from the engine and leaves an unreported one unknown', () => {
    expect(hostOsFromCapabilities('linux')).toBe('linux');
    expect(hostOsFromCapabilities('darwin')).toBe('darwin');
    expect(hostOsFromCapabilities('windows')).toBe('windows');
    expect(hostOsFromCapabilities(undefined)).toBeNull();
    expect(hostOsFromCapabilities('freebsd')).toBeNull();
  });

  it('words a computer as a PC on Windows and when the OS is unknown, and as a computer elsewhere', () => {
    expect([computerNoun('windows'), computerNoun(null)]).toEqual(['PC', 'PC']);
    expect([computerNoun('linux'), computerNoun('darwin')]).toEqual(['computer', 'computer']);
    expect([thisComputer(null), anotherComputer(null)]).toEqual(['this PC', 'another Windows PC']);
    expect([thisComputer('linux'), anotherComputer('darwin')]).toEqual(['this computer', 'another computer']);
  });
});
