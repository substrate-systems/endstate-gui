import { useRef, useState, type ReactNode } from 'react';
import type { EngineExecResult } from '@/lib/engine-exec';
import type { ApplyAction, EndstateEnvelope, EndstateRollbackData, PortableSettingResult } from '@/types';
import { SetupSettingResults } from '../intent/destination-setup-details';
import { UndoFacts } from '../intent/undo-facts';
import {
  asked, finishesRestore, PACKAGE_LEFT, previewRunFiles, revertChanges, rollbackCanRun, rollbackHasChanges, rollbackNotes, rollbackWarnings, runChangedApps, undoRunFiles,
  type FilesUndo, type RevertResult,
} from '@/lib/run-undo';
import { engineRefusal, refusalText } from '@/lib/undo-refusal';
import { HOME_MANAGER_NOT_BACK, problem, removedPackages, settingFacts, undoneOf, undoResult, warningLine, type SetupUndone, type UndoResult } from '@/lib/undo-result';
import { saidSettings } from '@/lib/setup-reasons';
import { asLine, plainName } from '@/lib/setup-text';
import { useOneRun } from '@/lib/use-one-run';
import { allEntries } from '@/lib/join-apps';
import { SideButton } from '../board/parts';
import { appCount } from './rows';
import { iconOf } from '@/lib/known-apps';
import { ReplacesFiles, UndoButton, UndoLine, UndoPage, type UndoApp } from './setup-undo';

type CheckResult<T> = EngineExecResult<EndstateEnvelope<T>>;

interface SetupRunUndoProps {
  /** The setup as the undo names it, such as "your last setup (“Work”, 3 hours ago)". */
  setup: string;
  /** When it ran, such as "Today, 18:03", if `setup` does not say it. */
  ranAt?: string;
  onRollback: (dryRun: boolean) => Promise<CheckResult<EndstateRollbackData>>;
  /** The engine's `revert`, for what `rollback` leaves: restored settings and files. With it and `runId`, this undoes both. */
  onRevert?: (dryRun: boolean) => Promise<RevertResult>;
  /** The run that this undoes. A revert runs only when its preview names this run. */
  runId?: string;
  /** The run's own data shows that it restored settings or files. */
  restored?: boolean;
  /** Called when a confirmed undo took something back. */
  onUndone?: () => void;
  /** Called when the engine has no more to do for what the undo was about. */
  onClosed?: (undone: SetupUndone) => void;
  /** Called around a confirmed undo, so that the person stays until its result is here. */
  onUndoing?: (undoing: boolean) => void;
  /** The run's apps, to name the packages that undo lists by reference. */
  actions?: ApplyAction[];
  /** The apps of setups this screen ran earlier. This undo may belong to any of them, so only a package's ref names it from here. */
  earlierActions?: ApplyAction[];
  /** The icons of the save, by the id of the app. A run gives none. */
  icons?: ReadonlyMap<string, string>;
  settings?: PortableSettingResult[];
  /** The run activated a Home Manager configuration. */
  homeManager?: boolean;
  /** The one-time setup of a package manager ran in this run, or may have left a part. */
  oneTimeSetup?: boolean;
  /** The previews that the look for this undo made. */
  initialRollback?: CheckResult<EndstateRollbackData>;
  initialRevert?: RevertResult;
  /** Undos of other setups. */
  children?: ReactNode;
  onLeave: () => void;
}

