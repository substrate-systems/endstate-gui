/**
 * The words of an update run: the preview, the run and the results. They say what the engine reported.
 *
 * The results are a record: each sentence is about the run and its end, in the past tense, so nothing that happens
 * later can make it false. What is true now stands in the overview.
 */

import { NOT_FINISHED } from './ask-engine';
import { installerLine, needRestart, versionInText, waitingLine } from './manage-model';
import { CANNOT_START, sourceName, wordFor } from './manage-names';
import { formatCount } from './pluralize';
import { engineSentence, NO_REASON } from './engine-sentence';
import { asLine, quotedName } from './setup-text';
import { hasNewVersion, isLacking, needsSave, saveOf, whyNotSaved } from './run-save';
import { mayRepeat, outcomeOf, type AlsoChanged, type Outcome, type RunAnswer, type RunApp } from './update-answer';
import { leftIn, type RunProgress, type UpdateRun } from './use-update-run';

export interface RunGroup {
  id: Outcome | 'to_update' | 'stays' | 'also_changed';
  title: string;
  /** `again`: a press can repeat this one. */
  apps: Array<{ app: Pick<RunApp, 'key' | 'source' | 'ref' | 'name'>; note: string; tag?: string; again?: boolean }>;
  /** What the person can do with the apps of the group that can be repeated. */
  repeat?: string;
  /** Something went wrong with these apps. */
  trouble?: boolean;
  /** The group is long and not about what the person asked for, so it opens with a press. */
  folded?: boolean;
}

/** What asks for permission: "Windows", or "Your computer" elsewhere. */
const asker = (windows: boolean) => (windows ? 'Windows' : 'Your computer');

/**
 * "Windows asks for your yes 2 times", as the engine counted its windows. Null when nothing asks.
 * An uncertain number is no upper limit, because an installer can start others that ask again.
 */
export function askingLine({ asks }: Pick<RunAnswer, 'asks'>, windows: boolean): string | null {
  if (asks.length === 0) return null;
  const certain = asks.every((ask) => ask.certain);
  if (asks.length === 1) return certain ? `${asker(windows)} asks for your yes once` : `${asker(windows)} may ask for your yes`;
  return `${asker(windows)} ${certain ? 'asks' : 'usually asks'} for your yes ${asks.length} times`;
}

/** "3.1 to 3.2" */
function step({ version, available, newest }: Pick<RunApp, 'version' | 'available' | 'newest'>): string {
  const from = version && versionInText(version);
  if (newest) return from ? `${from} to the newest version` : 'The newest version';
  if (!available) return from ?? '';
  return from ? `${from} to ${versionInText(available)}` : versionInText(available);
}

/**
 * Why an app was not updated, for each `reason` of the contract. The results stand on the screen for a long time, so
 * no sentence says that a fault is still there. Empty where the title of the group says it.
 */
const WHY: Record<string, string> = {
  ...CANNOT_START,
  held_in_save: 'Kept on its version by your save',
  held_by_package_manager: 'Kept on its version by its package manager',
  app_open: 'The app was open. Close it and try again.',
  cancelled_by_user: '',
  already_current: '',
  version_changed: 'It had another version than at the last look. Look again first.',
  not_installed: 'It was not found on this computer',
  endstate_itself: 'Endstate updates itself',
  package_manager_itself: 'The Microsoft Store updates it',
  not_offered: 'Its source did not have this version any more. Look again first.',
  unreachable: 'Its source did not answer. Check the connection to the internet.',
  needs_administrator: 'Your account was not allowed to update it',
  blocked_by_policy: 'A rule of your organisation did not allow it',
  disk_full: 'The disk had too little space',
  installer_busy: 'Another installation was running',
  installer_closed: 'Its installer was closed or stopped',
  closed_or_not_allowed: 'Its installer was closed, or permission was not given',
  reboot_required: 'The computer had to restart first. Choose Restart, not Shut down.',
  version_unchanged: 'The update ended without an error, and there was no new version',
  version_not_read: 'Endstate could not read which version was installed, so it started nothing',
  update_by_hand: 'It had to be updated by hand',
  update_failed: 'The update did not work',
};
const FROM_SOURCE: Record<string, string> = { not_supported: 'Endstate cannot update apps from', not_available: 'Endstate did not find' };

