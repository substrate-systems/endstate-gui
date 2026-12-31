import { describe, expect, it } from 'vitest';
import type { SaveChange, SaveEntry } from './saves-answer';
import { changeNote, dailyLine, entryNote, entryTitle, goingBack, keepsWhat, keptLines, notReadLines, onlyHereLine, stepLine, stepProblem, when } from './save-words';

const NOW = new Date('2031-05-20T12:00:00Z');
const change = (key: string): SaveChange => ({ key, name: key, change: 'new' });
const save = (more: Partial<SaveEntry>): SaveEntry => ({ id: 'a', kind: 'answer', changes: [], answers: [], current: true, canUndo: true, canGoBack: false, ...more });
const saved = (entry: SaveEntry | undefined, status = 'saved') => stepLine({ phase: 'saved', answer: { status, save: entry, notSaved: [] } });

describe('what a press on "Save them" did', () => {
  it('counts each change once, saved or accepted', () => {
    expect(saved(save({ changes: [change('a'), change('b')], answers: [change('a'), change('b'), change('c')] }))).toMatchObject({ text: 'Saved 3 changes', undo: { id: 'a' } });
    expect(saved(save({ changes: [change('a')], answers: [change('a')] }))?.text).toBe('Saved 1 change');
  });

  it('says "Kept" when the save had the changes already', () => {
    expect(saved(save({ answers: [change('a'), change('b')] }))?.text).toBe('Kept 2 changes');
  });

  it('offers no undo that the engine did not allow', () => expect(saved(save({ changes: [change('a')], canUndo: false }))?.undo).toBeUndefined());

  it.each(['unchanged', 'no_save', 'computer_unknown', 'something_new'])('says that nothing was saved for %s', (status) => {
    expect(saved(undefined, status)).toEqual({ text: 'Nothing was saved' });
  });

  it('names what failed', () => {
    expect(stepProblem({ phase: 'failed', what: 'save', problem: { message: 'A newer Endstate made the list.', remedy: 'Update Endstate, then try again.' } }, NOW))
      .toBe('Your changes were not saved: A newer Endstate made the list. Update Endstate, then try again.');
    expect(stepProblem({ phase: 'failed', what: 'save', problem: { message: 'The disk is full.' } }, NOW)).toBe('Your changes were not saved: The disk is full.');
    expect(stepProblem({ phase: 'failed', what: 'undo', problem: { message: 'There is a newer save.' } }, NOW)).toBe('Nothing was taken back: There is a newer save.');
    expect(stepProblem({ phase: 'failed', what: 'save', problem: { message: 'x', installer: { source: 'winget', name: 'Example Paint' } } }, NOW))
      .toBe('“Example Paint” is still being updated. A large app can take long. If Windows asks for your yes or its installer shows a window, answer it there.');
  });
});

describe('a file that is older than the save', () => {
  const line = (...history: Array<Partial<SaveEntry>>) => onlyHereLine({ unanswered: [], history: history.map((one) => save({ current: false, ...one })) }, NOW);
  const file = { kind: 'by_hand', file: 'D:/Setups/old.endstate', madeAt: '2030-12-20T09:00:00Z' };

  it('is named by its day, once a later save is the newest', () => {
    expect(line({ current: true }, file)).toBe('Only this computer has what changed since your file from 20 Dec 2030');
    expect(line({ current: true }, { ...file, madeAt: '2031-05-20T08:30:00Z' })).toMatch(/ since your file from \d\d:30 today$/);
    expect(line({ current: true }, { ...file, madeAt: undefined })).toBe('Only this computer has what changed since your last file');
    expect(line({ kind: 'update', undoneAt: '2031-05-20T08:30:00Z' }, { current: true }, file)).toMatch(/20 Dec 2030$/);
  });

  it('is there also when the history is too long to name it', () => {
    expect(line({ current: true }, { hasEarlier: true })).toBe('Only this computer has what changed since your last file');
  });

  it('is no matter without a file, with one that is as new, or with a newer one', () => {
    expect(line({ current: true }, {})).toBeNull();
    expect(line({ ...file, current: true }, file)).toBeNull();
    expect(line({ ...file, undoneAt: '2031-05-20T08:30:00Z' }, { current: true }, file)).toBeNull();
    expect(line({})).toBeNull();
    expect(line()).toBeNull();
    expect(onlyHereLine(undefined, NOW)).toBeNull();
  });
});

