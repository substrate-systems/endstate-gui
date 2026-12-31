import { describe, it, expect } from 'vitest';
import type { AppChange, OfferedUpdate, ScanAnswer, ScannedApp, UncheckedApp, UpdatesAnswer } from './manage-answer';
import { appKey } from './answer-shape';
import { whatIsKnown, type KeptSaves, type Known, type LookForUpdates, type Looked } from './manage-known';
import { changeSentence, cutOffLine, filterRows, groupRows, groupTitle, headingFor, installerLine, keepingSentence, momentOf, notLookedAtLine, notReadLine, restartLine, restartOnDoor, rowNote, spokenRow, updateSentence } from './manage-model';
import type { SaveChange } from './saves-answer';

const NOW = new Date('2031-05-20T12:00:00Z');
const SAVED_AT = '2031-05-04T09:00:00Z';

function app(ref: string, more: Partial<ScannedApp> = {}): ScannedApp {
  return { source: 'winget', ref, name: ref, version: '1.0', installed: more.change !== 'gone', manual: false, ...more };
}

function scan(apps: ScannedApp[], more: Partial<ScanAnswer> = {}): ScanAnswer {
  return {
    apps,
    changes: apps.some((row) => row.change) ? { savedAt: SAVED_AT, sameComputer: true } : undefined,
    sources: [{ source: 'winget', status: 'succeeded' }],
    ...more,
  };
}

const offer = (ref: string, more: Partial<OfferedUpdate> = {}): OfferedUpdate => ({ source: 'winget', ref, name: ref, version: '1.0', sent: {}, ...more });
const unanswered = (ref: string, reason: string): UncheckedApp => ({ source: 'winget', ref, name: ref, reason });

function found(more: Partial<UpdatesAnswer> = {}): LookForUpdates {
  return {
    phase: 'answered',
    answer: { checkedAt: '2031-05-20T11:59:30Z', updates: [], notChecked: [], sources: [{ source: 'winget', status: 'succeeded' }], odd: false, ...more },
  };
}

/** Restarts that are due, as the scan has them. */
const dueFor = (...refs: string[]): Partial<ScanAnswer> => ({ restartDue: refs.map((ref) => ({ source: 'winget', ref, name: ref, unsure: false })) });
const maybeFor = (...refs: string[]): Partial<ScanAnswer> => ({ restartDue: refs.map((ref) => ({ source: 'winget', ref, name: ref, unsure: true })) });

const LOOKING: LookForUpdates = { phase: 'looking' };

const know = (scanned: ScanAnswer, updates: LookForUpdates, more: Partial<Looked> = {}): Known =>
  whatIsKnown({ scan: scanned, updates, save: scanned.changes ? 'example.zip' : '', at: '2031-05-20T11:59:00Z', changedAt: null, linux: false, ...more });

const buildRows = (scanned: ScanAnswer, updates: LookForUpdates) => know(scanned, updates).rows;

const heading = (scanned: ScanAnswer, updates: LookForUpdates, more: { filter?: any; query?: string } = {}, looked: Partial<Looked> = {}) =>
  headingFor(know(scanned, updates, looked), { filter: more.filter ?? 'all', query: more.query ?? '', now: NOW });

describe('a word that every object has', () => {
  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty'])('is a source, an ID and a reason like any other: %s', (word) => {
    const answer = scan([app(word, { source: word, change: 'not_checked', reason: word }), app('Example.B', { change: 'new', inNewestSave: false })], { sources: [{ source: word, status: 'failed', reason: word }] });
    const look = found({ notChecked: [{ source: word, ref: word, name: word, reason: word }], sources: [{ source: word, status: 'failed', reason: word }] });
    const known = know(answer, look);
    const row = known.rows.find((one) => one.ref === word)!;
    const said = [changeSentence(row, known, NOW), updateSentence(row), keepingSentence(row, known), rowNote(row), notReadLine(known, NOW)?.sub, headingFor(known, { filter: 'all', query: '', now: NOW }).sub];
    expect(said.join(' ')).not.toMatch(/native code|\[object|function /);
  });
});

describe('one row for each app', () => {
  it('joins an update by source and reference, not by reference alone', () => {
    const rows = buildRows(
      scan([app('Example.Notes'), app('Example.Notes', { source: 'chocolatey' })], {
        sources: [{ source: 'winget', status: 'succeeded' }, { source: 'chocolatey', status: 'succeeded' }],
      }),
      found({
        updates: [offer('Example.Notes', { source: 'chocolatey', available: '2.0' })],
        sources: [{ source: 'winget', status: 'succeeded' }, { source: 'chocolatey', status: 'succeeded' }],
      }),
    );
    expect(Object.fromEntries(rows.map((row) => [row.source, row.update.kind]))).toEqual({ winget: 'none', chocolatey: 'available' });
  });

  it('gives an app that the scan does not have a row of its own', () => {
    const { rows, counts } = know(scan([app('Example.Notes', { change: 'same' })]), found({
      updates: [offer('Example.Late', { name: 'Late Notes', available: '2.0' })], notChecked: [unanswered('Example.Later', 'no_version')],
    }));
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.ref === 'Example.Late')).toMatchObject({ name: 'Late Notes', version: '1.0', installed: true, change: 'not_checked' });
    expect(counts).toMatchObject({ updates: 1, unchecked: 2, here: 3 });
  });

  it('believes the look for updates about an app that the scan called gone', () => {
    const known = know(scan([app('Example.Notes', { change: 'gone', maker: 'Example Press', version: undefined, saved: { version: '0.9' } })]), found({
      updates: [offer('Example.Notes', { available: '2.0' })],
    }));
    const [row] = known.rows;
    expect(row).toMatchObject({ installed: true, version: '1.0', maker: 'Example Press', change: 'not_checked' });
    expect(changeSentence(row, known, NOW)).toBe('Not checked against your save: Endstate found the app only when it looked for updates.');
    expect(updateSentence(row)).toBe('Version 2.0 is out');
    expect(known.counts).toMatchObject({ all: 1, here: 1, updates: 1, changed: 0, unchecked: 1 });
  });

  it('keeps a key for each row when two rows name the same app', () => {
    const rows = buildRows(scan([app('Example.Notes'), app('Example.Notes')]), LOOKING);
    expect(new Set(rows.map((row) => row.key)).size).toBe(2);
  });

  it.each<[string, Partial<ScannedApp>, LookForUpdates, string]>([
    ['its source answered', {}, found(), 'none'],
    ['the look still runs', {}, LOOKING, 'looking'],
    ['the look gave no answer', {}, { phase: 'failed', message: 'x' }, 'not_checked'],
    ['the engine cannot look', {}, { phase: 'unsupported' }, 'not_checked'],
    ['it is gone', { change: 'gone' }, found(), 'gone'],
    ['a person updates it by hand', { source: 'uninstall_list', manual: true }, found(), 'by_hand'],
    ['its source failed', {}, found({ sources: [{ source: 'winget', status: 'failed', reason: 'timed_out' }] }), 'not_checked'],
    ['nobody asks its source', { source: 'msstore' }, found({ sources: [{ source: 'msstore', status: 'not_checked' }] }), 'not_checked'],
    ['the status of its source is new', {}, found({ sources: [{ source: 'winget', status: 'something_new' }] }), 'not_checked'],
    ['no source answers for it', { source: 'uninstall_list' }, found(), 'not_checked'],
    ['it comes with Endstate', { source: 'nix' }, found({ sources: [{ source: 'nix', status: 'with_endstate' }] }), 'with_endstate'],
    ['it has no certain answer', {}, found({ notChecked: [unanswered('Example.Notes', 'no_version')] }), 'not_checked'],
    ['nobody knows whether it is there', { installed: undefined }, found(), 'not_checked'],
    ['Endstate works with it', { neededByEndstate: true }, found({ updates: [offer('Example.Notes')] }), 'needed'],
  ])('knows what is known about updates when %s', (_name, more, look, kind) => {
    expect(buildRows(scan([app('Example.Notes', more)]), look)[0].update.kind).toBe(kind);
  });
});

