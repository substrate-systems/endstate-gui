/**
 * What an undo did, in the words that every screen shows. One function turns the live answers of
 * `rollback` and `revert` into a title and a list of facts, so that no screen writes its own. The title
 * says what the undo did, and a fact copies one field of an answer. Neither says how the computer is now:
 * only the engine can know that.
 */
import type { EndstateRevertData, EndstateRollbackData, RevertResultItem } from '../types';
import { additionName, additionsUndone, countAdditions, namesOf } from './additions';
import { oneLine } from './setup-text';
import { formatCount } from './pluralize';
import { PACKAGE_LEFT, packagesLeft, revertChanges, revertNotes, rollbackNotes, rollbackWarnings, settingsCount, type FilesUndo, type RollbackResult } from './run-undo';
import { EDITED, engineRefusal, entriesOf, needsRecovery, pendingUndoItems, plainPaths, settingName, undoNotes, type UndoRefusal } from './undo-refusal';

export interface UndoFact {
  text: string;
  /** The engine's words on it: causes and next steps. */
  notes?: string[];
  /** The engine's message on a command that failed or could not run. */
  error?: boolean;
  /** The package of an app that is still here. The text is its name, and the note says why. */
  app?: string;
}

type NameOf = (runId: string) => string;

const NOT_SURE = 'may not have gone back';
/** What the engine left beside the entries that it changed back. In the reason of an entry, each stands after a "; ". */
const leftBeside = (data: EndstateRevertData) => entriesOf(data).filter(({ status }) => status === 'reverted')
  .flatMap((item) => (item.reason ?? '').split('; ').slice(1).map((reason) => ({ ...item, reason })));
/** A folder of the setup that stays because something else is in it by now. The settings are back all the same. */
const FOLDER_STAYS = /^kept .+ because it holds other files$/;

export interface UndoAnswers {
  /** The live answer of `rollback`, or the preview that held it back. Null while the screen itself shows that part, absent when the undo had none. */
  apps?: { answer: RollbackResult; ran: boolean } | null;
  /** The settings part, as the functions that run `revert` return it. Absent when nothing says whether the run has one. */
  settings?: FilesUndo | null;
  /** The run that the undo was asked for. None when the undo was only to finish an interrupted restore. */
  runId?: string | null;
  /** The run's own result says that it activated a Home Manager configuration, which no undo of a run takes back. */
  homeManager?: boolean;
  /** The run's own result says that the one-time setup of a package manager ran, or may have left a part. No undo takes it back or names it. */
  oneTimeSetup?: boolean;
  onWindows?: boolean;
  /** Names a setup by its run, for a screen that does not name the setup of `runId` itself. */
  nameOf?: NameOf;
  nameApp?: (ref: string, id?: string) => string;
}

/** What can still be done for a part. open: the engine has more to do, or cannot. closed: it has not. */
type PartState = 'open' | 'closed';

/** The warnings of a rollback that speak of nothing left. Any other one, also one that no engine sends yet, can speak of something that is. */
// nosemgrep: ep-word-set-hint-js -- codes of the engine, not free text
const LEAVES_NOTHING: ReadonlySet<string> = new Set(['interrupted_restore_undone', 'user_bin_not_on_path', 'profile_path_conflict']);
// nosemgrep: ep-word-set-hint-js -- states of the engine, not free text
const LEFT_NOTHING: ReadonlySet<string> = new Set(['reverted', 'skip']);
/**
 * The engine sends this whole text as `warning` after every removal through a package manager that takes back no run by
 * itself. Any other text in that field, also one with this in it, speaks of something else that is left.
 */
const CAME_ALONG = 'What a package manager added along with an app can stay installed. Endstate keeps no list of it.';
/** What the field `warning` of a rollback says to a person. */
export const warningLine = (warning: string | null | undefined) =>
  (warning === CAME_ALONG ? 'Some apps bring other parts along, and those can stay on this computer. Endstate keeps no list of them.' : warning);

