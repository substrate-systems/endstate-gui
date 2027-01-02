/**
 * A look at a setup, and the screen that it makes. The engine answers with every row of the setup, whatever the lists
 * are, so the screen needs one answer and the choices of the person, and nothing from an earlier answer.
 */
import type { AdditionRow, CommandWarning, ConfigResolution, EndstateApplyData, PortableSettingResult, ProfileInspectionApp, RestoreEntryRow, RunScope, SaveUnread, StayingItem } from '@/types';
import type { AdditionsView } from './additions';
import { readBackendSetup, withoutBackendSetup } from './backend-setup';
import { EngineEnvelopeError } from './engine-envelope-error';
import { allEntries, joinAppActions, networkPlaceOf, waitsForYes, warningsApart } from './join-apps';
import { isPlainSet } from './plain-files';
import { checkPreview, claimedApps, countOfEntries, entryText, ownEntries, placeText, type EntryText } from './restore-entries';
import { ownEntry } from './own-entry';
import { FIRST_START_SAYS, START_PENDING, START_REASONS, askedVersions, badChoice, besidesTheRow, folderNotes, folderNoteText, twinsIn, waitsForVersion, type AskedVersion } from './saved-versions';
import { appModuleKey } from './settings-kind';
import { appBoxes, isOwnTicked, isTicked, lostTicks, waitsForSetup, type AppBox, type SetupChoices } from './setup-choices';
import { appBlocks, appDifference, type AppLine } from './setup-rows';
import { adviceText } from './setup-text';
import { additionsIn, hasOwnPart, isEmptyScope, needsEveryApp, restoresAny, runScope } from './setup-scope';
import { isUnverified, settingsRows, type SettingsRow } from './setup-settings';
import { unclearIdMessage } from './unclear-ids';
import { undoWords } from './undo-sentence';

/** What the first look at a file finds out. It stays right for every list, as long as the file has this hash. */
export interface SetupFile {
  manifestHash: string;
  /** The places on a network that the check after the setup looks at. */
  networkPaths: readonly string[];
  /** What no run of the setup can bring. */
  cannotCome?: readonly CommandWarning[];
  /** What stays in the save of its settings. Absent from an engine that does not say it. */
  staying?: readonly StayingItem[];
  /** What the capture of the save could not read. */
  unread?: SaveUnread;
  /** The extensions and tools of the save, as the look at the whole setup found them. Absent from an engine without `features.additions`. */
  additions?: readonly AdditionRow[];
  /** The names of the settings in the file, by module key. */
  moduleNames?: Readonly<Record<string, string>>;
  /** Names in the save, before the engine substitutes another app. */
  savedApps?: readonly ProfileInspectionApp[];
  configModuleMap?: Record<string, string>;
  packageModuleMap?: Record<string, string[]>;
  /** What the engine said last of the one-time setup of a package manager. It says it only while the lists have an app that needs it. */
  oneTimeSetup?: CommandWarning;
  /** What `--restore-filter` calls the setup's own part. */
  ownWord: string;
  /** The usual package manager here is Nix. Else it is winget. */
  runningOnUnix: boolean;
}

export const fileOf = ({ manifestHash, networkPaths, cannotCome, staying, unread, additions, moduleNames, savedApps, configModuleMap, packageModuleMap, oneTimeSetup, ownWord, runningOnUnix }: SetupFile): SetupFile =>
  ({ manifestHash, networkPaths, cannotCome, staying, unread, additions, moduleNames, savedApps, configModuleMap, packageModuleMap, oneTimeSetup, ownWord, runningOnUnix });

/** The engine's answer to a look, with one row in `actions` for each app. */
export type SetupAnswer = SetupFile
  & Pick<EndstateApplyData, 'actions' | 'settings' | 'configResolutions' | 'restoreEntries' | 'homeManager' | 'warnings'>
  /** False when the engine could not make the preview, and has settings that say why. */
  & { success?: boolean;
    /** The modules with a file here that this run replaces, and '' for the setup itself. Only a look with settings knows it. */
    replaces?: readonly string[] };