describe('the numbers', () => {
  const answer = scan([
    app('Example.A', { change: 'same' }), app('Example.B', { change: 'moved', direction: 'newer' }),
    app('Example.C', { change: 'new' }), app('Example.D', { change: 'gone', version: undefined }),
    app('Example.E', { change: 'left_out' }), app('Example.F', { change: 'not_checked', reason: 'no_version' }),
    app('Example.G', { change: 'same', manual: true, source: 'uninstall_list' }),
  ]);
  const known = know(answer, found({
    updates: [offer('Example.A', { available: '2.0' }), offer('Example.B'), offer('Example.E', { available: '2.0', held: true })],
    notChecked: [unanswered('Example.F', 'no_version')],
  }));
  const { rows, counts } = known;

  it('counts what was compared, what was not, and what has an update', () => {
    expect(counts).toEqual({ all: 7, here: 6, updates: 2, restart: 0, cannotStart: 0, held: 1, byHand: 1, changed: 3, same: 2, none: 1, unchecked: 1 });
  });

  it('adds up to all apps, as compared with the save and as groups of the list', () => {
    const { all, changed, same } = counts;
    expect(changed + same + rows.filter((row) => row.change === 'left_out' || row.change === 'not_checked').length).toBe(all);
    const groups = groupRows(known, 'all');
    expect(groups.map((group) => [group.title, group.rows.length])).toEqual([
      ['Can be updated', 2], ['Other changes', 2], ['Other apps', 2], ['You update these by hand', 1],
    ]);
    expect(groups.reduce((sum, group) => sum + group.rows.length, 0)).toBe(all);
  });

  it('shows in a group exactly what its number counts', () => {
    expect(filterRows(rows, 'updates', '')).toHaveLength(counts.updates);
    expect(filterRows(rows, 'changed', '')).toHaveLength(counts.changed);
    expect(filterRows(rows, 'by_hand', '')).toHaveLength(counts.byHand);
  });

  it('counts an app once when neither its updates nor its change is known', () => {
    const answer = scan([
      app('Example.A', { change: 'not_checked', reason: 'no_version' }),
      app('Example.B', { change: 'same' }),
      app('Example.C', { change: 'not_checked', reason: 'no_version' }),
    ]);
    const look = found({ notChecked: ['Example.A', 'Example.B'].map((ref) => unanswered(ref, 'no_version')) });
    const { rows, counts } = know(answer, look);
    expect(counts.unchecked).toBe(3);
    expect(filterRows(rows, 'unchecked', '')).toHaveLength(3);
    expect(heading(answer, look, { filter: 'unchecked' }).sub).toBe('3 apps not fully checked. Click an app to see why');
  });

  it('never counts an app that a person updates by hand as an update or as not checked', () => {
    expect(know(scan([app('Example.G', { manual: true, source: 'other' })]), { phase: 'failed', message: 'x' }).counts).toMatchObject({ updates: 0, unchecked: 0, byHand: 1 });
  });

  it('finds an app by its name or its maker', () => {
    const some = buildRows(scan([app('Example.A', { name: 'Blue Notes', maker: 'Paper House' }), app('Example.B', { name: 'Red Mixer' })]), LOOKING);
    expect(filterRows(some, 'all', ' blue ').map((row) => row.name)).toEqual(['Blue Notes']);
    expect(filterRows(some, 'all', 'paper').map((row) => row.name)).toEqual(['Blue Notes']);
    expect(filterRows(some, 'all', 'green')).toEqual([]);
  });

  it('names a group "Changed" and "Apps" when it holds all of them', () => {
    expect(groupRows(know(scan([app('Example.B', { change: 'new' })]), found()), 'all').map((group) => group.title)).toEqual(['Changed']);
    expect(groupRows(know(scan([app('Example.A')]), found()), 'all').map((group) => group.title)).toEqual(['Apps']);
  });
});

describe('the line about an installer that runs for long', () => {
  it.each([
    ['winget', true], ['msstore', true], ['chocolatey', true],
    // Nothing of these opens a window that waits for a person.
    ['flatpak', false], ['nix', false], ['a-later-source', false], [undefined, false],
  ])('of %s names the windows of the system and of the installer: %s', (source, named) => {
    for (const verb of ['is', 'was'] as const) {
      expect(installerLine({ source, name: 'Paint' }, NOW, verb)).toBe(
        `“Paint” ${verb} still being updated. A large app can take long.${named ? ' If Windows asks for your yes or its installer shows a window, answer it there.' : ''}`,
      );
    }
  });
});

