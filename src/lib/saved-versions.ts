/**
 * A save can hold the settings of an app from several of its versions, and a computer can have a folder for each version
 * of the app. The engine gives out the folders and says in fields what else could go where. Here is what a person can
 * choose of it, and what they have to know. The app compares no versions, refuses none, and reads no sentence of the
 * engine for it: without a field it says nothing.
 */
import type { ConfigFolder, ConfigResolution, RestoreTargetMapping } from '@/types';
import { knownReason } from './setup-reasons';

/** The number of a version. The save writes its own, so a text that is no number is not shown. */
const versionText = (raw: string | undefined): string => (/^[\w.+-]{1,40}$/.test(raw ?? '') ? raw! : '');

/** What a person chose about the versions of one module, and what they were asked then. */
export interface VersionChoice {
  /** With a choice in the run the engine offers less, so the questions stay as they were before it. */
  questions: readonly VersionQuestion[];
  targets: readonly RestoreTargetMapping[];
}

export interface VersionQuestion {
  /** The folder that it is about. Without one there is a single saved version, and the question is where it goes. */
  folder?: string;
  ask: string;
  options: ReadonlyArray<{ id: string; label: string; targets: readonly RestoreTargetMapping[] }>;
  /** Nothing goes there as long as the person chooses nothing, so they can take a choice back. */
  startsEmpty: boolean;
}

/** `chosen`: the ID of the option that the run follows now. Undefined when nothing goes there. */
export type AskedVersion = VersionQuestion & { chosen?: string };

/** The save has several versions of them, and another one comes first. */
const NO_VERSION = 'other_version_chosen';
/** They do not fit the folder that they would go into, and fit another one. */
const OTHER_FOLDER = 'only_another_folder_fits';
/** They stay in the save as long as the person does not choose them. Beside another version that comes this is no loss. */
export const STAYS_SAVED: ReadonlySet<string | null | undefined> = new Set([NO_VERSION, OTHER_FOLDER]);
/** The installed version was never started, so it has no folder for its settings yet. */
export const FIRST_START = 'first_start_needed';
/** The preferences of the app are in a file that its next start makes or changes. */
export const START_PENDING = 'app_migration_pending';
/** The person starts the app, and then they come. */
export const START_REASONS: ReadonlySet<string | null | undefined> = new Set([FIRST_START, START_PENDING]);
/** What a person does then. */
export const START_ONCE = 'Start it once, then set up again.';
export const FIRST_START_SAYS = `${knownReason(FIRST_START)} ${START_ONCE}`;
/** Why the engine does not follow a choice of the person. */
const BAD_CHOICE: ReadonlySet<string | null | undefined> = new Set(['mapped_target_not_detected', 'mapped_target_incompatible']);
/** The person chooses a version or starts the app, and then they come. */
export const VERSION_REASONS: ReadonlySet<string | null | undefined> = new Set([...STAYS_SAVED, FIRST_START, ...BAD_CHOICE]);
/** Several folders can take them, and the engine takes none by itself. */
const NO_FOLDER = 'ambiguous_target_instance';
/** Something else goes to the same place. */
const SAME_PLACE = 'target_collision';

/** What the row of these settings says itself, in the words of a person. The sentences of the engine are for a command line there. */
const SAID_BY_ROW: ReadonlySet<string | null | undefined> = new Set([...VERSION_REASONS, NO_FOLDER, 'app_not_in_setup']);

/** They have their place: they go there in this run, they went there, or they were there before it. */
const isPlaced = ({ status, reason }: ConfigResolution): boolean => status === 'planned' || status === 'restored' || reason === 'already_up_to_date';

/** The folders that a person can choose for them. An engine without that field names the folders of an open question all the same. */
const choicesOf = ({ folderChoices, reason, targetCandidates }: ConfigResolution): ConfigFolder[] =>
  folderChoices ?? (reason === NO_FOLDER ? (targetCandidates ?? []).map(({ id, rawVersion }) => ({ targetInstanceId: id, version: rawVersion })) : []);