/** The undo of one whole setup: its apps, and the settings and files that it brought. */
export function SetupRunUndo({ setup, ranAt, onRollback, onRevert, runId, restored = false, onUndone, onClosed, onUndoing, actions, earlierActions, icons, settings, homeManager, oneTimeSetup, initialRollback, initialRevert, children, onLeave }: SetupRunUndoProps) {
  const [pending, setPending] = useState('');
  /** The part of the undo at work. The engine says nothing of single apps while it undoes, so nor does the page. */
  const [doing, setDoing] = useState<'apps' | 'files' | null>(null);
  const [leaving, setLeaving] = useState<UndoApp[]>([]);
  const oneRun = useOneRun();
  const working = pending !== '';
  const [rollback, setRollback] = useState<CheckResult<EndstateRollbackData> | null>(initialRollback ?? null);
  const [previewed, setPreviewed] = useState(true);
  // Without a live rollback, a preview that could not run holds the apps back; it is not a failed undo.
  const [appsTried, setAppsTried] = useState(false);
  const [files, setFiles] = useState<FilesUndo | null>(() => initialRevert && runId ? previewRunFiles(initialRevert, runId, restored, initialRollback) : null);
  const beforePreview = useRef<{ rollback: typeof rollback; appsTried: boolean; files: FilesUndo | null; previewed: boolean } | null>(null);
  const data = rollback?.envelope?.data;
  const warnings = rollbackWarnings(data);
  const appsReady = !appsTried && rollbackCanRun(rollback);
  // With `revert` at hand, a run with nothing for `rollback` is no failure: it only restored files.
  const appsNone = !appsTried && !!rollback && !rollback.success && !!onRevert && rollback.envelope?.error?.code === 'GENERATION_NOT_FOUND' && !runChangedApps(actions, settings);
  // An undo by run id leaves what Home Manager activated, so such a run is not "nothing to undo".
  const homeManagerStays = appsNone && !!homeManager;
  const appsHeld = !!rollback && !appsTried && !appsReady && !appsNone;
  const filesShown = !!files && (files.state !== 'none' || !!files.data?.keptCount);
  const canConfirm = appsReady || files?.state === 'ready';
  // The run's app name when the screen has it, else the package's own ref. A manifest id is never shown: it names nothing a person knows.
  const runEntries = allEntries(actions);
  const packageName = (ref: string, id?: string) => plainName(
    id ? (runEntries?.find(action => action.id === id && action.ref === ref) ?? runEntries?.find(action => action.id === id))?.name : undefined,
    runEntries?.find(action => action.ref === ref)?.name,
    earlierActions?.find(action => action.ref === ref)?.name,
    ref,
  );
  /** What the parts that ran did, and once the undo is confirmed also what held the other one back. A preview words the settings part itself. */
  const resultOf = (answer: typeof rollback, ran: boolean, part: FilesUndo | null, confirmed: boolean) => undoResult({
    apps: answer && (ran || (confirmed && !appsNone)) ? { answer, ran } : null,
    settings: confirmed || part?.state === 'ran' ? part : part && { state: part.state },
    runId, homeManager, oneTimeSetup, nameApp: packageName,
  });
  const shown = (packages: UndoResult['removed']): UndoApp[] => packages.map(({ ref, id }) => {
    const name = packageName(ref, id);
    const action = runEntries?.find((entry) => entry.ref === ref);
    return { key: ref, name, icon: action?.icon ?? icons?.get(action?.id ?? id ?? '') ?? iconOf({ refs: [ref, id], name }) };
  });
  const result = resultOf(rollback, appsTried, files, !previewed);
  // A part that the engine has closed is not asked for again.
  const appsDone = !!result.apps && result.apps !== 'open';
  const filesDone = !!result.settings && result.settings !== 'open';
  const appsPreview = appsTried || !previewed ? null : rollback;
  const filesPreview = filesShown && previewed && files.state !== 'ran' ? files : null;
  const refusal = appsPreview && !appsPreview.success && (!appsNone || homeManagerStays) ? problem(false, engineRefusal(appsPreview)) : [];
  const [, which = setup, facts = ranAt] = /^(.*?) \((.*)\)$/.exec(setup) ?? [];
  const title = canConfirm ? `Undo ${which}?`
    : !previewed ? result.title
    : !rollback && !files ? 'Undo a setup'
    : !appsHeld && !homeManagerStays && files?.state !== 'held' ? 'Nothing to undo'
    : 'Endstate can’t undo this now';
  const leaves = appsPreview && data ? shown(removedPackages(data)) : [];
  const gone = shown(result.removed);
  // Packages and preferences first, so that no app being removed writes over what `revert` puts back.
  // A part that is already undone is not asked for again, and one part failing does not stop the other.
  const undo = (dryRun: boolean) => oneRun(async () => {
    if (working || (!dryRun && !canConfirm)) return;
    setPending(dryRun ? 'Looking at what can be undone' : 'Going back');
    beforePreview.current = dryRun && (appsDone || filesDone) ? { rollback, appsTried, files, previewed } : null;
    setRollback(null);
    setFiles(null);
    setPreviewed(dryRun);
    setLeaving(dryRun ? [] : leaves);
    if (!dryRun) onUndoing?.(true);
    let nextRollback = dryRun && !appsDone ? null : rollback;
    let nextTried = dryRun ? appsDone && appsTried : appsTried;
    let nextFiles = dryRun && !filesDone ? null : files;
    try {
      if (dryRun ? !appsDone : appsReady) {
        nextTried = !dryRun;
        setDoing('apps');
        nextRollback = await asked(() => onRollback(dryRun));
      }
      if (onRevert && runId && (dryRun ? !filesDone : files?.state === 'ready')) {
        setDoing('files');
        nextFiles = dryRun ? previewRunFiles(await asked(() => onRevert(true)), runId, restored, nextRollback) : await undoRunFiles(onRevert, runId);
      } else if (!dryRun && files?.refusal && finishesRestore(nextRollback)) {
        // The answer that held the files back is out of date now.
        nextFiles = { state: 'held', refusal: { ...files.refusal, message: 'Check again to see what is left of them.', nextStep: null, cause: undefined } };
      }
      setRollback(nextRollback);
      setAppsTried(nextTried);
      setFiles(nextFiles);
      if (!dryRun) {
        const outcome = resultOf(nextRollback, nextTried, nextFiles, true);
        const undone = undoneOf(outcome, !!onRevert);
        if (undone) onClosed?.(undone);
        if (outcome.changed) onUndone?.();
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

  const fileFacts = filesPreview?.data ? settingFacts(filesPreview.data, runId) : [];
  const isOpen = result.apps === 'open' || result.settings === 'open';
  if (working) {
    return (
      <UndoPage
        step={`undo-${pending}`}
        heading={pending}
        sub={previewed ? undefined : 'This can take a few minutes'}
        // They leave together: what is still here, only the answer says.
        apps={doing === 'apps' ? leaving : []}
        now={previewed ? undefined : doing === 'apps' && leaving.length > 0 ? `Removing ${appCount(leaving.length)}` : 'Putting your settings back'}
        busy
      />
    );
  }
  return (
    <UndoPage
      step={canConfirm ? 'undo' : previewed ? 'undo-none' : 'undone'}
      heading={title}
      sub={canConfirm ? asLine([facts, leaves.length > 0 ? `${appCount(leaves.length)} ${leaves.length === 1 ? 'leaves' : 'leave'} this computer` : 'No app leaves this computer'].filter(Boolean).join('. ')) : undefined}
      apps={canConfirm ? leaves : gone}
      areGone={!canConfirm}
      buttons={canConfirm ? (
        <>
          <UndoButton onClick={() => void undo(false)}>{leaves.length > 0 ? `Undo ${appCount(leaves.length)}` : 'Undo this setup'}</UndoButton>
          <SideButton onClick={beforePreview.current ? cancel : onLeave}>Cancel</SideButton>
        </>
      ) : (
        <>
          {(previewed || isOpen) && <SideButton onClick={() => void undo(true)}>{previewed && !rollback && !files ? 'See what can be undone' : 'Check again'}</SideButton>}
          <UndoButton onClick={onLeave}>Done</UndoButton>
        </>
      )}
    >
      {(rollback || filesShown || children) && (
        <>
          {canConfirm && leaves.length > 0 && <UndoLine text={appCount(leaves.length)} note={`Added by ${which === 'this setup' ? 'this setup' : 'that setup'}. ${leaves.length === 1 ? 'It leaves' : 'They leave'}`} />}
          <UndoFacts facts={result.facts} />
          {previewed && appsHeld && filesShown && <p>Apps and app preferences are not part of this undo</p>}
          <UndoFacts facts={refusal} />
          {appsReady && files?.state !== 'ready' && !rollbackHasChanges(rollback!) && (
            <p>Endstate names nothing to undo here. This undo marks the setup as undone, so that earlier ones can be undone. That cannot be taken back.</p>
          )}
          {appsPreview && data?.warning && <p>{asLine(warningLine(data.warning)!)}</p>}
          {/* Both looks can name the same interrupted restore. */}
          {rollbackNotes(appsPreview, packageName).filter(note => !fileFacts.some(({ text }) => text === note)).map(note => <p key={note}>{asLine(note)}</p>)}
          {/* The engine's native generation names (a number, "previous", "empty") mean nothing to a person; the apps above name each removal. */}
          {appsPreview && data?.toNative && !data.partial && (
            <p>{warnings.some(({ code }) => code === PACKAGE_LEFT) ? 'The other packages' : 'Packages'} return to their state before this setup</p>
          )}
          {appsPreview && data?.failedRefs?.map(ref => <p key={ref}>Cannot remove · {packageName(ref)}</p>)}
          <SetupSettingResults actions={actions} items={saidSettings(data?.settings, warnings, true)} undo />
          {filesPreview && (
            <div className="space-y-1">
              {filesPreview.state === 'held' && <p>Restored settings and files are not part of this undo</p>}
              {filesPreview.refusal && <p>{asLine(refusalText(filesPreview.refusal))}</p>}
              {filesPreview.state === 'ready' && filesPreview.data && revertChanges(filesPreview.data).map((item, index) => (
                <p key={`${item.targetPath}-${index}`} className="[overflow-wrap:anywhere]">To undo · {item.targetPath}</p>
              ))}
              <UndoFacts facts={fileFacts} />
              {filesPreview.state === 'ready' && <ReplacesFiles />}
            </div>
          )}
          {canConfirm && previewed && homeManager && <UndoFacts facts={[HOME_MANAGER_NOT_BACK]} />}
          {children}
        </>
      )}
    </UndoPage>
  );
}
