import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { EngineExecResult } from '@/lib/engine-exec';
import { additionsUndone, countAdditions, namesOf, wordFor } from '@/lib/additions';
import type { AdditionRow, ApplyAction, EndstateEnvelope, EndstateRollbackData, PortableSettingResult } from '@/types';
import { SetupSettingResults } from '../intent/destination-setup-details';
import { UndoFacts } from '../intent/undo-facts';
import {
  areSettingsPlaces, asked, finishesRestore, PACKAGE_LEFT, previewRunFiles, revertChanges, rollbackCanRun, rollbackHasChanges, rollbackNotes, rollbackWarnings, runChangedApps, undoRunFiles,
  type FilesUndo, type RevertResult,
} from '@/lib/run-undo';
import { engineRefusal, refusalText } from '@/lib/undo-refusal';
import { additionFacts, HOME_MANAGER_NOT_BACK, problem, removedPackages, settingFacts, undoNoteOf, undoResult, warningLine, type SetupUndo, type UndoResult } from '@/lib/undo-result';
import { saidSettings } from '@/lib/setup-reasons';
import { asLine, plainName } from '@/lib/setup-text';
import { whileWorkChanges } from '@/lib/computer-state';
import { useOneRun } from '@/lib/use-one-run';
import { useHostOs } from '@/lib/host-os';
import { allEntries } from '@/lib/join-apps';
import { LeftRows } from '../board/left-for-you';
import { MacPassword } from '../board/mac-password';
import { SideButton } from '../board/parts';
import { Picture } from '../board/picture';
import { appCount } from './rows';
import { iconOf } from '@/lib/known-apps';
import { isLongName, SettingsGoBack, UndoButton, UndoLine, UndoPage, UndoQuestion, type UndoApp } from './setup-undo';

type CheckResult<T> = EngineExecResult<EndstateEnvelope<T>>;

interface SetupRunUndoProps {
  /** The setup as the undo names it, such as "your last setup (“Work”, 3 hours ago)". */
  setup: string;
  /** The save that it came from, if `setup` does not say it. */
  save?: string;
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
  /** Called with what the page says of a confirmed undo, for the history. Not when nothing went back and it can be tried again. */
  onAnswer?: (undo: SetupUndo) => void;
  /** Called around a confirmed undo, so that the person stays until its result is here. */
  onUndoing?: (undoing: boolean) => void;
  /** Something went back, and the page says what. */
  onOver?: (isOver: boolean) => void;
  /** The run's apps, to name the packages that undo lists by reference. */
  actions?: ApplyAction[];
  /** The apps of setups that ran earlier. This undo may belong to any of them, so only a package's ref names it from here. */
  earlierActions?: Array<Pick<ApplyAction, 'ref' | 'name'>>;
  /** The icons of the save, by the id of the app. A run gives none. */
  icons?: ReadonlyMap<string, string>;
  settings?: PortableSettingResult[];
  /** The extensions and tools of the run. */
  additions?: readonly AdditionRow[];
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
  /** Opens the history, where the setup stands as undone. */
  onHistory?: () => void;
}