/** An answer in a shape that the app cannot read is an error. */
export function answerOf(data: EndstateApplyData | undefined, file: SetupFile): SetupAnswer {
  checkPreview(data);
  const { actions, settings, configResolutions, restoreEntries, homeManager, warnings } = data;
  const said = readBackendSetup(warnings);
  const oneTimeSetup = said.state === 'none' ? file.oneTimeSetup : said.warning;
  // An app that the lists leave out needs the setup as before.
  const isUnsaid = said.state === 'none' && !!oneTimeSetup && !!allEntries(actions)?.some(waitsForSetup);
  const rows = joinAppActions(actions, file);
  const apart = warningsApart(warnings, rows);
  return {
    ...file, oneTimeSetup, settings, configResolutions, restoreEntries, homeManager,
    warnings: isUnsaid ? [...apart ?? [], oneTimeSetup] : apart, actions: rows,
  };
}

/** An answer, and the lists that the engine had for it. Without lists it had the whole setup, and restored nothing. */
export interface Look<T extends SetupAnswer = SetupAnswer> {
  answer: T;
  scope?: RunScope;
}

const listsOf = ({ onlyAppIds, selectedModules, ownWord, restoreTargets = [] }: RunScope): string => JSON.stringify([
  onlyAppIds && [...onlyAppIds].sort(), [...selectedModules].sort(), ownWord, restoreTargets.map(({ captureId, targetInstanceId }) => [captureId, targetInstanceId]).sort(),
]);

/** The look says what a run with these lists does. */
export const covers = ({ scope }: Pick<Look, 'scope'>, run: RunScope): boolean =>
  scope ? listsOf(scope) === listsOf(run) : run.everyApp && !restoresAny(run);

/** The box is ticked, and the engine leaves the row out all the same. */
const NOT_CHECKED = 'Endstate does not check it before the setup';
const NOT_IN_RUN = 'Not in this run';
const WAITS_FOR_START = 'Waits for a start of the app';
/** The engine takes no empty list of apps and settings. That holds for extensions and tools, and when the setup writes files itself. */
const ADDITIONS_ALONE = 'Endstate can install extensions and tools only together with an app or with settings. Tick one of them too.';
const ownAlone = (writes: boolean): string => `Endstate can ${writes ? 'write the files' : 'check the places'} of a setup only together with an app or with settings. Tick one of them too.`;

/**
 * What the run brings of ticked settings. `note`: nothing of them. `partly`: only a part, and which. The lists leave a
 * part out only when the app of the settings is not in the run: the engine writes files without it, and nothing else.
 */
function inRunOf({ captures, preferences }: SettingsRow, files: readonly RestoreEntryRow[], isOut: (row: { selected?: boolean }, isFile: boolean) => boolean): { note?: string; partly?: string } {
  // The engine has a row for the plain files too, and it says the same as they do.
  const sets = files.length > 0 ? captures.filter((item) => !isPlainSet(item)) : captures;
  const kinds = [['files', files], ['saved settings', sets], ['app preferences', preferences]] as const;
  const comes = kinds.filter(([kind, rows]) => rows.some((row) => !isOut(row, kind === 'files')));
  const stays = kinds.filter(([kind, rows]) => rows.some((row) => isOut(row, kind === 'files')));
  if (comes.length === 0) return { note: NOT_IN_RUN };
  if (stays.length === 0) return {};
  // One kind can be on both sides, when it has more than one set.
  const say = (some: typeof comes, other: typeof comes, part: string) => some.map((kind) => (other.includes(kind) ? `${part} its ${kind[0]}` : `its ${kind[0]}`)).join(' and ');
  const start = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  return { partly: `${start(say(comes, stays, 'a part of'))} come along. ${start(say(stays, comes, 'another part of'))} do not, because the app is not in this run` };
}

