/**
 * The sentences that "Manage this computer" and its door say about a save, a restart or a number, and when each is
 * true. `docs/ux-language.md` has the same table and says which computers it covers, and `true-sentences.test.tsx`
 * holds the screens to it.
 *
 * The sentences of the results are about the end of the run. All others are about the computer as the last look saw it.
 *
 * `{n}` and `{m}` are numbers, `{is|are}` has the word for one and the word for more, `{version}` is a version and
 * `{day}` a time.
 */

import {
  changedRows, compared, hasSavedSettings, isChanged, isDue, isGone, isHeld, isListed, isNewer, isNotCompared, isOffered, isSame, isStuck, isToSave, isUnasked, mayBeDue, sameComputer, savesByItself, saysWhy, versionsOf,
  type End, type ModelApp, type ModelRow, type World,
} from './model-computer';

export const PLACES = {
  door: 'Start screen',
  heading: 'Title and the line below it',
  notice: 'What nobody could read or save',
  numbers: 'Numbers below the icons',
  group: 'Title of a group of apps',
  app: 'Below an app, and for a screen reader',
  card: 'Card of an app',
  foot: 'Buttons',
  picking: 'While the person picks apps',
  preview: 'Preview of an update',
  run: 'While apps are updated',
  run_numbers: 'Numbers below the icons, for an update',
  results: 'Results',
  results_group: 'Title of a group of results',
  result: 'What became of one app',
} as const;
export type Place = keyof typeof PLACES;

export interface Moment {
  world: World;
  /** The group or the search that the person chose. */
  chosen?: 'group' | 'search';
  /** The person looks at the list of all apps. */
  list?: boolean;
  /** The app of the mark, the card or the line. */
  app?: ModelApp;
  /** The apps below the title of a group. */
  under?: ModelApp[];
}

export interface Said {
  n: number;
  m: number;
  version: string;
  other: string;
  text: string;
}

export interface Sentence {
  says: string;
  where: Place[];
  /** When it is true, for a person who reads the table. */
  when: string;
  holds: (moment: Moment, said: Said) => boolean;
  /** The screen may not leave the sentence out while this holds. */
  must?: (moment: Moment) => boolean;
}

type About = (world: World, app: ModelApp) => boolean;
const those = (world: World, about: About) => world.apps.filter((app) => isListed(world, app) && about(world, app));
const count = (world: World, about: About) => those(world, about).length;
const each = (world: World, about: About) => world.apps.filter((app) => isListed(world, app)).every((app) => about(world, app));

const isHere: About = (_, app) => app.here;
const isUnchecked: About = (world, app) => isUnasked(world, app) || isNotCompared(world, app);
/** Which answer the unchecked ones of these apps lack. */
const lacks = (world: World, apps: readonly ModelApp[]): 'UPDATES' | 'SAVE' | 'BOTH' | 'MIXED' | null => {
  const them = apps.filter((app) => isUnchecked(world, app));
  const [updates, save] = [them.filter((app) => isUnasked(world, app)).length, them.filter((app) => isNotCompared(world, app)).length];
  if (them.length === 0) return null;
  if (save === 0) return 'UPDATES';
  if (updates === 0) return 'SAVE';
  return updates === them.length && save === them.length ? 'BOTH' : 'MIXED';
};
/** Both looks gave an answer for every app, and nothing waits. Only then may a sentence speak of all apps. */
const allKnown = (world: World) => world.source === 'answers' && !world.looking && count(world, isUnchecked) === 0 && count(world, waits) === 0 && count(world, () => true) > 0;
/** A restart is due, or may be. */
const waits: About = (_, app) => !!app.waits;
const isCurrent: About = (world, app) => !isOffered(world, app) && !isStuck(world, app) && !isHeld(world, app) && !app.manual;

const number = (about: About) => ({ world }: Moment, { n }: Said) => n === count(world, about);
/** The number is the one of the apps below the title, and all of them are such apps. */
const below = (about: About) => ({ world, under }: Moment, { n }: Said) => n === under!.length && under!.every((app) => about(world, app));
const whole = (about: About) => (moment: Moment, said: Said) => below(about)(moment, said) && said.n === count(moment.world, about);
const lackingThe = (what: ReturnType<typeof lacks>) => (moment: Moment, said: Said) => number(isUnchecked)(moment, said) && lacks(moment.world, those(moment.world, isUnchecked)) === what;
const ofApp = (about: About) => ({ world, app }: Moment) => about(world, app!);
/** Without a group or a search, the title above the icons speaks of all apps. */
const ofAll = ({ chosen, list }: Moment) => chosen === undefined && !list;

// The changes, one for each app, and where they are. An app that is gone is in no save as a change.
const notInSave = (world: World) => count(world, isToSave);
const inSave = (world: World) => count(world, (_, app) => changedRows(world, app, true).length > 0);
const changes = ({ world }: Moment, { n }: Said) => sameComputer(world) && n > 0 && n === count(world, isChanged);

const isNew: About = (world, app) => sameComputer(world) && app.here && app.base === undefined && !app.leftOut;
const isLater = (a?: string, b?: string) => a !== undefined && b !== undefined && a.localeCompare(b, 'en', { numeric: true }) > 0;
const moved = (way: 1 | -1) => ({ world, app }: Moment, { version, other }: Said) =>
  sameComputer(world) && app!.base === version && versionsOf(app!).includes(other) && (way > 0 ? isLater(other, version) : isLater(version, other));

// The results.
const rows = ({ world }: Moment) => world.run!.rows;
const ended = (moment: Moment, ...ends: End[]) => rows(moment).filter(({ end }) => ends.includes(end!));
const row = (moment: Moment) => rows(moment).find(({ app }) => app === moment.app)!;
const is = (...ends: End[]) => (moment: Moment) => ends.includes(row(moment)?.end as End);
const endedBelow = (...ends: End[]) => (moment: Moment, { n }: Said) =>
  n === moment.under!.length && n === ended(moment, ...ends).length && moment.under!.every((app) => ended(moment, ...ends).some((one) => one.app === app));
const isClosed = (reason: string) => (moment: Moment) => is('closed')(moment) && row(moment).why === reason;
/** A new version was there, and the engine did not call the app updated: its update failed, or it says something else. */
const isThere = (failed: boolean) => (moment: Moment, { version }: Said) => is('there')(moment) && !!row(moment).failed === failed && row(moment).seen === version && !row(moment).onlyEvent;
const isThereUnnamed = (failed: boolean) => (moment: Moment) => is('there')(moment) && !!row(moment).failed === failed && !!row(moment).onlyEvent;
const planned = (moment: Moment, plan: ModelRow['plan']) => rows(moment).filter((one) => one.plan === plan).length;

