/** The apps of a setup while it runs and after it. Every state is what the engine said. */

import type { ApplyAction, CommandWarning, ConfigResolution, EndstateApplyData, PortableSettingResult, RunScope, StayingItem } from '@/types';
import { deriveStatusKey, type AppEvent, type StatusKey } from '@/lib/apply-utils';
import { readBackendSetup } from '@/lib/backend-setup';
import { entriesOf, modulesOf, networkPlaceOf, rowsOfEvents } from '@/lib/join-apps';
import { nameModulesInText } from '@/lib/module-names';
import { HELD_BACK } from '@/lib/restore-activity';
import { claimedPhrase } from '@/lib/restore-entries';
import { isMissing, isPlainSet, lostAlone, lostFiles, lostFilesText, SOURCE_MISSING, type LostFiles } from '@/lib/plain-files';
import { appModuleKey, joinPhrases, qualifiedModuleId, settingsKind } from '@/lib/settings-kind';
import { CLASH, type SetupAnswer, type SetupScreen } from '@/lib/setup-look';
import { FIRST_START, FIRST_START_SAYS, folderNotes, folderNoteText, START_REASONS, STAYS_SAVED, twinsIn, versionQuestions, versionsAfter, type FolderNote } from '@/lib/saved-versions';
import { causeSaid } from '@/lib/engine-sentence';
import { restoresAny } from '@/lib/setup-scope';
import { descriptionOf } from '@/lib/app-look';
import { sourceName } from '@/lib/source-names';
import { fitAdvice, knownReason, nextStep, reasonText } from '@/lib/setup-reasons';
import { warningWords } from '@/lib/engine-warnings';
import { SYSTEM_NAMES } from '@/lib/host-os';
export { heldFile } from '@/lib/engine-warnings';
import { appBlocks } from '@/lib/setup-rows';
import { adviceBeforeCommand, asLine, briefName, oneLine, plainSentences, quotedName, withQuotedTexts } from '@/lib/setup-text';
import { appRows, asComes, type AppRow } from './app-rows';
import { isInRun } from './rows';
import type { RunRow, RunState } from './setup-progress';

const STATES: Partial<Record<StatusKey, RunState>> = {
  installing: 'busy', installed: 'done', present: 'done', failed: 'failed', skipped: 'skipped', cancelled: 'skipped', manual: 'skipped',
};

/** The apps that a run installs, and how far each is. */
export function progressRows(rows: readonly AppRow[], events: readonly AppEvent[]): RunRow[] {
  const comes = rows.filter(isInRun).map(asComes);
  // An app that comes with another one is passed, which says nothing of how far that other one is.
  const told = events.filter(({ reason }) => reason !== 'duplicate_package');
  const last = new Map([...rowsOfEvents(told, comes.map(({ action }) => action))].map(([event, action]) => [action, event]));
  const at = new Map(told.map((event, i) => [event, i]));
  return comes.map(({ key, name, icon, also, action }) => {
    const event = last.get(action);
    const state = (event && STATES[deriveStatusKey(event)]) ?? 'waiting';
    const wasHere = state === 'done' && event!.statusKey === 'present';
    // Only these installers have windows, and Windows can ask before each.
    const hasWindow = action.driver === 'winget' || action.driver === 'chocolatey';
    return { key, name, icon, also, state, at: event && at.get(event), ...(state === 'busy' ? { since: event!.timestamp, hasWindow } : {}), ...(wasHere ? { wasHere } : {}), word: state === 'done' ? (wasHere ? 'Already here' : 'Installed') : state === 'busy' ? (action.driver ? `Installing from ${sourceName(action.driver)}${hasWindow ? '. Windows may ask for your yes' : ''}` : 'Installing') : state === 'failed' ? event?.secondary : undefined };
  });
}

type RunAnswer = Pick<EndstateApplyData, 'actions' | 'settings' | 'configResolutions' | 'warnings'> & { dryRun?: boolean };

/** What to call files that belong to no app. */
export const OWN_FILES = 'Files this setup writes itself';
// nosemgrep: ep-word-set-hint-js -- statuses that the engine reports, not free text
const CAME = new Set(['restored', 'applied', 'present']);
/** A file that is in its place, now or since before the run. */
const FILE_HERE: ReadonlySet<string> = new Set(['restored', 'skipped_up_to_date']);
/** The settings of the save are not there now. After a problem Endstate put back what was there before, or could not. */
const LOST: ReadonlySet<string> = new Set(['failed', 'rolled_back', 'rollback_failed']);
/** A run that ended leaves no other word. After another one nobody knows whether the settings are there. */
const hasEnded = ({ status }: { status: string }): boolean => CAME.has(status) || LOST.has(status) || status === 'skipped';
/** The lists of the run leave them out, or there is nothing to change. */
const AS_ASKED: ReadonlySet<string> = new Set(['restore_filtered', 'restore_not_enabled', 'restore_disabled', 'already_up_to_date']);

/**
 * The lists of a run can name settings and leave out their app. Of what does not come without the app the engine says
 * that no app was found, also when the app is here. A no to the one-time setup can also leave files waiting for
 * their app's first start. In either case the person chose to leave out what needs the app.
 */
