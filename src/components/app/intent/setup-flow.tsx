/** Set up this computer from a save: the place, what it does here, the run, its result and its undo. */

import { Download, History } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCallback, useState, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import type { DiscoveredProfile } from '@/file-discovery';
import type {
  ApplyRestoreOptions,
  BackupListItem,
  CommandWarning,
  ConfigResolution,
  ConfigResolutionSummary,
  EndstateApplyData,
  EndstateError,
  EndstateEnvelope,
  EndstateVerifyData,
  DestinationChoice,
  DestinationChoices,
  RestoreModuleRef,
  RunScope,
  ProfileInspectionData,
  SubscriptionStatus,
} from '@/types';
import { whileWorkChanges } from '@/lib/computer-state';
import type { EngineExecResult } from '@/lib/engine-exec';
import type { ConfigProgressEvent } from '@/lib/streaming-events';
import { type AppEvent, isUnknownApplyOutcome } from '@/lib/apply-utils';
import { countRestoreOutcomes } from '@/lib/restore-activity';
import { appModuleKey, settingsKind } from '@/lib/settings-kind';
import { ownEntry, plainList } from '@/lib/own-entry';
import { saidSettings } from '@/lib/setup-reasons';
import { profileKeyFor } from '@/lib/profile-key';
import { findIn, savedOn, saveNames, useSaveContents } from '@/lib/save-contents';
import type { SetupDone } from '@/lib/setups-done';
import { when } from '@/lib/save-words';
import { saveOf } from '@/lib/setup-history-words';
import { asLine, plainName, quotedName, saveNameIn } from '@/lib/setup-text';
import type { SourceInventory } from '@/lib/source-inventory';
import { SYSTEM_NAMES, useHostOs } from '@/lib/host-os';
import { openExternal } from '@/lib/tauri-bridge';
import { readBackendSetup, type BackendSetupAnswer } from '@/lib/backend-setup';
import { areSettingsPlaces, asked, finishRestore, passRestore, revertChanges, undoRunFiles, type RevertResult, type RollbackResult } from '@/lib/run-undo';
import { lookAtOwnUndo, lookAtUndo, offerWaits, ranHomeManager, type GenerationsResult, type SavedSetup, type UndoOffer, type UndoOutlook, type UndoSources } from '@/lib/undo-outlook';
import { administratorNews } from '@/lib/administrator-step';
import { mergeDestinationChoice } from '@/lib/destination-choices';
import { NO_CHOICES, forgetApps, tickBoxes, tickOwn, waitsForSetup, type SetupChoices } from '@/lib/setup-choices';
import { FILE_CHANGED, lookAt, lookBeforeRun, problemOf, saysOther, setupScreen, type Ask, type Look, type SetupAnswer, type SetupFile } from '@/lib/setup-look';
import { withFileEnds } from '@/lib/plain-files';
import { ownEntries } from '@/lib/restore-entries';
import { afterRun, cameIn, switchAdditions, tickAdditions } from '@/lib/additions';
import { isEmptyScope, restoresAny } from '@/lib/setup-scope';
import { pickVersion, tickSettings, withoutRestore } from '@/lib/setup-settings';
import { allEntries, appOfSource, entriesOf, entriesOfApp } from '@/lib/join-apps';
import { GOES_ON, plainPaths, type UndoRefusal } from '@/lib/undo-refusal';
import { HOME_MANAGER_NOT_BACK, problem, settingFacts, undoNoteOf, undoResult, type SetupUndo, type UndoResult } from '@/lib/undo-result';
import { useOneRun } from '@/lib/use-one-run';
import { computerState } from '@/lib/computer-state';
import { FlowBar } from '../board/flow-bar';
import { GoButton, LowButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Column } from '../board/room';
import { appRows, asComes, matchOf, needsSetup, setupIn, withPicks } from '../setup/app-rows';
import { appCount, askingRows, countRows, isInRun, isOpen, missedText, trayOrder, withAlso, type SetupGroup, type SetupRow } from '../setup/rows';
import { asLeftOut, progressRows, resultRows, stayedOut, versionNews, wasPassed } from '../setup/run-rows';
import { SetupChoiceList } from '../setup/setup-choice-list';
import { SetupFinished } from '../setup/setup-finished';
import { useSecondTry } from '../setup/use-second-try';
import { isLeftByRun, noAnswer, REMOVE_APPS } from '../setup/way-back';
import { iconOf, rememberIcons } from '@/lib/known-apps';
import { goesWhenLeft } from '@/lib/opened-saves';
import { UNDO_LABEL } from '@/lib/undo-copy';
import type { useLockedOpening } from '@/lib/use-locked-save';
import { AboutSave } from '../setup/about-save';
import { CopyLeft, type CopyActions } from '../setup/copy-left';
import { useSettingsFolder, type SettingsFolderActions } from '../setup/setup-stays';
import { unlockedName } from '@/lib/locked-save';
import { notHere, stayingAfter } from '@/lib/settings-folder';
import { ownStaying } from '@/lib/settings-staying';
import { isFinished, SetupProgress, type RunState } from '../setup/setup-progress';
import { SetupReady } from '../setup/setup-ready';
import { SetupRunUndo } from '../setup/setup-run-undo';
import { SetupStart, type CloudSaves, type SetupStartProps } from '../setup/setup-start';
import { SetupUnlock } from '../setup/setup-unlock';
import { isLongName, SettingsGoBack, UndoButton, UndoLine, UndoPage, UndoQuestion } from '../setup/setup-undo';
import { SetupWalk } from '../setup/setup-walk';
import { besideRun, lookingWork, runWork, stoppedWork } from '../setup/setup-work';
import { ConfigMigrationProgress } from './config-migration-progress';
import { SetupSteps } from '../setup/setup-steps';
import { UndoFacts } from './undo-facts';

/** What an app of a run is after an error stopped that run. Nobody knows how the one at work ended. */
const STOPPED_AT: Record<RunState, SetupGroup> = { waiting: 'ready', busy: 'unclear', done: 'installed', failed: 'failed', skipped: 'failed' };

/** A setup that the person left: where it comes from, and how far it is. */
export interface OpenWork { title: string; text: string; /** It ran, and nothing of it waits for a choice. The door says so, and no bar offers to carry on. */ isOver?: boolean }

type SetupPhase = 'browse' | 'previewing' | 'preview-done' | 'applying' | 'apply-done' | 'error'
  | 'undo-checking' | 'undo-passing' | 'undo-confirm' | 'undo-rollback' | 'undo-empty' | 'undo-running' | 'undo-done' | 'undo-error';

type PreviewResult = SetupAnswer & {
  error?: EndstateError | null;
  destinationChoices?: DestinationChoices;
  destinationChoicesPath?: string;
};

export interface SetupPreviewOptions {
  /** What the person chose. Without it the preview is a look at the whole setup, and restores nothing. */
  scope?: RunScope;
  /** What an earlier look found out about the file. Without it the preview looks at the file again. */
  file?: SetupFile;
  destinationChoices?: DestinationChoices;
}

function moduleDisplayNameMap(
  moduleRefs: ReadonlyArray<Pick<RestoreModuleRef, 'id' | 'displayName'>> | undefined,
): ReadonlyMap<string, string> {
  const displayNames = new Map<string, string>();
  for (const moduleRef of moduleRefs ?? []) {
    const displayName = plainName(moduleRef.displayName);
    if (!displayName) continue;

    // An app module is named with and without its `apps.` qualifier across
    // engine sources; a module of any other tier only by its full ID.
    const shortId = appModuleKey(moduleRef.id);
    const aliases = settingsKind(moduleRef.id) === 'app'
      ? [moduleRef.id, shortId, `apps.${shortId}`]
      : [moduleRef.id];

    // A fallback displayName equal to an engine ID is provenance, not friendly
    // copy. Keep that value in Details instead of leaking it into the distilled row.
    if (aliases.includes(displayName)) {
      continue;
    }

    for (const alias of aliases) displayNames.set(alias, displayName);
  }
  return displayNames;
}

export interface ApplyResult {
  /** This real run brought no settings, because their switch was off, and some of them could have come. */
  settingsStayedOff?: boolean;
  /** What this run was about. "Verify setup" checks the same. */
  scope?: RunScope;
  /** This real run was about more than one app. */
  showMoveReminder?: boolean;
  success?: boolean;
  /**
   * True when the run was a preview that changed nothing. The results surface
   * must not report installs or completed setup for such a run — see
   * gui-integration-contract.md, "Dry-Run Disclosure".
   */
  dryRun?: boolean;
  installed: number;
  alreadyPresent: number;
  failed: number;
  skipped: number;
  appEvents: AppEvent[];
  /** Authoritative terminal app actions when available. */
  actions?: EndstateApplyData['actions'];
  /** Maps winget ID → config module name for apps with settings */
  configModuleMap?: Record<string, string>;
  restoreModulesAvailable?: RestoreModuleRef[];
  configResolutions?: ConfigResolution[];
  configResolutionSummary?: ConfigResolutionSummary;
  staying?: EndstateApplyData['staying'];
  unread?: EndstateApplyData['unread'];
  homeManager?: EndstateApplyData['homeManager'];
  warnings?: CommandWarning[];
  error?: EndstateError | null;
  outcome?: string;
  stateRunId?: string;
  settings?: EndstateApplyData['settings'];
  restoreItems?: EndstateApplyData['restoreItems'];
  /** Every extension and tool of the save, with what became of it. */
  additions?: EndstateApplyData['additions'];
}

