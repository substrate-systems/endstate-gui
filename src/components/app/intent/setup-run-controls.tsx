import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { EngineExecResult } from '@/lib/engine-exec';
import type { ApplyAction, EndstateEnvelope, EndstateRollbackData, EndstateVerifyData, PortableSettingResult, RestoreResult } from '@/types';
import { SetupSettingResults, reasonText, settingAppName } from './destination-setup-details';
import { UndoFacts } from './undo-facts';
import {
  asked, finishesRestore, previewRunFiles, revertChanges, rollbackCanRun, rollbackHasChanges, rollbackNotes, runChangedApps, undoRunFiles,
  type FilesUndo, type RevertResult,
} from '@/lib/run-undo';
import { engineRefusal, refusalText } from '@/lib/undo-refusal';
import { problem, removedPackages, settingFacts, undoResult, type UndoResult } from '@/lib/undo-result';
import { BackendSetupNotice } from '@/components/app/backend-setup-notice';
import { readBackendSetup } from '@/lib/backend-setup';
import { useOneRun } from '@/lib/use-one-run';
import type { SetupLeftover } from '@/lib/undo-copy';
import { allEntries, joinVerifyData } from '@/lib/join-apps';

type CheckResult<T> = EngineExecResult<EndstateEnvelope<T>>;

/** What a confirmed undo reversed, for the screen that shows the run. */
export interface UndoReport {
  /** `rollback` undid the run's packages and app preferences. */
  apps: boolean;
  /** `revert` undid the run's restored settings and files. */
  files: boolean;
  verdict: UndoResult['title'];
}

type VerifyItem = NonNullable<EndstateVerifyData['results']>[number];

/** What the check found for an app that did not pass; the passed apps are one count. */
function appVerdict(item: VerifyItem, needsSetup: boolean): string {
  if (item.reason === 'backend_unavailable') return `Not checked · ${reasonText(item.reason, needsSetup)}`;
  if (item.status === 'skipped') return `Not checked${item.message ? ` · ${item.message}` : item.reason ? ` · ${reasonText(item.reason)}` : ''}`;
  return item.message || 'Check failed';
}