describe('the daily run', () => {
  it('has nothing to say when it runs once a day, or when nobody wants it', () => {
    expect(dailyLine(true, { registered: true, interval: 'daily' })).toBeNull();
    expect(dailyLine(false, { registered: false })).toBeNull();
    expect(dailyLine(true, undefined)).toBeNull();
  });

  it('says of the switch which copy it changes, and that a file of the person stays', () => {
    const daily = { registered: true, interval: 'daily' } as const;
    expect(keepsWhat({ on: true, daily }, 'file')).toBe('Once a day, in the copy on this computer. This file stays as it is');
    expect(keepsWhat({ on: true, daily }, 'settings', true)).toBe('Once a day, in the copy on this computer. Settings only when you save');
    expect(keepsWhat({ on: true, daily }, 'panel')).toBe('Once a day, in the copy on this computer. Settings only when you save');
    expect(keepsWhat({ on: true, daily }, 'panel', true)).toMatch(/\. New apps are added when you open this screen$/);
  });

  it.each([
    ['a daily run', true, { registered: true, interval: 'daily' }, true],
    ['a switch that is off', false, undefined, true],
    ['a switch that sets the daily run up', false, { registered: false }, true],
    ['the same with its reason', false, { registered: false, reason: 'NOT_REGISTERED' }, true],
    ['a state that nobody knows', null, undefined, true],
    ['a weekly run', true, { registered: true, interval: 'weekly' }, false],
    ['a weekly run and a switch that is off', false, { registered: true, interval: 'weekly' }, false],
    ['no daily run', true, { registered: false, reason: 'NOT_REGISTERED' }, false],
    ['an AppImage', false, { registered: false, reason: 'EPHEMERAL_EXECUTABLE' }, false],
    ['a run of another account', false, { registered: false, reason: 'OTHER_ACCOUNT' }, false],
    ['a run that nobody could find out', true, { reason: 'NOT_KNOWN' }, false],
  ] as const)('says "once a day" only when a daily run is there or can come: %s', (_, on, daily, says) => {
    for (const where of ['file', 'settings', 'panel'] as const) {
      expect(keepsWhat({ on, daily }, where)).toMatch(says ? /^Once a day, in the copy on this computer\. / : /^In the copy on this computer\. /);
    }
  });

  it('never says "once a day" for a weekly run', () => expect(dailyLine(true, { registered: true, interval: 'weekly' })?.text).toBe('It runs once a week'));

  it('says that the save still happens on this screen, and how to repair the run', () => {
    expect(dailyLine(true, { registered: false, reason: 'NO_USER_SESSION', remedy: 'Sign in to a desktop session.' }))
      .toEqual({ warn: true, text: 'The daily run is not set up. Endstate saves only when you open this screen. Sign in to a desktop session.' });
  });

  const STAYS = 'Endstate saves only when you open this screen.';
  it.each([
    ['NOT_REGISTERED', "Run 'endstate saves refresh'.", `There is no daily run on this computer. ${STAYS} Turn this off and on again to set it up.`],
    ['NOT_STARTED', "Run 'endstate schedule set --save-changes on'.", `Somebody turned the daily run off outside Endstate. ${STAYS} Turn this off and on again to start it.`],
    ['OLDER_PROGRAM', "Run 'endstate schedule set --save-changes on' with the newest Endstate.", `The daily run starts an older Endstate, or one that is gone. ${STAYS} Turn this off and on again to repair it.`],
    ['STATE_DIRECTORY_UNAVAILABLE', undefined, `The folder of the daily run is not here, for example because its drive is away. ${STAYS} Connect the drive, or turn this off and on again.`],
    ['OWNERSHIP_CONFLICT', 'The Task Scheduler has a task with that name. Rename or delete it there, then try again.', `Something else has the name of the daily run, and Endstate leaves it as it is. ${STAYS} The Task Scheduler has a task with that name. Rename or delete it there, then try again.`],
    ['OWNERSHIP_CONFLICT', undefined, `Something else has the name of the daily run, and Endstate leaves it as it is. ${STAYS}`],
    ['OTHER_ACCOUNT', undefined, `The daily run belongs to another account of this computer. ${STAYS} Turn it off there first, then turn this off and on again.`],
    ['ACCOUNT_UNKNOWN', undefined, `Windows cannot say now whose the daily run is, so Endstate leaves it as it is. ${STAYS} Try again when this computer reaches the network of its accounts.`],
    ['A_LATER_REASON', undefined, `The daily run is not set up. ${STAYS}`],
  ])('says why there is none for %s, and no command to type', (reason, remedy, text) => {
    expect(dailyLine(true, { registered: false, reason, remedy })).toEqual({ warn: true, text });
    expect(dailyLine(false, { registered: false, reason, remedy })).toBeNull();
  });

  it('says neither that there is one nor that there is none when nobody knows', () => {
    expect(dailyLine(true, { reason: 'NOT_KNOWN', remedy: 'Look again in a moment.' })).toEqual({ warn: false, text: 'Endstate could not find out whether there is a daily run. Open this again in a moment.' });
    expect(dailyLine(false, { reason: 'NOT_KNOWN' })).toBeNull();
  });

  it('says that a daily run stayed although the person turned it off', () => {
    expect(dailyLine(false, { registered: true, interval: 'daily', reason: 'OTHER_ACCOUNT' })?.text).toBe('Endstate could not change the daily run. It saves no changes while this is off.');
    expect(dailyLine(true, { registered: true, interval: 'daily', reason: 'OTHER_ACCOUNT' })).toBeNull();
  });

  it('says before the choice that an AppImage has no daily run', () => {
    expect(dailyLine(false, { registered: false, reason: 'EPHEMERAL_EXECUTABLE', remedy: 'Install the deb.' })).toEqual({ warn: false, text: 'As an AppImage, Endstate saves only when you open this screen' });
  });
});

