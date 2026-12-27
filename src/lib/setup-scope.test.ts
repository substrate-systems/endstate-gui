import { describe, expect, it } from 'vitest';
import { choose, fakeLook } from '@/test/fake-look';
import type { FakeSetup } from '@/test/fake-setup-engine';
import type { ApplyAction, RunScope } from '@/types';
import { NO_CHOICES } from './setup-choices';
import { isEmptyScope, needsEveryApp, runScope, scopeArgs } from './setup-scope';

const WORD = '_manifest';
const app = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', status: 'to_install', ...rest });
const skipped = (id: string, reason: string, rest: Partial<ApplyAction> = {}) => app(id, { status: 'skipped', reason, ...rest });

/** The scope after a person changed the boxes of these ids. */
function scopeWith(setup: ApplyAction[] | FakeSetup, person: Parameters<typeof choose>[1] = {}): RunScope {
  const look = fakeLook(Array.isArray(setup) ? { apps: setup } : setup);
  return runScope(look.answer, choose(look, person));
}

describe('runScope', () => {
  const ofNotes = [{ id: 'apps.notes', owners: ['notes'] }];
  const own = [{ type: 'copy', target: '/etc/demo' }];

  it('names every app and every setting, also when everything is ticked', () => {
    expect(scopeWith({ apps: [app('notes'), app('player', { status: 'present' })], modules: ofNotes }, { restores: true }))
      .toEqual({ onlyAppIds: ['notes', 'player', 'apps.notes'], everyApp: true, selectedModules: ['apps.notes'] });
  });

  it('brings the settings of an app that is here also when its box is empty, and of an app that is not here never', () => {
    const left = (status: string) => scopeWith({ apps: [app('notes', { status }), app('player')], modules: ofNotes }, { restores: true, untick: ['notes'] });
    expect(left('present')).toEqual({ onlyAppIds: ['player', 'apps.notes'], everyApp: false, selectedModules: ['apps.notes'] });
    expect(left('to_install')).toEqual({ onlyAppIds: ['player'], everyApp: false, selectedModules: [] });
  });

  it('runs settings alone when no app is ticked', () => {
    const settings = { apps: [app('notes', { status: 'present' })], modules: ofNotes };
    expect(scopeWith(settings, { restores: true, untick: ['notes'] }).onlyAppIds).toEqual(['apps.notes']);
    expect(scopeWith({ apps: [], modules: [{ id: 'apps.notes' }] }, { restores: true })).toEqual({ onlyAppIds: ['apps.notes'], everyApp: true, selectedModules: ['apps.notes'] });
  });

  it('has a row that the engine made for settings only with those settings', () => {
    const apps = [app('player'), app('notes', { ref: null, driver: 'manual', status: 'present', standsFor: 'apps.notes' })];
    expect(scopeWith({ apps, modules: ofNotes }).onlyAppIds).toEqual(['player']);
    expect(scopeWith({ apps, modules: ofNotes }, { restores: true }).onlyAppIds).toEqual(['player', 'notes', 'apps.notes']);
    expect(scopeWith({ apps, modules: ofNotes }, { restores: true, settings: { notes: false } }).onlyAppIds).toEqual(['player']);
  });

  it('has an app that waits for a yes only with its tick', () => {
    const place = { ref: null, driver: 'manual', manual: { verifyPath: '//server/tool' } };
    for (const waiting of [
      app('tool', { otherSource: 'example-feed' }), skipped('tool', 'backend_unavailable', { otherSource: 'example-feed' }),
      skipped('tool', 'filtered', { otherSource: 'example-feed' }), skipped('tool', 'network_path_not_checked', place),
    ]) {
      expect(scopeWith([app('notes'), waiting])).toMatchObject({ onlyAppIds: ['notes'], everyApp: false });
      expect(scopeWith([app('notes'), waiting], { tick: ['tool'] })).toMatchObject({ onlyAppIds: ['notes', 'tool'], everyApp: true });
    }
  });

  it('has a skipped app only when it waits for the one-time setup, and then with its tick', () => {
    const rest = ['unsupported_on_linux', 'excluded_by_profile', 'filtered', 'duplicate_package', 'a_later_reason'].map((reason) => skipped(reason, reason));
    const apps = [app('notes'), skipped('player', 'backend_unavailable'), ...rest];
    expect(scopeWith(apps)).toMatchObject({ onlyAppIds: ['notes', 'player'], everyApp: true });
    expect(scopeWith(apps, { untick: ['player'] })).toMatchObject({ onlyAppIds: ['notes'], everyApp: false });
  });

  it('gives a second entry no way into the run past the box of the first', () => {
    const first = app('player', { otherSource: 'example-feed' });
    expect(scopeWith([app('notes'), first, skipped('again', 'duplicate_package', { ref: 'Example.player' })]).onlyAppIds).toEqual(['notes']);
  });

  it('gives a list while a no is stored, also when its app has no box now or is gone', () => {
    const from = choose(fakeLook({ apps: [app('notes'), app('player')] }), { untick: ['player'] });
    for (const rest of [[skipped('player', 'unsupported_on_linux')], []]) {
      expect(scopeWith([app('notes'), ...rest], { from })).toMatchObject({ onlyAppIds: ['notes'], everyApp: false });
    }
  });

  it('gives both lists for the own files of a setup too', () => {
    const setup = { apps: [app('notes'), app('player')], modules: ofNotes, own };
    expect(scopeWith(setup, { restores: true, own: true })).toEqual({ onlyAppIds: ['notes', 'player', 'apps.notes'], everyApp: true, selectedModules: ['apps.notes'], ownWord: WORD });
    expect(scopeWith(setup, { restores: true, own: true, untick: ['player'] })).toMatchObject({ onlyAppIds: ['notes', 'apps.notes'], selectedModules: ['apps.notes'], ownWord: WORD });
    expect(scopeWith(setup, { restores: true }).selectedModules).toEqual(['apps.notes']);
    expect(scopeWith(setup, { own: true }).selectedModules).toEqual([]);
    // Nothing here is left out, and the engine takes no empty list.
    expect(scopeWith({ apps: [], own }, { restores: true, own: true })).toEqual({ everyApp: true, selectedModules: [], ownWord: WORD });
  });

  it('gives no list with an id that the list cannot carry', () => {
    expect(scopeWith([app('notes'), app('a,b')])).toEqual({ everyApp: true, selectedModules: [] });
    const waits = scopeWith([app('notes'), app('tool ', { otherSource: 'example-feed' })]);
    expect([waits, needsEveryApp(waits)]).toEqual([{ everyApp: false, selectedModules: [] }, true]);
  });

  it('is empty when no box is ticked', () => {
    expect(isEmptyScope(scopeWith([app('notes'), app('player')], { untick: ['notes', 'player'] }))).toBe(true);
    expect(isEmptyScope(runScope(null, NO_CHOICES))).toBe(false);
  });

  it('names the entries of a row that joins several', () => {
    const module = { mapping: { moduleId: 'apps.player' } } as unknown as Partial<ApplyAction>;
    const apps = [app('notes'), app('player', module), app('player-store', { ...module, driver: 'chocolatey' })];
    expect(scopeWith(apps).onlyAppIds).toEqual(['notes', 'player', 'player-store']);
    expect(scopeWith(apps, { untick: ['player'] }).onlyAppIds).toEqual(['notes']);
  });
});

