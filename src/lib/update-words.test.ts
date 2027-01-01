import { describe, expect, it } from 'vitest';
import { stepsOf } from '@/test/contract-samples';
import { parseInstallUpdates, type AlsoChanged, type RunAnswer, type RunApp } from './update-answer';
import { askingLine, needsAnswer, planQuestion, resultGroups, rowsForYou, runHeading, runningLine, wantsSave } from './update-words';
import type { RunProgress, UpdateRun } from './use-update-run';

const NOW = new Date(2031, 4, 4, 15, 30);
const app = (name: string, more: Partial<RunApp> = {}): RunApp => ({
  key: name, source: 'winget', ref: name, name, version: '3.1', available: '3.2', newest: false, status: 'to_update', rebootRequired: false, canRetry: false, ...more,
});
/** The first window is about the first of these apps, and so on. */
const ASKED = ['Paint', 'Notes'];
const asks = (...certain: boolean[]) => ({ asks: certain.map((sure, i) => ({ certain: sure, apps: ASKED.slice(i, i + 1) })) });
const plan = (apps: RunApp[], ...certain: boolean[]): RunAnswer => ({ apps, ...asks(...certain), alsoChanged: [] });
const listed = (...args: Parameters<typeof plan>): UpdateRun => ({ phase: 'listed', chosen: [], plan: plan(...args) });
const ended = (results: RunApp[], more: Partial<Extract<UpdateRun, { phase: 'ended' }>> = {}): UpdateRun => ({ phase: 'ended', chosen: [], results, alsoChanged: [], ...more });
/** What the engine said about the save. */
const SAVE: Record<string, Partial<RunApp>> = {
  has: { inSave: true, save: { status: 'saved' } },
  lacks: { inSave: false, save: { status: 'failed' } },
  left_out: { inSave: false, save: { status: 'saved' } },
  no_save: { save: { status: 'no_save' } },
};
const updated = (name: string, save?: string) => app(name, { status: 'updated', installedVersion: '3.2', ...(save && SAVE[save]) });
const groupsOf = (results: RunApp[], alsoChanged: AlsoChanged[] = []) => resultGroups({ results, alsoChanged });
const waiting = (name: string) => app(name, { status: 'updated', rebootRequired: true });
const notes = (groups: ReturnType<typeof resultGroups>) => groups.map(({ title, repeat, apps }) => [title, repeat, apps.map(({ app: { name }, note }) => `${name}: ${note}`)]);

