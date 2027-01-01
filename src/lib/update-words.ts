/**
 * The words of an update run: the preview, the run and the results. They say what the engine reported.
 *
 * The results are a record: each sentence is about the run and its end, in the past tense, so nothing that happens
 * later can make it false. What is true now stands in the overview.
 */

import { NOT_FINISHED } from './ask-engine';
import { needRestart, stillUpdatingLine, versionInText, waitingLine } from './manage-model';
import { CANNOT_START, sourceName, wordFor } from './manage-names';
import { formatCount } from './pluralize';
import { engineSentence, NO_REASON } from './engine-sentence';
import { asLine } from './setup-text';
import { hasNewVersion, isLacking, needsSave, saveOf, whyNotSaved } from './run-save';
import { mayRepeat, outcomeOf, type AlsoChanged, type Outcome, type RunAnswer, type RunApp } from './update-answer';
import { leftIn, type RunProgress, type UpdateRun } from './use-update-run';

export interface RunGroup {
  id: Outcome | 'also_changed';
  title: string;
  /** `again`: a press can repeat this one. */
  apps: Array<{ app: Pick<RunApp, 'key' | 'source' | 'ref' | 'name'>; note: string; again?: boolean; /** The app ran on in its old version. */ openAgain?: boolean }>;
  /** What the person can do with the apps of the group that can be repeated. */
  repeat?: string;
  /** Something went wrong with these apps. */
  trouble?: boolean;
  /** The group is long and not about what the person asked for, so it opens with a press. */
  folded?: boolean;
}

/** What asks for permission, and for what. Homebrew updates apps on a Mac alone, and wants the password there. */
const asker = (windows: boolean, isMac: boolean) => (windows ? ['Windows', 'your yes'] : isMac ? ['Homebrew', 'the password of this Mac'] : ['Your computer', 'your yes']);
const onMac = (apps: ReadonlyArray<Pick<RunApp, 'source'>>) => apps.some(({ source }) => source === 'brew');

/**
 * "Windows usually asks for your yes 2 times", as the engine counted its windows. Null when nothing asks.
 * The number is no promise: a window can stay away, and an installer or Homebrew can ask again.
 */