export function asLeftOut<T extends Pick<EndstateApplyData, 'settings' | 'configResolutions'>>(run: T, withoutApp: readonly string[], declined: readonly string[] = []): T {
  if (withoutApp.length + declined.length === 0) return run;
  const modules = new Set(withoutApp.map(appModuleKey));
  const waiting = new Set(declined.map(appModuleKey));
  const say = <R extends { moduleId: string; status: string; reason?: string | null }>(row: R): R => {
    const { status, reason, moduleId } = row;
    const key = appModuleKey(moduleId);
    const skipped = (NO_APP.has(reason) && modules.has(key)) || (waiting.has(key) && needsApp(reason));
    return status === 'skipped' && skipped ? { ...row, reason: 'restore_filtered' } : row;
  };
  return { ...run, settings: run.settings?.map(say), configResolutions: run.configResolutions?.map(say) };
}
const NO_APP: ReadonlySet<string | null | undefined> = new Set(['target_not_detected', 'setting_owner_unavailable']);
const needsApp = (reason: string | null | undefined): boolean => NO_APP.has(reason) || START_REASONS.has(reason) || reason === 'app_not_in_setup';

type SettingRow = ConfigResolution | PortableSettingResult;
const isOf = (module: string) => ({ moduleId }: { moduleId?: string }): boolean => !!moduleId && appModuleKey(moduleId) === appModuleKey(module);

/**
 * These settings are not there now: the run failed at them, or the engine left them out, for example because their app
 * is open. It gives a reason for what it leaves out as asked, so without one they are lost too.
 */
export const isLost = ({ status, reason }: SettingRow, isTry = false): boolean => LOST.has(status) || (!isTry && !hasEnded({ status }))
  // Before the app is there, a try cannot find it.
  || (status === 'skipped' && !AS_ASKED.has(reason ?? '') && !(isTry && NO_APP.has(reason)));
/** They are there now, all of them or a part. */
const isThere = (row: SettingRow): boolean => CAME.has(row.status) || row.reason === 'already_up_to_date' || isInPart(row);
const isInPart = (row: SettingRow): boolean => 'cameInPart' in row && !!row.cameInPart;

const setOf = (row: SettingRow): string | undefined => ('configSetId' in row ? JSON.stringify([appModuleKey(row.moduleId), row.configSetId]) : undefined);
/** A saved version that stays in the save is no loss as long as another one has its place. When none has it, one row stands for all. */
function withoutOthers<R extends SettingRow>(rows: readonly R[]): R[] {
  const told = new Set(rows.filter(({ reason }) => !STAYS_SAVED.has(reason)).map(setOf));
  return rows.filter((row) => {
    if (!STAYS_SAVED.has(row.reason)) return true;
    const set = setOf(row);
    if (told.has(set)) return false;
    told.add(set);
    return true;
  });
}

/** The engine leaves settings of a chosen module alone, because they would do harm here. */
const isHeldBack = ({ code, moduleId }: CommandWarning, ranModules: readonly string[]): boolean =>
  code === 'restore_entries_not_selected' && ranModules.some((module) => isOf(module)({ moduleId }));

/** The engine does not write a file of the setup itself where an app of the run has its settings. */
export const isBesideAnApp = ({ code }: CommandWarning): boolean => code === 'restore_entry_beside_module';
const BESIDE_AN_APP = 'The settings of an app of this setup go to the same place, and they come first.';
/** No app is in the way of the file, but something else that the setup writes itself, and no choice on a screen parts the two. */
const BESIDE_THE_SETUP = 'Another part of this setup writes to the same place, and Endstate writes neither.';
/** A line about what did not come back has the words of this warning already. */
export const isToldAsLoss = (warning: CommandWarning, left: readonly StayedOut[], ranModules: readonly string[]): boolean =>
  left.length > 0 && (isHeldBack(warning, ranModules)
    || (warning.code === 'app_running' && left.some(({ waits, of = [] }) => waits === 'close' && of.some(({ module }) => isOf(module)({ moduleId: warning.moduleId }))))
    || (isBesideAnApp(warning) && left.some(({ places }) => !!warning.target && places?.includes(warning.target))));

/**
 * What stays in the save of the settings that this run was about. The others had their reason on screen before it.
 * Files that a save only keeps are named after every run: a person who throws the save away loses them.
 */
export function stayedAfter({ staying = [], scope }: { staying?: readonly StayingItem[]; scope?: RunScope }, ranModules: readonly string[]): StayingItem[] {
  const isAbout = !!scope && restoresAny(scope);
  return staying.filter(({ moduleId, reason }) => reason === 'kept_only' || (isAbout && (!moduleId || ranModules.some((module) => isOf(module)({ moduleId })))));
}

/** The run was about settings that are not there now. */
export function lostSettings({ settings = [], configResolutions = [], warnings = [], dryRun }: Omit<RunAnswer, 'actions'>, ranModules: readonly string[]): boolean {
  return warnings.some((warning) => isHeldBack(warning, ranModules))
    || [...settings, ...withoutOthers(configResolutions)].some((row) => isLost(row, dryRun) && (LOST.has(row.status) || ranModules.some((module) => isOf(module)(row))));
}

/** Ticked settings that are not there after the run, all of a module or a part of it, and why. */
export interface StayedOut {
  names: string[];
  isPart: boolean;
  /** The lists of the run left them out. A tick brings them: that of their app, or that of every app when nobody knows whose they are. */
  needs?: 'its app' | 'every app';
  /** Their app failed to install, was not found, or is here with no matching place for the settings. */
  misses?: 'install' | 'app' | 'place';
  /** Another reason, and what the person can do, in whole sentences. */
  why?: string;
  /** Of plain files the engine says one by one why they did not come: those of each app here, in the order of the names. */
  files?: LostFiles[];
  /** What the engine says of each of the names. It stands in the list behind the line. */
  says?: string[][];
  /** The whole places of files that the settings of an app keep out. Shown names and places are cut, so two can look the same. */
  places?: string[];
  /** The names are those of single files, and not of apps. */
  isFiles?: boolean;
  /** Files that the setup writes itself, for an app that only the setup names. The names are its own words. */
  isOwn?: boolean;
  /** The engine did not say how they ended. */
  isUnsure?: boolean;
  /** Nothing failed. They come after the person opened the app once, or closed it. */
  waits?: 'start' | 'close';
  /** The run began with them and failed, so the same again can work. */
  failed?: boolean;
  /** For each of the names: its settings, and the rows of its app. Absent for what no app of the setup has. */
  of?: Array<{ module: string; owners: readonly string[] }>;
}

