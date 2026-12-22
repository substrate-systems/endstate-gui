/**
 * What an undo did, in the words that every screen shows. One function turns the live answers of
 * `rollback` and `revert` into a title and a list of facts, so that no screen draws a conclusion of
 * its own. A fact comes from one field of an answer. The title says "Undone" only with proof that every part
 * of the setup is as it was before: the setup's own record says what it changed, and the answers what went back.
 */
import type { EndstateRevertData, EndstateRollbackData, RevertResultItem } from '../types';
import { revertChanges, rollbackNotes, runChangedApps, type FilesUndo, type RollbackResult } from './run-undo';
import { filesAfter, pathOf, type FileState, type SetupRecord } from './setup-record';
import { EDITED, engineRefusal, entriesOf, needsRecovery, pendingUndoItems, undoNotes, type UndoRefusal } from './undo-refusal';

export interface UndoFact {
  text: string;
  /** The engine's words on it: causes and next steps. */
  notes?: string[];
  /** The engine's message on a command that failed or could not run. */
  error?: boolean;
}

type NameOf = (runId: string) => string;

export interface UndoAnswers {
  /** The live answer of `rollback`, or the preview that held it back. Null while the screen itself shows that part, absent when the undo had none. */
  apps?: { answer: RollbackResult; ran: boolean } | null;
  /** The settings part, as the functions that run `revert` return it. */
  settings?: FilesUndo | null;
  /** The run that the undo was asked for. None when the undo was only to finish an interrupted restore. */
  runId?: string | null;
  /** What this app knows of that run. Nothing does after a restart. */
  record?: SetupRecord;
  /** The engine's history does not hold the apps of that run any more. */
  appsGone?: boolean;
  onWindows?: boolean;
  /** Names a setup by its run, for a screen that does not name the setup of `runId` itself. */
  nameOf?: NameOf;
  nameApp?: (ref: string, id?: string) => string;
}

/** open: the engine has more to do for this part, or cannot. closed: it has not. undone: and what the part changed went back. */
type PartState = 'open' | 'closed' | 'undone';

