/**
 * What the save has of the new versions in the results of a run. The engine says it of each app at the end of the
 * run, and no later look changes it. The sentence on the screen is about the results below it, and about nothing else.
 */

import type { RunAnswer, RunApp } from './update-answer';
import { outcomeOf } from './update-answer';

/** The app had a new version at the end of its run, or it can have had one: no answer has it. */
export const hasNewVersion = (app: RunApp): boolean =>
  outcomeOf(app) === 'updated' || (outcomeOf(app) === 'unknown' && (app.newVersionPresent || app.onlyEvent) === true);
const mayBeNew = (results: RunApp[]) => results.filter(hasNewVersion);

/** The save does not have this version. */
export const isLacking = (app: RunApp): boolean => app.inSave === false || app.save?.status === 'no_save';

/** What the save has of all new versions in these results: all, none, some, or nobody knows. Undefined without a new version. */
export function saveOf(results: RunApp[]): 'no_save' | 'saved' | 'failed' | 'in_part' | 'not_known' | undefined {
  const updated = results.filter((app) => outcomeOf(app) === 'updated');
  if (updated.length === 0) return undefined;
  if (updated.every((app) => app.save?.status === 'no_save')) return 'no_save';
  const all = mayBeNew(results);
  const lacking = all.filter(isLacking).length;
  if (lacking > 0) return lacking === all.length ? 'failed' : 'in_part';
  return all.every((app) => app.inSave) ? 'saved' : 'not_known';
}

/** The word of the engine for why its save failed, when that is the reason for every version that may not be in the save. */
export function whyNotSaved(results: RunApp[]): string | undefined {
  const reasons = mayBeNew(results).filter((app) => !app.inSave).map(({ save }) => (save?.status === 'failed' ? save.reason : undefined));
  return reasons.every((reason) => reason === reasons[0]) ? reasons[0] : undefined;
}

/**
 * Whether a save by hand can take in what the save lacks. The engine that saved and left an app out did that because
 * the person wants it so, or because the app is new. A save of a newer Endstate is not for this one to write.
 */
export function needsSave(results: RunApp[]): boolean {
  return saveOf(results) !== undefined && mayBeNew(results).some(({ inSave, save }) =>
    !inSave && save?.reason !== 'saves_newer' && !(inSave === false && ['saved', 'nothing_to_save'].includes(save?.status ?? '')));
}

type Record = Pick<RunAnswer, 'apps' | 'alsoChanged'>;

/**
 * The results of a repeat take the place of the earlier ones of the same apps. The others stay. An app of the list is
 * never among the others too: the save of the repeat then took in what the earlier one could not.
 */
export function withRepeat(before: Record | undefined, now: Record): Record {
  const apps = new Map([...(before?.apps ?? []), ...now.apps].map((app) => [app.key, app]));
  const others = now.alsoChanged.filter(({ key, to }) => {
    const app = apps.get(key);
    if (app) apps.set(key, { ...app, inSave: true, savedLater: to, save: { status: 'saved' } });
    return !app;
  });
  return { apps: [...apps.values()], alsoChanged: [...new Map([...(before?.alsoChanged ?? []), ...others].map((app) => [app.key, app])).values()] };
}