const AGAIN = 'Set up again to try once more.';
/** `FIRST_START_SAYS`, of several apps. */
const FIRST_START_OF_ALL = 'Their settings can come back only after a start of these apps. Start them once, then set up again.';
/** For files, because a save that lacks one or has a damaged one fails each time. */
const AGAIN_OR_OTHER = `${AGAIN} If that does not help, use another save.`;
/** How a sentence ends that sends the person to a second try, the longest first. */
export const TRY_AGAIN_ENDS: readonly string[] = [AGAIN_OR_OTHER, AGAIN];
const UNSAID = 'Endstate did not say why.';
/** The engine has no reason for them, so their files say why. */
const isByFile = (row: SettingRow): boolean => isPlainSet(row) && row.status === 'failed' && !row.reason;
/** The engine names the file and the cause after its own words for the check. */
const causeIn = (message: string | null | undefined): string => oneLine(message).split(/ Cause: /).pop()!;
/** Why these settings are not there now, and what the person can do. `isListed`: the list behind the line has what the engine says of them. */
function whyLost(row: SettingRow, isListed: boolean): string {
  const { status, reason } = row;
  const said = isListed ? undefined : row.message;
  // Without words of this app the list alone says why, and the line sends the person there.
  const words = isListed && knownReason(reason) === undefined ? '' : reasonText(reason, said);
  const next = nextStep(reason, said);
  // The sentences of a set that began are about the look before it. Only the check of settings without a version names the file and the cause.
  if (LOST.has(status)) {
    const isNamed = reason === 'staging_validation_failed' && 'configSetId' in row && row.configSetId === 'legacy';
    const why = (isNamed && plainSentences(row.message)) || words || '';
    if (status === 'rolled_back') return [why, 'Endstate put back what was there before.', next ?? AGAIN].filter(Boolean).join(' ');
    if (status === 'rollback_failed') return [why, 'Endstate could not put back what was there before, so look at them in the app.'].filter(Boolean).join(' ');
    return [why, next ?? AGAIN].filter(Boolean).join(' ');
  }
  if (!reason) return [UNSAID, AGAIN].join(' ');
  return [words, fitAdvice({ ...row, message: said })].filter(Boolean).join(' ');
}

/** What a run says of its settings, and the apps as they are after it. */
type SettingsRun = Omit<RunAnswer, 'actions'> & {
  appEvents?: readonly AppEvent[]; rows?: readonly AppRow[];
  /** The apps that the setup names for the files that it writes itself, when the person ticked those. No box has such an app. */
  ownModules?: readonly string[];
};

/**
 * Everything that the person ticked and that did not come back, with the reason. The answer of the run decides: when it
 * brought them, there is nothing to say. Of settings that its lists left out the answer can say nothing at all; the
 * screen before the run said that they are not in it.
 */