describe('the heading', () => {
  const same = app('Example.A', { change: 'same' });
  const update = offer('Example.A', { available: '2.0' });

  it('says that the look for updates runs, and that the apps can be used', () => {
    expect(heading(scan([same]), LOOKING)).toMatchObject({ title: 'Checking for updates', sub: 'You can already click any app' });
    const waiting = { app: { source: same.source, ref: same.ref }, since: '2031-05-20T08:02:00Z' };
    expect(heading(scan([same]), { phase: 'looking', waiting })).toMatchObject({ title: 'Waiting for another run of Endstate' });
    expect(heading(scan([same]), { phase: 'looking', waiting }).sub).toMatch(new RegExp(`^Waiting for the update of “${same.name}”, running since \\d\\d:02$`));
    // The apps of the look do not have it, and the engine names only its ref.
    expect(heading(scan([same]), { phase: 'looking', waiting: { app: { source: 'winget', ref: 'Example.Other' } } }).sub).toBe('Waiting for the update of “Example.Other”');
  });

  it('manage-waiting: says that the page goes on by itself when nobody names the other run', () => {
    expect(heading(scan([same]), { phase: 'looking', waiting: {} })).toEqual({ title: 'Waiting for another run of Endstate', sub: 'This screen goes on by itself when it is finished' });
  });

  it('counts the updates, one and more', () => {
    expect(heading(scan([same]), found({ updates: [update] })).title).toBe('1 app can be updated');
    expect(heading(scan([same, app('Example.B', { change: 'same' })]), found({ updates: [update, { ...update, ref: 'Example.B' }] })).title)
      .toBe('2 apps can be updated');
  });

  it('says that everything is up to date only when each app has an answer', () => {
    expect(heading(scan([same]), found()).title).toBe('Everything is up to date');
  });

  it.each<[string, ScanAnswer, LookForUpdates, Partial<Looked>?]>([
    ['a source failed', scan([same]), found({ sources: [{ source: 'winget', status: 'succeeded' }, { source: 'chocolatey', status: 'failed' }] })],
    ['an app has no answer', scan([same]), found({ notChecked: [unanswered('Example.A', 'not_offered')] })],
    ['the scan did not read a source', scan([same], { sources: [{ source: 'winget', status: 'succeeded' }, { source: 'uninstall_list', status: 'not_checked' }] }), found()],
    ['the scan read no source', scan([same], { sources: [] }), found()],
    ['other packages of the system were not checked', scan([same], { systemPackages: 12 }), found()],
    ['nobody could count the other packages', scan([same]), found(), { linux: true }],
    ['the engine could not check an app that Endstate works with', scan([same, app('Y', { neededByEndstate: true, change: 'same' })]), found({ notChecked: [{ source: 'winget', ref: 'Y', name: 'Y', reason: 'no_version' }] })],
    ['nobody asks the source of an app that Endstate works with', scan([same, app('Y', { source: 'msstore', neededByEndstate: true, change: 'same' })]), found({ sources: [{ source: 'winget', status: 'succeeded' }, { source: 'msstore', status: 'not_checked' }] })],
    ['an app that is gone has no answer', scan([same, app('Y', { change: 'gone', installed: false })]), found({ notChecked: [unanswered('Y', 'no_version')] })],
    ['the engine counted another number of updates', scan([same]), found({ odd: true })],
    ['all apps come with Endstate', scan([app('X', { source: 'nix', change: 'same' })]), found({ sources: [{ source: 'nix', status: 'with_endstate' }] })],
    ['the look is older than the save', scan([same], { changes: { savedAt: '2031-05-20T11:59:10Z', sameComputer: true } }), found()],
    ['nobody asked a source', scan([app('X', { source: 'msstore', change: 'same' })]), found({ sources: [{ source: 'msstore', status: 'not_checked' }] })],
    ['a person updates an app by hand', scan([app('X', { source: 'other', manual: true, change: 'same' })]), found()],
  ])('does not say that everything is up to date when %s', (_name, answer, look, looked = {}) => {
    expect(heading(answer, look, {}, looked).title).toBe('No updates found');
  });

  it('says that there is nothing to update when the only updates are of apps that stay as they are', () => {
    expect(heading(scan([same]), found({ updates: [{ ...update, held: true }] })).title).toBe('Nothing to update');
  });

  it('never says that there is no update when there is one that nobody can start or that waits for a restart', () => {
    const title = (more: Partial<OfferedUpdate>, waits: Partial<ScanAnswer> = {}, filter = 'all') => heading({ ...scan([same]), ...waits }, found({ updates: [{ ...update, ...more }] }), { filter }).title;
    for (const filter of ['all', 'updates']) {
      expect(title({ available: undefined, reason: 'new_version_unknown' }, {}, filter)).toBe('1 app cannot be updated now');
      // Nobody can update the app before the restart, whichever version its source has.
      for (const more of [{ available: '2.0' }, { available: '3.0' }, { available: '3.0', reason: 'something_new' }, { available: '3.0', held: true }, { available: undefined }]) {
        expect(title(more, dueFor('Example.A'), filter)).toBe('Restart the computer to finish 1 update');
      }
      // The restart can be over, so the update can start.
      expect(title({ available: '3.0' }, maybeFor('Example.A'), filter)).toBe('1 app can be updated');
    }
  });

  it('keeps a restart that is due when the look offers nothing, or could not say anything', () => {
    const due = 'Restart the computer to finish 1 update';
    const waits = (rows: ScannedApp[] = [same]) => ({ ...scan(rows), ...dueFor('Example.A') });
    expect(heading(waits(), found())).toEqual({ title: due, sub: 'No changes found since 4 May' });
    expect(heading(waits(), { phase: 'failed', message: 'x' }).title).toBe(due);
    expect(heading(waits(), { phase: 'unsupported' }).title).toBe(due);
    for (const more of [{ change: 'gone' as const, version: undefined }, { installed: undefined }]) expect(heading(waits([app('Example.A', more)]), found()).title).toBe(due);
    // An app that is in neither answer stands there with its name.
    const known = know(waits([app('Example.B', { change: 'same' })]), found());
    expect(known.rows.map(({ name, update }) => [name, update.kind])).toEqual([['Example.A', 'restart'], ['Example.B', 'none']]);
  });

  it('counts only the apps on the computer when nobody looked for updates', () => {
    const answer = scan([same, app('Example.D', { change: 'gone' })]);
    expect(heading(answer, { phase: 'failed', message: 'x' }).title).toBe('1 app on this computer');
    expect(heading(answer, { phase: 'unsupported' }).title).toBe('1 app on this computer');
    expect(heading(scan([]), found()).title).toBe('No apps found');
  });

  it('counts the changes and leads to them', () => {
    const answer = scan([app('Example.A', { change: 'new' }), app('Example.D', { change: 'gone' })]);
    expect(heading(answer, found())).toMatchObject({ sub: '2 changes since 4 May', action: 'see_changes' });
    expect(heading(scan([app('Example.A', { change: 'new' })]), found()).sub).toBe('1 change since 4 May');
  });

  it('says that nothing changed only for what was compared', () => {
    const unknown = app('Example.F', { change: 'not_checked', reason: 'no_version' });
    expect(heading(scan([same]), found()).sub).toBe('Nothing changed since 4 May');
    expect(heading(scan([same, unknown]), found()).sub).toBe('No changes found since 4 May');
    expect(heading(scan([same], { sources: [{ source: 'winget', status: 'failed' }] }), found()).sub).toBe('No changes found since 4 May');
    expect(heading(scan([same]), found(), {}, { changedAt: '2031-05-20T11:59:20Z' }).sub).toBe('No changes found since 4 May');
  });

  it.each([
    ['other_computer', 'Your save is from another computer, so changes are not shown'],
    ['older_save', 'Your save is from an older Endstate. Save again to see changes'],
    ['source_failed', 'Your apps were not checked against your save'],
  ])('says why nothing was compared: %s', (reason, sub) => {
    const answer = scan([app('Example.F', { change: 'not_checked', reason })]);
    answer.changes!.sameComputer = reason === 'source_failed';
    const result = heading(answer, found());
    expect(result.sub).toBe(sub);
    expect(result.action).toBe(reason === 'source_failed' ? undefined : 'save');
    expect(result.sub).not.toMatch(/nothing changed/i);
  });

  it('speaks of missing apps, not of changes, when the save is from another computer', () => {
    const answer = scan([app('Example.D', { change: 'gone' }), app('Example.F', { change: 'not_checked', reason: 'other_computer' })]);
    answer.changes!.sameComputer = false;
    expect(heading(answer, found())).toMatchObject({
      sub: 'Your save is from another computer. 1 of its apps is not here', action: 'save',
    });
  });

  it('never takes a save that cannot be read for no save', () => {
    const unreadable = { save: 'example.zip', saveError: 'The file is damaged.' };
    const answer = scan([app('Example.A')]);
    for (const look of [found(), LOOKING]) {
      for (const filter of ['all', 'changed']) {
        expect(heading(answer, look, { filter }, unreadable)).toMatchObject({ sub: 'Your save can’t be read, so changes are not shown. The file is damaged.', warns: true, action: 'save' });
      }
    }
  });

  it('manage-no-save: says what a save would add to a person without one', () => {
    expect(heading(scan([app('Example.A')]), found()).sub).toBe('Click any app to manage it. Save this computer, and you also see what changes');
    expect(heading(scan([app('Example.A')]), LOOKING).sub).toBe('You can already click any app');
  });

  it('says below the title what a group is', () => {
    const answer = scan([app('Example.A', { change: 'new' }), same]);
    expect(heading(answer, found(), { filter: 'changed' })).toEqual({
      title: 'Everything is up to date', sub: 'This is different from your save of 4 May',
    });
    expect(heading(answer, found(), { filter: 'same' })).toEqual({ title: 'Everything is up to date', sub: '1 app as you saved it' });
    expect(heading(answer, found({ updates: [update] }), { filter: 'updates' })).toEqual({ title: '1 app can be updated', sub: 'A new version is out' });
  });

  it.each<[string, any, LookForUpdates, string]>([
    ['updates', 'updates', found(), 'No updates found'],
    ['updates that nobody looked for yet', 'updates', LOOKING, 'Endstate still looks for updates'],
    ['updates that nobody could look for', 'updates', { phase: 'failed', message: 'x' }, 'Updates were not checked'],
    ['changes', 'changed', found(), 'Nothing changed since 4 May'],
    ['apps by hand', 'by_hand', found(), 'No app that you update by hand'],
  ])('says so when a group is empty: %s', (_name, filter, look, sub) => {
    expect(heading(scan([same]), look, { filter })).toMatchObject({ sub, action: 'show_all' });
  });

  it('answers a search', () => {
    const answer = scan([same, app('Example.B', { change: 'same' })]);
    expect(heading(answer, found(), { query: 'example' })).toEqual({ title: 'Everything is up to date', sub: '2 apps found: Example.A, Example.B' });
    expect(heading(answer, found(), { query: 'zebra' })).toMatchObject({ sub: 'No app here is called “zebra”' });
    expect(heading(answer, found(), { query: 'zebra', filter: 'same' })).toMatchObject({
      sub: 'No app in this group is called “zebra”', action: 'show_all',
    });
  });

  it('names the year of a save from another year, and the hour of one from today', () => {
    const old = scan([app('Example.A', { change: 'new' })]);
    old.changes!.savedAt = '2029-02-03T09:00:00Z';
    expect(heading(old, found()).sub).toBe('1 change since 3 Feb 2029');
    old.changes!.savedAt = NOW.toISOString();
    expect(heading(old, found()).sub).toMatch(/^1 change since \d\d:\d\d today$/);
  });
});