export interface UndoResult {
  title: 'Back to how it was' | 'The settings are back' | 'The apps are back to how they were' | 'Partly undone' | 'Nothing was undone' | 'Undo ran into a problem';
  /** A field of an answer proves that something went back. */
  changed: boolean;
  facts: UndoFact[];
  /** The packages that it removed. A fact has their count. */
  removed: Array<{ ref: string; id?: string }>;
  apps?: PartState;
  settings?: PartState;
  /** The apps, or the files when nobody knows the app, with a setting that it left as it is. */
  left?: string[];
  /** Set when the engine still asks to finish an interrupted restore first, which another try may do. */
  unfinished?: UndoRefusal;
}

/** What of a setup went back: its apps, its settings, or both. */
export type SetupUndone = 'all' | 'apps' | 'settings';

/** Null while the engine still has something of it to do. `lookedAtFiles`: the undo was about the settings too, also when there were none. */
export function undoneOf({ apps, settings }: Pick<UndoResult, 'apps' | 'settings'>, lookedAtFiles = !!settings): SetupUndone | null {
  if (apps === 'open' || settings === 'open' || !(apps || settings)) return null;
  return !apps ? 'settings' : lookedAtFiles ? 'all' : 'apps';
}

/** What the app keeps of an undo beside its setup. */
export interface SetupUndo {
  /** The parts that the engine has closed, so nobody asks for them again. */
  undone?: SetupUndone;
  /** The page of the undo did not say that they went back whole. */
  as?: 'partly' | 'nothing';
  /** The apps with a setting that stayed, also when the undo is whole without it. */
  left?: string[];
}

/** The same answer that the page gives. Null when nothing went back and the undo can still be tried. */
export function undoNoteOf(result: Pick<UndoResult, 'title' | 'changed' | 'apps' | 'settings' | 'left'>, lookedAtFiles?: boolean): SetupUndo | null {
  const undone = undoneOf(result, lookedAtFiles);
  if (!undone) return result.changed ? { as: 'partly' } : null;
  if (result.title === 'Nothing was undone') return { undone, as: 'nothing' };
  const { left } = result;
  return { undone, ...(result.title === 'Partly undone' ? { as: 'partly' } : {}), ...(left ? { left } : {}) };
}

const counted = (count: number, noun: string, one: string, many: string) => count > 0 && `${count} ${noun}${count > 1 ? `s ${many}` : ` ${one}`}`;

/** " of <setup>", only for a run that an answer names. "Another setup" is known only beside a run that was asked for. */
const ownerIn = (runId?: string | null, nameOf?: NameOf) => (named?: string | null) =>
  (!named || (!nameOf && !runId) ? '' : ` of ${nameOf?.(named) ?? (named === runId ? 'this setup' : 'another setup')}`);

/** The settings that an undo leaves alone: those that wait, by the run that an item names, and those that changed since. */
export function settingFacts(data: EndstateRevertData, runId?: string | null, nameOf?: NameOf): UndoFact[] {
  const { dryRun, revertedRestoreRunId: named } = data;
  // A live answer about another run leaves open whose setting an entry without an owner is.
  const known = dryRun || !named || named === runId;
  const ownerOf = ({ restoreRunId }: RevertResultItem) => (known && restoreRunId === runId ? '' : ownerIn(runId, nameOf)(restoreRunId));
  const waiting = pendingUndoItems(data);
  const fact = (items: RevertResultItem[], one: string, many: string, owner = '') =>
    ({ text: `${items.length} setting${items.length > 1 ? 's' : ''}${owner} ${items.length > 1 ? many : one}`, notes: undoNotes(items) });
  const kept = entriesOf(data).filter((item) => item.status === 'kept');
  const unclear = dryRun ? [] : entriesOf(data).filter(({ status }) => !LEFT_NOTHING.has(status) && !['kept', 'pending', 'failed'].includes(status));
  return [
    ...[...new Set(waiting.map(ownerOf))].map((owner) => fact(waiting.filter((item) => ownerOf(item) === owner), 'has to wait', 'have to wait', owner)),
    ...(kept.length ? [fact(kept, 'stays as it is', 'stay as they are')] : []),
    ...(unclear.length ? [fact(unclear, NOT_SURE, NOT_SURE)] : []),
    ...[...undoNotes(leftBeside(data)), ...revertNotes(data)].map((text) => ({ text })),
  ];
}

