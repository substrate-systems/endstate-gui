import { describe, expect, it } from 'vitest';
import { choose, fakeLook } from '@/test/fake-look';
import type { FakeSetup } from '@/test/fake-setup-engine';
import type { AppEvent } from '@/lib/apply-utils';
import { joinAppActions } from '@/lib/join-apps';
import { setupScreen } from '@/lib/setup-look';
import { NO_CHOICES, type SetupChoices } from '@/lib/setup-choices';
import type { ApplyAction } from '@/types';
import { appRows, setupIn } from './app-rows';
import { asLeftOut, heldFile, isToldAsLoss, lostSettings, progressRows, resultRows, stayedOut, settingsNews, stayedOutList, stayedOutText, versionNews } from './run-rows';
import { besideRun } from './setup-work';
import { withFileEnds } from '@/lib/plain-files';
import { LEFT, resultHeadingOf } from './rows';
import { isLeftByRun, wayBack } from './way-back';

const app = (id: string, more: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', name: id[0].toUpperCase() + id.slice(1), status: 'to_install', ...more });

const SETUP: FakeSetup = {
  apps: [app('notes'), app('mail'), app('sound', { status: 'present' }), app('paint', { otherSource: 'https://packages.example/paint' })],
  modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'] }],
};
const before = (setup = SETUP, choices: SetupChoices = NO_CHOICES) => {
  const { answer } = fakeLook(setup);
  const screen = setupScreen({ answer }, choices);
  return { answer, rows: appRows({ screen, setup: setupIn(screen.backendSetup), answer, matches: {}, system: 'Linux', restores: choices.restores }) };
};
const event = (id: string, statusKey: AppEvent['statusKey'], more: Partial<AppEvent> = {}): AppEvent => ({ app: `Example.${id}`, action: 'x', driver: 'winget', statusKey, phase: 'apply', ...more });

describe('the apps of a run', () => {
  it('are those that it installs, each in the state of its last event', () => {
    const { rows } = before();
    expect(progressRows(rows, []).map(({ key, state }) => [key, state])).toEqual([['notes', 'waiting'], ['mail', 'waiting']]);
    const now = progressRows(rows, [event('notes', 'installed'), event('mail', 'installing')]);
    expect(now).toMatchObject([{ key: 'notes', state: 'done', word: 'Installed' }, { key: 'mail', state: 'busy', word: 'Installing from Winget. Windows may ask for your yes' }]);
    expect(progressRows(rows, [event('mail', 'failed', { secondary: 'The download stopped' })])[1]).toMatchObject({ state: 'failed', word: 'The download stopped' });
    expect(progressRows(rows, [event('mail', 'skipped', { app: 'mail' })])[1].state).toBe('skipped');
  });

  it('wait when the engine told only of an app that comes with them', () => {
    const { rows } = before({ apps: [app('notes'), app('memo', { status: 'skipped', reason: 'duplicate_package', mapping: { class: 'exact', carriedBy: 'notes', reason: 'duplicate_package' } })] });
    const passed = event('memo', 'skipped', { app: 'memo', reason: 'duplicate_package' });
    expect(progressRows(rows, [passed]).map(({ key, state }) => [key, state])).toEqual([['notes', 'waiting']]);
    expect(progressRows(rows, [event('notes', 'installed'), passed]).map(({ key, state }) => [key, state])).toEqual([['notes', 'done']]);
  });
});

describe('the icon of an app that comes in place of another one', () => {
  const png = (letter: string) => `data:image/png;base64,iVBORw0KGgo${letter}`;
  const [OLD, OWN] = [png('A'), png('B')];
  const chosen = (id: string, own?: string) => app(id, {
    ref: `Example.new-${id}`, name: `New ${id}`, icon: OLD,
    mapping: { sourceId: `winget:Example.${id}`, class: 'equivalent', outcome: 'stand_in', alternative: 'other', suggestions: [{ id: 'other', name: `New ${id}`, icon: own }] },
  } as object);
  const setup = { apps: [app('mail', { icon: OLD } as object), chosen('paint', OWN), chosen('sound'), { ...chosen('draw', OWN), status: 'present' }] } as FakeSetup;
  const matches = Object.fromEntries(['paint', 'sound', 'draw'].map((id) => [`winget:Example.${id}`, { alternative: 'other' }]));
  const { answer } = fakeLook(setup);
  const screen = setupScreen({ answer }, NO_CHOICES);
  const rows = appRows({ screen, setup: 'none', answer, matches, system: 'Linux', restores: true });
  const icons = (list: ReadonlyArray<{ name: string; icon?: string }>) => Object.fromEntries(list.map(({ name, icon }) => [name, icon]));

  it('is the one of the saved app before a run, and its own from the start on, where Endstate knows it', () => {
    expect(icons(rows)).toEqual({ Mail: OLD, 'New paint': OLD, 'New sound': OLD, 'New draw': OLD });
    expect(icons(progressRows(rows, []))).toEqual({ Mail: OLD, 'New paint': OWN, 'New sound': OLD });
    expect(besideRun(rows[3])).toMatchObject({ name: 'New draw', icon: OWN });
  });

  it('stays its own in the result, also when it failed or nobody knows how it ended', () => {
    const after = (actions: ApplyAction[]) => resultRows(rows, answer, { actions }, 'Linux');
    const done = { Mail: OLD, 'New paint': OWN, 'New sound': OLD, 'New draw': OWN };
    expect(icons(after(setup.apps.map((one) => ({ ...one, status: 'installed' }))))).toEqual(done);
    expect(icons(after(setup.apps.map((one) => ({ ...one, status: 'failed', reason: 'install_failed' }))))).toEqual(done);
    expect(icons(after([]))).toEqual(done);
    // The history must not learn the icon of the old app for the new one.
    expect(after(setup.apps.map((one) => ({ ...one, status: 'installed' }))).filter(({ hasOldIcon }) => hasOldIcon).map(({ name }) => name)).toEqual(['New sound']);
  });
});

describe('the apps after a run', () => {
  const after = (actions: ApplyAction[], more: object = {}, look: object = {}) => {
    const { answer, rows } = before(SETUP);
    return resultRows(rows, { ...answer, ...look }, { actions, ...more }, 'Linux');
  };
  const groups = (rows: ReturnType<typeof after>) => Object.fromEntries(rows.map(({ key, group }) => [key, group]));

  it('stand as the engine left them, and those that were not in the run stay as they were', () => {
    const rows = after([app('notes', { status: 'installed' }), app('mail', { status: 'failed', reason: 'install_failed' }), app('sound', { status: 'present' })]);
    expect(groups(rows)).toEqual({ notes: 'installed', mail: 'failed', sound: 'here', paint: 'look' });
    expect(rows.every(({ ticked, home }) => ticked === undefined && home === undefined)).toBe(true);
    expect(rows[1].word).toBeTruthy();
    expect(resultHeadingOf(rows)).toBe('2 apps are ready to use');
  });

  it('are never called installed when the answer does not say so', () => {
    expect(after([app('notes', { status: 'installed' })])[1]).toMatchObject({ key: 'mail', group: 'unclear', word: 'Endstate did not say how this ended' });
    expect(after([app('notes'), app('mail', { status: 'installed' })])[0]).toMatchObject({ group: 'unclear', word: 'Endstate did not say how this ended' });
    expect(groups(after([app('notes'), app('mail')], { dryRun: true }))).toMatchObject({ notes: 'ready', mail: 'ready' });
  });

  it('failed with a plain reason, and what the installer says stands with the details', () => {
    const failed = (more: object) => after([app('notes', { status: 'installed' }), app('mail', { status: 'failed', reason: 'install_failed', ...more })])[1];
    expect(failed({ message: 'Installer exited with code 1603' })).toMatchObject({
      word: 'It could not be installed', lines: expect.arrayContaining([{ label: 'Message', text: 'Installer exited with code 1603' }]),
    });
    // The engine names the other app and the next step, where it knows them. Without its sentence this app says what a person can do.
    expect(failed({ reason: 'file_conflict', message: 'Not installed: Lamp already provides one of its files. Keep only one of the two.' }).word).toBe('Not installed: Lamp already provides one of its files. Keep only one of the two.');
    expect(failed({ reason: 'file_conflict' }).word).toBe('Another app already provides one of its files. Keep only one of the two.');
    expect(failed({ reason: 'build_failed', message: 'Not installed: its package could not be built on this system. Check for an Endstate update, or remove the program from your list.' }).word)
      .toBe('Not installed: its package could not be built on this system. Check for an Endstate update, or remove the program from your list.');
    expect(failed({ reason: 'build_failed' }).word).toBe('Couldn\'t download or build this app. Check the internet connection, then try again. If that does not help, look for an update of Endstate.');
    expect(failed({}).lines.map(({ label }) => label)).not.toContain('Message');
  });

  it('failed when the run was to install them and skipped them', () => {
    expect(after([app('notes', { status: 'installed' }), app('mail', { status: 'skipped', reason: 'unsupported_on_linux' })])[1]).toMatchObject({ group: 'failed', word: expect.stringMatching(/\w/) });
  });

  it('did not get the yes of the person, for each code of the engine, and are not called failed', () => {
    const ends = [{ status: 'failed', reason: 'cancelled_by_user', message: 'You closed the question of Windows.' }, { status: 'skipped', reason: 'user_denied' }];
    for (const end of ends) expect(after([app('notes', { status: 'installed' }), app('mail', end)])[1]).toMatchObject({ group: 'noyes', word: 'It did not get your yes' });
  });

  it('name the password of the Mac, not a yes, for an app of Homebrew', () => {
    const word = (reason: string) => after([app('notes', { status: 'failed', driver: 'brew', reason, message: 'Endstate could not install it.' })])[0];
    expect(word('cancelled_by_user')).toMatchObject({ group: 'noyes', word: 'It needed the password of this Mac and did not get it' });
    expect(word('needs_administrator')).toMatchObject({ group: 'failed', word: 'It needed the password of an administrator of this Mac' });
  });

  it('need a restart when the engine says so, and are then not installed like the others', () => {
    const rows = after([app('notes', { status: 'installed', rebootRequired: true }), app('mail', { status: 'installed' })]);
    expect(rows.slice(0, 2)).toMatchObject([{ group: 'restart', word: 'Restart the computer to finish' }, { group: 'installed', word: undefined }]);
  });

  it('need a restart also when they were here already', () => {
    const rows = after([app('notes', { status: 'present', rebootRequired: true }), app('mail', { status: 'present' })]);
    expect(rows.slice(0, 2)).toMatchObject([{ group: 'restart', word: 'Restart the computer to finish' }, { group: 'here' }]);
    // The run did not install it, so there is nothing of it to undo.
    expect(rows.filter(isLeftByRun)).toEqual([]);
    expect(wayBack({ rows, isUnclear: false, onWindows: true, undoes: null, canRemoveApps: false }).text).toBe('Nothing was installed, so there is nothing to undo');
  });

  it('are left for the person when nobody ticked them', () => {
    const rows = after([app('notes', { status: 'installed' }), app('mail', { status: 'installed' })]);
    expect(rows.filter(({ group }) => LEFT.has(group)).map(({ key, group }) => [key, group])).toEqual([['paint', 'look']]);
  });

  it('say so when the app is here in spite of its installer', () => {
    expect(after([app('notes', { status: 'failed', reason: 'install_failed', addedOnFailure: true })])[0]).toMatchObject({ group: 'flawed', word: 'Its installer reported a problem, and the app is here all the same' });
  });

  it('keep their question when nobody answered it, also when the run names them', () => {
    const sketch = app('sketch', { ref: null, driver: 'catalog', status: 'skipped', reason: 'unsupported_on_linux', mapping: { sourceId: 'winget:Example.sketch', class: 'unsupported', reason: 'unsupported_on_linux', outcome: 'stand_in', suggestions: [{ id: 'pencil', name: 'Pencil', note: '' }] } });
    const look = fakeLook({ apps: [app('sound', { status: 'present' }), sketch] });
    const screen = setupScreen(look, NO_CHOICES);
    const rows = appRows({ screen, setup: 'none', answer: look.answer, matches: {}, system: 'Linux', restores: true });
    const after = resultRows(rows, look.answer, { actions: [app('sound', { status: 'present' }), sketch] }, 'Linux');
    expect(after.map(({ name, group, choice }) => [name, group, !!choice])).toEqual([['Sound', 'here', false], ['Sketch', 'replace', true]]);
  });

  it('end as the app that brings them, also when the engine says nothing of that one', () => {
    const memo = app('memo', { ref: null, status: 'skipped', reason: 'duplicate_package', mapping: { sourceId: 'winget:Example.memo', class: 'exact', reason: 'duplicate_package', carriedBy: 'notes' } });
    const { answer, rows } = before({ apps: [app('notes'), memo] });
    const end = (actions: ApplyAction[]) => resultRows(rows, answer, { actions: joinAppActions(actions, {}) }, 'Linux').map(({ name, group }) => [name, group]);
    expect(end([app('notes', { status: 'installed' }), memo])).toEqual([['Notes', 'installed']]);
    expect(end([memo])).toEqual([['Notes', 'unclear']]);
    expect(resultRows(rows, answer, { actions: [app('notes', { status: 'installed' })] }, 'Linux')[0].also).toMatchObject([{ name: 'Memo' }]);
  });

  it('wait for the one-time setup when the person said no to it', () => {
    const ran = [app('notes', { status: 'installed' }), app('mail', { status: 'skipped', reason: 'backend_unavailable' })];
    const look = { warnings: [{ code: 'backend_setup_required', message: '1 program needs a setup.' }] };
    expect(after(ran, {}, look)[1]).toMatchObject({ group: 'setup', word: undefined, note: undefined });
    // An engine that says nothing of a setup.
    expect(after(ran)[1]).toMatchObject({ group: 'self', word: undefined, note: 'This computer is not set up for it yet.' });
  });

  it('say what happened to their settings', () => {
    const set = (status: string, reason?: string, message?: string) => ({ configResolutions: [{ moduleId: 'apps.notes', captureId: 'c', status, reason, message }] });
    expect(after([app('notes', { status: 'installed' })], set('skipped', 'a_later_reason', 'The staged payload is gone.'))[0].settings).toBe('The staged payload is gone.');
    const note = (more: object) => after([app('notes', { status: 'installed' })], more)[0].settings;
    expect(note(set('restored'))).toBe('Came along');
    for (const status of ['failed', 'rolled_back', 'rollback_failed']) expect(note(set(status))).toBe('Did not come along');
    expect(note(set('skipped', 'app_running'))).toBe('Close the app, then try again.');
    // Without a reason nobody knows why they stayed out, and they did.
    expect(note(set('skipped'))).toBe('Did not come along');
    // One part came, and another did not: that the engine passed it is no other case than that it failed.
    const two = (...rows: Array<[string, string?]>) => ({ configResolutions: rows.map(([status, reason]) => set(status, reason).configResolutions[0]) });
    for (const other of [['failed'], ['skipped', 'app_running'], ['skipped']] as Array<[string, string?]>) expect(note(two(['restored'], other))).toBe('Came along only in part');
    expect(note(two(['skipped', 'already_up_to_date'], ['failed']))).toBe('Came along only in part');
    expect(note({ configResolutions: [{ ...set('failed').configResolutions[0], cameInPart: true }] })).toBe('Came along only in part');
    expect(note(set('skipped', 'restore_filtered'))).toBe('Left out');
    expect(note({ ...set('restored'), dryRun: true })).toBeUndefined();
    expect(note({})).toBeUndefined();
  });
});

it('does not call settings lost that the lists left out with their app', () => {
  const set = (moduleId: string, reason: string) => ({ moduleId, captureId: 'c', status: 'skipped', reason });
  const run = { settings: undefined, configResolutions: [set('apps.notes', 'target_not_detected'), set('apps.mail', 'target_not_detected')] } as never as Parameters<typeof asLeftOut>[0];
  const asked = ['apps.notes', 'apps.mail'];
  expect(lostSettings(run, asked)).toBe(true);
  expect(asLeftOut(run, ['apps.notes']).configResolutions).toMatchObject([{ reason: 'restore_filtered' }, { reason: 'target_not_detected' }]);
  expect(lostSettings(asLeftOut(run, asked), asked)).toBe(false);
  // Another reason is news, also for these.
  const open = { settings: [set('apps.notes', 'app_running')], configResolutions: undefined } as never as typeof run;
  expect(lostSettings(asLeftOut(open, asked), asked)).toBe(true);
});

describe('ticked settings that the lists of the run left out', () => {
  const row = (id: string, more: object) => ({ id: `apps.${id}`, displayName: `${id[0].toUpperCase()}${id.slice(1)} settings`, ...more });
  const box = (id: string, ticked: boolean) => ({ ids: new Set([id]), ticked });
  const saysOf = (settings: object[], boxes: object[], told: object[] = [], asked = settings.map((one) => (one as { id: string }).id)) =>
    stayedOut({ settings, boxes } as never, { configResolutions: told } as never, asked).map((some) => stayedOutText(some, false));
  const out = (id: string, owners: string[] | undefined = [id]) => row(id, { note: 'Not in this run', owners });
  const WITH = 'To bring them back, set up again with';

  it('are named with what brings them back', () => {
    expect(saysOf([out('notes')], [box('notes', false)])).toEqual([`Settings of Notes did not come back, because you left that app out. ${WITH} it.`]);
    expect(saysOf([out('notes'), out('mail')], [box('notes', false), box('mail', false)])).toEqual([`Settings of Notes and Mail did not come back, because you left those apps out. ${WITH} those apps.`]);
    expect(saysOf(['notes', 'mail', 'paint'].map((id) => out(id)), ['notes', 'mail', 'paint'].map((id) => box(id, false)))).toEqual([`Settings of Notes and 2 others did not come back, because you left those apps out. ${WITH} those apps.`]);
    // Nobody knows whose they are. When every app was in the run, no tick is known to bring them.
    expect(saysOf([row('shared', { note: 'Not in this run' })], [box('paint', false)])).toEqual([`Settings of Shared did not come back, because its app was not in this run. ${WITH} every app.`]);
    expect(saysOf([row('shared', { note: 'Not in this run' })], [box('paint', true)])).toEqual(['Settings of Shared did not come back, because its app was not in this run']);
    // The files came, as the screen said before the run.
    expect(saysOf([row('notes', { partly: 'Its files come along.', owners: ['notes'] })], [box('notes', false)])).toEqual(['Some settings of Notes did not come back, because its app was not in this run']);
  });

  it('are not named when they came, when they were in the run, or when the person took their tick away', () => {
    expect(saysOf([out('notes')], [box('notes', false)], [{ moduleId: 'apps.notes', status: 'restored' }])).toEqual([]);
    expect(saysOf([out('notes')], [box('notes', false)], [{ moduleId: 'apps.notes', status: 'skipped', reason: 'restore_filtered' }])).toHaveLength(1);
    expect(saysOf([row('notes', { owners: ['notes'] })], [box('notes', true)])).toEqual([]);
    expect(saysOf([out('notes')], [box('notes', false)], [], [])).toEqual([]);
  });

  it('are named as what would not come back when the run only tried', () => {
    expect(stayedOutText({ names: ['Notes'], isPart: false, needs: 'its app' }, true)).toBe(`Settings of Notes would not come back, because you left that app out. ${WITH} it.`);
  });
});

describe('ticked settings that the engine did not bring', () => {
  it('are lost when they began and failed, also when the run names no module that it chose', () => {
    const run = (status: string, reason?: string) => ({ configResolutions: [{ moduleId: 'apps.notes', configSetId: 'default', status, reason }] }) as never;
    for (const status of ['failed', 'rolled_back', 'rollback_failed']) expect(lostSettings(run(status, 'commit_failed'), []), status).toBe(true);
    expect(lostSettings(run('skipped', 'app_running'), [])).toBe(false);
    expect(lostSettings(run('skipped', 'app_running'), ['apps.notes'])).toBe(true);
  });

  const row = (id: string, more: object = {}) => ({ id: `apps.${id}`, displayName: `${id[0].toUpperCase()}${id.slice(1)}`, entries: 0, owners: [id], ...more });
  const set = (id: string, status: string, reason?: string, more: object = {}) => ({ moduleId: `apps.${id}`, captureId: `capture-${id}`, configSetId: 'default', status, reason, message: '', remediation: null, targetCandidates: [], ...more });
  const saysOf = (run: object, settings = [row('notes')], asked = settings.map(({ id }) => id), isTry = false) =>
    stayedOut({ settings, boxes: [] } as never, { dryRun: isTry, ...run } as never, asked).map((some) => stayedOutText(some, isTry));
  const noteOf = (run: object, settings: ReturnType<typeof row>[]) => settingsNews(stayedOut({ settings, boxes: [] } as never, run as never, settings.map(({ id }) => id)), [], false)[0].note;

  it('are named with the reason and with what to do', () => {
    const missing = [set('notes', 'skipped', 'target_not_detected')];
    expect(saysOf({ configResolutions: missing })).toEqual(['Settings of Notes did not come back, because Endstate did not find that app here. Install it, start it once, then set up again.']);
    // A missing target alone does not say whether the app was started.
    expect(saysOf({ configResolutions: missing, rows: [{ group: 'installed', action: { id: 'notes' } }] }))
      .toEqual(['Settings of Notes did not come back, because Endstate did not find where they go. Set up again to try once more.']);
    expect(saysOf({ settings: [set('notes', 'skipped', 'app_running')] })).toEqual(['Settings of Notes did not come back. Close the app, then try again.']);
    expect(saysOf({ configResolutions: [set('notes', 'skipped', 'target_collision')] }))
      .toEqual(['Settings of Notes did not come back. Another part of this setup writes the same files. Set up again and leave one of them out.']);
    // After any other word nobody knows. A try is no run, so "planned" is its end.
    for (const word of ['planned', 'a_later_word', 'constructor']) {
      expect(saysOf({ configResolutions: [set('notes', word)] }), word).toEqual(['Endstate did not say whether the settings of Notes came back. Look at them in the app.']);
      expect(lostSettings({ configResolutions: [set('notes', word)] } as never, ['apps.notes']), word).toBe(true);
    }
    expect(saysOf({ configResolutions: [set('notes', 'planned')] }, undefined, undefined, true)).toEqual([]);
    // For a code of a later engine only its own words say why, and what to do.
    expect(saysOf({ configResolutions: [set('notes', 'skipped', 'a_later_reason', { message: 'The disk is full.', remediation: 'Make room, then retry.' })] }))
      .toEqual(['Settings of Notes did not come back. The disk is full. Make room, then retry.']);
    // Its sentence about a set that began to come is the one of the look, and that did not see this.
    const FITS = { message: 'Settings are compatible with the selected target.' };
    expect(saysOf({ configResolutions: [set('notes', 'rolled_back', 'commit_failed', FITS)] }))
      .toEqual(['Settings of Notes did not come back. Endstate could not write all the files. Endstate put back what was there before. Set up again to try once more.']);
    expect(saysOf({ configResolutions: [set('notes', 'rollback_failed', undefined, FITS)] }))
      .toEqual(['Settings of Notes did not come back. Endstate could not put back what was there before, so look at them in the app.']);
    expect(saysOf({ configResolutions: [set('notes', 'failed', 'staging_validation_failed', { configSetId: 'legacy', message: 'The file “keys.reg” has a line that Endstate does not read.' })] }))
      .toEqual(['Settings of Notes did not come back. The file “keys.reg” has a line that Endstate does not read. Set up again to try once more.']);
    expect(saysOf({ warnings: [{ code: 'restore_entries_not_selected', moduleId: 'apps.notes', message: 'This run does not restore these settings of apps.notes.' }] }))
      .toEqual(['Settings of Notes did not come back. This run does not restore these settings of “Notes”.']);
  });

  it('share a line when the reason is one, and say when only a part is missing', () => {
    const missing = (...ids: string[]) => ids.map((id) => set(id, 'skipped', 'target_not_detected'));
    const rows = ['notes', 'mail', 'paint'].map((id) => row(id));
    expect(saysOf({ configResolutions: missing('notes', 'mail') }, rows)).toEqual(['Settings of Notes and Mail did not come back, because Endstate did not find those apps here. Install them, start them once, then set up again.']);
    expect(saysOf({ configResolutions: [...missing('notes', 'mail'), set('paint', 'failed', 'setting_write_failed')] }, rows)).toHaveLength(2);
    expect(saysOf({ configResolutions: [...missing('notes'), set('notes', 'restored')] })[0]).toMatch(/^Some settings of Notes did not come back/);
    // The files of the settings came. A set without a version has a row for them, and then they did not.
    expect(saysOf({ configResolutions: missing('notes') }, [row('notes', { entries: 2 })])[0]).toMatch(/^Some settings of Notes/);
    expect(saysOf({ configResolutions: [set('notes', 'skipped', 'target_not_detected', { configSetId: 'legacy' })] }, [row('notes', { entries: 2 })])[0]).toMatch(/^Settings of Notes/);
  });

  it('are named by file when only the event of the file says it', () => {
    const event = (restoreStatus: string, more: object = {}) => ({ kind: 'restore', app: `file-${restoreStatus}`, name: 'Notes · colours.ini', restoreStatus, ...more });
    // What the program behind the engine says is no sentence for this line.
    expect(saysOf({ appEvents: [event('restored'), event('failed', { secondary: 'open /home/user/x: permission denied' })] })).toEqual(['“Notes · colours.ini” did not come back. Endstate could not write it. Set up again to try once more. If that does not help, use another save.']);
    expect(saysOf({ appEvents: [event('failed', { module: 'apps.notes' })], configResolutions: [set('notes', 'failed', 'setting_write_failed')] })).toHaveLength(1);
  });

  it('have the name of their app first when an older engine gives no set for its files', () => {
    const file = (name: string, restoreStatus: string, more: object = {}) => ({ kind: 'restore', app: name, name: `Notes · ${name}`, file: name, module: 'notes', restoreStatus, ...more });
    const one = { appEvents: [file('a.ini', 'failed'), file('b.ini', 'failed')] };
    expect(saysOf(one)).toEqual(['Settings of Notes did not come back. Set up again to try once more. If that does not help, use another save.']);
    expect(noteOf(one, [row('notes')])).toBe('Endstate could not write “a.ini” and “b.ini”');
    expect(saysOf({ appEvents: [file('a.ini', 'restored'), file('b.ini', 'failed', { cause: 'source_missing' })] })).toEqual(['Some settings of Notes did not come back. Use another save, or make a new one.']);
    // A setting of Windows has a name that says what it is.
    expect(saysOf({ appEvents: [{ kind: 'restore', app: 'theme', name: 'Windows theme', module: 'windows-settings.theme', restoreStatus: 'failed' }] })[0]).toMatch(/^“Windows theme” did not come back\./);
  });

  it('have no advice when nothing can be done', () => {
    expect(saysOf({ configResolutions: [set('notes', 'skipped', 'settings_strategy_unavailable', { message: 'The declared settings writer is unavailable for this config set.', remediation: 'Use apply or rebuild with a supported Home Manager backend.' })] }))
      .toEqual(['Settings of Notes did not come back. This version of Endstate cannot put these settings back here.']);
  });

  it('have what the engine says of their files in the list behind the line, and not on the line', () => {
    const open = 'colours.ini is open in another program. Close it and set up again.';
    const file = (id: string, more: object = {}) => ({ kind: 'restore', app: 'x', module: `apps.${id}`, configSet: 'default', restoreStatus: 'failed', said: open, ...more });
    const listsOf = (run: object, settings = [row('notes')]) => stayedOut({ settings, boxes: [] } as never, run as never, settings.map(({ id }) => id)).map(stayedOutList);
    const run = { configResolutions: [set('notes', 'rolled_back', 'commit_failed')], appEvents: [file('notes'), file('notes'), file('notes', { configSet: 'other', said: 'Of another set.' })] };
    expect(saysOf(run)).toEqual(['Settings of Notes did not come back. Endstate could not write all the files. Endstate put back what was there before. Set up again to try once more.']);
    expect(listsOf(run)).toEqual([[{ name: 'Notes', files: [open] }]]);
    expect(listsOf({ configResolutions: [...run.configResolutions, set('mail', 'restored')], appEvents: [...run.appEvents, file('mail', { said: 'Of another app.' })] })).toEqual(listsOf(run));
    // An app without such words shares the line, and has its place in the list.
    const both = { configResolutions: [set('mail', 'rolled_back', 'commit_failed'), ...run.configResolutions], appEvents: [file('notes')] };
    expect(listsOf(both, [row('mail'), row('notes')])).toEqual([[{ name: 'Mail', files: [] }, { name: 'Notes', files: [open] }]]);
    // A check stopped the set before a file was written, so only the set has the cause.
    const large = 'The check stopped. Cause: colours.ini is too large to be set up, so nothing was changed.';
    expect(listsOf({ configResolutions: [set('notes', 'failed', 'staging_validation_failed', { message: large })] })).toEqual([[{ name: 'Notes', files: ['colours.ini is too large to be set up, so nothing was changed'] }]]);
    // The sentence of a set that began is about the look before it.
    expect(listsOf({ configResolutions: [set('notes', 'failed', 'commit_failed', { message: 'These settings can come.' })] })).toEqual([undefined]);
  });

  it('are named by file when they are plain files, whatever the engine calls their end', () => {
    const file = (name: string, restoreStatus: string, more: object = {}) => ({ kind: 'restore', app: name, file: name, module: 'apps.notes', configSet: 'legacy', restoreStatus, ...more });
    const plain = (id: string, status: string, reason?: string) => set(id, status, reason, { configSetId: 'legacy', message: 'Settings were saved before version checks.' });
    const ended = (row: object, ...appEvents: object[]) => withFileEnds({ configResolutions: [row], appEvents } as never);
    const rows = [row('notes', { entries: 3 })];
    const some = ended(plain('notes', 'rollback_failed'), file('a.ini', 'restored'), file('b.ini', 'failed'), file('c.ini', 'failed'));
    // The app and what to do stand first, and the files below them.
    expect(saysOf(some, rows)).toEqual(['Some settings of Notes did not come back. Set up again to try once more. If that does not help, use another save.']);
    expect(noteOf(some, rows)).toBe('Endstate could not write “b.ini” and “c.ini”');
    expect(saysOf(ended(plain('notes', 'failed'), file('a.ini', 'failed')), rows)).toEqual(['Settings of Notes did not come back. Set up again to try once more. If that does not help, use another save.']);
    const away = ended(plain('notes', 'failed'), file('a.ini', 'failed', { cause: 'source_missing' }));
    expect(saysOf(away, rows)).toEqual(['Settings of Notes did not come back. Use another save, or make a new one.']);
    expect(noteOf(away, rows)).toBe('The save does not have “a.ini”');
    expect(saysOf(ended(plain('notes', 'skipped'), file('a.ini', 'skipped_missing_source')), rows)).toEqual(['Settings of Notes did not come back. The save does not have these files. Use another save, or make a new one.']);
    // One that the setup can go without is no loss beside others that came, and the numbers have it.
    expect(saysOf(ended(plain('notes', 'restored'), file('a.ini', 'restored'), file('b.ini', 'skipped_missing_source')), rows)).toEqual([]);
    expect(noteOf(ended(plain('notes', 'failed'), file('a.ini', 'failed', { cause: 'target_collision' })), rows)).toBe('Endstate could not write “a.ini”');
    // The words of the engine change nothing on the line. They stand behind it.
    const lost = (said: string) => stayedOut({ settings: rows, boxes: [] } as never, ended(plain('notes', 'failed'), file('a.ini', 'failed', { said })) as never, ['apps.notes'])[0];
    expect(stayedOutText(lost('The save does not have this file.'), false)).toBe(stayedOutText(lost('The disk is full.'), false));
    expect(stayedOutList(lost('The disk is full.'))).toEqual([{ name: 'Notes', files: ['“a.ini”: The disk is full'] }]);
    // The line says where to look for the cause, because no code has it.
    const news = (...left: Array<ReturnType<typeof lost>>) => settingsNews(left, [], false).map(({ text, note }) => [text, note]);
    expect(news(lost('The disk is full.'))).toEqual([['Settings of Notes did not come back. Set up again to try once more. If that does not help, use another save.', 'Endstate could not write “a.ini”. The list says why.']]);
    expect(news(lost(''))[0][1]).toBe('Endstate could not write “a.ini”');
    expect(news(lost('The disk is full.'), ...['Mail', 'Paint'].map((name) => ({ names: [name], isPart: false, why: `${name} is open.` })))).toEqual([['Not everything came back: Notes and 2 others', 'The list says why, and what to do']]);
  });

  it('share a line when files of more apps failed, and the list has the files of each', () => {
    const file = (id: string, name: string) => ({ kind: 'restore', app: name, file: name, module: `apps.${id}`, configSet: 'legacy', restoreStatus: 'failed' });
    const run = { configResolutions: ['notes', 'mail'].map((id) => set(id, 'failed', undefined, { configSetId: 'legacy' })), appEvents: [file('notes', 'a.ini'), file('mail', 'b.ini'), file('mail', 'c.ini')] };
    const [left, ...more] = stayedOut({ settings: ['notes', 'mail'].map((id) => row(id, { entries: 2 })), boxes: [] } as never, run as never, ['apps.notes', 'apps.mail']);
    expect(more).toEqual([]);
    expect(stayedOutText(left, false)).toBe('Settings of Notes and Mail did not come back. Endstate could not write all their files. Set up again to try once more. If that does not help, use another save.');
    expect(stayedOutList(left)).toEqual([{ name: 'Notes', files: ['“a.ini”'] }, { name: 'Mail', files: ['“b.ini”', '“c.ini”'] }]);
    // The line has the names of two files, and a list would say no more.
    expect(stayedOutList({ names: ['Mail'], isPart: false, files: [{ missing: [], unwritten: ['b.ini', 'c.ini'] }] })).toBeUndefined();
    expect(stayedOutList({ names: ['Mail'], isPart: false, files: [{ missing: ['a.ini'], unwritten: ['b.ini', 'c.ini'] }] })).toEqual([{ name: 'Mail', files: ['“a.ini”', '“b.ini”', '“c.ini”'] }]);
  });

  it('are named without a reason when the engine gives none, and with both reasons when it has two', () => {
    expect(saysOf({ configResolutions: [set('notes', 'skipped')] })).toEqual(['Settings of Notes did not come back. Endstate did not say why. Set up again to try once more.']);
    const out = [row('notes', { note: 'Not in this run', owners: ['notes'] })];
    expect(stayedOut({ settings: out, boxes: [{ ids: new Set(['notes']), ticked: false }] } as never, { configResolutions: [set('notes', 'skipped', 'restore_filtered'), set('notes', 'failed', 'commit_failed')] } as never, ['apps.notes']).map((some) => stayedOutText(some, false))).toEqual([
      'Some settings of Notes did not come back, because you left that app out. To bring them back, set up again with it.',
      'Some settings of Notes did not come back. Endstate could not write all the files. Set up again to try once more.',
    ]);
  });

  it('are no saved version that stays in the save because another one has its place', () => {
    const version = (raw: string, status: string, reason?: string, more: object = {}) => set('notes', status, reason, { captureId: raw, configSetId: 'default', resolution: 'direct', message: '', sourceInstance: { id: raw, rawVersion: raw }, ...more });
    const came = [version('5.1', 'restored'), version('4.2', 'skipped', 'other_version_chosen', { savedVersions: ['5.1', '4.2'] })];
    expect(saysOf({ configResolutions: came })).toEqual([]);
    expect(lostSettings({ configResolutions: came } as never, ['apps.notes'])).toBe(false);
    const says = (run: object, isTry = false) => settingsNews([], versionNews({ dryRun: isTry, ...run } as never, [row('notes')] as never), isTry).map(({ text }) => text);
    expect(says({ configResolutions: came })).toEqual(['Notes: the settings of version 5.1 came back. Those of version 4.2 are still in the save.']);
    expect(says({ configResolutions: [version('5.1', 'planned'), came[1]] }, true)).toEqual(['Notes: the settings of version 5.1 would come back. Those of version 4.2 would stay in the save.']);

    // Another part of the same settings can have it of that version, and then nothing of it is left.
    expect(says({ configResolutions: [...came, version('4.2', 'restored', undefined, { configSetId: 'other' })] })).toEqual([]);

    // It fits only another folder, and that is no loss either beside one that came.
    const elsewhere = [came[0], { ...came[1], reason: 'only_another_folder_fits' }];
    expect(saysOf({ configResolutions: elsewhere })).toEqual([]);
    expect(says({ configResolutions: elsewhere })).toEqual(['Notes: the settings of version 5.1 came back. Those of version 4.2 are still in the save.']);

    // Without the field the engine does not say that the save has several.
    expect(says({ configResolutions: [came[0], { ...came[1], savedVersions: undefined }] })).toEqual([]);

    // None of them has the place, or the one that has it is damaged.
    expect(saysOf({ configResolutions: ['5.1', '4.2'].map((raw) => version(raw, 'skipped', 'other_version_chosen')) })).toEqual(['Settings of Notes did not come back. The save has several versions of them, and these were not chosen. Set up again and choose a version.']);
    expect(saysOf({ configResolutions: [version('5.1', 'failed', 'payload_integrity_failed'), came[1]] })).toEqual(['Settings of Notes did not come back. The saved files are damaged. Set up again and choose another version.']);
    expect(saysOf({ configResolutions: [version('5.1', 'skipped', 'first_start_needed', { remediation: 'Then run endstate restore --enable-restore.' })] }))
      .toEqual(['Settings of Notes did not come back. Its settings can come back only after a start of the app. Start it once, then set up again.']);
    // The place of plain files can be there already, and the app writes over them at that start.
    const waits = ['notes', 'mail'].map((id) => set(id, 'skipped', 'first_start_needed', { configSetId: 'legacy', resolution: 'legacy_unverified', message: 'The first start would replace these settings.', remediation: 'Then restore its settings alone: endstate restore --enable-restore' }));
    expect(saysOf({ configResolutions: waits.slice(0, 1) })).toEqual(['Settings of Notes did not come back. Its settings can come back only after a start of the app. Start it once, then set up again.']);
    expect(stayedOut({ settings: ['notes', 'mail'].map((id) => row(id)), boxes: [] } as never, { configResolutions: waits } as never, ['apps.notes', 'apps.mail']).map((some) => stayedOutText(some, false)))
      .toEqual(['Settings of Notes and Mail did not come back. Their settings can come back only after a start of these apps. Start them once, then set up again.']);
    expect(saysOf({ configResolutions: [version('5.1', 'skipped', 'app_not_in_setup')] }))
      .toEqual(['Settings of Notes did not come back. This setup does not install the app, and it is not on this computer. Install it, start it once, then set up again.']);
    // One saved version, and only a folder that the app does not use can take it.
    expect(saysOf({ configResolutions: [version('5.1', 'skipped', 'only_another_folder_fits')] }))
      .toEqual(['Settings of Notes did not come back. They fit only the folder of another version of the app. Set up again and choose a version.']);
  });

  it('say of each app what the engine says of its folders, and never that the save has several versions', () => {
    /** The settings of one app, all of version 5.1. The sentences are those of the engine, and no line depends on them. */
    const came = (app: string, more: object) => set(app, 'restored', undefined, {
      captureId: `${app}-5.1`, configSetId: 'default', resolution: 'direct', targetInstanceId: `${app}-5.1`, sourceInstance: { id: '5.1', rawVersion: '5.1' },
      message: 'These settings are from version 5.1, and the folder on this computer is from 6.0. The app may ignore a part of them.', remediation: 'Repeat the command with --restore-target a=b.', ...more,
    });
    const lines = (...sets: object[]) => settingsNews([], versionNews({ configResolutions: sets } as never, [row('notes'), row('mail')] as never), false);

    const newer = { folderVersion: '6.0' };
    expect(lines(came('notes', newer))).toMatchObject([{ id: 'versions-other', text: 'Notes: the settings of version 5.1 are in the folder of version 6.0. Some options may not carry over.', list: undefined }]);
    expect(lines(came('notes', newer), came('mail', newer))).toMatchObject([{
      id: 'versions-other', text: 'The settings of 2 apps are in a folder of another version. Some options may not carry over.',
      list: ['Notes', 'Mail'].map((name) => ({ name, says: ['The settings of version 5.1 are in the folder of version 6.0. Some options may not carry over.'] })),
    }]);

    const unstarted = { installedVersion: '7.0.2', installedWithoutFolder: true };
    expect(lines(came('notes', unstarted), came('mail', unstarted))[0]).toMatchObject({
      id: 'versions-start', text: '2 apps have no folder yet for the settings of their installed version. Start them once, then set up again.',
      list: ['Notes', 'Mail'].map((name) => ({ name, says: ['Version 7.0.2 is installed and has no folder for its settings yet. Start it once, then set up again.'] })),
    });

    const empty = (app: string, fits = true) => ({ unfilledFolders: [{ targetInstanceId: `${app}-7.0`, version: '7.0', ...(fits ? { restoreTarget: `${app}-5.1=${app}-7.0` } : {}) }] });
    expect(lines(came('notes', empty('notes'))).map(({ text }) => text)).toEqual(['Notes: the folder of version 7.0 here got nothing']);
    expect(lines(came('notes', empty('notes', false))).map(({ text }) => text)).toEqual(['Notes: the folder of version 7.0 here got nothing, because no saved version can go there']);
    // Another part of the same settings went there.
    expect(lines(came('notes', empty('notes')), came('notes', { configSetId: 'other', captureId: 'other', targetInstanceId: 'notes-7.0' })).map(({ text }) => text)).toEqual(['Notes: the folder of version 7.0 here got only a part of the settings']);

    // Two apps, and each has something else to say.
    expect(lines(came('notes', newer), came('mail', empty('mail'))).map(({ id }) => id)).toEqual(['versions-other', 'versions-empty']);
    // The engine says none of it in its fields, whatever its sentence is.
    expect(lines(came('notes', {}), came('mail', {}))).toEqual([]);

    // The engine has no field for this advice, so it stands there in its own words, beside the folder that it is about.
    const advice = 'If you use a newer version, start it once and close it. Then restore again.';
    expect(lines(came('notes', { folderVersion: '4.2', remediation: advice }))[0]).toMatchObject({ id: 'versions-other', text: 'Notes: the settings of version 5.1 are in the folder of version 4.2. Some options may not carry over. If you use a newer version, start it once and close it. Then restore again.' });
    expect(lines(came('notes', { remediation: `${advice} To have them there too, run it with --restore-target a=b.` }))[0]).toMatchObject({ id: 'versions-advice', text: 'Notes: if you use a newer version, start it once and close it. Then restore again.' });
    expect(lines(came('notes', { remediation: advice, resolution: 'legacy_unverified' }))).toEqual([]);
  });

  it('are two lines at the most, and the list behind each has every reason and every app', () => {
    const came = (app: string, more: object) => set(app, 'restored', undefined, { captureId: app, resolution: 'direct', targetInstanceId: `${app}-5.1`, sourceInstance: { id: '5.1', rawVersion: '5.1' }, ...more });
    const rows = ['notes', 'mail', 'paint', 'draw', 'maps'].map((name) => row(name));
    const newsOf = (...sets: object[]) => {
      const run = { configResolutions: sets };
      return settingsNews(stayedOut({ settings: rows, boxes: [] } as never, run as never, sets.map((one) => (one as { moduleId: string }).moduleId)), versionNews(run as never, rows as never), false);
    };
    const lost = [set('notes', 'failed', 'commit_failed'), set('mail', 'skipped', 'app_running')];
    const known = [came('paint', { folderVersion: '6.0' }), came('draw', { installedVersion: '7.0.2', installedWithoutFolder: true })];

    // Two facts have the room to say themselves in full.
    expect(newsOf(...lost).map(({ text }) => text)).toEqual([expect.stringMatching(/^Settings of Notes did not come back\. /), expect.stringMatching(/^Settings of Mail did not come back\. /)]);
    expect(newsOf(...known).map(({ id }) => id)).toEqual(['versions-other', 'versions-start']);

    expect(newsOf(...lost, ...known)).toEqual([
      {
        id: 'left-all', title: 'Settings that did not come back', text: 'Not everything came back: Notes and Mail', note: 'The list says why, and what to do',
        list: newsOf(...lost).map(({ text }) => ({ name: text, says: [] })),
      },
      {
        id: 'versions-all', title: 'Versions of settings', text: 'Something to know about the settings of Paint and Draw', note: 'Start Draw once, then set up again',
        list: [
          { name: 'Paint', says: ['The settings of version 5.1 are in the folder of version 6.0. Some options may not carry over.'] },
          { name: 'Draw', says: ['Version 7.0.2 is installed and has no folder for its settings yet. Start it once, then set up again.'] },
        ],
      },
    ]);
    // One of a kind keeps its own words, whatever the other has.
    expect(newsOf(lost[0], ...known).map(({ id }) => id.replace(/-\[.*/, ''))).toEqual(['left', 'versions-all']);
    expect(newsOf(...lost, known[0]).map(({ id }) => id)).toEqual(['left-all', 'versions-other']);
  });

  it('are two copies of one version, and the version is the choice', () => {
    const twin = (copy: string) => set('notes', 'failed', 'target_collision', {
      captureId: copy, configSetId: 'default', resolution: 'direct', sourceInstance: { id: copy, rawVersion: '5.1' }, savedVersions: ['5.1', '5.1'],
      folderChoices: [{ targetInstanceId: 'notes-5.1', version: '5.1', restoreTarget: `${copy}=notes-5.1` }],
    });
    expect(saysOf({ configResolutions: [twin('a'), twin('b')] })).toEqual(['Settings of Notes did not come back. The save has several copies of one version of them, and none was chosen. Set up again and choose a version.']);
    // Another app writes there.
    expect(saysOf({ configResolutions: [twin('a')] })).toEqual(['Settings of Notes did not come back. Another part of this setup writes the same files. Set up again and leave one of them out.']);
  });

  describe('and that the setup writes itself where an app has its settings', () => {
    const PLACE = 'did not come back. The settings of an app of this setup go to the same place, and they come first.';
    const at = (file: string) => `/home/user/.notes/${file}`;
    const own = (file: string, more: object = {}) => ({ kind: 'restore', app: at(file), target: at(file), file, restoreStatus: 'failed', ...more });
    const held = (file: string) => own(file, { cause: 'target_collision' });
    const beside = (file: string) => ({ code: 'restore_entry_beside_module', target: at(file), message: `${at(file)} is not restored, because an app of this setup has its settings at that place, in it or around it. It stays in the setup.`, terminalHint: 'Run the command again with --restore-filter _manifest.' });
    const saidOf = (file: string) => `“${at(file)}” is left out, because the settings of an app go to the same place and come first. It stays in the setup.`;
    const leftOf = (run: object) => stayedOut({ settings: [row('notes')], boxes: [] } as never, run as never, ['apps.notes']);
    const textsOf = (run: object, isTry = false) => leftOf(run).map((some) => stayedOutText(some, isTry));

    it('stand on the line in the words of the app, and with its place behind it', () => {
      const run = { appEvents: [held('a.conf')], warnings: [beside('a.conf')] };
      expect(textsOf(run)).toEqual([`“a.conf” ${PLACE}`]);
      expect(leftOf(run).map(stayedOutList)).toEqual([[{ name: 'Files this setup writes itself', files: [saidOf('a.conf')] }]]);
      expect(textsOf(run, true)[0]).toMatch(/^“a\.conf” would not come back\. The settings of an app/);
      expect(isToldAsLoss(run.warnings[0], leftOf(run), [])).toBe(true);
      // The line has the reason, so nothing sends the person to the list for it.
      expect(settingsNews(leftOf(run), [], false)[0].note).toBeUndefined();
    });

    it('share a line, and another one that failed keeps its own reason and its own advice', () => {
      const run = { appEvents: [held('a.conf'), own('d.conf'), held('b.conf'), own('c.conf', { cause: 'source_missing' })], warnings: [beside('a.conf'), beside('b.conf')] };
      expect(textsOf(run)).toEqual([
        `“a.conf” and “b.conf” ${PLACE}`,
        '“d.conf” did not come back. Endstate could not write it. Set up again to try once more. If that does not help, use another save.',
        '“c.conf” did not come back. The save does not have it. Use another save, or make a new one.',
      ]);
      expect(stayedOutList(leftOf(run)[0])).toEqual([{ name: 'Files this setup writes itself', files: [saidOf('a.conf'), saidOf('b.conf')] }]);
    });

    it('name no app when none is in the way, and give no advice that cannot help', () => {
      const run = { appEvents: [held('a.conf'), held('b.conf')], warnings: [beside('c.conf')] };
      expect(textsOf(run)).toEqual(['“a.conf” and “b.conf” did not come back. Another part of this setup writes to the same place, and Endstate writes neither.']);
      // The warning is about a file that no line has, so it stays a note.
      expect(isToldAsLoss(run.warnings[0], leftOf(run), [])).toBe(false);
      expect(isToldAsLoss(beside('other/a.conf'), leftOf({ appEvents: [held('a.conf')], warnings: [beside('a.conf')] }), [])).toBe(false);
      expect(isToldAsLoss(beside('c.conf'), leftOf({ appEvents: [held('a.conf')], warnings: [beside('a.conf')] }), [])).toBe(false);
      // A long place is cut on screen, and the end of two of them can be the same.
      const [one, two] = ['one', 'two'].map((folder) => `${folder}/${'deep/'.repeat(30)}a.conf`);
      const long = leftOf({ appEvents: [held(one)], warnings: [beside(one)] });
      expect([one, two].map((file) => isToldAsLoss(beside(file), long, []))).toEqual([true, false]);
    });
  });

  it('are as many as there are places, also when two files have one name', () => {
    const own = (target: string, more: object = {}) => ({ kind: 'restore', app: target, target, file: target.split(/[\\/]/).pop(), restoreStatus: 'failed', cause: 'source_missing', ...more });
    const saysOwn = (...appEvents: object[]) => stayedOut({ settings: [], boxes: [] } as never, { appEvents } as never, []).map((some) => stayedOutText(some, false));
    const AWAY = 'did not come back. The save does not have them. Use another save, or make a new one.';
    expect(saysOwn(own('/home/user/.one/settings.json'), own('/home/user/.two/settings.json'))).toEqual([`“.one/settings.json” and “.two/settings.json” ${AWAY}`]);
    expect(saysOwn(own('C:\\Data\\one\\user\\settings.json'), own('C:\\Data\\two\\user\\settings.json'), own('C:\\Data\\demo.json'))).toEqual([`“one\\user\\settings.json” and 2 others ${AWAY}`]);
    expect(saysOwn(own('/home/user/settings.json'), own('/home/user/.two/settings.json'))).toEqual([`“user/settings.json” and “.two/settings.json” ${AWAY}`]);
    // One name can be the end of the place of another one.
    expect(saysOwn(own('/settings.json'), own('/two/settings.json'))).toEqual([`“/settings.json” and “two/settings.json” ${AWAY}`]);
    // Each has a line of its own for its own reason, and the names still tell them apart.
    expect(saysOwn(own('/home/user/.one/settings.json'), own('/home/user/.two/settings.json', { cause: undefined }))).toEqual([
      '“.one/settings.json” did not come back. The save does not have it. Use another save, or make a new one.',
      '“.two/settings.json” did not come back. Endstate could not write it. Set up again to try once more. If that does not help, use another save.',
    ]);
    // Values of the registry have a label, and their place says nothing to a person.
    expect(saysOwn(own('HKCU\\Example\\One', { file: 'Repeat delay' }), own('HKCU\\Example\\Two', { file: 'Repeat delay' }))).toEqual([`“Repeat delay” and “Repeat delay” ${AWAY}`]);
  });

  it('are the files of the setup itself too, when the person ticked those', () => {
    const own = (more: { file?: string; [field: string]: unknown } = {}) => ({ kind: 'restore', app: more.file ?? 'demo.conf', file: 'demo.conf', restoreStatus: 'failed', ...more });
    const saysOwn = (run: object) => stayedOut({ settings: [row('notes')], boxes: [] } as never, { ownModules: ['apps.easel'], ...run } as never, ['apps.notes']).map((some) => stayedOutText(some, false));
    // Another loss does not hide it.
    expect(saysOwn({ configResolutions: [set('notes', 'failed', 'commit_failed')], appEvents: [own()] })[1]).toBe('“demo.conf” did not come back. Endstate could not write it. Set up again to try once more. If that does not help, use another save.');
    expect(saysOwn({ appEvents: [own({ cause: 'target_collision' })] })).toEqual(['“demo.conf” did not come back. Another part of this setup writes to the same place, and Endstate writes neither.']);
    expect(saysOwn({ appEvents: [own({ cause: 'source_missing' }), own({ cause: 'source_missing', file: 'b.conf' })] })).toEqual(['“demo.conf” and “b.conf” did not come back. The save does not have them. Use another save, or make a new one.']);
    // The setup can go without this one. It has no others beside it, so its loss is told as one.
    expect(saysOwn({ appEvents: [own({ restoreStatus: 'skipped_missing_source' }), own({ file: 'b.conf', restoreStatus: 'restored' })] })).toEqual(['“demo.conf” did not come back. The save does not have it. Use another save, or make a new one.']);
    // Those that name an app have a row, although no box has that app.
    expect(saysOwn({ configResolutions: [set('easel', 'skipped', 'target_not_detected', { configSetId: 'legacy' })] }))
      .toEqual(['Files for the app that the setup calls “easel” did not come back, because Endstate did not find that app here. Install it, start it once, then set up again.']);
    expect(saysOwn(withFileEnds({ configResolutions: [set('easel', 'rollback_failed', undefined, { configSetId: 'legacy' })], appEvents: [own({ module: 'apps.easel', configSet: 'legacy' })] } as never)))
      .toEqual(['Some files for the app that the setup calls “easel” did not come back. Set up again to try once more. If that does not help, use another save.']);
    expect(saysOwn({ warnings: [{ code: 'restore_entries_not_selected', moduleId: 'apps.easel', message: 'This run does not restore these settings.' }] }))
      .toEqual(['Files for the app that the setup calls “easel” did not come back. This run does not restore these settings.']);
    expect(saysOwn({ ownModules: [], configResolutions: [set('easel', 'skipped', 'restore_filtered')] })).toEqual([]);
  });

  it('are none that came, that were there already, that the person did not tick, or that a try cannot find yet', () => {
    for (const [status, reason] of [['restored'], ['skipped', 'already_up_to_date'], ['skipped', 'restore_not_enabled']]) expect(saysOf({ configResolutions: [set('notes', status, reason)] })).toEqual([]);
    expect(saysOf({ configResolutions: [set('notes', 'skipped', 'target_not_detected')] }, [row('notes')], [])).toEqual([]);
    expect(saysOf({ configResolutions: [set('notes', 'skipped', 'target_not_detected')] }, undefined, undefined, true)).toEqual([]);
  });
});

it('has an app in the progress whose look failed, because the run gets it', () => {
  const { rows } = before({ apps: [app('notes', { status: 'failed', message: 'The package manager is busy.' }), app('mail')] });
  expect(progressRows(rows, [event('notes', 'installed')]).map(({ key, state }) => [key, state])).toEqual([['notes', 'done'], ['mail', 'waiting']]);
});

it('leaves out of the progress what the person left out', () => {
  const look = fakeLook(SETUP);
  const { rows } = before(SETUP, choose(look, { untick: ['mail'] }));
  expect(progressRows(rows, []).map(({ key }) => key)).toEqual(['notes']);
});

it.each<[string | undefined, string]>([
  ['/home/user/.notes/local.ini', '“local.ini”'], ['C:\\Users\\user\\notes\\', '“notes”'], ['HKCU\\Software\\Example', ''], [undefined, ''],
])('names the file of a warning by its place %s', (target, name) => {
  expect(heldFile({ code: 'restore_entry_beside_module', message: 'x', target })).toBe(name);
});