describe('the copy of a save by hand', () => {
  it('names an app that waits, and never as a choice of the person', () => {
    const waits = (name: string, mayBe?: string): SaveChange => ({ key: name, name, change: 'may_be_left_out', reason: 'may_be_left_out', mayBe });
    const lines = (waiting: SaveChange[]) => keptLines({ saved: true, newest: true, waiting, startedOver: false });
    expect(lines([{ ...waits('Example Paint', 'Paint 3'), madeBy: 'Example Software' }, waits('Example Music', 'Music 2'), waits('Example Chat')])).toEqual([
      '“Example Paint” is not in this save for now, because it can be “Paint 3” from “Example Software”, which you left out. It comes back when Endstate can tell, or when you save this computer again.',
      '“Example Music” is not in this save for now, because it can be “Music 2”, which you left out. It comes back when Endstate can tell, or when you save this computer again.',
      '“Example Chat” is not in this save for now, because it can be a program that you left out. It comes back when Endstate can tell, or when you save this computer again.',
    ]);
    expect(lines(['a', 'b', 'c', 'd'].map((name) => waits(name)))).toEqual([
      '4 apps are not in this save for now, because each can be a program that you left out. They come back when Endstate can tell, or when you save this computer again.',
    ]);
  });

  it('says nothing when all is well', () => expect(keptLines({ saved: true, newest: true, waiting: [], startedOver: false })).toEqual([]));

  it('names what was not read, and never says that an earlier save has it when none does', () => {
    expect(keptLines({
      saved: true, newest: true, waiting: [], startedOver: false,
      notRead: { sources: [{ source: 'winget', status: 'failed' }], apps: 1, settings: [{ name: 'Example Notes', savedBefore: true }, { name: 'Example Paint', savedBefore: false }], notKept: ['Example Chat'] },
    })).toEqual([
      'Winget could not be read. 1 app from there is in the save as before.',
      'The settings of “Example Notes” could not be read. An earlier save still has them.',
      'The settings of “Example Paint” could not be read, and no earlier save has them.',
      '“Example Chat” is only in your file. Endstate can know it under another name, or you left it out before.',
    ]);
  });

  it('counts a long list of names', () => {
    expect(notReadLines({ sources: [], apps: 0, settings: [], notKept: ['a', 'b', 'c', 'd'] })).toEqual([
      '4 entries are only in your file. Endstate can know them under another name, or you left them out before.',
    ]);
  });

  it('says when a later save stays the one to compare with', () => {
    expect(keptLines({ saved: true, newest: false, waiting: [], startedOver: false })).toEqual(['Your file is saved. “Manage this computer” goes on with a later save.']);
  });

  it('says when the copy failed, and when a new list began', () => {
    expect(keptLines({ saved: false, newest: true, waiting: [], startedOver: true })).toEqual([
      'Your file is saved, but Endstate could not note it for “Manage this computer”.',
      'The list of older saves could not be read, so a new one begins here. No save was deleted.',
    ]);
  });
});