export function stayedOut({ settings: rows, boxes }: Pick<SetupScreen, 'settings' | 'boxes'>, run: SettingsRun, ranModules: readonly string[]): StayedOut[] {
  const { settings = [], configResolutions = [], warnings = [], dryRun, appEvents = [], rows: apps = [], ownModules = [] } = run;
  const isOpen = (owners: readonly string[]) => boxes.some(({ ids, ticked }) => !ticked && owners.some((owner) => ids.has(owner)));
  const here = new Set(apps.filter(({ group }) => IS_HERE.has(group)).flatMap(({ action }) => entriesOf(action).map(({ id }) => id)));
  const failed = new Set(apps.filter(({ group }) => group === 'failed').flatMap(({ action }) => entriesOf(action).filter(({ status }) => status === 'failed').map(({ id }) => id)));
  const named = new Map(rows.map(({ id, displayName }) => [qualifiedModuleId(id), displayName]));
  const groups = new Map<string, StayedOut>();
  /** What the names of each group stand for. Two files can have one name. */
  const idsOf = new Map<string, string[]>();
  const add = (name: string, { files, says, place, of, ...rest }: Omit<StayedOut, 'names' | 'files' | 'says' | 'places' | 'of'> & { files?: LostFiles; says?: string[]; place?: string; of?: { module: string; owners: readonly string[] } }, id = name) => {
    const key = keyOf({ ...rest, ...(files && { files: [files] }) });
    const group: StayedOut = groups.get(key) ?? { names: [], ...rest, ...(files && { files: [] }) };
    const ids = idsOf.get(key) ?? [];
    idsOf.set(key, ids);
    if (!ids.includes(id)) {
      ids.push(id);
      group.names.push(name);
      if (of) (group.of ??= []).push(of);
      if (files) group.files!.push(files);
    }
    // Sets of one app can share a line, and each has words of its own.
    if (says?.length) {
      group.says ??= [];
      const at = ids.indexOf(id);
      group.says[at] = [...new Set([...(group.says[at] ?? []), ...says])];
    }
    if (place) (group.places ??= []).push(place);
    groups.set(key, group);
  };
  const twins: ReadonlySet<SettingRow> = twinsIn(configResolutions);
  /** What the engine says of a set that it did not write: of the set when a check stopped it, and else of its files. */
  const saysOfSet = (row: SettingRow): string[] => {
    if (!('configSetId' in row) || !LOST.has(row.status)) return [];
    const ofFiles = appEvents.flatMap((event) => (event.restoreStatus === 'failed' && event.configSet === row.configSetId && event.said && isOf(row.moduleId)({ moduleId: event.module }) ? oneLine(event.said) : []));
    return ofFiles.length > 0 ? ofFiles : [row.reason === 'staging_validation_failed' && row.configSetId !== 'legacy' ? causeIn(row.message) : ''].filter(Boolean);
  };
  const addLost = (name: string, row: SettingRow, { isPart, isOwn }: { isPart: boolean; isOwn?: boolean }, owners: readonly string[] = [], told: readonly SettingRow[] = []) => {
    const isHere = owners.some((owner) => here.has(owner));
    const rest = { isPart, ...(isOwn ? { isOwn } : { of: { module: row.moduleId, owners } }) };
    if (row.status === 'skipped' && needsApp(row.reason) && !isHere && owners.some((owner) => failed.has(owner))) add(name, { ...rest, misses: 'install' });
    else if (row.status === 'skipped' && (NO_APP.has(row.reason) || (isHere && row.reason === 'app_not_in_setup')) && causeSaid(row.reason, row.message) === undefined) add(name, { ...rest, misses: isHere ? 'place' : 'app' });
    else if (!hasEnded(row)) add(name, { ...rest, isPart: false, isUnsure: true });
    else if (isByFile(row)) add(name, { ...rest, files: lostFiles(row.moduleId, appEvents) });
    else if (twins.has(row)) add(name, { ...rest, why: 'The save has several copies of one version of them, and none was chosen. Set up again and choose a version.' });
    // A damaged saved version keeps its place, and the others of the save are whole.
    else if (row.reason === 'payload_integrity_failed' && told.some((other) => STAYS_SAVED.has(other.reason) && setOf(other) === setOf(row))) {
      add(name, { ...rest, why: `${reasonText(row.reason, row.message)} Set up again and choose another version.` });
    } else {
      const says = saysOfSet(row);
      const waits = row.status !== 'skipped' || dryRun ? undefined : START_REASONS.has(row.reason) ? 'start' : row.reason === 'app_running' ? 'close' : undefined;
      add(name, { ...rest, why: whyLost(row, says.length > 0), says, ...(waits ? { waits } : LOST.has(row.status) && !dryRun ? { failed: true } : {}) });
    }
  };
  const said = new Set<string>();
  for (const { id, displayName, note, partly, owners, entries } of rows) {
    if (!ranModules.some((module) => isOf(module)({ moduleId: id }))) continue;
    said.add(appModuleKey(id));
    const name = displayName.replace(/ settings$/i, '');
    const told: SettingRow[] = [...settings, ...configResolutions].filter(isOf(id));
    if ((note || partly) && (told.length === 0 || told.some(({ reason }) => reason === 'restore_filtered'))) {
      // Another part of them can have come, or be lost for a reason of its own.
      const isPart = !note || told.some(({ reason }) => reason !== 'restore_filtered');
      const needs = !note ? undefined : owners ? (isOpen(owners) ? 'its app' : undefined) : boxes.some(({ ticked }) => !ticked) ? 'every app' : undefined;
      add(name, { isPart, needs });
    }
    const counted = withoutOthers(told);
    const lost = counted.filter((row) => isLost(row, dryRun));
    // Plain files have a row of their own among these only as an older set.
    const isPart = lost.length < counted.length || lost.some(isInPart) || (entries > 0 && !lost.some(isPlainSet));
    for (const row of lost) addLost(name, row, { isPart }, owners, told);
    for (const warning of warnings) if (isHeldBack(warning, [id])) add(name, { isPart: told.length > lost.length, why: nameModulesInText(warningWords(warning), named) });
  }
  // The files that the setup writes itself have no box of an app. The engine tells of those that name an app like of settings.
  const isOwn = (moduleId: string) => !said.has(appModuleKey(moduleId)) && ownModules.some((module) => isOf(module)({ moduleId }));
  const calledOf = (moduleId: string) => quotedName(appModuleKey(moduleId)) || 'another app';
  for (const row of configResolutions) if (isOwn(row.moduleId) && isLost(row, dryRun)) addLost(calledOf(row.moduleId), row, { isPart: isInPart(row), isOwn: true });
  for (const { code, moduleId, message } of warnings) if (moduleId && isOwn(moduleId) && isHeldBack({ code, message, moduleId }, [moduleId])) add(calledOf(moduleId), { isPart: false, isOwn: true, why: oneLine(nameModulesInText(message, named)) });
  // The others have no row at all, so only its own event says that a file did not come.
  const alone = lostAlone(appEvents, configResolutions);
  const toldApps = new Set<string>();
  for (const event of alone) {
    const { file, module, cause, said: words = '' } = event;
    // An older engine gives files of an app without a set. The app comes first there too, and its files below it.
    if (module && file && settingsKind(module) === 'app' && !isOwn(module)) {
      const key = appModuleKey(module);
      if (toldApps.has(key)) continue;
      toldApps.add(key);
      const isPart = appEvents.some((other) => other.module && appModuleKey(other.module) === key && FILE_HERE.has(other.restoreStatus ?? ''));
      add((named.get(qualifiedModuleId(module)) ?? (quotedName(key) || 'an app')).replace(/ settings$/i, ''), { isPart, files: lostFiles(module, appEvents) });
      continue;
    }
    const addFile = (rest: Partial<Parameters<typeof add>[1]>) => add(nameAmong(event, alone), { isPart: false, isFiles: true, ...rest }, event.app);
    if (cause === HELD_BACK && !module) {
      // The engine did not try to write it, and the same run ends the same way each time. The warning about it has its place.
      const says = warnings.filter((warning) => isBesideAnApp(warning) && !!warning.target && warning.target === event.target).map((warning) => warningWords(warning));
      addFile(says.length > 0 ? { why: BESIDE_AN_APP, says, place: event.target } : { why: BESIDE_THE_SETUP });
      continue;
    }
    const isAway = isMissing(event);
    const why = isAway ? undefined : reasonText(cause, words);
    addFile(why ? { why: [why, nextStep(cause, words) ?? AGAIN].filter(Boolean).join(' ') } : { files: isAway ? { missing: [''], unwritten: [] } : { missing: [], unwritten: [''], said: [words] } });
  }
  return [...groups.values()];
}