/** Saved copies of one version that want the same folder. The engine writes none of them, and offers each as a choice. */
export function twinsIn(captures: readonly ConfigResolution[]): ReadonlySet<ConfigResolution> {
  const clashing = captures.filter(({ reason }) => reason === SAME_PLACE);
  const shares = (a: ConfigResolution, b: ConfigResolution) => choicesOf(a).some(({ targetInstanceId }) => choicesOf(b).some((folder) => folder.targetInstanceId === targetInstanceId));
  return new Set(clashing.filter((row) => clashing.some((other) => other !== row && other.moduleId === row.moduleId && other.configSetId === row.configSetId && shares(row, other))));
}

/** The sets of a module of which its row says nothing itself. */
export function besidesTheRow(captures: readonly ConfigResolution[]): ConfigResolution[] {
  const twins = twinsIn(captures);
  return captures.filter((row) => !SAID_BY_ROW.has(row.reason) && !twins.has(row));
}

/** A saved version that the engine puts into a folder, or says that it can go there. */
interface Place extends RestoreTargetMapping { version: string; isNow: boolean }

/**
 * Settings in the folder of their own version are where a person expects them, so they are asked about only for a folder
 * that gets nothing. Everything else that the engine offers is a choice.
 */
function placesOf(captures: readonly ConfigResolution[]): Place[] {
  const unfilled = new Set(captures.flatMap(({ unfilledFolders = [] }) => unfilledFolders.map(({ targetInstanceId }) => targetInstanceId)));
  return captures.flatMap((row): Place[] => {
    const { captureId, sourceInstance, targetInstanceId: own, folderVersion } = row;
    if (!sourceInstance?.id) return [];
    const version = sourceInstance.id;
    const isAtHome = isPlaced(row) && folderVersion === undefined;
    return [
      ...(isPlaced(row) && own ? [{ captureId, targetInstanceId: own, version, isNow: true }] : []),
      ...choicesOf(row).filter(({ targetInstanceId }) => !isAtHome || unfilled.has(targetInstanceId))
        .map(({ targetInstanceId, restoreTarget }) => ({ captureId, targetInstanceId, ...(restoreTarget ? { restoreTarget } : {}), version, isNow: false })),
    ];
  });
}

/** "Version 5.1" for each ID, the highest first. Two of the same number get a count. */
function labelsOf(ids: readonly string[], numbers: ReadonlyMap<string, string>): Array<{ id: string; label: string }> {
  const plain = ids.map((id) => ({ id, label: numbers.get(id) ? `Version ${numbers.get(id)}` : 'A version without a number' }))
    .sort((a, b) => b.label.localeCompare(a.label, 'en', { numeric: true }));
  const seen = new Map<string, number>();
  return plain.map(({ id, label }) => {
    const all = plain.filter((other) => other.label === label).length;
    const count = (seen.get(label) ?? 0) + 1;
    seen.set(label, count);
    return { id, label: all > 1 ? `${label} (${count} of ${all})` : label };
  });
}