describe('the history', () => {
  // In the time zone of the machine, because a person reads the day of their own clock.
  const at = (day: number, hour: number) => new Date(2031, 4, day, hour, 5).toISOString();
  const now = new Date(2031, 4, 20, 12);

  it('says the day in words for today and yesterday', () => {
    expect([at(20, 9), at(19, 23), at(18, 9), new Date(2030, 4, 18, 9, 5).toISOString(), undefined].map((iso) => when(iso, now)))
      .toEqual(['Today, 09:05', 'Yesterday, 23:05', '18 May, 09:05', '18 May 2030, 09:05', 'Time not known']);
  });

  it.each<[Partial<SaveEntry>, string, string]>([
    [{ kind: 'by_hand', apps: 42 }, 'Saved this computer', 'Today, 09:05, 42 apps'],
    [{ kind: 'by_hand' }, 'Saved this computer', 'Today, 09:05'],
    [{ kind: 'automatic', apps: 42, changes: [change('a'), change('b')] }, 'Saved 2 changes', 'Today, 09:05, by itself'],
    [{ kind: 'automatic', changes: [change('a')], undoneAt: at(20, 10) }, 'Saved 1 change', 'Today, 09:05, by itself, undone'],
    [{ kind: 'update', changes: [change('a')] }, 'Updated 1 app', 'Today, 09:05'],
    [{ kind: 'answer', changes: [change('a')], answers: [change('a'), change('b')] }, 'Saved 1 change', 'Today, 09:05'],
    [{ kind: 'answer', answers: [change('a'), change('b')] }, 'Kept 2 changes', 'Today, 09:05'],
    [{ kind: 'something_new' }, 'Saved', 'Today, 09:05'],
  ])('names %j', (more, title, note) => {
    const one = save({ madeAt: at(20, 9), ...more });
    expect([entryTitle(one), entryNote(one, now)]).toEqual([title, note]);
  });

  it('says what became of an app', () => {
    const one = (more: Partial<SaveChange>) => ({ ...change('a'), ...more });
    expect(changeNote(one({ change: 'new', to: '1.4' }))).toBe('Added to your save, 1.4');
    expect(changeNote(one({ change: 'new' }))).toBe('Added to your save');
    expect(changeNote(one({ change: 'moved', from: '2.0', to: '2.1' }))).toBe('2.0 to 2.1');
    expect(changeNote(one({ change: 'moved', to: '2.1' }))).toBe('Another version');
    expect(changeNote(one({ change: 'moved' }))).toBe('From another source');
    expect(changeNote(one({ change: 'held', to: '2.1' }))).toBe('Stays on its version');
    expect(changeNote(one({ change: 'gone' }))).toBe('Taken out of your save');
    expect(changeNote(one({ change: 'may_be_left_out' }))).toBe('Waits, because it can be a program that you left out');
    expect(changeNote(one({ change: 'may_be_left_out', mayBe: 'Paint 3', madeBy: 'Example Software' }))).toBe('Waits, because it can be “Paint 3” from “Example Software”, which you left out');
    expect(changeNote(one({ change: 'something_new' }))).toBe('Changed');
    expect(changeNote(one({ change: 'new', to: '1.4' }), true)).toBe('Kept, 1.4');
  });

  it('sorts what going back would change, and leaves out the empty groups', () => {
    const one = (key: string, kind: string, more: Partial<SaveChange> = {}) => ({ ...change(key), change: kind, ...more });
    // An app that gets another version and its hold has two rows.
    const answer = {
      changes: [one('a', 'gone', { from: '1.0' }), one('b', 'new', { to: '3.0' }), one('c', 'moved', { from: '2.1', to: '2.0' }), one('c', 'held', { to: '2.0' }), one('d', 'not_held'), one('g', 'left_out'), one('e', 'moved'), one('f', 'something_new')],
      settings: ['Example Notes'],
    };
    expect(goingBack(answer).map(({ title, items }) => [title, items.map(({ name, note }) => [name, note].filter(Boolean).join(' '))])).toEqual([
      ['Leave your save', ['a']], ['Leave your save, as you left them out then', ['g']], ['Come back into your save', ['b 3.0']], ['Become another version', ['c 2.1 to 2.0']],
      ['Come from another source', ['e']], ['Stay on their version', ['c 2.0']], ['Do not stay on their version any more', ['d']], ['Change', ['f']],
      ['Settings become the ones of that save', ['Example Notes']],
    ]);
    expect(goingBack({ changes: [], settings: [] })).toEqual([]);
    expect(goingBack({ changes: [{ ...change('a'), change: 'may_be_left_out' }, { ...change('b'), change: 'may_be_left_out', mayBe: 'Paint 3' }], settings: [] })).toMatchObject([
      { title: 'Wait, because each can be a program that you left out', items: [{ name: 'a', note: undefined }, { name: 'b', note: 'Can be “Paint 3”, which you left out' }] },
    ]);
  });
});