export interface SetupFlowProps {
  profiles: DiscoveredProfile[];
  /** Exact newly imported profile shown in browse until Review setup is explicit. */
  recentlyImportedProfile?: DiscoveredProfile | null;
  /** Clears the one-shot imported treatment after review or lifecycle reset. */
  onRecentlyImportedConsumed?: () => void;
  onBack: () => void;
  onOpenProfilesFolder: () => void;
  onRefreshProfiles: () => Promise<unknown>;
  /** Why the profiles folder could not be read; an empty list then is not "no profiles". */
  profilesReadError?: string | null;
  /** The storage folder does not exist yet; the first save creates it. */
  profilesFolderMissing?: boolean;
  onFileDrop: (files: File[]) => void;
  /** Names of dropped or picked files the import does not accept. */
  onUnsupportedFiles: (fileNames: string[]) => void;
  refusedFiles?: readonly string[];
  /** What to say of the files that were just added. */
  addedFiles?: readonly string[];
  onSaysRefused?: (says: boolean) => void;
  /** Import is staging/validating and must remain on the visible profile list. */
  profileImportActive?: boolean;
  /** Native Tauri drag acceptance owned by App. */
  /** Native file browse (Tauri mode only) */
  onBrowse?: () => void;
  onDeleteProfile: (path: string, displayName: string) => void;
  /** Asks first, as for a save on this computer. */
  onDeleteCloudSave?: (backupId: string, name: string) => void;
  /** The online saves that go now. */
  deletingCloudSaves?: readonly string[];
  /** Opens the folder with the file. */
  onShowFile?: (path: string) => void;
  /** Puts settings of a save into an ordinary folder. Absent with an engine that cannot. */
  settingsFolderActions?: SettingsFolderActions;
  // Apply flow props
  isRunning: boolean;
  setupProgress: { message: string; detail?: string } | null;
  /** What the engine waits for before it looks or sets up. */
  waitsFor?: string | null;
  liveAppEvents: AppEvent[];
  liveConfigEvents?: ConfigProgressEvent[];
  onPreview: (profile: DiscoveredProfile, options: SetupPreviewOptions) => Promise<PreviewResult>;
  /** The options hold the part of the setup that the person approved, and the engine takes no more than that. */
  onApply: (profile: DiscoveredProfile, options: ApplyRestoreOptions) => Promise<ApplyResult>;
  /** Apply is set to change nothing, so it cannot run the one-time setup and asks for no consent. */
  dryRun?: boolean;
  // Undo settings flow
  /** The engine can pass over a run in which every setting has to wait. */
  canSkipPendingUndo?: boolean;
  /** `skipPending` passes over a run in which every setting has to wait. */
  onUndoDryRun?: (skipPending: boolean) => Promise<RevertResult>;
  onUndoExecute?: (skipPending: boolean) => Promise<RevertResult>;
  onUndoComplete?: (result: UndoResult) => void;
  onVerifyRun?: (profile: DiscoveredProfile, choicesPath: string | undefined, scope: RunScope) => Promise<EngineExecResult<EndstateEnvelope<EndstateVerifyData>>>;
  /** Undo one setup run's apps and app preferences. */
  onRollbackRun?: (runId: string, dryRun: boolean) => Promise<RollbackResult>;
  /** The engine's recorded runs, to find the one that `onRollbackRun` can undo. */
  onListGenerations?: () => Promise<GenerationsResult>;
  /** The settings and the command palette of the app. */
  tools?: ReactNode;
  /** Opens what changed on this computer. Absent when the engine keeps no history. */
  onHistory?: () => void;
  /** Back to the history that asked for the undo. */
  onLeaveToHistory?: () => void;
  /** The engine has no more to do for this part of a setup. */
  onSetupUndone?: (runId: string, undo: SetupUndo) => void;
  /** Leaves for the first screen, and what stands here stays open. */
  onPark?: () => void;
  /** What stands open here, for the first screen. Null when nothing does. */
  onOpenWork?: (work: OpenWork | null) => void;
  /** An error of the app, above the step. */
  banner?: ReactNode;
  /** The folder of the saves, in words. */
  folder?: string | null;
  /** What this account has saved online. */
  cloudSaves?: CloudSaves;
  /** The setups that this app saved, to name the one that an undo is about. */
  onListSavedSetups?: () => Promise<SavedSetup[]>;
  /** The undo to open at once: of everything that can go back, or of this one setup, which the history asked for. */
  pendingUndo?: boolean | SetupDone;
  /** The save to open at once, which the history asked for. */
  saveToOpen?: DiscoveredProfile | null;
  onSaveOpened?: () => void;
  /** The file with a password that the person opens now. */
  unlocking?: Omit<ReturnType<typeof useLockedOpening>, 'ask'>;
  /** Asks for the password of this file, or leaves the question. */
  onUnlock?: (path: string | null) => void;
  tooOld?: SetupStartProps['tooOld'];
  /** For the readable copy of a save with a password. */
  copies?: CopyActions & { /** The copy that this save is in. */ folderOf: (path: string) => string | undefined };
  /** The person removed this opened save. True when the app asks for its password once more. */
  onSaveGone?: (path: string) => boolean;
  /** The person goes on without this save. */
  onSaveLeft?: (path: string) => void;
  onPendingUndoConsumed?: () => void;
  /** Increment to reset internal state (used when parent keeps component mounted) */
  resetKey?: number;
  /** Called when the flow returns to browse (start over, etc.) */
  onFlowReset?: () => void;
  /**
   * Map of profileKey (the profile's path) → its hosted backup, derived from
   * `profileBackupIds` verified against `backup list` BY ID (never by name).
   * A profile card whose key is present gets the cloud badge + "Backed up · N
   * versions · M ago" subtitle; absent (or a stale/deleted id) → "Local only".
   * Pass `undefined` (or an empty map) to hide cloud state entirely.
   */
  cloudBackupIndex?: Map<string, BackupListItem>;
  /** Whether the cloud index resolved successfully for this signed-in account. */
  cloudStorageKnown?: boolean;
  /** Hosted-backup capability gate. False → hide the chip entirely. */
  hostedBackupSupported?: boolean;
  /** Engine-owned identity of the configured backup provider. */
  hostedBackupProviderKind?: 'endstate-cloud' | 'self-hosted' | 'unknown';
  /** Whether the user is signed in to Hosted Backup. */
  hostedBackupSignedIn?: boolean;
  /** Current subscription status, if known. */
  hostedBackupSubscriptionStatus?: SubscriptionStatus;
  /** Routes to the Backup pane (sidebar). The chip click handler uses this. */
  onOpenHostedBackup?: () => void;
  /** Gets a save from online onto this computer. Null when that did not work, and the app has said why. */
  onGetCloudSave?: (backupId: string) => Promise<DiscoveredProfile | null>;
  /** Push a local-only profile up to the cloud as a new backup. The card
   *  surfaces a "Back up to cloud" link on local-only rows so the user can
   *  cloud-protect any locally-captured profile without leaving the Setup
   *  screen. Only rendered when the user is signed in + subscription is
   *  active + the profile is not already in `cloudBackupIndex`. */
  onPushProfileToCloud?: (profilePath: string, profileName: string) => void;
  /** Current-engine support for the read-only `profile inspect` boundary. */
  profileInspectionSupported?: boolean;
  /** Inspects a saved manifest without selecting or previewing it. */
  onInspectProfile?: (manifestPath: string) => Promise<ProfileInspectionData>;
  onReadProfilePackages?: (manifestPath: string) => Promise<SourceInventory | null>;
}

/** What the screen knows of an undo from the look at it until its result. */
interface UndoView {
  outlook: UndoOutlook;
  /** Set by a setup's own card: only that setup's settings may be undone from there. */
  ownRunId?: string;
  result?: UndoResult;
  /** A confirmed undo took something back. */
  changed?: boolean;
}

const LEFT_LOOK = 'The person left this look.';

/** Why a look at what can be undone found nothing out: the engine sent something that this app does not understand. */
const unreadable = (error: unknown): UndoRefusal => ({
  title: 'Something went wrong', message: 'Endstate could not read what the engine said.', nextStep: null, offerUndo: false,
  cause: error instanceof Error ? error.message : undefined,
});

/** What of other setups can be undone, or why it cannot. */
function OtherUndos({ others, disabled, onShow }: { others: UndoOutlook['others']; disabled?: boolean; onShow: (offer: UndoOffer) => void }) {
  return others.map(({ text, offer }) => (
    <div key={text} className="space-y-2 border-t border-border pt-2 text-muted-foreground">
      <p className="break-words">{asLine(text)}</p>
      {offer && <Button variant="secondary" size="sm" disabled={disabled} onClick={() => onShow(offer)}>Show that undo</Button>}
    </div>
  ));
}

/** "1 setting will be restored to how it was before your last setup (“Work”, yesterday)" */
function settingsPhrase(count: number, setup: string): string {
  return `${count} ${count === 1 ? 'setting' : 'settings'} will be restored to how ${count === 1 ? 'it was' : 'they were'} before ${setup}`;
}