/** What a person can choose about these saved sets of one module. Nothing when there is no choice. */
export function versionQuestions(captures: readonly ConfigResolution[]): VersionQuestion[] {
  const places = placesOf(captures);
  const unique = (ids: string[]) => [...new Set(ids)];
  const saved = labelsOf(unique(places.map(({ version }) => version)), new Map(captures.flatMap(({ sourceInstance }) => (sourceInstance ? [[sourceInstance.id, versionText(sourceInstance.rawVersion)] as const] : []))));
  const folders = labelsOf(unique(places.map(({ targetInstanceId }) => targetInstanceId)), new Map([
    ...captures.flatMap(({ targetCandidates }) => (targetCandidates ?? []).map(({ id, rawVersion }) => [id, versionText(rawVersion)] as const)),
    ...captures.flatMap((row) => choicesOf(row).map(({ targetInstanceId, version }) => [targetInstanceId, versionText(version)] as const)),
  ]));
  const targetsOf = (version: string, folder: string) => places
    .filter((place) => place.version === version && place.targetInstanceId === folder)
    .map(({ captureId, targetInstanceId, restoreTarget }): RestoreTargetMapping => ({ captureId, targetInstanceId, ...(restoreTarget ? { restoreTarget } : {}) }));
  const isTaken = (folder: string) => places.some((place) => place.isNow && place.targetInstanceId === folder);
  const isChoice = ({ options, startsEmpty }: VersionQuestion) => options.length > (startsEmpty ? 0 : 1);

  if (saved.length === 1) {
    return [{
      ask: 'Which version here gets these settings?',
      options: folders.map((folder) => ({ ...folder, targets: targetsOf(saved[0].id, folder.id) })),
      startsEmpty: !folders.some(({ id }) => isTaken(id)),
    }].filter(isChoice);
  }
  return folders.map(({ id: folder, label }): VersionQuestion => ({
    folder,
    ask: folders.length === 1 ? 'Which saved version comes back?' : `Which saved version goes to ${label.charAt(0).toLowerCase()}${label.slice(1)} here?`,
    options: saved.map((version) => ({ ...version, targets: targetsOf(version.id, folder) })).filter(({ targets }) => targets.length > 0),
    startsEmpty: !isTaken(folder),
  })).filter(isChoice);
}

/** The choice, as long as the engine still knows both ends of it. Else it asks again. */
export const standing = (captures: readonly ConfigResolution[], choice: VersionChoice | undefined): VersionChoice | undefined =>
  (choice?.targets.length && choice.targets.every(({ captureId, targetInstanceId }) => captures.some((row) => row.captureId === captureId && row.targetCandidates?.some(({ id }) => id === targetInstanceId)))
    ? choice : undefined);

const isSame = (a: RestoreTargetMapping, b: RestoreTargetMapping): boolean => a.captureId === b.captureId && a.targetInstanceId === b.targetInstanceId;

/** The questions with what the run follows now: the choice of the person, else that of the engine. */
export function askedVersions(captures: readonly ConfigResolution[], choice: VersionChoice | undefined): AskedVersion[] {
  const kept = standing(captures, choice);
  const now = captures.filter(isPlaced).map(({ captureId, targetInstanceId = '' }) => ({ captureId, targetInstanceId }));
  return (kept?.questions ?? versionQuestions(captures)).map((question) => {
    const optionIn = (list: readonly RestoreTargetMapping[]) => question.options.find(({ targets }) => targets.some((target) => list.some((other) => isSame(target, other))))?.id;
    const chosen = optionIn(kept?.targets ?? []) ?? optionIn(now);
    return { ...question, ...(chosen ? { chosen } : {}) };
  });
}

/** The choice after the person picked an option of a question. Without an option they take it back. */
export function chooseVersion(captures: readonly ConfigResolution[], choice: VersionChoice | undefined, question: VersionQuestion, optionId?: string): VersionChoice | undefined {
  const kept = standing(captures, choice);
  const added = question.options.find(({ id }) => id === optionId)?.targets ?? [];
  const dropped = question.options.flatMap(({ targets }) => targets);
  // One saved set goes to one folder, and one folder gets one saved version.
  const left = (kept?.targets ?? []).filter((target) => !dropped.some((other) => isSame(target, other))
    && !added.some(({ captureId, targetInstanceId }) => captureId === target.captureId || targetInstanceId === target.targetInstanceId));
  const targets = [...left, ...added];
  return targets.length > 0 ? { questions: kept?.questions ?? versionQuestions(captures), targets } : undefined;
}

/** They wait for a choice: until then none of them goes anywhere. After a first start they come without one. */
export const waitsForVersion = (captures: readonly ConfigResolution[], asked: readonly AskedVersion[]): boolean =>
  asked.length > 0 && !captures.some((row) => isPlaced(row) || row.reason === FIRST_START);