/** The packages that a rollback removes or removed, each once, with the app that installed it when the engine names it. */
export function removedPackages(data: EndstateRollbackData): Array<{ ref: string; id?: string }> {
  const named = data.removedPackages ?? [];
  return [...named, ...(data.removedRefs ?? []).filter((ref) => !named.some((item) => item.ref === ref)).map((ref) => ({ ref }))];
}

/** Why a part failed or did not run, in the engine's words. `lead` names the part. */
export const problem = (lead: string | false, { message, nextStep, cause }: UndoRefusal): UndoFact[] => [
  ...(lead ? [{ text: lead }] : []),
  { text: message, notes: [nextStep, cause && `Cause: ${cause}`].filter((note) => !!note) as string[], error: true },
];

/** The engine answers a command that did not finish with an error. Without one, nothing says what the command did. */
const failure = (part: string, answered: boolean, alone: boolean) =>
  (!answered ? `Endstate did not report what happened to ${part}.` : !alone && `The undo of ${part} did not finish.`);

/** What the confirmation of an undo says when the setup activated a Home Manager configuration. */
export const HOME_MANAGER_NOT_BACK: UndoFact = { text: 'This undo does not bring back what Home Manager replaced.' };

/** What stays of the extensions and tools, each with the reason. */
export const additionFacts = (others: ReturnType<typeof additionsUndone>['others']): UndoFact[] =>
  others.map(({ row, says }) => ({ text: additionName(row), notes: [says, ...(row.command ? [`In a terminal: ${oneLine(row.command)}`] : [])] }));

