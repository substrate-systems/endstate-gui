import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { EngineExecResult } from '@/lib/engine-exec';
import type { ApplyAction, EndstateEnvelope, EndstateRollbackData, EndstateVerifyData, PortableSettingResult } from '@/types';
import { SetupSettingResults, reasonText, settingAppName } from './destination-setup-details';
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

type VerifyItem = NonNullable<EndstateVerifyData['results']>[number];

/** What the check found for an app that did not pass; the passed apps are one count. */
function appVerdict(item: VerifyItem, needsSetup: boolean): string {
  if (item.reason === 'backend_unavailable') return `Not checked · ${reasonText(item.reason, needsSetup)}`;
  if (item.status === 'skipped') return `Not checked${item.message ? ` · ${item.message}` : item.reason ? ` · ${reasonText(item.reason)}` : ''}`;
  return item.message || 'Check failed';
}

export function SetupRunControls({ onVerify, onRollback, onUndone, actions, earlierActions, settings, initialRollback, undoneAbove = false, leftover = 'unknown' }: {
  onVerify?: () => Promise<CheckResult<EndstateVerifyData>>;
  onRollback?: (dryRun: boolean) => Promise<CheckResult<EndstateRollbackData>>;
  /** Called once a confirmed undo has reversed the run, so the screen can stop describing it as installed. */
  onUndone?: () => void;
  /** The run's apps, to name the packages that undo lists by reference. */
  actions?: ApplyAction[];
  /** The apps of setups this screen ran earlier. An undo that no card of its own started may belong to any of them, so only a package's ref names it from here. */
  earlierActions?: ApplyAction[];
  /** The run's settings: a verify row names only its module, and these say which app owns that module. */
  settings?: PortableSettingResult[];
  /** An undo preview the screen already fetched, shown as if the person had asked for it here. */
  initialRollback?: CheckResult<EndstateRollbackData>;
  /** Set when the card above this one already says the undo is complete, so its verdict is not said twice. */
  undoneAbove?: boolean;
  /** What the run's own data shows an undo of its apps leaves in place. Unknown when no run data is at hand. */
  leftover?: SetupLeftover;
}) {
  const [pending, setPending] = useState('');
  const oneRun = useOneRun();
  const working = pending !== '';
  const [checked, setChecked] = useState<CheckResult<EndstateVerifyData> | null>(null);
  const [rollback, setRollback] = useState<CheckResult<EndstateRollbackData> | null>(initialRollback ?? null);
  const [error, setError] = useState('');
  const [previewed, setPreviewed] = useState(true);
  const data = rollback?.envelope?.data;
  const canConfirm = rollback?.envelope?.success === true && data?.dryRun === true && !data.partial;
  const finished = data?.dryRun === false;
  const undone = !!rollback && undoCompleted(rollback);
  // The run's app name when the screen has it, else the package's own ref. A manifest id is never shown: it names nothing a person knows.
  const runEntries = allEntries(actions);
  const packageName = (ref: string, id?: string) =>
    (id ? runEntries?.find(action => action.id === id)?.name : undefined)
    || runEntries?.find(action => action.ref === ref)?.name
    || earlierActions?.find(action => action.ref === ref)?.name
    || ref;
  const removedPackages = data?.removedPackages ?? [];
  const namedRefs = new Set(removedPackages.map(item => item.ref));
  // The engine's own rollback result repeats the apply's note about the user bin folder (engines before 2.35.7).
  // An undo may have removed the commands that note advises about, so it is not shown as current.
  const undoWarnings = data?.warnings?.filter(warning => warning.code !== 'user_bin_not_on_path');
  // A confirmed undo that failed or ended partial leaves the run outstanding in the engine, so the card offers a new preview.
  const retryable = finished && (rollback?.envelope?.success !== true || data?.partial === true);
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

  const undo = (dryRun: boolean) => oneRun(async () => {
    if (!onRollback || working || (!dryRun && !canConfirm)) return;
    setPending(dryRun ? 'Checking undo…' : 'Undoing changes…');
    setError('');
    setRollback(null);
    setPreviewed(dryRun);
    if (!dryRun) setChecked(null);
    try {
      const result = await onRollback(dryRun);
      setRollback(result);
      if (undoCompleted(result)) onUndone?.();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Undo result unavailable.');
    } finally {
      setPending('');
    }
  });

  return (
    <section aria-label="Run actions" className="mt-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        {onVerify && !undone && <Button variant="secondary" disabled={working} onClick={() => void verify()}>Verify setup</Button>}
        {onRollback && !canConfirm && (!finished || retryable) && (
          <Button variant="secondary" disabled={working} title="Reverses the apps and portable preferences this setup changed. Restored configuration files stay with Undo settings. Files that Home Manager activated on Linux stay as they are." onClick={() => void undo(true)}>Preview undo</Button>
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
          <SetupSettingResults actions={actions} items={verifiedSettings} />
          <BackendSetupNotice setup={verifiedSetup} rows={items} />
        </div>
      )}
      {rollback && (
        <div className="space-y-2 rounded-md border p-3 text-xs">
          {!(undone && undoneAbove) && <p className="font-medium">
            {canConfirm ? 'Undo preview' : previewed && rollback.envelope ? 'Undo preview unavailable' : data?.partial || data?.settings?.some(item => item.status === 'kept') ? 'Undo partially completed' : undone ? undoneVerdict(leftover) : rollback.envelope ? 'Undo failed' : 'Undo result unavailable'}
          </p>}
          {rollback.envelope?.error && <p role="alert">{rollback.envelope.error.message}</p>}
          {data?.warning && <p>{data.warning}</p>}
          {undoWarnings?.map(warning => <p key={warning.code}>{warning.message}</p>)}
          {/* The engine's native generation names (a number, "previous", "empty") mean nothing to a person; the rows below name each removal. */}
          {data?.toNative && !data.partial && <p>{data.dryRun ? 'Packages return to their state before this setup' : 'Packages returned to their state before this setup'}</p>}
          {removedPackages.map(item => <p key={item.ref}>{data?.dryRun ? 'To remove' : 'Removed'} · {packageName(item.ref, item.id)}</p>)}
          {data?.removedRefs?.filter(ref => !namedRefs.has(ref)).map(ref => <p key={ref}>{data?.dryRun ? 'To remove' : 'Removed'} · {packageName(ref)}</p>)}
          {data?.failedRefs?.map(ref => <p key={ref}>{data?.dryRun ? 'Cannot remove' : 'Failed to remove'} · {packageName(ref)}</p>)}
          <SetupSettingResults actions={actions} items={data?.settings} undo />
          {canConfirm && (
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" disabled={working} onClick={() => void undo(false)}>Confirm undo</Button>
              <Button variant="ghost" disabled={working} onClick={() => setRollback(null)}>Cancel</Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
