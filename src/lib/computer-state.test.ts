import { beforeEach, describe, expect, it } from 'vitest';
import { computerState, fileIsSaved, isAtWork, whileComputerChanges, whileWorkChanges } from './computer-state';

describe('the state of the computer', () => {
  // A look at something new forgets how the last command ended.
  beforeEach(() => whileComputerChanges('apply', ['--dry-run'], async () => undefined));

  it('changes when a command that can change it begins, and again when it ends', async () => {
    const before = computerState().changes;
    let during = computerState();
    await whileComputerChanges('revert', [], async () => { during = computerState(); });
    expect(during).toMatchObject({ changes: before + 1, underWay: 1 });
    expect(computerState().underWay).toBe(0);
    expect(computerState().changes).toBe(before + 2);
    expect(Date.parse(computerState().at!)).not.toBeNaN();
  });

  it('is at work while a save looks, and changes when its file is there', async () => {
    const before = computerState().changes;
    await whileComputerChanges('capture', [], async () => { expect(computerState()).toMatchObject({ underWay: 1, changing: 0, changes: before }); });
    expect(computerState()).toMatchObject({ underWay: 0, changes: before });
    fileIsSaved('/home/example/my-pc.endstate');
    expect(computerState().changes).toBe(before + 1);
  });

  it.each(['lock', 'unlock'])('is at work with %s, which changes nothing and forgets no saved file', async (command) => {
    fileIsSaved('/home/example/my-pc.endstate');
    const before = computerState();
    await whileComputerChanges(command, ['--from', 'a', '--out', 'b'], async () => {
      expect(computerState()).toMatchObject({ underWay: 1, changing: 0, changes: before.changes });
      expect(isAtWork()).toBe(true);
    });
    expect(computerState()).toMatchObject({ underWay: 0, changes: before.changes, saved: before.saved });
  });

  it.each([[['refresh', '--by-hand']], [['undo', '--id', 'a']], [['keep', '--from', 'a.endstate']]])('changes with saves %j, because the save is another one then', async (args) => {
    const before = computerState().changes;
    await whileComputerChanges('saves', args, async () => undefined);
    expect(computerState().changes).toBe(before + 2);
  });

  it('changes also when the command fails, because nobody knows how far it came', async () => {
    const before = computerState().changes;
    await expect(whileComputerChanges('apply', [], () => Promise.reject(new Error('stopped')))).rejects.toThrow('stopped');
    expect(computerState()).toMatchObject({ changes: before + 2, underWay: 0 });
  });

  it('keeps how the last command ended', async () => {
    const answer = (data: object) => ({ envelope: { success: true, data } });
    await whileComputerChanges('apply', [], async () => answer({ outcome: 'complete' }));
    expect(computerState().ended).toEqual({ command: 'apply', how: 'done' });
    await whileComputerChanges('revert', [], async () => answer({ outcome: 'partial' }));
    expect(computerState().ended).toEqual({ command: 'revert', how: 'part' });
    // The person looks at something new, and the end of before says nothing about that.
    await whileComputerChanges('apply', ['--dry-run'], async () => answer({ outcome: 'preview' }));
    expect(computerState().ended).toBeNull();
    await whileComputerChanges('apply', [], () => Promise.reject(new Error('stopped'))).catch(() => {});
    expect(computerState().ended).toEqual({ command: 'apply', how: 'unsaid' });
  });

  it('counts the work before and after a command, and the end is the one of the command', async () => {
    const before = computerState().changes;
    await whileWorkChanges('apply', async () => {
      expect(computerState()).toMatchObject({ underWay: 1, changes: before, ended: null });
      await whileComputerChanges('apply', [], async () => ({ envelope: { success: true, data: { outcome: 'partial' } } }));
      expect(computerState()).toMatchObject({ underWay: 1, changes: before + 2 });
    });
    expect(computerState()).toMatchObject({ underWay: 0, ended: { command: 'apply', how: 'part' } });

    // Something went wrong before the engine knew of it.
    await whileWorkChanges('apply', () => Promise.reject(new Error('no folder'))).catch(() => {});
    expect(computerState()).toMatchObject({ underWay: 0, changes: before + 2, ended: { command: 'apply', how: 'failed' } });
  });

  it('knows where the last save is until something else begins than the note about it', async () => {
    fileIsSaved('/home/example/my-pc.endstate');
    await whileComputerChanges('saves', ['keep', '--from', '/home/example/my-pc.endstate'], async () => ({ envelope: { success: false } }));
    expect(computerState()).toMatchObject({ saved: '/home/example/my-pc.endstate', ended: { command: 'saves', how: 'failed' } });
    await whileComputerChanges('saves', ['undo', '--id', 'a'], async () => undefined);
    expect(computerState().saved).toBeNull();
    fileIsSaved('/home/example/my-pc.endstate');
    await whileComputerChanges('apply', ['--dry-run'], async () => undefined);
    expect(computerState().saved).toBeNull();
  });

  it.each([['backup', ['push']], ['backup', ['pull']], ['backup', ['logout']], ['account', ['delete']]])('is at work during %s %j, and knows nothing new of this computer', async (command, args) => {
    const before = computerState();
    await expect(whileComputerChanges(command, args, async () => {
      expect(isAtWork()).toBe(true);
      throw new Error('stopped');
    })).rejects.toThrow('stopped');
    expect(isAtWork()).toBe(false);
    expect(computerState()).toEqual({ ...before, begun: before.begun + 1 });
  });

  it.each<[string, string[]]>([['scan', []], ['backup', ['list']], ['backup', ['status']], ['updates', []], ['verify', []], ['schedule', ['status']], ['apply', ['--dry-run']], ['install-updates', ['--from', 'x', '--dry-run']],
    // The automatic save adds to the newest save, and the look compares with the last one that the person answered.
    ['saves', ['list']], ['saves', ['refresh']], ['saves', ['undo', '--id', 'a', '--dry-run']]])(
    'stays the same for %s %j', async (command, args) => {
      const before = computerState();
      await whileComputerChanges(command, args, async () => undefined);
      expect(computerState()).toBe(before);
    },
  );
});
