/** Set up this computer from a save: the place, what it does here, the run, its result and its undo. */

import { Download } from 'lucide-react';
import { useCallback, useState, useEffect, useMemo, useRef, type ReactNode } from 'react';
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
import type { EngineExecResult } from '@/lib/engine-exec';
import type { ConfigProgressEvent } from '@/lib/streaming-events';
import { type AppEvent, isUnknownApplyOutcome } from '@/lib/apply-utils';
import { countRestoreOutcomes } from '@/lib/restore-activity';
import { appModuleKey, settingsKind } from '@/lib/settings-kind';
import { ownEntry, plainList } from '@/lib/own-entry';
import { saidSettings } from '@/lib/setup-reasons';
import { asLine, plainName, quotedName } from '@/lib/setup-text';
import type { SourceInventory } from '@/lib/source-inventory';
import { useHostOs } from '@/lib/host-os';
import { SYSTEM_NAMES } from '@/lib/other-system';
import { openExternal } from '@/lib/tauri-bridge';
import type { BackendSetupAnswer } from '@/lib/backend-setup';
import { asked, finishRestore, passRestore, revertChanges, undoRunFiles, type RevertResult, type RollbackResult } from '@/lib/run-undo';
import { lookAtOwnUndo, lookAtUndo, offerWaits, type GenerationsResult, type SavedSetup, type UndoOffer, type UndoOutlook, type UndoSources } from '@/lib/undo-outlook';
import { administratorNews } from '@/lib/administrator-step';
import { mergeDestinationChoice } from '@/lib/destination-choices';
import { NO_CHOICES, forgetApps, tickBoxes, tickOwn, waitsForSetup, type SetupChoices } from '@/lib/setup-choices';
import { FILE_CHANGED, lookAt, lookBeforeRun, problemOf, saysOther, setupScreen, type Ask, type Look, type SetupAnswer, type SetupFile } from '@/lib/setup-look';
import { withFileEnds } from '@/lib/plain-files';
import { ownEntries } from '@/lib/restore-entries';
import { isEmptyScope, restoresAny } from '@/lib/setup-scope';
import { pickVersion, tickSettings, withoutRestore } from '@/lib/setup-settings';
import { allEntries, appOfSource, entriesOf, entriesOfApp } from '@/lib/join-apps';
import { GOES_ON, type UndoRefusal } from '@/lib/undo-refusal';
import { HOME_MANAGER_NOT_BACK, problem, settingFacts, undoResult, type UndoResult } from '@/lib/undo-result';
import { useOneRun } from '@/lib/use-one-run';
import { computerState } from '@/lib/computer-state';
import { FlowBar } from '../board/flow-bar';
import { GoButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Column } from '../board/room';
import { appRows, matchOf, needsSetup, setupIn, withPicks } from '../setup/app-rows';
import { askingRows, appCount, withAlso, type SetupRow } from '../setup/rows';
import { asLeftOut, progressRows, resultRows, stayedOut, versionNews, wasPassed } from '../setup/run-rows';
import { SetupChoiceList } from '../setup/setup-choice-list';
import { SetupFinished } from '../setup/setup-finished';
import { isLeftByRun, noAnswer } from '../setup/way-back';
import { SetupProgress } from '../setup/setup-progress';
import { SetupReady } from '../setup/setup-ready';
import { SetupRunUndo } from '../setup/setup-run-undo';
import { SetupStart, type CloudSaves } from '../setup/setup-start';
import { UndoButton, UndoPage } from '../setup/setup-undo';
import { SetupWalk } from '../setup/setup-walk';
import { ConfigMigrationProgress } from './config-migration-progress';
import { NativeProfileDropFeedback } from './drop-zone';
import { ProfileContentsModal } from './profile-contents-modal';
import { SetupSteps } from '../setup/setup-steps';
import { UndoFacts } from './undo-facts';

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
  /** What this run was about. "Verify setup" checks the same. */
  scope?: RunScope;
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
  homeManager?: EndstateApplyData['homeManager'];
  warnings?: CommandWarning[];
  error?: EndstateError | null;
  outcome?: string;
  stateRunId?: string;
  settings?: EndstateApplyData['settings'];
  restoreItems?: EndstateApplyData['restoreItems'];
}