describe('what was not read', () => {
  it('says nothing when each source answered or is not there', () => {
    const answer = scan([app('Example.A')], { sources: [{ source: 'winget', status: 'succeeded' }, { source: 'chocolatey', status: 'not_available' }] });
    expect(notReadLine(know(answer, found()), NOW)).toBeNull();
  });

  it('names each source that failed, and why', () => {
    const answer = scan([app('Example.A')], { sources: [{ source: 'chocolatey', status: 'failed', reason: 'unreadable' }] });
    expect(notReadLine(know(answer, LOOKING), NOW)).toEqual({ sub: 'Not read: Chocolatey (gave an answer that Endstate cannot read)', warns: true, action: 'look' });
    expect(notReadLine(know(scan([app('Example.A')]), found({
      sources: [{ source: 'winget', status: 'failed', reason: 'unreachable' }, { source: 'flatpak', status: 'failed', reason: 'something_new' }],
    })), NOW)!.sub).toBe('Not checked for updates: Winget (could not reach its server), Flatpak');
  });

  it('gives the message of the engine when the look for updates failed', () => {
    expect(notReadLine(know(scan([app('Example.A')]), { phase: 'failed', message: 'Something is wrong.' }), NOW)).toEqual({ sub: 'Updates were not checked: Something is wrong', warns: true, action: 'look' });
    expect(notReadLine(know(scan([app('Example.A')]), { phase: 'unsupported' }), NOW)!.sub).toBe('Updates were not checked: this version of Endstate cannot look for them. Update Endstate and try again.');
  });
});