describe('the list before the run', () => {
  it.each<[string | null, boolean[], boolean]>([
    [null, [], true],
    ['Windows usually asks for your yes once', [true], true],
    ['Windows may ask for your yes', [false], true],
    ['Windows usually asks for your yes 2 times', [true, false], true],
    ['Your computer usually asks for your yes once', [true], false],
  ])('%s', (line, certain, windows) => expect(askingLine(asks(...certain), windows)).toBe(line));

  /** The question of a preview, with its rows as text. */
  const asked = (...args: Parameters<typeof plan>) => {
    const { rows, ...question } = planQuestion(plan(...args), true);
    return { ...question, rows: rows.map(({ app: { name }, says, stays, again }) => [name, says, stays, again]) };
  };

  it('says what the engine says about an app that it will update', () => {
    expect(asked([app('Paint', { message: 'Endstate cannot tell whether Paint is open. Save your work and close it first.' }), app('Notes', { open: false })]).rows)
      .toEqual([['Paint', 'Endstate cannot tell whether Paint is open. Save your work and close it first.', false, false]]);
  });

  it('has the apps that ask, and why an app stays as it is', () => {
    expect(asked([
      app('Paint', { permission: 'needed' }),
      app('Notes', { permission: 'unknown', version: undefined }),
      app('Chat', { newest: true }),
      app('Mail', { status: 'skipped', reason: 'app_open', message: 'The app is open. Close it and try again.', canRetry: true }),
      app('Radio', { status: 'postponed' }),
      app('Draw', { status: 'present', reason: 'already_current' }),
      app('Maps', { status: 'skipped', reason: 'new_version_unknown', available: undefined }),
    ], true, false)).toEqual({
      title: 'Update 3 apps?',
      sub: 'Windows usually asks for your yes 2 times. 1 app is up to date already.',
      asks: ['Paint', 'Notes'], isPassword: false, free: ['Chat'],
      rows: [
        ['Mail', 'It is open. Close it, or it stays as it is.', true, true],
        ['Radio', 'Endstate gave no reason', true, false],
        ['Maps', "Endstate couldn't read the new version", true, false],
      ],
    });
  });

  it('counts only what will be updated', () => {
    expect(runHeading(listed([app('Paint'), app('Notes', { status: 'skipped' })], true), true)).toMatchObject({ title: 'Update 1 app?', sub: 'Windows usually asks for your yes once' });
    expect(runHeading(listed([app('Notes', { status: 'skipped' })]), true)).toMatchObject({ title: 'Nothing can be updated now', sub: undefined });
    expect(runHeading(listed([app('Notes', { status: 'present' })]), true)).toMatchObject({ title: 'Up to date already', sub: undefined });
  });

  it.each<[string, boolean, Parameters<typeof plan>]>([
    ['one window or none', false, [[app('Paint'), app('Notes')], true]],
    ['an app that is up to date already', false, [[app('Paint'), app('Draw', { status: 'present', message: 'The newest version is there.' })]]],
    ['several windows', true, [[app('Paint'), app('Notes')], true, true]],
    ['an app that stays as it is', true, [[app('Paint'), app('Notes', { status: 'skipped' })]]],
    ['a word of the engine about an app', true, [[app('Paint', { message: 'Save your work first.' })]]],
    ['nothing to update', true, [[app('Draw', { status: 'present' })]]],
  ])('asks the person first for %s: %s', (_, first, args) => expect(needsAnswer(plan(...args))).toBe(first));

  it('counts the windows, and names each app once', () => {
    const two = { asks: [{ certain: true, apps: ['Paint', 'Notes'] }, { certain: true, apps: ['Paint'] }], apps: [app('Paint'), app('Notes')], alsoChanged: [] };
    expect(planQuestion(two, true)).toMatchObject({ sub: 'Windows usually asks for your yes 2 times', asks: ['Paint', 'Notes'], free: [] });
  });
});

describe('the line of a run', () => {
  const progress = (more: Partial<RunProgress>): RunProgress => ({ apps: [app('Paint'), app('Notes')], said: {}, ...more });
  const since = new Date(2031, 4, 4, 13, 0).toISOString();

  const [done, no] = [{ status: 'updated' }, { status: 'skipped', reason: 'cancelled_by_user' }];
  it.each<[string, string | undefined, Partial<RunProgress>]>([
    ['Getting ready', undefined, {}],
    ['Updating', 'Paint', { current: 'Paint' }],
    ['Updating. Windows may ask for your yes', 'Paint', { current: 'Paint', mayAsk: true }],
    ['Getting the next app ready', undefined, { said: { Paint: no } }],
    ['Finishing', undefined, { said: { Paint: done, Notes: no } }],
    ['The update goes on', undefined, { said: { Paint: { status: 'put_in_line' } }, unsure: true }],
    ['Waiting for another run of Endstate to finish', undefined, { waiting: {} }],
    ['Waiting for the update of “Example.Other”, running since 13:00', undefined, { waiting: { app: { source: 'winget', ref: 'Example.Other' }, since } }],
    ['Still updating, since 13:00. If its installer shows a window, answer it there', 'Paint', { current: 'Paint', installer: { source: 'winget', name: 'Paint', since } }],
    ['Still updating, since 13:00', 'Paint', { current: 'Paint', installer: { source: 'flatpak', name: 'Paint', since } }],
  ])('%s', (text, name, more) => {
    const line = runningLine(progress(more), true, NOW);
    expect([line.text, line.app?.name]).toEqual([text, name]);
  });

  it('names no Windows elsewhere', () => {
    expect(runningLine(progress({ current: 'Paint', mayAsk: true }), false, NOW).text).toBe('Updating. Your computer may ask for your yes');
    expect(notes(resultGroups({ results: [app('Paint', { status: 'skipped', reason: 'cancelled_by_user' })], alsoChanged: [] }, false))[0][2]).toEqual(['Paint: It did not get your yes']);
  });

  it('says how many are left, and that it stops', () => {
    const run = (more: Partial<RunProgress>): UpdateRun => ({ phase: 'running', chosen: [], progress: progress(more) });
    expect(runHeading(run({ said: { Paint: done, Notes: { status: 'updating' } } }), true)).toEqual({ title: 'Updating 2 apps', sub: '1 done, 1 left. You can keep using your computer' });
    expect(runHeading(run({ stop: 'told', current: 'Paint' }), true).sub).toBe('Stops after this app');
    expect(runHeading(run({ stop: 'told' }), true).sub).toBe('Stops before the next app');
    expect(runHeading(run({ stop: 'not_told', current: 'Paint' }), true).sub).toBe('Endstate could not stop the update yet. It tries again.');
    expect(runHeading(run({ stop: 'told', said: { Paint: done, Notes: no } }), true).sub).toBe('You can keep using your computer');
  });
});