/** The undo of one whole setup: its apps, and the settings and files that it brought. */
export function SetupRunUndo({ setup, save, ranAt, onRollback, onRevert, runId, restored = false, onUndone, onAnswer, onUndoing, onOver, actions, earlierActions, icons, settings, additions, homeManager, oneTimeSetup, initialRollback, initialRevert, children, onLeave, onHistory }: SetupRunUndoProps) {
  const [pending, setPending] = useState('');
  const [leaving, setLeaving] = useState<UndoApp[]>([]);
  /** What the undo that runs does. The engine says nothing of it before its end, so nor does the page. */
  const [does, setDoes] = useState('');
  const isMac = useHostOs() === 'darwin';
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
  const appsNone = !appsTried && !!rollback && !rollback.success && !!onRevert && rollback.envelope?.error?.code === 'GENERATION_NOT_FOUND' && !runChangedApps(actions, settings, additions);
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
  const isOver = !previewed && result.changed;
  useEffect(() => {
    onOver?.(isOver);
    return () => onOver?.(false);
  }, [onOver, isOver]);
  // A part that the engine has closed is not asked for again.
  const appsDone = !!result.apps && result.apps !== 'open';
  const filesDone = !!result.settings && result.settings !== 'open';
  const appsPreview = appsTried || !previewed ? null : rollback;
  const filesPreview = filesShown && previewed && files.state !== 'ran' ? files : null;
  const refusal = appsPreview && !appsPreview.success && (!appsNone || homeManagerStays) ? problem(false, engineRefusal(appsPreview)) : [];
  const [, which = setup, facts = ranAt] = /^(.*?) \((.*)\)$/.exec(setup) ?? [];
  const title = canConfirm ? <UndoQuestion what={which} save={save} />
    : !previewed ? result.title
    : !rollback && !files ? 'Undo a setup'
    : !appsHeld && !homeManagerStays && files?.state !== 'held' ? 'Nothing to undo'
    : 'Endstate can’t undo this now';
  const leaves = appsPreview && data ? shown(removedPackages(data)) : [];
  const { planned: going, others: staying } = additionsUndone(appsPreview ? data?.additions : undefined);
  /** The undo removed apps, will remove some, or can do more to them than it names. */
  const touchesApps = appsTried || leaves.length > 0 || !!data?.toNative || !!data?.failedRefs?.length || appsHeld;
  /** Homebrew does not say before which apps need it. */
  const homebrewMayAsk = isMac && canConfirm && leaves.some(({ key }) => [undefined, 'brew'].includes(runEntries?.find(({ ref }) => ref === key)?.driver ?? undefined));
  const why = new Map(result.facts.flatMap(({ app, notes }) => (app ? [[app, notes?.join('. ')]] : [])));
  const stay = shown([...why.keys()].map((ref) => ({ ref }))).map((app): UndoApp => ({ ...app, stays: true }));
  // Each app keeps its place from the page before.
  const placeOf = ({ key }: UndoApp) => leaving.findIndex((app) => app.key === key);
  const after = [...shown(result.removed).filter(({ key }) => !why.has(key)), ...stay].sort((a, b) => placeOf(a) - placeOf(b));
  // Packages and preferences first, so that no app being removed writes over what `revert` puts back.
  // A part that is already undone is not asked for again, and one part failing does not stop the other.
  // The engine only looks between the two, and a restart of Endstate then would leave half of the undo.
  const undo = (dryRun: boolean) => oneRun(async () => {
    if (working || (!dryRun && !canConfirm)) return;
    await (dryRun ? runUndo(true) : whileWorkChanges('rollback', () => runUndo(false)));
  });
  const runUndo = async (dryRun: boolean) => {
    setPending(dryRun ? 'Looking at what can be undone' : 'Going back');
    beforePreview.current = dryRun && (appsDone || filesDone) ? { rollback, appsTried, files, previewed } : null;
    setRollback(null);
    setFiles(null);
    setPreviewed(dryRun);
    setLeaving(dryRun ? [] : leaves);
    setDoes(whatItDoes);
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
        nextFiles = { state: 'held', refusal: { ...files.refusal, message: 'Try again to see what is left of them.', nextStep: null, cause: undefined } };
      }
      setRollback(nextRollback);
      setAppsTried(nextTried);
      setFiles(nextFiles);
      if (!dryRun) {
        const outcome = resultOf(nextRollback, nextTried, nextFiles, true);
        const note = undoNoteOf(outcome, !!onRevert);
        if (note) onAnswer?.(note);
        if (outcome.changed) onUndone?.();
      }
    } finally {
      setPending('');
      if (!dryRun) onUndoing?.(false);
    }
  };

  const cancel = () => {
    const before = beforePreview.current;
    setRollback(before?.rollback ?? null);
    setAppsTried(before?.appsTried ?? false);
    setFiles(before?.files ?? null);
    setPreviewed(before?.previewed ?? true);
  };

  const fileFacts = filesPreview?.data ? settingFacts(filesPreview.data, runId) : [];
  const isOpen = result.apps === 'open' || result.settings === 'open';
  const again = (isInRow = false) => (
    <SideButton className={isInRow ? 'h-9 px-4 text-[14px] lg:h-10' : undefined} onClick={() => void undo(true)}>
      {!previewed ? 'Try again' : !rollback && !files ? 'See what can be undone' : 'Check again'}
    </SideButton>
  );
  // To try the whole undo again is to try this one app again when nothing else is left of it.
  const isOneApp = !previewed && stay.length === 1 && result.apps === 'open' && result.settings !== 'open';
  const changes = filesPreview?.state === 'ready' && filesPreview.data ? revertChanges(filesPreview.data) : [];
  const words = going.length > 0 ? wordFor(going) : '';
  const who = [leaves.length > 0 && (leaves.length === 1 ? 'app' : 'apps'), words].filter(Boolean).join(words.includes(' and ') ? ', ' : ' and ');
  const parts = [who && `${who} ${leaves.length + going.length === 1 ? 'leaves' : 'leave'}`, changes.length > 0 && 'settings go back'].filter(Boolean).join(', and ');
  const whatItDoes = parts ? `${parts[0].toUpperCase()}${parts.slice(1)}` : 'This can take a few minutes';
  /** Whether the undo reaches nothing but apps and their settings. To finish a restore that stopped can reach the files of another setup. */
  const leavesDocuments = canConfirm && areSettingsPlaces(changes.map(({ targetPath }) => targetPath)) && !finishesRestore(rollback);
  if (working) {
    return (
      <UndoPage
        step={`undo-${pending}`}
        heading={pending}
        sub={previewed ? undefined : 'You see here what went back when it is done'}
        // They leave together: what is still here, only the answer says.
        apps={leaving}
        now={previewed ? undefined : { name: `Undoing ${which}${save ? ` from ${save}` : ''}`, text: does }}
        busy
      />
    );
  }
  return (
    <UndoPage
      step={canConfirm ? 'undo' : previewed ? 'undo-none' : 'undone'}
      heading={title}
      isLong={canConfirm && isLongName(save)}
      // The name of the setup and its time stand here only when the title does not say which setup it is.
      sub={canConfirm ? (which !== setup && facts ? asLine(facts) : parts && `Its ${parts}`)
        : stay.length > 0 ? `${appCount(stay.length)} ${stay.length === 1 ? 'is' : 'are'} still here`
        : ranAt && result.title === 'Back to how it was' && !previewed ? `As it was before ${ranAt.replace(/^(Today|Yesterday)/, (day) => day.toLowerCase())}` : undefined}
      apps={canConfirm ? leaves : after}
      areGone={!canConfirm}
      buttons={canConfirm ? (
        <>
          <UndoButton onClick={() => void undo(false)}>{leaves.length > 0 || going.length > 0 || data?.toNative || changes.length === 0 ? 'Undo this setup' : 'Undo the settings'}</UndoButton>
          <SideButton onClick={beforePreview.current ? cancel : onLeave}>Cancel</SideButton>
        </>
      ) : (
        <>
          <UndoButton onClick={onLeave}>Done</UndoButton>
          {(previewed || isOpen) && !isOneApp && again()}
          {!previewed && onHistory && <SideButton onClick={onHistory}>See it in History</SideButton>}
        </>
      )}
    >
      {(rollback || filesShown || children) && (
        <>
          {canConfirm && leaves.length > 0 && <UndoLine text={appCount(leaves.length)} note={`Added by this setup. ${leaves.length === 1 ? 'It leaves' : 'They leave'}`} />}
          {canConfirm && going.length > 0 && <UndoLine text={countAdditions(going)} note={`Added by this setup. ${going.length === 1 ? 'It leaves' : 'They leave'}: ${namesOf(going)}`} />}
          <UndoFacts facts={additionFacts(staying)} />
          {changes.length > 0 && <SettingsGoBack items={changes} />}
          {canConfirm && !touchesApps && <UndoLine text="Your apps" note="Stay on this computer" />}
          {canConfirm && leaves.length > 0 && <UndoLine text="Your other apps" note="Stay on this computer" />}
          {leavesDocuments && <UndoLine text="Your documents and photos" note="Not touched" />}
          {homebrewMayAsk && <MacPassword isBare says="Endstate does not see it. Without it, parts of an app can stay, and the app may not open any more" />}
          <UndoFacts facts={result.facts} />
          <LeftRows
            className="!py-0 empty:hidden [&>li:last-child]:border-b-0"
            things={stay.map(({ key, name, icon }) => ({
              key, name, says: why.get(key), warns: true, act: isOneApp && again(true),
              picture: <Picture item={{ name, icon, look: 'plain' }} size={36} />,
            }))}
          />
          {previewed && appsHeld && filesShown && <p>Apps and app preferences are not part of this undo</p>}
          <UndoFacts facts={refusal} />
          {appsReady && files?.state !== 'ready' && !rollbackHasChanges(rollback!) && (
            <p>{staying.length === 0 && 'Endstate names nothing to undo here. '}This undo marks the setup as undone, so that earlier ones can be undone. That cannot be taken back.</p>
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
            <div className="space-y-1 empty:hidden">
              {filesPreview.state === 'held' && <p>Restored settings and files are not part of this undo</p>}
              {filesPreview.refusal && <p>{asLine(refusalText(filesPreview.refusal))}</p>}
              <UndoFacts facts={fileFacts} />
            </div>
          )}
          {canConfirm && previewed && homeManager && <UndoFacts facts={[HOME_MANAGER_NOT_BACK]} />}
          {children}
        </>
      )}
    </UndoPage>
  );
}