describe('what nobody looks at', () => {
  it('says nothing when each source of an app was asked', () => {
    const answer = scan([app('Example.A')]);
    const look = found({ sources: [{ source: 'winget', status: 'succeeded' }, { source: 'msstore', status: 'not_checked' }] });
    expect(notLookedAtLine(know(answer, look))).toBeNull();
  });

  it('names a source that nobody asks in the group of its apps, and counts the system packages', () => {
    const answer = scan([app('Example.A', { source: 'dnf' })], { sources: [{ source: 'dnf', status: 'succeeded' }], systemPackages: 12 });
    const look = found({ sources: [{ source: 'dnf', status: 'not_checked' }] });
    expect(heading(answer, look, { filter: 'unchecked' }).sub).toBe('1 app not checked for updates. Endstate does not look for updates from dnf');
    expect(notLookedAtLine(know(answer, look))).toBe('12 other packages of your system are not checked.');
  });

  it('names a source that the scan left out', () => {
    const answer = scan([app('Example.A')], { sources: [{ source: 'uninstall_list', status: 'not_checked' }], systemPackages: 0 });
    expect(notLookedAtLine(know(answer, LOOKING))).toBe('Endstate did not read apps with their own installer.');
  });
});

describe('the words of one app', () => {
  const row = (more: Partial<ScannedApp>, look: LookForUpdates = found()) => buildRows(scan([app('Example.A', more)]), look)[0];
  const say = (more: Partial<ScannedApp>) => changeSentence(row(more), { savedAt: SAVED_AT }, NOW);

  it.each<[Partial<ScannedApp>, string]>([
    [{ change: 'moved', direction: 'newer', version: '2.5.0', saved: { version: '2.4.1' } }, 'Newer than on 4 May: it was 2.4.1 in your save and is 2.5.0 now.'],
    [{ change: 'moved', direction: 'older', version: '2.0', saved: { version: '2.4.1' } }, 'Older than on 4 May: it was 2.4.1 in your save and is 2.0 now.'],
    [{ change: 'moved', version: '2.0. Everything is up to date', saved: { version: '1.9 beta' } }, 'Another version than on 4 May: it was “1.9 beta” in your save and is “2.0. Everything is up to date” now.'],
    [{ change: 'moved', version: 'spring', saved: { version: 'autumn' } }, 'Another version than on 4 May: it was autumn in your save and is spring now.'],
    [{ change: 'new' }, 'New since your save of 4 May.'],
    [{ change: 'gone', version: undefined, saved: { version: '3.1' } }, 'Gone. Version 3.1 is in your save of 4 May.'],
    [{ change: 'gone', version: undefined }, 'Gone. It is in your save of 4 May.'],
    [{ change: 'same' }, 'The same as in your save of 4 May.'],
    [{ change: 'left_out' }, 'Not in your save. You left it out.'],
    [{ change: 'not_checked', reason: 'no_version' }, 'Not checked against your save: one of the two versions is not known.'],
    [{ change: 'not_checked', reason: 'other_source' }, 'Not checked against your save: the app now comes from another place.'],
    [{ change: 'not_checked', reason: 'something_new' }, 'Not checked against your save.'],
  ])('%j', (more, sentence) => {
    expect(say(more)).toBe(sentence);
  });

  it('says nothing about changes without a save', () => {
    expect(changeSentence(row({}), {}, NOW)).toBeNull();
  });

  it('never calls an app up to date because it has no row', () => {
    expect(updateSentence(row({}))).toBe('No update found');
  });

  it('names the version of an update only when the engine does', () => {
    const update = offer('Example.A');
    expect(updateSentence(row({}, found({ updates: [{ ...update, available: '2.0' }] })))).toBe('Version 2.0 is out');
    expect(updateSentence(row({}, found({ updates: [update] })))).toBe('A new version is out');
    expect(updateSentence(row({}, found({ updates: [{ ...update, available: '2.0', held: true }] })))).toBe('Stays on 1.0. Version 2.0 is out.');
  });

  it.each<[Partial<ScannedApp>, LookForUpdates, string]>([
    [{}, LOOKING, 'Checking'],
    [{ source: 'msstore' }, found({ sources: [{ source: 'msstore', status: 'not_checked' }] }), 'Not checked for updates: Endstate does not look at the Microsoft Store'],
    [{}, found({ sources: [{ source: 'winget', status: 'failed', reason: 'timed_out' }] }), 'Not checked for updates: Winget did not answer in two minutes'],
    [{}, found({ notChecked: [unanswered('Example.A', 'no_version')] }), 'Not checked for updates: the installed version is not known'],
    [{}, found({ notChecked: [unanswered('Example.A', 'not_offered')] }), 'Not checked for updates: Winget does not have this app in its list'],
    [{}, found({ notChecked: [unanswered('Example.A', 'updates_itself')] }), 'Not checked for updates: the app updates itself'],
    [{ source: 'uninstall_list' }, found(), 'Not checked for updates: no package manager knows this app'],
    [{ source: 'other', manual: true }, found(), 'It comes straight from its maker, so Endstate can’t update it for you. Its settings are saved like any other app’s.'],
    [{ source: 'nix' }, found({ sources: [{ source: 'nix', status: 'with_endstate' }] }), 'Updates come with Endstate'],
    [{}, { phase: 'failed', message: 'x' }, 'Not checked for updates'],
  ])('says what is known about updates: %j', (more, look, sentence) => {
    expect(updateSentence(row(more, look))).toBe(sentence);
  });

  it('says why nobody can start an update, also for a word that it does not know', () => {
    const blocked = (reason: string) => row({ change: 'new' }, found({ updates: [offer('Example.A', { reason })] }));
    expect(rowNote(blocked('new_version_unknown'))).toBe("Endstate couldn't read the new version");
    expect(updateSentence(blocked('new_version_unknown'))).toBe("A new version is out. Endstate couldn't read the new version.");
    expect(spokenRow(blocked('new_version_unknown'))).toBe("Example.A, Endstate couldn't read the new version, new");
    expect(rowNote(blocked('something_new'))).toBe('Endstate cannot install its new version now');
    // The person asked to keep it on its version, so it is no update that is left out.
    expect(rowNote(row({}, found({ updates: [offer('Example.A', { reason: 'new_version_unknown', held: true })] })))).toBe('Stays on 1.0');
  });

  it('has a group of its own for an update that waits, after the ones that can start', () => {
    const names = ['A', 'B', 'C'];
    const known = know({ ...scan(names.map((name) => app(name, { change: 'moved' }))), ...dueFor('B') }, found({ updates: [offer('A', { reason: 'new_version_unknown' }), offer('B', { available: '2.0' }), offer('C')] }));
    expect(known.rows.map((row) => row.name)).toEqual(['C', 'B', 'A']);
    expect(groupRows(known, 'all').map((group) => [group.title, group.rows.length])).toEqual([['Can be updated', 1], ['Need a restart', 1], ['Cannot be updated now', 1]]);
  });

  it('only shows a newer version of an app that waits for a restart', () => {
    const known = know({ ...scan([app('A', { change: 'same' }), app('B', { change: 'same' }), app('C', { change: 'same' })]), ...dueFor('A', 'B') }, found({ updates: [offer('A', { available: '3.0' }), offer('C', { available: '2.0' })] }));
    const [offered, waits] = known.rows.filter((row) => row.restart);
    expect(headingFor(known, { filter: 'all', query: '', now: NOW })).toMatchObject({ title: '1 app can be updated', sub: 'Restart the computer to finish 2 updates' });
    expect([offered, waits].map(rowNote)).toEqual(['Needs a restart', 'Needs a restart']);
    expect(spokenRow(offered)).toBe('A, needs a restart');
    expect([offered, waits].map(updateSentence)).toEqual(['Version 3.0 waits for a restart of the computer', 'An update waits for a restart of the computer']);
    expect(groupRows(known, 'all').map(groupTitle)).toEqual(['Can be updated, 1', 'Need a restart, 2']);
    expect(groupRows(known, 'restart', filterRows(known.rows, 'restart', '')).map(groupTitle)).toEqual(['Need a restart, 2']);
  });

  it('home-waiting: says a restart in a few words on the door, and nothing without one', () => {
    const known = know({ ...scan([app('A', { change: 'same' }), app('B', { change: 'same' })]), ...dueFor('A', 'B') }, found());
    expect(restartOnDoor(known)).toBe('Restart to finish 2 updates');
    expect(restartOnDoor(know(scan([app('A', { change: 'same' })]), found()))).toBeNull();
  });

  it('says that a restart may be needed when the engine cannot tell whether it is over', () => {
    const known = know({ ...scan([app('A', { change: 'same' }), app('B', { change: 'same' })]), ...maybeFor('A', 'B') }, found({ updates: [offer('A', { available: '3.0' })] }));
    const [offered, other] = known.rows;
    expect(headingFor(known, { filter: 'all', query: '', now: NOW })).toMatchObject({ title: '1 app can be updated', sub: 'A restart may still be needed' });
    expect(restartLine(known)).toBe('A restart may still be needed');
    expect(restartOnDoor(known)).toBe('A restart may still be needed');
    expect([offered, other].map(rowNote)).toEqual(['New version, may need a restart', 'May need a restart']);
    expect(spokenRow(offered)).toBe('A, can be updated, may need a restart');
    expect(updateSentence(offered)).toBe('Version 3.0 is out. A restart may still be needed.');
    expect(updateSentence(other)).toBe('No update found. A restart may still be needed.');
    expect(groupRows(known, 'restart', filterRows(known.rows, 'restart', '')).map(groupTitle)).toEqual(['May need a restart, 2']);
  });

  it('says on Windows which button finishes the updates, for the apps that wait', () => {
    const at = (windows: boolean, waits = dueFor('A')) => headingFor(know({ ...scan([app('A', { change: 'same' })]), ...waits }, found()), { filter: 'restart', query: '', now: NOW, windows });
    expect(at(true)).toMatchObject({ title: 'Restart the computer to finish 1 update', sub: 'Choose Restart, not Shut down' });
    expect(at(false).sub).not.toContain('Shut down');
    expect(at(true, {}).sub).toBe('No app waits for a restart');
  });

  it('names an update that was cut off, and says nothing of the reason', () => {
    const interrupted = { source: 'winget', ref: 'A', name: 'App A', since: '2031-05-19T09:00:00Z' };
    expect(know({ ...scan([]), interrupted }, found()).cutOff).toEqual(interrupted);
    expect(cutOffLine(interrupted)).toBe('The update of App A was interrupted. Check that the app works');
  });

  it('counts an app with two rows once, in each number', () => {
    const twice = [app('A', { change: 'moved' }), app('A', { change: 'moved', version: '0.9' })];
    const known = know(scan([...twice, app('B', { change: 'same' })]), found({ updates: [offer('A')] }));
    expect(known.counts).toMatchObject({ all: 2, here: 2, updates: 1, changed: 1, same: 1 });
    expect(headingFor(known, { filter: 'all', query: '', now: NOW })).toMatchObject({ title: '1 app can be updated', sub: expect.stringMatching(/^1 change since/) });
    expect(headingFor(known, { filter: 'all', query: 'a', now: NOW }).sub).toBe('1 app found: A');
    expect(groupRows(known, 'all').map(groupTitle)).toEqual(['Can be updated, 1', 'Other apps, 1']);
  });

  it('says "Gone" and never "Missing"', () => {
    expect(rowNote(row({ change: 'gone' }))).toBe('Gone');
    expect(rowNote(row({ change: 'moved' }))).toBe('Other version');
    expect(rowNote(row({ change: 'moved', direction: 'newer' }))).toBe('Newer version');
  });

  it('also says that something was not checked when it has something else to say', () => {
    expect(rowNote(row({ change: 'not_checked' }))).toBe('Not checked against your save');
    expect(rowNote(row({ change: 'same' }, found({ notChecked: [unanswered('Example.A', 'no_version')] })))).toBe('Not checked for updates');
    expect(rowNote(row({ change: 'not_checked' }, found({ notChecked: [unanswered('Example.A', 'no_version')] })))).toBe('Not checked');
    expect(rowNote(row({ change: 'not_checked' }, found({ updates: [offer('Example.A')] })))).toBe('New version, not all checked');
    expect(rowNote(row({ change: 'new' }, found({ notChecked: [unanswered('Example.A', 'no_version')] })))).toBe('New, not all checked');
  });

  it('does not offer the update of an app that Endstate works with', () => {
    const known = know(scan([app('Example.A', { neededByEndstate: true, change: 'same' })]), found({ updates: [offer('Example.A', { available: '2.0' })] }));
    expect(known.counts).toMatchObject({ updates: 0, unchecked: 0 });
    expect(updateSentence(known.rows[0])).toBe('Endstate works with this app and does not update it here. Version 2.0 is out.');
    expect(rowNote(known.rows[0])).toBe('');
    expect(spokenRow(known.rows[0])).toBe('Example.A');
    expect(heading(scan([app('Example.A', { neededByEndstate: true, change: 'same' })]), found({ updates: [offer('Example.A')] })).title).toBe('Nothing to update');
  });

  it('reads the name and everything that the marks say', () => {
    const update = offer('Example.A', { available: '2.0' });
    expect(spokenRow(row({ name: 'Blue Notes', change: 'new' }, found({ updates: [update] })))).toBe('Blue Notes, can be updated, new');
    expect(spokenRow(row({ name: 'Blue Notes', change: 'same' }))).toBe('Blue Notes');
    expect(spokenRow(row({ name: 'Blue Notes', change: 'gone' }))).toBe('Blue Notes, gone');
    expect(spokenRow(row({ name: 'Blue Notes', change: 'not_checked' }))).toBe('Blue Notes, not checked against your save');
    expect(spokenRow(row({ name: 'Blue Notes', change: 'left_out' }))).toBe('Blue Notes, not in your save');
  });
});

