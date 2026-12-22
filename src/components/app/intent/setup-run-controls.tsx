import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { EngineExecResult } from '@/lib/engine-exec';
import type { ApplyAction, EndstateEnvelope, EndstateRollbackData, EndstateVerifyData, PortableSettingResult } from '@/types';
import { SetupSettingResults, reasonText, settingAppName } from './destination-setup-details';
import { UndoExceptions } from './undo-exceptions';
import {
  asked, failedPackages, finishesRestore, packagesSwitched, previewRunFiles, putsRestoreBack, revertChanges, rollbackCanRun, rollbackHasChanges, rollbackNotes, rollbackReversed,
  runChangedApps, undoRunFiles,
  type FilesUndo, type RevertResult,
} from '@/lib/run-undo';
import { engineRefusal, refusalText } from '@/lib/undo-refusal';
import { BackendSetupNotice } from '@/components/app/backend-setup-notice';
import { readBackendSetup } from '@/lib/backend-setup';
import { useOneRun } from '@/lib/use-one-run';
import { undoneVerdict, type SetupLeftover } from '@/lib/undo-copy';
import { allEntries, joinVerifyData } from '@/lib/join-apps';

type CheckResult<T> = EngineExecResult<EndstateEnvelope<T>>;

/** A confirmed undo that reversed everything it set out to. */
function undoCompleted(result: CheckResult<EndstateRollbackData>): boolean {
  const data = result.envelope?.data;
  return data?.dryRun === false && result.envelope?.success === true && !data.partial
    && !data.settings?.some(item => item.status === 'kept');
}

/** What a confirmed undo reversed, for the screen that shows the run. */
export interface UndoReport {
  /** `rollback` undid the run's packages and app preferences. */
  apps: boolean;
  /** `revert` undid the run's restored settings and files. */
  files: boolean;
  /** How the undo ended, in the words of the card. */
  verdict: string;
}

/** The verdict of a confirmed undo over both of its parts. */
function undoVerdict({ rollback, appsNone, files, leftover, leftoverAfterRevert }: {
  rollback: CheckResult<EndstateRollbackData> | null;
  appsNone: boolean;
  files: FilesUndo | null;
  leftover: SetupLeftover;
  leftoverAfterRevert: SetupLeftover;
}): string {
  const data = rollback?.envelope?.data;
  const appsDone = !!rollback && undoCompleted(rollback);
  const reverted = files?.data?.dryRun === false ? files.data : null;
  const undid = rollbackReversed(rollback) || (data?.dryRun === false && putsRestoreBack(rollback))
    || !!reverted?.revertCount || !!files?.backupLocation;
  const onlyKept = !undid && (!!reverted?.keptCount || !!data?.settings?.some(item => item.status === 'kept'));
  // A part held back at the preview was never asked for: what it would have undone simply stays.
  const filesSettled = !files || files.state === 'none' || files.state === 'held' || files.state === 'done';
  if ((appsDone || appsNone) && filesSettled && !onlyKept) {
    // Settings that the preview held back because they have to wait are known to stay.
    if (files?.state !== 'done') return undoneVerdict(files?.state === 'held' && files.data ? 'files' : leftover);
    // A setting the person changed since stays as it is, so nothing shows that all of the setup is gone.
    return undoneVerdict(files.data?.keptCount && leftoverAfterRevert === 'nothing' ? 'unknown' : leftoverAfterRevert);
  }
  if (undid) return 'Undo partially completed';
  if (!rollback?.envelope) return 'Undo result unavailable';
  // The engine closes a run when all that is left of it changed since, so that undo did not fail.
  return onlyKept && filesSettled && (appsNone || (rollback.envelope.success && !data?.partial)) ? 'Nothing was undone' : 'Undo failed';
}

type VerifyItem = NonNullable<EndstateVerifyData['results']>[number];

/** What the check found for an app that did not pass; the passed apps are one count. */
function appVerdict(item: VerifyItem, needsSetup: boolean): string {
  if (item.reason === 'backend_unavailable') return `Not checked · ${reasonText(item.reason, needsSetup)}`;
  if (item.status === 'skipped') return `Not checked${item.message ? ` · ${item.message}` : item.reason ? ` · ${reasonText(item.reason)}` : ''}`;
  return item.message || 'Check failed';
}