describe('the results', () => {
  it('begins with what needs the person', () => {
    expect(notes(groupsOf([
      app('Paint', { status: 'updated', installedVersion: '3.1', rebootRequired: true }),
      app('Clock', { status: 'updated', installedVersion: '3.2', open: true, message: 'Clock is open.' }),
      app('Plans', { status: 'updated', onlyEvent: true }),
      app('Notes', { status: 'skipped', reason: 'cancelled_by_user', message: 'Windows did not get your yes. The app stays on version 3.1.', canRetry: true }),
      app('Chat', { status: 'failed', canRetry: true }),
      app('Atlas', { status: 'skipped', reason: 'installer_closed', installedVersion: '3.1', message: 'Atlas was not updated: its installer was closed or stopped.', canRetry: true }),
      app('Mail', { status: 'not_started', canRetry: true }),
      app('Radio', { status: 'present', installedVersion: '9' }),
      app('Draw', { status: 'unknown' }),
      app('Maps', { status: 'failed', message: 'The source has it no longer.' }),
      app('Later', { status: 'put_in_line' }),
      app('Radar', { status: 'failed', reason: 'update_failed', installedVersion: '3.2', newVersionPresent: true, message: 'The update of Radar reported an error.' }),
      app('Lamps', { status: 'failed', reason: 'update_failed', newVersionPresent: true, onlyEvent: true }),
    ]))).toEqual([
      ['Did not get your yes', 'Ask again', ['Notes: It did not get your yes in Windows']],
      ['Not updated', 'Try 2 apps again', ['Chat: Endstate gave no reason', 'Atlas: Its installer was closed or stopped. The app was still on version 3.1.', 'Maps: The source has it no longer']],
      ['Not known', undefined, [
        'Draw: It was not clear whether it was updated', 'Later: It was not clear whether it was updated',
        'Radar: Its update reported an error, and version 3.2 was there. Check that the app works.', 'Lamps: Its update reported an error, and a new version was there. Check that the app works.',
      ]],
      ['Not started', 'Update them now', ['Mail: ']],
      ['Needed a restart', undefined, ['Paint: Updated to 3.2. The restart of the computer was still to come.']],
      ['Updated', undefined, ['Clock: Updated to 3.2. It was open. Close it and open it again to use the new version.', 'Plans: Updated']],
      ['Up to date already', undefined, ['Radio: 9']],
    ]);
  });

  it('has a row for each app that needs the person, what went wrong first', () => {
    const rows = rowsForYou(groupsOf([
      updated('Draw', 'has'), app('Clock', { status: 'updated', installedVersion: '3.2', open: true }), app('Notes', { status: 'skipped', reason: 'cancelled_by_user', canRetry: true }),
      app('Chat', { status: 'failed', reason: 'app_open', canRetry: true }), app('Maps', { status: 'failed', reason: 'disk_full' }), app('Radio', { status: 'unknown' }), app('Mail', { status: 'not_started', canRetry: true }),
    ]));
    expect(rows.map(({ app: { name }, says, act, warns }) => [name, says, act, warns])).toEqual([
      ['Chat', 'It was open. Close it and try again.', 'Try again', true],
      ['Maps', 'The disk had too little space', undefined, true],
      ['Notes', 'It did not get your yes in Windows', 'Ask again', true],
      ['Radio', 'It was not clear whether it was updated', undefined, true],
      ['Clock', 'It was open. Close it and open it again to use the new version.', undefined, false],
    ]);
  });

  it.each(['postponed', '', 'constructor'])('does not claim to know what the status "%s" says', (status) => {
    expect(groupsOf([app('Paint', { status })])).toMatchObject([{ id: 'unknown', title: 'Not known' }]);
    expect(runHeading(ended([app('Paint', { status })]), true).title).toBe('The update ended without a clear result');
  });

  it.each<[string, string | undefined, boolean, UpdateRun]>([
    ['2 apps were updated', 'The new versions were saved', false, ended([updated('a', 'has'), updated('b', 'has')])],
    ['1 app was updated', 'Save this computer, and a new one can get the same apps', true, ended([updated('a', 'no_save')])],
    ['1 app was updated', 'The new version was saved', false, ended([updated('a', 'has')])],
    ['1 app was updated', 'The new version was not saved', true, ended([updated('a', 'lacks')])],
    ['2 apps were updated', 'The new versions were not saved', true, ended([updated('a', 'lacks'), updated('b', 'lacks')])],
    ['2 apps were updated', 'Some new versions were not saved', true, ended([updated('a', 'lacks'), updated('b', 'has')])],
    ['1 app was updated', 'It was not clear whether all new versions were saved', true, ended([updated('a')])],
    // The engine saved, and left the app out as the person wants it.
    ['1 app was updated', 'The new version was not saved', false, ended([updated('a', 'left_out')])],
    ['1 app did not update', undefined, false, ended([app('a', { status: 'failed' })])],
    ['1 app was updated', 'The new version was saved', false, ended([updated('a', 'has'), app('b', { status: 'failed' }), app('c', { status: 'failed' })])],
    ['No app was updated', undefined, false, ended([app('a', { status: 'present' }), app('b', { status: 'not_started' })])],
    ['1 app was updated', 'Restart the computer to finish 1 update. The other new version was saved.', false, ended([updated('a', 'has'), waiting('b')])],
    ['Restart the computer to finish 1 update', undefined, false, ended([waiting('a'), app('b', { status: 'present' })])],
    ['Restart the computer to finish 2 updates', undefined, false, ended([waiting('a'), waiting('b')])],
    ['Up to date already', undefined, false, ended([app('a', { status: 'present' })])],
    ['The update ended without a clear result', '1 app was updated. The new version was saved.', false, ended([updated('a', 'has'), app('b', { status: 'unknown', ...SAVE.has })], { problem: { message: 'The engine gave no answer.' } })],
    ['The update ended without a clear result', undefined, false, ended([app('b', { status: 'unknown' })])],
    ['Restart the computer to finish 1 update', undefined, false, ended([app('b', { status: 'unknown' }), waiting('a')])],
    // The answer is there and leaves one app out.
    ['1 app was updated', 'It was not clear whether all new versions were saved', true, ended([updated('a', 'has'), app('b', { status: 'unknown', onlyEvent: true })])],
  ])('%s, %s', (title, sub, save, run) => {
    expect(runHeading(run, true)).toEqual({ title, sub });
    expect(wantsSave(run)).toBe(save);
  });

  it.each<[string | undefined, string]>([
    ['write_failed', ', because Endstate could not finish its copy of the save'],
    ['lock_unavailable', ', because Endstate could not open your saves'],
    ['saves_damaged', ', because the list of your saves was damaged'],
    ['saves_newer', ', because your saves are from a newer Endstate'],
    ['computer_unknown', ', because Endstate could not tell whether your save is of this computer'],
    ['a_new_word', ''], [undefined, ''],
  ])('says why the save failed with "%s"', (reason, why) => {
    const lacking = (name: string) => ({ ...updated(name), inSave: false, save: { status: 'failed', reason } });
    expect(runHeading(ended([lacking('a')]), true).sub).toBe(`The new version was not saved${why}`);
    expect(runHeading(ended([lacking('a'), updated('b', 'has')]), true).sub).toBe(`Some new versions were not saved${why}`);
  });

  it('says that nobody knows what a damaged list of saves has', () => {
    const run = ended([{ ...updated('a'), save: { status: 'failed', reason: 'saves_damaged' } }]);
    expect(runHeading(run, true).sub).toBe('It was not clear whether all new versions were saved, because the list of your saves was damaged');
    expect(wantsSave(run)).toBe(true);
  });

  it('names the versions that were not saved when others were', () => {
    expect(notes(groupsOf([updated('Paint', 'lacks'), updated('Notes', 'has')]))[0][2]).toEqual(['Paint: Updated to 3.2. This version was not saved.', 'Notes: Updated to 3.2']);
    expect(notes(groupsOf([updated('Paint', 'lacks'), app('Notes', { status: 'unknown', onlyEvent: true })]))).toMatchObject([['Not known', undefined, ['Notes: It was not clear whether it was updated']], ['Updated', undefined, ['Paint: Updated to 3.2. This version was not saved.']]]);
    // The line above says it for all of them.
    expect(notes(groupsOf([updated('Paint', 'lacks'), updated('Notes', 'lacks')]))[0][2]).toEqual(['Paint: Updated to 3.2', 'Notes: Updated to 3.2']);
  });

  it('ends with the apps that changed along, closed when they are many', () => {
    const also = (count: number) => Array.from({ length: count }, (_, i): AlsoChanged => ({ key: `also.${i}`, source: 'winget', ref: `also.${i}`, name: `Also ${i}`, from: i ? '1.0' : undefined, to: '1.1' }));
    const group = (count: number) => groupsOf([updated('Paint', 'has')], also(count))[1];
    expect(group(0)).toBeUndefined();
    expect(notes([group(2)])).toEqual([['Also saved', undefined, ['Also 0: 1.1', 'Also 1: 1.0 to 1.1']]]);
    expect(group(3).folded).toBe(false);
    expect(group(4).folded).toBe(true);
  });

  it('shows an app that a repeat saved once, with the version of the save', () => {
    const later = { inSave: true, savedLater: '3.3' };
    // The row of the third app names the version already.
    expect(notes(groupsOf([{ ...updated('Paint', 'lacks'), ...later }, { ...waiting('Notes'), ...later }, { ...updated('Atlas', 'lacks'), inSave: true, savedLater: '3.2' }]))).toEqual([
      ['Needed a restart', undefined, ['Notes: Updated to 3.2. The restart of the computer was still to come. Version 3.3 was saved.']],
      ['Updated', undefined, ['Paint: Updated to 3.2. Version 3.3 was saved.', 'Atlas: Updated to 3.2']],
    ]);
  });

  it('offers no repeat before a restart', () => {
    const waits = app('Paint', { status: 'failed', reason: 'reboot_required', canRetry: true });
    expect(notes(groupsOf([waits]))).toEqual([['Not updated', undefined, ['Paint: The computer had to restart first. Choose Restart, not Shut down.']]]);
    expect(groupsOf([waits, app('Notes', { status: 'failed', reason: 'unreachable', canRetry: true })])[0].repeat).toBe('Try 1 app again');
    expect(planQuestion(plan([{ ...waits, message: 'Paint waits for a restart.' }]), true).rows).toMatchObject([{ says: 'Paint waits for a restart', stays: true, again: false }]);
  });

  it('speaks of the run in the past, so no later look can make it wrong', () => {
    const reasons = ['held_in_save', 'held_by_package_manager', 'app_open', 'version_changed', 'not_installed', 'not_offered', 'unreachable', 'needs_administrator', 'needs_app_permission', 'blocked_by_policy', 'disk_full', 'installer_busy', 'installer_closed', 'closed_or_not_allowed', 'reboot_required', 'version_unchanged', 'version_not_read', 'update_by_hand', 'update_failed'];
    const results = [...reasons.map((reason) => app(reason, { status: 'failed', reason, installedVersion: '3.1' })), app('ended', { status: 'updated' }), app('new', { status: 'updated', newest: true, available: undefined })];
    const said = notes(groupsOf(results)).flatMap(([, , lines]) => lines as string[]).map((line) => line.replace(/^\w+: /, ''));
    expect(new Set(said).size).toBe(results.length);
    expect(said.filter((line) => /\b(is|has|keeps|forbids|may|must|now|(?<!was )still on)\b/i.test(line))).toEqual([]);
  });

  it('asks to check an app that its update had begun to change, and never calls that a missing yes', () => {
    const late = (name: string, more: Partial<RunApp>) => ({ ...app(name, { status: 'failed', checkApp: true, canRetry: true, ...more }), source: 'brew' });
    expect(notes(groupsOf([
      late('Paint', { status: 'skipped', reason: 'cancelled_by_user' }), late('Notes', { reason: 'needs_administrator' }),
      late('Chat', { reason: 'a_later_word', message: 'Homebrew stopped.' }),
      late('Radar', { reason: 'update_failed', installedVersion: '3.2', newVersionPresent: true, canRetry: false }),
      late('Mail', { status: 'skipped', reason: 'cancelled_by_user', installedVersion: '3.2', newVersionPresent: true, canRetry: false }),
      { ...app('Draw', { status: 'skipped', reason: 'cancelled_by_user', canRetry: true }), source: 'brew' },
    ]))).toEqual([
      ['Did not get your yes', 'Ask again', ['Draw: It needed the password of this Mac and did not get it']],
      ['Not updated', 'Try all 3 again', [
        'Paint: It needed the password of this Mac and did not get it. Check that Paint opens.',
        'Notes: It needed the password of an administrator of this Mac, and did not get the right one. Check that Notes opens.',
        'Chat: Homebrew stopped. Check that Chat opens.',
      ]],
      ['Not known', undefined, ['Radar: Its update reported an error, and version 3.2 was there. Check that the app works.', 'Mail: Version 3.2 was there. Check that Mail opens.']],
    ]);
  });

  it('speaks of a password for an app of Homebrew', () => {
    const note = (source: string, reason: string, canRetry = false) => notes(groupsOf([{ ...app('Paint', { status: 'failed', reason, canRetry }), source }]))[0][2]![0];
    expect(note('brew', 'cancelled_by_user')).toBe('Paint: It needed the password of this Mac and did not get it');
    expect(note('brew', 'needs_administrator')).toBe('Paint: It needed the password of an administrator of this Mac');
    expect(note('brew', 'needs_administrator', true)).toBe('Paint: It needed the password of an administrator of this Mac, and did not get the right one');
    // A second try ends the same way, whatever the engine says of it.
    const byHand = groupsOf([{ ...app('Paint', { status: 'failed', reason: 'update_by_hand', canRetry: true }), source: 'brew' }]);
    expect(byHand[0].repeat).toBeFalsy();
    expect(note('brew', 'update_by_hand')).toBe('Paint: Endstate could not update it. Update it in the app itself, or with Homebrew.');
    const asks = [{ number: 1, certain: false, apps: ['a'] }, { number: 2, certain: false, apps: ['b'] }];
    expect(askingLine({ asks }, false, true)).toBe('Homebrew usually asks for the password of this Mac 2 times');
    expect(note('winget', 'needs_administrator')).toBe('Paint: Your account was not allowed to update it');
  });

  it('says that an update brought no new version only when somebody read the version', () => {
    const note = (more: Partial<RunApp>) => notes(groupsOf([app('Paint', { status: 'failed', reason: 'version_unchanged', ...more })]))[0][2]![0];
    expect(note({ installedVersion: '3.1' })).toBe('Paint: The update ended without an error, and there was no new version');
    // The answer has no version when the engine could not read it, and an event never has one.
    for (const more of [{ installedVersion: undefined }, { installedVersion: undefined, onlyEvent: true }]) {
      expect(note(more)).toBe('Paint: The update ended without an error, but Endstate could not tell which version was there afterwards');
    }
  });

  it('names the version that the run brought, also while the system still gives the old one', () => {
    const note = (more: Partial<RunApp>) => notes(groupsOf([app('Paint', { status: 'updated', ...more })]))[0][2]![0];
    expect(note({ rebootRequired: true, installedVersion: '3.1' })).toMatch(/^Paint: Updated to 3\.2\. /);
    expect(note({ rebootRequired: true, newest: true, installedVersion: '3.1' })).toMatch(/^Paint: Updated to the newest version\. /);
    expect(note({ newest: true, installedVersion: '3.3' })).toBe('Paint: Updated to the newest version, 3.3');
    // A new build can have the version of the one before.
    expect(note({ newest: true, installedVersion: '3.1' })).toBe('Paint: Updated to the newest version, 3.1');
    expect(note({ installedVersion: '3.2' })).toBe('Paint: Updated to 3.2');
    // Only an event is there, and it names no version.
    expect(note({ onlyEvent: true })).toBe('Paint: Updated');
  });

  it.each(stepsOf('install-updates').filter((step) => step.answer.success))('shows each app of $name once', ({ args, answer }) => {
    const dryRun = args.includes('--dry-run');
    const read = parseInstallUpdates(answer.data, dryRun);
    const question = planQuestion(read, true);
    const shown = dryRun ? [...question.asks, ...question.free, ...question.rows.filter(({ stays }) => stays).map(({ app: { key } }) => key)] : groupsOf(read.apps).flatMap((group) => group.apps.map(({ app: { key } }) => key));
    // Before the run, the line counts those that are up to date.
    expect([...shown].sort()).toEqual(read.apps.filter(({ status }) => !dryRun || status !== 'present').map(({ key }) => key).sort());
  });
});