/** These lists have the settings, and none of the apps that are known to have them. */
const withoutApp = ({ id, owners }: SettingsRow, { onlyAppIds, selectedModules }: RunScope): boolean =>
  !!onlyAppIds && !!owners && !owners.some((owner) => onlyAppIds.includes(owner)) && selectedModules.some((module) => appModuleKey(module) === appModuleKey(id));

/** What the engine says of the versions of an app and of its start, and what the person chose of it. */
function versionsOf({ id, captures, preferences }: Pick<SettingsRow, 'id' | 'captures' | 'preferences'>, choices: SetupChoices): Pick<SettingsLine, 'asked' | 'needsVersion' | 'needsStart' | 'versionNote'> {
  const asked = askedVersions(captures, ownEntry(choices.versions, appModuleKey(id)));
  const needsStart = [...captures, ...preferences].some(({ reason }) => START_REASONS.has(reason));
  const notes = folderNotes(captures);
  const versionNote = [badChoice(captures)?.replace(/\.$/, ''), needsStart && !notes.some(({ is }) => is === 'start') && FIRST_START_SAYS.replace(/\.$/, ''),
    ...notes.map((note) => folderNoteText(note, 'before'))].filter(Boolean).join('. ');
  return {
    ...(asked.length > 0 ? { asked } : {}),
    ...(waitsForVersion(captures, asked) ? { needsVersion: true } : {}),
    ...(needsStart ? { needsStart: true } : {}),
    ...(versionNote ? { versionNote } : {}),
  };
}

/** Something else in the run writes to the same place, and the engine then writes neither. */
export const CLASH: ReadonlySet<string | null | undefined> = new Set(['target_collision', 'conflicting_handlers']);
const itemsOf = ({ captures, preferences }: SettingsRow) => [...captures, ...preferences];

/** One module of settings, as the screen says it. */
export interface SettingsLine extends SettingsRow {
  /** Why nothing of them is in the run. */
  note?: string;
  partly?: string;
  clashes?: boolean;
  /** Which saved version goes where, when there is a choice. */
  asked?: AskedVersion[];
  /** Until the person chooses a version, none of them comes. */
  needsVersion?: boolean;
  /** Their app has to be started once before they have a place. */
  needsStart?: boolean;
  /** What the person has to know of the versions. */
  versionNote?: string;
  /** A file of them is here already, with other content. */
  replaces?: boolean;
}

/** The files and values of the setup itself. */
export interface OwnPart {
  rows: EntryText[];
  /** How many a run writes. Empty when all of them wait. */
  count: string;
  /** The apps that have to be started before a run writes the files for them, by the names in the setup. */
  waitFor: string[];
  networkPaths: string[];
  ticked: boolean;
  /** A file is here already, with other content. */
  replaces?: boolean;
}

/** Everything that the person decides on, as the screen says it. */
export interface SetupScreen {
  boxes: Array<AppBox & { ticked: boolean }>;
  /** The app list. */
  blocks: AppLine[][];
  settings: SettingsLine[];
  /** What the engine says of the settings in the run, and of those that it cannot bring back at all, when their line does not say it. */
  resolutions: ConfigResolution[];
  /** The preferences in the run, and those that have a playback device to choose first. */
  preferences: PortableSettingResult[];
  /** What the setup writes and checks itself. */
  own?: OwnPart;
  /** The extensions and tools that a person added. */
  additions: AdditionsView;
  /** What Undo brings back, and the rows of the chosen settings that it does not bring back. */
  undo: { sentence: string; rows: EntryText[] };
  warnings: CommandWarning[];
  /** A warning of the look, or of the run after it, that says something new. */
  isNews: (warning: CommandWarning) => boolean;
  /** The one-time setup of a package manager, which has its own place on the screen. */
  backendSetup: ReturnType<typeof readBackendSetup>;
  /** The setup says something else where the person ticked, so that box is empty now. */
  lostTicks: boolean;
  /** The lists of a run with these choices. */
  scope: RunScope;
  /** Why no run can start with these choices, and what a person can do. */
  obstacle?: string;
  /** Only another look tells whether ticked settings still write to the place of others, or what becomes of the files of the setup itself. */
  needsLook: boolean;
}

