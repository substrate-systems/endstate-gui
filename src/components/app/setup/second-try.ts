/** A part of a run once more, beside its result: which part, whether it is still what the person approved, and both results as one. */
import type { ApplyAction, RunScope } from '@/types';
import { additionId, afterSecond, allCame } from '@/lib/additions';
import { allEntries, entriesOf, networkPlaceOf } from '@/lib/join-apps';
import { appModuleKey } from '@/lib/settings-kind';
import type { SetupAnswer } from '@/lib/setup-look';
import type { SettingsRow } from '@/lib/setup-settings';
import type { ApplyResult } from '../intent/setup-flow';
import type { AppRow } from './app-rows';
import { needsALook } from './look-first';

export interface SecondTry {
  /** The apps to install, by the ids of the setup. */
  ids: ReadonlySet<string>;
  /** The settings to bring. */
  modules: readonly string[];
}

const isSame = (one: string) => (other: string | undefined) => !!other && appModuleKey(one) === appModuleKey(other);
const isIn = (modules: readonly string[], id: string | undefined): boolean => modules.some((module) => isSame(module)(id));

/** The part of these apps and settings. The settings of an app that did not install come with it. */
export function partOf(apps: readonly AppRow[], modules: readonly string[], scope: RunScope, settings: readonly SettingsRow[]): SecondTry {
  const ids = new Set(apps.flatMap(({ action }) => entriesOf(action).map(({ id }) => id)));
  const theirs = settings.filter(({ id, owners }) => isIn(scope.selectedModules, id) && owners?.some((owner) => ids.has(owner))).map(({ id }) => id);
  return { ids, modules: [...new Set([...modules, ...theirs])] };
}

/** The lists for the engine. Null when it took no list from this setup, so that only the whole setup can run again. */
export function scopeOf({ ids, modules }: SecondTry, scope: RunScope, answer: SetupAnswer, settings: readonly SettingsRow[]): RunScope | null {
  if (!scope.onlyAppIds) return null;
  const captures = new Set(settings.filter(({ id }) => isIn(modules, id)).flatMap((row) => row.captures.map(({ captureId }) => captureId)));
  const targets = (scope.restoreTargets ?? []).filter(({ captureId }) => captures.has(captureId));
  const standsFor = new Set((allEntries(answer.actions) ?? []).filter((entry) => isIn(modules, entry.standsFor)).map(({ id }) => id));
  const list = scope.onlyAppIds.filter((id) => ids.has(id) || standsFor.has(id) || isIn(modules, id));
  // An app that is here brings no work. It stays in the list for its settings, which the engine finds through it.
  const owners = settings.filter(({ id }) => isIn(modules, id)).flatMap((row) => row.owners ?? []).filter((id) => scope.onlyAppIds!.includes(id));
  // What the first run could not add without these apps.
  const waited = new Set((answer.additions ?? []).filter(({ afterApp }) => !!afterApp && ids.has(afterApp)).map(additionId));
  const additions = (scope.additions ?? []).filter((id) => waited.has(id));
  const onlyAppIds = [...new Set([...list, ...owners, ...modules.filter((id) => !owners.length && !list.some(isSame(id)))])];
  return onlyAppIds.length === 0 ? null : { onlyAppIds, everyApp: false, selectedModules: scope.selectedModules.filter((id) => isIn(modules, id)), ...(targets.length > 0 ? { restoreTargets: targets } : {}), ...(additions.length > 0 ? { additions } : {}) };
}

const offerOf = (entry: ApplyAction): string => JSON.stringify([entry.ref, entry.driver, entry.source, entry.otherSource, entry.version, networkPlaceOf(entry)]);
/** What stands for an app that needs nothing any more. */
// nosemgrep: ep-word-set-hint-js -- the engine's codes for one state, not free text
const HERE: ReadonlySet<string> = new Set(['present', 'installed']);
const byId = (actions: ApplyAction[] | undefined): Map<string, ApplyAction> => new Map((allEntries(actions) ?? []).map((entry) => [entry.id, entry]));