/** The apps of the update with one of these ends so far. */
const soFar = ({ world: { run } }: Moment, ...ends: End[]) =>
  (run!.stage === 'running' ? run!.now.filter(({ event }) => event === 'ended') : run!.rows).filter(({ end }) => ends.includes(end!)).length;
const left = ({ world: { run } }: Moment) => run!.now.filter(({ event }) => event !== 'ended').length;
/** The apps that will be updated and that a window can ask about. */
const askedFor = ({ world: { run } }: Moment) => new Set(run!.askedFor).size;

/** The apps in the list with a new version, and those that can have one. */
const newOnes = (moment: Moment) => ended(moment, 'updated');
const mayBeNew = (moment: Moment) => ended(moment, 'updated', 'unclear', 'there');
/** A row without a clear result can still have the old version. */
const hasNew = ({ seen, before }: ModelRow) => seen !== undefined && seen !== before;
const isNewAndKept = (moment: Moment) => mayBeNew(moment).some((one) => hasNew(one) && one.kept);
const lacking = (moment: Moment) => mayBeNew(moment).filter((one) => hasNew(one) && !one.kept);
const allTold = (moment: Moment) => mayBeNew(moment).every((one) => one.told);
const allKept = (moment: Moment) => newOnes(moment).length > 0 && lacking(moment).length === 0;
const noSave = (moment: Moment) => newOnes(moment).length > 0 && newOnes(moment).every((one) => one.noSave);
/** The save of the run failed, and nobody else wrote these saves. */
const saveFailed = (row: ModelRow) => row.notSaved !== undefined && row.notSaved !== 'saves_newer';
/** Why a save failed, in the words of the screen. */
const NOT_SAVED: Record<string, string> = {
  write_failed: 'Endstate could not finish its copy of the save', lock_unavailable: 'Endstate could not open your saves', saves_damaged: 'the list of your saves was damaged',
  saves_newer: 'your saves are from a newer Endstate',
};
const reasonFor = (moment: Moment): string | undefined => {
  const mayMiss = mayBeNew(moment).filter((one) => !(one.told && (one.kept || !hasNew(one))) && (one.end === 'updated' || one.onlyEvent || hasNew(one)));
  const reasons = [...new Set(mayMiss.map((one) => NOT_SAVED[one.notSaved ?? '']))];
  return reasons.length === 1 ? reasons[0] : undefined;
};
const answers = ({ world }: Moment) => world.source === 'answers';
const anyDue = ({ world }: Moment) => count(world, isDue) > 0;
const isCutOff = ({ world }: Moment) => !!world.cutOff && !world.cutOff.hidden && !world.looking;
const anyMayBeDue = ({ world }: Moment) => count(world, mayBeDue) > 0;
/** The words "The new version was" and "The new versions were" follow the number of updated apps. */
const fits = (moment: Moment, { n }: Said) => (n === 1) === (ended(moment, 'updated').length === 1);

const RESTART = 'Restart the computer to finish {n} {update|updates}';
const MAYBE = 'A restart may still be needed';