export function setupScreen(look: Look, choices: SetupChoices): SetupScreen {
  const last = screens.get(look);
  if (last?.choices === choices) return last.screen;
  const screen = makeScreen(look, choices);
  screens.set(look, { choices, screen });
  return screen;
}

/** The last one of each look. The screen, the look before a run and the run itself ask for the same one. */
const screens = new WeakMap<Look, { choices: SetupChoices; screen: SetupScreen }>();

function makeScreen(look: Look, choices: SetupChoices): SetupScreen {
  const { answer } = look;
  const { cannotCome = [] } = answer;
  const scope = runScope(answer, choices);
  const isAnswered = covers(look, scope);
  const isOut = ({ selected }: { selected?: boolean }) => isAnswered && selected === false;

  const entries = answer.restoreEntries ?? [];
  const replaced = new Set((answer.replaces ?? []).map((id) => id && appModuleKey(id)));
  const settings = settingsRows(answer, choices).map((row) => {
    if (!choices.restores || !row.ticked) return row;
    // A saved set that has its own row has one among the files too, which says the same.
    const files = entries.filter(({ module, type }) => module && (type !== 'config-set' || row.captures.length === 0) && appModuleKey(module) === appModuleKey(row.id));
    // After a tick the engine has not looked again. What it said of these settings without their app stands as long as
    // the app is still out. Until it says it, only the files are sure to come, and the look before the run tells.
    const isKnown = isAnswered || (!!look.scope && withoutApp(row, look.scope));
    const isOutNow = (item: { selected?: boolean }, isFile: boolean) => (isKnown ? item.selected === false : !isFile);
    const isOutOf = isAnswered || withoutApp(row, scope) ? isOutNow : () => false;
    const inRun = inRunOf(row, files, isOutOf);
    const items = itemsOf(row).filter((item) => !isOut(item));
    // Between saved copies of one version the person chooses, and nothing else writes to their place.
    const twins: ReadonlySet<object> = twinsIn(row.captures);
    const clashes = !inRun.note && row.entries === 0 && items.some((item) => !twins.has(item)) && items.every(({ reason }) => CLASH.has(reason));
    return { ...row, ...inRun, ...(!inRun.note && replaced.has(appModuleKey(row.id)) ? { replaces: true } : {}), ...(clashes ? { clashes } : {}), ...(inRun.note ? {} : versionsOf({ id: row.id, captures: row.captures.filter((item) => !isOutOf(item, false)), preferences: row.preferences.filter((item) => !isOutOf(item, false)) }, choices)) };
  });
  const own = ownEntries(entries);
  const ownTicked = isOwnTicked(answer, choices);
  // The engine has one word for all files of an app, also when only the setup names that app.
  const waitingModules = new Set((answer.configResolutions ?? []).filter((item) => isPlainSet(item) && START_REASONS.has(item.reason)).map(({ moduleId }) => appModuleKey(moduleId)));
  const waitsForStart = ({ claimedModule }: (typeof own)[number]) => !!claimedModule && waitingModules.has(appModuleKey(claimedModule));
  const ownWaiting = own.filter(waitsForStart);
  const ownWritten = own.filter((row) => !waitsForStart(row));
  const ownText = (row: (typeof own)[number]): EntryText => {
    const { place, notes } = entryText(row);
    const isUnchecked = row.type === 'home-manager' && answer.homeManager?.reason === 'home_manager_not_evaluated';
    return { place, notes: waitsForStart(row) ? [WAITS_FOR_START, ...notes] : ownTicked && isOut(row) ? [NOT_IN_RUN, ...notes] : isUnchecked ? [...notes, NOT_CHECKED] : notes };
  };

  const chosen = new Set(scope.selectedModules.map(appModuleKey));
  const undo = undoWords({
    rows: entries.filter((row) => !isOut(row)),
    modules: scope.selectedModules,
    ownPart: !!scope.ownWord,
    homeManager: restoresAny(scope) && !!answer.homeManager,
    unverified: isUnverified((answer.configResolutions ?? []).filter(({ moduleId }) => chosen.has(appModuleKey(moduleId)))),
  });

  /** What the person left out stands there with an empty box, so the engine's sentence about it is no news. */
  const isNews = ({ code, moduleId }: CommandWarning): boolean => {
    // The list of the extensions and tools says it.
    if (code === 'additions_are_programs') return false;
    if (code === 'restore_entries_unattributed') return own.length === 0;
    // The row of these settings says it.
    if (code === START_PENDING) return !settings.some((row) => row.preferences.some(({ reason }) => reason === START_PENDING));
    if (code !== 'only_settings_left_out' && code !== 'restore_entries_not_selected') return true;
    // With a module, the run leaves these alone because they would do harm here, whatever has a tick.
    if (code === 'restore_entries_not_selected' && moduleId) return true;
    const row = moduleId ? settings.find(({ id }) => appModuleKey(id) === appModuleKey(moduleId)) : own.length > 0 && { ticked: ownTicked };
    return row ? isAnswered && row.ticked : true;
  };

  const additions = additionsIn(answer, choices, scope);
  const boxes = appBoxes(answer).map((box) => ({ ...box, ticked: isTicked(box, choices) }));
  const waiting = boxes.filter(({ ticked }) => !ticked).flatMap(({ rows }) => allEntries(rows)!).filter(waitsForYes);
  const waitsFor = waiting.some(({ otherSource }) => otherSource) ? 'source' : waiting.length > 0 ? 'network' : undefined;
  const backendSetup = readBackendSetup(answer.warnings);
  const shownSettings = choices.restores ? settings.filter(({ ticked, works }) => ticked || !works) : [];
  return {
    boxes,
    blocks: appBlocks(answer, boxes, settings, backendSetup.state !== 'none'),
    settings,
    resolutions: shownSettings.flatMap(({ captures }) => besidesTheRow(captures)),
    preferences: settings.flatMap(({ ticked, preferences }) => preferences.filter((item) => (choices.restores && ticked) || !!item.playbackDevices?.length)),
    ...(hasOwnPart(answer)
      ? { own: { rows: own.map(ownText), count: ownWritten.length > 0 ? countOfEntries(ownWritten) : '', waitFor: claimedApps(ownWaiting), networkPaths: answer.networkPaths.map(placeText), ticked: ownTicked, ...(ownTicked && replaced.has('') ? { replaces: true } : {}) } } : {}),
    additions,
    undo: { sentence: undo.sentence, rows: undo.rows.map(entryText) },
    warnings: [...cannotCome, ...withoutBackendSetup(answer.warnings).filter((warning) => isNews(warning) && !cannotCome.some(({ code }) => code === warning.code))],
    isNews,
    backendSetup,
    lostTicks: lostTicks(answer, choices),
    scope,
    // The engine says only of the files in the run which of them stay out.
    needsLook: choices.restores && needsLook(look, scope) && ((ownTicked && !look.scope?.ownWord)
      || settings.some((row) => row.ticked && !('note' in row) && itemsOf(row).some(({ reason }) => CLASH.has(reason)))),
    ...(needsEveryApp(scope) ? { obstacle: unclearIdMessage(allEntries(answer.actions)!, waitsFor) } : isEmptyScope(scope) && choices.restores && own.length + answer.networkPaths.length > 0 && ownTicked ? { obstacle: ownAlone(own.length > 0) }
      : isEmptyScope(scope) && additions.chosen.length > 0 ? { obstacle: ADDITIONS_ALONE } : {}),
  };
}

