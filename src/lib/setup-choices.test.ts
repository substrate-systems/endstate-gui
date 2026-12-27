import { describe, expect, it } from 'vitest';
import type { ApplyAction, RestoreEntryRow } from '@/types';
import { allEntries } from './join-apps';
import { NO_CHOICES, appBoxes, forgetApps, hasBox, isOwnTicked, isTicked, lostTicks, tickBoxes, tickOwn, type SetupChoices } from './setup-choices';
import type { SetupAnswer } from './setup-look';

const app = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', status: 'to_install', ...rest });
const feed = (id: string, source = 'example-feed') => app(id, { ref: `${source}/${id}`, otherSource: source });
const answerOf = (rest: Partial<SetupAnswer>): SetupAnswer => ({ manifestHash: 'a', networkPaths: [], ownWord: '_manifest', runningOnUnix: false, actions: [], ...rest });
const boxesOf = (...actions: ApplyAction[]) => appBoxes({ actions });
const settingsRow = (rest: Partial<ApplyAction> = {}) => app('settings-row', { ref: null, driver: 'manual', standsFor: 'apps.settings-row', ...rest });
const ticks = (choices: SetupChoices, ...actions: ApplyAction[]) => boxesOf(...actions).map((box) => isTicked(box, choices));

/** Every reason that the engine has for a row that it skips, and one that this app does not know. */
const REASONS = [
  'excluded_by_profile', 'consent_required', 'unfree_consent_required', 'alternative_not_available', 'no_package_identity', 'manual_required',
  'unsupported_on_linux', 'unsupported_on_macos', 'duplicate_package', 'filtered', 'backend_unavailable', 'network_path_not_checked', 'not_checked', 'a_later_reason',
];
const placeAt = (verifyPath: string) => ({ ref: null, driver: 'manual', status: 'skipped', reason: 'network_path_not_checked', manual: { verifyPath } });

describe('appBoxes', () => {
  it('gives a box to each app that a tick decides on', () => {
    const boxes = boxesOf(
      app('one'), app('here', { status: 'present' }), feed('two'), app('gone', { status: 'skipped', reason: 'unsupported_on_linux' }),
      settingsRow(), app('self', { status: 'present', thisApp: true }),
      app('again', { status: 'skipped', reason: 'duplicate_package', otherSource: 'example-feed' }),
      app('wait', { status: 'skipped', reason: 'filtered', otherSource: 'example-feed' }),
      app('left', { status: 'skipped', reason: 'filtered' }), app('later', { status: 'skipped', reason: 'backend_unavailable' }),
    );
    expect(boxes.map(({ ids, startsTicked }) => [[...ids].join(), startsTicked])).toEqual([['one', true], ['here', true], ['two', false], ['wait', false], ['later', true]]);
  });

  it('gives apps that share an id one box, which waits when one of them waits', () => {
    const [box] = boxesOf(app('one'), feed('one'));
    expect([box.rows.length, box.startsTicked]).toEqual([2, false]);
  });
});

describe('hasBox', () => {
  // The run can still get these: after a yes, or after the one-time setup.
  const comes = (reason: string, rest: Partial<ApplyAction>) => ['backend_unavailable', 'network_path_not_checked'].includes(reason)
    || (['filtered', 'not_checked', 'a_later_reason'].includes(reason) && !!rest.otherSource);

  it.each(REASONS)('gives a row that the engine skips for %s a box only when a run can get it', (reason) => {
    for (const rest of [{}, { otherSource: 'example-feed' }]) {
      expect(hasBox(app('one', { ...rest, status: 'skipped', reason })), JSON.stringify(rest)).toBe(comes(reason, rest));
    }
  });

  it.each(REASONS)('gives a joined row a box for any entry that is not skipped, beside one that is skipped for %s', (reason) => {
    const skipped = app('one', { status: 'skipped', reason });
    for (const status of ['to_install', 'present', 'failed', 'unknown', 'installed']) {
      for (const entries of [[skipped, app('two', { status })], [app('two', { status }), skipped]]) {
        const row = { ...entries[0], entries };
        expect(hasBox(row), status).toBe(true);
        expect(allEntries(boxesOf(row).flatMap(({ rows }) => rows))).toEqual(entries);
      }
    }
  });
});