/** Our own words for the reason of the engine, or undefined for a reason that is not here. */
function wordsFor({ reason, source, installedVersion }: RunApp): string | undefined {
  // The engine gives this reason also when it could not read the version after the update, and then it names none.
  if (reason === 'version_unchanged' && !installedVersion) return 'The update ended without an error, but Endstate could not tell which version was there afterwards';
  const about = wordFor(FROM_SOURCE, reason);
  return wordFor(WHY, reason) ?? (about && `${about} ${sourceName(source)}`);
}

/** What the engine says. Without a word of this app it stands for the reason, so it is cleaned like any other of these. */
const saidOf = (app: RunApp): string | undefined => (app.message && app.reason && wordsFor(app) === undefined ? engineSentence(app.message) : app.message);

/** Whether this version has words for a reason, or shows nothing for it on purpose. */
export const knowsUpdateReason = (reason: string): boolean => wordsFor({ reason, source: 'winget' } as RunApp) !== undefined;

/** Before the run, the engine says what is true now. */
const whyItStays = (app: RunApp) => saidOf(app) ?? (wordsFor(app) || asLine(NO_REASON));
/** Somebody was at a window of the update, so the version tells the person that nothing came of it. */
const STAYED = ['installer_closed', 'closed_or_not_allowed'];
/** After it, the sentence of the engine can be over: it says that an app is open. */
const whyItStayed = (app: RunApp) =>
  joined(wordsFor(app) ?? saidOf(app) ?? NO_REASON, STAYED.includes(app.reason ?? '') && app.installedVersion && `The app was still on version ${versionInText(app.installedVersion)}`);

const TRY_AGAIN = 'Try again';

/** Joins sentences. Those of the engine can end with a full stop. */
const joined = (...lines: Array<string | false | undefined | null>): string =>
  asLine(lines.filter((line): line is string => !!line).map((line, i, all) => (i < all.length - 1 ? line.replace(/\.$/, '') : line)).join('. '));
const sentences = (...lines: Parameters<typeof joined>) => joined(...lines) || undefined;

/** The words of the button that repeats what it can of a group. */
function repeatLabel(words: string, apps: RunApp[]): string | undefined {
  const count = apps.filter(mayRepeat).length;
  if (count === 0) return undefined;
  if (apps.length === 1 || words !== TRY_AGAIN) return words;
  if (count < apps.length) return `Try ${formatCount(count, 'app')} again`;
  return count === 2 ? 'Try both again' : `Try all ${count} again`;
}

/** Whether the engine counted on a window about this app. Only the window that Endstate opens itself is certain. */
function askTag(app: RunApp, asks: RunAnswer['asks'], windows: boolean): string | undefined {
  if (asks.some((ask) => ask.certain && ask.apps.includes(app.key))) return `${asker(windows)} asks`;
  return app.permission === 'needed' || app.permission === 'unknown' ? `${asker(windows)} may ask` : undefined;
}

const PRESENT = 'Up to date already';

/** The offered version is on the computer. The version before the run would be the old one. */
const presentNote = (app: RunApp) => app.installedVersion ?? app.available ?? '';

/** The preview: what will be updated, and what stays as it is and why. */
export function planGroups({ apps, asks }: RunAnswer, windows: boolean): RunGroup[] {
  const updates = apps.filter((app) => app.status === 'to_update');
  const present = apps.filter((app) => app.status === 'present');
  const stay = apps.filter((app) => app.status !== 'to_update' && app.status !== 'present');
  const groups: RunGroup[] = [
    { id: 'to_update', title: 'Will be updated', apps: updates.map((app) => ({ app, note: joined(step(app), app.message), tag: askTag(app, asks, windows) })) },
    { id: 'stays', title: 'Stay as they are', repeat: repeatLabel('Check again', stay), apps: stay.map((app) => ({ app, note: whyItStays(app) })) },
    { id: 'present', title: PRESENT, apps: present.map((app) => ({ app, note: presentNote(app) })) },
  ];
  return groups.filter((group) => group.apps.length > 0);
}

/** The version that the run brought. Until a restart, the system can still give the old one. An event names none. */
function newVersion({ available, installedVersion, newest, rebootRequired }: RunApp): string {
  // One version of Flatpak can have several builds, so its text can be the one from before.
  if (newest) return `Updated to the newest version${installedVersion && !rebootRequired ? `, ${versionInText(installedVersion)}` : ''}`;
  const brought = rebootRequired ? available ?? installedVersion : installedVersion;
  return brought ? `Updated to ${versionInText(brought)}` : 'Updated';
}

