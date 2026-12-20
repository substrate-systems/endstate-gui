import { describe, expect, it } from 'vitest';
import { anotherComputer, computerNoun, fullFolderPathMessage, hostOsFromCapabilities, isFullFolderPath, thisComputer } from './host-os';

describe('host OS', () => {
  it('reads the OS from the engine and leaves an unreported one unknown', () => {
    expect(hostOsFromCapabilities('linux')).toBe('linux');
    expect(hostOsFromCapabilities('darwin')).toBe('darwin');
    expect(hostOsFromCapabilities('windows')).toBe('windows');
    expect(hostOsFromCapabilities(undefined)).toBeNull();
    expect(hostOsFromCapabilities('freebsd')).toBeNull();
  });

  it('accepts only full paths of the host OS, and either form when the OS is unknown', () => {
    expect(isFullFolderPath('/home/x/Setups', 'linux')).toBe(true);
    expect(isFullFolderPath('C:\\Users\\x', 'linux')).toBe(false);
    expect(isFullFolderPath('C:\\Users\\x', 'windows')).toBe(true);
    expect(isFullFolderPath('\\\\server\\share\\setups', 'windows')).toBe(true);
    expect(isFullFolderPath('//server/share/setups', 'windows')).toBe(true);
    expect(isFullFolderPath('\\\\server', 'windows')).toBe(false);
    expect(isFullFolderPath('/tmp/x', 'windows')).toBe(false);
    expect(isFullFolderPath('C:Users', 'windows')).toBe(false);
    expect(isFullFolderPath(' /home/x', 'linux')).toBe(false);
    expect(isFullFolderPath('/home/x', null)).toBe(true);
    expect(isFullFolderPath('C:\\x', null)).toBe(true);
    expect(isFullFolderPath('Documents', null)).toBe(false);
  });

  it('gives the person an example for their own OS', () => {
    expect(fullFolderPathMessage('linux')).toContain('/home/you/Setups');
    expect(fullFolderPathMessage('darwin')).toContain('/Users/you/Setups');
    expect(fullFolderPathMessage('windows')).toContain('C:\\Users\\you\\Setups');
    expect(fullFolderPathMessage(null)).toContain('drive letter');
  });

  it('words a computer as a PC on Windows and when the OS is unknown, and as a computer elsewhere', () => {
    expect([computerNoun('windows'), computerNoun(null)]).toEqual(['PC', 'PC']);
    expect([computerNoun('linux'), computerNoun('darwin')]).toEqual(['computer', 'computer']);
    expect([thisComputer(null), anotherComputer(null)]).toEqual(['this PC', 'another Windows PC']);
    expect([thisComputer('linux'), anotherComputer('darwin')]).toEqual(['this computer', 'another computer']);
  });
});