export function askingLine({ asks }: Pick<RunAnswer, 'asks'>, windows: boolean, isMac = false): string | null {
  if (asks.length === 0) return null;
  const [who, what] = asker(windows, isMac);
  if (asks.length === 1) return asks[0].certain && !isMac ? `${who} usually asks for ${what} once` : `${who} may ask for ${what}`;
  return `${who} usually asks for ${what} ${asks.length} times`;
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
  app_open: 'It was open. Close it and try again',
  already_current: '',
  version_changed: 'It had another version than at the last look. Look again first.',
  not_installed: 'It was not found on this computer',
  endstate_itself: 'Endstate updates itself',
  package_manager_itself: 'The Microsoft Store updates it',
  not_offered: 'Its source did not have this version any more. Look again first.',
  unreachable: 'Its source did not answer. Check the connection to the internet.',
  needs_administrator: 'Your account was not allowed to update it',
  needs_app_permission: 'macOS did not let Endstate change it. Allow Endstate in System Settings, Privacy & Security, App Management, then try again.',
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
/** Homebrew has nothing that a second try could do better. */
const BY_HAND = 'Endstate could not update it. Update it in the app itself, or with Homebrew';
const HOMEBREW: Record<string, string> = {
  cancelled_by_user: 'It needed the password of this Mac and did not get it',
  needs_administrator: 'It needed the password of an administrator of this Mac',
  update_by_hand: BY_HAND,
};
const FROM_SOURCE: Record<string, string> = { not_supported: 'Endstate cannot update apps from', not_available: 'Endstate did not find' };

/** Our own words for the reason of the engine, or undefined for a reason that is not here. `windows`: Windows asked. */
function wordsFor({ reason, source, installedVersion, canRetry }: RunApp, windows = true): string | undefined {
  const ofBrew = source === 'brew' && wordFor(HOMEBREW, reason);
  // Endstate can ask again only after a window that got another password. An account that is no administrator gets none.
  if (ofBrew) return reason === 'needs_administrator' && canRetry ? `${ofBrew}, and did not get the right one` : ofBrew;
  // A no, a window that was closed, and one that nobody answered in time are the same to the engine.
  if (reason === 'cancelled_by_user') return `It did not get your yes${windows ? ' in Windows' : ''}`;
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
const whyItStays = (app: RunApp) => (app.source === 'brew' && app.reason === 'update_by_hand' && 'Endstate cannot update it. Update it in the app itself, or with Homebrew') || (saidOf(app) ?? (wordsFor(app) || asLine(NO_REASON)));
/** Somebody was at a window of the update, so the version tells the person that nothing came of it. */
const STAYED = ['installer_closed', 'closed_or_not_allowed'];
/** After it, the sentence of the engine can be over: it says that an app is open. */
const whyItStayed = (app: RunApp, windows?: boolean) =>
  joined(wordsFor(app, windows) ?? saidOf(app) ?? NO_REASON, STAYED.includes(app.reason ?? '') && app.installedVersion && `The app was still on version ${versionInText(app.installedVersion)}`);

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

/** Whether the system can ask about this app. */
const canAsk = (app: RunApp, asks: RunAnswer['asks']) => app.permission === 'needed' || app.permission === 'unknown' || asks.some((ask) => ask.apps.includes(app.key));

const PRESENT = 'Up to date already';

/** The offered version is on the computer. The version before the run would be the old one. */
const presentNote = (app: RunApp) => app.installedVersion ?? app.available ?? '';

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

/** Whatever the reason was. A new version with an error has such a sentence already. */
const checkNote = ({ name, status, newVersionPresent, checkApp }: RunApp) => checkApp && !(newVersionPresent && status === 'failed') && `Check that ${name} opens`;

const RESULTS: Array<Pick<RunGroup, 'title' | 'repeat' | 'trouble'> & { id: Outcome; note: (app: RunApp, windows?: boolean) => string }> = [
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
export function resultGroups({ results, alsoChanged }: Pick<EndedRun, 'results' | 'alsoChanged'>, windows = true): RunGroup[] {
  const inPart = saveOf(results) === 'in_part';
  const groups = RESULTS.map(({ note, repeat, ...group }): RunGroup => {
    const apps = results.filter((app) => outcomeOf(app) === group.id);
    return { ...group, repeat: repeat && repeatLabel(repeat, apps), apps: apps.map((app) => ({ app, note: joined(note(app, windows), checkNote(app), savedNote(app, inPart)), again: mayRepeat(app), openAgain: group.id === 'updated' && !!app.open })) };
  });
  return [...groups, {
    id: 'also_changed' as const, title: 'Also saved', folded: alsoChanged.length > SHORT,
    apps: alsoChanged.map((app) => ({ app, note: changeNote(app) })),
  }].filter((group) => group.apps.length > 0);
}

const changeNote = ({ from, to }: AlsoChanged) => step({ version: from, available: to, newest: false });

/**
 * Whether the person has to see the preview before anything starts: the system asks more than once, an app stays as it
 * is, or the engine says something about one. Else the press that chose the apps is enough.
 */
export const needsAnswer = ({ apps, asks }: RunAnswer): boolean =>
  asks.length > 1 || !apps.some(({ status }) => status === 'to_update') || apps.some(({ status, message }) => status !== 'present' && (status !== 'to_update' || !!message));

export interface PlanQuestion {
  title: string;
  sub?: string;
  /** The keys of the apps that will be updated: those that the system can ask about, and the others. */
  asks: string[];
  free: string[];
  /** Homebrew asks, and for the password of this Mac. */
  isPassword: boolean;
  /** The apps that need a look. `stays`: it is not updated as it is now. `again`: another look can help. */
  rows: Array<{ app: RunApp; says: string; stays: boolean; again: boolean }>;
}

/** The preview as one question: whether to update these apps, and what the person has to know first. */
export function planQuestion(plan: RunAnswer, windows: boolean): PlanQuestion {
  const updates = plan.apps.filter(({ status }) => status === 'to_update');
  const stay = plan.apps.filter(({ status }) => status !== 'to_update' && status !== 'present');
  const present = plan.apps.length - updates.length - stay.length;
  const asks = updates.filter((app) => canAsk(app, plan.asks)).map(({ key }) => key);
  const isPassword = onMac(updates);
  const line = updates.length > 0 ? askingLine(plan, windows, isPassword) : null;
  return {
    title: updates.length > 0 ? `Update ${formatCount(updates.length, 'app')}?` : present > 0 && stay.length === 0 ? PRESENT : 'Nothing can be updated now',
    sub: sentences(line, updates.length > 0 && present > 0 && `${formatCount(present, 'app')} ${present === 1 ? 'is' : 'are'} up to date already`),
    asks, isPassword: isPassword && plan.asks.length > 0, free: updates.map(({ key }) => key).filter((key) => !asks.includes(key)),
    rows: [
      ...stay.map((app) => ({ app, says: asLine(app.reason === 'app_open' ? 'It is open. Close it, or it stays as it is' : whyItStays(app)), stays: true, again: mayRepeat(app) })),
      ...updates.filter(({ message }) => message).map((app) => ({ app, says: asLine(app.message!), stays: false, again: false })),
    ],
  };
}

/** What stands after the results of a run: what needs the person, one row for each app. */
export function rowsForYou(groups: readonly RunGroup[]): Array<{ app: RunGroup['apps'][number]['app']; says: string; act?: string; warns: boolean }> {
  const of = (id: Outcome) => groups.find((group) => group.id === id)?.apps ?? [];
  return [
    ...of('failed').map(({ app, note, again }) => ({ app, says: note, act: again ? TRY_AGAIN : undefined, warns: true })),
    ...of('refused').map(({ app, note, again }) => ({ app, says: note, act: again ? 'Ask again' : undefined, warns: true })),
    ...of('unknown').map(({ app, note }) => ({ app, says: note, warns: true })),
    ...of('updated').filter(({ openAgain }) => openAgain).map(({ app }) => ({ app, says: asLine(OPEN_AGAIN), warns: false })),
  ];
}

/**
 * What the run does now, for the card below the apps. `app`: the one at work. `apps` have the names of the screen.
 */
export function runningLine(progress: RunProgress, windows: boolean, now: Date, apps: Parameters<typeof waitingLine>[1] = progress.apps): { text: string; app?: RunApp } {
  const current = progress.apps.find((app) => app.key === progress.current);
  if (progress.installer) return { text: stillUpdatingLine(progress.installer, now), app: current };
  if (progress.waiting) return { text: waitingLine(progress.waiting, apps, now), app: current };
  if (current) return { text: progress.mayAsk ? `Updating. ${asker(windows, onMac([current])).join(' may ask for ')}` : 'Updating', app: current };
  if (progress.unsure) return { text: 'The update goes on' };
  const left = leftIn(progress);
  return { text: left === 0 ? 'Finishing' : left === progress.apps.length ? 'Getting ready' : 'Getting the next app ready' };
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
    case 'listed': return needsAnswer(run.plan) ? planQuestion(run.plan, windows) : { title: 'Getting ready' };
    case 'running': return { title: `Updating ${formatCount(run.progress.apps.length, 'app')}`, sub: progressLine(run.progress) };
    case 'ended': return resultHeading(run);
  }
}

function progressLine(progress: RunProgress): string {
  const left = leftIn(progress);
  if (left > 0 && progress.stop === 'not_told') return 'Endstate could not stop the update yet. It tries again.';
  if (left > 0 && progress.stop) return progress.current ? 'Stops after this app' : 'Stops before the next app';
  return left > 0 ? `${progress.apps.length - left} done, ${left} left. You can keep using your computer` : 'You can keep using your computer';
}

function resultHeading({ results, problem }: EndedRun): RunHeading {
  const count = (outcome: Outcome) => results.filter((app) => outcomeOf(app) === outcome).length;
  const [updated, restart, unknown] = [count('updated'), count('restart'), count('unknown')];
  const failed = count('failed');
  const updatedLine = updated > 0 && `${formatCount(updated, 'app')} ${updated === 1 ? 'was' : 'were'} updated`;
  const failedLine = failed > 0 && `${formatCount(failed, 'app')} did not update`;
  const restartLine = restart > 0 && needRestart(restart);
  const saved = saveLine(results, updated, restart > 0);
  if (unknown > 0 && (problem || !(updatedLine || restartLine))) {
    return { title: 'The update ended without a clear result', sub: sentences(updatedLine, restartLine, saved) };
  }
  // Each app that did not go through has a row below the apps.
  if (updatedLine) return { title: updatedLine, sub: sentences(restartLine, saved) };
  if (failedLine) return { title: failedLine, sub: sentences(restartLine, saved) };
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

/** Whether a save by hand helps after the run. */
export const wantsSave = (run: UpdateRun): boolean => run.phase === 'ended' && needsSave(run.results);