describe('a tick', () => {
  it('counts for what the row said and for nothing else', () => {
    const yes = tickBoxes(NO_CHOICES, boxesOf(feed('two')), true);
    expect(ticks(yes, feed('two'))).toEqual([true]);
    for (const other of [feed('two', 'example-other'), { ...feed('two'), ref: 'example-feed/three' }]) expect(ticks(yes, other)).toEqual([false]);
    // One app more behind the same id.
    expect(ticks(yes, feed('two'), feed('two', 'example-other'))).toEqual([false]);
    // From the standard source it needs no tick.
    expect(ticks(yes, app('two'))).toEqual([true]);
  });

  it('that a person took away stays away, whatever the setup says now', () => {
    const no = tickBoxes(NO_CHOICES, boxesOf(app('one')), false);
    for (const now of [app('one'), app('one', { ref: 'Example.other' }), feed('one')]) expect(ticks(no, now)).toEqual([false]);
  });

  it.each([
    ['another package manager', { driver: 'chocolatey' }], ['another version', { version: '2' }], ['another list of packages', { source: 'msstore' }],
    ['another place on a network', placeAt('//server/other')],
  ])('counts no more for %s', (_, rest) => {
    const before = 'manual' in rest ? app('one', placeAt('//server/tool')) : app('one', { otherSource: 'example-feed' });
    const yes = tickBoxes(NO_CHOICES, boxesOf(before), true);
    expect(ticks(yes, before)).toEqual([true]);
    expect(ticks(yes, { ...before, ...rest })).toEqual([false]);
    // The version that is here is no part of what the person gets.
    expect(ticks(tickBoxes(NO_CHOICES, boxesOf({ ...before, status: 'present' }), true), { ...before, status: 'present', version: '3' })).toEqual([true]);
  });

  it('on the own files counts for their rows and their places on a network', () => {
    const own = [{ type: 'copy', target: '/etc/demo', source: './demo' }];
    const ofApp = { type: 'copy', module: 'apps.notes', target: '/home/user/.notes' };
    const yes = tickOwn(NO_CHOICES, answerOf({ restoreEntries: own }), true);
    // That a run brings the row, or leaves it out, is no part of what it says.
    for (const same of [own, [ofApp, ...own], [{ ...own[0], selected: false }]] as RestoreEntryRow[][]) expect(isOwnTicked(answerOf({ restoreEntries: same }), yes)).toBe(true);
    for (const now of [
      { restoreEntries: [{ ...own[0], source: './other' }] }, { restoreEntries: [...own, { type: 'delete-glob' }] }, { restoreEntries: own, networkPaths: ['//server/demo'] }, {},
    ]) {
      expect(isOwnTicked(answerOf(now), yes)).toBe(false);
      expect(lostTicks(answerOf(now), yes)).toBe(true);
    }
  });
});

describe('lostTicks', () => {
  const lost = (choices: SetupChoices, ...actions: ApplyAction[]) => lostTicks(answerOf({ actions }), choices);
  const yes = tickBoxes(NO_CHOICES, boxesOf(app('one'), feed('two')), true);

  it('is true when a box that the person ticked is empty now', () => {
    expect(lost(yes, app('one'), feed('two', 'example-other'))).toBe(true);
    expect(lost(yes, feed('one'), feed('two'))).toBe(true);
  });

  it('is false as long as each tick of the person counts, and when nobody ticked', () => {
    for (const now of [[app('one'), feed('two')], [app('one', { ref: 'Example.other' }), app('two')], [feed('two')]]) expect(lost(yes, ...now)).toBe(false);
    expect(lost(NO_CHOICES, feed('two', 'example-other'))).toBe(false);
    // The person took the tick away, or chose another match.
    expect(lost(tickBoxes(yes, boxesOf(feed('two')), false), app('one'), feed('two', 'example-other'))).toBe(false);
    expect(lost(forgetApps(yes, new Set(['two'])), app('one'), feed('two', 'example-other'))).toBe(false);
  });
});