export function SetupRunControls({ onVerify, onRollback, onRevert, runId, restored = false, onUndone, onUndoing, actions, earlierActions, settings, initialRollback, initialRevert, undoneAbove = false, leftover = 'unknown', leftoverAfterRevert = 'unknown' }: {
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
  /** What the run's own data shows an undo of its apps leaves in place. Unknown when no run data is at hand. */
  leftover?: SetupLeftover;
  /** The same once `revert` has undone what the run restored. */
  leftoverAfterRevert?: SetupLeftover;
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
  const appsDone = !!rollback && undoCompleted(rollback);
  const appsReady = !appsTried && rollbackCanRun(rollback);
  // With `revert` at hand, a run with nothing for `rollback` is no failure: it only restored files.
  const appsNone = !!onRevert && !appsTried && rollback?.envelope?.error?.code === 'GENERATION_NOT_FOUND' && !runChangedApps(actions, settings);
  // An undo by run id leaves what Home Manager activated, so such a run is not "nothing to undo".
  const homeManagerStays = appsNone && leftoverAfterRevert === 'files';
  const appsHeld = !!rollback && !appsTried && !appsDone && !appsReady && !appsNone;
  const filesDone = files?.state === 'done';
  const filesShown = !!files && (files.state !== 'none' || !!files.data?.keptCount);
  const canConfirm = appsReady || files?.state === 'ready';
  // The run's app name when the screen has it, else the package's own ref. A manifest id is never shown: it names nothing a person knows.
  const runEntries = allEntries(actions);
  const packageName = (ref: string, id?: string) =>
    (id ? runEntries?.find(action => action.id === id)?.name : undefined)
    || runEntries?.find(action => action.ref === ref)?.name
    || earlierActions?.find(action => action.ref === ref)?.name
    || ref;
  const removedPackages = data?.removedPackages ?? [];
  const namedRefs = new Set(removedPackages.map(item => item.ref));
  const refusal = rollback && !rollback.success && (!appsNone || homeManagerStays) ? engineRefusal(rollback) : null;
  // What an undo left, because it failed, was partial or had to be held back, can be undone later, so the card offers a new preview.
  const retryable = appsHeld
    || (appsTried && !appsDone && (rollback?.envelope?.success !== true || data?.partial === true))
    || files?.state === 'failed' || files?.state === 'waiting' || files?.state === 'held';
  const title = canConfirm ? 'Undo preview'
    : !previewed ? undoVerdict({ rollback, appsNone, files, leftover, leftoverAfterRevert })
    : !appsHeld && !homeManagerStays && files?.state !== 'held' ? 'Nothing to undo'
    : rollback?.envelope || files ? 'Undo preview unavailable' : 'Undo result unavailable';
  // Which of the two parts is left, said only when both are in play.
  const appsLine = !filesShown ? null
    : appsHeld ? (previewed ? 'Apps and app preferences are not part of this undo.' : 'Apps and app preferences were not undone.')
    : appsTried && !appsDone ? (!rollback?.envelope ? 'Endstate did not report what happened to apps and app preferences.'
      : rollbackReversed(rollback) ? 'Apps and app preferences were only partly undone.' : 'Apps and app preferences were not undone.')
    : appsDone && !filesDone && !previewed ? (rollbackReversed(rollback) ? 'Apps and app preferences were undone.' : 'Endstate named no app or app preference to undo.')
    : null;
  const filesLine = !filesShown || files.state === 'ready' || files.state === 'none' ? null
    : files.state === 'done' ? (!files.data?.revertCount ? 'The restored settings and files stay as they are.'
      : files.data.keptCount ? 'Restored settings and files were undone, except the ones that changed since.' : 'Restored settings and files were undone.')
    : files.state === 'waiting' && files.data?.revertCount ? 'Some restored settings have to wait.'
    : files.state === 'held' && previewed ? 'Restored settings and files are not part of this undo.'
    : files.unknown ? 'Endstate did not report what happened to the restored settings and files.'
    : files.data?.dryRun === false && files.data.revertCount > 0 ? 'Restored settings and files were only partly undone.'
    : files.backupLocation ? 'Restored settings and files were not fully undone.'
    : 'Restored settings and files were not undone.';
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
      const apps = !!nextRollback && undoCompleted(nextRollback);
      const reverted = nextFiles?.state === 'done' && !!nextFiles.data?.revertCount;
      if ((apps && !appsDone) || (reverted && !filesDone)) {
        const verdict = undoVerdict({ rollback: nextRollback, appsNone, files: nextFiles, leftover, leftoverAfterRevert });
        onUndone?.({ apps, files: reverted, verdict });
      }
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
        {onVerify && !appsDone && !filesDone && <Button variant="secondary" disabled={working} onClick={() => void verify()}>Verify setup</Button>}
        {onRollback && !canConfirm && (previewed || retryable) && (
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
          {appsLine && <p>{appsLine}</p>}
          {refusal && <p role="alert">{refusal.message}</p>}
          {refusal?.nextStep && <p>{refusal.nextStep}</p>}
          {refusal?.cause && <p>Cause: {refusal.cause}</p>}
          {appsReady && files?.state !== 'ready' && !rollbackHasChanges(rollback!) && (
            <p>Endstate names nothing to undo here. Confirm undo marks this setup as undone, so that earlier ones can be undone.</p>
          )}
          {data?.warning && <p>{data.warning}</p>}
          {rollbackNotes(rollback).map(note => <p key={note}>{note}</p>)}
          {/* The engine's native generation names (a number, "previous", "empty") mean nothing to a person; the rows below name each removal. */}
          {data?.toNative && !data.partial && (data.dryRun || packagesSwitched(rollback)) && <p>{data.dryRun ? 'Packages return to their state before this setup' : 'Packages returned to their state before this setup'}</p>}
          {removedPackages.map(item => <p key={item.ref}>{data?.dryRun ? 'To remove' : 'Removed'} · {packageName(item.ref, item.id)}</p>)}
          {data?.removedRefs?.filter(ref => !namedRefs.has(ref)).map(ref => <p key={ref}>{data?.dryRun ? 'To remove' : 'Removed'} · {packageName(ref)}</p>)}
          {failedPackages(rollback).map(ref => <p key={ref}>{data?.dryRun ? 'Cannot remove' : 'Failed to remove'} · {packageName(ref)}</p>)}
          <SetupSettingResults actions={actions} items={data?.settings} warnings={data?.warnings} undo />
          {filesShown && (
            <div className="space-y-1">
              {filesLine && <p>{filesLine}</p>}
              {files.refusal && <p>{refusalText(files.refusal)}</p>}
              {files.state === 'ready' && files.data && revertChanges(files.data).map((item, index) => (
                <p key={`${item.targetPath}-${index}`} className="break-all" title={item.targetPath}>
                  To undo · {item.targetPath.split(/[\\/]/).pop() || item.targetPath}
                </p>
              ))}
              {files.data && <UndoExceptions data={files.data} runId={runId ?? null} />}
              {files.state === 'ready' && <p>Undo backs up the current files first, then replaces them.</p>}
              {files.backupLocation && <p className="break-all">The files it replaced were backed up to: <span className="font-mono">{files.backupLocation}</span></p>}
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
