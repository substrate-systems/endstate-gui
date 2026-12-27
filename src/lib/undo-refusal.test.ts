import { describe, expect, it } from 'vitest';
import { engineRefusal, SET_UP_AGAIN, settingName, undoNotes, type FailedAnswer } from './undo-refusal';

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

describe('the next step of a setting that waits', () => {
  it.each([
    ['Log in to a desktop session. Then run the command again. To undo older restores without this one, run revert with --skip-pending.', 'Log in to a desktop session. Then run the command again.'],
    ['Endstate knows no step that makes this undo possible. To undo older restores without this one, run revert with --skip-pending.', 'Endstate knows no step that makes this undo possible.'],
    ['Look in /home/example/my--files first.', 'Look in /home/example/my--files first.'],
    ['Run revert with --skip-pending.', ''],
  ])('names no option of the command line: %s', (remediation, shown) => {
    expect(undoNotes([{ ...waiting(''), remediation }])).toEqual([['The desktop is not running.', shown].filter(Boolean).join(' ')]);
  });
});

describe('the next step after a refused undo', () => {
  const refused = (error: { code: string; message: string; remediation?: string; detail?: unknown }) => engineRefusal({
    success: false, envelope: { success: false, error }, error: { kind: 'unknown', message: 'No answer.' },
  } as unknown as FailedAnswer);

  it('is a step in this app when the engine has only a command', () => {
    const { message, nextStep } = refused({ code: 'ROLLBACK_FAILED', message: 'The snapshot of the configuration is gone.', remediation: "Re-apply the desired home.nix with 'endstate apply --enable-restore'." });
    expect([message, nextStep]).toEqual(['The snapshot of the configuration is gone.', SET_UP_AGAIN]);
  });

  it('is the advice of the engine without the option at its end', () => {
    expect(refused({ code: 'RESTORE_FAILED', message: 'An earlier restore did not finish.', remediation: 'Close the editor. Then undo again. A rollback without --enable-restore changes packages only.' }).nextStep)
      .toBe('Close the editor. Then undo again.');
    expect(refused({ code: 'RESTORE_FAILED', message: 'It stopped.', remediation: 'Close the editor.' }).nextStep).toBe('Close the editor.');
  });

  it('is none when the engine advises nothing', () => {
    expect(refused({ code: 'ROLLBACK_FAILED', message: 'It stopped.' }).nextStep).toBeNull();
    expect(refused({ code: 'ROLLBACK_FAILED', message: 'It cannot check this run. No changes were made; run endstate bootstrap, then undo again.' }).message).toBe('It cannot check this run.');
  });
});

describe('settingName', () => {
  it('names a setting in plain characters on one line', () => {
    expect(settingName('/home/user/.config/edi\n\u202Etor.json')).toBe('edi tor.json');
  });
});
