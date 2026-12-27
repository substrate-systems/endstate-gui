import { describe, expect, it } from 'vitest';
import { choose, fakeLook, lookAgain } from '@/test/fake-look';
import type { FakeModule, FakeSetup } from '@/test/fake-setup-engine';
import type { ApplyAction, RunScope } from '@/types';
import { allEntries, entriesOf } from './join-apps';
import { appBoxes, isTicked } from './setup-choices';
import { covers, lookBeforeRun, setupScreen, type Look } from './setup-look';
import { setupRows } from './setup-rows';
import { isEmptyScope } from './setup-scope';
import { appModuleKey } from './settings-kind';

/** Numbers that look like chance and are the same in each run. */
function chance(seed: number) {
  let state = seed;
  const next = (choices: number): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * choices);
  };
  return { next, pick: <T,>(items: readonly T[]): T => items[next(items.length)], some: <T,>(items: readonly T[]): T[] => items.filter(() => next(2) === 0) };
}

const IDS = ['browser', 'Browser', 'notes', 'player', 'tool', 'ed\uFFFDtor', 'apps.notes'];
const REASONS = ['excluded_by_profile', 'unsupported_on_linux', 'duplicate_package', 'filtered', 'backend_unavailable', 'manual_required', 'a_later_reason'];

/** A setup with ids that repeat, settings for apps that are not there, own files, and rows of every kind. */
function setupFor(seed: number): FakeSetup {
  const { next, pick, some } = chance(seed);
  const entry = (): ApplyAction => {
    const id = pick(IDS);
    if (next(6) === 0) return { id, driver: 'manual', status: pick(['present', 'to_install', 'skipped']), ref: null, manual: { verifyPath: '~/.demo' } };
    return {
      id, ref: pick([`Example.${id}`, 'example-tool', null]), driver: pick(['winget', 'chocolatey', 'nix', 'brew']),
      ...(next(3) === 0 ? { status: 'skipped', reason: pick(REASONS) } : { status: pick(['to_install', 'to_install', 'present', 'failed']) }),
      ...(next(5) === 0 ? { otherSource: 'example-feed' } : {}), ...(next(6) === 0 ? { source: 'msstore' } : {}), ...(next(3) === 0 ? { name: 'Example' } : {}),
    };
  };
  const apps = Array.from({ length: next(6) }, entry);
  const modules = some(['apps.browser', 'apps.notes', 'apps.player', 'desktop.clock']).map((id): FakeModule => ({
    id, owners: apps.filter((app) => `apps.${app.id}` === id && app.ref).map((app) => app.id), ...(next(4) === 0 ? { settings: [{ id: `${id}.theme` }] } : {}),
    ...(next(4) === 0 ? { fails: pick(['migration_path_missing', 'target_not_detected', 'settings_strategy_unavailable', 'setting_owner_unavailable']) } : {}), ...(next(5) === 0 ? { home: true } : {}),
  }));
  const forSettings = modules.filter(({ owners }) => owners!.length === 0 && next(2) === 0).map(({ id }): ApplyAction => ({ id: `row-${id}`, ref: '', driver: 'manual', status: 'present', standsFor: id }));
  return {
    apps: [...apps, ...forSettings], modules,
    own: some([{ type: 'copy', target: '/etc/demo' }, { type: 'home-manager', source: './home' }, { type: 'config-set', claimedModule: 'apps.unlisted' }]),
  };
}

const seeds = Array.from({ length: 400 }, (_, index) => index + 1);

/** A person who ticks what they like. */
function person(setup: FakeSetup, seed: number) {
  const { next, some } = chance(seed + 7919);
  const look = fakeLook(setup);
  const ids = appBoxes(look.answer).map(({ ids: [id] }) => id);
  const settings = Object.fromEntries(some(setup.modules!).map(({ id }) => [appModuleKey(id), next(2) === 0]));
  return { look, choices: choose(look, { tick: some(ids), untick: some(ids), restores: next(2) === 0, own: next(2) === 0, settings }) };
}

/** The engine refuses an id that the setup does not have. */
const namesOnly = (scope: RunScope, { apps, modules = [] }: FakeSetup): RunScope =>
  ({ ...scope, ...(scope.onlyAppIds ? { onlyAppIds: scope.onlyAppIds.filter((id) => [...apps, ...modules].some((row) => row.id === id)) } : {}) });