const OPEN_AGAIN = 'It was open. Close it and open it again to use the new version.';

function unknownNote({ status, newVersionPresent, installedVersion }: RunApp): string {
  if (!newVersionPresent) return 'It was not clear whether it was updated';
  // It can be another version than the offered one.
  const version = installedVersion ? `version ${versionInText(installedVersion)}` : 'a new version';
  if (status === 'failed') return `Its update reported an error, and ${version} was there. Check that the app works.`;
  return `${version[0].toUpperCase()}${version.slice(1)} was there`;
}

const RESULTS: Array<Pick<RunGroup, 'title' | 'repeat' | 'trouble'> & { id: Outcome; note: (app: RunApp) => string }> = [
  // A no, a window that was closed, and one that nobody answered in time are the same to the engine.
  { id: 'refused', title: 'Did not get your yes', repeat: 'Ask again', note: whyItStayed },
  { id: 'failed', title: 'Not updated', repeat: TRY_AGAIN, trouble: true, note: whyItStayed },
  { id: 'unknown', title: 'Not known', trouble: true, note: unknownNote },
  { id: 'not_started', title: 'Not started', repeat: 'Update them now', note: () => '' },
  { id: 'restart', title: 'Needed a restart', note: (app) => `${newVersion(app)}. The restart of the computer was still to come.` },
  { id: 'updated', title: 'Updated', note: (app) => joined(newVersion(app), app.open && OPEN_AGAIN) },
  { id: 'present', title: PRESENT, note: presentNote },
];

/** A longer list of apps that nobody asked for begins closed. */
const SHORT = 3;

/**
 * What the save has of a version, when the line about the save does not say it for all of them. The row names no version
 * twice. The two texts decide only that: each of the sentences is true with it and without it.
 */
const savedNote = (app: RunApp, inPart: boolean) =>
  (app.savedLater ? app.savedLater !== app.installedVersion && `Version ${versionInText(app.savedLater)} was saved` : inPart && hasNewVersion(app) && isLacking(app) && 'This version was not saved');

/** The results: first what needs the person, last what is done. */
export function resultGroups({ results, alsoChanged }: Pick<EndedRun, 'results' | 'alsoChanged'>): RunGroup[] {
  const inPart = saveOf(results) === 'in_part';
  const groups = RESULTS.map(({ note, repeat, ...group }): RunGroup => {
    const apps = results.filter((app) => outcomeOf(app) === group.id);
    return { ...group, repeat: repeat && repeatLabel(repeat, apps), apps: apps.map((app) => ({ app, note: joined(note(app), savedNote(app, inPart)), again: mayRepeat(app) })) };
  });
  return [...groups, {
    id: 'also_changed' as const, title: 'Also new in your save', folded: alsoChanged.length > SHORT,
    apps: alsoChanged.map((app) => ({ app, note: changeNote(app) })),
  }].filter((group) => group.apps.length > 0);
}

const changeNote = ({ from, to }: AlsoChanged) => step({ version: from, available: to, newest: false });

/**
 * What the run does now, for the line below the apps. `may_ask`: a window of the system can wait for the
 * person. `look`: something takes so long that the person should look. `apps` have the names of the screen.
 */
export function runningLine(progress: RunProgress, windows: boolean, now: Date, apps: Parameters<typeof waitingLine>[1] = progress.apps): { text: string; tone: 'busy' | 'may_ask' | 'look' } {
  const current = progress.apps.find((app) => app.key === progress.current);
  if (progress.installer) return { text: installerLine(progress.installer, now), tone: 'look' };
  if (progress.waiting) return { text: waitingLine(progress.waiting, apps, now), tone: 'busy' };
  if (current) {
    const text = `Updating ${quotedName(current.name)}`;
    return progress.mayAsk ? { text: `${text}. ${asker(windows)} may ask for your yes.`, tone: 'may_ask' } : { text, tone: 'busy' };
  }
  if (progress.unsure) return { text: 'The update goes on', tone: 'busy' };
  const left = leftIn(progress);
  return { text: left === 0 ? 'Finishing' : left === progress.apps.length ? 'Getting ready' : 'Getting the next app ready', tone: 'busy' };
}

type EndedRun = Extract<UpdateRun, { phase: 'ended' }>;

export interface RunHeading {
  title: string;
  sub?: string;
}