/** The name of a file. One of several with this name has as much of its folder before it as tells them apart. */
function nameAmong(event: AppEvent, all: readonly AppEvent[]): string {
  const nameOf = ({ file, name }: AppEvent) => quotedName(file, name) || 'a file';
  const twins = all.filter((other) => other.app !== event.app && nameOf(other) === nameOf(event));
  const partsOf = ({ target }: AppEvent) => oneLine(target).split(/(?<=[\\/])/);
  const own = partsOf(event);
  // The place of a value in the registry says nothing to a person.
  if (twins.length === 0 || own[own.length - 1] !== oneLine(event.file)) return nameOf(event);
  const end = (parts: string[], length: number) => parts.slice(-length).join('');
  const length = own.findIndex((_part, at) => twins.every((twin) => end(partsOf(twin), at + 1) !== end(own, at + 1))) + 1;
  return length > 0 ? quotedName(end(own, length)) : nameOf(event);
}

export const shownNames = (names: readonly string[]): string => (names.length > 2 ? `${names[0]} and ${names.length - 1} others` : names.join(' and '));
/** The same reason, whatever the names. */
const keyOf = ({ isPart, needs, misses, why, files, isFiles, isOwn, isUnsure, waits, failed }: Omit<StayedOut, 'names' | 'of'>): string =>
  JSON.stringify([isPart, needs, misses, why, files?.map(({ missing, unwritten }) => [missing.length > 0, unwritten.length > 0])[0], isFiles, isOwn, isUnsure, waits, failed]);
/** The app is on this computer after the run. */
// nosemgrep: ep-word-set-hint-js -- groups of this screen, not free text
const IS_HERE: ReadonlySet<AppRow['group']> = new Set(['installed', 'here', 'restart', 'flawed']);

/** The files of one app that did not come. They have a smaller line of their own, after the app and what to do. */
function filesNote({ files, isFiles }: StayedOut, isTry: boolean): string | undefined {
  return files?.length === 1 && !isFiles ? asLine(lostFilesText(files[0], isTry)) || undefined : undefined;
}

/** Why files did not come, and what to do. */
function filesText(files: readonly LostFiles[], isFiles: boolean, isTry: boolean): string {
  const [isAway, isUnwritten] = [files.some(({ missing }) => missing.length > 0), files.some(({ unwritten }) => unwritten.length > 0)];
  const them = isFiles ? (files.length === 1 ? 'it' : 'them') : 'all their files';
  const why = !isAway && !isUnwritten ? 'Endstate did not say which files.'
    : files.length === 1 && !isFiles ? ''
      : [isAway && `The save does not have ${them}.`, isUnwritten && `Endstate could not ${isTry ? 'check' : 'write'} ${them}.`].filter(Boolean).join(' ');
  return [why, isUnwritten ? AGAIN_OR_OTHER : isAway ? nextStep(SOURCE_MISSING)! : AGAIN].filter(Boolean).join(' ');
}

export const stayedOutText = (some: StayedOut, isTry: boolean): string => asLine(whatStayedOut(some, isTry));

function whatStayedOut({ names, isPart, needs, misses, why, files, isFiles, isOwn, isUnsure }: StayedOut, isTry: boolean): string {
  const isOne = names.length === 1;
  const shown = shownNames(names);
  const all = isFiles ? shown : isOwn ? `files for ${claimedPhrase(names)}` : `settings of ${shown}`;
  if (isUnsure) return `Endstate did not say whether the ${all} came back. Look at them in the app`;
  const what = `${isPart ? `Some ${all}` : `${all.charAt(0).toUpperCase()}${all.slice(1)}`} ${isTry ? 'would' : 'did'} not come back`;
  if (why || files) return `${what}. ${why === FIRST_START_SAYS && !isOne ? FIRST_START_OF_ALL : why ?? filesText(files!, !!isFiles, isTry)}`;
  const [app, it] = isOne ? ['that app', 'it'] : ['those apps', 'them'];
  if (misses === 'install') return `${what}, because ${isOne ? 'its app' : 'their apps'} could not be installed. Try installing ${it} again`;
  if (misses === 'app') return `${what}, because Endstate did not find ${app} here. Install ${it}, start ${it} once, then set up again`;
  if (misses === 'place') return `${what}, because Endstate did not find where they go. ${AGAIN}`;
  const because = needs === 'its app' ? `you left ${app} out` : `${isOne ? 'its app was' : 'their apps were'} not in this run`;
  const next = needs && `. To bring them back, set up again with ${needs === 'every app' ? needs : isOne ? 'it' : 'those apps'}`;
  return `${what}, because ${because}${next ?? ''}`;
}