describe('scopeArgs', () => {
  const scope: RunScope = { onlyAppIds: ['notes', 'player'], everyApp: true, selectedModules: ['apps.notes'], ownWord: WORD };
  const only = ['--only', 'notes,player'];
  const filter = ['--restore-filter', `apps.notes,${WORD}`];

  it('gives a look, a run and a check the same lists', () => {
    const target = ['--restore-target', 'one=two'];
    expect(scopeArgs({ ...scope, restoreTargets: [{ captureId: 'one', targetInstanceId: 'two' }] }, 'apply')).toEqual(['--enable-restore', ...target, ...filter, ...only]);
    expect(scopeArgs(scope, 'verify')).toEqual([...filter, ...only]);
  });

  it('asks for no settings when there are none in the scope', () => {
    const none = { ...scope, selectedModules: [], ownWord: undefined, restoreTargets: [{ captureId: 'one', targetInstanceId: 'two' }] };
    expect(scopeArgs(none, 'apply')).toEqual(only);
    expect(scopeArgs(none, 'verify')).toEqual(['--no-restore', ...only]);
  });

  it('starts nothing with a text that would name more than one thing in a list, or the word of the engine', () => {
    for (const command of ['apply', 'verify'] as const) {
      for (const id of [`apps.notes,${WORD}`, WORD, 'apps.notes ', '']) {
        expect(() => scopeArgs({ ...scope, selectedModules: [id] }, command), `${command}: ${id}`).toThrow(/does not accept/);
      }
      expect(() => scopeArgs({ ...scope, onlyAppIds: ['notes', 'player,other'] }, command), command).toThrow(/comma/);
    }
  });

  it('starts nothing with an empty list, and nothing that leaves out what no list can leave out', () => {
    for (const command of ['apply', 'verify'] as const) {
      expect(() => scopeArgs({ ...scope, onlyAppIds: [], everyApp: false }, command)).toThrow('No app is selected. Select an app and try again.');
      expect(() => scopeArgs({ everyApp: false, selectedModules: [] }, command)).toThrow('Endstate cannot leave out apps of this setup. Select all apps and try again.');
    }
    expect(scopeArgs({ everyApp: true, selectedModules: [] }, 'apply')).toEqual([]);
  });
});