/** The title and the line below it for each part of a run. */
export function runHeading(run: UpdateRun, windows: boolean): RunHeading {
  switch (run.phase) {
    case 'preparing': return { title: 'Getting ready' };
    case 'failed': return { title: 'Nothing was updated' };
    case 'listed': return planHeading(run.plan, windows);
    case 'running': return { title: `Updating ${formatCount(run.progress.apps.length, 'app')}`, sub: progressLine(run.progress) };
    case 'ended': return resultHeading(run);
  }
}

function planHeading(plan: RunAnswer, windows: boolean): RunHeading {
  const count = (id: RunGroup['id']) => planGroups(plan, windows).find((group) => group.id === id)?.apps.length ?? 0;
  const [updates, stay, present] = [count('to_update'), count('stays'), count('present')];
  if (updates === 0) return { title: present > 0 && stay === 0 ? PRESENT : 'Nothing can be updated now' };
  return {
    title: `Ready to update ${formatCount(updates, 'app')}`,
    sub: sentences(
      askingLine(plan, windows),
      stay > 0 && `${formatCount(stay, 'app')} ${stay === 1 ? 'stays as it is' : 'stay as they are'}`,
      present > 0 && `${formatCount(present, 'app')} ${present === 1 ? 'is' : 'are'} up to date already`,
    ),
  };
}

function progressLine(progress: RunProgress): string {
  const left = leftIn(progress);
  if (left > 0 && progress.stop === 'not_told') return 'Endstate could not stop the update yet. It tries again.';
  if (left > 0 && progress.stop) return progress.current ? 'Stops after this app' : 'Stops before the next app';
  return left > 0 ? `${left} left. You can keep using your computer.` : 'You can keep using your computer';
}

function resultHeading({ results, problem }: EndedRun): RunHeading {
  const count = (outcome: Outcome) => results.filter((app) => outcomeOf(app) === outcome).length;
  const [updated, restart, unknown] = [count('updated'), count('restart'), count('unknown')];
  const failed = count('failed');
  const updatedLine = updated > 0 && `${formatCount(updated, 'app')} updated`;
  const restartLine = restart > 0 && needRestart(restart);
  const saved = saveLine(results, updated, restart > 0);
  if (unknown > 0 && (problem || !(updatedLine || restartLine))) {
    return { title: 'The update ended without a clear result', sub: sentences(updatedLine, restartLine, saved) };
  }
  // What did not go through comes first. It is what the person can do something about.
  if (failed > 0) return { title: `${formatCount(failed, 'app')} did not update`, sub: sentences(updatedLine, restartLine, saved) };
  if (updatedLine) return { title: updatedLine, sub: sentences(restartLine, saved) };
  if (restartLine) return { title: restartLine, sub: saved };
  return { title: count('present') === results.length ? PRESENT : 'No app was updated', sub: saved };
}

/** Why a save failed, for each `reason` of the contract, after "because". */
const NOT_SAVED: Record<string, string> = {
  write_failed: NOT_FINISHED,
  lock_unavailable: 'Endstate could not open your saves',
  saves_damaged: 'the list of your saves was damaged',
  saves_newer: 'your saves are from a newer Endstate',
  computer_unknown: 'Endstate could not tell whether your save is of this computer',
};

/**
 * What became of the new versions in the list below, at the end of the run. A version that waits for a restart is not
 * one of them.
 */
function saveLine(results: RunApp[], updated: number, restart: boolean): string | undefined {
  const the = `The ${restart ? 'other ' : ''}new ${updated === 1 ? 'version was' : 'versions were'}`;
  const why = wordFor(NOT_SAVED, whyNotSaved(results));
  const because = why ? `, because ${why}` : '';
  switch (saveOf(results)) {
    case 'saved': return `${the} saved`;
    case 'no_save': return 'Save this computer, and a new one can get the same apps';
    case 'failed': return `${the} not saved${because}`;
    case 'in_part': return `Some new versions were not saved${because}`;
    case 'not_known': return `It was not clear whether all new versions were saved${because}`;
    default: return undefined;
  }
}

/** The next step after a run: the first group that a press can repeat. Its button is the main one. */
export const nextGroup = (groups: readonly RunGroup[]): RunGroup | undefined => groups.find(({ repeat }) => repeat);

/** Whether a save by hand helps after the run. */
export const wantsSave = (run: UpdateRun): boolean => run.phase === 'ended' && needsSave(run.results);