describe('a save that does not say when it was made', () => {
  const answer = (change: AppChange) => {
    const result = scan([app('Example.A', { change, saved: { version: '0.9' } })]);
    delete result.changes!.savedAt;
    return result;
  };

  it('speaks of the last save without a date', () => {
    expect(heading(answer('new'), found()).sub).toBe('1 change since your last save');
    expect(heading(answer('same'), found()).sub).toBe('Nothing changed since your last save');
    expect(changeSentence(buildRows(answer('new'), found())[0], {}, NOW)).toBe('New since your save.');
    expect(changeSentence(buildRows(answer('moved'), found())[0], {}, NOW))
      .toBe('Another version than in your save: it was 0.9 in your save and is 1.0 now.');
  });
});

describe('a package manager of which only a part answered', () => {
  const look = found({ sources: [{ source: 'winget', status: 'failed', reason: 'unreachable', remotes: ['example-apps'] }] });

  it('names the part, and calls no app up to date', () => {
    const answer = scan([app('Example.A')]);
    expect(notReadLine(know(answer, look), NOW)!.sub).toBe('Not checked for updates: example-apps in Winget (could not reach its server)');
    expect(updateSentence(buildRows(answer, look)[0])).toBe('Not checked for updates: a part of Winget gave no answer');
    expect(heading(answer, look).title).toBe('No updates found');
  });
});