export interface SetupFlowProps {
  profiles: DiscoveredProfile[];
  /** Exact newly imported profile shown in browse until Review setup is explicit. */
  recentlyImportedProfile?: DiscoveredProfile | null;
  /** Clears the one-shot imported treatment after review or lifecycle reset. */
  onRecentlyImportedConsumed?: () => void;
  onBack: () => void;
  onOpenProfilesFolder: () => void;
  onRefreshProfiles: () => Promise<void>;
  /** Why the profiles folder could not be read; an empty list then is not "no profiles". */
  profilesReadError?: string | null;
  /** The storage folder does not exist yet; the first save creates it. */
  profilesFolderMissing?: boolean;
  onFileDrop: (files: File[]) => void;
  /** Names of dropped or picked files the import does not accept. */
  onUnsupportedFiles: (fileNames: string[]) => void;
  /** Import is staging/validating and must remain on the visible profile list. */
  profileImportActive?: boolean;
  /** Native Tauri drag acceptance owned by App. */
  nativeDragAccepted?: boolean;
  /** Native file browse (Tauri mode only) */
  onBrowse?: () => void;
  onDeleteProfile: (path: string, displayName: string) => void;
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
  /** An error of the app, above the step. */
  banner?: ReactNode;
  /** The folder of the saves, in words. */
  folder?: string | null;
  /** What this account has saved online. */
  cloudSaves?: CloudSaves;
  /** The setups that this app saved, to name the one that an undo is about. */
  onListSavedSetups?: () => Promise<SavedSetup[]>;
  pendingUndo?: boolean;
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
  profileImportActive = false,
  nativeDragAccepted = false,
  onBrowse,
  onDeleteProfile,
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
  // Profile whose "What's inside" summary is open. Inspection is read-only and
  // independent of selection — looking inside a bundle must not start a run.
  const [inspectedProfile, setInspectedProfile] = useState<DiscoveredProfile | null>(null);
  const [phase, setPhase] = useState<SetupPhase>('browse');
  const [selectedProfile, setSelectedProfile] = useState<DiscoveredProfile | null>(null);
  // The name of a save that comes from online, and then the save itself.
  const [coming, setComing] = useState<string | null>(null);
  // It comes also when the person goes back meanwhile, and no other save comes beside it.
  const [fetching, setFetching] = useState<string | null>(null);
  // The name of a save that came after the person went on.
  const [landed, setLanded] = useState<string | null>(null);
  // The person left a look, and the engine still answers it. Until then no other look can start.
  const [isEndingLook, setIsEndingLook] = useState(false);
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
  // After a no to it, the settings of an app that needs it stay behind with that app, as asked.
  const declined = useMemo(() => {
    if (setupAnswer !== 'decline' || !look || !shown) return [];
    const waiting = new Set(allEntries(look.answer.actions)?.filter(waitsForSetup).map(({ id }) => id));
    return shown.settings.filter(({ entries, owners }) => entries === 0 && !!owners && owners.every((id) => waiting.has(id))).map(({ id }) => id);
  }, [setupAnswer, look, shown]);
  const applyResult = useMemo(() => finished && asLeftOut({ ...withFileEnds(finished), settings: finished.settings && saidSettings(finished.settings, finished.warnings) }, [
    ...(shown?.settings ?? []).filter(({ note, partly }) => note || partly).map(({ id }) => id), ...declined,
  ]), [finished, shown, declined]);
  // The apps of every setup this screen applied, kept after "Back to profiles" clears the result. An undo
  // opened from the profile list removes those same packages, and a ref names one package in any run.
  const [appliedActions, setAppliedActions] = useState<NonNullable<EndstateApplyData['actions']>>([]);
  useEffect(() => {
    const named = (applyResult && !applyResult.dryRun ? allEntries(applyResult.actions) ?? [] : []).filter(action => action.ref && action.name);
    if (named.length) setAppliedActions(earlier => [...named, ...earlier.filter(old => !named.some(action => action.ref === old.ref))]);
  }, [applyResult]);
  // What stopped a look or a run, and the button that looks again.
  const [stop, setStop] = useState<{ message: string; remediation?: string; again: string; mayBeDone?: boolean } | null>(null);
  // The step of the choices before a run, and what the person picked there. One look covers all of them.
  const [step, setStep] = useState<'board' | 'replace' | 'licence' | 'list' | 'leaving'>('board');
  const [picks, setPicks] = useState<ReadonlyMap<string, string>>(new Map());
  const hostOs = useHostOs();
  // Undo flow state
  const [undo, setUndo] = useState<UndoView | null>(null);
  // Why the last live undo could not finish an interrupted restore. The engine's preview never says it.
  const [unfinishedRestore, setUnfinishedRestore] = useState<UndoRefusal | null>(null);
  // An undo of apps is on: leaving the screen now would lose the result.
  const [cardUndoing, setCardUndoing] = useState(false);
  // A confirmed undo took something of the run on screen back, so its result is not shown again.
  const [isUndone, setIsUndone] = useState(false);
  // The state of the computer when the person left a review for an undo. The review still holds when nothing changed since.
  const leftReviewAt = useRef<number | null>(null);
  // Counts the looks, so that the answer of an earlier one changes nothing.
  const lookRef = useRef(0);
  // A look is on, at the setup or at what can be undone.
  const isLooking = useRef(false);
  const moduleDisplayNames = moduleDisplayNameMap(shown?.settings);
  const system = hostOs ? SYSTEM_NAMES[hostOs] : 'this computer';
  const rows = useMemo(() => (look && shown ? appRows({
    screen: shown, setup: setupIn(shown.backendSetup, !dryRun), answer: look.answer, matches: look.answer.destinationChoices, system, restores: choices.restores,
  }) : []), [look, shown, dryRun, system, choices.restores]);
  const pickedRows = useMemo(() => withPicks(rows, picks), [rows, picks]);
  const ranRows = useMemo(() => (look && applyResult ? resultRows(rows, look.answer, applyResult, system) : []), [look, applyResult, rows, system]);
  const from = quotedName(selectedProfile?.displayName, selectedProfile?.name) || 'a save';
  // The settings that this run was about.
  const ranModules = (applyResult?.scope?.selectedModules ?? []).filter((id) => !declined.includes(id));
  // What the setup writes itself, and the apps that it names there. The run was about these files only with their tick.
  const ownFiles = ownEntries(look?.answer.restoreEntries);
  const ownModules = applyResult?.scope?.ownWord ? [...new Set(ownFiles.flatMap(({ claimedModule }) => claimedModule ?? []))] : [];
  const runRestored = countRestoreOutcomes(applyResult?.appEvents ?? []).restored > 0
    || !!applyResult?.configResolutions?.some(resolution => resolution.status === 'restored' || resolution.status === 'rollback_failed' || resolution.cameInPart);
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
    if (isLooking.current) setIsEndingLook(true);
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
    setIsUndone(false);
    setStep('board');
    setPicks(new Map());
    setPhase('browse');
  }, [leaveLook]);

  // Reset internal state when resetKey changes (parent signals a fresh start)
  useEffect(() => {
    if (resetKey !== undefined && resetKey > 0) forget();
  }, [resetKey, forget]);

  const stopWith = (error: unknown, otherwise: string, again: string, isRun = false) => {
    const problem = problemOf(error, otherwise);
    // The engine compares the file before it changes anything. After every other error a part of a run can be done.
    setStop({ ...problem, again, mayBeDone: isRun && problem.message !== FILE_CHANGED });
    setPhase('error');
  };

  /** Counts a look that starts now, and waits for no save beside it. `ends` is for its end, also when the person left. */
  const startLook = () => {
    const id = lookRef.current += 1;
    isLooking.current = true;
    setComing(null);
    return {
      isActive: () => lookRef.current === id,
      ends: () => { isLooking.current = false; setIsEndingLook(false); },
    };
  };

  /** Runs the looks of `task`. Nothing comes back when the person left, or after an error. */
  const lookWith = async <R,>(
    profile: DiscoveredProfile, again: string, task: (ask: Ask<PreviewResult>) => Promise<R>, matches?: DestinationChoices,
  ): Promise<R | null> => {
    const { isActive, ends } = startLook();
    try {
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
    if (changes.length > 0) changeMatches(changes);
    else setPicks(new Map());
  };

  useEffect(() => {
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
    const { scope, settings } = setupScreen(seen.look, choices);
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
      const result = await onApply(selectedProfile, options);
      setApplyResult({ ...result, scope });
      setPhase('apply-done');
    } catch (error) {
      stopWith(error, 'The setup did not finish', again, true);
    }
  });

  const handleBackToProfiles = () => {
    forget();
    onFlowReset?.();
  };

  const undoSources: UndoSources = {
    revert: (dryRun, skipPending = false) => (dryRun ? onUndoDryRun! : onUndoExecute!)(skipPending),
    canSkipPending: canSkipPendingUndo,
    rollback: onRollbackRun,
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
  const lookAtUndoWith = async (task: (ask: UndoSources) => Promise<UndoOutlook>, ownRunId?: string) => {
    const { isActive, ends } = startLook();
    const still = <A extends unknown[], R>(call: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
      if (!isActive()) throw new Error(LEFT_LOOK);
      return call(...args);
    };
    const { revert, rollback, generations } = undoSources;
    setPhase('undo-checking');
    setUndo(null);
    try {
      const outlook = await task({ ...undoSources, revert: still(revert), rollback: rollback && still(rollback), generations: generations && still(generations) });
      if (isActive()) showOutlook({ outlook, ownRunId });
    } catch (error) {
      if (isActive()) showOutlook({ outlook: { main: null, obstacle: unreadable(error), others: [], nameOf: () => 'this setup' }, ownRunId });
    } finally {
      ends();
    }
  };
  const lookForUndo = (ownRunId?: string) =>
    lookAtUndoWith((ask) => (ownRunId ? lookAtOwnUndo(ask, ownRunId, unfinishedRestore) : lookAtUndo(ask, unfinishedRestore)), ownRunId);

  /**
   * Look at what can be undone and show it.
   * `ownRunId` is set by a setup's own card, which may undo that setup's settings and no other.
   */
  const handleStartUndo = (ownRunId?: string) => oneRun(async () => {
    // A second undo beside a running one could revert a restore that the first one is about to reach.
    if (!onUndoDryRun || isRunning || cardUndoing) return;
    leftReviewAt.current = phase === 'preview-done' ? computerState().changes : null;
    await lookForUndo(ownRunId);
  });

  /** The undo of the whole run on screen: its apps, and what it put back. An older engine gives a run no name and undoes only the newest settings. */
  const handleUndoRun = (runId?: string) => {
    if (!onRollbackRun || !runId) return handleStartUndo(runId);
    return oneRun(async () => {
      if (isRunning) return;
      await lookAtUndoWith(async (ask) => {
        const rollback = await asked(() => ask.rollback!(runId, true));
        const revert = onUndoDryRun && onUndoExecute ? await asked(() => ask.revert(true)) : undefined;
        return { main: { runId, setup: 'this setup', rollback, revert }, obstacle: null, others: [], nameOf: () => 'this setup' };
      }, runId);
    });
  };

  /** The run on screen knows from its own result that it activated Home Manager, an older one from the engine's history. */
  const activatedHome = ({ runId, homeManager }: UndoOffer) =>
    !!homeManager || (runId === applyResult?.stateRunId && !!applyResult?.homeManager?.activated);

  /** The undo is about the run on screen. An older engine gives a run no name, so it can be. */
  const isOnScreen = (runId?: string | null) => !runId || !applyResult?.stateRunId || runId === applyResult.stateRunId;

  const showOtherUndo = (offer: UndoOffer) => {
    if (undo) showOutlook({ outlook: { ...undo.outlook, main: offer, obstacle: null, others: [] } });
  };

  /** Undo the settings on screen, finish the interrupted restore that stops them, or pass the setup that has none. */
  const handleExecuteUndo = () => oneRun(async () => {
    if (!undo || !onUndoExecute) return;
    const { outlook: { main, nameOf }, ownRunId } = undo;
    const finishes = !main || !!undo.result?.unfinished;
    const passes = !finishes && !!main.passes;
    setPhase(passes ? 'undo-passing' : 'undo-running');
    const revert = (dryRun: boolean) => undoSources.revert(dryRun, main?.skipPending);
    const settings = finishes ? await finishRestore(undoSources.revert)
      : await (passes ? passRestore : undoRunFiles)(revert, main.runId);
    const runId = finishes ? null : main.runId;
    const result = settings && undoResult({
      settings, runId, nameOf, onWindows: hostOs === 'windows', homeManager: !finishes && activatedHome(main),
    });
    if (!result || (passes && result.title === 'Nothing was undone')) return lookForUndo(ownRunId);
    setUnfinishedRestore(result.unfinished ?? null);
    setUndo({ ...undo, result });
    setPhase('undo-done');
    if (!result.changed) return;
    if (isOnScreen(runId)) setIsUndone(true);
    onUndoComplete?.(result);
  });

  // Auto-start undo when triggered from Command Palette
  useEffect(() => {
    if (pendingUndo && onUndoDryRun) {
      handleStartUndo();
      onPendingUndoConsumed?.();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingUndo]);

  // A look changes nothing, so the person can leave it. Its answer is then dropped.
  const isWorking = phase === 'applying' || phase === 'undo-passing' || phase === 'undo-running' || cardUndoing || profileImportActive;
  /** What of the run on screen can be undone from there. */
  // The answer has no word about plain files, and they come also when the engine passes the rest of a module.
  const triedSettings = runRestored || !!applyResult?.scope?.ownWord || ranModules.some((id) => shown?.settings.some((row) => row.id === id && row.entries > 0) || !wasPassed(applyResult!, id));
  // When every app failed and no setting was asked for, an undo has nothing to take back.
  const mayHaveChanged = triedSettings || isUnknownApplyOutcome(applyResult?.outcome) || ranRows.some(isLeftByRun);
  const undoes = !applyResult || applyResult.dryRun || !mayHaveChanged ? null : applyResult.stateRunId && onRollbackRun ? 'run' : onUndoDryRun && triedSettings ? 'settings' : null;
  const isBoard = !!look && !!shown && (phase === 'preview-done' || phase === 'previewing');
  /** An undo that changed nothing leads back to the review or the result it started from. */
  const leaveUndo = () => {
    leaveLook();
    setUndo(null);
    if (look && leftReviewAt.current === computerState().changes) setPhase('preview-done');
    else if (applyResult && !isUndone) setPhase('apply-done');
    else handleBackToProfiles();
  };
  const back = isWorking ? undefined
    : phase === 'browse' && !coming ? onBack
      : isBoard && step !== 'board' ? () => takePicks(picks)
        : phase.startsWith('undo') ? leaveUndo : handleBackToProfiles;

  const board = () => {
    if (!look || !shown) return null;
    if (step === 'list') return <SetupChoiceList rows={pickedRows} onUse={(chosen) => takePicks(new Map(chosen.map(([row, id]) => [row.key, id])))} />;
    if (step === 'replace' || step === 'licence') {
      return (
        <SetupWalk
          rows={askingRows(pickedRows, step)}
          onChoose={(row, id) => setPicks((now) => new Map(now).set(row.key, id))}
          // The last answer is not in `picks` before the next render.
          onDone={() => setStep('leaving')}
        />
      );
    }
    const isBlocked = interactionBlocked || isEmptyScope(shown.scope);
    return (
      <SetupReady
        from={from}
        system={system}
        rows={pickedRows}
        screen={shown}
        answer={look.answer}
        choices={choices}
        moduleNames={moduleDisplayNames}
        // After a look that failed nothing is known, so nothing is another thing than before.
        news={look.answer.success === false ? undefined : shown.lostTicks ? 'This setup changed since you chose. Look at what is ticked.' : hasNews ? 'What this setup will do has changed. Look at it, then install.' : undefined}
        busy={phase === 'previewing'}
        waitsFor={waitsFor}
        asksForSetup={shown.backendSetup.state === 'can-set-up' && !dryRun}
        blocked={isBlocked}
        onStart={(answer) => void handleApply(answer)}
        onLookAgain={() => void checkAgain()}
        onDone={handleBackToProfiles}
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

  return (
    <div className="tone-setup flex h-full flex-col" data-testid="setup-flow">
      <FlowBar title="Set up this computer" icon={Download} onBack={back} backTestId="setup-flow-back" tools={tools} />
      {banner && <div className="px-6 pt-4">{banner}</div>}
      {/* With `aria-live` said, an open card does not hide it from a screen reader. */}
      <p role="status" aria-live="polite" className="sr-only">{phase === 'previewing' ? 'Endstate looks at this computer' : phase === 'preview-done' && step === 'board' ? 'The setup is ready to look at' : ''}</p>
      <NativeProfileDropFeedback visible={nativeDragAccepted && phase !== 'browse'} />

      {coming && <SetupProgress title={`Getting ${quotedName(coming)}`} rows={[]} now={{ text: 'It comes to this computer first. This can take a few minutes.' }} />}
      {phase === 'browse' && !coming && (
        <SetupStart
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
          nativeDragAccepted={nativeDragAccepted}
          onSelect={handleSelectProfile}
          onInspect={setInspectedProfile}
          onDelete={onDeleteProfile}
          onFileDrop={onFileDrop}
          onUnsupportedFiles={onUnsupportedFiles}
          onBrowse={onBrowse}
          onOpenFolder={onOpenProfilesFolder}
          onRefresh={onRefreshProfiles}
          onUndo={onUndoDryRun && (() => void handleStartUndo())}
          cloudIndex={cloudBackupIndex}
          cloudKnown={cloudStorageKnown}
          cloudSupported={hostedBackupSupported}
          cloudProvider={hostedBackupProviderKind}
          signedIn={hostedBackupSignedIn}
          subscription={hostedBackupSubscriptionStatus}
          cloudSaves={cloudSaves}
          onOpenCloud={onOpenHostedBackup}
          onOpenCloudSave={onGetCloudSave && ((id) => void openCloudSave(id))}
          onPush={onPushProfileToCloud}
        />
      )}

      {phase === 'previewing' && !isBoard && (
        <SetupProgress title="Looking at this computer" rows={[]} now={{ text: waitsFor ?? setupProgress?.message ?? 'Finding out what is here already' }} />
      )}
      {isBoard && board()}

      {phase === 'applying' && (
        <SetupProgress
          title={running.length > 0 ? `Installing ${appCount(running.length)}` : 'Setting up this computer'}
          rows={running}
          // The one-time setup has no progress events. The first app ends it.
          now={{ text: waitsFor ? waitsFor : setupAnswer === 'consent' && !lastEvent ? 'Running the one-time setup. This can take several minutes.'
            : lastEvent && lastEvent.kind === 'restore' ? `Settings: ${lastEvent.name}`
              // The line at the top counts the apps, so the counts of the app do not stand beside it.
              : setupProgress?.message || 'Getting ready' }}
          steps={<><SetupSteps events={liveAppEvents} /><ConfigMigrationProgress events={liveConfigEvents} /></>}
        >
          {forAdministrator && <p className="mx-auto mt-3 max-w-[520px] break-words text-center text-[14px] text-muted-foreground">{forAdministrator}</p>}
        </SetupProgress>
      )}

      {phase === 'apply-done' && applyResult && look && (
        <SetupFinished
          key={applyResult.stateRunId}
          rows={ranRows}
          system={system}
          result={applyResult}
          ranModules={ranModules}
          ownModules={ownModules}
          ownLeft={applyResult.scope && restoresAny(applyResult.scope) && !applyResult.scope.ownWord ? ownFiles : []}
          left={shown ? stayedOut(shown, { ...applyResult, rows: ranRows, ownModules }, ranModules) : []}
          versions={shown ? versionNews(applyResult, shown.settings) : []}
          moduleNames={moduleDisplayNames}
          fileModuleNames={look.answer.moduleNames}
          isNews={shown?.isNews ?? (() => true)}
          declinedSetup={declinedSetup}
          askedSetup={setupAnswer === 'consent'}
          blocked={interactionBlocked || isEndingLook}
          finishing={isEndingLook}
          onVerify={onVerifyRun && applyResult.scope && applyResult.stateRunId && selectedProfile && !applyResult.dryRun
            ? () => onVerifyRun(selectedProfile, look.answer.destinationChoicesPath, applyResult.scope!) : undefined}
          onApply={(answer) => void handleApply(answer)}
          onLookAgain={lookOnceMore}
          undoes={undoes}
          onUndo={undoes ? () => void handleUndoRun(applyResult.stateRunId) : undefined}
          onWindows={hostOs === 'windows'}
          canRemoveApps={!!onRollbackRun}
          onDone={handleBackToProfiles}
        />
      )}

      {phase === 'undo-checking' && <UndoPage step="undo-look" heading="Looking at what can be undone" busy />}
      {phase === 'undo-passing' && <UndoPage step="undo-passing" heading="Going on to an earlier setup" busy />}

      {/* A setup's apps and settings, previewed by its rollback. */}
      {phase === 'undo-rollback' && undo?.outlook.main?.rollback && (() => {
        const { main, others } = undo.outlook;
        const { runId, setup, rollback, revert, skipPending } = main!;
        // The run on screen knows what it did; no other run's data may stand in for it.
        const own = applyResult?.stateRunId === runId ? applyResult : null;
        return (
          <SetupRunUndo
            // Keyed by the run, so a different run's undo starts from its own preview.
            key={runId}
            setup={setup}
            initialRollback={rollback}
            initialRevert={revert}
            onRollback={dryRun => onRollbackRun!(runId!, dryRun)}
            onRevert={revert && (dryRun => undoSources.revert(dryRun, skipPending))}
            runId={runId!}
            restored={own ? runRestored : !!revert}
            onUndone={() => { if (isOnScreen(runId)) setIsUndone(true); }}
            onUndoing={setCardUndoing}
            actions={own?.actions}
            earlierActions={appliedActions}
            settings={own?.settings}
            homeManager={activatedHome(main!)}
            onLeave={leaveUndo}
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
            : 'No recent setup changes found. Undo only works after a setup that changed your settings.'];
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
        const items = revertChanges(preview);
        return (
          <UndoPage
            step="undo-confirm"
            heading="Undo the settings?"
            sub={settingsPhrase(items.length, setup)}
            buttons={<><UndoButton onClick={handleExecuteUndo}>{items.length === 1 ? 'Undo 1 setting' : `Undo ${items.length} settings`}</UndoButton><SideButton onClick={leaveUndo}>Keep everything</SideButton></>}
          >
            <ul aria-label="Settings that go back" className="max-h-48 space-y-1 overflow-y-auto">
              {items.map((item, index) => <li key={`${item.id}-${index}`} className="[overflow-wrap:anywhere]">{item.targetPath}</li>)}
            </ul>
            <UndoFacts facts={[...settingFacts(preview, runId, nameOf), ...(activatedHome(main!) ? [HOME_MANAGER_NOT_BACK] : [])]} />
            <p>Undo backs up the current files first, then replaces them</p>
            <OtherUndos others={others} onShow={showOtherUndo} />
            {(preview.revertedRestoreRunId || preview.backupLocation) && (
              <DetailsDisclosure title="Details">
                <div className="space-y-1 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">
                  {preview.revertedRestoreRunId && <p>Restore run: <span className="font-mono">{preview.revertedRestoreRunId}</span></p>}
                  {preview.backupLocation && <p>Backup to: <span className="font-mono">{preview.backupLocation}</span></p>}
                </div>
              </DetailsDisclosure>
            )}
          </UndoPage>
        );
      })()}

      {phase === 'undo-running' && <UndoPage step="undo-running" heading="Undoing the setup" sub="Your settings go back to how they were" busy />}

              {profiles.length > 0 ? (
                <div className="grid gap-3">
                  {profiles.map((profile) => {
                    // A list response belongs to one signed-in account. Until
                    // App confirms that response is current, it must not make
                    // this profile look cloud-backed after a sign-out/switch.
                    const cloudEntry = cloudStorageKnown
                      ? cloudBackupIndex?.get(profileKeyFor(profile))
                      : undefined;
                    const onlineOnly = profile.availability === 'online-only';
                    const isRecentlyImported = recentlyImportedProfile?.path === profile.path;
                    const showSecondaryName =
                      !!profile.displayName && profile.displayName !== profile.name;
                    return (
                    <Card
                      key={profile.path}
                      ref={isRecentlyImported ? recentlyImportedCardRef : undefined}
                      className={`${isRecentlyImported ? 'border-green-500/50 shadow-sm' : 'cursor-pointer hover:border-green-500/50 hover:shadow-md'} transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-green-500/50`}
                      onClick={() => {
                        if (!isRecentlyImported && !interactionBlocked && !onlineOnly) handleSelectProfile(profile);
                      }}
                      onKeyDown={(e) => {
                        if (!isRecentlyImported && !interactionBlocked && !onlineOnly && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          handleSelectProfile(profile);
                        }
                      }}
                      tabIndex={isRecentlyImported || interactionBlocked || onlineOnly ? undefined : 0}
                      role={isRecentlyImported ? undefined : 'button'}
                      aria-disabled={interactionBlocked || onlineOnly || undefined}
                      data-testid={`profile-card-${profile.name}`}
                    >
                      <CardContent className="py-4 px-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2">
                              <p className="text-sm font-medium truncate leading-5">
                                {profile.displayName || profile.name}
                              </p>
                              {onlineOnly && <span className="text-xs text-muted-foreground">Online-only</span>}
                              {isRecentlyImported && (
                                <span className="rounded border border-green-500/30 bg-green-500/10 px-1.5 py-0.5 text-[10px] font-medium text-green-500">
                                  Imported
                                </span>
                              )}
                              <ProfileStorageChip
                                cloudEntry={cloudEntry}
                                cloudStateKnown={cloudStorageKnown}
                                testId={`profile-card-${profile.name}-storage-chip`}
                              />
                            </div>
                            {showSecondaryName && (
                              <p className="text-xs text-muted-foreground mt-0.5">
                                {profile.name}
                              </p>
                            )}
                            {cloudEntry && (
                              <p className="mt-1">
                                <ProfileCloudBadge
                                  cloudEntry={cloudEntry}
                                  variant="detailed"
                                  testId={`profile-card-${profile.name}-cloud-badge`}
                                />
                              </p>
                            )}
                            {onlineOnly && <p className="text-xs text-muted-foreground">Make this setup available locally in your sync app to use it.</p>}
                            <div className="mt-1 flex flex-wrap items-center gap-x-3">
                              {/* Inspection sits with the card's other inline
                                  links rather than the action cluster, so the
                                  Delete/Select pair stays a two-button decision. */}
                              <Button
                                disabled={onlineOnly || interactionBlocked}
                                type="button"
                                variant="link"
                                size="inline"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setInspectedProfile(profile);
                                }}
                                onKeyDown={(e) => {
                                  // The card is a keyboard-selectable parent. Let the
                                  // button keep its native Enter/Space activation while
                                  // keeping only those keys out of the card's selection handler.
                                  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                                    e.stopPropagation();
                                  }
                                }}
                                aria-label={`What's inside ${profile.displayName || profile.name}`}
                                className="gap-1 text-xs"
                                data-testid={`profile-card-${profile.name}-whats-inside`}
                              >
                                <Info className="h-3 w-3" aria-hidden="true" />
                                What&apos;s inside
                              </Button>
                              {!cloudEntry &&
                                hostedBackupSignedIn &&
                                (hostedBackupProviderKind === 'self-hosted' || hostedBackupSubscriptionStatus === 'active') &&
                                onPushProfileToCloud && (
                                  <Button
                                    disabled={onlineOnly || interactionBlocked}
                                    type="button"
                                    variant="link"
                                    size="inline"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      // First host labels the cloud backup with what
                                      // this row shows — the user-set displayName
                                      // when present, the file name otherwise.
                                      onPushProfileToCloud(
                                        profile.path,
                                        profile.displayName || profile.name,
                                      );
                                    }}
                                    className="gap-1 text-xs"
                                    data-testid={`profile-card-${profile.name}-push-to-cloud`}
                                  >
                                    <Cloud className="h-3 w-3" aria-hidden="true" />
                                    {hostedBackupProviderKind === 'self-hosted'
                                      ? 'Back up to self-hosted service'
                                      : hostedBackupProviderKind === 'endstate-cloud' ? 'Back up to cloud' : 'Back up'}
                                  </Button>
                                )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              tabIndex={isRecentlyImported ? 0 : -1}
                              aria-label={`Delete ${profile.displayName || profile.name}`}
                              disabled={onlineOnly || interactionBlocked}
                              className="text-muted-foreground hover:text-red-500 hover:bg-red-500/10 px-2"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteProfile(profile.path, profile.displayName || profile.name);
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                            {isRecentlyImported ? (
                              <Button
                                size="sm"
                                disabled={onlineOnly || interactionBlocked}
                                className="bg-green-600 text-white hover:bg-green-700"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleReviewImportedProfile(profile);
                                }}
                              >
                                Review setup
                              </Button>
                            ) : (
                              <Button
                                variant="secondary"
                                size="sm"
                                tabIndex={-1}
                                disabled={onlineOnly || interactionBlocked}
                              >
                                Select
                              </Button>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                    );
                  })}
                </div>
              ) : (
                <Card className="border-dashed">
                  <CardContent className="py-8 px-6 text-center">
                    {profilesReadError ? (
                      <p className="text-sm text-muted-foreground" role="alert" data-testid="profiles-read-error">
                        {profilesReadError}
                      </p>
                    ) : profilesFolderMissing ? (
                      <p className="text-sm text-muted-foreground" data-testid="profiles-folder-pending">
                        Your storage folder doesn't exist yet. Endstate creates it when you
                        save your first setup.
                      </p>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Drop a zip bundle or manifest file above, or place profile files
                        in your Profiles folder.
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}
            </div>
          </motion.div>
        )}

        {/* Previewing: Progress display */}
        {phase === 'previewing' && (
          <motion.div
            key="previewing"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className="border-l-2 border-l-green-500/50">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  <Loader2 className="h-5 w-5 text-green-500 animate-spin" />
                  <div>
                    <p className="text-sm font-medium">
                      {restoreIntent === 'apps-and-settings'
                        ? 'Checking settings compatibility...'
                        : 'Previewing changes...'}
                    </p>
                    {setupProgress && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {setupProgress.message}
                      </p>
                    )}
                    {setupProgress?.detail && (
                      <p className="text-xs text-muted-foreground">
                        {setupProgress.detail}
                      </p>
                    )}
                  </div>
                </div>

                {recentEvents.length > 0 && (
                  <div className="mt-3 space-y-1 border-t pt-3">
                    {recentEvents.map((event, i) => {
                      const statusKey: StatusKey = event.statusKey || (
                        event.action === 'OK' ? 'present' :
                        event.action === 'To install' ? 'to_install' :
                        event.action === 'Processing' ? 'installing' :
                        'skipped'
                      );
                      const uiStatus = getPhaseAwareStatusForEvent({ statusKey, phase: 'preview', reason: event.reason });
                      const colors = getColorClasses(uiStatus.color);
                      return (
                        <div
                          key={`${event.app}-${event.timestamp}-${i}`}
                          className="flex items-center gap-2 text-xs pt-0.5"
                        >
                          <span className={`w-24 text-right font-medium ${colors.text}`}>
                            {uiStatus.shortLabel}
                          </span>
                          <span className="truncate flex-1">
                            {event.name || formatAppIdentity(event.app)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
                {selectedProfile && selectedAppIdsProfileRef.current === selectedProfile.path && (
                  <Button
                    data-testid="setup-flow-apply"
                    disabled
                    className="mt-4 bg-green-600 text-white"
                  >
                    <Play className="h-4 w-4 mr-2" />
                    Apply changes
                  </Button>
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Preview done: Show results + Apply button */}
        {phase === 'preview-done' && previewResult && (() => {
          const configMap = previewProfileConfigMap;
          const restoreModules = setupRestoreModules(previewResult);
          const availableModuleIds = restoreModules.map((ref) => ref.id);
          const settingsCount = availableModuleIds.length;
          const availableSettingIds = previewSettingIds(previewResult, availableModuleIds);
          // Active settings reflect the user's restore selection
          const activeModuleIds = restoreIntent === 'apps-and-settings' ? selectedModules : [];
          const activeSettingsCount = activeModuleIds.length;
          // Separate config-only synthesized apps from winget apps
          const configOnlyPresent = previewResult.appEvents.filter(e => isConfigOnlyApp(e, previewSynthesizedAppIds) && (e.statusKey === 'present' || !e.statusKey)).length;
          const configOnlyToInstall = previewResult.appEvents.filter(e => isConfigOnlyApp(e, previewSynthesizedAppIds) && e.statusKey === 'to_install').length;
          const adjustedInstalled = previewResult.installed - configOnlyToInstall;
          const adjustedPresent = previewResult.alreadyPresent - configOnlyPresent;
          // Per-app picker (capability-gated). Selection re-slices the
          // engine-reported plan counts client-side — presentation only, no
          // planning logic. Dark (pickerEnabled false) → display counts are
          // exactly the adjusted envelope counts, byte-identical to before.
          const pickerActions = previewResult.actions ?? [];
          const previewCounts = countApplyActions(previewResult.actions, previewSynthesizedAppIds, true);
          const pickerIds = selectablePickerIds(pickerActions, previewSynthesizedAppIds);
          const pickerIdSet = new Set(pickerIds);
          const pickerEnabled = applyOnlySupported && pickerIds.length > 0;
          const pickerSelectedCount = pickerIds.filter((id) => selectedAppIds.has(id)).length;
          // The same rule as the run: an app that `--only` cannot name turns the choice of apps off.
          const leavesOutApps = pickerEnabled && pickerSelectedCount < pickerIds.length && !hasUnmappableInstallable(pickerActions);
          const manifestIdByEventKey = new Map<string, string>();
          if (pickerEnabled) {
            for (const a of pickerActions) {
              if (!a.id || !pickerIdSet.has(a.id)) continue;
              if (a.ref) manifestIdByEventKey.set(a.ref, a.id);
              manifestIdByEventKey.set(a.id, a.id);
            }
          }
          const selectedToInstall = pickerActions.filter((a) =>
            a.id && pickerIdSet.has(a.id) && selectedAppIds.has(a.id) && (a.status === 'to_install' || a.status === 'installed')).length;
          const selectedPresent = pickerActions.filter((a) =>
            a.id && pickerIdSet.has(a.id) && selectedAppIds.has(a.id) && a.status === 'present').length;
          const displayInstalled = pickerEnabled ? selectedToInstall : adjustedInstalled;
          const displayPresent = pickerEnabled ? selectedPresent : adjustedPresent;
          // The "N apps" chip clears the filters, so it counts the app rows the
          // cleared list shows, manual and skipped apps included. With the
          // picker on it counts the selected ones, like the chips beside it.
          const previewAppRows = previewResult.appEvents.filter((e) =>
            isDisplayableEvent(e) && isAppRow(e) && !isConfigOnlyApp(e, previewSynthesizedAppIds));
          const previewAppChipCount = pickerEnabled
            ? previewAppRows.filter((e) => {
                const appId = manifestIdByEventKey.get(e.app);
                return !appId || selectedAppIds.has(appId);
              }).length
            : previewAppRows.length;
          // Partition filtered events
          const previewAppsOnlyCount = appsOnlyCount(
            previewResult.appEvents,
            configMap,
            previewSynthesizedAppIds,
          );
          const previewSettingsRowCount = settingsRowCount(
            previewResult.appEvents,
            configMap,
            previewSynthesizedAppIds,
          );
          const allFilteredEvents = filterEvents(previewResult.appEvents, configMap, previewSynthesizedAppIds);
          const wingetEvents = allFilteredEvents.filter(e => !isConfigOnlyApp(e, previewSynthesizedAppIds));
          const configOnlyEvents = allFilteredEvents.filter(e => isConfigOnlyApp(e, previewSynthesizedAppIds));
          const showConfigOnlySection = configOnlyEvents.length > 0 && (activeFilters.size === 0 || activeFilters.has('settings'));
          return (
          <motion.div
            key="preview-done"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
            className="space-y-4"
          >
            <Card className={`border-l-2 ${previewResult.success === false ? 'border-l-amber-500/50' : 'border-l-green-500/50'}`}>
              <CardContent className="py-6 px-6">
                {/* The app counts live in the filter chips below; a preview
                    with no rows has no chips, so its header keeps them. The
                    header keeps the settings line, because the settings
                    choice sits below a long list. */}
                <div className="flex items-center gap-3 mb-4">
                  {previewResult.success === false ? (
                    <XCircle className="h-5 w-5 flex-shrink-0 text-amber-500" />
                  ) : (
                    <Eye className="h-5 w-5 flex-shrink-0 text-green-500" />
                  )}
                  <div>
                    <p className="text-sm font-medium">
                      {previewResult.success === false ? 'Preview completed with errors' : 'Preview complete'}
                    </p>
                    {(settingsCount > 0 || previewResult.appEvents.length === 0) && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {previewResult.appEvents.length === 0 && [
                          displayInstalled > 0 ? `${displayInstalled} to install` : null,
                          displayPresent > 0 ? `${displayPresent} already present` : null,
                          previewCounts?.skipped ? `${previewCounts.skipped} skipped` : null,
                          previewCounts?.failed ? `${previewCounts.failed} failed` : null,
                          previewCounts?.unknown ? `${previewCounts.unknown} unknown` : null,
                        ].filter(Boolean).join(', ')}
                        {previewResult.appEvents.length === 0 && settingsCount > 0 && ' · '}
                        {settingsCount > 0 && (activeSettingsCount > 0
                          ? `${settingsModulesPhrase(previewSettingIds(previewResult, activeModuleIds))} selected`
                          : `${settingsModulesPhrase(availableSettingIds)} available`)}
                      </p>
                    )}
                  </div>
                </div>

                {previewResult.error && (
                  <div className="mb-4 rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2" role="alert">
                    <p className="text-sm text-foreground">{previewResult.error.message}</p>
                    {previewResult.error.remediation && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {previewResult.error.remediation}
                      </p>
                    )}
                  </div>
                )}

                <CommandWarningList warnings={previewResult.warnings} actions={previewResult.actions} />
                <DestinationSetupDetails
                  actions={previewResult.actions}
                  choices={previewResult.destinationChoices}
                  onChange={changeDestinationChoice}
                />
                <SetupSettingResults
                  items={previewResult.settings}
                  actions={previewResult.actions}
                  choices={previewResult.destinationChoices}
                  onChange={changeDestinationChoice}
                />

                {/* Activity summary */}
                {previewResult.appEvents.length > 0 && (
                  <div className="mt-3 border-t pt-3">
                    <div className="flex flex-wrap items-center gap-1.5 mb-2">
                      {previewAppChipCount > 0 && (
                        <FilterChip
                          onClick={clearFilters}
                          pressed={activeFilters.size === 0}
                          dimmed={activeFilters.size > 0}
                          className={`${getColorClasses('detected').bg} ${getColorClasses('detected').text}`}
                        >
                          {previewAppChipCount} {previewAppChipCount === 1 ? 'app' : 'apps'}
                        </FilterChip>
                      )}
                      {displayInstalled > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('to_install')}
                          pressed={activeFilters.has('to_install')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('to_install')}
                          className={`${getColorClasses('action').bg} ${getColorClasses('action').text}`}
                        >
                          {displayInstalled} to install
                        </FilterChip>
                      )}
                      {displayPresent > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('present')}
                          pressed={activeFilters.has('present')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('present')}
                          className={chipColorClasses(getPhaseAwareStatus('present', 'preview').color)}
                        >
                          {displayPresent} present
                        </FilterChip>
                      )}
                      {previewSettingsRowCount > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('settings')}
                          pressed={activeFilters.has('settings')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('settings')}
                          className={`${getColorClasses('success').bg} ${getColorClasses('success').text}`}
                        >
                          {previewSettingsRowCount} {previewSettingsRowCount === 1 ? 'setting' : 'settings'}
                        </FilterChip>
                      )}
                      {previewAppsOnlyCount > 0 && previewSettingsRowCount > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('apps_only')}
                          pressed={activeFilters.has('apps_only')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('apps_only')}
                          className={`${getColorClasses('detected').bg} ${getColorClasses('detected').text}`}
                        >
                          {previewAppsOnlyCount} without settings
                        </FilterChip>
                      )}
                    </div>
                    {pickerEnabled && (
                      <div className="flex items-center justify-between mb-2" data-testid="app-picker-header">
                        <p className="text-xs text-muted-foreground" data-testid="app-picker-count">
                          {pickerSelectedCount} of {pickerIds.length} selected
                        </p>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-auto py-0.5 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
                            onClick={() => setSelectedAppIds(new Set(pickerIds))}
                            disabled={pickerSelectedCount === pickerIds.length}
                            data-testid="app-picker-select-all"
                          >
                            Select all
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-auto py-0.5 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
                            onClick={() => setSelectedAppIds(new Set())}
                            disabled={pickerSelectedCount === 0}
                            data-testid="app-picker-select-none"
                          >
                            Select none
                          </Button>
                        </div>
                      </div>
                    )}
                    {(() => {
                      // The same rule as the results list: a failed row, or one
                      // the person must act on, leads outside the scroll box.
                      const previewRowStatus = (event: AppEvent) => {
                        if (isConfigOnlyApp(event, previewSynthesizedAppIds)) {
                          return getPhaseAwareStatusForEvent({ statusKey: event.statusKey || 'present', phase: 'apply', reason: event.reason });
                        }
                        const statusKey: StatusKey = event.statusKey || (
                          event.action === 'OK' ? 'present' :
                          event.action === 'To install' ? 'to_install' :
                          'skipped'
                        );
                        return getPhaseAwareStatusForEvent({ statusKey, phase: 'preview', reason: event.reason });
                      };
                      const needsPreviewAttention = (event: AppEvent) => {
                        const status = previewRowStatus(event);
                        return status.color === 'error' || status.needsAction === true;
                      };
                      const renderPreviewRow = (event: AppEvent, i: number, wrap = false) => {
                        const uiStatus = previewRowStatus(event);
                        const isConfigOnly = isConfigOnlyApp(event, previewSynthesizedAppIds);
                        // A config-only row exists for its settings, so it always carries them.
                        const hasSettings = isConfigOnly || appRowHasSettings(event, configMap);
                        // Manifest app id for --only (streamed events are keyed
                        // by winget ref; the envelope actions map ref → id).
                        const appId = pickerEnabled && !isConfigOnly ? manifestIdByEventKey.get(event.app) : undefined;
                        const isSelected = appId ? selectedAppIds.has(appId) : true;
                        return (
                          <div key={`${isConfigOnly ? 'config-' : ''}${event.app}-${i}`} className="flex items-baseline gap-2 text-xs pt-0.5" title={event.title}>
                            {pickerEnabled && !isConfigOnly && (
                              <span className="w-4 flex-shrink-0 flex justify-center self-center">
                                {appId && (
                                  <Checkbox
                                    checked={isSelected}
                                    onCheckedChange={() => {
                                      setSelectedAppIds(prev => {
                                        const next = new Set(prev);
                                        if (next.has(appId)) next.delete(appId);
                                        else next.add(appId);
                                        return next;
                                      });
                                    }}
                                    aria-label={`Include ${event.name || formatAppIdentity(event.app)}`}
                                    data-testid={`app-picker-checkbox-${appId}`}
                                  />
                                )}
                              </span>
                            )}
                            <span className={`w-24 flex-shrink-0 text-right font-medium ${getColorClasses(uiStatus.color).text}`}>{uiStatus.shortLabel}</span>
                            <span className="w-4 flex-shrink-0 flex justify-center self-center">
                              {hasSettings && (
                                <Settings2 className={`h-3 w-3 ${getColorClasses(uiStatus.color === 'error' ? 'error' : 'success').text}`} />
                              )}
                            </span>
                            <span className={`min-w-0 ${wrap ? 'break-words' : 'truncate'} ${pickerEnabled && !isSelected ? 'text-muted-foreground' : ''}`}>
                              {event.name || formatAppIdentity(event.app)}
                              {event.secondary && (
                                <span className="text-muted-foreground"> · {event.secondary}</span>
                              )}
                            </span>
                          </div>
                        );
                      };
                      const previewFailures = [...wingetEvents, ...(showConfigOnlySection ? configOnlyEvents : [])].filter(needsPreviewAttention);
                      const listWingetEvents = wingetEvents.filter((event) => !needsPreviewAttention(event));
                      const listConfigOnlyEvents = configOnlyEvents.filter((event) => !needsPreviewAttention(event));
                      return (
                        <>
                          {previewFailures.length > 0 && (
                            <div
                              role="group"
                              aria-label="Needs attention"
                              className={`-mx-2 mb-2 space-y-1 rounded-md border px-2 py-1.5 ${getColorClasses('error').border}`}
                              data-testid="preview-needs-attention"
                            >
                              <p className="text-[10px] font-medium text-muted-foreground">Needs attention</p>
                              {previewFailures.map((event, i) => renderPreviewRow(event, i, true))}
                            </div>
                          )}
                          {(listWingetEvents.length > 0 || (showConfigOnlySection && listConfigOnlyEvents.length > 0)) && (
                            <div className="space-y-1 max-h-64 overflow-y-auto">
                              {listWingetEvents.map((event, i) => renderPreviewRow(event, i))}
                              {/* Config-only apps (detected via settings, not winget) */}
                              {showConfigOnlySection && listConfigOnlyEvents.length > 0 && (
                                <>
                                  <div className="border-t mt-2 pt-2">
                                    <p className="text-[10px] font-medium text-muted-foreground">
                                      Settings only — app installation not included
                                    </p>
                                    <p className="text-[10px] text-muted-foreground mt-0.5 mb-1">
                                      Endstate can restore these settings, but this profile cannot install the accompanying app.
                                    </p>
                                  </div>
                                  {listConfigOnlyEvents.map((event, i) => renderPreviewRow(event, i))}
                                </>
                              )}
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                )}

                {unknownSets.length > 0 && (
                  <p className="mt-4 text-xs text-foreground" data-testid="unknown-settings-notice">
                    {unknownSetsSentence(unknownSets)}
                  </p>
                )}

                {(settingsCount > 0 || otherFiles.length > 0) && (
                  <div className="mt-4 space-y-3">
                    {restoreIntent === 'apps-only' && settingsCount > 0 && (
                      <div
                        className="rounded-lg border border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground"
                        data-testid="settings-restore-off-summary"
                      >
                        {settingsModulesPhrase(availableSettingIds)} {availableSettingIds.length === 1 ? 'is' : 'are'} available but won&apos;t be restored
                      </div>
                    )}
                    <RestoreIntentToggle
                      restoreIntent={restoreIntent}
                      onRestoreIntentChange={(intent) => {
                        if (intent === restoreIntent || !selectedProfile) return;
                        setRestoreIntent(intent);
                        setSelectedModules([]);
                        setRestoreTargets([]);
                        void handlePreview(selectedProfile, intent);
                      }}
                      configModuleCount={settingsCount}
                      hasOtherFiles={otherFiles.length > 0}
                      nonAppSettingsCounts={Object.fromEntries(
                        NON_APP_SETTINGS_KINDS.map((kind) => [
                          kind,
                          restoreModules
                            .filter((ref) => settingsKind(ref.id) === kind).length,
                        ]),
                      )}
                    />
                    {restoreIntent === 'apps-and-settings' && (() => {
                      const moduleRefs = restoreModules;
                      if (!moduleRefs?.length) return null;
                      const toModuleInfo = (ref: RestoreModuleRef): ConfigModuleInfo => ({
                        id: ref.id,
                        displayName: ref.displayName,
                        // How many restore entries the profile carries for this
                        // module. Was hardcoded to 0, which made the per-module
                        // count in ConfigModuleSelector dead code — and hid that
                        // most offered modules carried nothing at all.
                        // Older engines omit it; 0 keeps the hint hidden rather
                        // than asserting a count we do not have.
                        entries: ref.entryCount ?? 0,
                        files: [],
                      });
                      const handleSelectionChange = (moduleIds: string[]) => {
                        setSelectedModules(moduleIds);
                        const allowedCaptureIds = selectedCaptureIds(
                          previewResult.configResolutions,
                          moduleIds,
                        );
                        setRestoreTargets((current) => current.filter(
                          (mapping) => allowedCaptureIds.has(mapping.captureId),
                        ));
                      };
                      // Settings that belong to no app get their own group, so
                      // choosing app settings never also changes Windows itself.
                      const appModules = moduleRefs.filter((ref) => settingsKind(ref.id) === 'app');
                      return (
                        <>
                          <ConfigModuleSelector
                            modules={appModules.map(toModuleInfo)}
                            selectedModules={selectedModules}
                            onSelectionChange={handleSelectionChange}
                            {...(appModules.length < moduleRefs.length
                              ? { title: 'App settings to restore:' }
                              : {})}
                          />
                          {NON_APP_SETTINGS_KINDS.map((kind) => {
                            const kindModules = moduleRefs.filter((ref) => settingsKind(ref.id) === kind);
                            if (kindModules.length === 0) return null;
                            return (
                              <ConfigModuleSelector
                                key={kind}
                                modules={kindModules.map(toModuleInfo)}
                                selectedModules={selectedModules}
                                onSelectionChange={handleSelectionChange}
                                title={`${SETTINGS_GROUP_COPY[kind].heading} to restore:`}
                                description={kind === 'windows'
                                  ? "Changes this PC's Windows preferences to match your saved setup."
                                  : undefined}
                                entryNoun={SETTINGS_GROUP_COPY[kind].entry}
                                testId={`config-module-selector-${kind}`}
                              />
                            );
                          })}
                        </>
                      );
                    })()}
                    {restoreIntent === 'apps-and-settings' && leavesOutApps && settingsThatCanStayOut(settingsPlan(
                      selectedModules,
                      buildOnlyAppIds(pickerActions, selectedAppIds, previewSynthesizedAppIds),
                    )).map(sentence => <p key={sentence} className="text-xs text-foreground">{sentence}</p>)}
                    {restoreIntent === 'apps-and-settings' && otherFiles.length > 0 && (
                      <SetupOtherFiles
                        rows={otherFiles}
                        hasSettingsAbove={settingsCount > 0}
                        displayNames={previewModuleDisplayNames}
                        isSelectedModule={(id) => isSelectedConfigModule(id, selectedModules)}
                        leavesOutApps={leavesOutApps}
                        checked={otherFilesTicked}
                        onCheckedChange={setOtherFilesTicked}
                      />
                    )}
                    {/* Choosing "apps and settings" but checking nothing sends
                        no --enable-restore at all, so the run silently becomes
                        apps-only. Say so rather than letting the label imply
                        settings will transfer. A skipped selection is a normal
                        outcome, so the note is neutral, never a warning
                        (docs/ux-guardrails.md). */}
                    {restoreIntent === 'apps-and-settings'
                      && selectedModules.length === 0
                      && !restoresOtherFiles && (
                      <p className="text-xs text-muted-foreground" data-testid="no-settings-selected-notice">
                        No settings selected — this will set up apps only.
                      </p>
                    )}
                  </div>
                )}

                {restoreIntent === 'apps-and-settings' && (previewResult.configResolutions?.length ?? 0) > 0 && (
                  <div className="mt-4">
                    <ConfigResolutionList
                      resolutions={previewResult.configResolutions ?? []}
                      moduleDisplayNames={previewModuleDisplayNames}
                      restoreTargetSupported={restoreIntent === 'apps-and-settings' && restoreTargetSupported}
                      targetMappings={restoreTargets}
                      onTargetMappingChange={(mapping) => {
                        setRestoreTargets((current) => [
                          ...current.filter((item) => item.captureId !== mapping.captureId),
                          mapping,
                        ]);
                      }}
                    />
                  </div>
                )}

                <div className="flex items-center gap-3 mt-4">
                  {previewResult.success === false
                    && selectedProfile
                    && restoreIntent === 'apps-and-settings' && (
                      <Button onClick={() => void handlePreview(selectedProfile, 'apps-and-settings')}>
                        Retry settings preview
                      </Button>
                    )}
                  {(previewResult.installed > 0 || activeSettingsCount > 0 || restoresOtherFiles) && (
                    <Button
                      onClick={handleApply}
                      data-testid="setup-flow-apply"
                      disabled={
                        previewResult.success === false
                        || interactionBlocked
                        || (pickerEnabled && pickerSelectedCount === 0)
                      }
                      className="bg-green-600 hover:bg-green-700 text-white ring-green-600/30 hover:ring-green-600/50"
                    >
                      <Play className="h-4 w-4 mr-2" />
                      Apply changes
                    </Button>
                  )}
                  <Button variant="ghost" onClick={handleBackToProfiles}>
                    Back to profiles
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
          );
        })()}

        {/* Applying: Progress display */}
        {phase === 'applying' && (
          <motion.div
            key="applying"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className="border-l-2 border-l-green-500/50">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  <Loader2 className="h-5 w-5 text-green-500 animate-spin" />
                  <div>
                    <p className="text-sm font-medium">Applying setup...</p>
                    {setupProgress && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {setupProgress.message}
                      </p>
                    )}
                    {setupProgress?.detail && (
                      <p className="text-xs text-muted-foreground">
                        {setupProgress.detail}
                      </p>
                    )}
                  </div>
                </div>

                {recentEvents.length > 0 && (
                  <div className="mt-3 space-y-1 border-t pt-3">
                    {recentEvents.map((event, i) => {
                      // Restore rows read RESTORING/RESTORED (never "INSTALLING")
                      // and carry the engine display name; app rows stay phase-aware.
                      const { shortLabel, color } = getActivityRowLabel(event, 'apply');
                      const colors = getColorClasses(color);
                      return (
                        <div
                          key={`${event.app}-${event.timestamp}-${i}`}
                          className="flex items-center gap-2 text-xs pt-0.5"
                          title={event.title}
                        >
                          <span className={`w-24 text-right font-medium ${colors.text}`}>
                            {shortLabel}
                          </span>
                          <span className="truncate flex-1">
                            {event.name || formatAppIdentity(event.app)}
                            {event.secondary && (
                              <span className="text-muted-foreground"> · {event.secondary}</span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="mt-3">
                  <ConfigMigrationProgress events={liveConfigEvents} />
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Apply done: Results */}
        {phase === 'apply-done' && applyResult && (
          <motion.div
            key="apply-done"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className={`border-l-2 ${runUndone ? 'border-l-border' : applyHasErrors || partialApply || unknownApply ? 'border-l-amber-500/50' : 'border-l-green-500/50'}`}>
              <CardContent className="py-6 px-6">
                {/* The verdict only: the filter chips below are the one place
                    for the counts. A run with no rows has no chips, so its
                    header keeps the app counts. */}
                <div className="flex items-center gap-3 mb-4">
                  {runUndone ? (
                    <RotateCcw className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                  ) : applyHasErrors || partialApply || unknownApply ? (
                    <XCircle className="h-5 w-5 flex-shrink-0 text-amber-500" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-green-500" />
                  )}
                  <div>
                    <p className="text-sm font-medium">
                      {applyVerdict}
                    </p>
                    {applyLeftOutSettings.map(sentence => (
                      <p key={sentence} className="text-xs mt-0.5">{sentence}</p>
                    ))}
                    {!runUndone && applyResult.appEvents.length === 0 && applyDisplayAppCounts.total > 0 && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {applyResult.dryRun
                          ? `${applyDisplayAppCounts.installed} would be installed, ${applyDisplayAppCounts.present} already present`
                          : `${applyDisplayAppCounts.installed} installed, ${applyDisplayAppCounts.present} already present`}
                        {applyDisplayAppCounts.failed > 0 ? `, ${applyDisplayAppCounts.failed} failed` : ''}
                        {applyDisplayAppCounts.skipped > 0 ? `, ${applyDisplayAppCounts.skipped} skipped` : ''}
                        {applyDisplayAppCounts.unknown > 0 ? `, ${applyDisplayAppCounts.unknown} unknown` : ''}
                      </p>
                    )}
                  </div>
                </div>

                {/* After a rollback the apps' own rows (INSTALLED) and the run's errors and
                    warnings are no longer true; the undo result below lists what was removed.
                    The restored settings files stay, so their rows stay. */}
                {!runUndone && applyResult.error && (
                  <div className="mb-4 rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2" role="alert">
                    <p className="text-sm text-foreground">{applyResult.error.message}</p>
                    {applyResult.error.remediation && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {applyResult.error.remediation}
                      </p>
                    )}
                  </div>
                )}

                {!runUndone && <CommandWarningList warnings={plainRestoreWarnings(applyResult.warnings, applyResult.restoreEntries, applyModuleDisplayNames)} actions={applyResult.actions} />}
                {!runUndone && applyResult.restoredOtherFiles && (
                  <OtherFilesLeftOut
                    rows={rowsOutsideAppSettings(applyResult.restoreEntries)}
                    displayNames={applyModuleDisplayNames}
                  />
                )}
                {!runUndone && <DestinationSetupDetails actions={applyResult.actions} />}
                {!runUndone && <SetupSettingResults items={applyResult.settings} actions={applyResult.actions} />}
                {restoreIntent === 'apps-and-settings' && (applyResult.configResolutions?.length ?? 0) > 0 && (
                  <ConfigResolutionList
                    resolutions={applyResult.configResolutions ?? []}
                    moduleDisplayNames={applyModuleDisplayNames}
                  />
                )}

                {/* Activity summary */}
                {applyEvents.length > 0 && (() => {
                  const fullConfigMap = applyProfileConfigMap;
                  // Filter config map to only include entries for modules the user selected
                  const applyConfigMap = selectedModules.length > 0
                    ? Object.fromEntries(Object.entries(fullConfigMap).filter(([, qualifiedId]) =>
                        isSelectedConfigModule(qualifiedId, selectedModules)))
                    : (restoreIntent === 'apps-and-settings' ? fullConfigMap : {});
                  const applySettingsFailed = applyRestoreCounts.failed;
                  const applySettingsProcessed = applyRestoreTotal;
                  // With no restore rows, the chip counts the app rows its
                  // filter shows (only when restore was requested).
                  const configMapSettingsCount = restoreIntent === 'apps-and-settings'
                    ? settingsRowCount(applyEvents, applyConfigMap, applySynthesizedAppIds)
                    : 0;
                  const applySettingsTotal = applySettingsProcessed > 0 ? applySettingsProcessed : configMapSettingsCount;
                  // Partition filtered events
                  const applyAppsOnlyCount = appsOnlyCount(
                    applyEvents,
                    applyConfigMap,
                    applySynthesizedAppIds,
                  );
                  const allApplyEvents = filterEvents(applyEvents, applyConfigMap, applySynthesizedAppIds);
                  // A row's status word and colour. Restore rows read
                  // RESTORING/RESTORED; app rows stay phase-aware ("apply").
                  const applyRowStatus = (event: AppEvent) => {
                    if (!isConfigOnlyApp(event, applySynthesizedAppIds)) {
                      return { ...getActivityRowLabel(event, 'apply'), excluded: false };
                    }
                    // Settings the user chose not to restore are not a
                    // problem, so they must not borrow the warning
                    // vocabulary. An orange SKIPPED beside every setting
                    // reads as a run that half-failed when the user simply
                    // picked "Install apps only". A genuine engine skip —
                    // selected, then skipped — keeps its warning styling.
                    const moduleId = fullConfigMap[event.app];
                    const wasSelected = restoreIntent === 'apps-and-settings'
                      && selectedModules.length > 0
                      && moduleId !== undefined
                      && isSelectedConfigModule(moduleId, selectedModules);
                    if (!wasSelected) return { shortLabel: 'EXCLUDED', color: 'muted' as const, excluded: true };
                    const status = getPhaseAwareStatusForEvent({ statusKey: event.statusKey || 'present', phase: 'apply', reason: event.reason });
                    return { shortLabel: status.shortLabel, color: status.color, needsAction: status.needsAction, excluded: false };
                  };
                  // A failure (docs/ux-principles.md, "UX Failure States") and
                  // an outcome the status map marks as needing the person
                  // (MANUAL) lead the list with their reason, outside the
                  // scroll box. Each row shows once, so every chip still
                  // equals the rows its click shows.
                  const needsAttention = (event: AppEvent) => {
                    const status = applyRowStatus(event);
                    return status.color === 'error' || status.needsAction === true;
                  };
                  const attentionEvents = allApplyEvents.filter(needsAttention);
                  const listEvents = allApplyEvents.filter((event) => !needsAttention(event));
                  const applyWingetEvents = listEvents.filter(e => !isConfigOnlyApp(e, applySynthesizedAppIds));
                  const applyConfigOnlyEvents = listEvents.filter(e => isConfigOnlyApp(e, applySynthesizedAppIds));
                  const showApplyConfigOnlySection = applyConfigOnlyEvents.length > 0 && (activeFilters.size === 0 || activeFilters.has('settings'));
                  // Restore rows for settings that belong to no app list under
                  // their own heading, after the app rows.
                  const isNonAppSettingsRow = (event: AppEvent) =>
                    event.kind === 'restore' && !!event.settingsKind && event.settingsKind !== 'app';
                  const renderApplyRow = (
                    event: AppEvent,
                    i: number,
                    options: { underGroupHeading?: boolean; wrap?: boolean } = {},
                  ) => {
                    const { shortLabel, color, excluded } = applyRowStatus(event);
                    // Under a group heading the engine's item label names the
                    // setting on its own; elsewhere the name keeps the module.
                    const primary = (options.underGroupHeading && event.label)
                      || event.name
                      || formatAppIdentity(event.app);
                    return (
                      <div key={`${event.app}-${i}`} className="flex items-baseline gap-2 text-xs pt-0.5" title={event.title}>
                        <span className={`w-24 flex-shrink-0 text-right font-medium ${getColorClasses(color).text}`}>{shortLabel}</span>
                        <span className={`min-w-0 ${options.wrap ? 'break-words' : 'truncate'} ${excluded ? 'text-muted-foreground' : ''}`}>
                          {primary}
                          {event.secondary && (
                            <span className="text-muted-foreground"> · {event.secondary}</span>
                          )}
                        </span>
                      </div>
                    );
                  };
                  const showListBox = applyWingetEvents.length > 0 || showApplyConfigOnlySection;
                  // The app counts describe installs that a rollback has just removed.
                  const appCounts = runUndone
                    ? { total: 0, installed: 0, present: 0, skipped: 0, failed: 0, unknown: 0 }
                    : applyDisplayAppCounts;
                  return (
                  <div className="mt-3 border-t pt-3">
                    <div className="flex flex-wrap items-center gap-1.5 mb-2">
                      {appCounts.total > 0 && (
                        <FilterChip
                          onClick={clearFilters}
                          pressed={activeFilters.size === 0}
                          dimmed={activeFilters.size > 0}
                          className={`${getColorClasses('detected').bg} ${getColorClasses('detected').text}`}
                        >
                          {appCounts.total} {appCounts.total === 1 ? 'app' : 'apps'}
                        </FilterChip>
                      )}
                      {appCounts.installed > 0 && (() => {
                        // A preview's rows are still `to_install`; filter and word them so.
                        const installedKey = applyResult.dryRun ? 'to_install' : 'installed';
                        const installedColor = getColorClasses(applyResult.dryRun ? 'action' : 'success');
                        return (
                          <FilterChip
                            onClick={() => toggleFilter(installedKey)}
                            pressed={activeFilters.has(installedKey)}
                            dimmed={activeFilters.size > 0 && !activeFilters.has(installedKey)}
                            className={`${installedColor.bg} ${installedColor.text}`}
                          >
                            {appCounts.installed} {applyResult.dryRun ? 'to install' : 'installed'}
                          </FilterChip>
                        );
                      })()}
                      {appCounts.present > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('present')}
                          pressed={activeFilters.has('present')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('present')}
                          className={chipColorClasses(getPhaseAwareStatus('present', 'apply').color)}
                        >
                          {appCounts.present} present
                        </FilterChip>
                      )}
                      {appCounts.skipped > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('skipped')}
                          pressed={activeFilters.has('skipped')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('skipped')}
                          className={`${getColorClasses('warn').bg} ${getColorClasses('warn').text}`}
                        >
                          {appCounts.skipped} skipped
                        </FilterChip>
                      )}
                      {appCounts.failed > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('failed')}
                          pressed={activeFilters.has('failed')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('failed')}
                          className={`${getColorClasses('error').bg} ${getColorClasses('error').text}`}
                        >
                          {appCounts.failed} failed
                        </FilterChip>
                      )}
                      {appCounts.unknown > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('unknown')}
                          pressed={activeFilters.has('unknown')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('unknown')}
                          className={chipColorClasses('warn')}
                        >
                          {appCounts.unknown} unknown
                        </FilterChip>
                      )}
                      {applySettingsTotal > 0 && (
                        applySettingsProcessed > 0 ? (
                          <FilterChip
                            onClick={() => toggleFilter('settings')}
                            pressed={activeFilters.has('settings')}
                            dimmed={activeFilters.size > 0 && !activeFilters.has('settings')}
                            className={applySettingsFailed > 0 ? `${getColorClasses('warn').bg} ${getColorClasses('warn').text}` : `${getColorClasses('success').bg} ${getColorClasses('success').text}`}
                          >
                            {applySettingsFailed > 0
                              ? `${applySettingsProcessed} ${applySettingsProcessed === 1 ? 'setting' : 'settings'} (${applySettingsFailed} failed)`
                              : applyRestoreCounts.restored === applySettingsProcessed
                              ? `${applySettingsProcessed} ${applySettingsProcessed === 1 ? 'setting' : 'settings'} ${getRestoreUiStatus('restored', { preview: applyResult.dryRun }).countLabel}`
                              : `${applySettingsProcessed} ${applySettingsProcessed === 1 ? 'setting' : 'settings'}`
                            }
                          </FilterChip>
                        ) : (
                          <FilterChip
                            onClick={() => toggleFilter('settings')}
                            pressed={activeFilters.has('settings')}
                            dimmed={activeFilters.size > 0 && !activeFilters.has('settings')}
                            className={`${getColorClasses('success').bg} ${getColorClasses('success').text}`}
                          >
                            {applySettingsTotal} {applySettingsTotal === 1 ? 'setting' : 'settings'}
                          </FilterChip>
                        )
                      )}
                      {applyAppsOnlyCount > 0 && applySettingsTotal > 0 && (
                        <FilterChip
                          onClick={() => toggleFilter('apps_only')}
                          pressed={activeFilters.has('apps_only')}
                          dimmed={activeFilters.size > 0 && !activeFilters.has('apps_only')}
                          className={`${getColorClasses('detected').bg} ${getColorClasses('detected').text}`}
                        >
                          {applyAppsOnlyCount} without settings
                        </FilterChip>
                      )}
                    </div>
                    {attentionEvents.length > 0 && (
                      <div
                        role="group"
                        aria-label="Needs attention"
                        className={`-mx-2 mb-2 space-y-1 rounded-md border px-2 py-1.5 ${getColorClasses('error').border}`}
                        data-testid="results-needs-attention"
                      >
                        <p className="text-[10px] font-medium text-muted-foreground">Needs attention</p>
                        {attentionEvents.map((event, i) => renderApplyRow(event, i, { wrap: true }))}
                      </div>
                    )}
                    {showListBox && (
                    <div className="space-y-1 max-h-64 overflow-y-auto">
                      {applyWingetEvents.filter((event) => !isNonAppSettingsRow(event)).map((event, i) => renderApplyRow(event, i))}
                      {/* Config-only apps (detected via settings, not winget) */}
                      {showApplyConfigOnlySection && (
                        <>
                          <div className="border-t mt-2 pt-2">
                            <p className="text-[10px] font-medium text-muted-foreground mb-1">Settings only</p>
                          </div>
                          {applyConfigOnlyEvents.map((event, i) => renderApplyRow(event, i))}
                        </>
                      )}
                      {NON_APP_SETTINGS_KINDS.map((kind) => {
                        const rows = applyWingetEvents.filter((event) =>
                          isNonAppSettingsRow(event) && event.settingsKind === kind);
                        if (rows.length === 0) return null;
                        return (
                          <div
                            key={kind}
                            role="group"
                            aria-label={SETTINGS_GROUP_COPY[kind].heading}
                            className="space-y-1"
                            data-testid={`restore-group-${kind}`}
                          >
                            <div className="border-t mt-2 pt-2">
                              <p className="text-[10px] font-medium text-muted-foreground mb-1">
                                {SETTINGS_GROUP_COPY[kind].heading}
                              </p>
                            </div>
                            {rows.map((event, i) => renderApplyRow(event, i, { underGroupHeading: true }))}
                          </div>
                        );
                      })}
                    </div>
                    )}
                  </div>
                  );
                })()}

                {!applyResult.dryRun && !!applyResult.stateRunId && selectedProfile && (
                  <SetupRunControls
                    key={applyResult.stateRunId}
                    onVerify={onVerifyRun ? () => onVerifyRun(selectedProfile, previewResult?.destinationChoicesPath, applyResult.onlyAppIds, applyResult.restoredModules) : undefined}
                    onRollback={onRollbackRun ? dryRun => onRollbackRun(applyResult.stateRunId!, dryRun) : undefined}
                    onUndone={() => setUndoneRunId(applyResult.stateRunId ?? null)}
                    actions={applyResult.actions}
                    settings={applyResult.settings}
                    undoneAbove={runUndone}
                    leftover={undoLeftover}
                  />
                )}
                <div className="flex items-center gap-3 mt-6">
                  <Button variant="ghost" disabled={isRunning} onClick={handleBackToProfiles}>
                    Back to profiles
                  </Button>
                  {onUndoDryRun && !applyResult.dryRun && restoreIntent === 'apps-and-settings' && (applyRestoreCounts.restored > 0 || Object.keys(applyProfileConfigMap).length > 0) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleStartUndo}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      Undo settings
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Undo: Checking for changes */}
        {phase === 'undo-checking' && (
          <motion.div
            key="undo-checking"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className="border-l-2 border-l-amber-500/50">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 text-amber-500 animate-spin" />
                  <div>
                    <p className="text-sm font-medium">Checking for recent changes...</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Looking for settings changes from your last setup
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Undo: the newest setup run's apps and settings, previewed by its rollback */}
        {phase === 'undo-rollback' && undoRollbackPreview && (
          <motion.div
            key="undo-rollback"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className="border-l-2 border-l-amber-500/50">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3">
                  <RotateCcw className="h-5 w-5 text-amber-500" />
                  <div>
                    <p className="text-sm font-medium">Undo your last setup</p>
                  </div>
                </div>
                <SetupRunControls
                  initialRollback={undoRollbackPreview}
                  onRollback={dryRun => onRollbackRun!(undefined, dryRun)}
                  actions={applyResult?.actions}
                  earlierActions={appliedActions}
                  leftover={undoLeftover}
                  settings={applyResult?.settings}
                />
                <div className="mt-6">
                  <Button variant="ghost" onClick={handleBackToProfiles}>
                    Back to profiles
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Undo: Nothing to undo */}
        {phase === 'undo-empty' && (
          <motion.div
            key="undo-empty"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className="border-l-2 border-l-muted-foreground/30">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  <Info className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <p className="text-sm font-medium">Nothing to undo</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      No recent setup changes found. Undo only works after a setup that changed your settings.
                    </p>
                  </div>
                </div>
                {undoDryRunData && <UndoStays data={undoDryRunData} />}
                <Button variant="ghost" onClick={handleBackToProfiles}>
                  Back to profiles
                </Button>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Undo: Confirm */}
        {phase === 'undo-confirm' && undoDryRunData && (() => {
          const actionableItems = undoDryRunData.results.filter(
            (r) => r.status !== 'skip' && r.status !== 'skipped' && !staysAsItIs(r),
          );
          const actionableCount = actionableItems.length;
          const changesSomething = actionableCount > 0 || undoDryRunData.revertCount > 0;
          // The engine undoes the newest open setup. Only a revert closes it, also when it changes nothing.
          const canSkip = !changesSomething && !!undoDryRunData.revertedRestoreRunId;
          return (
          <motion.div
            key="undo-confirm"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className={`border-l-2 ${changesSomething ? 'border-l-amber-500/50' : 'border-l-muted-foreground/30'}`}>
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  <RotateCcw className={`h-5 w-5 ${changesSomething ? 'text-amber-500' : 'text-muted-foreground'}`} />
                  <div>
                    <p className="text-sm font-medium">{changesSomething ? 'Undo settings changes' : 'This undo changes nothing.'}</p>
                    {canSkip && (
                      <p className="text-xs text-muted-foreground mt-0.5">Skip it to reach the setup before it.</p>
                    )}
                    {changesSomething && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {actionableCount} {actionableCount === 1 ? 'setting' : 'settings'} will be restored to how they were before your last setup
                      </p>
                    )}
                  </div>
                </div>

                {actionableCount > 0 && (
                  <div className="space-y-1 mb-4 max-h-48 overflow-y-auto">
                    {actionableItems.map((item, idx) => (
                      <div
                        key={`${item.id}-${idx}`}
                        className="flex items-center gap-2 text-xs pt-0.5"
                      >
                        <span className="text-muted-foreground">&middot;</span>
                        <span className="truncate font-medium">
                          {item.targetPath.split(/[\\/]/).pop() || item.targetPath}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <UndoStays data={undoDryRunData} />

                {changesSomething && (
                  <p className="text-xs text-amber-500 mb-4">
                    Undo backs up the current files first, then replaces them.
                  </p>
                )}

                <DetailsDisclosure title="Details">
                  <div className="space-y-1 text-xs text-muted-foreground">
                    {actionableItems.map((item, idx) => (
                      <div key={`path-${idx}`} className="font-mono truncate" title={item.targetPath}>
                        {item.targetPath}
                      </div>
                    ))}
                    <div className="pt-1">
                      Restore run: <span className="font-mono">{undoDryRunData.revertedRestoreRunId}</span>
                    </div>
                    {undoDryRunData.backupLocation && (
                      <div>Backup to: <span className="font-mono truncate">{undoDryRunData.backupLocation}</span></div>
                    )}
                  </div>
                </DetailsDisclosure>

                <div className="flex items-center gap-3 mt-6">
                  {changesSomething && (
                    <Button
                      onClick={handleExecuteUndo}
                      className="bg-amber-600 hover:bg-amber-700 text-white"
                    >
                      Undo
                    </Button>
                  )}
                  {canSkip && (
                    <Button variant="secondary" onClick={handleExecuteUndo}>
                      Skip this setup
                    </Button>
                  )}
                  <Button variant="ghost" onClick={handleBackToProfiles}>
                    {changesSomething ? 'Cancel' : 'Back to profiles'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
          );
        })()}

        {/* Undo: Running */}
        {phase === 'undo-running' && (
          <motion.div
            key="undo-running"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className="border-l-2 border-l-amber-500/50">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 text-amber-500 animate-spin" />
                  <div>
                    <p className="text-sm font-medium">Undoing changes...</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Putting your settings back how they were
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Undo: Done */}
        {phase === 'undo-done' && undoExecuteData && (
          <motion.div
            key="undo-done"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className={`border-l-2 ${undoExecuteData.revertCount > 0 ? 'border-l-green-500/50' : 'border-l-muted-foreground/30'}`}>
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  {undoExecuteData.revertCount > 0
                    ? <CheckCircle2 className="h-5 w-5 text-green-500" />
                    : <Info className="h-5 w-5 text-muted-foreground" />}
                  <div>
                    <p className="text-sm font-medium">{undoExecuteData.revertCount > 0 ? 'Changes undone' : 'Nothing was undone'}</p>
                    {skippedSetup && (
                      <p className="text-xs text-muted-foreground mt-0.5">This setup is skipped.</p>
                    )}
                    {(undoExecuteData.revertCount > 0 || undoExecuteData.skipCount > 0) && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {[
                          ...(undoExecuteData.revertCount > 0
                            ? [`${undoExecuteData.revertCount} ${undoExecuteData.revertCount === 1 ? 'setting' : 'settings'} restored successfully`]
                            : []),
                          ...(undoExecuteData.skipCount > 0 ? [`${undoExecuteData.skipCount} skipped`] : []),
                        ].join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                <UndoStays data={undoExecuteData} />
                {undoExecuteData.backupLocation && (
                  <p className="text-xs text-muted-foreground mb-4 break-all">
                    The files it replaced were backed up to: <span className="font-mono">{undoExecuteData.backupLocation}</span>
                  </p>
                )}
                <div className="flex items-center gap-3">
                  <Button onClick={handleBackToProfiles}>
                    Done
                  </Button>
                  {skippedSetup && (
                    <Button variant="secondary" onClick={handleStartUndo}>
                      Look at the undo before it
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Undo: Error */}
        {phase === 'undo-error' && (
          <motion.div
            key="undo-error"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className={`border-l-2 ${undoExecuteData ? 'border-l-amber-500/50' : 'border-l-red-500/50'}`}>
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  <XCircle className={`h-5 w-5 ${undoExecuteData ? 'text-amber-500' : 'text-red-500'}`} />
                  <div>
                    <p className="text-sm font-medium">
                      {undoRefusalCopy?.title ?? (undoExecuteData ? 'Completed with errors' : 'Something went wrong')}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {undoError}
                    </p>
                    {undoRefusalCopy?.nextStep && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {undoRefusalCopy.nextStep}
                      </p>
                    )}
                  </div>
                </div>
                {undoErrorBackup && (
                  <div className="mb-4 break-all text-xs">
                    Replaced files were backed up to: <span className="font-mono">{undoErrorBackup}</span>
                  </div>
                )}
                {undoExecuteData && <UndoStays data={undoExecuteData} />}
                {undoExecuteData && (
                  <div className="space-y-1 mb-4 text-xs">
                    {undoExecuteData.revertCount > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-green-500 font-medium">Undone</span>
                        <span>{undoExecuteData.revertCount}</span>
                      </div>
                    )}
                    {undoExecuteData.failCount > 0 && (
                      <div className="flex items-center gap-2">
                        <span className="text-red-500 font-medium">Failed</span>
                        <span>{undoExecuteData.failCount}</span>
                      </div>
                    )}
                    {undoExecuteData.backupLocation && (
                      <div className="break-all">
                        Replaced files were backed up to: <span className="font-mono">{undoExecuteData.backupLocation}</span>
                      </div>
                    )}
                  </div>
                )}
                <div className="flex items-center gap-3">
                  {undoRefusalCopy?.offerUndo && (
                    <Button
                      onClick={handleExecuteUndo}
                      className="bg-amber-600 hover:bg-amber-700 text-white"
                    >
                      Undo
                    </Button>
                  )}
                  <Button variant="ghost" onClick={handleBackToProfiles}>
                    Back to profiles
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Error state */}
        {phase === 'error' && (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className="border-l-2 border-l-red-500/50">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  <XCircle className="h-5 w-5 text-red-500" />
                  <div>
                    <p className="text-sm font-medium">Something went wrong</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {errorMessage}
                    </p>
                    {errorRemediation !== null && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {errorRemediation}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  {selectedProfile && restoreIntent === 'apps-and-settings' && (
                    <>
                      {previewResult === null && (
                        <Button onClick={() => void handlePreview(selectedProfile, 'apps-and-settings')}>
                          Retry settings preview
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setRestoreIntent('apps-only');
                          setSelectedModules([]);
                          setRestoreTargets([]);
                          void handlePreview(selectedProfile, 'apps-only');
                        }}
                      >
                        Continue with apps only
                      </Button>
                    </>
                  )}
                  <Button variant="secondary" onClick={handleBackToProfiles}>
                    Back to profiles
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      <ProfileContentsModal
        open={inspectedProfile !== null}
        onOpenChange={(open) => {
          if (!open) setInspectedProfile(null);
        }}
        profilePath={inspectedProfile?.path ?? ''}
        profileDisplayName={
          inspectedProfile ? inspectedProfile.displayName || inspectedProfile.name : ''
        }
        profileInspectionSupported={profileInspectionSupported}
        onInspectProfile={onInspectProfile}
        onReadPackages={onReadProfilePackages}
      />
    </motion.div>
  );
}