export const SENTENCES: Sentence[] = [
  // What can be updated.
  { says: '{n} {app|apps} can be updated', where: ['door'], when: 'The last look for updates found so many updates that a person can start, no update began since, and none waits for a restart',
    holds: ({ world }, { n }) => n === world.counted && !world.door?.restarts, must: ({ world }) => !!world.counted && !world.door?.restarts },
  { says: '{n} {app|apps} can be updated', where: ['heading'], when: 'So many apps have an update that a person can start. An app that waits for a restart is not one of them',
    holds: number(isOffered), must: (moment) => ofAll(moment) && count(moment.world, isOffered) > 0 },
  { says: '{n} can be updated', where: ['numbers'], when: 'As in the title', holds: number(isOffered), must: ({ world }) => count(world, isOffered) > 0 },
  { says: 'Can be updated, {n}', where: ['group'], when: 'The apps below it have such an update, and no other app has one', holds: whole(isOffered) },
  { says: 'can be updated', where: ['app'], when: 'The app has such an update', holds: ofApp(isOffered), must: ofApp(isOffered) },
  { says: 'new version', where: ['app'], when: 'The app has such an update', holds: ofApp(isOffered) },
  { says: 'also changed', where: ['app'], when: 'The app has such an update, and it changed since the save', holds: ofApp((world, app) => isOffered(world, app) && isChanged(world, app)) },
  { says: 'Version {version} is out', where: ['card'], when: 'The source of the app has this version, and it is another one than on the computer',
    holds: ({ app }, { version }) => app!.newest === version && app!.version !== version },
  { says: 'From {version} to {other}', where: ['card'], when: 'The app has the first version, and its source has the second one', holds: ({ app }, { version, other }) => versionsOf(app!).includes(version) && app!.newest === other && other !== version },
  { says: 'A new version is out', where: ['card'], when: 'The source of the app has a new version, and Endstate could not read which one', holds: ofApp((_, app) => !!app.unreadable && app.newest !== app.version) },
  { says: 'A new version is out', where: ['heading'], when: 'The person looks at the apps that can be updated', holds: ({ world, chosen }) => chosen === 'group' && count(world, isOffered) > 0 },
  { says: 'Save this computer', where: ['foot'], when: 'There is no save of this computer. This is the button beside the one for the updates',
    holds: ({ world }) => world.save === 'none', must: ({ world }) => world.save === 'none' && count(world, isListed) > 0 },
  { says: 'Update {n} {app|apps}', where: ['foot'], when: 'A press updates so many apps', holds: number(isOffered), must: ({ world }) => count(world, isOffered) > 0 },
  { says: '{n} {app|apps} cannot be updated now', where: ['heading'], when: 'So many apps have an update that nobody can start, and none can be updated or waits for a restart',
    holds: (moment, said) => number(isStuck)(moment, said) && (!ofAll(moment) || (count(moment.world, isOffered) === 0 && count(moment.world, waits) === 0)) },
  { says: '{n} cannot be updated now', where: ['numbers'], when: 'So many apps have an update that nobody can start. A press shows them, and the card of each says why', holds: number(isStuck), must: ({ world }) => count(world, isStuck) > 0 },
  { says: 'Cannot be updated now, {n}', where: ['group'], when: 'The apps below it have such an update, and no other app has one', holds: whole(isStuck) },
  { says: 'Everything is up to date', where: ['heading'], when: 'Every app was looked at, and none has a new version', holds: ({ world }) => allKnown(world) && each(world, isCurrent) },
  { says: 'Nothing to update', where: ['heading'], when: 'Every app was looked at, and only apps that stay on their version have a new one',
    holds: ({ world }) => allKnown(world) && each(world, (_, app) => isCurrent(world, app) || isHeld(world, app)) },
  { says: 'No updates found', where: ['heading'], when: 'No app has a known update. An app without an answer can have one',
    holds: ({ world }) => count(world, isOffered) === 0 && count(world, isStuck) === 0 && count(world, waits) === 0 },
  { says: '{n} {app|apps} did not get your yes', where: ['heading'], when: 'In the last update, a window asked about so many apps and got no yes, and each still has its update. A failed save comes first', holds: ({ world }, { n }) => n === world.noYes?.filter((app) => isOffered(world, app)).length },
  { says: 'No apps found', where: ['heading'], when: 'The engine found no app, and the save has none', holds: ({ world }) => count(world, () => true) === 0 },
  { says: 'Your {n} {app|apps}', where: ['heading'], when: 'The person looks at the list of all apps, and so many are on this computer', holds: (moment, said) => !!moment.list && number(isHere)(moment, said) },
  { says: 'Click an app to manage it', where: ['heading'], when: 'Below that title, and for a group of apps', holds: ({ list, chosen }) => !!list || chosen === 'group' },
  { says: 'Click any app to manage it', where: ['heading'], when: 'There is no save to compare with', holds: ({ world }) => world.save !== 'compared' },
  { says: 'Click an app to manage it, or tick several', where: ['heading'], when: 'As before, and more than one app can be updated', holds: ({ world, list }) => !!list && count(world, isOffered) > 1 },
  { says: '{n} {app|apps} on this computer', where: ['heading'], when: 'So many apps are on this computer. As a title, it says that nobody could look for updates', holds: number(isHere) },
  { says: '{n} on this computer', where: ['numbers'], when: 'So many apps are on this computer, and there is no save to compare them with', holds: (moment, said) => moment.world.save !== 'compared' && number(isHere)(moment, said) },
  { says: '{text}, so {n} {app|apps} could not be checked', where: ['heading'], when: 'The package manager of so many apps did not answer about updates. The text says which one and why', holds: ({ world }, { n }) => world.source === 'fails' && n === count(world, isUnasked) },
  { says: '{n} {app|apps} found', where: ['heading'], when: 'The search found so many apps', holds: ({ chosen, under }, { n }) => chosen === 'search' && n === under!.length },
  { says: '{n} {app|apps} found: {text}', where: ['heading'], when: 'The search found up to three apps, and these are their names',
    holds: ({ chosen, under }, { n, text }) => chosen === 'search' && n === under!.length && (text as string).split(', ').sort().join() === under!.map((app) => app.name).sort().join() },

  // A restart. The engine keeps it until the computer started again, also when Endstate was closed.
  { says: 'Restart to finish {n} {update|updates}', where: ['door'], when: 'As the last look found it. While apps are updated, nobody should restart the computer, so it says nothing until the next look',
    holds: ({ world }, { n }) => !!world.door && !world.door.unsure && n === world.door.restarts, must: ({ world }) => !!world.door?.restarts && !world.door.unsure },
  { says: RESTART, where: ['heading'], when: 'So many apps have an update that needs a restart', holds: number(isDue), must: (moment) => ofAll(moment) && anyDue(moment) && !moment.world.looking && count(moment.world, isOffered) === 0 },
  { says: MAYBE, where: ['door'], when: 'As the last look found it', holds: ({ world }) => !!world.door?.restarts && world.door.unsure, must: ({ world }) => !!world.door?.restarts && world.door.unsure },
  { says: MAYBE, where: ['heading'], when: 'An update needs a restart, and nobody can tell whether the computer started since', holds: anyMayBeDue, must: (moment) => ofAll(moment) && anyMayBeDue(moment) && !moment.world.looking && count(moment.world, isOffered) === 0 },
  { says: MAYBE, where: ['card'], when: 'The update of this app needs a restart, and nobody can tell whether the computer started since', holds: ofApp(mayBeDue), must: ofApp(mayBeDue) },
  { says: 'Choose Restart, not Shut down', where: ['heading'], when: 'An update needs a restart, on Windows', holds: (moment) => anyDue(moment) || anyMayBeDue(moment) },
  { says: '{n} {needs|need} a restart', where: ['numbers'], when: 'As in the title', holds: number(isDue), must: (moment) => answers(moment) && anyDue(moment) },
  { says: '{n} may need a restart', where: ['numbers'], when: 'So many apps have an update after which nobody can tell whether the computer started', holds: number(mayBeDue), must: (moment) => answers(moment) && anyMayBeDue(moment) },
  { says: 'Need a restart, {n}', where: ['group'], when: 'The apps below it wait for a restart, and no other app does', holds: whole(isDue) },
  { says: 'May need a restart, {n}', where: ['group'], when: 'The person looks at the apps that may need one', holds: whole(mayBeDue) },
  { says: 'needs a restart', where: ['app'], when: 'An update of the app needs a restart', holds: ofApp(isDue), must: ofApp(isDue) },
  { says: 'may need a restart', where: ['app'], when: 'Nobody can tell whether the computer started since the update of the app', holds: ofApp(mayBeDue), must: ofApp(mayBeDue) },
  { says: 'Version {version} waits for a restart of the computer', where: ['card'], when: 'The app waits for a restart, and its source has this version. It can be the one that waits or a newer one',
    holds: ({ world, app }, { version }) => isDue(world, app!) && isNewer(world, app!) && app!.newest === version, must: ({ world, app }) => isDue(world, app!) && isNewer(world, app!) },
  { says: 'An update waits for a restart of the computer', where: ['card'], when: 'The app waits for a restart, and its source has no other version that Endstate could update it to',
    holds: ({ world, app }) => isDue(world, app!) && !isNewer(world, app!), must: ({ world, app }) => isDue(world, app!) && !isNewer(world, app!) },

  // An update that was cut off.
  { says: 'The update of {text} was interrupted', where: ['heading'], when: 'Endstate or the computer stopped while this app was updated. No update began since, and the person did not hide it',
    holds: ({ world }, { text }) => !!world.cutOff && !world.cutOff.hidden && text === world.cutOff.app.name, must: (moment) => ofAll(moment) && isCutOff(moment) },
  { says: 'Check that the app works', where: ['heading'], when: 'As before', holds: ({ world }) => !!world.cutOff && !world.cutOff.hidden },

  // What changed since the save.
  { says: '{n} {change|changes} since {day}', where: ['heading'], when: 'So many apps are new, gone or have another version than in the save, and the line does not say that a save has a part of it', holds: (moment, said) => changes(moment, said) && (moment.chosen === 'group' || !moment.world.keeps || inSave(moment.world) === 0) },
  { says: '{n} {change|changes} since {day} {is|are} not in your save yet', where: ['heading'], when: 'So many apps changed, and the newest save has none of it',
    holds: (moment, said) => changes(moment, said) && moment.world.keeps && notInSave(moment.world) === said.n },
  { says: '{n} {change|changes} since {day}, {m} not in your save yet', where: ['heading'], when: 'So many apps changed, and the newest save misses the change of so many',
    holds: (moment, said) => changes(moment, said) && moment.world.keeps && notInSave(moment.world) === said.m },
  { says: '{n} {change|changes} since {day}, already in your save', where: ['heading'], when: 'So many apps changed, and the newest save has all of it',
    holds: (moment, said) => changes(moment, said) && moment.world.keeps && inSave(moment.world) === said.n },
  { says: '{n} {change|changes} since {day}, {m} already in your save', where: ['heading'], when: 'So many apps changed, and the newest save has the change of so many. The others are gone, or stay on their version',
    holds: (moment, said) => changes(moment, said) && moment.world.keeps && inSave(moment.world) === said.m && notInSave(moment.world) === 0 },
  { says: '{This is|These are} different from your save of {day}', where: ['heading'], when: 'The person looks at the apps that changed', holds: ({ world, chosen }, { n }) => chosen === 'group' && sameComputer(world) && (n === 1) === (count(world, isChanged) === 1) },
  { says: '{The new one is|The new ones are} already in it', where: ['heading'], when: 'After that, when the newest save has every change of these apps', holds: ({ world }, { n }) => inSave(world) === count(world, isChanged) && (n === 1) === (inSave(world) === 1) },
  { says: '{It is|They are} not in it yet', where: ['heading'], when: 'After that, when the newest save misses a change of each of these apps', holds: ({ world }, { n }) => notInSave(world) === count(world, isChanged) && (n === 1) === (notInSave(world) === 1) },
  { says: '{n} of them {is|are} already in it', where: ['heading'], when: 'After that, when the newest save has the change of so many of them', holds: ({ world }, { n }) => n === inSave(world) },
  { says: '{n} of them {is|are} not in it yet', where: ['heading'], when: 'After that, when the newest save misses the change of so many of them', holds: ({ world }, { n }) => n === notInSave(world) },
  { says: 'Nothing changed since {day}', where: ['heading'], when: 'Every app was looked at, and all are as in the save', holds: ({ world }) => allKnown(world) && sameComputer(world) && count(world, isChanged) === 0 },
  { says: 'No changes found since {day}', where: ['heading'], when: 'No app is known to be different from the save', holds: ({ world }) => sameComputer(world) && count(world, isChanged) === 0 },
  { says: 'Your apps were not checked against your save', where: ['heading'], when: 'There is a save, and no app could be compared with it', holds: ({ world }) => compared(world) && each(world, isNotCompared) },
  { says: '{n} changed', where: ['numbers'], when: 'So many apps are new, gone or have another version than in the save', holds: number(isChanged) },
  { says: 'On this computer, {n}', where: ['group'], when: 'The person looks at the apps on this computer', holds: whole(isHere) },
  { says: 'Changed, {n}', where: ['group'], when: 'The apps below it changed, and no other app did', holds: whole(isChanged) },
  { says: 'Other changes, {n}', where: ['group'], when: 'The apps below it changed. Others did too, and stand in another group',
    holds: (moment, said) => below(isChanged)(moment, said) && said.n < count(moment.world, isChanged) },
  { says: '{n} as you saved {it|them}', where: ['numbers'], when: 'So many apps are as in the save', holds: number(isSame) },
  { says: '{n} {app|apps} as you saved {it|them}', where: ['heading'], when: 'So many apps are as in the save', holds: number(isSame) },
  { says: 'As you saved them, {n}', where: ['group'], when: 'The apps below it are as in the save', holds: whole(isSame) },
  { says: 'The same as in your save of {day}', where: ['card'], when: 'The save has the version of the app', holds: ({ world, app }) => sameComputer(world) && isSame(world, app!) },
  { says: 'New since your save of {day}', where: ['card'], when: 'The save does not have the app', holds: ofApp(isNew) },
  { says: 'Version {version} is in your save of {day}', where: ['card'], when: 'The app is gone, and the save has this version', holds: ({ world, app }, { version }) => isGone(world, app!) && app!.base === version },
  { says: 'Newer than on {day}: it was {version} in your save and is {other} now', where: ['card'], when: 'The save has the first version, and the computer has the second one, which is newer', holds: moved(1) },
  { says: 'Older than on {day}: it was {version} in your save and is {other} now', where: ['card'], when: 'The save has the first version, and the computer has the second one, which is older', holds: moved(-1) },
  { says: 'new', where: ['app'], when: 'The save does not have the app', holds: ofApp(isNew) },
  { says: 'newer version', where: ['app'], when: 'The save has an older version of the app', holds: ofApp((world, app) => sameComputer(world) && versionsOf(app).some((version) => isLater(version, app.base))) },
  { says: 'older version', where: ['app'], when: 'The save has a newer version of the app', holds: ofApp((world, app) => sameComputer(world) && versionsOf(app).some((version) => isLater(app.base, version))) },
  { says: 'gone', where: ['app', 'card'], when: 'The save has the app, and the engine does not find it on the computer', holds: ofApp(isGone) },
  { says: 'Not in your save', where: ['card'], when: 'The person left the app out of the save', holds: ({ app }) => !!app!.leftOut },
  { says: 'not in your save', where: ['app'], when: 'The person left the app out of the save', holds: ({ app }) => !!app!.leftOut },
  { says: 'Has it already', where: ['card'], when: 'The app is new, and the newest save has this version', holds: ({ world, app }) => app!.base === undefined && changedRows(world, app!, true).length > 0 },
  { says: 'Has this version already', where: ['card'], when: 'The app has another version than before, and the newest save has it', holds: ({ world, app }) => app!.base !== undefined && changedRows(world, app!, true).length > 0 },
  { says: 'Does not have this change yet', where: ['card'], when: 'The newest save misses the change', holds: ofApp(isToSave) },
  { says: 'Does not have this change, because you took it back', where: ['card'], when: 'The person took the change back, so no look saves it', holds: ofApp((world, app) => saysWhy(world, app, 'undone')) },
  { says: 'Does not have it yet', where: ['card'], when: 'The app is new, and the engine cannot tell whether the person left it out', holds: ofApp((world, app) => saysWhy(world, app, 'may_be_left_out')) },
  { says: 'It can be an app that you left out', where: ['card'], when: 'The app is new, and the engine cannot tell whether the person left it out', holds: ofApp((world, app) => saysWhy(world, app, 'may_be_left_out')) },
  { says: 'Save this computer again to decide', where: ['card'], when: 'After this, because neither the daily save nor “Save them” takes such an app', holds: ofApp((world, app) => saysWhy(world, app, 'may_be_left_out')) },
  { says: 'Keeps it on {version}', where: ['card'], when: 'The person keeps the app on this version, which the save has', holds: ({ world, app }, { version }) => compared(world) && !!app!.held && app!.base === version },
  { says: 'Your changes were not saved: {text}', where: ['heading'], when: '"Keep it up to date" is on, the engine could not finish the save, and no update was cut off. It says why, what to do and the cause. It comes before the apps that got no yes',
    holds: ({ world }) => world.keeps && world.save === 'compared' && world.auto === 'fails', must: (moment) => ofAll(moment) && !isCutOff(moment) && !moment.world.looking && moment.world.keeps && moment.world.save === 'compared' && moment.world.auto === 'fails' },
  { says: 'Endstate could not check {n} {new entry|new entries} in the list of installed apps', where: ['notice'], when: 'The engine cannot tell what so many new entries are, and it saved none of them',
    holds: ({ world }, { n }) => savesByItself(world) && n === world.newEntries, must: ({ world }) => !world.looking && savesByItself(world) && !!world.newEntries },

  // A look without a save to compare with.
  { says: 'Save this computer, and you also see what changes', where: ['heading'], when: 'There is no save of this computer', holds: ({ world }) => world.save === 'none' },
  { says: 'Your save is from an older Endstate', where: ['heading'], when: 'The save has too little to compare with', holds: ({ world }) => world.save === 'older' },
  { says: 'Save again to see changes', where: ['heading'], when: 'The save has too little to compare with', holds: ({ world }) => world.save === 'older' },
  { says: 'Your save is from another computer', where: ['heading'], when: 'The save is from another computer', holds: ({ world }) => world.save === 'other_computer' },
  { says: 'Your save is from another computer, so changes are not shown', where: ['heading'], when: 'The save is from another computer, and all of its apps are here', holds: ({ world }) => world.save === 'other_computer' && count(world, isGone) === 0 },
  { says: 'Your save could not be compared with this computer', where: ['heading'], when: 'The engine compared no app and did not say why', holds: ({ world }) => compared(world) && !sameComputer(world) },
  { says: '{n} of its apps {is|are} not here', where: ['heading'], when: 'So many apps of that save are not on this computer', holds: number(isGone) },
  { says: 'Not checked against your save: the save is from another computer', where: ['card'], when: 'The save is from another computer', holds: ({ world }) => world.save === 'other_computer' },
  { says: 'Not checked against your save: the save is from an older Endstate', where: ['card'], when: 'The save has too little to compare with', holds: ({ world }) => world.save === 'older' },
  { says: 'Not checked against your save', where: ['card'], when: 'The engine did not find the app, and an update of it waits for a restart', holds: ofApp((world, app) => isNotCompared(world, app) && waits(world, app) && !app.here) },

  { says: 'Save this computer, and changes show up here', where: ['heading'], when: 'There is no save of this computer', holds: ({ world }) => world.save === 'none' },
  { says: 'Not checked against your save', where: ['heading'], when: 'There is a save, and no app could be compared with it', holds: ({ world }) => compared(world) && each(world, (_, app) => isNotCompared(world, app) || isGone(world, app)) },

  // The other groups.
  { says: '{n} {app|apps}', where: ['heading'], when: 'The list has so many apps from a package manager', holds: number((_, app) => !app.manual) },
  { says: 'not checked for updates', where: ['app'], when: 'The app has no answer about updates', holds: ({ world, app }) => lacks(world, [app!]) === 'UPDATES' },
  { says: 'not checked against your save', where: ['app'], when: 'The app has no answer about the save', holds: ({ world, app }) => lacks(world, [app!]) === 'SAVE' },
  { says: 'not checked', where: ['app'], when: 'The app has neither answer', holds: ({ world, app }) => lacks(world, [app!]) === 'BOTH' },
  { says: 'not all checked', where: ['app'], when: 'The app has no answer about updates or about the save, and something else is known', holds: ofApp(isUnchecked) },
  { says: '{n} not checked for updates', where: ['numbers'], when: 'So many apps have no answer about updates, and each app has one about the save, or there is no save', holds: lackingThe('UPDATES') },
  { says: '{n} {app|apps} not checked for updates', where: ['heading'], when: 'So many apps have no answer about updates, and each app has one about the save, or there is no save', holds: lackingThe('UPDATES') },
  { says: 'Not checked for updates, {n}', where: ['group'], when: 'The apps below it have no answer about updates, and each app has one about the save, or there is no save', holds: (moment, said) => whole(isUnchecked)(moment, said) && lacks(moment.world, those(moment.world, isUnchecked)) === 'UPDATES' },
  { says: '{n} not checked against your save', where: ['numbers'], when: 'So many apps have no answer about the save, and each app has one about updates', holds: lackingThe('SAVE') },
  { says: '{n} {app|apps} not checked against your save', where: ['heading'], when: 'So many apps have no answer about the save, and each app has one about updates', holds: lackingThe('SAVE') },
  { says: 'Not checked against your save, {n}', where: ['group'], when: 'The apps below it have no answer about the save, and each app has one about updates', holds: (moment, said) => whole(isUnchecked)(moment, said) && lacks(moment.world, those(moment.world, isUnchecked)) === 'SAVE' },
  { says: '{n} not checked', where: ['numbers'], when: 'So many apps have neither answer, and all others have both', holds: lackingThe('BOTH') },
  { says: '{n} {app|apps} not checked', where: ['heading'], when: 'So many apps have neither answer, and all others have both', holds: lackingThe('BOTH') },
  { says: 'Not checked, {n}', where: ['group'], when: 'The apps below it have neither answer, and all others have both', holds: (moment, said) => whole(isUnchecked)(moment, said) && lacks(moment.world, those(moment.world, isUnchecked)) === 'BOTH' },
  { says: '{n} not fully checked', where: ['numbers'], when: 'So many apps lack an answer, and not all of them the same one', holds: lackingThe('MIXED') },
  { says: '{n} {app|apps} not fully checked', where: ['heading'], when: 'So many apps lack an answer, and not all of them the same one', holds: lackingThe('MIXED') },
  { says: 'Not fully checked, {n}', where: ['group'], when: 'The apps below it lack an answer, and not all of them the same one', holds: (moment, said) => whole(isUnchecked)(moment, said) && lacks(moment.world, those(moment.world, isUnchecked)) === 'MIXED' },
  { says: '{n} {stays|stay} on {its|their} version', where: ['numbers'], when: 'So many apps have a new version, and the person keeps the old one', holds: number(isHeld) },
  { says: '{n} {app|apps} {stays|stay} on {its|their} version', where: ['heading'], when: 'So many apps have a new version, and the person keeps the old one', holds: number(isHeld) },
  { says: 'Stay on their version, {n}', where: ['group'], when: 'The apps below it have a new version, and the person keeps the old one', holds: whole(isHeld) },
  { says: 'stays on {version}', where: ['app', 'card'], when: 'The app has this version, and the person keeps it', holds: (moment, { version }) => ofApp(isHeld)(moment) && versionsOf(moment.app!).includes(version) },
  { says: 'stays on its version', where: ['app'], when: 'The person keeps the version of the app', holds: ofApp(isHeld) },
  { says: '{n} you update by hand', where: ['numbers'], when: 'No package manager has so many of the apps', holds: number((_, app) => !!app.manual) },
  { says: '{n} {app|apps} you update by hand', where: ['heading'], when: 'No package manager has so many of the apps', holds: number((_, app) => !!app.manual) },
  { says: 'It comes straight from its maker, so Endstate can’t update it for you', where: ['card'], when: 'No package manager has the app', holds: ({ app }) => !!app!.manual },
  { says: 'Its settings are saved like any other app’s', where: ['card'], when: 'As before, and the last save of this computer has settings of the app', holds: ({ world, app }) => !!app!.manual && hasSavedSettings(world, app!) },
  { says: 'You update these by hand, {n}', where: ['group'], when: 'No package manager has the apps below it', holds: whole((_, app) => !!app.manual) },
  { says: 'No app that you update by hand', where: ['heading'], when: 'A package manager has every app', holds: ({ world }) => each(world, (_, app) => !app.manual) },
  { says: 'Endstate still saves {its|their} settings', where: ['heading'], when: 'The person looks at the apps that Endstate does not update, and the last save of this computer has settings of each of them', holds: ({ world }, { n }) => count(world, (_, app) => !!app.manual) > 0 && each(world, (_, app) => !app.manual || hasSavedSettings(world, app)) && (n === 1) === (count(world, (_, app) => !!app.manual) === 1) },
  { says: 'Apps, {n}', where: ['group'], when: 'The apps below it are all apps that no other group has', holds: ({ under }, { n }) => n === under!.length },
  { says: 'Other apps, {n}', where: ['group'], when: 'The apps below it are not in the groups above it', holds: ({ under }, { n }) => n === under!.length },
  { says: 'In this update, {n}', where: ['group'], when: 'The apps below it are the ones that are updated now', holds: ({ world, under }, { n }) => n === under!.length && n === world.run!.now.length && world.run!.now.every(({ app }) => under!.includes(app)) },

  { says: '{version}', where: ['card'], when: 'The engine sees this version. An app that is gone has none',
    holds: ({ app }, { version }) => app!.here && versionsOf(app!).includes(version) },
  { says: 'No update found', where: ['card'], when: 'The source of the app has no other version', holds: ({ world, app }) => world.source === 'answers' && app!.newest === app!.version },
  { says: '{n} {app|apps} picked', where: ['picking'], when: 'The person picked so many apps', holds: ({ world }, { n }) => n === world.picked, must: ({ world }) => !!world.picked },
  { says: 'It can be updated', where: ['picking'], when: 'The person picked one app, and there is an update to start for it', holds: ({ world }) => world.picked === 1 && world.pickedOffers === 1 },
  { says: 'All of them can be updated', where: ['picking'], when: 'The person picked several apps, and there is an update to start for each', holds: ({ world }) => world.picked! > 1 && world.picked === world.pickedOffers },
  { says: '{n} of them can be updated', where: ['picking'], when: 'There is an update to start for so many of the picked apps, and not for all', holds: ({ world }, { n }) => n === world.pickedOffers && n < world.picked! },
  { says: 'Update {n}', where: ['picking'], when: 'As before. A press updates so many apps', holds: ({ world }, { n }) => n === world.pickedOffers, must: ({ world }) => !!world.pickedOffers },

  // An update: the preview.
  { says: 'Update {n} {app|apps}?', where: ['preview'], when: 'The engine will update so many of the apps', holds: (moment, { n }) => n === planned(moment, 'to_update') },
  { says: 'Update {n} {app|apps}', where: ['preview'], when: 'The button that starts the update of so many apps', holds: (moment, { n }) => n === planned(moment, 'to_update') },
  { says: '{n} {app is|apps are} up to date already', where: ['preview'], when: 'So many of them have the new version already', holds: (moment, { n }) => n === planned(moment, 'present'), must: (moment) => planned(moment, 'present') > 0 && planned(moment, 'to_update') > 0 },
  { says: 'Nothing can be updated now', where: ['preview'], when: 'The engine will update none of them', holds: (moment) => planned(moment, 'to_update') === 0 },
  { says: 'Up to date already', where: ['preview'], when: 'All of them have the new version already', holds: (moment) => planned(moment, 'present') === rows(moment).length },
  { says: '{n} {asks|ask} in Windows', where: ['run_numbers'], when: 'A window can ask about so many of the apps', holds: (moment, { n }) => moment.world.run!.stage === 'preview' && n === askedFor(moment) },
  { says: '{n} {doesn’t|don’t} ask', where: ['run_numbers'], when: 'No window asks about the others that will be updated', holds: (moment, { n }) => moment.world.run!.stage === 'preview' && n === planned(moment, 'to_update') - askedFor(moment) },
  { says: 'Only the {n} that don’t ask', where: ['preview'], when: 'As before. This button leaves the others as they are', holds: (moment, { n }) => n === planned(moment, 'to_update') - askedFor(moment) },
  { says: 'Windows asks for your yes once', where: ['preview'], when: 'The engine opens one window that asks', holds: ({ world: { run } }) => run!.asks.length === 1 && run!.asks[0] },
  { says: 'Windows may ask for your yes', where: ['preview'], when: 'One installer can open a window that asks', holds: ({ world: { run } }) => run!.asks.length === 1 && !run!.asks[0] },
  { says: 'Windows asks for your yes {n} times', where: ['preview'], when: 'The engine opens so many windows that ask', holds: ({ world: { run } }, { n }) => n === run!.asks.length && run!.asks.every((sure) => sure) },
  { says: 'Windows usually asks for your yes {n} times', where: ['preview'], when: 'As before, and an installer can open more or fewer', holds: ({ world: { run } }, { n }) => n === run!.asks.length && run!.asks.some((sure) => !sure) },

  { says: 'once for each marked app', where: ['preview'], when: 'After the last two sentences. Each window is about another app', holds: (moment) => moment.world.run!.asks.length > 1 && askedFor(moment) === moment.world.run!.asks.length },

  // An update: the run.
  { says: 'Updating {n} {app|apps}', where: ['door', 'run'], when: 'The engine works on so many apps now', holds: ({ world }, { n }) => world.run?.stage === 'running' && n === world.run.now.length, must: ({ world }) => world.run?.stage === 'running' },
  { says: '{n} done, {m} left', where: ['run'], when: 'So many of them have a result, and so many have none yet', holds: (moment, { n, m }) => m === left(moment) && n === moment.world.run!.now.length - m },
  { says: '{n} left', where: ['run_numbers'], when: 'So many of them have no result yet', holds: (moment, { n }) => n === left(moment), must: (moment) => moment.world.run!.stage === 'running' && left(moment) > 0 },
  { says: '{n} updated', where: ['run_numbers'], when: 'So many have their new version', holds: (moment, { n }) => n === soFar(moment, 'updated'), must: (moment) => moment.world.run!.stage !== 'preview' && soFar(moment, 'updated') > 0 },
  { says: '{n} not updated', where: ['run_numbers'], when: 'So many stayed as they were', holds: (moment, { n }) => n === soFar(moment, 'refused', 'failed', 'closed'), must: (moment) => moment.world.run!.stage !== 'preview' && soFar(moment, 'refused', 'failed', 'closed') > 0 },
  { says: '{n} needed a restart', where: ['run_numbers'], when: 'The updates of so many needed a restart', holds: (moment, { n }) => n === soFar(moment, 'restart'), must: (moment) => moment.world.run!.stage !== 'preview' && soFar(moment, 'restart') > 0 },
  { says: '{n} up to date already', where: ['run_numbers'], when: 'So many had their new version before the update', holds: (moment, { n }) => n === soFar(moment, 'present') },
  { says: '{n} without a result yet', where: ['run_numbers'], when: 'The engine is done with so many, and only its answer can say what became of them', holds: (moment, { n }) => moment.world.run!.stage === 'running' && n === soFar(moment, 'unclear', 'there') },
  { says: '{n} not known', where: ['run_numbers'], when: 'After the update. Nobody knows what became of so many, or a new version was there and the engine did not call them updated', holds: (moment, { n }) => moment.world.run!.stage === 'results' && n === soFar(moment, 'unclear', 'there') },
  { says: '{n} not started', where: ['run_numbers'], when: 'The engine did not begin with so many', holds: (moment, { n }) => n === soFar(moment, 'not_started') },

  // An update: the results. They say what the run did, so nothing that happens later can make them false.
  { says: 'Nothing was updated', where: ['results'], when: 'The engine said no before it updated anything', holds: (moment) => moment.world.run!.stage === 'nothing' },
  { says: '{n} {app was|apps were} updated', where: ['results'], when: 'The run brought a new version to so many of the apps below', holds: (moment, { n }) => n === ended(moment, 'updated').length, must: (moment) => ended(moment, 'updated').length > 0 },
  { says: '{n} {app|apps} did not update', where: ['results'], when: 'No app was updated, and the update of so many did not work, or did not start for a reason', holds: (moment, { n }) => n === ended(moment, 'failed', 'closed').length && ended(moment, 'updated').length === 0,
    must: (moment) => ended(moment, 'failed', 'closed').length > 0 && ended(moment, 'updated', 'unclear', 'there').length === 0 },
  { says: RESTART, where: ['results'], when: 'So many of the updates below needed a restart. Endstate itself closes with the restart', holds: (moment, { n }) => n === ended(moment, 'restart').length, must: (moment) => ended(moment, 'restart').length > 0 },
  { says: 'No app was updated', where: ['results'], when: 'The run brought no new version to the apps below, and none of them failed', holds: (moment) => ended(moment, 'updated', 'restart', 'unclear', 'there', 'failed', 'closed').length === 0 && rows(moment).length > 0 },
  { says: 'Up to date already', where: ['results'], when: 'All of the apps below had the new version before the update', holds: (moment) => ended(moment, 'present').length === rows(moment).length },
  { says: 'The update ended without a clear result', where: ['results'], when: 'Nobody knows what became of an app below, or a new version was there and the engine did not call it updated', holds: (moment) => ended(moment, 'unclear', 'there').length > 0,
    must: (moment) => ended(moment, 'unclear', 'there').length > 0 && ended(moment, 'updated', 'restart').length === 0 },
  { says: 'The new {version was|versions were} saved', where: ['results'], when: 'At the end of the run, the save had every new version in the list below', holds: (moment, said) => allKept(moment) && ended(moment, 'restart').length === 0 && fits(moment, said),
    must: (moment) => allKept(moment) && allTold(moment) && ended(moment, 'restart').length === 0 },
  { says: 'The other new {version was|versions were} saved', where: ['results'], when: 'As before, and another update below waited for a restart', holds: (moment, said) => allKept(moment) && ended(moment, 'restart').length > 0 && fits(moment, said),
    must: (moment) => allKept(moment) && allTold(moment) && ended(moment, 'restart').length > 0 },
  { says: 'The new {version was|versions were} not saved', where: ['results'], when: 'At the end of the run, the save had none of the new versions in the list below',
    holds: (moment, said) => newOnes(moment).length > 0 && !noSave(moment) && lacking(moment).length > 0 && !isNewAndKept(moment) && ended(moment, 'restart').length === 0 && fits(moment, said),
    must: (moment) => newOnes(moment).length > 0 && !noSave(moment) && allTold(moment) && ended(moment, 'unclear', 'there', 'restart').length === 0 && lacking(moment).length === newOnes(moment).length },
  { says: 'The other new {version was|versions were} not saved', where: ['results'], when: 'As before, and another update below waited for a restart',
    holds: (moment, said) => newOnes(moment).length > 0 && !noSave(moment) && lacking(moment).length > 0 && !isNewAndKept(moment) && ended(moment, 'restart').length > 0 && fits(moment, said) },
  { says: 'Some new versions were not saved', where: ['results'], when: 'At the end of the run, the save missed a new version in the list below. It had some, or nobody knows it of all others',
    holds: (moment) => newOnes(moment).length > 0 && lacking(moment).length > 0,
    must: (moment) => allTold(moment) && lacking(moment).length > 0 && lacking(moment).length < newOnes(moment).length },
  { says: 'because {text}', where: ['results'], when: 'After one of the sentences above. The engine said why its save failed, and it is the reason for each version that the save may have missed',
    holds: (moment, { text }) => text === reasonFor(moment), must: (moment) => newOnes(moment).length > 0 && !noSave(moment) && reasonFor(moment) !== undefined },
  { says: 'It was not clear whether all new versions were saved', where: ['results'], when: 'Endstate was not told of a new version in the list below whether the save had it', holds: (moment) => newOnes(moment).length > 0 && !allTold(moment) },
  { says: 'Save this computer, and a new one can get the same apps', where: ['results'], when: 'The run brought a new version, and there was no save of this computer', holds: noSave },
  { says: 'Save this computer', where: ['results'], when: 'There was no save, the save of the run failed, or nobody told Endstate what it has. This is the button. Not when the engine saved and left the app out',
    holds: (moment) => newOnes(moment).length > 0 && (lacking(moment).length > 0 || !allTold(moment)), must: (moment) => newOnes(moment).length > 0 && lacking(moment).some((one) => one.noSave || saveFailed(one)) },
  { says: 'Update the other {n} apps', where: ['results'], when: 'The person stopped the update, and the engine did not begin with so many apps. This is the button', holds: (moment, { n }) => n === ended(moment, 'not_started').filter(({ canRetry }) => canRetry).length },
  { says: 'Updated, {n}', where: ['results_group'], when: 'The run brought a new version to the apps below it', holds: endedBelow('updated') },
  { says: 'Needed a restart, {n}', where: ['results_group'], when: 'The updates of the apps below it needed a restart', holds: endedBelow('restart') },
  { says: 'Not updated, {n}', where: ['results_group'], when: 'The update of the apps below it did not work, or did not start for a reason', holds: endedBelow('failed', 'closed') },
  { says: 'Did not get your yes, {n}', where: ['results_group'], when: 'A window asked about the apps below it and got no yes', holds: endedBelow('refused') },
  { says: 'Not known, {n}', where: ['results_group'], when: 'Nobody knows what became of the apps below it, or a new version was there and the engine did not call them updated', holds: endedBelow('unclear', 'there') },
  { says: 'Not started, {n}', where: ['results_group'], when: 'The engine did not begin with the apps below it', holds: endedBelow('not_started') },
  { says: 'Up to date already, {n}', where: ['results_group'], when: 'The apps below it had the new version before the update', holds: endedBelow('present') },
  { says: 'Also saved, {n}', where: ['results_group'], when: 'The save took in a new version of the apps below it with the run. The person did not choose them, and no other group has them',
    holds: (moment, { n }) => n === moment.under!.length && n === moment.world.run!.also?.length && moment.under!.every((app) => moment.world.run!.also!.some((one) => one.app === app) && !rows(moment).some((one) => one.app === app)) },
  { says: 'Updated to {version}', where: ['result'], when: 'The run brought this version', holds: (moment, { version }) => is('updated', 'restart')(moment) && [row(moment).brought, row(moment).seen].includes(version),
    must: (moment) => is('restart')(moment) || (is('updated')(moment) && !row(moment).onlyEvent) },
  { says: 'Updated', where: ['result'], when: 'The engine said that it updated the app, and gave no answer that names the version', holds: (moment) => is('updated')(moment) && !!row(moment).onlyEvent },
  { says: 'The restart of the computer was still to come', where: ['result'], when: 'The update of the app needed a restart', holds: is('restart'), must: is('restart') },
  { says: 'This version was not saved', where: ['result'], when: 'At the end of the run, the save missed the new version of the app, and it had others of the list or nobody knows it', holds: (moment) => lacking(moment).includes(row(moment)),
    must: (moment) => newOnes(moment).length > 0 && !!row(moment)?.told && lacking(moment).includes(row(moment)) && isNewAndKept(moment) },
  { says: 'Version {version} was saved', where: ['result'], when: 'The save of a repeat took in this version of the app, after the first run could not save one. Not when the row names this version already', holds: (moment, { version }) => row(moment)?.savedLater === version,
    must: (moment) => moment.world.run!.stage === 'results' && row(moment)?.savedLater !== undefined && row(moment).savedLater !== row(moment).seen },
  { says: 'It did not get your yes in Windows', where: ['result'], when: 'A window asked about the app and got no yes', holds: is('refused'), must: is('refused') },
  { says: 'The computer had to restart first', where: ['result'], when: 'The app waited for a restart from before, so the engine did not start its update', holds: (moment) => !!row(moment)?.mustRestart, must: (moment) => !!row(moment)?.mustRestart },
  { says: 'Choose Restart, not Shut down', where: ['result'], when: 'As before, on Windows', holds: (moment) => !!row(moment)?.mustRestart },
  { says: 'Its installer was closed or stopped', where: ['result'], when: 'The installer was closed or stopped, and no new version was there', holds: isClosed('installer_closed'), must: isClosed('installer_closed') },
  { says: 'Its installer was closed, or permission was not given', where: ['result'], when: 'One of the two happened, and the engine cannot tell which one', holds: isClosed('closed_or_not_allowed'), must: isClosed('closed_or_not_allowed') },
  { says: 'The app was still on version {version}', where: ['result'], when: 'After each of these two. The engine saw this version after it', holds: (moment, { version }) => is('closed')(moment) && row(moment).seen === version, must: (moment) => is('closed')(moment) && !row(moment).onlyEvent },
  { says: 'Its update reported an error, and version {version} was there', where: ['result'], when: 'The update failed, says the engine, and this new version was there all the same. Another program can have brought it', holds: isThere(true) },
  { says: 'Its update reported an error, and a new version was there', where: ['result'], when: 'As before, and the engine gave no answer that names the version', holds: isThereUnnamed(true) },
  { says: 'Version {version} was there', where: ['result'], when: 'The engine did not call the app updated for another reason, and this new version was there all the same', holds: isThere(false) },
  { says: 'A new version was there', where: ['result'], when: 'As before, and the engine gave no answer that names the version', holds: isThereUnnamed(false) },
  { says: 'Check that the app works', where: ['result'], when: 'After each of the two sentences about an error', holds: (moment) => is('there')(moment) && !!row(moment).failed, must: (moment) => is('there')(moment) && !!row(moment).failed },
  { says: 'It was not clear whether it was updated', where: ['result'], when: 'Nobody told Endstate what became of the app', holds: is('unclear') },
];