describe('for any setup', () => {
  it('each app has a row on screen, and each app that a run changes has a box', () => {
    for (const seed of seeds) {
      const setup = setupFor(seed);
      const { answer } = fakeLook(setup);
      const { events, actionOf } = setupRows([], answer.actions);
      const visible = new Set(events.filter(({ kind }) => kind !== 'settings-only').flatMap((event) => entriesOf(actionOf.get(event)!)).map(({ id, ref }) => JSON.stringify([id, ref])));
      const boxed = new Set(appBoxes(answer).flatMap(({ ids }) => [...ids]));
      for (const { id, ref, status, standsFor } of setup.apps) {
        expect(visible.has(JSON.stringify([id, ref])), `seed ${seed}: ${id}`).toBe(!standsFor);
        if (!standsFor && status === 'to_install') expect(boxed.has(id), `seed ${seed}: ${id}`).toBe(true);
      }
    }
  });

  it('an id is in the list only with a ticked box, or for settings that the person chose', () => {
    for (const seed of seeds) {
      const { look: { answer }, look, choices } = person(setupFor(seed), seed);
      const { scope, settings } = setupScreen(look, choices);
      const approved = new Set(appBoxes(answer).filter((box) => isTicked(box, choices)).flatMap(({ ids }) => [...ids]));
      const chosen = new Set(scope.selectedModules);
      expect(settings.filter(({ ticked }) => ticked && choices.restores).map(({ id }) => id), `seed ${seed}`).toEqual([...chosen].filter((id) => id !== '_manifest'));
      for (const id of scope.onlyAppIds ?? []) {
        const rows = allEntries(answer.actions)!.filter((entry) => entry.id === id);
        expect(rows.some((entry) => !entry.standsFor) ? approved.has(id) : chosen.has(rows[0]?.standsFor ?? id), `seed ${seed}: ${id}`).toBe(true);
      }
      // Every app that the person approved is in the run.
      if (scope.onlyAppIds) for (const id of approved) expect(scope.onlyAppIds, `seed ${seed}`).toContain(id);
    }
  });

  it('the rows and the boxes are the same with every list, and a second press never looks again', async () => {
    let runs = 0;
    for (const seed of seeds) {
      const setup = setupFor(seed);
      const { look, choices } = person(setup, seed);
      if (isEmptyScope(setupScreen(look, choices).scope)) continue;
      const first = await lookBeforeRun(look, choices, async () => lookAgain(look, choices, setup).answer);
      const [before, after] = [look, first.look].map((shown) => setupScreen(shown, choices));
      const stateOf = ({ boxes, settings }: typeof before) => [boxes.map(({ ids, ticked }) => [[...ids], ticked]), settings.map(({ id, ticked, why }) => [id, ticked, why])];
      expect(stateOf(after), `seed ${seed}`).toEqual(stateOf(before));
      expect([after.scope, after.lostTicks, covers(first.look, after.scope)], `seed ${seed}`).toEqual([before.scope, before.lostTicks, true]);
      await expect(lookBeforeRun(first.look, choices, () => Promise.reject(new Error(`seed ${seed}: a second look`)))).resolves.toMatchObject({ isReady: true });
      runs += 1;
    }
    expect(runs).toBeGreaterThan(250);
  });

  it('the second press starts the run, whatever the first look found', async () => {
    let waits = 0;
    for (const seed of seeds) {
      const { look, choices } = person(setupFor(seed), seed);
      // Between the look on screen and the press something else happened to the setup: rows went, came and changed.
      const [before, other] = [setupFor(seed), setupFor(seed + 50000)];
      const now = { apps: [...before.apps.slice(1), ...other.apps.slice(0, 2)], modules: other.modules, own: seed % 3 ? before.own : other.own };
      const ask = async (scope?: RunScope) => fakeLook(now, scope && namesOnly(scope, now)).answer;
      const isEmpty = (shown: Look) => isEmptyScope(namesOnly(setupScreen(shown, choices).scope, now));
      if (isEmpty(look)) continue;
      const first = await lookBeforeRun(look, choices, ask);
      if (first.isReady || isEmpty(first.look)) continue;
      waits += 1;
      await expect(lookBeforeRun(first.look, choices, () => Promise.reject(new Error(`seed ${seed}: a second look`)))).resolves.toMatchObject({ isReady: true });
    }
    expect(waits).toBeGreaterThan(80);
  });
});