/**
 * What the new look says of these apps. `install`: the same package from the same source comes, as the person approved
 * it. `here`: none is left to install. `same`: nothing changed, and Endstate still cannot install it. `other`:
 * something changed, and the person has to see it first.
 */
export function offerNow({ ids }: SecondTry, before: SetupAnswer, now: SetupAnswer): 'install' | 'here' | 'same' | 'other' {
  const [old, next] = [byId(before.actions), byId(now.actions)];
  const entries = [...ids].flatMap((id) => old.get(id) ?? []);
  const open = entries.filter(({ id }) => !HERE.has(next.get(id)?.status ?? ''));
  if (open.length === 0) return 'here';
  const isAs = (status?: string) => open.every((entry) => {
    const now = next.get(entry.id);
    return !!now && offerOf(now) === offerOf(entry) && (status ? now.status === status : now.status === entry.status && now.reason === entry.reason);
  });
  return isAs('to_install') ? 'install' : isAs() ? 'same' : 'other';
}

/** The rows of the engine for apps that are here now, put into the result of the run. */
export function withNews(first: ApplyResult, actions: ApplyAction[] | undefined, ids: ReadonlySet<string>): ApplyResult {
  const next = actions?.filter((row) => entriesOf(row).some(({ id }) => ids.has(id))) ?? [];
  return {
    ...first,
    actions: first.actions?.map((row) => next.find((other) => entriesOf(other).some(({ id }) => entriesOf(row).some((entry) => entry.id === id && ids.has(id)))) ?? row),
  };
}

/** Nothing of the setup is left open that the runs were to bring. */
const isSettled = ({ actions, settings = [], configResolutions = [], additions = [], scope }: ApplyResult): boolean =>
  allCame(additions, scope?.additions ?? []) &&
  !(allEntries(actions) ?? []).some(({ status }) => status === 'failed') && ![...settings, ...configResolutions].some(({ status }) => status === 'failed' || status === 'rolled_back' || status === 'rollback_failed');

/** Both runs as one result: of the apps and the settings that ran again, the later answer counts. */
export function afterBoth(first: ApplyResult, again: ApplyResult, { ids, modules }: SecondTry): ApplyResult {
  const rows = withNews(first, again.actions, ids);
  const refs = new Set((allEntries(first.actions) ?? []).filter(({ id }) => ids.has(id)).flatMap(({ ref }) => ref ?? []));
  const isApp = (event: ApplyResult['appEvents'][number]) => event.kind !== 'restore' && event.kind !== 'home-manager' && (ids.has(event.app) || refs.has(event.app) || (!!event.ref && refs.has(event.ref)));
  const isOfTry = (event: ApplyResult['appEvents'][number]) => isApp(event) || (event.kind === 'restore' && isIn(modules, event.module));
  const later = <T extends { moduleId: string }>(old: T[] | undefined, now: T[] | undefined): T[] | undefined => {
    const came = (now ?? []).filter(({ moduleId }) => isIn(modules, moduleId));
    return old || came.length > 0 ? [...(old ?? []).filter(({ moduleId }) => !came.some((row) => isSame(row.moduleId)(moduleId))), ...came] : undefined;
  };
  // The settings that are in already need a look all the same, and the second run says nothing of them.
  const warnings = [...(first.warnings ?? []).filter(({ code, moduleId, ref }) => needsALook({ code }) || (!isIn(modules, moduleId) && !(ref && refs.has(ref)))),
    ...(again.warnings ?? []).filter(({ code, message }) => !first.warnings?.some((old) => old.code === code && old.message === message))];
  const both: ApplyResult = {
    ...rows,
    appEvents: [...first.appEvents.filter((event) => !isOfTry(event)), ...again.appEvents.filter(isOfTry)],
    settings: later(first.settings, again.settings),
    configResolutions: later(first.configResolutions, again.configResolutions),
    warnings,
    additions: afterSecond(first.additions, again.additions),
    error: again.error,
    stateRunId: again.stateRunId ?? first.stateRunId,
  };
  const isDone = isSettled(both) && again.success !== false && !again.error;
  return { ...both, success: isDone ? true : first.success, outcome: isDone ? again.outcome : first.outcome === 'complete' ? again.outcome : first.outcome };
}