/** What the line has no room for: every name, of each app the files, and what the engine says of each. Undefined when the line says it all. */
export function stayedOutList({ names, files = [], says = [], isFiles }: StayedOut): Array<{ name: string; files: string[] }> | undefined {
  // The sentences about files of the setup itself name each file.
  if (isFiles && says.length > 0) return [{ name: OWN_FILES, files: [...new Set(says.flat())].map(asLine) }];
  const linesOf = ({ missing, unwritten, said = [] }: LostFiles): string[] => (isFiles ? said
    : [...missing.map((file) => quotedName(file)), ...unwritten.map((file, at) => [quotedName(file), oneLine(said[at])].filter(Boolean).join(': '))]).filter(Boolean).map(asLine);
  const rows = names.map((name, at) => ({ name, files: [...(files[at] ? linesOf(files[at]) : []), ...(says[at] ?? []).map(asLine)] }));
  const hasWords = says.length > 0 || files.some(({ said }) => said?.some(Boolean));
  return names.length > 2 || hasWords || rows.some((row) => row.files.length > (names.length > 1 ? 0 : 2)) ? rows : undefined;
}

/** The engine has a sentence about files that it could not write, and only that sentence knows the cause, such as a file that is open. */
const hasSaid = ({ why, files = [], says = [] }: StayedOut): boolean => why !== BESIDE_AN_APP && (says.some((lines) => lines?.length > 0) || files.some(({ said }) => said?.some(Boolean)));

/** The engine knows the form of these settings, so what it advises is about their versions. */
const VERIFIED: ReadonlySet<string> = new Set(['direct', 'migrate']);

/** What the engine says of the versions of an app whose settings came, beside that they came. */
export interface VersionNews {
  name: string;
  came: string[];
  /** Other versions that are only in the save. */
  left: string[];
  folders: FolderNote[];
  /** What the engine advises for settings that came, in its own words. */
  advice: string[];
  /** Another run can bring another version, or fill another folder. */
  canChoose: boolean;
}

export function versionNews({ configResolutions = [], dryRun }: Pick<RunAnswer, 'configResolutions' | 'dryRun'>, rows: SetupScreen['settings']): VersionNews[] {
  return rows.flatMap(({ id, displayName }) => {
    const captures = configResolutions.filter(isOf(id));
    const hasCome = (row: ConfigResolution) => isThere(row) || (!!dryRun && row.status === 'planned');
    if (!captures.some(hasCome)) return [];
    const versions = versionsAfter(captures, hasCome);
    // Settings that wait for the first start did not come, and their line says so.
    const waits = captures.some(({ reason }) => reason === FIRST_START);
    const folders = folderNotes(captures, hasCome).filter(({ is }) => is !== 'start' || !waits);
    // A folder that waits for the first start has the words of the app. The advice for settings without a version is about a run to come.
    const advice = [...new Set(captures.filter((row) => hasCome(row) && VERIFIED.has(row.resolution) && !row.installedWithoutFolder).map(({ remediation }) => adviceBeforeCommand(remediation)).filter(Boolean))];
    return versions.left.length + folders.length + advice.length === 0 ? [] : [{ name: displayName, ...versions, folders, advice, canChoose: versionQuestions(captures).length > 0 }];
  });
}

type Fact = 'several' | FolderNote['is'] | 'advice';
/** The facts in the order of a list. */
const FACTS: readonly Fact[] = ['several', 'other', 'start', 'empty', 'advice'];

/** What there is to say of one app, by the fact that it is about. The advice of the engine stands with the folder that it is for. */
function factsOf({ came, left, folders, advice }: VersionNews, isTry: boolean): Partial<Record<Fact, string>> {
  const numbers = (list: readonly string[]) => (list.length === 0 ? 'one version' : `version${list.length === 1 ? '' : 's'} ${joinPhrases(list)}`);
  const adviceAt: Fact = (['other', 'empty'] as const).find((fact) => folders.some(({ is }) => is === fact)) ?? 'advice';
  const said = (fact: Fact) => [
    ...(fact === 'several' && left.length > 0 ? [`The settings of ${numbers(came)} ${isTry ? 'would come' : 'came'} back. Those of ${numbers(left)} ${isTry ? 'would stay' : 'are still'} in the save`] : []),
    ...folders.filter(({ is }) => is === fact).map((note) => folderNoteText(note, isTry ? 'try' : 'after')),
    ...(fact === adviceAt ? advice.map((text) => text.replace(/\.$/, '')) : []),
  ].join('. ');
  return Object.fromEntries(FACTS.flatMap((fact) => { const text = said(fact); return text ? [[fact, asLine(text)]] : []; }));
}

/** One line of the result about settings, with a list for what it has no room for. */
export interface NewsLine {
  id: string;
  title: string;
  text: string;
  note?: string;
  list?: Array<{ name: string; says: string[] }>;
}

const CHOOSE = 'To choose a version yourself, set up again';

/** Each fact about the versions of settings has a line of its own, so none stands for another. */
function versionLines(news: readonly VersionNews[], isTry: boolean): NewsLine[] {
  const facts = news.map((app) => ({ ...app, facts: factsOf(app, isTry) }));
  const line = (fact: Fact, title: string, together: (count: number) => string): NewsLine[] => {
    const its = facts.flatMap(({ name, canChoose, facts: { [fact]: text } }) => (text ? [{ name, canChoose, text }] : []));
    if (its.length === 0) return [];
    const [{ name, text }] = its;
    return [{
      id: `versions-${fact}`, title,
      text: its.length === 1 ? `${name}: ${text.charAt(0).toLowerCase()}${text.slice(1)}` : asLine(together(its.length)),
      note: fact !== 'start' && fact !== 'advice' && its.some(({ canChoose }) => canChoose) ? CHOOSE : undefined,
      list: its.length === 1 ? undefined : its.map((one) => ({ name: one.name, says: [one.text] })),
    }];
  };
  return [
    ...line('several', 'Saved versions of settings', (count) => `${count} apps have several versions of their settings`),
    ...line('other', 'Settings in a folder of another version', (count) => `The settings of ${count} apps ${isTry ? 'would go into' : 'are in'} a folder of another version. Some options may not carry over`),
    ...line('start', 'Apps to start once', (count) => `${count} apps have no folder yet for the settings of their installed version. Start them once, then set up again`),
    ...line('empty', 'Folders that did not get all settings', (count) => `${count} apps have a folder here that ${isTry ? 'would not get' : 'did not get'} all settings`),
    ...line('advice', 'What to do for settings that came', (count) => `There is something to do for the settings of ${count} apps`),
  ];
}
/** How many lines of a result a person reads at once. */
export const MANY = 2;