describe('the line of the group "Changed"', () => {
  const group = (apps: ScannedApp[], sameComputer = true) => {
    const answer = scan(apps);
    answer.changes!.sameComputer = sameComputer;
    return heading(answer, found(), { filter: 'changed' });
  };
  const same = app('Example.A', { change: 'same' });
  const unchecked = (reason: string) => app('Example.B', { change: 'not_checked', reason });

  it.each<[string, ReturnType<typeof group>, string]>([
    ['all compared', group([same]), 'Nothing changed since 4 May'],
    ['some compared', group([same, unchecked('no_version')]), 'No changes found since 4 May'],
    ['none compared', group([unchecked('source_failed')]), 'Not checked against your save'],
    ['an older save', group([unchecked('older_save')], false), 'Your save is from an older Endstate. Save again to see changes'],
    ['nobody said why', group([unchecked('something_new')], false), 'Your save could not be compared with this computer'],
    ['another computer', group([unchecked('other_computer')], false), 'Your save is from another computer, so changes are not shown'],
    ['another computer, and an app is missing', group([app('Example.C', { change: 'gone' }), unchecked('other_computer')], false), 'Your save is from another computer. 1 of its apps is not here'],
    ['only a missing app, so nobody said why', group([app('Example.C', { change: 'gone' })], false), 'Your save could not be compared with this computer'],
  ])('%s', (_name, { sub }, wanted) => {
    expect(sub).toBe(wanted);
  });
});

