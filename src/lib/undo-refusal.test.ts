import { describe, expect, it } from 'vitest';
import { settingName, undoNotes } from './undo-refusal';

const waiting = (targetPath: string) => ({ id: '', targetPath, type: 'revert', status: 'pending', reason: 'The desktop is not running.' });

describe('undoNotes', () => {
  it('quotes the settings, so that a name cannot read as part of the sentence', () => {
    expect(undoNotes([waiting('/home/user/.config/editor.json'), waiting('kconfig:kwinrc[Windows]AutoRaise')]))
      .toEqual(['“editor.json” and “AutoRaise”: The desktop is not running.']);
  });

  it('still says the cause of an entry without a name', () => {
    expect(undoNotes([waiting('')])).toEqual(['The desktop is not running.']);
  });
});

describe('settingName', () => {
  it('names a setting in plain characters on one line', () => {
    expect(settingName('/home/user/.config/edi\n\u202Etor.json')).toBe('edi tor.json');
  });
});