function lossLine(some: StayedOut, isTry: boolean): NewsLine {
  return {
    id: `left-${JSON.stringify([some.isPart, some.names[0], some.needs, some.misses, some.why, some.isFiles, some.isUnsure])}`,
    title: LOSS_TITLE, text: stayedOutText(some, isTry), note: filesNote(some, isTry), list: stayedOutList(some)?.map(({ name, files }) => ({ name, says: files })),
  };
}
const LOSS_TITLE = 'Settings that did not come back';

/** Everything that did not come back in one line. Each reason has its sentence in the list. */
function lossesTogether(left: readonly StayedOut[], lines: readonly NewsLine[], isTry: boolean): NewsLine {
  const names = [...new Set(left.flatMap((some) => (some.isOwn ? [`files for ${claimedPhrase(some.names)}`] : some.names)))];
  const what = left.every(({ isUnsure }) => isUnsure) ? 'Endstate did not say whether everything came back' : isTry ? 'Not everything would come back' : 'Not everything came back';
  return {
    id: 'left-all', title: LOSS_TITLE, text: `${what}: ${shownNames(names)}`, note: 'The list says why, and what to do',
    list: lines.map(({ text, note, list = [] }) => ({ name: text, says: [
      ...(note ? [note] : []),
      // The note can name a file already.
      ...list.flatMap(({ name, says }) => (says.length === 0 ? name : list.length === 1 ? says.filter((file) => !note?.includes(file)) : says.map((file) => `${name}: ${file}`))),
    ] })),
  };
}

/** Every fact about the versions in one line. Each app has its own in the list. */
function versionsTogether(news: readonly VersionNews[], isTry: boolean): NewsLine {
  const names = news.map(({ name }) => name);
  const waiting = news.filter(({ folders }) => folders.some(({ is }) => is === 'start')).map(({ name }) => name);
  const canChoose = news.some((app) => app.canChoose);
  return {
    id: 'versions-all', title: 'Versions of settings',
    text: `Something to know about the settings of ${names.length > 2 ? `${names.length} apps` : names.join(' and ')}`,
    note: waiting.length > 0 ? `Start ${shownNames(waiting)} once, then set up again` : canChoose ? CHOOSE : undefined,
    list: news.map((app) => ({ name: app.name, says: Object.values(factsOf(app, isTry)) })),
  };
}

/** What the result says of settings beside their count: what did not come back, and what there is to know of what came. `others`: the lines about other things. */
export function settingsNews(left: readonly StayedOut[], news: readonly VersionNews[], isTry: boolean, others = 0): NewsLine[] {
  const losses = left.map((some) => lossLine(some, isTry));
  const pointed = losses.map((line, at) => (hasSaid(left[at]) ? { ...line, note: asLine([line.note, 'The list says why'].filter(Boolean).join('. ')) } : line));
  const versions = versionLines(news, isTry);
  if (losses.length + versions.length + others <= MANY) return [...pointed, ...versions];
  return [
    ...(losses.length > 1 ? [lossesTogether(left, losses, isTry)] : pointed),
    ...(versions.length > 1 ? [versionsTogether(news, isTry)] : versions),
  ];
}

/** The engine wrote nothing of these settings: it passed them, or something else in the run writes to the same place. */
export function wasPassed({ settings = [], configResolutions = [] }: Pick<EndstateApplyData, 'settings' | 'configResolutions'>, module: string): boolean {
  const told = [...settings, ...configResolutions].filter(({ moduleId }) => !!moduleId && appModuleKey(moduleId) === appModuleKey(module));
  return told.length > 0 && told.every(({ status, reason }) => status === 'skipped' || CLASH.has(reason));
}

/** What happened to the settings of an app. Undefined when the run says nothing of them. */
function settingsAfter(row: AppRow, answer: SetupAnswer, { configResolutions = [], settings = [], dryRun }: RunAnswer): string | undefined {
  const entries = entriesOf(row.action);
  const keys = new Set(entries.flatMap((entry) => [entry.id, ...modulesOf(entry, answer)]).map(appModuleKey));
  const captures = configResolutions.filter(({ moduleId }) => keys.has(appModuleKey(moduleId)));
  const own: SettingRow[] = [
    ...withoutOthers(captures),
    ...settings.filter(({ appId, moduleId }) => entries.some(({ id }) => id === appId) || keys.has(appModuleKey(moduleId))),
  ];
  if (own.length === 0 || dryRun) return undefined;
  const lost = own.filter((row) => isLost(row));
  if (!lost.every(hasEnded)) return 'Endstate did not say how they ended';
  if (lost.length > 0 && own.some(isThere)) return 'Came along only in part';
  if (lost.some(({ status, reason }) => LOST.has(status) || !reason)) return 'Did not come along';
  if (own.some(({ status }) => CAME.has(status))) {
    const { came, left } = versionsAfter(captures, isThere);
    return left.length > 0 && came.length === 1 ? `Came along, from version ${came[0]}` : 'Came along';
  }
  const { reason, message } = lost[0] ?? own[0];
  if (IS_HERE.has(row.group) && (NO_APP.has(reason) || reason === 'app_not_in_setup')) return 'Did not come along';
  return reason === 'restore_filtered' || reason === 'restore_not_enabled' ? 'Left out' : reasonText(reason, message) || 'Left out';
}