export function SetupRunControls({ onVerify, onRollback, onRevert, runId, restored = false, onUndone, onUndoing, actions, earlierActions, settings, initialRollback, initialRevert, undoneAbove = false, leftover = () => 'unknown', restoreItems }: {
  onVerify?: () => Promise<CheckResult<EndstateVerifyData>>;
  onRollback?: (dryRun: boolean) => Promise<CheckResult<EndstateRollbackData>>;
  /** The engine's `revert`, for what `rollback` leaves: restored settings and files. With it and `runId`, this card undoes both. */
  onRevert?: (dryRun: boolean) => Promise<RevertResult>;
  /** The run that this card undoes. A revert runs only when its preview names this run. */
  runId?: string;
  /** The run's own data shows that it restored settings or files. */
  restored?: boolean;
  /** Called when a confirmed undo has reversed a part of the run, so the screen can stop describing that part as done. */
  onUndone?: (report: UndoReport) => void;
  /** Called around a confirmed undo, so that the screen keeps this card until its result is here. */
  onUndoing?: (undoing: boolean) => void;
  /** The run's apps, to name the packages that undo lists by reference. */
  actions?: ApplyAction[];
  /** The apps of setups this screen ran earlier. An undo that no card of its own started may belong to any of them, so only a package's ref names it from here. */
  earlierActions?: ApplyAction[];
  /** The run's settings: a verify row names only its module, and these say which app owns that module. */
  settings?: PortableSettingResult[];
  /** An undo preview the screen already fetched, shown as if the person had asked for it here. */
  initialRollback?: CheckResult<EndstateRollbackData>;
  initialRevert?: RevertResult;
  /** Set when the card above this one already says the undo is complete, so its verdict is not said twice. */
  undoneAbove?: boolean;
  /** What the run's own data shows that an undo leaves in place, with or without its restored files. Unknown when no run data is at hand. */
  leftover?: (restoreUndone: boolean) => SetupLeftover;
  /** The restored files as the run's own result lists them. */
  restoreItems?: RestoreResult[];
}) {
  const [pending, setPending] = useState('');
  const oneRun = useOneRun();
  const working = pending !== '';
  const [checked, setChecked] = useState<CheckResult<EndstateVerifyData> | null>(null);
  const [rollback, setRollback] = useState<CheckResult<EndstateRollbackData> | null>(initialRollback ?? null);
  const [error, setError] = useState('');
  const [previewed, setPreviewed] = useState(true);
  // Without a live rollback, a preview that could not run holds the apps back; it is not a failed undo.
  const [appsTried, setAppsTried] = useState(false);
  const [files, setFiles] = useState<FilesUndo | null>(() => initialRevert && runId ? previewRunFiles(initialRevert, runId, restored, initialRollback) : null);
  const beforePreview = useRef<{ rollback: typeof rollback; appsTried: boolean; files: FilesUndo | null; previewed: boolean } | null>(null);
  const data = rollback?.envelope?.data;
  const appsReady = !appsTried && rollbackCanRun(rollback);
  // With `revert` at hand, a run with nothing for `rollback` is no failure: it only restored files.
  const appsNone = !!onRevert && !appsTried && rollback?.envelope?.error?.code === 'GENERATION_NOT_FOUND' && !runChangedApps(actions, settings);
  // An undo by run id leaves what Home Manager activated, so such a run is not "nothing to undo".
  const homeManagerStays = appsNone && leftover(true) === 'files';
  const appsHeld = !!rollback && !appsTried && !appsReady && !appsNone;
  const filesShown = !!files && (files.state !== 'none' || !!files.data?.keptCount);
  const canConfirm = appsReady || files?.state === 'ready';
  // The run's app name when the screen has it, else the package's own ref. A manifest id is never shown: it names nothing a person knows.
  const runEntries = allEntries(actions);
  const packageName = (ref: string, id?: string) =>
    (id ? runEntries?.find(action => action.id === id)?.name : undefined)
    || runEntries?.find(action => action.ref === ref)?.name
    || earlierActions?.find(action => action.ref === ref)?.name
    || ref;
  /** What the parts that ran did, and once the undo is confirmed also what held the other one back. A preview words the settings part itself. */
  const resultOf = (answer: typeof rollback, ran: boolean, part: FilesUndo | null, confirmed: boolean) => undoResult({
    apps: answer && (ran || (confirmed && !appsNone)) ? { answer, ran } : null,
    settings: confirmed || part?.state === 'ran' ? part : part && { state: part.state },
    runId, leftover, restoreItems, nameApp: packageName,
  });
  const result = resultOf(rollback, appsTried, files, !previewed);
  // A part that the engine has closed is not asked for again.
  const appsDone = !!result.apps && result.apps !== 'open';
  const filesDone = !!result.settings && result.settings !== 'open';
  const appsPreview = appsTried || !previewed ? null : rollback;
  const filesPreview = filesShown && previewed && files.state !== 'ran' ? files : null;
  const refusal = appsPreview && !appsPreview.success && (!appsNone || homeManagerStays) ? problem(false, engineRefusal(appsPreview)) : [];
  const title = canConfirm ? 'Undo preview'
    : !previewed ? result.title
    : !appsHeld && !homeManagerStays && files?.state !== 'held' ? 'Nothing to undo'
    : rollback?.envelope || files ? 'Undo preview unavailable' : 'Undo result unavailable';
  const verification = checked?.envelope;
  // One check per app, as the run's list has one row per app.
  const joined = verification?.data && joinVerifyData(verification.data, actions);
  const summary = joined?.summary;
  const items = joined?.results;
  const verifiedSetup = readBackendSetup(verification?.data?.warnings);
  // A verify row names its module, so the app that owns that module in this run names the row instead.
  const verifiedSettings = items?.filter(item => item.type === 'setting').map(item => {
    const owner = settings?.find(setting => setting.moduleId === item.name);
    return { ...item, name: (owner && settingAppName(owner, actions)) || item.name };
  });
  const failed = items?.filter(item => item.status === 'fail');
  // Settings have their own list below; every other result that did not pass is named here.
  const unsettled = items?.filter(item => item.type !== 'setting' && item.status !== 'pass');
  // Only app results count as apps: captured configuration and manifest checks are checks, not apps.
  const passedApps = items?.filter(item => item.type === 'app' && item.status === 'pass').length ?? 0;
  const incomplete = !summary || !items || summary.total !== items.length ||
    summary.total !== summary.pass + summary.fail + (summary.skipped ?? 0);
  const verificationTitle = !verification ? 'Verification result unavailable'
    : verification.error ? 'Verification unavailable'
    : !verification.success || summary?.fail || failed?.length ? 'Verification found issues'
    : incomplete || !summary.total ? 'Verification incomplete'
    : summary.skipped ? `Verification complete, ${summary.skipped} not checked`
    : 'Verification complete';

  const verify = () => oneRun(async () => {
    if (!onVerify || working) return;
    setPending('Verifying setup…');
    setError('');
    setChecked(null);
    try {
      setChecked(await onVerify());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Verification result unavailable.');
    } finally {
      setPending('');
    }
  });

  // Packages and preferences first, so that no app being removed writes over what `revert` puts back.
  // A part that is already undone is not asked for again, and one part failing does not stop the other.
  const undo = (dryRun: boolean) => oneRun(async () => {
    if (!onRollback || working || (!dryRun && !canConfirm)) return;
    setPending(dryRun ? 'Checking undo…' : 'Undoing changes…');
    setError('');
    if (!dryRun) setChecked(null);
    beforePreview.current = dryRun && (appsDone || filesDone) ? { rollback, appsTried, files, previewed } : null;
    setRollback(null);
    setFiles(null);
    setPreviewed(dryRun);
    if (!dryRun) onUndoing?.(true);
    let nextRollback = dryRun && !appsDone ? null : rollback;
    let nextTried = dryRun ? appsDone && appsTried : appsTried;
    let nextFiles = dryRun && !filesDone ? null : files;
    try {
      if (dryRun ? !appsDone : appsReady) {
        nextTried = !dryRun;
        nextRollback = await asked(() => onRollback(dryRun));
      }
      if (onRevert && runId && (dryRun ? !filesDone : files?.state === 'ready')) {
        nextFiles = dryRun ? previewRunFiles(await asked(() => onRevert(true)), runId, restored, nextRollback) : await undoRunFiles(onRevert, runId);
      } else if (!dryRun && files?.refusal && finishesRestore(nextRollback)) {
        // The answer that held the files back is out of date now.
        nextFiles = { state: 'held', refusal: { ...files.refusal, message: 'Preview the undo again to see what is left of them.', nextStep: null, cause: undefined } };
      }
      setRollback(nextRollback);
      setAppsTried(nextTried);
      setFiles(nextFiles);
      const next = resultOf(nextRollback, nextTried, nextFiles, !dryRun);
      const apps = next.apps === 'undone';
      const reverted = next.settings === 'undone';
      if (!dryRun && ((apps && !appsDone) || (reverted && !filesDone))) onUndone?.({ apps, files: reverted, verdict: next.title });
    } finally {
      setPending('');
      if (!dryRun) onUndoing?.(false);
    }
  });

  const cancel = () => {
    const before = beforePreview.current;
    setRollback(before?.rollback ?? null);
    setAppsTried(before?.appsTried ?? false);
    setFiles(before?.files ?? null);
    setPreviewed(before?.previewed ?? true);
  };

  return (
    <section aria-label="Run actions" className="mt-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        {onVerify && result.apps !== 'undone' && result.settings !== 'undone' && <Button variant="secondary" disabled={working} onClick={() => void verify()}>Verify setup</Button>}
        {onRollback && !canConfirm && (previewed || result.apps === 'open' || result.settings === 'open') && (
          <Button variant="secondary" disabled={working} title={onRevert
            ? 'Reverses what this setup changed: apps, app preferences, desktop settings and restored files. Files that Home Manager activated on Linux stay as they are.'
            : 'Reverses the apps and portable preferences this setup changed. Restored configuration files stay with Undo settings. Files that Home Manager activated on Linux stay as they are.'} onClick={() => void undo(true)}>Preview undo</Button>
        )}
      </div>
      {pending && <p role="status" className="text-sm text-muted-foreground">{pending}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {checked && (
        <div className="rounded-md border p-3 text-xs">
          <p className="font-medium">
            {verificationTitle}
          </p>
          {summary && <p>{summary.pass} of {summary.total} checks passed</p>}
          {unsettled?.map(item => (
            <p key={JSON.stringify([item.type, item.id])}>{item.name || item.id || item.type} · {appVerdict(item, verifiedSetup.state !== 'none')}</p>
          ))}
          {passedApps > 0 && <p>{passedApps} {passedApps === 1 ? 'app' : 'apps'} passed</p>}
          {checked.envelope?.error && <p>{checked.envelope.error.message}</p>}
          <SetupSettingResults actions={actions} items={verifiedSettings} warnings={checked.envelope?.data?.warnings} />
          <BackendSetupNotice setup={verifiedSetup} rows={items} />
        </div>
      )}
      {(rollback || filesShown) && (
        <div className="space-y-2 rounded-md border p-3 text-xs">
          {!(undoneAbove && !previewed && !canConfirm) && <p className="font-medium">{title}</p>}
          <UndoFacts facts={result.facts} />
          {previewed && appsHeld && filesShown && <p>Apps and app preferences are not part of this undo.</p>}
          <UndoFacts facts={refusal} />
          {appsReady && files?.state !== 'ready' && !rollbackHasChanges(rollback!) && (
            <p>Endstate names nothing to undo here. Confirm undo marks this setup as undone, so that earlier ones can be undone.</p>
          )}
          {appsPreview && data?.warning && <p>{data.warning}</p>}
          {rollbackNotes(appsPreview).map(note => <p key={note}>{note}</p>)}
          {/* The engine's native generation names (a number, "previous", "empty") mean nothing to a person; the rows below name each removal. */}
          {appsPreview && data?.toNative && !data.partial && <p>Packages return to their state before this setup</p>}
          {appsPreview && data && removedPackages(data).map(({ ref, id }) => <p key={ref}>To remove · {packageName(ref, id)}</p>)}
          {appsPreview && data?.failedRefs?.map(ref => <p key={ref}>Cannot remove · {packageName(ref)}</p>)}
          <SetupSettingResults actions={actions} items={data?.settings} warnings={data?.warnings} undo />
          {filesPreview && (
            <div className="space-y-1">
              {filesPreview.state === 'held' && <p>Restored settings and files are not part of this undo.</p>}
              {filesPreview.refusal && <p>{refusalText(filesPreview.refusal)}</p>}
              {filesPreview.state === 'ready' && filesPreview.data && revertChanges(filesPreview.data).map((item, index) => (
                <p key={`${item.targetPath}-${index}`} className="break-all" title={item.targetPath}>
                  To undo · {item.targetPath.split(/[\\/]/).pop() || item.targetPath}
                </p>
              ))}
              {filesPreview.data && <UndoFacts facts={settingFacts(filesPreview.data, runId)} />}
              {filesPreview.state === 'ready' && <p>Undo backs up the current files first, then replaces them.</p>}
            </div>
          )}
          {canConfirm && (
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" disabled={working} onClick={() => void undo(false)}>Confirm undo</Button>
              <Button variant="ghost" disabled={working} onClick={cancel}>Cancel</Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