export interface UndoResult {
  title: 'Undone' | 'Settings undone' | 'Partly undone' | 'Nothing was undone' | 'Undo did not finish';
  /** A field of an answer proves that something went back. */
  changed: boolean;
  facts: UndoFact[];
  apps?: PartState;
  settings?: PartState;
  /** Set when the engine still asks to finish an interrupted restore first, which another try may do. */
  unfinished?: UndoRefusal;
  /** The record of the run, with what this undo has proven to be back. */
  record?: SetupRecord;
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
  return [
    ...[...new Set(waiting.map(ownerOf))].map((owner) => fact(waiting.filter((item) => ownerOf(item) === owner), 'has to wait', 'have to wait', owner)),
    ...(kept.length ? [fact(kept, 'stays as you changed it', 'stay as you changed them')] : []),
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

export function undoResult({ apps, settings, runId, record, appsGone, onWindows, nameOf, nameApp = (ref) => ref }: UndoAnswers): UndoResult {
  const of = ownerIn(runId, nameOf);
  const facts: UndoFact[] = [];
  const say = (...texts: Array<string | false | null | undefined>) => texts.forEach((text) => text && facts.push({ text }));
  const alone = !apps || !settings || settings.state === 'none';
  let changed = false;
  let failed = false;
  let appsPart: PartState | undefined;
  let settingsPart: PartState | undefined;
  let unfinished: UndoRefusal | undefined;
  /** Whether an entry is about the setup that the undo was asked for. One that names no run can be. */
  const asked = ({ restoreRunId }: RevertResultItem) => !runId || !restoreRunId || restoreRunId === runId;
  const answer = settings?.answer;
  const told = answer?.success ? answer.envelope.data : settings?.state === 'none' ? settings.data : undefined;
  const files = filesAfter(record, told && (!runId || told.revertedRestoreRunId === runId) ? { ...told, results: entriesOf(told).filter(asked) } : undefined);
  const is = (...states: FileState[]) => [...files.values()].filter((state) => states.includes(state)).length;
  const saySkipped = (data: EndstateRevertData) => {
    const paths = (items: RevertResultItem[]) => new Set(items.map(pathOf));
    const put = paths(revertChanges(data));
    const count = [...paths(entriesOf(data).filter(({ status }) => status === 'skip'))].filter((path) => !put.has(path)).length;
    const untold = is('untold');
    say(
      counted(count, 'file', 'had nothing to put back.', 'had nothing to put back.'),
      untold > 0 && `Endstate does not say whether the setup changed ${untold < count ? `${untold} of them` : count > 1 ? 'them' : 'it'}.`,
    );
  };

  if (apps && !apps.ran) {
    appsPart = 'open';
    if (apps.answer.success) say('Apps and app preferences were not undone.', ...rollbackNotes(apps.answer));
    else facts.push(...problem('Apps and app preferences were not undone.', engineRefusal(apps.answer)));
  } else if (apps) {
    const { answer } = apps;
    const error = answer.envelope?.error;
    const data = answer.envelope?.data?.dryRun ? undefined : answer.envelope?.data;
    const removed = data ? removedPackages(data) : [];
    // Without preferences, a rollback that removed no package lists them only in its error.
    const stayed = data?.failedRefs ?? (typeof error?.detail?.failed === 'string' ? error.detail.failed.split(', ') : []);
    // A failed rollback can name the package state that it was to go to. It went there only when it recorded that, or when
    // saving that record is what failed.
    const switched = !!data?.toNative && (answer.success || !!data.newGeneration || error?.code === 'PROVENANCE_WRITE_FAILED');
    const preferences = (status: string) => data?.settings?.filter((item) => item.status === status).length ?? 0;
    const wentBack = switched || removed.length > 0 || preferences('reverted') > 0;
    const closed = answer.success && !!data && !data.partial;
    failed = !answer.success;
    changed = wentBack || !!data?.warnings?.some((warning) => warning.code === 'interrupted_restore_undone');
    appsPart = !closed ? 'open' : stayed.length || ['kept', 'skipped', 'failed'].some(preferences) ? 'closed' : 'undone';
    say(
      switched && `${stayed.length ? 'The other packages' : 'Packages'} returned to their state before this setup`,
      ...removed.map(({ ref, id }) => `Removed · ${nameApp(ref, id)}`),
      ...stayed.map((ref) => `Failed to remove · ${nameApp(ref)}`),
      counted(preferences('reverted'), 'app preference', 'was put back.', 'were put back.'),
      counted(preferences('kept'), 'app preference', 'stays as it is.', 'stay as they are.'),
      counted(preferences('skipped'), 'app preference', 'has to wait.', 'have to wait.'),
      counted(preferences('failed'), 'app preference', 'could not be put back.', 'could not be put back.'),
      closed && !wentBack && 'Endstate marked this setup as undone, so that earlier ones can be undone.',
    );
    if (!answer.success) facts.push(...problem(failure('apps and app preferences', !!error, alone), engineRefusal(answer)));
    say(data?.warning, ...rollbackNotes(answer));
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
  } else if (answer?.success) {
    const { data } = answer.envelope;
    const { revertedRestoreRunId: named, revertCount, failCount } = data;
    const waiting = pendingUndoItems(data);
    const waits = waiting.some(asked);
    const unnamed = !!runId && named !== runId && !waits;
    changed ||= revertCount > 0;
    settingsPart = waits || unnamed || failCount > 0 ? 'open' : revertCount > 0 ? 'undone' : 'closed';
    say(
      settings?.finishes && !waiting.length && !failCount && 'The interrupted restore is finished.',
      named && (nameOf || named !== runId) && of(named) && `This undo covers the settings${of(named)}.`,
      unnamed && `Endstate did not say that it undid the settings${of(runId)}.`,
      counted(revertCount, 'setting', 'was put back.', 'were put back.') || 'No setting was put back.',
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
      unfinished = { ...refusal, title: 'Undo did not finish', nextStep, offerUndo: true, tried: true };
    }
    say(failure('the restored settings and files', !!error, alone), error?.detail?.reason === 'target_changed_since_restore' && EDITED);
    facts.push(...problem(false, unfinished ?? refusal));
  }
  const copy = answer?.success ? answer.envelope.data.backupLocation : answer?.envelope?.error?.detail?.backupLocation;
  say(!!copy && `A copy of the files is in: ${copy}`);

  // The only place that decides whether a setup is undone. A part that did not run, waits, failed or is not told has no proof.
  const appsBack = appsPart === 'undone' || (!!record && (!!record.back?.apps || !runChangedApps(record.actions, record.settings)));
  const homeManager = !!record?.homeManager?.activated;
  const filesBack = !!record && !failed && !homeManager && is('back') === files.size;
  // An undo without a part for the apps, of a setup that installed some and changed no app preference, leaves only those.
  const onlyAppsStay = apps === undefined && !appsBack && settingsPart === 'undone' && !appsGone && !record?.back?.appsTried
    && runChangedApps(record?.actions ?? [], undefined) && !runChangedApps([], record?.settings);
  const title = !changed ? (failed ? 'Undo did not finish' : 'Nothing was undone')
    : filesBack && appsBack ? 'Undone' : filesBack && onlyAppsStay ? 'Settings undone' : 'Partly undone';

  // Why it is not, where no answer says it. A settings part that is open says why, and one that a screen still offers comes later.
  const quiet = settingsPart === 'open' || settings?.state === 'ready' || settings?.state === 'held';
  say(
    (is('stays') > 0 || (changed && homeManager)) && 'Files that this setup placed stay as they are.',
    changed && !!record && !quiet && is('unheard') > 0 && 'Other files that this setup placed may stay.',
    title === 'Settings undone' ? `The apps of this setup stay installed.${onWindows ? ' To remove them, use Windows Settings.' : ''}`
      : changed && !!record && !appsBack && apps === undefined && 'Apps and app preferences are not part of this undo.',
    changed && !record && !quiet && 'This app has no record of what the setup changed, so it cannot tell whether everything is back.',
  );
  return {
    title, changed, facts, apps: appsPart, settings: settingsPart, unfinished,
    record: record && { ...record, back: { apps: appsBack, appsTried: record.back?.appsTried || !!apps?.ran, files: [...files.keys()].filter((path) => files.get(path) === 'back') } },
  };
}