describe('the changes and the save that the engine keeps', () => {
  const waits = (ref: string, reason: string) => ({ key: appKey({ source: 'winget', ref }), name: ref, change: 'new', reason });
  const saved = (ref: string, to?: string) => ({ key: appKey({ source: 'winget', ref }), name: ref, change: 'new', to });
  /** `taken` is what the automatic save of this look put into the save. */
  const kept = (taken: SaveChange[], notSaved: SaveChange[] = [], more: Partial<KeptSaves> = {}): Partial<Looked> => ({
    kept: {
      list: { newest: { id: 'a', file: 'a.zip' }, compareWith: { file: 'b.zip' }, unanswered: taken, history: [] },
      refresh: { status: taken.length > 0 ? 'saved' : 'unchanged', notSaved, ...(taken.length > 0 && { save: { id: 'a', kind: 'automatic', changes: taken, answers: [], current: true, canUndo: true, canGoBack: false } }) },
      ...more,
    },
  });
  const pair = (a?: boolean, b?: boolean) => scan([app('Example.A', { change: 'new', inNewestSave: a }), app('Example.B', { change: 'moved', direction: 'newer', inNewestSave: b })]);
  const two = pair(false, false);
  const gone = app('Example.C', { change: 'gone', version: undefined });
  const both = [saved('Example.A', '1.0'), saved('Example.B', '1.0')];

  it.each<[string, ScanAnswer, Partial<Looked>, object]>([
    ['nothing is in the save', two, kept([]), { sub: '2 changes since 4 May are not in your save yet', keep: 'Save them' }],
    ['one change is not in the save', scan([app('Example.A', { change: 'new', inNewestSave: false })]), kept([]), { sub: '1 change since 4 May is not in your save yet', keep: 'Save them' }],
    ['some are in the save', two, kept([both[0]]), { sub: '2 changes since 4 May, 1 not in your save yet', keep: 'Save them' }],
    ['all are in the save', two, kept(both), { sub: '2 changes since 4 May, already in your save', action: 'see_changes' }],
    ['the save had them before this look', pair(true, true), kept([]), { sub: '2 changes since 4 May, already in your save', action: 'see_changes' }],
    ['the engine cannot say it of any change', pair(), kept([]), { sub: '2 changes since 4 May', keep: 'Save them' }],
    ['the engine cannot say it of one, and the save has the other', pair(true), kept([]), { sub: '2 changes since 4 May, 1 already in your save', keep: 'Save them' }],
    ['the engine cannot say it of one, and the save lacks the other', pair(undefined, false), kept([]), { sub: '2 changes since 4 May, 1 not in your save yet', keep: 'Save them' }],
    ['the engine names no field, and its save took all of them', pair(), kept(both), { sub: '2 changes since 4 May, already in your save', action: 'see_changes' }],
    ['an app is gone too, and the save keeps it', { ...two, apps: [...two.apps, gone] }, kept(both), { sub: '3 changes since 4 May, 2 already in your save', action: 'see_changes' }],
    ['only an app is gone', scan([gone]), kept([]), { sub: '1 change since 4 May', action: 'see_changes' }],
    ['the save has another version than this computer', two, kept([both[0], saved('Example.B', '0.9')]), { sub: '2 changes since 4 May, 1 not in your save yet' }],
    ['the person holds the version', scan([app('Example.A', { change: 'moved' })]), kept([], [waits('Example.A', 'held')]), { sub: '1 change since 4 May', action: 'see_changes' }],
    ['the engine keeps no saves', two, {}, { sub: '2 changes since 4 May', action: 'see_changes' }],
    ['nobody saved with this version yet', two, { kept: { list: { unanswered: [], history: [] }, refresh: undefined } }, { sub: '2 changes since 4 May', action: 'see_changes' }],
  ])('says where the changes are when %s', (_name, answer, looked, expected) => {
    expect(heading(answer, found(), {}, looked)).toMatchObject(expected);
    if (!('keep' in expected)) return;
    expect(heading(answer, found(), {}, looked).action).toBeUndefined();
  });

  it('offers in the group of changes to save them, or to keep what is in the save', () => {
    const line = (answer: ScanAnswer, looked: Partial<Looked>) => heading(answer, found(), { filter: 'changed' }, looked);
    expect(line(two, kept([]))).toMatchObject({ sub: 'These are different from your save of 4 May. They are not in it yet', keep: 'Save them all' });
    expect(line(two, kept(both))).toMatchObject({ sub: 'These are different from your save of 4 May. The new ones are already in it', keep: 'Keep them all' });
    expect(line(scan([gone]), kept([]))).toMatchObject({ sub: 'This is different from your save of 4 May', keep: undefined });
    expect(line(pair(), kept([]))).toMatchObject({ sub: 'These are different from your save of 4 May', keep: 'Save them all' });
  });

  it('says on the card what the save has', () => {
    const known = know({ ...two, apps: [...two.apps, gone, app('Example.D', { change: 'new' }), app('Example.E', { change: 'new', inNewestSave: false }), app('Example.F', { change: 'same' }), app('Example.G', { change: 'new' })] }, found(),
      kept([both[0], both[1]], [waits('Example.D', 'undone'), waits('Example.E', 'something_new')]));
    const sentence = (ref: string) => keepingSentence(known.rows.find((one) => one.ref === ref)!, known);
    expect(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((ref) => sentence(`Example.${ref}`))).toEqual([
      'Has it already', 'Has this version already', null, 'Does not have this change, because you took it back', 'Does not have this change yet', null, null,
    ]);
  });

  it('names a failed automatic save once, also when an installer is in the way', () => {
    const line = (looked: Partial<Looked>, updates = found()) => notReadLine(know(two, updates, looked), NOW)!.sub!;
    expect(line(kept([], [], { notSaved: { message: 'The disk is full.' } }))).toBe('Your changes were not saved: The disk is full');
    const installer = { source: 'winget', name: 'Example Paint' };
    expect(line(kept([], [], { notSaved: { message: 'x', installer } }), { phase: 'failed', message: 'x', installer }).match(/still being updated/g)).toHaveLength(1);
    expect(line(kept([], [], { notSaved: { message: 'x', installer } }))).toMatch(/still being updated/);
  });

  it('counts new entries that nobody could name, and gives no names', () => {
    const known = know(two, found(), kept(both, [waits('Example.X', 'needs_full_look'), waits('Example.Y', 'needs_full_look')]));
    expect(notLookedAtLine(known)).toBe('Endstate could not check 2 new entries in the list of installed apps.');
  });

  it('asks for a new save when the engine no longer knows this computer', () => {
    const answer = scan([app('Example.A', { change: 'not_checked', reason: 'other_computer' })], { changes: { sameComputer: false } });
    expect(heading(answer, found(), {}, kept([], [], { refresh: { status: 'computer_unknown', notSaved: [] } })))
      .toMatchObject({ sub: 'Endstate cannot tell whether your save is of this computer. Save again to see changes', action: 'save' });
  });
});

it('names a moment by its day, unless it is today', () => {
  const now = new Date(2026, 1, 14, 18, 0);
  expect(momentOf(new Date(2026, 1, 14, 14, 2).toISOString(), now)).toBe('today at 14:02');
  expect(momentOf(new Date(2026, 1, 12, 9, 5).toISOString(), now)).toBe('on 12 Feb at 09:05');
});