/** The words for a no, for a window that was closed and for one without an answer in time. The engine has a code for each kind of installer. */
const NO_YES: ReadonlySet<string | undefined> = new Set(['cancelled_by_user', 'user_denied']);

/**
 * Every app after a run: those of the run as the engine left them, and the others as they stood before it.
 * An app that the run was to install, and of which the answer says nothing, is not known.
 */
export function resultRows(before: readonly AppRow[], answer: SetupAnswer, run: RunAnswer, system: string): AppRow[] {
  // After a no the engine says nothing of the one-time setup, so the look before it does.
  const hasSetup = [run, answer].some(({ warnings }) => readBackendSetup(warnings).state !== 'none');
  const idsOf = (actions: readonly ApplyAction[]) => new Set(actions.flatMap((action) => entriesOf(action).map(({ id }) => id)));
  const told = idsOf(run.actions ?? []);
  // The run can name an app that it was not to install, for example one without an answer. That app stands as before.
  const waiting = idsOf(before.map(({ action }) => action).filter((action, at) => !isInRun(before[at]) && networkPlaceOf(action) === undefined));
  const actions = (run.actions ?? []).filter(({ id, status, mapping }) => !(status === 'skipped' && waiting.has(id))
    // An app that comes with another one ends as that one does, so it is not news without it.
    && (!mapping?.carriedBy || told.has(mapping.carriedBy)));
  const after = { ...answer, actions };
  const ids = idsOf(actions);
  // The name that the person saw stays, also when only the look had it.
  const isSame = (a: ApplyAction, b: ApplyAction) => a.id === b.id && a.ref === b.ref;
  const beforeOf = ({ action }: AppRow) => before.find((row) => isSame(row.action, action));
  const nameOf = (row: AppRow) => {
    const saw = beforeOf(row)?.name;
    return saw && (row.name === row.action.id || briefName(saw) === briefName(row.name)) ? saw : row.name;
  };
  const comes = new Set(before.filter(isInRun).flatMap(({ action }) => entriesOf(action).map(({ id }) => id)));

  const ran = appRows({
    screen: { blocks: appBlocks(after, [], [], hasSetup), settings: [] }, setup: hasSetup ? 'waits' : 'none',
    answer: after, system, restores: false, live: !run.dryRun,
  }).map((row): AppRow => {
    const { action } = row;
    // The setup says which apps come with this one, also when the engine leaves them out of its answer.
    const also = row.also ?? beforeOf(row)?.also;
    const before = beforeOf(row);
    // One that failed was to come in place of another app all the same.
    const { icon, hasOldIcon } = asComes({ ...row, icon: row.icon ?? before?.icon, choice: before?.choice, replacement: row.replacement ?? before?.replacement });
    const base = { ...row, icon, hasOldIcon, maker: row.maker ?? before?.maker, ...descriptionOf(row, before), name: nameOf(row), ...(also ? { also } : {}), home: undefined, ticked: undefined, settings: settingsAfter(row, answer, run) };
    if (['installed', 'present'].includes(action.status) && entriesOf(action).some(({ rebootRequired }) => rebootRequired)) return { ...base, group: 'restart', word: RESTART };
    if (action.status === 'installed') return { ...base, group: 'installed' };
    if (action.addedOnFailure && !run.dryRun) return { ...base, group: 'flawed', word: PROBLEM };
    if (NO_YES.has(action.reason)) return { ...base, group: 'noyes', word: action.driver === 'brew' ? 'It needed the password of this Mac and did not get it' : `It did not get your yes${system === SYSTEM_NAMES.windows ? ' in Windows' : ''}`, note: undefined };
    // The words of a look, as "could not check", are those of a try, and not of a run.
    if (row.group === 'unchecked' && !run.dryRun) {
      // What an installer says is one of its lines, whatever the word says. For every other cause the engine has the sentence.
      const word = action.reason ? withQuotedTexts(action.message, action, (said) => asLine([action.reason === INSTALLER_FAILED ? knownReason(action.reason) : reasonText(action.reason, said), nextStep(action.reason, said)].filter(Boolean).join(' '))) : NOT_INSTALLED;
      return { ...base, group: 'failed', word };
    }
    if (action.status === 'to_install' && !run.dryRun) return { ...base, group: 'unclear', word: NOT_SAID };
    const isPlanned = entriesOf(action).some(({ id }) => comes.has(id));
    // The run was to install it, and says why it did not.
    if (isPlanned && ['unknown', 'behind'].includes(row.group)) return row.note ? { ...base, group: 'failed', word: row.note.split('\n')[0] } : { ...base, group: 'unclear', word: NOT_SAID };
    return base;
  });
  const others = before.filter(({ action }) => !entriesOf(action).some(({ id }) => ids.has(id)))
    .map((row): AppRow => ({ ...asComes(row), home: undefined, ticked: undefined, settings: undefined, replacement: undefined, less: undefined,
      // What it would need for a run is no word about one that left it out.
      ...(isInRun(row) ? { group: 'unclear', word: NOT_SAID } : row.group === 'out' ? { word: undefined } : {}),
    }));
  return [...ran, ...others];
}

const INSTALLER_FAILED = 'install_failed';
const NOT_INSTALLED = 'It could not be installed';
const PROBLEM = 'Its installer reported a problem, and the app is here all the same';
/** The same words as after an update. */
const RESTART = 'Restart the computer to finish';
const NOT_SAID = 'Endstate did not say how this ended';