export function undoResult({ apps, settings, runId, homeManager, oneTimeSetup, onWindows, nameOf, nameApp = (ref) => ref }: UndoAnswers): UndoResult {
  const of = ownerIn(runId, nameOf);
  const facts: UndoFact[] = [];
  const say = (...texts: Array<string | false | null | undefined>) => texts.forEach((text) => text && facts.push({ text }));
  const alone = !apps || !settings || settings.state === 'none';
  let changed = false;
  let failed = false;
  let partly = false;
  /** False when something is left that no undo takes back: what a package manager brought along with an app, or a folder that holds other files. */
  let isWhole = true;
  let appsPart: PartState | undefined;
  let settingsPart: PartState | undefined;
  let unfinished: UndoRefusal | undefined;
  let removed: UndoResult['removed'] = [];
  let left: string[] | undefined;
  const answer = settings?.answer;
  /** Whether an entry is about the setup that the undo was asked for. One that names no run can be. */
  const asked = ({ restoreRunId }: RevertResultItem) => !runId || !restoreRunId || restoreRunId === runId;
  const leaves = (data: EndstateRevertData) => !!data.warnings?.length || entriesOf(data).some((item) => !LEFT_NOTHING.has(item.status) && asked(item))
    || leftBeside(data).some(({ reason }) => !FOLDER_STAYS.test(reason));
  const saySkipped = (data: EndstateRevertData) => {
    const put = revertChanges(data);
    // Where the setup wrote nothing, nothing can stay of it.
    const skipped = entriesOf(data).filter(({ status, targetPath, unwritten }) => status === 'skip' && !unwritten && !put.some((other) => other.targetPath === targetPath));
    // The name of its app, or of the file when nobody knows the app.
    const all = [...new Set(skipped.map(({ app, targetPath }) => app ?? settingName(targetPath)))];
    if (all.length > 0) left = all;
    const names = new Set(all.filter(Boolean));
    for (const name of names) facts.push({ text: name, notes: [put.some(({ app }) => app === name) ? 'Its other settings stay as they are' : 'Left as it is'] });
    // Entries that an answer only counts have no path.
    if (names.size === 0) say(counted(skipped.length, 'setting', 'was left as it is.', 'were left as they are.'));
  };

  if (apps && !apps.ran) {
    appsPart = 'open';
    partly = true;
    if (apps.answer.success) say('Apps and app preferences were not undone.', ...rollbackNotes(apps.answer, nameApp));
    else facts.push(...problem('Apps and app preferences were not undone.', engineRefusal(apps.answer)));
  } else if (apps) {
    const { answer } = apps;
    const error = answer.envelope?.error;
    const data = answer.envelope?.data?.dryRun ? undefined : answer.envelope?.data;
    removed = data ? removedPackages(data) : [];
    // Without preferences, a rollback that removed no package lists them only in its error.
    const stayed = data?.failedRefs ?? (typeof error?.detail?.failed === 'string' ? error.detail.failed.split(', ') : []);
    // A failed rollback can name the package state that it was to go to. It went there only when it recorded that, or when
    // saving that record is what failed.
    const switched = !!data?.toNative && (answer.success || !!data.newGeneration || error?.code === 'PROVENANCE_WRITE_FAILED');
    const preferences = (status: string) => data?.settings?.filter((item) => item.status === status).length ?? 0;
    const added = additionsUndone(data?.additions);
    const wentBack = switched || removed.length > 0 || added.removed.length > 0 || preferences('reverted') > 0;
    const closed = answer.success && !!data && !data.partial;
    failed = !answer.success;
    const warnings = rollbackWarnings(data);
    const warns = (code: string) => warnings.some(warning => warning.code === code);
    const packagesStay = stayed.length > 0 || warns(PACKAGE_LEFT);
    changed = wentBack || warns('interrupted_restore_undone');
    isWhole = !data?.warning;
    partly = !closed || stayed.length > 0 || added.others.some(({ row }) => row.status !== 'put_back') || !!data.settings?.some(({ status }) => status !== 'reverted') || warnings.some(({ code }) => !LEAVES_NOTHING.has(code))
      || (!!data.warning && data.warning !== CAME_ALONG);
    appsPart = closed ? 'closed' : 'open';
    if (removed.length > 0) facts.push({ text: removed.length === 1 ? '1 app' : `${removed.length} apps`, notes: ['Removed'] });
    if (added.removed.length > 0) facts.push({ text: countAdditions(added.removed), notes: [`Removed: ${namesOf(added.removed)}`] });
    facts.push(...additionFacts(added.others));
    const left = packagesLeft(data, nameApp);
    facts.push(...[...new Set([...stayed, ...left.map(({ ref }) => ref)])].map((ref) =>
      ({ text: nameApp(ref), notes: [left.find((one) => one.ref === ref)?.why ?? 'It could not be removed'], app: ref })));
    say(
      switched && `${packagesStay ? 'The other packages' : 'Packages'} returned to their state before this setup`,
      counted(preferences('reverted'), 'app preference', 'was put back.', 'were put back.'),
      counted(preferences('kept'), 'app preference', 'stays as it is.', 'stay as they are.'),
      counted(preferences('skipped'), 'app preference', 'has to wait.', 'have to wait.'),
      counted(preferences('failed'), 'app preference', 'could not be put back.', 'could not be put back.'),
      counted(data?.settings?.filter(({ status }) => !['reverted', 'kept', 'skipped', 'failed'].includes(status)).length ?? 0, 'app preference', `${NOT_SURE}.`, `${NOT_SURE}.`),
      closed && !wentBack && 'Endstate marked this setup as undone, so that earlier ones can be undone.',
    );
    if (!answer.success) facts.push(...problem(failure('apps and app preferences', !!error, alone), engineRefusal(answer)));
    say(warningLine(data?.warning), ...rollbackNotes(answer, nameApp).filter((note) => !left.some(({ why }) => why === note)));
  }

  if (settings && !answer) {
    // No live revert ran: the look before it held this part back, or found only settings that the person changed.
    if (settings.refusal) {
      settingsPart = 'open';
      facts.push(...problem(!alone && 'Restored settings and files were not undone.', settings.refusal));
    }
    if (settings.data) {
      if (settings.state === 'none') saySkipped(settings.data);
      facts.push(...settingFacts(settings.data, runId, nameOf));
    }
    partly ||= !!settings.refusal || (!!settings.data && leaves(settings.data));
  } else if (answer?.success) {
    const { data } = answer.envelope;
    const { revertedRestoreRunId: named, revertCount, failCount } = data;
    const waiting = pendingUndoItems(data);
    const waits = waiting.some(asked);
    const elsewhere = !!runId && named !== runId;
    const open = waits || elsewhere || failCount > 0;
    changed ||= revertCount > 0;
    isWhole &&= leftBeside(data).length === 0;
    partly ||= open || leaves(data);
    settingsPart = open ? 'open' : 'closed';
    say(
      settings?.finishes && !waiting.length && !failCount && 'The interrupted restore is finished.',
      named && (nameOf || named !== runId) && of(named) && `This undo covers the settings${of(named)}.`,
      elsewhere && !waits && `Endstate did not say that it undid the settings${of(runId)}.`,
      !revertCount && 'No setting was put back.',
    );
    if (revertCount > 0) {
      const back = (data.results ?? []).filter(({ status }) => status === 'reverted');
      facts.push({ text: back.length === revertCount ? settingsCount(back) : formatCount(revertCount, 'setting'), notes: ['Put back'] });
    }
    say(
      counted(failCount, 'setting', 'could not be put back.', 'could not be put back.'),
    );
    saySkipped(data);
    facts.push(...settingFacts(data, runId, nameOf));
  } else if (answer) {
    const error = answer.envelope?.error;
    const refusal = engineRefusal(answer);
    failed = true;
    settingsPart = 'open';
    if (needsRecovery(error)) {
      const nextStep = [refusal.nextStep, 'A restore was interrupted, and Undo has to finish it first.'].filter(Boolean).join(' ');
      unfinished = { ...refusal, title: 'Undo ran into a problem', nextStep, offerUndo: true, tried: true };
    }
    say(failure('the restored settings and files', !!error, alone), error?.detail?.reason === 'target_changed_since_restore' && EDITED);
    facts.push(...problem(false, unfinished ?? refusal));
  }
  const copy = answer?.success ? answer.envelope.data.backupLocation : answer?.envelope?.error?.detail?.backupLocation;
  say(
    !!copy && `A copy of the files is in: ${plainPaths(`${copy}`)}`,
    changed && homeManager && 'Files that Home Manager placed stay as they are.',
    changed && oneTimeSetup && 'What the one-time setup put on this computer stays.',
    changed && apps?.ran && !settings && 'If the setup also put back settings or files, they are not part of this undo.',
    apps === undefined && `This undo does not cover apps or app preferences. ${onWindows ? 'To remove an app, use Windows Settings.'
      : 'Undo changes on the page with your saves shows what else can be undone.'}`,
  );
  const title = failed ? 'Undo ran into a problem' : !changed ? 'Nothing was undone' : partly || homeManager ? 'Partly undone' // the files of Home Manager always stay
    // The other part of the setup stays, or can.
    : apps === undefined || (!apps && (!isWhole || oneTimeSetup)) ? 'The settings are back' : (apps && !settings) || !isWhole || oneTimeSetup ? 'The apps are back to how they were' : 'Back to how it was';
  // Both commands can name the same interrupted restore.
  const once = facts.filter(({ text, notes }, at) => !!notes?.length || facts.findIndex((fact) => fact.text === text) === at);
  return { title, changed, facts: once, removed, apps: appsPart, settings: settingsPart, left, unfinished };
}