export function SetupFlow({
  tools,
  onHistory,
  onLeaveToHistory,
  onSetupUndone,
  onPark,
  onOpenWork,
  banner,
  folder,
  cloudSaves,
  profiles,
  recentlyImportedProfile,
  onRecentlyImportedConsumed,
  onBack,
  onOpenProfilesFolder,
  onRefreshProfiles,
  profilesReadError = null,
  profilesFolderMissing = false,
  onFileDrop,
  onUnsupportedFiles,
  refusedFiles,
  addedFiles,
  onSaysRefused,
  profileImportActive = false,
  onBrowse,
  onDeleteProfile,
  onDeleteCloudSave,
  deletingCloudSaves,
  onShowFile,
  settingsFolderActions,
  isRunning,
  setupProgress,
  waitsFor,
  liveAppEvents,
  liveConfigEvents = [],
  onPreview,
  onApply,
  dryRun = false,
  canSkipPendingUndo = false,
  onUndoDryRun,
  onUndoExecute,
  onUndoComplete,
  onVerifyRun,
  onRollbackRun,
  onListGenerations,
  onListSavedSetups,
  pendingUndo,
  saveToOpen,
  onSaveOpened,
  onSaveLeft,
  unlocking,
  onUnlock,
  tooOld,
  copies,
  onSaveGone,
  onPendingUndoConsumed,
  resetKey,
  onFlowReset,
  cloudBackupIndex,
  cloudStorageKnown = true,
  hostedBackupSupported = false,
  hostedBackupProviderKind,
  hostedBackupSignedIn = false,
  hostedBackupSubscriptionStatus,
  onOpenHostedBackup,
  onGetCloudSave,
  onPushProfileToCloud,
  profileInspectionSupported = false,
  onInspectProfile,
  onReadProfilePackages,
}: SetupFlowProps) {
  const [phase, setPhase] = useState<SetupPhase>('browse');
  const [selectedProfile, setSelectedProfile] = useState<DiscoveredProfile | null>(null);
  // The name of a save that comes from online, and then the save itself.
  const [coming, setComing] = useState<string | null>(null);
  // It comes also when the person goes back meanwhile, and no other save comes beside it.
  const [fetching, setFetching] = useState<string | null>(null);
  // The name of a save that came after the person went on.
  const [landed, setLanded] = useState<string | null>(null);
  // The person left a look, and the engine still answers it. Another look can only start after it.
  const [isEndingLook, setIsEndingLook] = useState(false);
  // The dialog about the save. It stays open when the look ends.
  /** The save whose card is open, and the button that opened it. */
  const [aboutOf, setAboutOf] = useState<{ of: DiscoveredProfile | BackupListItem; button: HTMLElement } | null>(null);
  const [arrived, setArrived] = useState<DiscoveredProfile | null>(null);
  // The last look: what is on screen, and the lists that the engine had for it.
  const [look, setLook] = useState<Look<PreviewResult> | null>(null);
  // What the person ticked and unticked, with what the screen said then. Nothing else changes it.
  const [choices, setChoices] = useState<SetupChoices>(NO_CHOICES);
  // The whole screen before a run follows from these two.
  const shown = useMemo(() => look && setupScreen(look, choices), [look, choices]);
  // A run did not start, because its look says something else than the screen did.
  const [hasNews, setHasNews] = useState(false);
  const [finished, setApplyResult] = useState<ApplyResult | null>(null);
  // The answer to the one-time setup that the current run was started with.
  const [setupAnswer, setSetupAnswer] = useState<BackendSetupAnswer>();
  /** The runs of this window whose one-time setup ran, or failed and may have left a part. The engine's history does not name it. */
  const oneTimeSetups = useRef(new Set<string>());
  // After a no to it, the settings of an app that needs it stay behind with that app, as asked.
  const declined = useMemo(() => {
    if (setupAnswer !== 'decline' || !finished || !shown) return [];
    const waiting = new Set(allEntries(finished.actions)?.filter(waitsForSetup).map(({ id }) => id));
    return shown.settings.filter(({ owners }) => owners?.every((id) => waiting.has(id))).map(({ id }) => id);
  }, [setupAnswer, finished, shown]);
  const applyResult = useMemo(() => finished && asLeftOut({ ...withFileEnds(finished), settings: finished.settings && saidSettings(finished.settings, finished.warnings) }, [
    ...(shown?.settings ?? []).filter(({ note, partly }) => note || partly).map(({ id }) => id),
  ], declined), [finished, shown, declined]);
  // The apps of every setup this screen applied, kept after "Back to profiles" clears the result. An undo
  // opened from the profile list removes those same packages, and a ref names one package in any run.
  const [appliedActions, setAppliedActions] = useState<NonNullable<EndstateApplyData['actions']>>([]);
  useEffect(() => {
    const named = (applyResult && !applyResult.dryRun ? allEntries(applyResult.actions) ?? [] : []).filter(action => action.ref && action.name);
    if (named.length) setAppliedActions(earlier => [...named, ...earlier.filter(old => !named.some(action => action.ref === old.ref))]);
  }, [applyResult]);
  // What stopped a look or a run, and the button that looks again.
  const [stop, setStop] = useState<{ title: string; message?: string; remediation?: string; again: string; isRun: boolean; isFileChanged: boolean } | null>(null);
  // The step of the choices before a run, and what the person picked there. One look covers all of them.
  const [step, setStep] = useState<'board' | 'replace' | 'licence' | 'list' | 'leaving'>('board');
  const [picks, setPicks] = useState<ReadonlyMap<string, string>>(new Map());
  /** The one-time setup that the person said yes to. It holds also while they answer other questions, until a run ends or they leave this setup. */
  const [setsUp, setSetsUp] = useState<string | null>(null);
  const isBeforeResult = phase === 'previewing' || phase === 'preview-done' || phase === 'applying' || phase === 'error';
  useEffect(() => { if (!isBeforeResult) setSetsUp(null); }, [isBeforeResult]);
  // The list of one count that stands in the place of the board, and how to leave it.
  const [leaveTopic, setLeaveTopic] = useState<(() => void) | null>(null);
  const onTopic = useCallback((leave: (() => void) | null) => setLeaveTopic(() => leave), []);
  const hostOs = useHostOs();
  // Undo flow state
  const [undo, setUndo] = useState<UndoView | null>(null);
  // Why the last live undo could not finish an interrupted restore. The engine's preview never says it.
  const [unfinishedRestore, setUnfinishedRestore] = useState<UndoRefusal | null>(null);
  // An undo of apps is on: leaving the screen now would lose the result.
  const [cardUndoing, setCardUndoing] = useState(false);
  /** The card says what went back. */
  const [isCardOver, setCardOver] = useState(false);
  // The runs that this setup began, also one that gave no answer or no name. An undo belongs to one of them.
  const [runs, setRuns] = useState<Array<{ runId?: string; restores: boolean; /** When it was over. */ at: string }>>([]);
  // What happened after the result on screen, so that it can be out of date: an undo started, whatever came of it, or a run gave no answer.
  const [since, setSince] = useState<'undone' | 'lost' | null>(null);
  // The result that a new look at the setup covers, so that Back leads to it again.
  const [behind, setBehind] = useState<{ look: typeof look; choices: SetupChoices; result: ApplyResult; setupAnswer: typeof setupAnswer; since?: typeof since } | null>(null);
  // The state of the computer when the person left a review, or a run that stopped, for an undo. That page still holds when nothing changed since.
  const leftReviewAt = useRef<number | null>(null);
  /** The setup whose undo the history asked for. */
  const [fromHistory, setFromHistory] = useState<SetupDone | null>(null);
  // Counts the looks, so that the answer of an earlier one changes nothing.
  const lookRef = useRef(0);
  // How many looks are on, at the setup or at what can be undone. The engine has one of them, and the others wait.
  const looksOn = useRef(0);
  // Settles when the newest look has ended.
  const lastLook = useRef<Promise<void>>(Promise.resolve());
  const moduleDisplayNames = moduleDisplayNameMap(shown?.settings);
  const system = hostOs ? SYSTEM_NAMES[hostOs] : 'this computer';
  // What the saves hold. It only reads them, so it starts no look and needs no choice.
  const contentsOf = useSaveContents(profiles, selectedProfile, profileInspectionSupported ? onInspectProfile : undefined, phase === 'browse' && !isRunning);
  const contents = (selectedProfile && contentsOf(selectedProfile)) || undefined;
  const looks = useMemo(() => findIn(contents), [contents]);
  const names = useMemo(() => saveNames(profiles), [profiles]);
  const rows = useMemo(() => (look && shown ? appRows({
    screen: shown, setup: setupIn(shown.backendSetup, !dryRun), answer: look.answer, matches: look.answer.destinationChoices, looks, system, restores: choices.restores,
  }) : []), [look, shown, dryRun, looks, system, choices.restores]);
  const pickedRows = useMemo(() => withPicks(rows, picks), [rows, picks]);
  const ranRows = useMemo(() => (look && applyResult ? resultRows(rows, look.answer, applyResult, system) : []), [look, applyResult, rows, system]);
  const icons = useMemo(() => new Map((applyResult ? ranRows : rows.map(asComes)).flatMap(({ icon, action }) => (icon ? entriesOf(action).map(({ id }) => [id, icon] as const) : []))), [applyResult, ranRows, rows]);
  // From the start of the run, because a setup that is cut off stands in the history too.
  const keepsIconsOf = applyResult ? !applyResult.dryRun && ranRows : phase === 'applying' && !dryRun && rows;
  useEffect(() => {
    if (keepsIconsOf) rememberIcons(keepsIconsOf.map(asComes).flatMap(({ icon, hasOldIcon, action }) => (icon && !hasOldIcon ? entriesOf(action).map(({ ref }) => ({ ref, icon })) : [])));
  }, [keepsIconsOf]);
  const ownName = saveNameIn(selectedProfile && names.get(selectedProfile.path), selectedProfile?.displayName, selectedProfile?.name);
  const saveName = ownName || 'a save';
  const from = [saveName, savedOn(contents, new Date())].filter(Boolean).join(', ');
  // The settings that this run was about.
  const runSettings = [...applyResult?.settings ?? [], ...applyResult?.configResolutions ?? []];
  const selectedModules = applyResult?.scope?.selectedModules ?? [];
  const ranModules = selectedModules.filter((id) => !declined.includes(id)
    || runSettings.some(({ moduleId, reason }) => appModuleKey(moduleId) === appModuleKey(id) && reason !== 'restore_filtered'));
  const declinedSettings = declined.some((id) => selectedModules.includes(id)
    && runSettings.some(({ moduleId, reason }) => appModuleKey(moduleId) === appModuleKey(id) && reason === 'restore_filtered'));
  // A try changed nothing, so all of it can still come.
  const isAfterRun = phase === 'apply-done' && !!applyResult && !applyResult.dryRun;
  const cameHere = (id: string) => isAfterRun && [
    ...applyResult.appEvents.filter((event) => event.kind === 'restore' && event.restoreStatus === 'restored').map(({ module }) => module),
    ...(applyResult.configResolutions ?? []).filter(({ status }) => status === 'restored').map(({ moduleId }) => moduleId),
  ].some((module) => module && appModuleKey(module) === appModuleKey(id));
  const away = notHere(shown?.settings ?? [], (isAfterRun ? ranRows : pickedRows).map(({ group, action }) => ({ group, ids: entriesOf(action).map(({ id }) => id) })), cameHere);
  const allStaying = isAfterRun ? stayingAfter(look?.answer.staying, ranModules, applyResult.staying) : look?.answer.staying ?? [];
  // Without the command, the list of the settings is enough before a run.
  const stays = settingsFolderActions ? { staying: allStaying, notHere: away } : { staying: phase === 'apply-done' ? allStaying : ownStaying(allStaying), notHere: [] };
  const settingsFolder = useSettingsFolder({ actions: settingsFolderActions, save: selectedProfile?.path, name: unlockedName(ownName ?? ''), isAfterRun, notHere: away.map(({ id }) => id), tried: isAfterRun ? ranModules.filter((id) => !cameHere(id)) : undefined, choices: { path: look?.answer.destinationChoicesPath, apps: look?.answer.destinationChoices }, canLook: !isRunning && (phase === 'preview-done' || phase === 'apply-done') });
  // What the setup writes itself, and the apps that it names there. The run was about these files only with their tick.
  const ownFiles = ownEntries(look?.answer.restoreEntries);
  const ownModules = applyResult?.scope?.ownWord ? [...new Set(ownFiles.flatMap(({ claimedModule }) => claimedModule ?? []))] : [];
  const runRestored = countRestoreOutcomes(applyResult?.appEvents ?? []).restored > 0
    || !!applyResult?.configResolutions?.some(({ status, cameInPart }) => status === 'restored' || status === 'rollback_failed' || cameInPart);
  // The engine sends no warning after a no. Claim that something was left out only if it was: the
  // setup may have happened elsewhere since the preview. A setup for settings alone names no program.
  const leftForSetup = (actions: EndstateApplyData['actions']) => !!actions?.some(action => action.reason === 'backend_unavailable');
  const declinedSetup = setupAnswer === 'decline'
    && (leftForSetup(applyResult?.actions) || !leftForSetup(look?.answer.actions));
  const interactionBlocked = isRunning || profileImportActive;
  // Apply and undo share one latch: a second press while any of them runs starts nothing.
  const oneRun = useOneRun();

  // A run waits for a last look. When this screen breaks meanwhile, nobody sees what the run would do, so it must not begin.
  useEffect(() => () => { lookRef.current += 1; }, []);

  /** The person goes on without the look or the save that they waited for. */
  const leaveLook = useCallback(() => {
    lookRef.current += 1;
    if (looksOn.current > 0) setIsEndingLook(true);
    setComing(null);
  }, []);

  /** Forgets the setup on screen. */
  const forget = useCallback(() => {
    leaveLook();
    setArrived(null);
    setSelectedProfile(null);
    setLook(null);
    setChoices(NO_CHOICES);
    setApplyResult(null);
    setStop(null);
    setUndo(null);
    setRuns([]);
    setSince(null);
    setBehind(null);
    setStep('board');
    setPicks(new Map());
    setSetsUp(null);
    setPhase('browse');
  }, [leaveLook]);

  // Reset internal state when resetKey changes (parent signals a fresh start)
  useEffect(() => {
    if (resetKey !== undefined && resetKey > 0) forget();
  }, [resetKey, forget]);

  const stopWith = (error: unknown, otherwise: string, again: string, isRun = false) => {
    const { message, remediation } = problemOf(error, otherwise);
    // The engine compares the file before it changes anything. After every other error a part of a run can be done.
    const isFileChanged = message === FILE_CHANGED;
    setStop({ title: isFileChanged ? 'Nothing was done' : otherwise, message: message === otherwise ? undefined : message, remediation, again, isRun: isRun && !isFileChanged, isFileChanged });
    setPhase('error');
  };

  /** Counts a look that starts now, and waits for no save beside it. `ends` is for its end, also when the person left. */
  const startLook = () => {
    const id = lookRef.current += 1;
    const isActive = () => lookRef.current === id;
    const before = looksOn.current > 0 ? lastLook.current : null;
    let settle = () => {};
    lastLook.current = new Promise((resolve) => { settle = resolve; });
    looksOn.current += 1;
    setComing(null);
    return {
      isActive,
      /** Null when the engine is free. Else the end of the look before, because the engine has no command that stops one. */
      turn: before && before.then(() => { if (isActive()) setIsEndingLook(false); }),
      ends: () => {
        looksOn.current -= 1;
        if (looksOn.current === 0) setIsEndingLook(false);
        settle();
      },
    };
  };

  /**
   * Runs the looks of `task`. Nothing comes back when the person left, or after an error. Every look and every run starts
   * here, so this keeps the result on screen behind it, until a run has a result of its own.
   */
  const lookWith = async <R,>(
    profile: DiscoveredProfile, again: string, task: (ask: Ask<PreviewResult>) => Promise<R>, matches?: DestinationChoices,
  ): Promise<R | null> => {
    if (onSaveGone?.(profile.path)) return null;
    const { isActive, turn, ends } = startLook();
    if (finished && !finished.dryRun) setBehind({ look, choices, result: finished, setupAnswer });
    try {
      if (turn) {
        setPhase('previewing');
        await turn;
        if (!isActive()) return null;
      }
      const result = await task(async (scope, file) => {
        setPhase('previewing');
        setHasNews(false);
        setStep('board');
        setApplyResult(null);
        setStop(null);
        const answer = await onPreview(profile, { scope, file, destinationChoices: matches });
        if (!isActive()) {
          // The app took this answer for a setup that is on screen.
          onFlowReset?.();
          throw new Error(LEFT_LOOK);
        }
        return answer;
      });
      return isActive() ? result : null;
    } catch (error) {
      if (isActive()) stopWith(error, 'Endstate could not look at this computer', again);
      return null;
    } finally {
      ends();
    }
  };

  /** Shows what a setup does with these choices. `matches`: what the person just changed. The app keeps those of before. */
  const show = async (profile: DiscoveredProfile, next: SetupChoices, known?: Look<PreviewResult>, matches?: DestinationChoices) => {
    setChoices(next);
    const seen = await lookWith(profile, 'Try again', (ask) => lookAt(next, ask, known), matches);
    if (!seen) return;
    setPicks(new Map());
    setLook(seen);
    setPhase('preview-done');
    return seen;
  };

  const handleSelectProfile = (profile: DiscoveredProfile) => {
    if (profile.locked && onUnlock) return onUnlock(profile.path);
    if (profile.path === recentlyImportedProfile?.path) onRecentlyImportedConsumed?.();
    forget();
    setLanded(null);
    setSelectedProfile(profile);
    void show(profile, NO_CHOICES);
  };

  /**
   * The save comes onto this computer first. Then it is one like the others. It comes also when the person goes back
   * meanwhile, and then it does not open by itself. It holds nothing up: a run of another save can start beside it.
   */
  const openCloudSave = async (backupId: string) => {
    if (fetching) return;
    const id = lookRef.current += 1;
    const isAwaited = () => lookRef.current === id;
    const name = plainName(cloudSaves?.items.find((item) => item.id === backupId)?.name) || 'your save';
    setComing(name);
    setFetching(name);
    setLanded(null);
    try {
      const save = await onGetCloudSave!(backupId);
      if (isAwaited()) setArrived(save);
      else if (save) setLanded(name);
    } finally {
      setFetching(null);
      if (isAwaited()) setComing(null);
    }
  };
  useEffect(() => {
    if (!saveToOpen) return;
    setArrived(saveToOpen);
    onSaveOpened?.();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each save that the history asks for
  }, [saveToOpen]);
  const left = useRef(onSaveLeft);
  left.current = onSaveLeft;
  const openPath = selectedProfile?.path;
  useEffect(() => (openPath === undefined ? undefined : () => left.current?.(openPath)), [openPath]);
  // The import has ended only in the next render, and a look waits for that.
  useEffect(() => {
    if (!arrived || interactionBlocked) return;
    setArrived(null);
    if (phase === 'browse') handleSelectProfile(arrived);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each save that arrives
  }, [arrived, interactionBlocked]);

  const chooseSettings = (profile: DiscoveredProfile, restores: boolean) => {
    const known = phase === 'preview-done' && look && look.answer.success !== false ? look : undefined;
    void show(profile, restores ? { ...choices, restores } : withoutRestore(choices), known);
  };

  // Whether settings that write to the same place are both in the run is only in the engine's answer to the lists of now.
  useEffect(() => {
    if (phase === 'preview-done' && shown?.needsLook && look && selectedProfile && !interactionBlocked) void show(selectedProfile, choices, look);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each change of the ticks
  }, [shown, phase, interactionBlocked]);

  /** What the setup writes itself comes only in a run with settings, so without settings this asks for both. */
  const chooseOwn = (ticked: boolean) => {
    if (!selectedProfile || !look) return;
    if (choices.restores && (ticked || shown?.settings.some(({ works }) => works))) setChoices((current) => tickOwn(current, look.answer, ticked));
    else if (ticked) void show(selectedProfile, tickOwn({ ...choices, restores: true }, look.answer, true), look);
    else chooseSettings(selectedProfile, false);
  };

  interface MatchChange { sourceId: string; choice: DestinationChoice | null; part?: 'app' | 'device' }

  const changeMatches = (changes: MatchChange[]) => {
    if (!selectedProfile || interactionBlocked || !shown || !look?.answer.destinationChoices) return;
    const matches = plainList(Object.entries(look.answer.destinationChoices));
    let next = choices;
    for (const { sourceId, choice, part = 'app' } of changes) {
      const row = look.answer.actions?.find(action => entriesOf(action).some(entry => entry.mapping?.sourceId === sourceId));
      // A choice for an app is a choice for every entry of it, and not for an app that comes with it.
      // A playback device belongs to the one source.
      const entries = row ? entriesOfApp(appOfSource(row, sourceId)) : [];
      const sourceIds = part === 'app'
        ? new Set([sourceId, ...entries.flatMap(entry => entry.mapping?.sourceId ?? [])])
        : [sourceId];
      for (const id of sourceIds) {
        const merged = mergeDestinationChoice(matches[id], choice, part);
        if (merged) matches[id] = merged;
        else delete matches[id];
      }
      // A choice for an app asks for that app, so it is ticked again.
      // It can also change the source, so an app of another source waits for a new tick.
      next = forgetApps(next, shown.boxes.find(box => !!row && box.rows.includes(row))?.ids ?? new Set(entries.map(entry => entry.id)));
    }
    void show(selectedProfile, next, undefined, matches);
  };

  /** Takes what the person picked, app by app, and looks once for all of it. Null takes a choice back. */
  const takePicks = (chosen: ReadonlyMap<string, string | null>) => {
    setStep('board');
    const changes = withAlso(rows).flatMap((row): MatchChange[] => {
      const option = chosen.get(row.key);
      if (option === undefined || !row.sourceId || option === row.choice?.chosen) return [];
      return [{ sourceId: row.sourceId, choice: option === null ? null : matchOf(option, ownEntry(look?.answer.destinationChoices, row.sourceId)) }];
    });
    if (changes.length > 0) return changeMatches(changes);
    setPicks(new Map());
    // The person came from the result and chose nothing, so it is there again.
    if (applyResult) setPhase('apply-done');
  };

  // Before the next picture, so that no board flashes up behind the last card.
  useLayoutEffect(() => {
    if (step === 'leaving') takePicks(picks);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once after the last answer of the walk
  }, [step]);

  const pick = (row: SetupRow, option: string) => {
    const chosen = new Map([[row.key, option]]);
    setPicks(chosen);
    takePicks(chosen);
  };

  /** Look again: after the person ran the setup in a terminal, and after a look or a run that did not go through. */
  const checkAgain = async () => {
    if (!selectedProfile || interactionBlocked) return;
    const seen = await show(selectedProfile, choices);
    if (look && seen) setHasNews(saysOther(look, seen, choices));
  };

  /** After a run: what this setup would do now. */
  const lookOnceMore = () => { if (selectedProfile && !interactionBlocked) void show(selectedProfile, choices); };

  /** The choices that are left after a run. They are the same as before it, and only a new choice asks the engine again. */
  const chooseMore = (what: 'replace' | 'licence' | 'list') => {
    if (interactionBlocked) return;
    setStep(what);
    setPhase('preview-done');
  };

  /** Every run of the setup goes through here, because a result does not say how many runs there were. */
  const runSetup = async (options: ApplyRestoreOptions) => {
    const began = (runId?: string) => setRuns((before) => [...before, { runId, restores: restoresAny(options), at: new Date().toISOString() }]);
    try {
      const result = await onApply(selectedProfile!, options);
      if (!result.dryRun) began(result.stateRunId);
      return result;
    } catch (error) {
      // The engine compares the file before it changes anything. After every other error the run can have left something.
      if (!dryRun && problemOf(error, '').message !== FILE_CHANGED) {
        began();
        setSince((before) => before ?? 'lost');
      }
      throw error;
    }
  };

  const { tries, tryAgain, isTrying } = useSecondTry({
    look, shown, choices, finished, rows: ranRows, liveAppEvents, startLook,
    onPreview: (options) => onPreview(selectedProfile!, options),
    onApply: runSetup,
    onResult: setApplyResult,
    onOther: () => {
      if (!selectedProfile) return;
      void show(selectedProfile, choices).then((seen) => { if (seen) setHasNews(true); });
    },
  });

  /** A run starts only when the last look had its lists, and when the screen shows what that look answered. */
  const handleApply = (backendSetup?: BackendSetupAnswer) => oneRun(async () => {
    if (!selectedProfile || !look) return;
    const again = 'Back to your choices';
    const seen = await lookWith(selectedProfile, again, (ask) => lookBeforeRun(look, choices, ask));
    if (!seen) return;
    setLook(seen.look);
    if (!seen.isReady) {
      setHasNews(true);
      setPhase('preview-done');
      return;
    }
    const { answer } = seen.look;
    const { scope, settings, additions } = setupScreen(seen.look, choices);
    const options: ApplyRestoreOptions = {
      ...scope,
      manifestHash: answer.manifestHash,
      ...(answer.destinationChoicesPath ? { destinationChoicesPath: answer.destinationChoicesPath } : {}),
      // Names for the live restore rows, which arrive before the engine's final answer.
      ...(settings.length > 0 ? { restoreModulesAvailable: settings.map(({ id, displayName }) => ({ id, displayName })) } : {}),
      ...(answer.configModuleMap ? { configModuleMap: answer.configModuleMap } : {}),
      ...(backendSetup ? { backendSetup } : {}),
    };
    setSetupAnswer(backendSetup);
    setPhase('applying');
    setApplyResult(null);
    setStop(null);
    try {
      const result = await runSetup(options);
      if (backendSetup === 'consent' && result.stateRunId && ['none', 'failed'].includes(readBackendSetup(result.warnings).state)) oneTimeSetups.current.add(result.stateRunId);
      setApplyResult({ ...result, scope, additions: afterRun(answer.additions, result.additions, { asked: result.dryRun ? [] : scope.additions, needs: additions.needs }), settingsStayedOff: !result.dryRun && !choices.restores && settings.some(({ works }) => works) });
      // What came after the covered result came before this one.
      setBehind((before) => (result.dryRun && before ? { ...before, since: since ?? before.since } : null));
      setSince(null);
      setPhase('apply-done');
    } catch (error) {
      stopWith(error, 'The setup did not finish', again, true);
    }
  });

  const handleBackToProfiles = () => {
    forget();
    onFlowReset?.();
  };

  /** Every undo of the engine goes through here. A live one marks the result as soon as it starts, because its answer can be lost. */
  const undoSources: UndoSources = {
    revert: (dryRun, skipPending = false) => {
      if (!dryRun) setSince('undone');
      return (dryRun ? onUndoDryRun! : onUndoExecute!)(skipPending);
    },
    canSkipPending: canSkipPendingUndo,
    rollback: onRollbackRun && ((runId, dryRun) => {
      if (!dryRun) setSince('undone');
      return onRollbackRun(runId, dryRun);
    }),
    generations: onListGenerations,
    savedSetups: onListSavedSetups,
  };

  const showOutlook = (view: UndoView) => {
    const { main, obstacle } = view.outlook;
    setUndo(view);
    setPhase(main ? (main.rollback ? 'undo-rollback' : main.passes ? 'undo-empty' : 'undo-confirm') : obstacle ? 'undo-error' : 'undo-empty');
  };

  /**
   * Shows what `task` finds out. A person who left hears nothing of it, and the engine is asked nothing more.
   * An answer that nobody can read ends the look with a reason.
   */
  const lookAtUndoWith = async (task: (ask: UndoSources) => Promise<UndoOutlook>, ownRunId?: string, isOver?: (outlook: UndoOutlook) => boolean) => {
    const { isActive, turn, ends } = startLook();
    const still = <A extends unknown[], R>(call: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
      if (!isActive()) throw new Error(LEFT_LOOK);
      return call(...args);
    };
    const { revert, rollback, generations } = undoSources;
    setPhase('undo-checking');
    setUndo(null);
    try {
      if (turn) await turn;
      const outlook = await task({ ...undoSources, revert: still(revert), rollback: rollback && still(rollback), generations: generations && still(generations) });
      if (!isActive()) return;
      if (isOver?.(outlook)) leaveUndo();
      else showOutlook({ outlook, ownRunId });
    } catch (error) {
      if (isActive()) showOutlook({ outlook: { main: null, obstacle: unreadable(error), others: [], nameOf: () => 'this setup' }, ownRunId });
    } finally {
      ends();
    }
  };

  /** Every run of the setup on screen has a name, and this is none of them. */
  const isOfOther = ({ runId }: UndoOffer) => runs.every((run) => run.runId && run.runId !== runId);

  /** `goesOn`: from an undo that a result led to, back to that result once the engine has no more of its setup. */
  const lookForUndo = (ownRunId?: string, goesOn = false) => lookAtUndoWith(
    (ask) => (ownRunId ? lookAtOwnUndo(ask, ownRunId, unfinishedRestore) : lookAtUndo(ask, unfinishedRestore)), ownRunId,
    ({ main, obstacle }) => goesOn && !obstacle && (!main || isOfOther(main)),
  );

  /** The mark of a review that an undo leaves, or null when none is on screen. */
  const reviewNow = () => (phase === 'preview-done' || (phase === 'error' && stop?.isRun) ? computerState().changes : null);

  /**
   * Look at what can be undone and show it.
   * `ownRunId` is set by a setup's own card, which may undo that setup's settings and no other.
   */
  const handleStartUndo = (ownRunId?: string, goesOn?: boolean) => oneRun(async () => {
    // A second undo beside a running one could revert a restore that the first one is about to reach.
    if (!onUndoDryRun || isRunning || cardUndoing) return;
    leftReviewAt.current = reviewNow();
    await lookForUndo(ownRunId, goesOn);
  });

  /** The undo of the one run on screen: its apps, and what it put back. */
  const handleUndoRun = (runId: string, setup = 'this setup') => {
    if (!onRollbackRun) return handleStartUndo(runId);
    return oneRun(async () => {
      if (isRunning) return;
      leftReviewAt.current = reviewNow();
      await lookAtUndoWith(async (ask) => {
        const rollback = await asked(() => ask.rollback!(runId, true));
        const revert = onUndoDryRun && onUndoExecute ? await asked(() => ask.revert(true)) : undefined;
        // The result on screen knows this of its own run. For any other run only the engine's history does.
        const homeManager = !ownResult(runId) && await ranHomeManager(ask, runId);
        return { main: { runId, setup, rollback, revert, homeManager }, obstacle: null, others: [], nameOf: () => 'this setup' };
      }, runId);
    });
  };

  /** The apps whose settings came with the setup that the history asked for. No other undo knows them. */
  const settingsApps = useMemo(() => fromHistory?.settingsOf.map((name) => ({ key: name, name, icon: iconOf({ name }) })), [fromHistory]);
  /** The result on screen, when it is the answer of this run alone. */
  const ownResult = (runId?: string | null) => (runs.length === 1 && applyResult?.stateRunId === runId ? applyResult : null);
  /** The save of the setup that an undo is about, and when it ran. The history knows them, and so does the result on screen. */
  const undoneRun = (runId?: string | null): { save?: string; at?: string } => (fromHistory ? { save: saveOf(fromHistory), at: fromHistory.at }
    : ownResult(runId) ? { save: ownName || undefined, at: runs[0].at } : {});
  /** The run on screen knows from its own result that it activated Home Manager, an older one from the engine's history. */
  const activatedHome = ({ runId, homeManager }: UndoOffer) =>
    !!homeManager || !!ownResult(runId)?.homeManager?.activated;

  const noteChanged = () => setUndo((view) => view && { ...view, changed: true });

  const showOtherUndo = (offer: UndoOffer) => {
    if (undo) showOutlook({ outlook: { ...undo.outlook, main: offer, obstacle: null, others: [] } });
  };

  const undoneSave = undoneRun(undo?.outlook.main?.runId).save;
  /** "Done" and Back. The undo of a result's own run is all that it offered. After any other, the engine may have more of the setup. */
  const goOn = () => (applyResult && undo?.changed && !undo.ownRunId ? handleStartUndo(undefined, true) : leaveUndo());

  /** Undo the settings on screen, finish the interrupted restore that stops them, or pass the setup that has none. */
  const handleExecuteUndo = () => oneRun(async () => {
    if (!undo || !onUndoExecute) return;
    const { outlook: { main, nameOf }, ownRunId } = undo;
    const finishes = !main || !!undo.result?.unfinished;
    const passes = !finishes && !!main.passes;
    setPhase(passes ? 'undo-passing' : 'undo-running');
    const revert = (dryRun: boolean) => undoSources.revert(dryRun, main?.skipPending);
    const settings = await whileWorkChanges('revert', () => (finishes ? finishRestore(undoSources.revert)
      : (passes ? passRestore : undoRunFiles)(revert, main.runId)));
    const runId = finishes ? null : main.runId;
    const result = settings && undoResult({
      settings, runId, nameOf, onWindows: hostOs === 'windows', homeManager: !finishes && activatedHome(main), oneTimeSetup: !finishes && oneTimeSetups.current.has(main.runId ?? ''),
    });
    if (!result || (passes && result.title === 'Nothing was undone')) return lookForUndo(ownRunId);
    setUnfinishedRestore(result.unfinished ?? null);
    setUndo({ ...undo, result });
    setPhase('undo-done');
    const note = undoNoteOf(result);
    if (runId && note) onSetupUndone?.(runId, note);
    if (!result.changed) return;
    noteChanged();
    onUndoComplete?.(result);
  });

  // Auto-start undo when triggered from Command Palette
  useEffect(() => {
    if (pendingUndo && onUndoDryRun) {
      // Beside another run this undo does not open, and then nothing leads back to the history.
      if (pendingUndo === true || isRunning || cardUndoing) {
        setFromHistory(null);
        if (pendingUndo === true) handleStartUndo();
      } else {
        setFromHistory(pendingUndo);
        handleUndoRun(pendingUndo.runId!, 'the setup');
      }
      onPendingUndoConsumed?.();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingUndo]);

  // A look changes nothing, so the person can leave it. Its answer is then dropped.
  // To take a setup back is a part of History, which has no colour.
  const isUndo = phase.startsWith('undo');
  const isWorking = isTrying || phase === 'applying' || phase === 'undo-passing' || phase === 'undo-running' || cardUndoing || profileImportActive;
  /** What of the run on screen can be undone from there. */
  // The answer has no word about plain files, and they come also when the engine passes the rest of a module.
  const triedSettings = runRestored || !!applyResult?.scope?.ownWord || ranModules.some((id) => shown?.settings.some((row) => row.id === id && row.entries > 0) || !wasPassed(applyResult!, id));
  // When every app failed and no setting was asked for, an undo has nothing to take back.
  const mayHaveChanged = triedSettings || isUnknownApplyOutcome(applyResult?.outcome) || ranRows.some(isLeftByRun) || cameIn(applyResult?.additions).length > 0 || !!applyResult?.settings?.some(({ status }) => status === 'applied');
  // The result says nothing of what a run before it did.
  const hasMoreRuns = runs.length > 1;
  const hasUndo = !!applyResult && !applyResult.dryRun
    && (onRollbackRun ? hasMoreRuns || mayHaveChanged : !!onUndoDryRun && (triedSettings || (hasMoreRuns && runs.some(({ restores }) => restores))));
  // Only the one run that this result is about has an undo here. Everything else is on the page that looks at all setups.
  const undoes = !hasUndo ? null : !hasMoreRuns && !since && applyResult.stateRunId ? (onRollbackRun ? 'run' : 'settings') : onUndoDryRun ? 'page' : null;
  const isBoard = !!look && !!shown && (phase === 'preview-done' || phase === 'previewing');
  /** Back to the review or the result that the undo started from. A review holds only when nothing changed; else the result that it covers is there again. */
  const leaveUndo = () => {
    leaveLook();
    setUndo(null);
    if (fromHistory) {
      setFromHistory(null);
      onLeaveToHistory?.();
    }
    if (look && leftReviewAt.current === computerState().changes) setPhase(stop?.isRun ? 'error' : 'preview-done');
    else if (applyResult) setPhase('apply-done');
    else if (behind) showResultAgain();
    else handleBackToProfiles();
  };
  /** From the page after an undo. The history has the setups that this app ran. An undo that began there ends there. */
  const seeInHistory = onLeaveToHistory && !fromHistory ? () => { leaveUndo(); onLeaveToHistory(); } : undefined;
  /** A new look or a new choice after a run covers the result, and Back leads to it again. */
  const showResultAgain = () => {
    if (!behind) return;
    leaveLook();
    setLook(behind.look);
    setChoices(behind.choices);
    setApplyResult(behind.result);
    setSince((now) => now ?? behind.since ?? null);
    setSetupAnswer(behind.setupAnswer);
    setBehind(null);
    setStop(null);
    setHasNews(false);
    setPicks(new Map());
    setStep('board');
    setPhase('apply-done');
  };
  // A preview run did nothing, so it covers a result too.
  const covers = behind && (!applyResult || applyResult.dryRun) && phase !== 'browse';
  // After an undo, "Done" is the way on.
  const back = isWorking || (isUndo && (isCardOver || (phase === 'undo-done' && !!undo?.result?.changed && undo.result.settings !== 'open'))) ? undefined
    : leaveTopic ? leaveTopic
    : phase === 'browse' && !coming ? (unlocking?.file ? () => onUnlock?.(null) : onBack)
      : isBoard && step !== 'board' ? () => takePicks(picks)
        // What a run did stays open, and the first screen leads back to it.
        : isUndo ? () => void goOn() : onPark && ((phase === 'apply-done' && !covers) || (phase === 'error' && stop?.isRun)) ? onPark
          : covers ? showResultAgain : handleBackToProfiles;

  /** What a save is, and what a person can do with the file itself. */
  const aboutSave = ({ of, button }: NonNullable<typeof aboutOf>) => {
    const service = hostedBackupProviderKind === 'endstate-cloud' ? 'Endstate Cloud' : hostedBackupProviderKind === 'self-hosted' ? 'Self-hosted backup' : 'Online backup';
    if (!('path' in of)) {
      const title = plainName(of.name) || of.id;
      const count = of.profile?.appCount;
      return (
        <AboutSave
          name={title}
          cloud={{ where: service, savedAt: of.updatedAt, holds: typeof count === 'number' ? appCount(count) : undefined }}
          anchor={() => button}
          open
          onClose={() => setAboutOf(null)}
          actions={onDeleteCloudSave && !interactionBlocked && !fetching && !deletingCloudSaves?.includes(of.id) ? [{ id: 'delete', label: 'Delete it', onPress: () => onDeleteCloudSave(of.id, title) }] : []}
        />
      );
    }
    const profile = of;
    const { path, displayName, name } = profile;
    if (profile.locked) {
      return (
        <AboutSave
          name={names.get(path) ?? plainName(displayName, name)}
          path={path}
          lockedFrom={profile.modified === undefined ? null : new Date(profile.modified).toISOString()}
          anchor={() => button}
          open
          onClose={() => setAboutOf(null)}
          actions={[{ id: 'delete', label: 'Delete it', onPress: () => onDeleteProfile(path, displayName || name) }]}
        />
      );
    }
    const online = cloudStorageKnown ? cloudBackupIndex?.get(profileKeyFor(profile)) : undefined;
    const canCopy = hostedBackupSignedIn && cloudStorageKnown && !online && !!onPushProfileToCloud && (hostedBackupProviderKind === 'self-hosted' || hostedBackupSubscriptionStatus === 'active');
    return (
      <AboutSave
        name={names.get(path) ?? plainName(displayName, name)}
        path={path}
        contents={contentsOf(profile) || undefined}
        onReadPackages={onReadProfilePackages}
        online={online}
        anchor={() => button}
        open
        onClose={() => setAboutOf(null)}
        actions={[
          ...(onShowFile ? [{ id: 'show', label: 'Show the file', onPress: () => onShowFile(path) }] : []),
          ...(canCopy ? [{ id: 'push', label: hostedBackupProviderKind === 'endstate-cloud' ? 'Copy to Endstate Cloud' : hostedBackupProviderKind === 'self-hosted' ? 'Copy to your own service' : 'Copy it online', onPress: () => onPushProfileToCloud!(path, displayName || name) }] : []),
          { id: 'delete', label: 'Delete it', onPress: () => onDeleteProfile(path, displayName || name) },
        ]}
      />
    );
  };

  // It opens in the next moment, so the list of saves does not flash up before it.
  const isOpeningCopy = !interactionBlocked && !!copies?.folderOf((saveToOpen ?? arrived)?.path ?? '');
  // A page that ran nothing for real has no copy that stays, and then this shows nothing.
  const copyFolder = selectedProfile && copies?.folderOf(selectedProfile.path);
  const copy = copies && copyFolder && <CopyLeft key={copyFolder} folder={copyFolder} {...copies} />;

  const board = () => {
    if (phase === 'applying') {
      return (
        <SetupReady
          work={runWork({
            title: waitsFor ? 'Waiting for another installation' : 'Setting up this computer',
            sub: waitsFor && running.length > 0 ? `${running.filter(isFinished).length} of ${appCount(running.length)} are done. The rest goes on by itself` : undefined,
            rows: running,
            others: rows.filter(({ key }) => !running.some((row) => row.key === key)).map(besideRun),
            order: trayOrder(rows).map(({ key }) => key),
            waits: waitsFor,
            atApps: !waitsFor && (lastEvent?.kind ?? 'app') === 'app',
            nowName: !waitsFor && lastEvent?.kind === 'addition' ? lastEvent.name : undefined,
            nowSince: !waitsFor && lastEvent?.kind === 'addition' && lastEvent.statusKey === 'installing' ? lastEvent.timestamp : undefined,
            // The one-time setup has no progress events. The first app ends it.
            now: waitsFor ? waitsFor : setupAnswer === 'consent' && !lastEvent ? 'Running the one-time setup. This can take several minutes.'
              : lastEvent?.kind === 'addition' ? 'Extensions and tools'
              : lastEvent && lastEvent.kind === 'restore' ? `Settings: ${lastEvent.name}`
                // The line at the top counts the apps, so the counts of the app do not stand beside it.
                : setupProgress?.message || 'Getting ready',
            steps: <><SetupSteps newestFirst events={liveAppEvents} /><ConfigMigrationProgress events={liveConfigEvents} /></>,
            children: forAdministrator && <p className="mx-auto mt-3 max-w-[520px] break-words text-center text-[14px] text-muted-foreground">{forAdministrator}</p>,
          })}
        />
      );
    }
    if (phase === 'error' && stop?.isRun) {
      const canUndo = !dryRun && !!onUndoDryRun && (!!onRollbackRun || runs.some(({ restores }) => restores));
      return (
        <SetupReady
          stopped={{
            title: stop.title, rows, ran: running, system, message: stop.message, remediation: stop.remediation,
            wayBack: asLine(`A part of it may be done. ${noAnswer(hostOs === 'windows', canUndo)}`),
            steps: liveAppEvents.length > 0 && <SetupSteps newestFirst events={liveAppEvents} />,
            blocked: interactionBlocked,
            onCarryOn: () => void handleApply(setupAnswer),
            onChoices: () => void checkAgain(),
            onWithoutSettings: selectedProfile && choices.restores ? () => chooseSettings(selectedProfile, false) : undefined,
            onOther: handleBackToProfiles,
            onUndo: canUndo ? { label: UNDO_LABEL, onPress: () => void handleStartUndo() } : undefined,
            onOpenLink: (link) => void openExternal(link),
            onTopic,
            copy,
          }}
        />
      );
    }
    if (phase === 'error' && stop) return <SetupReady work={stoppedWork({ title: stop.title, sub: stop.message, rows, children: stopped })} />;
    if (!isBoard) return <SetupReady work={lookingWork({
      sub: `From ${from}`, contents,
      // Until the last look ends, what the engine says is about that one.
      ...(isEndingLook ? { events: [], waitsFor: 'Endstate still ends the last look' } : { events: liveAppEvents, waitsFor }),
    })} />;
    if (!look || !shown) return null;
    // After a run only what it left open is a question.
    const asked = applyResult ? pickedRows.filter(({ key }) => rows.some((row) => row.key === key && isOpen(row))) : pickedRows;
    if (step === 'list') return <SetupChoiceList rows={asked} onUse={(chosen) => takePicks(new Map(chosen.map(([row, id]) => [row.key, id])))} />;
    if (step === 'replace' || step === 'licence') {
      return (
        <SetupWalk
          rows={askingRows(asked, step)}
          system={system}
          onChoices={step === 'replace' ? () => setStep('list') : undefined}
          onChoose={(row, id) => setPicks((now) => new Map(now).set(row.key, id))}
          // The last answer is not in `picks` before the next render.
          onDone={() => setStep('leaving')}
        />
      );
    }
    const isBlocked = interactionBlocked || isEmptyScope(shown.scope);
    const isPicked = ({ choice }: SetupRow) => !!choice && choice.chosen !== null;
    const hasPicks = withAlso(rows).some(isPicked);
    return (
      <SetupReady
        from={from}
        saveName={saveName}
        hasCopy={!!openPath && goesWhenLeft(openPath)}
        savedAt={contents?.savedAt}
        system={system}
        rows={pickedRows}
        screen={shown}
        answer={look.answer}
        choices={choices}
        moduleNames={moduleDisplayNames}
        stays={stays}
        settingsFolder={settingsFolder}
        // After a look that failed nothing is known, so nothing is another thing than before.
        news={look.answer.success === false ? undefined : shown.lostTicks ? 'This setup changed since you chose. Look at what is ticked.' : hasNews ? 'What this setup will do has changed. Look at it, then install.' : undefined}
        busy={phase === 'previewing'}
        waitsFor={waitsFor}
        asksForSetup={shown.backendSetup.state === 'can-set-up' && !dryRun}
        setsUp={setsUp}
        onSetUp={setSetsUp}
        blocked={isBlocked}
        onStart={(answer) => void handleApply(answer)}
        onLookAgain={() => void checkAgain()}
        onDone={handleBackToProfiles}
        onTopic={onTopic}
        onRestart={hasPicks ? () => takePicks(new Map(withAlso(rows).filter(isPicked).map(({ key }) => [key, null]))) : undefined}
        onTick={(ticked, on) => setChoices((current) => tickBoxes(current, shown.boxes.filter(({ rows: own }) => ticked.some(({ key }) => own.includes(rows.find((row) => row.key === key)!.action))), on))}
        onSelectAll={shown.boxes.some(({ ticked, startsTicked }) => !ticked && !startsTicked) ? undefined
          // It also takes back a no to an app that has no box now.
          : () => setChoices((current) => tickBoxes({ ...current, apps: NO_CHOICES.apps }, shown.boxes, true))}
        onChoose={pick}
        onOpenLink={(link) => void openExternal(link)}
        onWalk={setStep}
        onChoices={() => setStep('list')}
        onSettings={(on) => { if (selectedProfile) chooseSettings(selectedProfile, on); }}
        onOwn={chooseOwn}
        onTickSettings={(some, ids) => setChoices((current) => tickSettings(current, some, ids))}
        onAdditions={(on) => setChoices((current) => ({ ...current, additions: switchAdditions(shown.additions, current.additions, on) }))}
        onTickAdditions={(ids, ticked) => setChoices((current) => ({ ...current, additions: tickAdditions(shown.additions, current.additions, ids, ticked) }))}
        onDevice={(sourceId, choice, part) => changeMatches([{ sourceId, choice, part }])}
        // The choice changes what goes where, and only the engine knows how.
        onVersion={(row, question, optionId) => { if (selectedProfile && !interactionBlocked) void show(selectedProfile, pickVersion(choices, row, question, optionId), look.answer.success === false ? undefined : look); }}
      />
    );
  };

  // After a no to the one-time setup the run gets nothing that waits for it.
  const running = progressRows(setupAnswer === 'decline' ? rows.filter((row) => !needsSetup(row)) : rows, liveAppEvents);
  const forAdministrator = administratorNews(rows, true);
  const lastEvent = liveAppEvents[liveAppEvents.length - 1];
  // The first screen leads back to a setup that stands open.
  const openRows = stop?.isRun ? [...pickedRows.filter((row) => !isInRun(row)), ...running.map(({ state, wasHere }) => ({ group: wasHere ? 'here' as const : STOPPED_AT[state] }))]
    : applyResult ? ranRows : pickedRows;
  const openCounts = countRows(openRows);
  const isLeftOpen = !!shown && ['preview-done', 'apply-done', 'error'].includes(phase);
  const openText = [
    openCounts.installed > 0 && `${openCounts.installed} installed`, missedText(openRows), openCounts.ready > 0 && `${openCounts.ready} ready to install`,
    openCounts.replace > 0 && `${openCounts.replace} ${openCounts.replace === 1 ? 'replacement' : 'replacements'} to choose`, openCounts.licence > 0 && `${openCounts.licence} ${openCounts.licence === 1 ? 'licence' : 'licences'} to accept`,
  ].filter(Boolean).join(', ');
  const openTitle = isLeftOpen ? `Carry on with ${saveNameIn(selectedProfile && names.get(selectedProfile.path), selectedProfile?.displayName, selectedProfile?.name) || 'your setup'}` : '';
  const isOver = phase === 'apply-done' && openCounts.ready + openCounts.replace + openCounts.licence === 0;
  useEffect(() => { onOpenWork?.(openTitle ? { title: openTitle, text: openText, isOver } : null); }, [onOpenWork, openTitle, openText, isOver]);
  // After a first look that failed there are no apps to show.
  const stopKeepsBoard = !!stop && !!shown && rows.length > 0;
  const stopped = stop && (
    <>
      {stop.remediation && <p className="mx-auto mt-2 max-w-[600px] break-words text-center text-[14px] text-muted-foreground">{stop.remediation}</p>}
      <StepButtons low={<LowButton onClick={handleBackToProfiles}>Choose another save</LowButton>}>
        <GoButton onClick={() => void checkAgain()}>{stop.again}</GoButton>
        {selectedProfile && choices.restores && !stop.isFileChanged && <SideButton onClick={() => chooseSettings(selectedProfile, false)}>Go on without the settings</SideButton>}
      </StepButtons>
    </>
  );

  return (
    <div className={cn('flex h-full flex-col', isUndo ? 'tone-history' : 'tone-setup')} data-testid="setup-flow">
      <FlowBar title={isUndo ? 'History' : 'Set up this computer'} icon={isUndo ? History : Download} onBack={back} backTestId="setup-flow-back" tools={isUndo ? undefined : tools} onHistory={isUndo ? undefined : onHistory} />
      {banner && <div className="px-6 pt-4">{banner}</div>}
      {/* With `aria-live` said, an open card does not hide it from a screen reader. */}
      <p role="status" aria-live="polite" className="sr-only">{phase === 'previewing' ? 'Endstate looks at this computer' : phase === 'preview-done' && step === 'board' ? 'The setup is ready to look at' : ''}</p>

      {coming && <SetupProgress title={`Getting ${quotedName(coming)}`} text="It comes to this computer first. This can take a few minutes." />}
      {phase === 'browse' && !coming && unlocking?.file && (
        <SetupUnlock
          key={unlocking.file.path}
          file={unlocking.file}
          work={unlocking.work}
          onOpen={(password) => void unlocking.open(password)}
          onLeave={() => onUnlock?.(null)}
          onBrowse={onBrowse}
          onShowFile={onShowFile}
          hasCloud={hostedBackupSupported && hostedBackupProviderKind === 'endstate-cloud'}
        />
      )}
      {phase === 'browse' && !coming && !unlocking?.file && !isOpeningCopy && (
        <SetupStart
          tooOld={tooOld}
          profiles={profiles}
          recentlyImportedProfile={recentlyImportedProfile}
          folder={folder}
          profilesReadError={profilesReadError}
          profilesFolderMissing={profilesFolderMissing}
          blocked={interactionBlocked || isEndingLook}
          importing={profileImportActive}
          fetching={fetching}
          landed={landed}
          finishing={isEndingLook}
          names={names}
          contentsOf={contentsOf}
          onSelect={handleSelectProfile}
          onDelete={onDeleteProfile}
          onAbout={(of, button) => setAboutOf({ of, button })}
          onAboutCloud={(of, button) => setAboutOf({ of, button })}
          onFileDrop={onFileDrop}
          onUnsupportedFiles={onUnsupportedFiles}
          refusedFiles={refusedFiles}
          addedFiles={addedFiles}
          onSaysRefused={onSaysRefused}
          onBrowse={onBrowse}
          onOpenFolder={onOpenProfilesFolder}
          onRefresh={onRefreshProfiles}
          onUndo={onUndoDryRun && (() => void handleStartUndo())}
          cloudIndex={cloudBackupIndex}
          cloudKnown={cloudStorageKnown}
          cloudSupported={hostedBackupSupported}
          cloudProvider={hostedBackupProviderKind}
          signedIn={hostedBackupSignedIn}
          cloudSaves={cloudSaves}
          deletingCloudSaves={deletingCloudSaves}
          onOpenCloud={onOpenHostedBackup}
          onOpenCloudSave={onGetCloudSave && ((id) => void openCloudSave(id))}
        />
      )}
      {phase === 'browse' && aboutOf && aboutSave(aboutOf)}

      {(isBoard || phase === 'previewing' || phase === 'applying' || (phase === 'error' && stopKeepsBoard)) && board()}

      {phase === 'apply-done' && applyResult && look && (
        <SetupFinished
          rows={ranRows}
          system={system}
          result={applyResult}
          ranModules={ranModules}
          ownModules={ownModules}
          ownLeft={applyResult.scope && restoresAny(applyResult.scope) && !applyResult.scope.ownWord ? ownFiles : []}
          left={shown ? stayedOut(shown, { ...applyResult, rows: ranRows, ownModules }, ranModules) : []}
          versions={shown ? versionNews(applyResult, shown.settings) : []}
          settings={shown?.settings}
          moduleNames={moduleDisplayNames}
          stays={stays}
          settingsFolder={settingsFolder}
          fileModuleNames={look.answer.moduleNames}
          isNews={shown?.isNews ?? (() => true)}
          declinedSetup={declinedSetup}
          declinedSettings={declinedSettings}
          askedSetup={setupAnswer === 'consent'}
          blocked={interactionBlocked || isEndingLook}
          finishing={isEndingLook}
          onVerify={onVerifyRun && applyResult.scope && applyResult.stateRunId && selectedProfile && !applyResult.dryRun
            ? () => onVerifyRun(selectedProfile, look.answer.destinationChoicesPath, applyResult.scope!) : undefined}
          onApply={(answer) => void handleApply(answer)}
          onLookAgain={lookOnceMore}
          tries={tries}
          onTryAgain={(what) => void oneRun(() => tryAgain(what))}
          onChooseMore={chooseMore}
          onTopic={onTopic}
          undoes={undoes}
          onUndo={undoes ? () => void (undoes === 'page' ? handleStartUndo() : handleUndoRun(applyResult.stateRunId!)) : undefined}
          since={since}
          onWindows={hostOs === 'windows'}
          canRemoveApps={!!onRollbackRun}
          onDone={() => { handleBackToProfiles(); onBack(); }}
          onLater={onPark}
          copy={copy}
        />
      )}

      {phase === 'undo-checking' && <UndoPage step="undo-look" heading="Looking at what can be undone" busy />}
      {phase === 'undo-passing' && <UndoPage step="undo-passing" heading="Going on to an earlier setup" busy />}

      {/* A setup's apps and settings, previewed by its rollback. */}
      {phase === 'undo-rollback' && undo?.outlook.main?.rollback && (() => {
        const { main, others } = undo.outlook;
        const { runId, setup, rollback, revert, skipPending } = main!;
        // The run on screen knows what it did; no other run's data may stand in for it.
        const own = ownResult(runId);
        const { save, at } = undoneRun(runId);
        return (
          <SetupRunUndo
            // Keyed by the run, so a different run's undo starts from its own preview.
            key={runId}
            setup={save ? 'the setup' : setup}
            save={save}
            ranAt={at && when(at, new Date())}
            initialRollback={rollback}
            initialRevert={revert}
            onRollback={dryRun => undoSources.rollback!(runId!, dryRun)}
            onRevert={revert && (dryRun => undoSources.revert(dryRun, skipPending))}
            runId={runId!}
            restored={own ? runRestored : fromHistory ? !!fromHistory.restored : !!revert}
            onUndone={noteChanged}
            onAnswer={(undo) => onSetupUndone?.(runId!, undo)}
            onUndoing={setCardUndoing}
            onOver={setCardOver}
            actions={own?.actions}
            earlierActions={fromHistory?.apps ?? appliedActions}
            icons={icons}
            settings={own?.settings}
            additions={own?.additions}
            homeManager={activatedHome(main!)}
            oneTimeSetup={oneTimeSetups.current.has(runId!)}
            onLeave={() => void goOn()}
            onHistory={own ? seeInHistory : undefined}
          >
            {others.length > 0 && <OtherUndos others={others} disabled={cardUndoing} onShow={showOtherUndo} />}
          </SetupRunUndo>
        );
      })()}

      {/* Nothing to undo, or nothing to put back of a setup that Undo has to pass. */}
      {phase === 'undo-empty' && undo && (() => {
        const { main: passed, leftAlone, empty, others, nameOf } = undo.outlook;
        const [title, ...lines] = passed && offerWaits(passed) ? ['Settings that have to wait', `The settings of ${passed.setup} that have to wait stay as they are.`,
          'Undo goes from the newest setup back, so it has to pass this one first. Go on changes no file, and the settings that wait can be undone later. Then it looks for an earlier setup.']
          : passed ? ['Nothing to put back', `Endstate has no settings of ${passed.setup} to put back.`,
          'Undo goes from the newest setup back, so it has to pass this one first. Go on marks its settings as undone and changes no file. That cannot be taken back. Then it looks for an earlier setup.']
          : leftAlone ? ['Nothing was undone', `${leftAlone} Use Undo changes on the page with your saves.`]
          : ['Nothing to undo', undo.ownRunId ? 'Endstate has no settings of this setup to put back.'
            : onRollbackRun ? 'Endstate has nothing of a setup to take back.'
            : `Endstate has no settings of a setup to put back. Apps that a setup installed stay${hostOs === 'windows' ? `, and ${REMOVE_APPS}` : ''}.`];
        const preview = passed ? passed.revert?.envelope?.data : empty;
        return (
          <UndoPage
            step="undo-empty"
            heading={title}
            buttons={<>
              {passed && <UndoButton onClick={handleExecuteUndo}>Go on</UndoButton>}
              <SideButton onClick={leaveUndo}>{passed ? 'Leave it' : 'Done'}</SideButton>
            </>}
          >
            {lines.map((line) => <p key={line}>{asLine(line)}</p>)}
            {preview && <UndoFacts facts={settingFacts(preview, passed?.runId, nameOf)} />}
            <OtherUndos others={others} onShow={showOtherUndo} />
          </UndoPage>
        );
      })()}

      {/* Settings alone. */}
      {phase === 'undo-confirm' && undo?.outlook.main?.revert?.success && (() => {
        const { main, others, nameOf } = undo.outlook;
        const { runId, setup, revert } = main!;
        const preview = (revert as Extract<RevertResult, { success: true }>).envelope.data;
        const changes = revertChanges(preview);
        const paths = changes.map(({ targetPath }) => targetPath);
        const from = undoneRun(runId).save;
        return (
          <UndoPage
            step="undo-confirm"
            heading={<UndoQuestion what="the settings" save={from} />}
            isLong={isLongName(from)}
            sub={!fromHistory ? settingsPhrase(paths.length, setup) : hostOs === 'windows' ? `The apps stay, and ${REMOVE_APPS}` : undefined}
            apps={settingsApps}
            buttons={<><UndoButton onClick={handleExecuteUndo}>Undo the settings</UndoButton><SideButton onClick={leaveUndo}>Cancel</SideButton></>}
          >
            <SettingsGoBack items={changes} />
            <UndoLine text="Your apps" note="Stay on this computer" />
            {areSettingsPlaces(paths) && <UndoLine text="Your documents and photos" note="Not touched" />}
            <UndoFacts facts={[...settingFacts(preview, runId, nameOf), ...(activatedHome(main!) ? [HOME_MANAGER_NOT_BACK] : [])]} />
            <OtherUndos others={others} onShow={showOtherUndo} />
            {(preview.revertedRestoreRunId || preview.backupLocation) && (
              <DetailsDisclosure title="Details">
                <div className="space-y-1 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                  {preview.revertedRestoreRunId && <p>Restore run: <span className="font-mono">{preview.revertedRestoreRunId}</span></p>}
                  {preview.backupLocation && <p>Backup to: <span className="font-mono">{plainPaths(preview.backupLocation)}</span></p>}
                </div>
              </DetailsDisclosure>
            )}
          </UndoPage>
        );
      })()}

      {phase === 'undo-running' && <UndoPage step="undo-running" heading="Going back" sub="You see here what went back when it is done" apps={undo?.outlook.main ? settingsApps : []} now={{ name: `Undoing the settings${undoneSave ? ` from ${undoneSave}` : ''}`, text: 'They go back to how they were' }} busy />}

      {/* The result, or why the engine refuses the undo before it starts. */}
      {(phase === 'undo-done' || phase === 'undo-error') && undo && (() => {
        const { outlook: { obstacle, others }, result, ownRunId } = undo;
        const { title, facts } = result ?? { title: obstacle!.title, facts: problem(false, obstacle!) };
        const refusal = result ? result.unfinished : obstacle;
        // From a setup's own result, finishing a restore could reach another setup's settings.
        const offered = refusal?.offerUndo && !ownRunId;
        const left = !result || result.settings === 'open';
        return (
          <UndoPage
            step={phase}
            heading={title}
            buttons={<>
              {offered ? <UndoButton onClick={handleExecuteUndo}>{refusal.tried ? 'Try again' : 'Undo'}</UndoButton>
                : left && <SideButton onClick={() => handleStartUndo(ownRunId)}>Check again</SideButton>}
              {left ? <SideButton onClick={leaveUndo}>Leave it</SideButton> : <UndoButton onClick={() => void goOn()}>Done</UndoButton>}
              {!left && ownRunId && seeInHistory && <SideButton onClick={seeInHistory}>See it in History</SideButton>}
            </>}
          >
            <UndoFacts facts={facts} />
            {offered && <p className="text-muted-foreground">{GOES_ON}</p>}
            {left && <OtherUndos others={others} onShow={showOtherUndo} />}
          </UndoPage>
        );
      })()}

      {phase === 'error' && stop && !stopKeepsBoard && (
        <Column>
          <StepHeading step="error" sub={stop.message}>{stop.title}</StepHeading>
          {stopped}
        </Column>
      )}
    </div>
  );
}