/** Why a choice of the person does not hold. */
export const badChoice = (captures: readonly ConfigResolution[]): string | undefined => captures.map(({ reason }) => (BAD_CHOICE.has(reason) ? knownReason(reason) : undefined)).find(Boolean);

/**
 * What the engine says of the folders of an app when settings come. `other`: they are of another version than their
 * folder. `start`: the installed version has no folder yet. `empty`: a folder gets nothing, or not all of it.
 */
export type FolderNote =
  | { is: 'other'; saved: string; folder: string; isThere: boolean }
  | { is: 'start'; installed: string }
  | { is: 'empty'; folder: string; isPart: boolean; fits: boolean };

/** `comes`: these settings come, came, or were there before. When nothing does, the reason of the engine says why, and only a missing folder is news. */
export function folderNotes(captures: readonly ConfigResolution[], comes: (row: ConfigResolution) => boolean = isPlaced): FolderNote[] {
  const placed = captures.filter(comes);
  const others = placed.flatMap((row): FolderNote[] => (row.folderVersion === undefined ? [] : [{
    is: 'other', saved: versionText(row.sourceInstance?.rawVersion), folder: versionText(row.folderVersion), isThere: row.status !== 'planned',
  }]));
  const waiting = captures.find(({ installedWithoutFolder }) => installedWithoutFolder);
  const unfilled = placed.length === 0 ? [] : captures.flatMap(({ unfilledFolders = [] }) => unfilledFolders);
  const empty = [...new Set(unfilled.map(({ targetInstanceId }) => targetInstanceId))].map((id): FolderNote => {
    const its = unfilled.filter(({ targetInstanceId }) => targetInstanceId === id);
    return {
      is: 'empty', folder: versionText(its.find(({ version }) => version)?.version),
      isPart: placed.some(({ targetInstanceId }) => targetInstanceId === id), fits: its.some(({ restoreTarget }) => !!restoreTarget),
    };
  });
  const all: FolderNote[] = [...others, ...(waiting ? [{ is: 'start' as const, installed: versionText(waiting.installedVersion) }] : []), ...empty];
  // Several sets of one app can say the same.
  return all.filter((note, at) => all.findIndex((other) => JSON.stringify(other) === JSON.stringify(note)) === at);
}

/** When it is said: before a run, after a try, or after a run. */
export type Moment = 'before' | 'try' | 'after';

export function folderNoteText(note: FolderNote, moment: Moment): string {
  switch (note.is) {
    case 'other':
      return `The settings${note.saved && ` of version ${note.saved}`} ${note.isThere ? 'are in' : moment === 'try' ? 'would go into' : 'go into'} the folder of ${note.folder ? `version ${note.folder}` : 'another version'}. Some options may not carry over`;
    case 'start':
      return `${note.installed ? `Version ${note.installed} is installed and` : 'The installed version'} has no folder for its settings yet. Start it once, then set up again`;
    case 'empty':
      return `${note.folder ? `The folder of version ${note.folder}` : 'Another folder of the app'} here ${{ before: 'gets', try: 'would get', after: 'got' }[moment]} ${note.isPart ? 'only a part of the settings' : 'nothing'}${note.fits ? '' : ', because no saved version can go there'}`;
  }
}

/** After a run: the saved versions of one module that came back, and those that are only in the save. */
export function versionsAfter(captures: readonly ConfigResolution[], came: (row: ConfigResolution) => boolean): { came: string[]; left: string[] } {
  const said = (rows: readonly ConfigResolution[]) => [...new Set(rows.flatMap(({ sourceInstance }) => versionText(sourceInstance?.rawVersion) || []))]
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  const here = said(captures.filter(came));
  // Only with `savedVersions` the engine says that the save has several.
  const others = captures.filter(({ reason, savedVersions = [] }) => STAYS_SAVED.has(reason) && savedVersions.length > 1);
  return { came: here, left: said(others).filter((version) => !here.includes(version)) };
}