/** The state of settings. That nobody looked yet, and that the run brings them, is the same to the person. */
const stateOf = ({ status, reason, message }: { status: string; reason?: string | null; message?: string }) =>
  (status === 'planned' || reason === 'not_checked' ? 'comes' : [status, reason, message]);

/** Everything that the screen says of the run. What the person left out is no part of it. */
const saidOf = ({ boxes, settings, own, undo, backendSetup, scope }: SetupScreen, savedApps: SetupFile['savedApps']): string => JSON.stringify([
  listsOf(scope),
  boxes.filter(({ ticked }) => ticked).flatMap(({ rows }) => allEntries(rows)!).map((entry) => [
    entry.id, entry.name, entry.ref, entry.driver, entry.source, entry.otherSource, networkPlaceOf(entry), entry.version, entry.status, entry.reason, entry.message,
    appDifference(entry, savedApps),
  ]),
  settings.filter(({ id }) => scope.selectedModules.includes(id)).map(({ id, note, partly, replaces, asked = [], captures, preferences }) => [
    id, note, partly, replaces, asked.map(({ folder, chosen, options }) => [folder, chosen, options.map((option) => option.id)]), captures.map((item) => [item.captureId, item.resolution, stateOf(item)]), preferences.map((item) => [item.id, stateOf(item)]),
  ]),
  own?.ticked && own, undo, backendSetup.state,
]);

/** For the person, the screen of `next` is another one than that of `shown`. */
export function saysOther(shown: Look, next: Look, choices: SetupChoices): boolean {
  const [before, after] = [shown, next].map((look) => setupScreen(look, choices));
  return saidOf(before, shown.answer.savedApps) !== saidOf(after, next.answer.savedApps)
    || after.warnings.some(({ message }) => !before.warnings.some((warning) => warning.message === message));
}

/** Asks the engine what a run with these lists does. Without lists it answers for the whole setup, restores nothing, and finds out what the file is. */
export type Ask<T extends SetupAnswer> = (scope?: RunScope, file?: SetupFile) => Promise<T>;

/** A run can start with these lists, and the look had others. */
const needsLook = (look: Look, scope: RunScope): boolean => !covers(look, scope) && !isEmptyScope(scope) && !needsEveryApp(scope);

/**
 * What a setup does with these choices. `known`: the look that the person chose on, when only a choice changed since.
 * Without it the engine looks at the file again. It answers for settings in full only when they are in the run, so a
 * look with settings has the lists of the choices.
 */
export async function lookAt<T extends SetupAnswer>(choices: SetupChoices, ask: Ask<T>, known?: Look<T>): Promise<Look<T>> {
  const look = known ?? { answer: await ask() };
  const scope = runScope(look.answer, choices);
  if (look.answer.success === false || !needsLook(look, scope) || !(known || restoresAny(scope))) return look;
  return { answer: await ask(scope, fileOf(look.answer)), scope };
}

/**
 * The look before a run. `isReady`: the screen shows what a run with these choices does, so the run can start. Else the
 * new look comes on screen first, and the next press starts the run: the look has the lists of that screen, also when
 * its answer took a tick away or brought one.
 */
export async function lookBeforeRun<T extends SetupAnswer>(look: Look<T>, choices: SetupChoices, ask: Ask<T>): Promise<{ look: Look<T>; isReady: boolean }> {
  const next = await lookAt(choices, ask, await lookAt(choices, ask, look));
  const isAnswered = next.answer.success !== false && covers(next, runScope(next.answer, choices));
  return { look: next, isReady: isAnswered && !saysOther(look, next, choices) };
}

/** The engine's word for a setup file that changed since the look at it. */
const MANIFEST_CHANGED = 'MANIFEST_CHANGED';
export const FILE_CHANGED = 'The setup file changed. Look at it again before you apply it.';

/** What stopped a look or a run, for the person. */
export function problemOf(error: unknown, otherwise: string): { message: string; remediation?: string } {
  if (!(error instanceof EngineEnvelopeError)) return { message: error instanceof Error ? error.message : otherwise };
  return error.code === MANIFEST_CHANGED ? { message: FILE_CHANGED } : { message: error.message, remediation: adviceText(error.remediation) };
}
