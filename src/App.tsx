import { SettingsScreen } from './components/app/settings/settings-screen';
import { HostOsContext, hostOsFromCapabilities, isUnixHost } from './lib/host-os';
import { useCallback, useEffect, useState, useRef, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  EndstateEnvelope,
  EndstateCapabilitiesData,
  EndstateVerifyData,
  EndstateReportData,
  EndstateApplyData,
  EndstateCaptureData,
  EndstateRevertData,
  EndstateGenerationsData,
  EndstateRollbackData,
  type RestoreResult,
  type RestoreModuleRef,
  type ApplyRestoreOptions,
  type ApplyAction,
} from './types';
import { AppSettings, loadCloudInvitationConsumption, loadSettings, resetAppSettings, saveCloudInvitationConsumption, saveSettings, loadSettingsWithProfileMigration } from './settings';
import { loadDraft, clearDraft } from './lib/draft-store';
import { resolveDraftContent } from './lib/draft-content-resolver';
import { isConfigOnlyApp } from './lib/app-event-kind';
import { NAME_IN_USE } from './lib/save-failure';
import { askAboutSaves, discoverProfiles, describeSkippedProfiles, describeUnreadableProfilesFolder, forgetSaveFileAnswers, validateProfile, writtenAt, DiscoveredProfile } from './file-discovery';
import { findImportedProfile, profilePathKey } from './lib/profile-import';
import { isOneOf } from './lib/same-file';
import { createNativeProfileDropHandler, createProfileImportCoordinator } from './lib/native-profile-drop';
import { createOpenedFilesHandler, OPENED_FILES_EVENT } from './lib/opened-profile-files';
import { backendErrorMessage, friendlyImportError, savesElsewhereMessage, unsupportedProfileFilesMessage } from './lib/import-errors';
import { oneLine, plainName, quotedName } from './lib/setup-text';
import { importProfile, importedFileName, type ImportSource } from './lib/dropped-profile-import';
import { saveFileEngine } from './lib/save-file-engine';
import { StreamEvent } from './streaming-runner';
import { runEngineStreaming } from './lib/engine';
import { fileIsSaved, useComputerState, whileWorkChanges } from './lib/computer-state';
import { LogBuffer } from './log-buffer';
import { StreamingLineBuffer, reconcileLiveActivity, itemEventToAppEvent, getPhaseAwareStatusForEvent, buildExcludeFlagValue, formatRestoreCounts, isUnknownApplyOutcome, type AppEvent, type UiPhase } from './lib/apply-utils';
import { HOME_MANAGER_CONFIGURATION, settleHomeManager } from './lib/home-manager-item';
import { restoreEventToAppEvent, artifactEventToAppEvent, countRestoreOutcomes, type RestoreRowContext } from './lib/restore-activity';
import { engineSupportsCommandFlag, manifestEntriesWord, saveBlock, undoPreviewBlock } from './lib/apply-capabilities';
import { makeCapture, readCapture } from './lib/captures';
import { liesOnOwnDisk, refuseOwnFolder } from './lib/own-disk';
import { canLock, failureOf, isLockedFile, lockedAmong, LockedSaveFailed, lockSave, lockSaveOver } from './lib/locked-save';
import { readableBeside } from './lib/saves-beside';
import { cleanOpenedSaves, folderOfCopy, keepForSetup, leaveOpenedSave, leaveUnstarted, lockedFileOf, lockedFileOfRemoved, openedFolderOf, removeReadableCopy, useReadableCopies, whileOpenedSaveRuns } from './lib/opened-saves';
import { useLockedOpening } from './lib/use-locked-save';
import { savedDestinationChoices, supportsDestinationChoices } from './lib/destination-choices';
import { joinLocalPath } from './lib/local-path';
import {
  isConfigMigrationEvent,
  isConfigResolutionEvent,
  isInstalledAppEvent,
  isItemEvent,
  isArtifactEvent,
  isPhaseEvent,
  isProgressEvent,
  isRestoreItemEvent,
  isWaitingEvent,
  type CaptureStage,
  type ConfigProgressEvent,
  type EnginePhase,
  type StreamingEvent,
} from './lib/streaming-events';
import { waitOf } from './lib/ask-engine';
import { forgetPrograms, noteProgram } from './lib/known-apps';
import { waitingLine } from './lib/manage-model';
import { answerOf } from './lib/setup-look';
import { additionArgs, scopeArgs } from './lib/setup-scope';
import { pushBounded } from './lib/bounded-list';
import { EngineEnvelopeError } from './lib/engine-envelope-error';
import { loadLastRunForCommand, migrateLegacyLastRun, type LastRunData } from './lib/last-run';
import { loadLifecycleState, recordLifecycleEvent, formatRelativeTime, type LifecycleState, type LifecycleEvent } from './lib/lifecycle-state';
import type { SettingsFolderActions } from './components/app/setup/setup-stays';
import { CAN_BE_ONLY_COPY, LOOKS_FOR_ONLY_COPY, lookForOnlyCopy, onlyCopyText, type ExtractSettingsData } from './lib/settings-folder';
import { IntentLanding, NativeProfileDropFeedback, SaveFlow, SetupFlow, type OpenWork, type SetupPreviewOptions } from './components/app/intent';
import type { CaptureResult } from './components/app/intent/save-flow';
import { FlowBar, SettingsButton } from './components/app/board/flow-bar';
import { folderOfSaves, onThisDisk } from './lib/save-name';
import { ManageScreen } from './components/app/manage';
import { loadLastUpdateCheck, saveLastUpdateCheck } from './lib/last-update-check';
import { engineHasCommand, engineTakes } from './lib/manage-capabilities';
import { useSaveNote } from './lib/use-saves';
import type { SaveSwitch } from './components/app/manage/daily-panel';
import { scheduleNotices } from './lib/schedule-notices';
import { getProfilesDirectory, ensureDirectory, isTauriRuntime, openExternal, openFolder, invoke, listen } from './lib/tauri-bridge';
import { runEndstateOnce, getErrorMessage, buildEngineCommand } from './lib/engine-exec';
import { inspectProfileContents } from './lib/profile-contents';
import { moduleNamesOf, needsModuleNames } from './lib/setup-settings';
import { checkApplyActions, checkPreview, readSetupPlan, setupPlanOf } from './lib/restore-entries';
import { readProfilePackages } from './lib/profile-packages';
import { isEmptyCapture, shouldDeleteCaptureArtifact } from './lib/capture-artifact-lifecycle';
import { saveNewProfile, deleteProfileFiles, profilePathTaken } from './lib/profile-metadata';
import { loadRunSummaries, runCountLabel, runKindLabel, createRunBundle, generateRunId, writeSummary, writeLog, generateDiagnosticsText, writeDiagnostics, RunSummaryKeeper, type SavedRuns } from './lib/run-artifacts';
import { FactLine } from './components/app/board/fact-line';
import { GoButton, SideButton } from './components/app/board/parts';
import { Question } from './components/app/board/question';
import { AppShell } from './components/layout/app-shell';
import { CommandPalette } from './components/layout/command-palette';
import { PageHeader } from './components/app/page-header';
import { LogViewerModal } from './components/app/log-viewer-modal';
import { closeEarlierToasts, ToastProvider, useToast } from './components/ui/toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './components/ui/card';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from './components/ui/dialog';
import { Loader2, Copy, ChevronRight, FolderOpen, FileText, CheckCircle2, HardDrive, Download, type LucideIcon } from 'lucide-react';
import { cn } from './lib/utils';
import { useMicroFeedback } from './lib/micro-feedback';
import { InlineFeedbackPopover } from './components/ui/inline-feedback-popover';
import { CopyButton } from './components/app/copy-button';
import { copyText } from './lib/clipboard';
import { OwnUpdateFoot } from './components/app/own-update-foot';
import { UpdatePrompt } from './components/UpdatePrompt';
import { useOwnUpdate } from './lib/own-update';
import { LeaveGuard } from './components/leave-guard';
import { isPageHeld } from './lib/page-hold';
import { RecoveryKeyDialog } from './components/app/auth/recovery-key-dialog';
import { filesWithKey } from './components/app/auth/key-file';
import { AuthPane } from './components/app/auth/auth-pane';
import {
  INITIAL_AUTH_SESSION_TRUTH,
  authRequired,
  authSucceeded,
  claimSessionSignedIn,
  hostedBackupSessionView,
  markBackupStatusSignedOut,
  reconcileAuthStatus,
  sessionSignedOut,
  shouldShowSessionCheckModal,
} from './components/app/auth/auth-session-truth';
import { useClaimOnboarding } from './components/app/auth/use-claim-onboarding';
import { ClaimSessionCheckDialog } from './components/app/auth/claim-session-check-dialog';
import { HostedBackupSessionCheck } from './components/app/auth/hosted-backup-session-check';
import {
  BackupStatusSequencer,
  type BackupStatusRequestRole,
} from './components/app/auth/backup-status-sequencer';
import { BackupPane } from './components/app/backup/backup-pane';
import { usePrePushGuard } from './components/app/backup/use-pre-push-guard';
import { RestoreWizard } from './components/app/backup/restore-wizard';
import { ReauthDialog } from './components/app/backup/reauth-dialog';
import { AutoBackupConsent } from './components/app/backup/auto-backup-consent';
import { runAutoBackup } from './lib/auto-backup';
import { autoBackupAvailable, endstateCloudAvailable, engineSupportsIfChanged, engineSupportsRename, hasManagedCloudAccountEvidence, normalizeIssuerUrl } from './lib/backup-capabilities';
import {
  scheduleEnable,
  scheduleSetSaveChanges,
  scheduleDisable,
  scheduleStatus,
  scheduleDiscardUpload,
  engineSupportsSchedule,
  engineSupportsScheduleAutoPush,
  engineSupportsScheduleBackupId,
  engineSupportsScheduleBundleManifest,
  driftStateFromStatus,
  resolveScheduleBaselinePath,
  scheduleBaselineSupported,
  scheduleRegistrationBlock,
  type ScheduleRegistrationBlock,
  ScheduleCommandError,
  scheduleErrorText,
  ScheduleStatusSequencer,
} from './lib/schedule-bridge';
import {
  BUNDLE_DIALOG_EXTENSIONS,
  DEFAULT_BUNDLE_EXTENSION,
  PROFILE_DIALOG_EXTENSIONS,
  isBundlePath,
} from './lib/profile-extensions';
import { backupDelete, backupStatus, backupList, backupPull, backupPush, backupLogout, BackupCommandError } from './lib/backup-bridge';
import { friendlyBackupError } from './lib/backup-errors';
import { cloudSaveFolder, isBelow, leftOutText } from './lib/cloud-save';
import { useBackupNameIndex } from './components/app/backup/use-backup-name-index';
import { profileKeyFor } from './lib/profile-key';
import { cutOffNotice } from './lib/setup-history-words';
import { isSetupSeen, noteSetupSeen } from './lib/cut-off';
import { canOpenAgain, keepSetupsOf, loadSetupRuns, noteUndone, readCutOff, readSetups, setupRecord, mayUseHomeManager, SetupHistoryContext, withApps, type SetupDone, type SetupHistory } from './lib/setups-done';
import type { SetupUndo } from './lib/undo-result';
import { joinAppActions, joinAppEvents, rowFinder, warningsApart } from './lib/join-apps';
import { linkAfterRestore, resolveCloudEntriesByKey, buildProfilePushArgs, pruneProfileBackupIds } from './lib/cloud-hosting';
import { PushProgressDialog } from './components/app/backup/push-progress-dialog';
import { isBackupChunkEvent } from './lib/streaming-events';
import { hasRecordedFirstPush, hasSeenFirstPushFor, markFirstPushFor } from './lib/first-push-flag';
import type { AdditionRow, BackupListItem, BackupStatusData, ScheduleStatusData } from './types';
import { ownEntry } from '@/lib/own-entry';
import { Page, ScreenBoundary } from '@/components/app/screen-boundary';

type AppStatus = 'loading' | 'ready' | 'error';
type PageType = 'landing' | 'save' | 'setup' | 'manage' | 'report' | 'settings' | 'auth' | 'backup';

const MAX_LIVE_CONFIG_EVENTS = 2000;
const PROFILE_IMPORT_BUSY_MESSAGE = 'Finish what is running before you open another save.';
const PROFILE_IMPORT_NAVIGATION_MESSAGE = 'Wait until this save is open before you leave this page.';

interface AppState {
  status: AppStatus;
  errorMessage: string | null;
  errorStderr: string | null;
  errorCommand: string | null;
  capabilities: EndstateEnvelope<EndstateCapabilitiesData> | null;
  report: EndstateEnvelope<EndstateReportData> | null;
  verify: EndstateEnvelope<EndstateVerifyData> | null;
}

function AppContent() {
  const { showToast } = useToast();
  const [settings, setSettings] = useState<AppSettings>(loadSettings());
  const settingsRef = useRef(settings);
  const [cloudInvitationConsumption, setCloudInvitationConsumption] = useState(
    loadCloudInvitationConsumption,
  );
  const cloudInvitationConsumptionRef = useRef(cloudInvitationConsumption);
  const [currentPage, setPage] = useState<PageType>('landing');
  const setCurrentPage = useCallback((page: PageType) => { if (!isPageHeld()) setPage(page); }, []);
  // A message is about the page where it came.
  useEffect(closeEarlierToasts, [currentPage]);
  /** What the engine says of the last save by hand. The page of that save shows it. */
  const { note: saveNote, begin: noteNewSave } = useSaveNote();
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  /** Where Back leads from a page that belongs to no flow, the nearest last. */
  const [wayBack, setWayBack] = useState<PageType[]>([]);
  const [activeFlowPage, setActiveFlowPage] = useState<'save' | 'setup' | null>(null);
  const [flowHasWork, setFlowHasWork] = useState<Record<'save' | 'setup', boolean>>({ save: false, setup: false });
  const [saveFlowCompleted, setSaveFlowCompleted] = useState(false);
  /** The folder that Save writes to, as last read. */
  const [saveFolder, setSaveFolder] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void getProfilesDirectory(settings.storageDestination).catch(() => null).then((folder) => { if (current) setSaveFolder(folder); });
    return () => { current = false; };
  }, [settings.storageDestination, currentPage]);
  /** Of which setting for that folder the app knows that it lies on the own disk. Unknown until the system has answered. */
  const [onOwnDisk, setOnOwnDisk] = useState<{ destination: AppSettings['storageDestination'] } | null>(null);
  useEffect(() => {
    let current = true;
    const destination = settings.storageDestination;
    setOnOwnDisk(null);
    void getProfilesDirectory(destination).then(liesOnOwnDisk).catch(() => false).then((is) => { if (current && is) setOnOwnDisk({ destination }); });
    return () => { current = false; };
  }, [settings.storageDestination, currentPage]);
  const [setupFlowResetKey, setSetupFlowResetKey] = useState(0);
  const [isProfileImporting, setIsProfileImportingState] = useState(false);
  /** Why the files that the person just gave were not taken, a sentence for each. */
  const [refusedFiles, setRefusedFiles] = useState<readonly string[]>([]);
  /** What Endstate says of the files that it just added, a text for each. */
  const [addedFiles, setAddedFiles] = useState<readonly string[]>([]);
  const saysRefused = useRef(false);
  const forgetFiles = useCallback(() => {
    for (const set of [setRefusedFiles, setAddedFiles]) set((all) => (all.length > 0 ? [] : all));
  }, []);
  useEffect(() => { if (currentPage !== 'setup') forgetFiles(); }, [currentPage, forgetFiles]);
  const isProfileImportingRef = useRef(isProfileImporting);
  isProfileImportingRef.current = isProfileImporting;
  const setIsProfileImporting = (importing: boolean) => {
    isProfileImportingRef.current = importing;
    setIsProfileImportingState(importing);
  };
  const blockProfileImportNavigation = () => {
    if (!isProfileImportingRef.current) return false;
    showToast(PROFILE_IMPORT_NAVIGATION_MESSAGE, 'info');
    return true;
  };
  // The number of the last look for updates, for the start screen, and whether the person comes back from Manage.
  const [lastUpdateCheck, setLastUpdateCheck] = useState(loadLastUpdateCheck);
  const [updatingApps, setUpdatingApps] = useState(0);
  const [restartLine, setRestartLine] = useState<string | null>(null);
  const ownUpdate = useOwnUpdate();
  const [cameFromManage, setCameFromManage] = useState(false);
  /** Shows the page, and remembers the way back from a page that belongs to no flow. */
  const turnTo = (page: PageType) => {
    if (isPageHeld()) return;
    const isAside = (one: PageType) => !['landing', 'save', 'setup', 'manage'].includes(one);
    // The form for signing in is done when the person leaves it, so nothing leads back to it.
    setWayBack((way) => (!isAside(page) ? [] : way.includes(page) ? way.slice(0, way.indexOf(page)) : currentPage === page || currentPage === 'auth' ? way : [...way, currentPage]));
    setHistoryOpen(false);
    setCurrentPage(page);
  };
  const handleNavigate = async (page: PageType) => {
    if (page !== 'setup' && blockProfileImportNavigation()) return;
    setCameFromManage(page === 'landing' && currentPage === 'manage');
    if (page === 'save' || page === 'setup') {
      setActiveFlowPage(page);
    }
    turnTo(page);
  };
  const [historyOpen, setHistoryOpen] = useState(false);
  const [saveAsked, setSaveAsked] = useState(0);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [profiles, setProfiles] = useState<DiscoveredProfile[]>([]);
  // Why the last profile scan could not read the folder, or null when it could.
  const [profilesReadError, setProfilesReadError] = useState<string | null>(null);
  const [profilesFolderMissing, setProfilesFolderMissing] = useState(false);
  const [profilesDirectory, setProfilesDirectory] = useState('');
  const [recentlyImportedProfile, setRecentlyImportedProfile] = useState<DiscoveredProfile | null>(null);
  const [nativeDragAccepted, setNativeDragAccepted] = useState(false);
  const profileImportCoordinatorRef = useRef(createProfileImportCoordinator());
  const [selectedProfile, setSelectedProfile] = useState('');
  const [selectedProfilePath, setSelectedProfilePath] = useState('');
  
  const [state, setState] = useState<AppState>({
    status: 'loading',
    errorMessage: null,
    errorStderr: null,
    errorCommand: null,
    capabilities: null,
    report: null,
    verify: null,
  });
  // What the engine can do is known once its first answers are in, or once it is known that it gave none. A save file
  // waits for that: the app does not read one, and gives none to an engine that cannot.
  const stateRef = useRef(state);
  const engineWaitersRef = useRef<Array<() => void>>([]);
  useEffect(() => {
    stateRef.current = state;
    if (state.status !== 'loading') engineWaitersRef.current.splice(0).forEach((go) => go());
  }, [state]);
  const saveFiles = async () => {
    if (stateRef.current.status === 'loading') await new Promise<void>((resolve) => engineWaitersRef.current.push(resolve));
    return saveFileEngine(settingsRef.current, stateRef.current.capabilities?.data);
  };

  const [isRunning, setIsRunningState] = useState(false);
  const isRunningRef = useRef(isRunning);
  isRunningRef.current = isRunning;
  /** What the run waits for: another run of Endstate comes first. */
  const [waitsFor, setWaitsFor] = useState<string | null>(null);
  /** The event after the one that says it waits ends the wait. */
  const followWait = (event: StreamingEvent) =>
    setWaitsFor(isWaitingEvent(event) && event.for === 'package-managers' ? waitingLine(waitOf(event), [], new Date()) : null);
  const setIsRunning = (running: boolean) => {
    isRunningRef.current = running;
    setWaitsFor(null);
    setIsRunningState(running);
  };
  /** A fresh start of the engine closes the screens, and the result of a run with them. */
  const isAtWork = useComputerState().underWay > 0 || isRunning;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_runLogs, setRunLogs] = useState<string>('');
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_logTruncated, setLogTruncated] = useState(false);
  // Per-command last run state
  const [lastRunCapture, setLastRunCapture] = useState<LastRunData | null>(null);
  const [lastRunApply, setLastRunApply] = useState<LastRunData | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_lastRunVerify, setLastRunVerify] = useState<LastRunData | null>(null);
  const [safeMode, setSafeMode] = useState(false);
  const logBufferRef = useRef<LogBuffer | null>(null);
  const applyLineBufferRef = useRef<StreamingLineBuffer | null>(null);
  
  // Global lifecycle state - tracks last capture, preview, apply, verify
  const [lifecycleState, setLifecycleState] = useState<LifecycleState>(loadLifecycleState());

  // Hosted Backup (per Hosted Backup contract v2.0):
  // - hostedBackupSupported: derived from `capabilities.features.hostedBackup.supported`.
  //   When false, all hosted-backup UI is hidden (auth pane, Backup nav, Account section).
  // - backupStatusData: snapshot from `endstate backup status`; refreshed after auth events.
  // - restoreWizardOpen: triggered after sign-in when remote backups exist but the
  //   local profiles directory is empty (Phase 6 wizard).
  const [hostedBackupSupported, setHostedBackupSupported] = useState<boolean>(false);
  const [cloudInvitationAvailable, setCloudInvitationAvailable] = useState(false);
  const cloudInvitationAvailableRef = useRef(false);
  const [backupStatusData, setBackupStatusData] = useState<BackupStatusData | null>(null);
  const hostOs = hostOsFromCapabilities(state.capabilities?.data?.platform?.os);
  const advertisedProviderKind = state.capabilities?.data?.features?.hostedBackup?.providerKind;
  const backupProviderKind = advertisedProviderKind === 'endstate-cloud' || advertisedProviderKind === 'self-hosted'
    ? advertisedProviderKind
    : 'unknown';
  const managedBackupService = backupProviderKind === 'endstate-cloud';
  const selfHostedBackupService = backupProviderKind === 'self-hosted';
  const selfHostedEndpoint = normalizeIssuerUrl(
    state.capabilities?.data?.features?.hostedBackup?.issuerUrl,
  );
  const [authSessionTruth, setAuthSessionTruth] = useState(INITIAL_AUTH_SESSION_TRUTH);
  const [claimSessionCheckFailed, setClaimSessionCheckFailed] = useState(false);
  const [claimSessionCheckBusy, setClaimSessionCheckBusy] = useState(false);
  const backupStatusSequencerRef = useRef(new BackupStatusSequencer());
  const applyBackupStatus = (status: BackupStatusData) => {
    setBackupStatusData(status);
    setAuthSessionTruth((current) => reconcileAuthStatus(current, status.signedIn));
    setClaimSessionCheckFailed(false);
    if (
      cloudInvitationAvailableRef.current &&
      status.signedIn &&
      !cloudInvitationConsumptionRef.current.managedAccountSeen
    ) {
      const updated = { ...cloudInvitationConsumptionRef.current, managedAccountSeen: true };
      if (saveCloudInvitationConsumption(updated)) {
        cloudInvitationConsumptionRef.current = updated;
        setCloudInvitationConsumption(updated);
      }
    }
  };
  const invalidateBackupStatusRequests = () => {
    backupStatusSequencerRef.current.invalidate();
  };
  const readAndApplyBackupStatus = async (
    role: BackupStatusRequestRole = 'session',
  ): Promise<BackupStatusData | null> => {
    const request = backupStatusSequencerRef.current.begin(role);
    try {
      const status = await backupStatus(settings);
      if (!backupStatusSequencerRef.current.isCurrent(request)) return null;
      applyBackupStatus(status);
      return status;
    } catch (error) {
      if (!backupStatusSequencerRef.current.isCurrent(request)) return null;
      throw error;
    } finally {
      backupStatusSequencerRef.current.finish(request);
    }
  };
  const backupSessionView = hostedBackupSessionView(authSessionTruth, backupStatusData);
  // Soft pre-push quota guard for the MANUAL push surfaces below (the silent
  // auto-backup via runAutoBackup is intentionally not gated).
  const { guardPush: guardManualPush, dialog: prePushGuardDialog } = usePrePushGuard(
    settings,
    backupStatusData,
  );
  // Boot-time prefetch of `backup list`. Engine subprocess spawns cost
  // ~300ms–2s on Windows, so by the time the user opens the Backup pane the
  // list is warm and the pane renders instantly (SWR — pane revalidates
  // silently in the background).
  const [backupListData, setBackupListData] = useState<BackupListItem[] | null>(null);
  const [restoreWizardOpen, setRestoreWizardOpen] = useState(false);
  // Re-auth dialog (Wave 6): opens inline when a backup command returns
  // AUTH_REQUIRED. Preserves the backup pane state behind the dialog so the
  // user re-authenticates without losing context. `reauthOpenRef` tracks the
  // dialog state synchronously so a concurrent AUTH_REQUIRED (e.g. a focus-
  // triggered status refresh) doesn't open a second dialog.
  const [reauthDialogOpen, setReauthDialogOpen] = useState(false);
  const [reauthExpectedEmail, setReauthExpectedEmail] = useState<string | undefined>(undefined);
  const reauthOpenRef = useRef(false);
  useEffect(() => {
    reauthOpenRef.current = reauthDialogOpen;
  }, [reauthDialogOpen]);
  // Which tab the auth pane opens in when reached from the Backup pane CTAs.
  // Reset to 'sign-in' on most nav transitions; "Create account" sets it to
  // 'sign-up' just before routing.
  const [authInitialTab, setAuthInitialTab] = useState<'sign-in' | 'sign-up' | 'recover'>('sign-in');
  const [authRecoveryPending, setAuthRecoveryPending] = useState(false);
  /** Files that can hold a recovery key that nobody kept in two ways yet. */
  const [keyFiles, setKeyFiles] = useState<readonly string[]>([]);
  const noteKeyFile = useCallback((file: string) => setKeyFiles((files) => [...files.filter((one) => one !== file), file]), []);
  /** Those that hold one now. The start page has a line for them, and the person can delete or change a file at any time. */
  const [heldKeys, setHeldKeys] = useState<readonly string[]>([]);
  const isAtStart = currentPage === 'landing';
  useEffect(() => {
    if (!isAtStart || keyFiles.length === 0) return setHeldKeys([]);
    let latest = 0;
    const look = async () => {
      const mine = ++latest;
      const held = await filesWithKey(keyFiles);
      if (mine === latest) setHeldKeys(held);
    };
    void look();
    window.addEventListener('focus', look);
    return () => { latest = -1; window.removeEventListener('focus', look); };
  }, [isAtStart, keyFiles]);
  const [shownKeyFile, setShownKeyFile] = useState<string | null>(null);
  const retryClaimSessionCheck = async () => {
    setClaimSessionCheckBusy(true);
    try {
      await readAndApplyBackupStatus();
    } catch (err) {
      if (err instanceof BackupCommandError && err.code === 'AUTH_REQUIRED') {
        invalidateBackupStatusRequests();
        setBackupStatusData(null);
        setAuthSessionTruth(authRequired);
        setClaimSessionCheckFailed(false);
      } else {
        setClaimSessionCheckFailed(true);
      }
    } finally {
      setClaimSessionCheckBusy(false);
    }
  };
  const claimOnboarding = useClaimOnboarding({
    signedIn: claimSessionSignedIn(authSessionTruth),
    recoveryPending: authRecoveryPending || shownKeyFile !== null,
    onOpenClaim: () => {
      setAuthInitialTab('sign-up');
      turnTo('auth');
    },
    onSignOut: async () => {
      await backupLogout(settings);
      invalidateBackupStatusRequests();
      setAuthSessionTruth(sessionSignedOut);
      setBackupStatusData(markBackupStatusSignedOut);
      setBackupListData(null);
      try {
        const status = await readAndApplyBackupStatus();
        if (!status) return;
      } catch {
        setBackupStatusData(null);
      }
    },
  });

  // Automatic hosted backup (capability-gated; stays dark until the engine
  // advertises `backup push --if-changed`). Trigger is capture-only.
  const [ifChangedSupported, setIfChangedSupported] = useState(false);
  // Gates the per-backup rename affordance; stays dark until the engine
  // advertises `features.hostedBackup.rename`. Defaults false when unknown.
  const [renameSupported, setRenameSupported] = useState(false);
  // Gates explicit capture-to-target choices; dark unless advertised.
  const [autoBackupChip, setAutoBackupChip] =
    useState<'idle' | 'backing-up' | 'backed-up' | 'paused' | 'full'>('idle');
  const [autoBackupAuthPaused, setAutoBackupAuthPaused] = useState(false);
  const [autoBackupConsentOpen, setAutoBackupConsentOpen] = useState(false);
  // One auth-failure toast per session (no repeats); a ref so it never re-renders.
  const autoBackupAuthToastShownRef = useRef(false);

  // Scheduled setup checks. Capability-gated — the
  // entire surface stays dark unless the engine advertises
  // `features.schedule.supported` (bundled ≤ 2.21 does not). The GUI renders
  // engine-owned schedule status only; drift truth stays in the CLI.
  const [scheduleSupported, setScheduleSupported] = useState(false);
  const [scheduleAutoPushCapable, setScheduleAutoPushCapable] = useState(false);
  const [scheduleBackupIdCapable, setScheduleBackupIdCapable] = useState(false);
  const [scheduleBundleManifestCapable, setScheduleBundleManifestCapable] = useState(false);
  const [scheduleRegistrationBlocked, setScheduleRegistrationBlocked] = useState<ScheduleRegistrationBlock | null>(null);
  const [scheduleStatusData, setScheduleStatusData] = useState<ScheduleStatusData | null>(null);
  const scheduleStatusSequencerRef = useRef(new ScheduleStatusSequencer());
  const [scheduleBusy, setScheduleBusy] = useState(false);

  // Post-save "Push to hosted backup" — fires the existing backupPush wrapper
  // from outside the Backup pane and renders the same PushProgressDialog as
  // an app-level modal so the user stays in the Save flow. State is local
  // (not in useBackupState) because the Save flow has no reason to know
  // about that hook's other concerns.
  const [pushDialogOpen, setPushDialogOpen] = useState(false);
  const [pushTotalChunks, setPushTotalChunks] = useState(0);
  const [pushUploadedChunks, setPushUploadedChunks] = useState(0);
  const [pushCurrentChunkIndex, setPushCurrentChunkIndex] = useState<number | null>(null);

  // Index of remote backups keyed by profile name. Used by SetupFlow to render
  // a cloud badge on profile cards that have a corresponding hosted backup.
  // Fetch is enabled only when hosted backup is supported AND the user is
  // signed in — otherwise the call would just fail with AUTH_REQUIRED.
  const cloudBackupAccountKey =
    backupStatusData?.signedIn && backupStatusData.email?.trim()
      ? backupStatusData.email.trim().toLowerCase()
      : null;
  const cloudBackupIndex = useBackupNameIndex(
    settings,
    hostedBackupSupported && cloudBackupAccountKey !== null,
    cloudBackupAccountKey,
  );
  // Per-profile cloud state, keyed by profileKey (path). Derived from the
  // local id-mapping (`profileBackupIds`) verified against the live backup list
  // BY ID — so the badge is truthful on name collisions and reverts to "Local
  // only" when a mapped backup was deleted in the cloud. Refreshing the list
  // (after a host) or recording a new id both update this map → the badge flips
  // without a reload.
  const cloudEntryByKey = useMemo(
    () => resolveCloudEntriesByKey(settings.profileBackupIds, cloudBackupIndex.byId),
    [settings.profileBackupIds, cloudBackupIndex.byId],
  );
  const cloudInvitationManagedAccountSeen = hasManagedCloudAccountEvidence(
    { ...settings, cloudInvitationManagedAccountSeen: cloudInvitationConsumption.managedAccountSeen },
    hasRecordedFirstPush(),
  );

  // Overview action state - tracks which action is running and its status
  type OverviewActionType = 'capture' | 'setup' | 'check' | null;
  type OverviewActionStatus = 'idle' | 'running' | 'success' | 'partial' | 'error';
  
  // Per-app event for detailed tracking - uses AppEvent from apply-utils
  
  // Enhanced action result with app events
  interface OverviewActionResult {
    action: OverviewActionType;
    status: 'success' | 'error';
    summary: string;
    details?: string[];
    appEvents?: AppEvent[];
    counts?: {
      installed?: number;
      skipped?: number;
      failed?: number;
      alreadyPresent?: number;
      toInstall?: number;
      missing?: number;
      total?: number;
      manifestTotal?: number; // Total apps in profile manifest (source of truth)
      configsCaptured?: number;
      configsSkipped?: number;
      configsErrored?: number;
      configsRestored?: number;
    };
    profile?: string;
    timestamp?: string;
    wasPreview?: boolean; // Track if this was a preview (for showing Apply button)
    configModuleMap?: Record<string, string>;
    restoreItems?: RestoreResult[];
    restoreModulesAvailable?: RestoreModuleRef[];
  }

  // Live counters during apply/preview
  // Option A: Truthful model with friendly grouping
  // - installed: count of Installed
  // - alreadyPresent: count of OK (verified present)
  // - skipped: count of Skipped (non-OK skips)
  // - failed: count of Failed
  interface LiveCounters {
    installed: number;
    alreadyPresent: number;
    skipped: number;
    failed: number;
    configsRestored?: number;
    configsSkipped?: number;
    configsFailed?: number;
  }
  
  const [overviewRunningAction, setOverviewRunningAction] = useState<OverviewActionType>(null);
  // Per-action state to prevent leakage between actions
  const [, setActionStatusByAction] = useState<Record<string, OverviewActionStatus>>({
    capture: 'idle',
    setup: 'idle',
    check: 'idle',
  });
  const [actionProgressByAction, setActionProgressByAction] = useState<Record<string, { message: string; detail?: string; phase?: UiPhase } | null>>({
    capture: null,
    setup: null,
    check: null,
  });
  const [captureStage, setCaptureStage] = useState<CaptureStage | null>(null);
  const [actionResultByAction, setActionResultByAction] = useState<Record<string, OverviewActionResult | null>>({
    capture: null,
    setup: null,
    check: null,
  });
  const [liveAppEvents, setLiveAppEvents] = useState<AppEvent[]>([]);
  const [liveConfigEvents, setLiveConfigEvents] = useState<ConfigProgressEvent[]>([]);
  const [, setLiveCounters] = useState<LiveCounters>({ installed: 0, alreadyPresent: 0, skipped: 0, failed: 0 });

  // Throttled streaming updates: during engine runs, events arrive faster than
  // useful re-render rate. Buffer all streaming state and flush at ~5/sec.
  const pendingEventsRef = useRef<AppEvent[] | null>(null);
  /** The app rows of the setup screen's last preview. The feed of a run joins its entries the same way. */
  const setupRowsRef = useRef<{ profilePath: string; rows: ApplyAction[] } | null>(null);
  const pendingCountersRef = useRef<LiveCounters | null>(null);
  const pendingProgressRef = useRef<{ action: string; progress: { message: string; detail?: string; phase?: import('./lib/apply-utils').UiPhase } } | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function doFlush() {
    if (pendingEventsRef.current !== null) {
      setLiveAppEvents(pendingEventsRef.current);
      pendingEventsRef.current = null;
    }
    if (pendingCountersRef.current !== null) {
      setLiveCounters(pendingCountersRef.current);
      pendingCountersRef.current = null;
    }
    if (pendingProgressRef.current !== null) {
      const { action, progress } = pendingProgressRef.current;
      setActionProgressByAction(prev => ({ ...prev, [action]: progress }));
      pendingProgressRef.current = null;
    }
  }

  /**
   * Queue streaming state updates. Flushes at most once every 200ms.
   * Call flushLiveUpdates() for immediate final flush (e.g., on completion).
   */
  function throttledSetLiveAppEvents(events: AppEvent[], counters?: LiveCounters) {
    pendingEventsRef.current = events;
    if (counters !== undefined) pendingCountersRef.current = counters;
    if (flushTimerRef.current === null) {
      flushTimerRef.current = setTimeout(() => {
        flushTimerRef.current = null;
        doFlush();
      }, 200);
    }
  }

  /** Queue a progress update (batched with event/counter updates). */
  function throttledSetProgress(action: string, progress: { message: string; detail?: string; phase?: import('./lib/apply-utils').UiPhase }) {
    pendingProgressRef.current = { action, progress };
    if (flushTimerRef.current === null) {
      flushTimerRef.current = setTimeout(() => {
        flushTimerRef.current = null;
        doFlush();
      }, 200);
    }
  }

  /** Immediately flush any pending streaming updates. */
  function flushLiveUpdates() {
    if (flushTimerRef.current !== null) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    doFlush();
  }

  const [showFolderPathModal, setShowFolderPathModal] = useState(false);
  const [folderPathForModal, setFolderPathForModal] = useState('');
  
  // Pending capture draft state - in-memory + localStorage (no disk file)
  const [pendingCaptureDraft, setPendingCaptureDraft] = useState<{
    capturedAppsCount: number;
    capturedAt: string;
    draftText: string;
    apps: string[];
  } | null>(null);
  
  // Saved profile summary - drives green success strip
  // Set ONLY after successful Save Profile (not after capture, not after discard)
  const [, setLastSavedProfileSummary] = useState<{
    appCount: number;
    finishedAt: string;
    profileName?: string;
  } | null>(null);
  
  // Save in progress flag to prevent double-submit
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  
  // Profile naming modal state
  const [showProfileNameModal, setShowProfileNameModal] = useState(false);
  const [profileNameModalValue, setProfileNameModalValue] = useState(''); // User-typed display name
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [_pendingSuggestedName, setPendingSuggestedName] = useState(''); // Suggested filename for new profile (reserved for future use)
  const [profileNameModalSuccess, setProfileNameModalSuccess] = useState(false); // Transitory success state
  const [savedProfileDisplayName, setSavedProfileDisplayName] = useState(''); // Store name for success animation
  
  // Profile delete confirmation modal state
  const [showDeleteProfileModal, setShowDeleteProfileModal] = useState(false);
  const [deleteProfilePath, setDeleteProfilePath] = useState('');
  const [deleteProfileName, setDeleteProfileName] = useState('');
  /** The save to delete is this one online, and not a file. */
  const [deleteCloudId, setDeleteCloudId] = useState<string | null>(null);
  /** The online save in the question, when the file that belongs to it is on this computer. */
  const [fileStaysOf, setFileStaysOf] = useState<string | null>(null);
  /** What the question before deleting says of settings that are only in this save. */
  const [deleteSays, setDeleteSays] = useState('');
  const deleteQuestion = useRef(0);
  const isDeletingProfile = useRef(false);
  /** The online saves that go now, until the list is read again. */
  const [deletingCloudIds, setDeletingCloudIds] = useState<readonly string[]>([]);
  
  
  // Saved runs for the Reports page; 'unreadable' when the Runs folder could not be read.
  const [savedRuns, setSavedRuns] = useState<SavedRuns | 'unreadable' | null>(null);

  // Read the saved runs when Reports opens and after each run: a run saves its summary before its lifecycle event.
  useEffect(() => {
    if (currentPage !== 'report' || isRunning || !profilesDirectory) return;
    let cancelled = false;
    loadRunSummaries(profilesDirectory)
      .then((saved) => { if (!cancelled) setSavedRuns(saved); })
      .catch((err) => {
        console.error('Failed to read saved runs:', err);
        if (!cancelled) setSavedRuns('unreadable');
      });
    return () => { cancelled = true; };
  }, [currentPage, isRunning, profilesDirectory, lifecycleState]);
  
  // Undo settings — navigates to setup flow and triggers inline undo
  const [setupPendingUndo, setSetupPendingUndo] = useState<boolean | SetupDone>(false);

  // Log viewer modal state
  const [showLogViewerModal, setShowLogViewerModal] = useState(false);
  const [logViewerContent, setLogViewerContent] = useState('');
  const [logViewerTitle, setLogViewerTitle] = useState('Log Viewer');
  const [logViewerLoading, setLogViewerLoading] = useState(false);
  const [logViewerError, setLogViewerError] = useState<string | null>(null);
  
  // Helper to open log viewer modal
  const openLogViewer = async (logPath: string, title: string = 'Log Viewer') => {
    setLogViewerTitle(title);
    setLogViewerContent('');
    setLogViewerError(null);
    setLogViewerLoading(true);
    setShowLogViewerModal(true);
    
    try {
      const content = await invoke<string>('read_text_file', { path: logPath });
      setLogViewerContent(content);
    } catch (err) {
      console.error('Failed to read log file:', err);
      setLogViewerError('Failed to read log file');
    } finally {
      setLogViewerLoading(false);
    }
  };
  
  // Micro-feedback hooks for copy actions
  const folderPathCopyFeedback = useMicroFeedback();
  
  // Helper functions to update per-action state
  // CRITICAL: Accept action parameter to avoid stale closure over overviewRunningAction
  const setOverviewActionStatus = (action: NonNullable<OverviewActionType>, status: OverviewActionStatus) => {
    setActionStatusByAction(prev => ({ ...prev, [action]: status }));
  };
  
  const setOverviewActionProgress = (action: NonNullable<OverviewActionType>, progress: { message: string; detail?: string; phase?: UiPhase } | null) => {
    setActionProgressByAction(prev => ({ ...prev, [action]: progress }));
  };
  
  
  // Go back to previous page
  /** The page from which the person opened the history. The way back leads there. */
  const historyFrom = useRef<PageType>('manage');
  const keepsHistory = engineHasCommand(state.capabilities?.data, 'saves');
  const showHistory = (open: boolean) => {
    if (isPageHeld()) return;
    if (open) historyFrom.current = currentPage;
    setHistoryOpen(open);
    setCurrentPage(open ? 'manage' : historyFrom.current);
  };
  const openHistory = keepsHistory ? () => showHistory(true) : undefined;
  /** The setup whose undo the history opened. The way back leads to it. */
  const [undoneRun, setUndoneRun] = useState<string>();
  /** What an undo writes down about its setup. The history waits for it. */
  const noting = useRef<Promise<void>>(Promise.resolve());
  const runsFolder = async () => {
    const folder = profilesDirectory || (await loadProfilesDirectory());
    if (!folder) throw new Error('Endstate does not know the folder of its runs');
    return folder;
  };
  const noteSetupUndone = (runId: string, undo: SetupUndo) => {
    noting.current = noting.current.then(async () => noteUndone(await runsFolder(), runId, undo)).catch((err) => console.error('[setups]', err));
  };
  const runsFolderNow = useRef(runsFolder);
  runsFolderNow.current = runsFolder;
  const readDoneSetups = useCallback(async () => {
    await noting.current;
    const isThere = async (path?: string) => !!path && await invoke<boolean>('check_file_exists', { path }).catch(() => false);
    const setups = await readSetups(await runsFolderNow.current());
    return Promise.all(setups.map(async (setup) => (canOpenAgain(setup)
      ? { ...setup, saveIsThere: await isThere(setup.profilePath) || await isThere(setup.lockedPath) } : setup)));
  }, []);
  const readableCopiesNow = useReadableCopies();
  /** A setup whose end nobody saw, for the start page. */
  const [cutOffSetup, setCutOffSetup] = useState<SetupDone | null>(null);
  useEffect(() => {
    if (currentPage !== 'landing' || isAtWork) return;
    let wanted = true;
    noting.current.then(async () => readCutOff(await runsFolderNow.current())).then(
      (setup) => { if (wanted) setCutOffSetup(setup && !isSetupSeen(setup.id) ? setup : null); },
      (err) => console.error('[setups]', err),
    );
    return () => { wanted = false; };
  }, [currentPage, isAtWork, readableCopiesNow]);
  const setupHistory: SetupHistory = {
    read: readDoneSetups,
    canRemoveApps: isUnixHost(hostOs),
    isBusy: isAtWork,
    runId: undoneRun,
    onUndo: (setup) => {
      if (blockProfileImportNavigation()) return;
      setUndoneRun(setup.runId);
      setHistoryOpen(false);
      setSetupPendingUndo(setup);
      setCurrentPage('setup');
    },
    onSetUp: () => { setHistoryOpen(false); void handleNavigate('setup'); },
    onOpenAgain: (setup) => {
      if (blockProfileImportNavigation()) return;
      setHistoryOpen(false);
      profileImportDependencies.openSetup();
      if (setup.saveIsThere) void openSaveAt(setup.profilePath!).then((isOpen) => { if (!isOpen && setup.lockedPath) void askForPassword(setup.lockedPath); });
    },
  };
  /** The save that the history asked for. The setup opens it once. */
  const [saveToOpen, setSaveToOpen] = useState<DiscoveredProfile | null>(null);
  const [openSetup, setOpenSetup] = useState<OpenWork | null>(null);
  const handleBack = () => {
    if (isPageHeld() || blockProfileImportNavigation()) return;
    setCurrentPage(wayBack[wayBack.length - 1] ?? 'landing');
    setWayBack((way) => way.slice(0, -1));
  };

  // Each profile load supersedes the ones before it. A superseded load neither
  // shows its list nor reports its errors over a newer one.
  const profileRefreshGeneration = useRef(0);
  const startProfileLoad = () => {
    const generation = ++profileRefreshGeneration.current;
    return () => generation === profileRefreshGeneration.current;
  };
  const loadProfilesDirectory = async (isCurrent: () => boolean = () => true) => {
    try {
      return await getProfilesDirectory(settingsRef.current.storageDestination);
    } catch (err) {
      if (isCurrent()) {
        showToast(`Couldn’t open the folder with your saves: ${backendErrorMessage(err)}`, 'error', { id: 'profiles-folder' });
      }
      return null;
    }
  };

  // A file the profile list leaves out, or a folder it cannot read, is shown
  // to the user once per distinct problem, so a profile never just vanishes.
  const reportedDiscoveryIssueRef = useRef('');
  const loadDiscoveredProfiles = async (directory: string, isCurrent: () => boolean = startProfileLoad()) => {
    const discovery = await discoverProfiles(directory);
    // Only the first line of each file, so that a row with a password never looks like another one.
    const locked = new Set(await lockedAmong(discovery.saves.map(({ path }) => path)));
    if (locked.size > 0) discovery.profiles = discovery.profiles.map((row) => (locked.has(row.path) ? { ...row, locked: true, problem: undefined } : row));
    if (!isCurrent()) return discovery.profiles;
    // The rows are there at once. What the engine says about a save file comes to its row later.
    setProfiles(discovery.profiles);
    void askAboutSaves(discovery.saves, saveFiles, (path, problem, locked) => {
      setProfiles((rows) => rows.map((row) => (row.path === path && (row.problem !== problem || (row.locked ?? false) !== locked) ? { ...row, problem, locked } : row)));
    }, isCurrent);
    setProfilesFolderMissing(discovery.folderMissing === true);
    const unreadable = discovery.error
      ? describeUnreadableProfilesFolder(directory, discovery.error)
      : null;
    // The toast fades, so the list keeps saying why it is empty.
    setProfilesReadError(unreadable);
    const issue = unreadable ?? describeSkippedProfiles(discovery.skipped);
    if (issue && issue !== reportedDiscoveryIssueRef.current) {
      showToast(issue, discovery.error ? 'error' : 'warning', { id: 'profile-discovery' });
    }
    reportedDiscoveryIssueRef.current = issue ?? '';
    return discovery.profiles;
  };

  /** Opens the save in this file, wherever it lies. When it cannot be listed, the person chooses on the page that is open. */
  const openSaveAt = async (path: string) => {
    const found = profiles.find((profile) => profilePathKey(profile.path) === profilePathKey(path))
      ?? findImportedProfile((await discoverProfiles(path.replace(/[\\/][^\\/]*$/, '')).catch(() => ({ profiles: [] }))).profiles, path);
    if (found) setSaveToOpen(found);
    return !!found;
  };

  const refreshProfiles = async (): Promise<DiscoveredProfile[]> => {
    const isCurrent = startProfileLoad();
    const dir = await loadProfilesDirectory(isCurrent);
    if (!dir) return [];
    if (isCurrent()) setProfilesDirectory(dir);
    return loadDiscoveredProfiles(dir, isCurrent);
  };

  /**
   * Links a restored save to the backup that it came from. Then it reads as "Backed up", and later backups are versions
   * of the same one. The link goes to the save in the list: the engine writes a folder, and the save is in it.
   */
  const linkRestored = async (writtenTo: string, backupId: string, isWhole: boolean) => {
    const saves = await refreshProfiles();
    // The engine names the folder without its links, and the list names it the way that the settings do.
    const paths = [writtenTo, ...saves.map(({ path }) => path)];
    const [place, ...places] = await invoke<string[]>('real_paths', { paths }).catch(() => paths);
    const there = saves.filter((_, i) => places[i] === place || isBelow(places[i], place)).map(profileKeyFor);
    const linked = isWhole ? (there[0] ?? writtenTo) : null;
    updateSettings((current) => {
      const others = there.reduce((links, key) => linkAfterRestore(links, key, backupId, null), current.profileBackupIds);
      return { profileBackupIds: linkAfterRestore(others, writtenTo, backupId, linked) };
    });
  };

  const finishProfileImport = async (
    directory: string,
    importedPath: string,
  ) => {
    // The name that the file has in the folder, which is another one when that name was taken.
    const added = `Endstate added ${quotedName(importedFileName({ path: importedPath }))}`;
    if (isBundlePath(importedPath)) {
      // The engine took the save file before it got its name. So it is added, whatever the list then shows.
      sayAdded(`${added}. Endstate does not look for commands in the settings of a save. Use a save only from someone you trust.`, 12_000);
      try {
        const discovered = await loadDiscoveredProfiles(directory);
        const importedProfile = findImportedProfile(discovered, importedPath);
        if (importedProfile) setRecentlyImportedProfile(importedProfile);
      } catch (err) {
        console.error('Failed to list the saves after an import:', err);
      }
      return;
    }

    // A plain setup file is read by the app's own validator.
    const validation = await validateProfile(importedPath);
    if (!validation.valid) {
      const reason = validation.errors
        ?.map((error) => error.message)
        .filter(Boolean)
        .join('; ');
      throw new Error(reason || 'This file is no save that Endstate can open');
    }

    const discovered = await loadDiscoveredProfiles(directory);
    const importedProfile = findImportedProfile(discovered, importedPath);
    if (!importedProfile) {
      throw new Error('This file holds no save that Endstate can open');
    }

    setRecentlyImportedProfile(importedProfile);
    sayAdded(added);
  };

  /** Gets the newest state of an online save into the folder of the saves, unless it is there already. */
  const getCloudSave = async (backupId: string): Promise<DiscoveredProfile | null> => {
    const item = cloudBackupIndex.byId.get(backupId);
    if (!item) return null;
    let got: DiscoveredProfile | null = null;
    // It can take minutes, and it changes nothing that is on screen. So it only keeps other imports away.
    await withImportLease(async () => {
      try {
        const directory = (await loadProfilesDirectory()) || '';
        if (!directory) throw new Error('Profiles directory not available');
        const folder = cloudSaveFolder(item, directory);
        const inFolder = async () => (await loadDiscoveredProfiles(directory)).find((profile) => isBelow(profile.path, folder)) ?? null;
        got = await inFolder();
        let isWhole = false;
        if (!got) {
          const missing = leftOutText((await backupPull(settings, { backupId, to: folder })).leftOut);
          isWhole = !missing;
          if (missing) showToast(missing, 'warning', { stays: true });
          got = await inFolder();
          if (!got) throw new Error('This save holds nothing that Endstate can open.');
        }
        const { path } = got;
        // Only a whole save is the same as the one online, and a later push makes a version of it. One that lacks files
        // is pushed as a save of its own, so the files stay in the newest version online.
        if (isWhole) updateSettings((current) => ({ profileBackupIds: linkAfterRestore(current.profileBackupIds, folder, backupId, profileKeyFor({ path })) }));
        await refreshProfiles();
      } catch (err) {
        got = null;
        if (err instanceof BackupCommandError) {
          const { headline, tone, stays } = friendlyBackupError(err, { providerKind: backupProviderKind });
          showToast(headline, tone, { stays });
        } else {
          showToast(err instanceof Error ? err.message : String(err), 'error');
        }
      }
    });
    return got;
  };

  const handleOpenProfilesFolder = async () => {
    if (profilesDirectory) {
      try {
        const result = await openFolder(profilesDirectory);
        if (!result.ok && result.reason === 'web' && result.path) {
          // Web mode: show modal with path
          setFolderPathForModal(result.path);
          setShowFolderPathModal(true);
        }
        // If ok: true, folder opened successfully in Tauri (no action needed)
      } catch (err) {
        console.error('Failed to open folder:', err);
      }
    }
  };

  /** Set when this Endstate cannot open a file with a password. */
  const [tooOld, setTooOld] = useState<string | null>(null);
  const passwordTurn = useRef(0);
  /** Says it on the page where the person opens files. False when another page is there. */
  const sayOnPage = (set: typeof setRefusedFiles, text: string) => {
    if (!saysRefused.current || currentPageRef.current !== 'setup') return false;
    set((others) => [...others.filter((other) => other !== text), text]);
    return true;
  };
  /** Says why a file was not taken: on the page where the person opens files, else beside whatever page is there. */
  const refuseFile = (why: string) => { if (!sayOnPage(setRefusedFiles, why)) showToast(why, 'error'); };
  /** Says that a file was added, in the same place. */
  const sayAdded = (text: string, duration?: number) => { if (!sayOnPage(setAddedFiles, text)) showToast(text, 'success', { duration }); };
  const onSaysRefused = useCallback((says: boolean) => {
    saysRefused.current = says;
    if (!says) { forgetFiles(); setTooOld(null); }
  }, [forgetFiles]);

  const lockedOpening = useLockedOpening(settings, setSaveToOpen);

  /** The question for the password of a file, or why this engine cannot open it. Null leaves the question. */
  const askForPassword = async (path: string | null) => {
    const turn = ++passwordTurn.current;
    setTooOld(null);
    const block = path === null ? null : (await saveFiles()).lockBlock;
    if (turn !== passwordTurn.current) return;
    if (block) setTooOld(block);
    lockedOpening.ask(block ? null : path);
  };
  const { ask: askForLocked } = lockedOpening;
  // The password is forgotten when the person leaves, and an opened save that no setup used goes.
  useEffect(() => {
    if (currentPage !== 'setup') { passwordTurn.current += 1; askForLocked(null); setTooOld(null); }
    if (currentPage === 'landing' && leaveUnstarted()) setSetupFlowResetKey((key) => key + 1);
  }, [currentPage, askForLocked]);
  /** The readable copies of saves with a password, for the result of a setup and for the settings. */
  const copyActions = {
    onRemove: async (folder: string) => {
      await runsFolder().then((own) => keepSetupsOf(folder, own)).catch((err) => console.error('[setups] The setups of a removed save are not kept:', err));
      await removeReadableCopy(folder);
    },
    isNeeded: async (folder: string) => isUnixHost(hostOs) && mayUseHomeManager(folder),
    onShowFile: isTauriRuntime() ? (folder: string) => void openFolder(folder) : undefined,
  };

  /** The engine puts settings of a save into an ordinary folder now, or looks at them. Both ask the package managers, and a setup waits for that. */
  const settingsFolderRun = useRef<Promise<unknown>>(Promise.resolve());
  const settingsFolderActions: SettingsFolderActions | undefined = engineSupportsCommandFlag(state.capabilities?.data, 'extract-settings', '--dry-run') ? {
    free: (name) => invoke<string>('free_settings_folder', { name }),
    extract: (save, choices, out, also, dryRun) => {
      const run = runEndstateOnce<EndstateEnvelope<ExtractSettingsData>>(settings, 'extract-settings', ['--from', save, '--out', out, ...(also.length > 0 ? ['--also', also.join(',')] : []), ...(choices && engineSupportsCommandFlag(state.capabilities?.data, 'extract-settings', '--choices') ? ['--choices', choices] : []), ...(dryRun ? ['--dry-run'] : [])]);
      settingsFolderRun.current = Promise.allSettled([settingsFolderRun.current, run]);
      return run;
    },
    open: (folder) => invoke('open_folder', { path: folder }),
  } : undefined;

  /** The save can be the only copy of settings that do not come to this computer. `path` is absent for a save that is only online. */
  const askAboutOnlyCopy = async (path?: string) => {
    const question = ++deleteQuestion.current;
    setDeleteSays('');
    if (!settingsFolderActions) return;
    const { free, extract } = settingsFolderActions;
    setDeleteSays(path && !isRunning ? LOOKS_FOR_ONLY_COPY : CAN_BE_ONLY_COPY);
    if (!path || isRunning) return;
    const view = await Promise.all([free('look'), supportsDestinationChoices(state.capabilities?.data, 'apply') ? savedDestinationChoices(path) : undefined])
      .then(([folder, choices]) => lookForOnlyCopy((...args) => extract(path, choices?.path ?? undefined, ...args), folder)).catch(() => undefined);
    if (deleteQuestion.current === question) setDeleteSays(onlyCopyText(view));
  };

  /** A file with a password is opened where it lies. Nothing of it comes into the folder of the saves. */
  const takeLockedFile = async (source: ImportSource) => {
    // A browser gives no path, and the engine needs one.
    if (!('path' in source)) return refuseFile(`${quotedName(importedFileName(source))} has a password. Open it in the Endstate desktop app.`);
    await askForPassword(source.path);
  };

  /**
   * Browse, drop and double-click bring a file in the same way. A file comes as a path in the desktop app, and as a
   * DOM File without one in a browser or over the dev bridge.
   */
  const importSources = async (sources: ImportSource[]) => {
    forgetFiles();
    void askForPassword(null);
    // Resolve profiles directory on-demand if startup init hasn't completed yet
    const dir = (await loadProfilesDirectory()) || '';
    if (dir) setProfilesDirectory(dir);
    if (!dir) return;

    // The folder is made for the first file that goes into it, so nothing is written for a file that stays out.
    let folder: Promise<void> | undefined;
    const makeFolder = () => (folder ??= ensureDirectory(dir));

    const withPassword = new Set(await lockedAmong(sources.flatMap((source) => ('path' in source ? [source.path] : []))));
    for (const source of sources) {
      try {
        if ('path' in source ? withPassword.has(source.path) : await isLockedFile(source.file)) {
          await takeLockedFile(source);
          continue;
        }
        // A save that lies in the folder already is in the list. It is shown there, and not added once more.
        if ('path' in source && isBundlePath(source.path) && isBelow(source.path, dir)) {
          const listed = findImportedProfile(await loadDiscoveredProfiles(dir), source.path);
          if (listed) {
            setRecentlyImportedProfile(listed);
            continue;
          }
        }
        const importedPath = await importProfile(source, dir, invoke, saveFiles, makeFolder);
        if (importedPath !== null) {
          await finishProfileImport(dir, importedPath);
        }
      } catch (err) {
        refuseFile(friendlyImportError(importedFileName(source), err));
      }
    }
  };

  /** One save at a time comes into the folder of the saves. */
  const withImportLease = async (operation: () => Promise<void>) => {
    const lease = profileImportCoordinatorRef.current.tryAcquire();
    if (!lease) {
      showToast(PROFILE_IMPORT_BUSY_MESSAGE, 'error');
      return;
    }

    try {
      await operation();
    } finally {
      lease.release();
    }
  };

  const runProfileImport = (operation: () => Promise<void>) => withImportLease(async () => {
    setIsProfileImporting(true);
    try {
      await operation();
    } finally {
      setIsProfileImporting(false);
    }
  });

  const handleFileDrop = async (files: File[]) => {
    await runProfileImport(() => importSources(files.map((file) => ({ file }))));
  };

  const importFilePaths = (paths: string[]) => importSources(paths.map((path) => ({ path })));

  const handleFilePathImport = async (paths: string[]) => {
    await runProfileImport(() => importFilePaths(paths));
  };

  // Browse for profile files using native dialog (Tauri mode only)
  const handleBrowseFiles = async () => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({
        multiple: true,
        filters: [{
          name: 'Saves',
          extensions: PROFILE_DIALOG_EXTENSIONS,
        }],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      await handleFilePathImport(paths);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Failed to browse files: ${msg}`, 'error');
    }
  };

  const openProfileNameModal = (existingName: string = '', suggestedName: string = '') => {
    // The draft comes from the store; the modal only asks for a name.
    setProfileNameModalValue(existingName);
    setPendingSuggestedName(suggestedName);
    setShowProfileNameModal(true);
  };

  // E2E test hooks - installed when VITE_E2E === "1" OR runtime flag is set
  // Runtime flag allows tests to enable hooks even when reusing an existing dev server
  useEffect(() => {
    const isE2E = import.meta.env.VITE_E2E === '1' || (window as any).__ENDSTATE_E2E_MODE__;
    if (isE2E) {
      let cleanup: (() => void) | undefined;
      
      import('./e2e/e2e-hooks').then(({ installE2EHooks }) => {
        cleanup = installE2EHooks({
          setPendingCaptureDraft,
          openProfileNameModal,
          showToast,
          setActionResultByAction,
          setActionStatusByAction,
          setProfiles,
          setSelectedProfile,
          setSelectedProfilePath,
        });
      });
      
      return () => {
        cleanup?.();
      };
    }
  }, []);

  // Tauri drag-drop: listen for native file drops and import to profiles.
  // Use refs to avoid stale closures and ensure proper async cleanup.
  const dragDropUnlistenRef = useRef<(() => void) | undefined>();
  // One set of dependencies for every way a profile path can reach the app, so
  // a dropped bundle and a double-clicked one behave identically.
  const profileImportDependencies = {
    isRunning: () => isRunningRef.current || isProfileImportingRef.current,
    coordinator: profileImportCoordinatorRef.current,
    openSetup: () => {
      setSetupFlowResetKey((key) => key + 1);
      setFlowHasWork((previous) => ({ ...previous, setup: false }));
      setCurrentPage('setup');
      setActiveFlowPage('setup');
    },
    importPaths: async (paths: string[]) => {
      setIsProfileImporting(true);
      try {
        await importFilePaths(paths);
      } finally {
        setIsProfileImporting(false);
      }
    },
    onBlocked: () => showToast(PROFILE_IMPORT_BUSY_MESSAGE, 'error'),
    lockedAmong,
  };
  const showUnsupportedProfileFiles = (fileNames: string[]) => {
    forgetFiles();
    refuseFile(unsupportedProfileFilesMessage(fileNames));
  };
  const nativeProfileDropHandler = createNativeProfileDropHandler({
    ...profileImportDependencies,
    setDragAccepted: setNativeDragAccepted,
    onUnsupportedFiles: showUnsupportedProfileFiles,
  });
  const nativeProfileDropHandlerRef = useRef(nativeProfileDropHandler);
  nativeProfileDropHandlerRef.current = nativeProfileDropHandler;

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;

    (async () => {
      try {
        const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
        if (cancelled) return;
        const webview = getCurrentWebviewWindow();
        const unlisten = await webview.onDragDropEvent((event) => {
          nativeProfileDropHandlerRef.current(event);
        });
        if (cancelled) {
          unlisten();
        } else {
          dragDropUnlistenRef.current = unlisten;
        }
      } catch {
        // Not in Tauri runtime or API unavailable
      }
    })();

    return () => {
      cancelled = true;
      nativeProfileDropHandlerRef.current.dispose();
      dragDropUnlistenRef.current?.();
      dragDropUnlistenRef.current = undefined;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Windows file association: a bundle double-clicked in Explorer arrives as a
  // launch argument, not a drop. Two routes, both ending in the same import as
  // a drop (see ./lib/opened-profile-files):
  //   cold start — Rust parked argv before this webview existed; drain it once.
  //   warm start — the single-instance plugin focused us and emitted the argv.
  const openedFilesHandler = createOpenedFilesHandler({
    onSavesElsewhere: (names) => showToast(savesElsewhereMessage(names), 'error'),
    ...profileImportDependencies,
    onUnsupportedFiles: showUnsupportedProfileFiles,
  });
  const openedFilesHandlerRef = useRef(openedFilesHandler);
  openedFilesHandlerRef.current = openedFilesHandler;

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    (async () => {
      try {
        unlisten = await listen<string[]>(OPENED_FILES_EVENT, (event) => {
          openedFilesHandlerRef.current(event.payload);
        });
        if (cancelled) {
          unlisten();
          unlisten = undefined;
          return;
        }

        // Drain after the listener is attached, so a bundle opened during
        // startup cannot slip between the two.
        const launchArgs = await invoke<string[]>('take_opened_file_args');
        if (cancelled) return;
        openedFilesHandlerRef.current(launchArgs);
      } catch {
        // Not in Tauri runtime, or an older backend without the command.
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
      unlisten = undefined;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveProfileName = async () => {
    if (isSavingProfile) return; // Prevent double-submit
    setIsSavingProfile(true);
    
    try {
      const trimmedValue = profileNameModalValue.trim();
      
      // Write the draft text to the profiles directory
      // INV-SAVE-2: Resolve and validate draft content before proceeding
      const draftContent = await resolveDraftContent(pendingCaptureDraft);
      if (!draftContent) {
        showToast('No capture draft available. Please run Capture again.', 'error');
        setShowProfileNameModal(false);
        setProfileNameModalValue('');
        setPendingSuggestedName('');
        return;
      }
      
      // Get profiles directory as destination
      const profilesDir = await loadProfilesDirectory();
      if (!profilesDir) {
        throw new Error('Failed to determine profiles directory');
      }
      await ensureDirectory(profilesDir);
      
      const extension = '.jsonc';
      let newFilename: string;
      let destPath: string;
      
      if (trimmedValue) {
        // Sanitize the name for use as filename
        const sanitized = trimmedValue
          .replace(/[<>:"/\\|?*]/g, '_') // Replace invalid chars
          .replace(/\s+/g, '_') // Replace spaces with underscores
          .slice(0, 100); // Limit length
        
        // Generate new filename with collision avoidance
        newFilename = `${sanitized}${extension}`;
        destPath = joinLocalPath(profilesDir, newFilename);
        
        // Check for collision and add suffix if needed
        let suffix = 1;
        while (true) {
          if (!(await profilePathTaken(destPath))) break;
          newFilename = `${sanitized}_${suffix}${extension}`;
          destPath = joinLocalPath(profilesDir, newFilename);
          suffix++;
          if (suffix > 100) break; // Safety limit
        }
      } else {
        // No name provided, use timestamp-based name
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
        newFilename = `setup_${timestamp}${extension}`;
        destPath = joinLocalPath(profilesDir, newFilename);
      }
      
      // INV-SAVE-MANIFEST: Write manifest JSONC to .jsonc file
      // draftContent contains the captured manifest (apps, version, etc.), NOT metadata
      await saveNewProfile(destPath, draftContent, trimmedValue || undefined);

      // INV-SAVE-REFRESH: Post-save state updates
      // 1. Refresh profiles list from disk
      await refreshProfiles();
      
      // Track the saved profile for success animation
      let savedProfileForAnimation: DiscoveredProfile | null = null;
      
      // If this was a save from capture draft, complete post-save flow
      if (pendingCaptureDraft) {
        // 2. Select the newly saved profile
        const dir = await loadProfilesDirectory();
        if (dir) {
          const discovered = await loadDiscoveredProfiles(dir);
          // Find the profile that matches the saved name
          const savedProfile = discovered.find(p => 
            (trimmedValue && p.displayName === oneLine(trimmedValue))
          ) || [...discovered].sort((a, b) => b.path.localeCompare(a.path))[0];
          
          if (savedProfile) {
            savedProfileForAnimation = savedProfile;
            setSelectedProfile(savedProfile.name);
            setSelectedProfilePath(savedProfile.path);
          }
        }
        // 3. Clear draft from store and memory
        await clearDraft();
        setPendingCaptureDraft(null);
        
        // Set lastSavedProfileSummary to show green success after profile is saved
        // This is the ONLY place green success should be set for Capture
        const captureResult = actionResultByAction['capture'];
        if (captureResult?.action === 'capture' && captureResult.counts?.total !== undefined) {
          setLastSavedProfileSummary({
            appCount: captureResult.counts.total,
            finishedAt: new Date().toISOString(),
            profileName: savedProfileForAnimation?.displayName || savedProfileForAnimation?.name || trimmedValue,
          });
        }
      }
      
      // Show transitory success state in modal
      // Use the saved profile we just found, or fall back to the trimmed value
      let displayName = trimmedValue || 'Profile';
      if (savedProfileForAnimation) {
        displayName = savedProfileForAnimation.displayName || savedProfileForAnimation.name;
      }
      setSavedProfileDisplayName(displayName);
      setProfileNameModalSuccess(true);
      
      // 4. Close modal after success animation (INV-SAVE-REFRESH)
      // Auto-close after 1500ms to show success state
      setTimeout(() => {
        setShowProfileNameModal(false);
        setProfileNameModalValue('');
        setPendingSuggestedName('');
        setProfileNameModalSuccess(false);
        setSavedProfileDisplayName('');
      }, 1500);
    } catch (err) {
      console.error('Failed to save profile name:', err);
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      
      // Handle draft missing error
      if (errorMessage.includes('Draft capture missing')) {
        if (pendingCaptureDraft) {
          await clearDraft();
          setPendingCaptureDraft(null);
        }
        setShowProfileNameModal(false);
        setProfileNameModalValue('');
        setPendingSuggestedName('');
        setProfileNameModalSuccess(false);
        setSavedProfileDisplayName('');
        showToast('Draft capture missing — please run Capture again.', 'error');
      } else if (errorMessage.includes('Source file no longer exists') || errorMessage.includes('does not exist')) {
        // Profile file missing
        setShowProfileNameModal(false);
        setProfileNameModalValue('');
        setPendingSuggestedName('');
        setProfileNameModalSuccess(false);
        setSavedProfileDisplayName('');
        showToast('Profile file not found — please select a profile.', 'error');
      } else {
        showToast(`Failed to save profile: ${errorMessage}`, 'error');
        // Do NOT close modal or clear pendingCaptureDraft on other errors - user can retry
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCancelProfileName = async () => {
    // Contract A: Cancel/close does NOT clear pendingCaptureDraft.
    // The draft persists in memory until the user explicitly chooses Save profile OR Discard draft.
    // This allows users to close the modal and return later to save.
    
    // Close modal and reset modal-specific state only
    setShowProfileNameModal(false);
    setProfileNameModalValue('');
    setPendingSuggestedName('');
  };


  /** Without the id of a save that is gone, a later copy makes a new one and does not go to the old one. */
  const forgetCloudSave = (backupId: string) => updateSettings((current) => ({ profileBackupIds: pruneProfileBackupIds(current.profileBackupIds, backupId) }));
  const handleDeleteCloudSave = async (backupId: string) => {
    setShowDeleteProfileModal(false);
    setDeletingCloudIds((ids) => [...ids, backupId]);
    try {
      await backupDelete(settings, { backupId });
      forgetCloudSave(backupId);
    } catch (err) {
      const said = err instanceof BackupCommandError ? friendlyBackupError(err, { providerKind: backupProviderKind }).headline : backendErrorMessage(err);
      showToast(`Couldn't delete ${quotedName(deleteProfileName)}: ${said}`, 'error', { id: 'profile-delete' });
    }
    // Also after a failure: the save can be gone all the same.
    void cloudBackupIndex.refresh();
    setDeletingCloudIds((ids) => ids.filter((id) => id !== backupId));
  };

  /** Deletes the file, and the choices under its path: a setup made at the same path later starts clean. */
  const deleteFiles = async (path: string) => {
    // The native delete removes the setup, its sidecar, and an imported bundle's folder
    await deleteProfileFiles(path, profilesDirectory || (await loadProfilesDirectory()) || '');
    // The setup is already gone, so a choice that cannot be cleared is left behind without a message.
    await savedDestinationChoices(path, {}).catch(() => undefined);
  };

  /** The files that the scheduled checks compare with. While they are off, no file is theirs. */
  const filesOfChecks = () => (settingsRef.current.scheduleEnabled || scheduleStatusData?.enabled
    ? [scheduleStatusData?.manifest, settingsRef.current.scheduleManifestPath] : []);

  /** Deletes a save of the page "Save". The checks go off with their file: without it, each of them would only fail. */
  const handleDeleteSave = async (path: string): Promise<boolean> => {
    const isOfChecks = await isOneOf(path, filesOfChecks(), hostOs);
    const isLastSave = await isOneOf(path, [settingsRef.current.scheduleManifestPath], hostOs);
    try {
      await deleteFiles(path);
    } catch (err) {
      // A file that somebody else deleted is gone all the same.
      if (await invoke<boolean>('check_file_exists', { path }).catch(() => true) !== false) {
        showToast(`Couldn't delete ${quotedName(path.replace(/^.*[\\/]/, ''))}: ${backendErrorMessage(err)}`, 'error', { id: 'profile-delete' });
        return false;
      }
    }
    void refreshProfiles();
    if (isLastSave) updateSettings({ scheduleManifestPath: null });
    if (isOfChecks) {
      try {
        await scheduleDisable(settingsRef.current);
        updateSettings({ scheduleEnabled: false });
      } catch (err) {
        showToast(`The save is deleted, but its scheduled checks could not be turned off. ${scheduleErrorText(err)}`, 'error');
      }
      await refreshScheduleStatus();
    }
    return true;
  };

  const handleDeleteProfile = async () => {
    if (!deleteProfilePath || isDeletingProfile.current) return;
    const name = deleteProfileName;
    isDeletingProfile.current = true;

    try {
      // On Windows nobody can delete a file that the engine still reads.
      await settingsFolderRun.current;
      const deletedProfile = profiles.find((profile) => profile.path === deleteProfilePath);
      await deleteFiles(deleteProfilePath);
      if (recentlyImportedProfile?.path === deleteProfilePath) {
        setRecentlyImportedProfile(null);
      }
      
      // Refresh profiles to get updated list
      const dir = await loadProfilesDirectory();
      if (dir) {
        setProfilesDirectory(dir);
        await loadDiscoveredProfiles(dir);
        
        // Setup profile choice is local to Setup. If the deliberately deleted
        // file also happened to be the saved Capture target, clear that stale
        // target and let Capture ask next time; never switch profiles here.
        if (
          deleteProfilePath === selectedProfilePath
          || settings.selectedProfileName === deletedProfile?.name
        ) {
          setSelectedProfile('');
          setSelectedProfilePath('');
          updateSettings({ selectedProfileName: null });
        }
      }
    } catch (err) {
      console.error('Failed to delete profile:', err);
      showToast(`Couldn't delete ${quotedName(name)}: ${backendErrorMessage(err)}`, 'error', { id: 'profile-delete' });
      // A setup that is already gone leaves the list.
      void refreshProfiles();
    } finally {
      isDeletingProfile.current = false;
    }
    setShowDeleteProfileModal(false);
    setDeleteProfilePath('');
    setDeleteProfileName('');
  };


  useEffect(() => {
    const initializeApp = async () => {
      // Clean up any leftover transient capture files from previous sessions. This goes before everything that waits:
      // later, the file of a capture that the person has just made could be among them.
      invoke<string[] | null>('cleanup_capture_cache').then((keys) => keys?.forEach(noteKeyFile)).catch(() => {
        // Ignore cleanup errors - best effort only
      });
      if (isTauriRuntime()) cleanOpenedSaves().then(({ failed }) => {
        if (failed.length > 0) showToast(`A readable copy of a save with a password could not be deleted. Delete this folder: ${failed.map(oneLine).join(', ')}`, 'error');
      }).catch((err) => console.warn('[opened-saves] The cleanup at the start failed:', err));

      // Load profiles directory first
      const dir = await loadProfilesDirectory();
      if (dir) {
        setProfilesDirectory(dir);
        
        // Load settings with profile selection migration
        const migratedSettings = await loadSettingsWithProfileMigration(dir);
        settingsRef.current = migratedSettings;
        setSettings(migratedSettings);
        
        // Profile selection is per-session on purpose, so nothing is restored
        // here. Choosing a profile in the Set up flow runs it immediately —
        // there is no "selected but not yet applied" state worth persisting.
        // The stored selection was left over from an earlier design, and its
        // only remaining effect was a dialog at launch explaining that a piece
        // of bookkeeping had gone stale. Scheduled setup checks are unaffected:
        // its baseline is scheduleManifestPath, recorded when a capture is
        // saved.
        setSelectedProfile('');
        setSelectedProfilePath('');
        // Refresh profiles list
        await loadDiscoveredProfiles(dir);
      }
      
      // Migrate legacy last run and load per-command last runs
      migrateLegacyLastRun();
      setLastRunCapture(loadLastRunForCommand('capture'));
      setLastRunApply(loadLastRunForCommand('apply'));
      setLastRunVerify(loadLastRunForCommand('verify'));
      
      // An import that was stopped leaves its copy of the save file in the folder. A copy older than a day goes.
      if (dir) {
        invoke('remove_old_staged_saves', { profilesDir: dir }).catch(() => {
          // Best effort: the list leaves such a copy out either way.
        });
      }
      
      // Load draft from store if exists (survives reload)
      const storedDraft = await loadDraft();
      if (storedDraft) {
        setPendingCaptureDraft({
          capturedAppsCount: storedDraft.appCount,
          capturedAt: storedDraft.createdAt,
          draftText: storedDraft.text,
          apps: [],
        });
      }
    };
    
    initializeApp();
  }, []);

  useEffect(() => {
    refreshProfiles();
  }, [settings.storageDestination]);

  // Another engine can answer otherwise about a save file, so the list asks again once the engine is known.
  useEffect(() => {
    if (state.status === 'loading') return;
    forgetSaveFileAnswers();
    if (profiles.some(({ path }) => isBundlePath(path))) refreshProfiles();
  }, [state.status, state.capabilities]);


  const updateSettings = (
    newSettings: Partial<AppSettings> | ((current: AppSettings) => Partial<AppSettings>),
  ): boolean => {
    // Settings writes can be triggered by independent async completions (save,
    // schedule, and backup status). Merge each patch with the most recently
    // durable value rather than the render that created a stale callback.
    const patch = typeof newSettings === 'function'
      ? newSettings(settingsRef.current)
      : newSettings;
    const updated = { ...settingsRef.current, ...patch };
    const persisted = saveSettings(updated);
    if (persisted) {
      settingsRef.current = updated;
      setSettings(updated);
    }
    return persisted;
  };

  // One-time auto-backup consent decision: persist the choice + mark the prompt seen.
  const handleAutoBackupConsent = (enabled: boolean) => {
    updateSettings({ autoBackupEnabled: enabled, autoBackupPromptSeen: true });
    setAutoBackupConsentOpen(false);
  };

  // ---------------------------------------------------------------------------
  // Scheduled setup check handlers.
  //
  // The Settings toggle IS the consent — no extra dialog. `schedule enable` is
  // idempotent on the engine side (schtasks /F), so every preference change
  // simply re-asserts the task with the current config; the engine remains the
  // single source of truth (its `schedule status` drives the lines of the start screen).
  // ---------------------------------------------------------------------------

  const refreshScheduleStatus = async (): Promise<ScheduleStatusData | null> => {
    const request = scheduleStatusSequencerRef.current.begin();
    try {
      const status = await scheduleStatus(settings);
      return scheduleStatusSequencerRef.current.apply(request, () => {
        setScheduleStatusData(status);
      }) ? status : null;
    } catch (err) {
      console.warn('schedule status refresh failed:', err);
      scheduleStatusSequencerRef.current.apply(request, () => {
        // A newer failed status check must not leave a prior clean/pushed
        // result looking current while engine truth is unavailable.
        setScheduleStatusData(null);
      });
      return null;
    }
  };

  /** Re-assert `schedule enable` from the persisted preferences (idempotent). */
  const assertScheduleEnabled = async (opts: {
    manifest?: string;
    time?: string;
    autoPush?: boolean;
    backupId?: string;
  } = {}) => {
    const currentSettings = settingsRef.current;
    const manifest = opts.manifest ?? currentSettings.scheduleManifestPath;
    if (!manifest) {
      throw new ScheduleCommandError({
        code: 'MANIFEST_NOT_FOUND',
        message: 'No saved capture to verify against. Save this computer first.',
      });
    }
    if (scheduleRegistrationBlocked) {
      throw new ScheduleCommandError({
        code: 'NOT_SUPPORTED',
        message: 'This engine cannot register scheduled checks on this computer.',
        remediation: scheduleRegistrationBlocked.remedy,
      });
    }
    if (!scheduleBaselineSupported(manifest, scheduleBundleManifestCapable)) {
      throw new ScheduleCommandError({
        code: 'BUNDLE_MANIFEST_UNSUPPORTED',
        message: 'This version of Endstate cannot use a saved bundle for scheduled checks.',
        remediation: 'Save a profile manifest instead, or update Endstate before enabling scheduled checks.',
      });
    }
    await scheduleEnable(currentSettings, {
      manifest,
      time: opts.time ?? currentSettings.scheduleTime,
      autoPush: (opts.autoPush ?? currentSettings.scheduleAutoPush) && scheduleAutoPushCapable,
      backupId: scheduleBackupIdCapable
        ? ownEntry(currentSettings.profileBackupIds, profileKeyFor({ path: manifest })) ?? opts.backupId
        : undefined,
    });
  };

  const handleDiscardAmbiguousUpload = async (artifactSha256: string) => {
    setScheduleBusy(true);
    try {
      await scheduleDiscardUpload(settingsRef.current, artifactSha256);
      await refreshScheduleStatus();
      showToast(
        managedBackupService
          ? 'Ambiguous Endstate Cloud upload discarded. Your local capture was kept.'
          : 'Ambiguous queued upload discarded. Your local capture was kept.',
        'info',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Could not discard the ambiguous upload — ${msg}`, 'error');
    } finally {
      setScheduleBusy(false);
    }
  };

  const handleSaveChangesToggle = async (on: boolean) => {
    setScheduleBusy(true);
    try {
      await scheduleSetSaveChanges(settingsRef.current, on);
    } catch (err) {
      showToast(`The daily save could not be turned ${on ? 'on' : 'off'} — ${scheduleErrorText(err)}`, 'error');
    } finally {
      await refreshScheduleStatus();
      setScheduleBusy(false);
    }
  };

  const handleScheduleToggle = async (enabled: boolean) => {
    setScheduleBusy(true);
    try {
      if (enabled) {
        await assertScheduleEnabled();
        if (!updateSettings({ scheduleEnabled: true })) {
          // The task exists but the durable preference did not commit. Remove
          // it again rather than making the next boot claim it is disabled.
          try {
            await scheduleDisable(settingsRef.current);
            showToast('Could not save scheduled setup check preference. The scheduled check was removed.', 'error');
          } catch (rollbackErr) {
            await refreshScheduleStatus();
            const rollbackMessage = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
            showToast(`Could not save scheduled setup check preference or remove the scheduled check. Status was refreshed — ${rollbackMessage}`, 'error');
          }
          await refreshScheduleStatus();
          return;
        }
      } else {
        await scheduleDisable(settingsRef.current);
        if (!updateSettings({ scheduleEnabled: false })) {
          // The engine has disabled the task, so restore the old task config
          // before leaving durable settings enabled.
          try {
            await assertScheduleEnabled();
            showToast('Could not save scheduled setup check preference. The scheduled check was restored.', 'error');
          } catch (rollbackErr) {
            await refreshScheduleStatus();
            const rollbackMessage = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
            showToast(`Could not save scheduled setup check preference or restore the scheduled check. Status was refreshed — ${rollbackMessage}`, 'error');
          }
          await refreshScheduleStatus();
          return;
        }
      }
      await refreshScheduleStatus();
    } catch (err) {
      showToast(`Could not ${enabled ? 'turn on' : 'turn off'} scheduled setup checks — ${scheduleErrorText(err)}`, 'error');
    } finally {
      setScheduleBusy(false);
    }
  };

  const handleScheduleTimeChange = async (time: string) => {
    const previous = settingsRef.current;
    if (!previous.scheduleEnabled) {
      if (!updateSettings({ scheduleTime: time })) {
        showToast('Could not save scheduled setup check preference. No change was made.', 'error');
      }
      return;
    }
    setScheduleBusy(true);
    try {
      await assertScheduleEnabled({ time });
      if (!updateSettings({ scheduleTime: time })) {
        try {
          await assertScheduleEnabled({ time: previous.scheduleTime });
          showToast('Could not save scheduled setup check preference. The prior schedule was restored.', 'error');
        } catch (rollbackErr) {
          await refreshScheduleStatus();
          const rollbackMessage = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
          showToast(`Could not save scheduled setup check preference or restore the prior schedule. Status was refreshed — ${rollbackMessage}`, 'error');
        }
        await refreshScheduleStatus();
        return;
      }
      await refreshScheduleStatus();
    } catch (err) {
      showToast(`Could not update scheduled setup check time — ${scheduleErrorText(err)}`, 'error');
    } finally {
      setScheduleBusy(false);
    }
  };

  const handleScheduleAutoPushToggle = async (autoPush: boolean) => {
    const previous = settingsRef.current;
    if (!previous.scheduleEnabled) {
      if (!updateSettings({ scheduleAutoPush: autoPush })) {
        showToast('Could not save scheduled setup check preference. No change was made.', 'error');
      }
      return;
    }
    setScheduleBusy(true);
    try {
      await assertScheduleEnabled({ autoPush });
      if (!updateSettings({ scheduleAutoPush: autoPush })) {
        try {
          await assertScheduleEnabled({ autoPush: previous.scheduleAutoPush });
          showToast('Could not save scheduled setup check preference. The prior schedule was restored.', 'error');
        } catch (rollbackErr) {
          await refreshScheduleStatus();
          const rollbackMessage = rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr);
          showToast(`Could not save scheduled setup check preference or restore the prior schedule. Status was refreshed — ${rollbackMessage}`, 'error');
        }
        await refreshScheduleStatus();
        return;
      }
      await refreshScheduleStatus();
    } catch (err) {
      showToast(`Could not update scheduled setup check upload setting — ${scheduleErrorText(err)}`, 'error');
    } finally {
      setScheduleBusy(false);
    }
  };

  // Run a silent background auto-push for a freshly-captured profile and map the
  // outcome to the inline chip / paused indicator / one-time toast / settings.
  // No-op surfaces nothing; transient errors are swallowed and retried next capture.
  const runCaptureAutoBackup = async (
    profilePath: string,
    profileKey: string,
    name: string,
  ) => {
    setAutoBackupChip('backing-up');
    const outcome = await readCapture(profilePath, () => runAutoBackup({ settings, profilePath, profileKey, name }));
    switch (outcome.kind) {
      case 'uploaded':
        setAutoBackupAuthPaused(false);
        setAutoBackupChip('backed-up');
        updateSettings((current) => ({
          profileBackupIds: { ...current.profileBackupIds, [profileKey]: outcome.backupId },
        }));
        void readAndApplyBackupStatus('background').catch(() => {});
        break;
      case 'skipped':
        setAutoBackupAuthPaused(false);
        setAutoBackupChip('backed-up');
        const backupId = outcome.backupId;
        if (backupId && !ownEntry(settingsRef.current.profileBackupIds, profileKey)) {
          updateSettings((current) => ({
            profileBackupIds: { ...current.profileBackupIds, [profileKey]: backupId },
          }));
        }
        break;
      case 'auth-required':
        invalidateBackupStatusRequests();
        setAuthSessionTruth(authRequired);
        setAutoBackupAuthPaused(true);
        setAutoBackupChip('paused');
        if (!autoBackupAuthToastShownRef.current) {
          autoBackupAuthToastShownRef.current = true;
          showToast('Auto-backup paused — sign in to resume backups.', 'warning');
        }
        break;
      case 'quota-exceeded':
        // The receipt of the save says it, and the Backup pane has a notice: the new status brings the full quota there.
        setAutoBackupChip('full');
        void readAndApplyBackupStatus('background').catch(() => {});
        break;
      case 'error':
        // Transient / unreachable — silent; retried on the next capture.
        setAutoBackupChip('idle');
        break;
    }
  };

  const resetSettings = () => {
    const defaults = resetAppSettings();
    settingsRef.current = defaults;
    setSettings(defaults);
    const resetConsumption = loadCloudInvitationConsumption();
    cloudInvitationConsumptionRef.current = resetConsumption;
    setCloudInvitationConsumption(resetConsumption);
    setSelectedProfile('');
    setSelectedProfilePath('');
    setProfiles([]);
    refreshProfiles();
    loadInitialData();
  };

  const loadInitialData = async () => {
    invalidateBackupStatusRequests();
    setAuthSessionTruth(INITIAL_AUTH_SESSION_TRUTH);
    setClaimSessionCheckFailed(false);
    setState({
      status: 'loading',
      errorMessage: null,
      errorStderr: null,
      errorCommand: null,
      capabilities: null,
      report: null,
      verify: null,
    });

    setRunLogs('');
    setLogTruncated(false);
    logBufferRef.current = new LogBuffer((logs, truncated) => {
      setRunLogs(prev => prev + logs);
      setLogTruncated(truncated);
    });

    try {
      // Use non-streaming exec for capabilities (one-shot command)
      const capResult = await runEndstateOnce<EndstateEnvelope<EndstateCapabilitiesData>>(
        settings,
        'capabilities',
        []
      );

      if (!capResult.success) {
        setState({
          status: 'error',
          errorMessage: getErrorMessage(capResult.error),
          errorStderr: capResult.stderr || null,
          errorCommand: capResult.error.command || 'endstate capabilities --json',
          capabilities: null,
          report: null,
          verify: null,
        });
        return;
      }

      // Dev-mode: log engine version info for staleness detection
      if (import.meta.env.DEV) {
        const capData = capResult.envelope.data;
        if (capData.gitCommit) {
          console.log(
            `[ENGINE] gitCommit=${capData.gitCommit} dirty=${capData.gitDirty ?? 'unknown'} bootstrapped=${capData.bootstrapTimestamp ?? 'unknown'}`
          );
        } else {
          console.warn(
            '[ENGINE WARNING] No gitCommit in capabilities — likely running stale bootstrapped copy. Consider re-bootstrapping.'
          );
        }
      }

      // Capabilities succeeded - continue with report (also non-streaming)
      const reportResult = await runEndstateOnce<EndstateEnvelope<EndstateReportData>>(
        settings,
        'report',
        []
      );

      let verifyResult: EndstateEnvelope<EndstateVerifyData> | null = null;
      if (selectedProfile && profiles.length > 0) {
        const verificationArgs = ['--profile', selectedProfile];
        if (supportsDestinationChoices(capResult.envelope.data, 'verify')) {
          // An unreadable choices file must not stop the app starting; the setup preview reports it for that profile.
          // The choices file is keyed by the profile path, which the setup preview hashes; selectedProfile is the profile's name.
          const selectedPath = profiles.find(profile => profile.name === selectedProfile)?.path;
          const choices = selectedPath ? await savedDestinationChoices(selectedPath).catch(() => null) : null;
          if (choices?.path) verificationArgs.push('--choices', choices.path);
          else if (selectedPath && !choices) showToast('The check ran without saved setup choices, so skipped apps show as missing. Open the setup to see the error.', 'warning', { id: 'destination-choices-unreadable' });
        }
        const result = await runEndstateOnce<EndstateEnvelope<EndstateVerifyData>>(
          settings,
          'verify',
          verificationArgs
        );
        if (result.success) {
          verifyResult = result.envelope;
        } else if (result.envelope && result.envelope.error?.code === 'VERIFY_FAILED') {
          // Domain failure (missing apps) - still use the envelope data
          // This is NOT a runtime error, just verification found issues
          verifyResult = result.envelope;
        }
      }

      // Success - clear any previous error state
      setState({
        status: 'ready',
        errorMessage: null,
        errorStderr: null,
        errorCommand: null,
        capabilities: capResult.envelope,
        report: reportResult.success ? reportResult.envelope : null,
        verify: verifyResult,
      });

      // Hosted Backup compatibility gate (Phase 8): only expose hosted-backup
      // surfaces when the bundled engine advertises support. Refresh status
      // here on initial boot; subsequent refreshes happen on auth events.
      const supported = capResult.envelope.data?.features?.hostedBackup?.supported === true;
      setHostedBackupSupported(supported);
      const managedCloudAvailable = endstateCloudAvailable(capResult.envelope.data);
      cloudInvitationAvailableRef.current = managedCloudAvailable;
      setCloudInvitationAvailable(managedCloudAvailable);
      // Auto-backup capability gate: stays dark until the engine advertises
      // `backup push --if-changed`. Defaults false when unknown.
      setIfChangedSupported(engineSupportsIfChanged(capResult.envelope.data));
      setRenameSupported(engineSupportsRename(capResult.envelope.data));
      if (supported) {
        try {
          const status = await readAndApplyBackupStatus();
          // Endstate Cloud blocks list reads without an active service state;
          // self-hosted endpoints own their own policy and must still list.
          if (
            status?.signedIn &&
            (capResult.envelope.data?.features?.hostedBackup?.providerKind === 'self-hosted' || status.subscriptionStatus !== 'none')
          ) {
            void backupList(settings)
              .then((data) => setBackupListData(data.backups))
              .catch((err) => {
                // Prefetch failures are silent; the pane re-fetches on mount.
                console.warn('backup list prefetch failed:', err);
              });
          }
        } catch (err) {
          // A status fetch failure should not block the rest of the app —
          // surface a soft warning and leave hostedBackupSupported on so the
          // user can still try the auth pane.
          if (err instanceof BackupCommandError) {
            console.warn('backup status failed:', err.message);
            // Tombstoned keychain from pre-F4 builds (or any other expired
            // session) — gently nudge the user back into the sign-in flow.
            if (err.code === 'AUTH_REQUIRED') {
              invalidateBackupStatusRequests();
              setBackupStatusData(null);
              setAuthSessionTruth(authRequired);
              showToast('Session expired. Please sign in again.', 'info');
            } else {
              setClaimSessionCheckFailed(true);
            }
          } else {
            console.warn('backup status failed:', err);
            setClaimSessionCheckFailed(true);
          }
        }
      } else {
        setBackupStatusData(null);
        setBackupListData(null);
        setAuthSessionTruth(sessionSignedOut);
      }

      // Scheduled setup checks handshake: dark unless the engine advertises
      // features.schedule.supported. When supported, fetch engine-owned
      // schedule status (drives the lines of the start screen), and if the user's persisted
      // preference says enabled, re-assert the task — enable is idempotent
      // (schtasks /F), so this self-heals a deleted task or a moved engine exe.
      const schedSupported = engineSupportsSchedule(capResult.envelope.data);
      const schedAutoPushCapable = engineSupportsScheduleAutoPush(capResult.envelope.data);
      const schedBackupIdCapable = engineSupportsScheduleBackupId(capResult.envelope.data);
      const schedBundleManifestCapable = engineSupportsScheduleBundleManifest(capResult.envelope.data);
      const schedRegistrationBlock = scheduleRegistrationBlock(capResult.envelope.data);
      setScheduleRegistrationBlocked(schedRegistrationBlock);
      setScheduleSupported(schedSupported);
      setScheduleAutoPushCapable(schedAutoPushCapable);
      setScheduleBackupIdCapable(schedBackupIdCapable);
      setScheduleBundleManifestCapable(schedBundleManifestCapable);
      if (schedSupported) {
        try {
          const schedStatus = await refreshScheduleStatus();
          if (!schedStatus) return;
          // Manifest preference: the engine's persisted config first (it is
          // what the task actually verifies against), then the last saved
          // capture. No manifest → nothing to self-heal.
          const manifest = schedStatus.manifest || settings.scheduleManifestPath || undefined;
          if (
            settings.scheduleEnabled &&
            !schedRegistrationBlock &&
            manifest &&
            scheduleBaselineSupported(manifest, schedBundleManifestCapable)
          ) {
            void scheduleEnable(settings, {
              manifest,
              time: settings.scheduleTime,
              autoPush: settings.scheduleAutoPush && schedAutoPushCapable,
              backupId: schedBackupIdCapable
                ? ownEntry(settings.profileBackupIds, profileKeyFor({ path: manifest })) ?? schedStatus.backupId
                : undefined,
            })
              .then(() => refreshScheduleStatus())
              .catch((err) => {
                // Self-heal is best-effort; the Settings toggle still works.
                console.warn('schedule self-heal failed:', err);
              });
          }
        } catch (err) {
          // Status failures must not block boot; the feature simply shows no
          // line on the start screen until the next successful status read.
          console.warn('schedule status failed:', err);
        }
      } else {
        scheduleStatusSequencerRef.current.invalidate();
        setScheduleStatusData(null);
      }
    } catch (err) {
      // Catch any unexpected errors (timeouts, network issues, etc.)
      const fallbackCmd = await buildEngineCommand(settings, ['capabilities', '--json']);
      setState({
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Failed to initialize engine',
        errorStderr: null,
        errorCommand: fallbackCmd.displayCommand,
        capabilities: null,
        report: null,
        verify: null,
      });
    }
  };

  useEffect(() => {
    if (settings.engineMode) {
      loadInitialData();
    }
  }, [settings.engineMode]);

  // Overview-specific handlers that execute in-place without navigation or modals
  const handleCaptureFromOverview = async (at: (outputPath: string) => void, leftOut: readonly string[] = [], withoutKept: readonly string[] = []) => {
    const staysOut = buildExcludeFlagValue(leftOut);
    setIsRunning(true);
    setRunLogs('');
    setLogTruncated(false);
    logBufferRef.current = new LogBuffer((logs, truncated) => {
      setRunLogs(prev => prev + logs);
      setLogTruncated(truncated);
    });

    // Use temp directory for engine output (will be read and discarded)
    const tempDir = await invoke<string>('get_capture_cache_directory');
    if (!tempDir) {
      throw new Error('Failed to determine temp directory');
    }
    
    await ensureDirectory(tempDir);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
    const filename = `capture_${timestamp}${DEFAULT_BUNDLE_EXTENSION}`;
    const outputPath = joinLocalPath(tempDir, filename);
    at(outputPath);

    // Get profiles directory for run artifacts (separate from cache)
    const profilesDir = await loadProfilesDirectory();

    // Create run artifact bundle
    const runId = generateRunId();
    const runBundle = profilesDir ? await createRunBundle(profilesDir, runId) : null;
    const runStartTime = Date.now();

    // Track capture live activity via NDJSON events
    const overviewCaptureEvents: AppEvent[] = [];
    let overviewCapturePhase: EnginePhase = 'capture';
    forgetPrograms();
    
    const captureResult = await runEngineStreaming(
      settings,
      'capture',
      ['--WithConfig', ...(staysOut ? ['--exclude', staysOut] : []), ...(withoutKept.length > 0 ? ['--without-kept', withoutKept.join(',')] : []), '--out', outputPath],
      (event: StreamEvent) => {
        // Collect raw output for Technical Details only
        if (event.type === 'stdout' || event.type === 'stderr') {
          logBufferRef.current?.append(event.data);
        }
      },
      {
        enableNdjsonEvents: true,
        onNdjsonEvent: (ndjsonEvent: StreamingEvent) => {
          // These come while the run waits, so they say nothing about the wait.
          if (isInstalledAppEvent(ndjsonEvent)) return noteProgram(ndjsonEvent);
          followWait(ndjsonEvent);
          if (isPhaseEvent(ndjsonEvent)) {
            overviewCapturePhase = ndjsonEvent.phase;
          } else if (isProgressEvent(ndjsonEvent)) {
            setCaptureStage(ndjsonEvent.stage);
          } else if (isItemEvent(ndjsonEvent)) {
            const appEvent = itemEventToAppEvent(ndjsonEvent, overviewCapturePhase);
            overviewCaptureEvents.push(appEvent);
            throttledSetLiveAppEvents([...overviewCaptureEvents]);
          } else if (isArtifactEvent(ndjsonEvent)) {
            // Render as a distinct muted completion line ("Saved profile
            // bundle"), not an app-style DETECTED status row.
            overviewCaptureEvents.push(artifactEventToAppEvent(ndjsonEvent));
            throttledSetLiveAppEvents([...overviewCaptureEvents]);
          }
        },
      }
    );

    flushLiveUpdates();
    logBufferRef.current?.flush();
    setIsRunning(false);

    const isSuccess = captureResult.envelope?.success === true;
    
    if (!isSuccess) {
      const error = captureResult.envelope?.error;
      const errorMessage = error?.message
        || (captureResult.envelope ? 'Capture failed' : 'Capture result unavailable');

      // INV-CAPTURE-3: Surface ENGINE_CLI_NOT_FOUND with actionable guidance.
      if (error?.code === 'ENGINE_CLI_NOT_FOUND') {
        const legacyHint = 'hint' in error && typeof error.hint === 'string' ? error.hint : undefined;
        throw new Error(error.remediation || legacyHint || 'Engine CLI not found. Configure Engine path in Settings.');
      }
      if (error) {
        throw new EngineEnvelopeError({ ...error, message: errorMessage });
      }

      throw new Error(errorMessage);
    }

    // Get envelope data from engine response
    const envelopeData = captureResult.envelope?.data as EndstateCaptureData | undefined;
    
    // DEV INVESTIGATION: Log raw capture envelope to determine if bug is GUI or Engine
    if (import.meta.env.DEV) {
      console.log(
        '[CAPTURE] envelope.data keys:',
        captureResult.envelope?.data
          ? Object.keys(captureResult.envelope.data as object)
          : null
      );
      console.log(
        '[CAPTURE] appsIncluded length:',
        (captureResult.envelope?.data as EndstateCaptureData | undefined)?.appsIncluded?.length ?? 'undefined/null'
      );
      console.log(
        '[CAPTURE] counts:',
        (captureResult.envelope?.data as EndstateCaptureData | undefined)?.counts
      );
      console.log(
        '[CAPTURE] outputPath from envelope:',
        (captureResult.envelope?.data as EndstateCaptureData | undefined)?.outputPath
      );
    }
    
    // Show warning toast if fallback capture was used
    if (envelopeData?.captureWarnings?.includes('WINGET_EXPORT_FAILED_FALLBACK_USED')) {
      showToast('Winget export failed; captured winget-managed apps only.', 'warning');
    }
    
    // CANONICAL SOURCE (Option A): envelope.data.appsIncluded is the ONLY truth
    // No NDJSON fallback - if appsIncluded is empty, report 0 apps captured
    const appsIncluded = envelopeData?.appsIncluded ?? [];
    const capturedCount = appsIncluded.length;
    
    // Dev warning: detect potential engine bug where counts.included > 0 but appsIncluded empty
    if (import.meta.env.DEV && (envelopeData?.counts?.included ?? 0) > 0 && appsIncluded.length === 0) {
      console.warn('[DEV] Engine reported counts.included > 0 but appsIncluded is empty. This may indicate an engine bug.');
    }

    // Persist run artifacts (logs, diagnostics, summary)
    if (runBundle) {
      const durationMs = Date.now() - runStartTime;
      const logContent = captureResult.stdout + '\n\n=== STDERR ===\n\n' + captureResult.stderr;
      await writeLog(runBundle, logContent);
      
      const diagnostics = generateDiagnosticsText({
        command: 'capture',
        mode: 'capture',
        outputPath,
        counts: { captured: capturedCount },
        apps: envelopeData?.appsIncluded?.map(a => a.id),
      });
      await writeDiagnostics(runBundle, diagnostics);
      
      await writeSummary(runBundle, {
        runId,
        command: 'capture',
        mode: 'capture',
        timestamp: new Date().toISOString(),
        outcome: isSuccess ? 'success' : 'failed',
        counts: { captured: capturedCount },
        durationMs,
        artifactPaths: {
          logFile: runBundle.logPath,
          eventsFile: runBundle.eventsPath,
        },
      });
    }

    // Update state with results
    const captureEvent: LifecycleEvent = {
      timestamp: new Date().toISOString(),
      success: true,
      summary: { total: capturedCount },
      artifactPaths: runBundle ? {
        logFile: runBundle.logPath,
        eventsFile: runBundle.eventsPath,
        bundleDir: runBundle.directory,
      } : undefined,
    };
    const newLifecycleState = recordLifecycleEvent('capture', captureEvent);
    setLifecycleState(newLifecycleState);
    
    // Get app list from canonical source (appsIncluded)
    const appsList = appsIncluded.map(a => a.id);
    
    // Enrich appsIncluded with display names from streaming events.
    // The envelope often omits `name` but the NDJSON item events carry it.
    const streamingNameMap = new Map<string, string>();
    for (const ev of overviewCaptureEvents) {
      if (ev.name && ev.app) streamingNameMap.set(ev.app, ev.name);
    }
    const enrichedAppsIncluded = appsIncluded.map(a => ({
      ...a,
      name: a.name || streamingNameMap.get(a.id),
    }));

    // Read manifest content from temp file
    // The engine may write to a different path than --out (e.g. ZIP format in Profiles dir),
    // so we try multiple sources: --out path, envelope outputPath, then construct from envelope data.
    let draftText = '';
    const envelopeOutputPath = envelopeData?.outputPath;

    // Try 1: Read from the GUI-specified --out path (.jsonc)
    try {
      draftText = await invoke<string>('read_text_file', { path: outputPath });
    } catch {
      // File not found at --out path - try envelope's outputPath if different and is .jsonc
      if (envelopeOutputPath && envelopeOutputPath !== outputPath && envelopeOutputPath.endsWith('.jsonc')) {
        try {
          draftText = await invoke<string>('read_text_file', { path: envelopeOutputPath });
        } catch {
          // Also not readable
        }
      }
    }

    // Try 2: If still empty and engine output is ZIP (bundle with configs), construct manifest from envelope data
    if (!draftText && appsIncluded.length > 0) {
      if (import.meta.env.DEV) {
        console.log('[CAPTURE] Output file not readable, constructing manifest from envelope data');
      }
      const manifest = {
        version: '1.0',
        apps: appsIncluded.map(a => ({ source: a.source, id: a.id })),
      };
      draftText = JSON.stringify(manifest, null, 2);
    }

    // A computer without apps is an answer, and the screen says so. No list and no file is none.
    if (envelopeData?.appsIncluded === undefined && isEmptyCapture(draftText, envelopeData, envelopeOutputPath)) {
      throw new Error('Capture output is empty or invalid. Please try again.');
    }

    // DEV INVESTIGATION: Log draftText to see if manifest contains apps
    if (import.meta.env.DEV) {
      console.log('[CAPTURE] draftText length:', draftText.length);
      console.log('[CAPTURE] outputPath:', outputPath);
      console.log('[CAPTURE] envelope outputPath:', envelopeOutputPath);
    }

    // Preserve ZIP bundles for the completed SaveFlow result: Save and Hosted
    // Backup consume the engine-owned path after capture returns. Startup cache
    // cleanup remains the safety net for abandoned bundles.
    if (shouldDeleteCaptureArtifact(import.meta.env.DEV, envelopeData?.outputFormat)) {
      try {
        await invoke('delete_file_silent', { path: outputPath });
      } catch {
        // Ignore cleanup errors
      }
    }
    
    // Return structured result with draft text and canonical app list for modal
    // INVARIANT: count, apps, and appsIncluded ALL derive from envelope.data.appsIncluded
    return { count: capturedCount, draftText, apps: appsList, appsIncluded: enrichedAppsIncluded, envelopeData };
  };

  /** Without the word of the engine, no page names an extension or a tool, and no run asks for one. */
  const knowsAdditions = state.capabilities?.data?.features?.additions === true;

  const handlePreviewFromOverview = async (profile: DiscoveredProfile, { scope, file: knownFile, destinationChoices }: SetupPreviewOptions) => {
    if (profile.availability === 'online-only') {
      throw new Error('Make this setup available locally in your sync app first.');
    }
    const profileName = profile.name;
    const profilePath = profile.path;
    if (setupRowsRef.current?.profilePath !== profilePath) setupRowsRef.current = null;
    const savedChoices = supportsDestinationChoices(state.capabilities?.data, 'apply')
      ? await savedDestinationChoices(profilePath, destinationChoices)
      : undefined;
    const ownWord = manifestEntriesWord(state.capabilities?.data);
    const scopeOfPreview = scope ? scopeArgs(scope, 'apply') : [];
    // Each command looks at the whole computer, so one that says it all is enough.
    const isOneLook = !knownFile && state.capabilities?.data?.features?.previewNetworkPaths === true;
    const setupPlan = knownFile ?? (isOneLook ? undefined : await readSetupPlan(settings, profilePath, savedChoices?.path));

    setIsRunning(true);
    setRunLogs('');
    setLogTruncated(false);
    logBufferRef.current = new LogBuffer((logs, truncated) => {
      setRunLogs(prev => prev + logs);
      setLogTruncated(truncated);
    });
    applyLineBufferRef.current = new StreamingLineBuffer();

    // Create run artifact bundle
    const dir = await loadProfilesDirectory();
    if (!dir) {
      throw new Error('Failed to determine profiles directory');
    }
    const runId = generateRunId();
    const runBundle = await createRunBundle(openedFolderOf(profilePath) ?? dir, runId);
    const runStartTime = Date.now();

    // Track preview live activity via NDJSON events
    const previewAppEvents: AppEvent[] = [];
    // A preview is always a dry run, so its rows start in the plan phase.
    let previewPhase: EnginePhase = 'plan';

    const previewArgs = ['--profile', profilePath, '--dry-run', '--show-left-out', ...(setupPlan ? ['--expect-manifest-hash', setupPlan.manifestHash] : [])];
    if (savedChoices?.path) previewArgs.push('--choices', savedChoices.path);
    previewArgs.push(...scopeOfPreview);

    const applyResult = await runEngineStreaming<EndstateApplyData>(
      settings,
      'apply',
      previewArgs,
      (event: StreamEvent) => {
        // Collect raw output for Technical Details only
        if (event.type === 'stdout' || event.type === 'stderr') {
          logBufferRef.current?.append(event.data);
        }
      },
      {
        enableNdjsonEvents: true,
        onNdjsonEvent: (ndjsonEvent: StreamingEvent) => {
          followWait(ndjsonEvent);
          if (isPhaseEvent(ndjsonEvent)) {
            previewPhase = ndjsonEvent.phase;
          } else if (isItemEvent(ndjsonEvent)) {
            const appEvent = itemEventToAppEvent(ndjsonEvent, previewPhase);
            previewAppEvents.push(appEvent);
            // Bounded buffer: keep up to 2000 events for scrollback
            throttledSetLiveAppEvents(previewAppEvents.length > 2000 ? previewAppEvents.slice(-2000) : [...previewAppEvents]);
            if (appEvent.kind === 'home-manager' || appEvent.kind === 'addition') return;
            const uiStatus = getPhaseAwareStatusForEvent({
              statusKey: appEvent.statusKey || 'skipped',
              phase: 'apply',
              reason: appEvent.reason,
            });
            throttledSetProgress('setup', {
              message: 'Looking at this computer',
              detail: `${uiStatus.longLabel}: ${plainName(ndjsonEvent.name, ndjsonEvent.id)}`
            });
          }
        },
      }
    );

    // Flush any pending throttled updates before processing result
    flushLiveUpdates();

    logBufferRef.current?.flush();
    applyLineBufferRef.current?.clear();
    setIsRunning(false);

    // Envelope counts are source of truth; fall back to actions array.
    // No streaming counter fallback — those are unreliable (inflated by plan/verify phases).
    const envelopeData = applyResult.envelope?.data;
    const previewSuccess = applyResult.envelope?.success === true;
    const previewError = applyResult.envelope?.error;
    // A preview that failed can have settings to show, and no apps. Without the hash of the file its error is all there is.
    const hasConfigTerminalData = (envelopeData?.configResolutions?.length ?? 0) > 0 && (!!setupPlan || !!envelopeData?.manifest?.hash);
    const answered = previewSuccess || !hasConfigTerminalData ? envelopeData : { ...envelopeData, actions: envelopeData?.actions ?? [] };
    let inspection;
    if (!knownFile && (previewSuccess || hasConfigTerminalData) && state.capabilities?.data?.features?.profileInspection === true) {
      checkPreview(answered);
      // Applying a choice replaces the action's name. Keep the saved names before someone picks a replacement.
      const hasReplacements = answered.actions.some(({ mapping }) =>
        mapping?.outcome === 'stand_in' || mapping?.suggestions?.some(({ sameApp }) => !sameApp));
      if (hasReplacements || needsModuleNames(answered)) {
        inspection = await inspectProfileContents(settings, profilePath).catch(() => undefined);
      }
    }
    const answer = previewSuccess || hasConfigTerminalData ? answerOf(answered, knownFile ?? {
      ...(setupPlan ?? setupPlanOf(answered ?? {})),
      ownWord,
      moduleNames: moduleNamesOf(envelopeData ?? {}, inspection),
      savedApps: inspection?.apps,
      configModuleMap: envelopeData?.configModuleMap,
      packageModuleMap: envelopeData?.packageModuleMap,
      ...(knowsAdditions ? { additions: envelopeData?.additions } : {}),
      runningOnUnix: isUnixHost(hostOs),
    }) : undefined;
    const previewRows = answer?.actions ?? [];
    setupRowsRef.current = { profilePath, rows: previewRows };
    const installed = previewRows.filter(a => a.status === 'to_install' || a.status === 'installed').length;
    const alreadyPresent = previewRows.filter(a => a.status === 'present').length;

    // Persist run artifacts (logs, diagnostics, summary)
    if (runBundle) {
      const durationMs = Date.now() - runStartTime;
      const logContent = applyResult.stdout + '\n\n=== STDERR ===\n\n' + applyResult.stderr;
      await writeLog(runBundle, logContent);

      const diagnostics = generateDiagnosticsText({
        command: 'apply',
        mode: 'preview',
        profileName: profileName,
        profilePath: profilePath,
        counts: { installed, alreadyPresent },
      });
      await writeDiagnostics(runBundle, diagnostics);
      
      await writeSummary(runBundle, {
        runId,
        command: 'apply',
        mode: 'preview',
        timestamp: new Date().toISOString(),
        profileName: profileName,
        profilePath: profilePath,
        outcome: applyResult.envelope ? (previewSuccess ? 'success' : 'failed') : 'unknown',
        counts: { installed, alreadyPresent },
        durationMs,
        artifactPaths: {
          logFile: runBundle.logPath,
          eventsFile: runBundle.eventsPath,
        },
      });
    }

    // Record lifecycle event
    const previewEvent: LifecycleEvent = {
      timestamp: new Date().toISOString(),
      profile: profileName,
      profilePath: profilePath,
      success: previewSuccess,
      summary: { installed, alreadyPresent },
      artifactPaths: runBundle ? {
        logFile: runBundle.logPath,
        eventsFile: runBundle.eventsPath,
        bundleDir: runBundle.directory,
      } : undefined,
    };
    // A look at a save with a password leaves nothing behind.
    if (!openedFolderOf(profilePath)) setLifecycleState(recordLifecycleEvent('preview', previewEvent));

    setOverviewActionProgress('setup', {
      message: `${installed} to install, ${alreadyPresent} already here`
    });

    if (!answer) {
      if (previewError) {
        throw new EngineEnvelopeError(previewError);
      }
      throw new Error(applyResult.envelope ? 'Endstate could not look at this computer' : 'Endstate gave no answer');
    }

    return {
      ...answer,
      success: previewSuccess,
      error: previewError,
      destinationChoices: savedChoices?.apps,
      destinationChoicesPath: savedChoices?.path ?? undefined,
    };
  };

  const handleApplyFromOverview = async (
    profile: DiscoveredProfile,
    restoreOptions: ApplyRestoreOptions,
  ) => {
    if (profile.availability === 'online-only') {
      throw new Error('Make this setup available locally in your sync app first.');
    }
    const profileName = profile.name;
    const profilePath = profile.path;
    const scopeOfRun = scopeArgs(restoreOptions, 'apply');

    setIsRunning(true);
    setRunLogs('');
    setLogTruncated(false);
    logBufferRef.current = new LogBuffer((logs, truncated) => {
      setRunLogs(prev => prev + logs);
      setLogTruncated(truncated);
    });
    applyLineBufferRef.current = new StreamingLineBuffer();

    // Create run artifact bundle
    const dir = await loadProfilesDirectory();
    if (!dir) {
      throw new Error('Failed to determine profiles directory');
    }
    const runId = generateRunId();
    const runBundle = await createRunBundle(openedFolderOf(profilePath) ?? dir, runId);
    const runStartTime = Date.now();

    // Track apply live activity via NDJSON events
    const appEventList: AppEvent[] = [];
    const configProgressEvents: ConfigProgressEvent[] = [];
    const appEventIndex = new Map<string, number>();
    /** The rows that are no app. Their keys can be the same as the id of an app. */
    const otherEventIndex = new Map<string, number>();
    // Engine display-name context for restore rows. Sourced from the preview
    // envelope (threaded via restore options); absent context degrades to
    // `<module-id> · <basename>` — never the raw copy-spec.
    const restoreRowContext: RestoreRowContext = {
      configModuleMap: restoreOptions.configModuleMap,
      restoreModulesAvailable: restoreOptions.restoreModulesAvailable,
    };
    const counters = { installed: 0, alreadyPresent: 0, skipped: 0, failed: 0 };
    const verifyCounters = { confirmed: 0, missing: 0, total: 0 };
    const setupRows = setupRowsRef.current?.profilePath === profilePath ? setupRowsRef.current : null;
    const findRow = rowFinder(setupRows?.rows ?? []);
    const countedRows = new Set<ApplyAction>();
    const verifiedRows = new Set<ApplyAction>();
    /** What the events said it installed, and the engine's name of the run. The check afterwards calls these apps present. */
    const installedSoFar = new Map<ApplyAction | string, ApplyAction>();
    /** The extensions and tools that came, by what the events call them. */
    const addedSoFar = new Map<string, AdditionRow>();
    let toldRunId: string | undefined;
    let currentPhase: EnginePhase = 'apply';
    const keeper = runBundle && !settings.dryRunEnabled ? new RunSummaryKeeper(runBundle) : null;
    /** What came so far, for the history of a person whose computer goes off before the end. */
    const keepWhatCame = () => keeper?.note(() => ({
      runId, stateRunId: toldRunId, command: 'apply', mode: 'apply', timestamp: new Date().toISOString(), profileName, profilePath,
      outcome: 'unknown', dryRun: false, unfinished: true,
      // The engine takes settings back that it could not finish, so nothing here says that they came. Without the switch for them, none did.
      ...setupRecord({ rows: [...installedSoFar.values()], events: appEventList, additions: [...addedSoFar.values()], modules: restoreOptions.restoreModulesAvailable }), restored: applyArgs.includes('--enable-restore') ? undefined : false, settingsOf: [], lockedPath: lockedFileOf(profilePath),
    }));

    // Build apply command args with optional restore flags
    const applyArgs = ['--profile', profilePath, '--expect-manifest-hash', restoreOptions.manifestHash];
    if (restoreOptions.destinationChoicesPath) {
      applyArgs.push('--choices', restoreOptions.destinationChoicesPath);
    }
    // Honor the user's "dry run" preference. Without this the Setup-flow
    // Apply button silently runs a real install (triggering UAC + winget
    // installs) even when settings.dryRunEnabled is true — the preview
    // path at line 1492 already passes --dry-run unconditionally; this
    // path was missing the equivalent setting-driven flag.
    if (settings.dryRunEnabled) {
      applyArgs.push('--dry-run');
    }
    applyArgs.push(...scopeOfRun);
    if (!settings.dryRunEnabled && knowsAdditions) applyArgs.push(...additionArgs(restoreOptions));
    // Set only when the setup flow asked about the one-time setup, so an engine
    // that reports no such setup gets the arguments it always got.
    if (restoreOptions.backendSetup) {
      applyArgs.push(restoreOptions.backendSetup === 'consent' ? '--bootstrap-backends' : '--no-bootstrap');
    }
    // Restore rows stream before the envelope arrives, so live rows take the
    // dry-run flag this run was started with; the envelope's flag replaces it
    // on the finished rows below.
    const requestedDryRun = applyArgs.includes('--dry-run');
    /** Shows a row that is no app. A later event of the same thing takes its place. */
    const keepRow = (row: AppEvent) => {
      const index = otherEventIndex.get(row.app);
      if (index !== undefined) {
        appEventList[index] = row;
      } else {
        otherEventIndex.set(row.app, appEventList.length);
        appEventList.push(row);
      }
      throttledSetLiveAppEvents(
        appEventList.length > 2000 ? appEventList.slice(-2000) : [...appEventList],
        { ...counters }
      );
    };
    if (!requestedDryRun) await keepForSetup(profilePath);
    const applyResult = await runEngineStreaming<EndstateApplyData>(
      settings,
      'apply',
      applyArgs,
      (event: StreamEvent) => {
        // Collect raw output for Technical Details only
        if (event.type === 'stdout' || event.type === 'stderr') {
          logBufferRef.current?.append(event.data);
        }
      },
      {
        enableNdjsonEvents: true,
        onNdjsonEvent: (ndjsonEvent: StreamingEvent) => {
          followWait(ndjsonEvent);
          toldRunId = ndjsonEvent.runId || toldRunId;
          // Handle phase transitions
          if (isPhaseEvent(ndjsonEvent)) {
            const newPhase = ndjsonEvent.phase;
            if (currentPhase === 'apply' && newPhase === 'verify') {
              throttledSetProgress('setup', {
                message: 'Verifying installation…',
                detail: undefined,
                phase: 'verify'
              });
            }
            currentPhase = newPhase;
          } 
          // Handle item events
          else if (isItemEvent(ndjsonEvent)) {
            const appEvent = itemEventToAppEvent(ndjsonEvent, currentPhase);
            if (appEvent.kind === 'home-manager') {
              keepRow(appEvent);
              throttledSetProgress('setup', { message: HOME_MANAGER_CONFIGURATION, detail: appEvent.secondary, phase: 'apply' });
              return;
            }
            if (appEvent.kind === 'addition') {
              keepRow(appEvent);
              throttledSetProgress('setup', { message: 'Installing extensions and tools', detail: appEvent.name, phase: 'apply' });
              if (appEvent.statusKey === 'installed') {
                const [kind] = ndjsonEvent.id.split(':', 1);
                addedSoFar.set(ndjsonEvent.id, { kind, name: ndjsonEvent.id.slice(kind.length + 1), status: 'installed' });
                keepWhatCame();
              }
              return;
            }
            const found = findRow(appEvent);
            const joinedRow = found?.entries || found?.thisApp ? found : undefined;
            // An app with two packages is one app here too, as in the counts below.
            if (appEvent.statusKey === 'installed' && !isConfigOnlyApp(appEvent) && !joinedRow?.thisApp) {
              const { id, driver } = ndjsonEvent;
              const name = joinedRow?.name ?? ndjsonEvent.name ?? found?.name;
              installedSoFar.set(joinedRow ?? id, { ...(found ?? { id, ref: id, driver }), name: name || id, status: 'installed' } as ApplyAction);
              keepWhatCame();
            }
            // Another source of the app, or this running app, has it here: this entry's skip is not news.
            // A skip that the person or the run caused is, so only the two that another source covers count.
            const covered = !!joinedRow && appEvent.statusKey === 'skipped' && (joinedRow.thisApp
              || (joinedRow.status !== 'skipped'
                && (appEvent.reason === 'duplicate_package' || !!appEvent.reason?.startsWith('unsupported_on_'))));
            const tally = () => {
              // Config-only synthesized apps belong to the "Settings only"
              // section and are excluded from every app counter on the results
              // screen. Counting them here let the in-progress total run ahead
              // of the final one — "97 already present" during a run that ended
              // reporting 91 apps.
              if (isConfigOnlyApp(appEvent) || (covered && !joinedRow.thisApp)) return;
              if (joinedRow) {
                if (countedRows.has(joinedRow)) return;
                countedRows.add(joinedRow);
              }
              const statusKey = joinedRow?.thisApp ? 'present' : appEvent.statusKey;
              if (statusKey === 'installed') counters.installed++;
              else if (statusKey === 'present') counters.alreadyPresent++;
              else if (statusKey === 'skipped') counters.skipped++;
              else if (statusKey === 'failed') counters.failed++;
            };
            
            // Update or append event
            const existingIndex = appEventIndex.get(ndjsonEvent.id);
            if (existingIndex !== undefined) {
              const existing = appEventList[existingIndex];
              // Update counters on status change
              const isFinal = ['installed', 'present', 'skipped', 'failed'].includes(appEvent.statusKey || '');
              const wasNonFinal = existing.statusKey === 'installing' || existing.statusKey === 'to_install';
              if (isFinal && wasNonFinal) tally();
              appEventList[existingIndex] = appEvent;
            } else {
              // New item — also count if it arrives directly in a final state
              // (CLI may skip non-final events for fast-resolved items)
              const isFinal = ['installed', 'present', 'skipped', 'failed'].includes(appEvent.statusKey || '');
              if (isFinal) tally();
              appEventIndex.set(ndjsonEvent.id, appEventList.length);
              appEventList.push(appEvent);
            }
            
            // Track verify phase counters separately
            if (currentPhase === 'verify' && !(joinedRow && verifiedRows.has(joinedRow))) {
              if (joinedRow) verifiedRows.add(joinedRow);
              verifyCounters.total++;
              if (appEvent.statusKey === 'present' || appEvent.statusKey === 'installed') {
                verifyCounters.confirmed++;
              } else if (appEvent.statusKey === 'to_install' || appEvent.statusKey === 'failed') {
                verifyCounters.missing++;
              }
            }
            
            // Update live events for UI (throttled for smooth drip)
            throttledSetLiveAppEvents(
              appEventList.length > 2000 ? appEventList.slice(-2000) : [...appEventList],
              { ...counters }
            );
            
            // Build progress message based on current phase
            if (covered) return;
            const uiStatus = getPhaseAwareStatusForEvent({
              statusKey: appEvent.statusKey || 'skipped',
              phase: currentPhase === 'verify' ? 'verify' : 'apply',
              reason: appEvent.reason,
            });
            
            if (currentPhase === 'verify') {
              // Verify phase: show verify progress counter
              const manifestTotal = counters.installed + counters.alreadyPresent + counters.skipped + counters.failed;
              const verifyProgress = manifestTotal > 0 
                ? `Verifying… ${verifyCounters.total}/${manifestTotal}`
                : `Verifying… (${verifyCounters.total} checked)`;
              throttledSetProgress('setup', {
                message: `${uiStatus.longLabel}: ${plainName(ndjsonEvent.name, ndjsonEvent.id)}`,
                detail: verifyProgress,
                phase: 'verify'
              });
            } else {
              // Apply phase: show apply counters
              const parts: string[] = [];
              if (counters.installed > 0) parts.push(`${counters.installed} installed`);
              if (counters.alreadyPresent > 0) parts.push(`${counters.alreadyPresent} already here`);
              if (counters.skipped > 0) parts.push(`${counters.skipped} skipped`);
              if (counters.failed > 0) parts.push(`${counters.failed} failed`);
              const counterText = parts.join(' · ') || 'Working…';

              throttledSetProgress('setup', {
                message: `${uiStatus.longLabel}: ${plainName(ndjsonEvent.name, ndjsonEvent.id)}`,
                detail: counterText,
                phase: 'apply'
              });
            }
          }
          // Config events are transient progress only. Final compatibility and
          // restore state comes from the stdout envelope below.
          else if (isConfigResolutionEvent(ndjsonEvent) || isConfigMigrationEvent(ndjsonEvent)) {
            pushBounded(configProgressEvents, ndjsonEvent, MAX_LIVE_CONFIG_EVENTS);
            setLiveConfigEvents([...configProgressEvents]);
          }
          // Handle restore-item events. The transitional (`restoring`) and
          // terminal (`restored`/`skipped`/`failed`) events share a stable
          // identity, so they UPDATE one row in place (mirroring how app items
          // reconcile via appEventIndex) instead of appending a duplicate. The
          // row carries the engine-provided module display name + file basename,
          // never the raw copy-spec.
          else if (isRestoreItemEvent(ndjsonEvent)) {
            keepRow(restoreEventToAppEvent(ndjsonEvent, restoreRowContext, { preview: requestedDryRun }));

            // Counted from the rows themselves, so the line matches the feed.
            throttledSetProgress('setup', {
              message: requestedDryRun ? 'Checking your settings\u2026' : 'Restoring your settings\u2026',
              detail: formatRestoreCounts(countRestoreOutcomes(appEventList), { preview: requestedDryRun }) || undefined,
              phase: 'apply',
            });
          }
        },
      }
    );

    // Flush any pending throttled updates before processing result
    flushLiveUpdates();

    logBufferRef.current?.flush();
    applyLineBufferRef.current?.clear();
    setIsRunning(false);

    await keeper?.end();

    // Process result - envelope is source of truth
    const envelopeData = applyResult.envelope?.data;
    // actions[] is the apply envelope's per-app result array and its
    // authoritative final state. It was previously reconciled against
    // `envelopeData.items`, a field the apply envelope has never carried
    // (`items` belongs to `generations`), so reconciliation silently never ran
    // and stale plan-phase statuses survived into the results screen.
    const envelopeActions = envelopeData?.actions ?? [];
    checkApplyActions(envelopeActions);
    // One row and one count per app, as in the preview.
    const rows = joinAppActions(envelopeActions, {
      configModuleMap: envelopeData?.configModuleMap,
      packageModuleMap: envelopeData?.packageModuleMap,
      runningOnUnix: isUnixHost(hostOs),
    });

    // CRITICAL: Reconcile live activity with final envelope
    // This ensures "Working..." entries are updated to their final status (Failed, Installed, etc.)
    // The envelope's dry-run flag is authoritative for the finished app and restore rows.
    const dryRun = envelopeData?.dryRun ?? requestedDryRun;
    const finishedRows = reconcileLiveActivity(appEventList.filter(({ kind }) => kind !== 'addition'), envelopeActions, dryRun).map((event) =>
      event.kind === 'restore' && event.preview !== dryRun ? { ...event, preview: dryRun } : event,
    );
    const reconciledEvents = applyResult.envelope ? settleHomeManager(finishedRows, envelopeData?.homeManager) : [];
    // Bounded buffer: keep up to 2000 events for scrollback
    setLiveAppEvents(reconciledEvents.length > 2000 ? reconciledEvents.slice(-2000) : reconciledEvents);

    // Derived from actions[]; `summary` corroborates but is app-agnostic.
    // No streaming counter fallback — those are unreliable (inflated by plan/verify phases).
    let installed: number, alreadyPresent: number, failed: number, skipped: number;
    if (rows.length > 0) {
      installed = rows.filter(a => a.status === 'installed').length;
      alreadyPresent = rows.filter(a => a.status === 'present').length;
      failed = rows.filter(a => a.status === 'failed').length;
      skipped = rows.filter(a => a.status === 'skipped').length;
    } else {
      console.error('[APPLY] Envelope carried no actions[] — cannot derive reliable totals. Raw envelope:', applyResult.envelope);
      installed = 0;
      alreadyPresent = 0;
      failed = 0;
      skipped = 0;
    }

    setLiveCounters({ installed, alreadyPresent, skipped, failed });

    // Determine success: envelope.success is authoritative
    // Partial failure = success:false but error:null with failed > 0
    const isSuccess = applyResult.envelope?.success === true;
    const outcome = applyResult.envelope ? envelopeData?.outcome : 'unknown';
    const outcomeUnknown = isUnknownApplyOutcome(outcome);
    const runOutcome = outcomeUnknown ? 'unknown'
      : outcome === 'partial' || outcome === 'failed' ? outcome
        : isSuccess ? (failed > 0 ? 'partial' : 'success') : 'failed';
    const isPartialFailure = !isSuccess && applyResult.envelope?.error === null && failed > 0;
    const hasConfigTerminalData = (envelopeData?.configResolutions?.length ?? 0) > 0;
    
    // A failed config-generation command can still carry the canonical terminal
    // resolution/rollback rows. Preserve that structured result for the GUI;
    // hard failures without terminal data keep the existing error path.
    const hasMachineStateResult = outcome !== undefined || (envelopeData?.settings?.length ?? 0) > 0;
    const hasStopped = !isSuccess && !isPartialFailure && !hasConfigTerminalData && !hasMachineStateResult;
    // Without rows from the engine, its events say what the run did before it ended.
    const onlyEvents = rows.length === 0 && !isSuccess;
    // The engine ended while it wrote settings, or does not say how that ended. Then nobody knows whether some came.
    const settingsUnsaid = applyArgs.includes('--enable-restore') && (onlyEvents || outcomeUnknown) && !hasConfigTerminalData && !envelopeData?.settings?.length;
    const hasBegunSettings = appEventList.some(({ kind, restoreStatus }) => kind === 'restore' && restoreStatus === 'restoring');
    const record = setupRecord({
      settingsUnsaid,
      additions: envelopeData?.additions ?? [...addedSoFar.values()],
      rows: onlyEvents ? [...installedSoFar.values()] : rows, events: onlyEvents ? appEventList : reconciledEvents,
      resolutions: envelopeData?.configResolutions, settings: envelopeData?.settings, modules: restoreOptions.restoreModulesAvailable,
    });

    // Persist run artifacts (logs, diagnostics, summary). A run that stopped before it did anything is no setup.
    if (runBundle && (!hasStopped || !!record.apps?.length || !!record.additions?.length || record.restored || (settingsUnsaid && hasBegunSettings))) {
      const durationMs = Date.now() - runStartTime;
      const logContent = applyResult.stdout + '\n\n=== STDERR ===\n\n' + applyResult.stderr;
      await writeLog(runBundle, logContent);
      const counts = { installed: onlyEvents ? record.apps!.length : installed, alreadyPresent, skipped, failed };
      
      const diagnostics = generateDiagnosticsText({
        command: 'apply',
        mode: 'apply',
        profileName: profileName,
        profilePath: profilePath,
        counts,
      });
      await writeDiagnostics(runBundle, diagnostics);

      await writeSummary(runBundle, {
        runId,
        command: 'apply',
        mode: 'apply',
        timestamp: new Date().toISOString(),
        profileName: profileName,
        profilePath: profilePath,
        outcome: runOutcome,
        counts,
        durationMs,
        artifactPaths: {
          logFile: runBundle.logPath,
          eventsFile: runBundle.eventsPath,
        },
        stateRunId: envelopeData?.stateRunId ?? (onlyEvents ? toldRunId : undefined),
        dryRun,
        unfinished: hasStopped || outcomeUnknown || undefined,
        lockedPath: lockedFileOf(profilePath),
        ...record,
      });
    }
    
    if (hasStopped) {
      if (applyResult.envelope?.error) {
        throw new EngineEnvelopeError(applyResult.envelope.error);
      }
      throw new Error('The setup did not finish');
    }

    // Record lifecycle event
    const applyEvent: LifecycleEvent = {
      timestamp: new Date().toISOString(),
      profile: profileName,
      profilePath: profilePath,
      success: isSuccess,
      summary: { installed, alreadyPresent, failed },
      artifactPaths: runBundle ? {
        logFile: runBundle.logPath,
        eventsFile: runBundle.eventsPath,
        bundleDir: runBundle.directory,
      } : undefined,
    };
    const newState = recordLifecycleEvent('apply', applyEvent);
    setLifecycleState(newState);
    
    // Update progress message based on outcome
    if (outcomeUnknown) {
      setOverviewActionProgress('setup', { message: 'Setup result unknown' });
    } else if (failed > 0) {
      setOverviewActionProgress('setup', { 
        message: `${installed} installed, ${failed} failed`,
        detail: `${alreadyPresent} already here`
      });
    } else {
      setOverviewActionProgress('setup', { 
        message: `${installed} installed, ${alreadyPresent} already here` 
      });
    }
    
    const configModuleMapResult = envelopeData?.configModuleMap;
    const showMoveReminder = !dryRun
      && new Set(envelopeActions.filter(({ standsFor, selected }) => !standsFor && selected !== false).map(({ id }) => id)).size > 1;

    return {
      success: isSuccess,
      // Carried through so the results surface can distinguish a preview from a
      // real apply. The engine has always reported this; nothing read it, which
      // is how a dry run rendered as "Setup complete".
      dryRun,
      showMoveReminder,
      installed, alreadyPresent, failed, skipped,
      profile: profileName,
      appEvents: joinAppEvents(reconciledEvents, rows, envelopeData?.configModuleMap),
      actions: rows,
      configModuleMap: configModuleMapResult,
      restoreItems: envelopeData?.restoreItems,
      restoreModulesAvailable: envelopeData?.restoreModulesAvailable,
      configResolutions: envelopeData?.configResolutions,
      configResolutionSummary: envelopeData?.configResolutionSummary,
      staying: envelopeData?.staying,
      unread: envelopeData?.unread,
      homeManager: envelopeData?.homeManager,
      warnings: warningsApart(envelopeData?.warnings, rows),
      outcome,
      stateRunId: envelopeData?.stateRunId,
      settings: envelopeData?.settings,
      additions: knowsAdditions ? envelopeData?.additions : undefined,
      error: applyResult.envelope?.error,
    };
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(true);
      }
      // Ctrl+, opens Settings (emergency shortcut)
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        void handleNavigate('settings');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // The form stands in the place of the saves online for a person who is not signed in. It is a page of its own, because
  // nothing may take it away while it holds a recovery key that is not kept yet.
  const needsSignIn = currentPage === 'backup' && hostedBackupSupported && backupSessionView === 'signed-out';
  useEffect(() => {
    if (!needsSignIn) return;
    setAuthInitialTab('sign-in');
    setCurrentPage('auth');
  }, [needsSignIn]);

  if (!settings.engineMode) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-background">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Welcome to Endstate GUI</CardTitle>
            <CardDescription>Please configure your endstate engine to get started.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => setCurrentPage('settings')}>
              Open Settings
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (state.status === 'loading') {
    return (
      <div className="flex h-screen bg-background overflow-hidden">
        <div className="flex-1 flex flex-col overflow-hidden">
          <header className="h-16 border-b border-border bg-panel px-6 flex items-center">
            <div className="h-4 w-4 bg-muted rounded animate-pulse" />
          </header>
          <main className="flex-1 overflow-auto">
            <div className="max-w-3xl mx-auto p-6 space-y-8">
              {/* Skeleton profile bar */}
              <div className="flex items-center gap-3 px-4 py-2.5 rounded-lg border border-border">
                <div className="h-4 w-4 bg-muted rounded animate-pulse" />
                <div className="h-4 w-32 bg-muted rounded animate-pulse" />
              </div>
              {/* Skeleton action cards */}
              {[1, 2, 3].map((i) => (
                <div key={i} className="rounded-lg border border-border p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 bg-muted rounded-lg animate-pulse" />
                    <div className="space-y-1.5">
                      <div className="h-4 w-36 bg-muted rounded animate-pulse" />
                      <div className="h-3 w-52 bg-muted/60 rounded animate-pulse" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </main>
        </div>
      </div>
    );
  }

  /** What a person can send when something does not work. The settings show all of it before it is copied. */
  const reportText = () => [
    `Endstate ${__APP_VERSION__}`,
    `Engine ${state.capabilities?.cliVersion ?? '(version not known)'}${settings.engineMode === 'path' ? ', installed on this computer' : ''}`,
    `System: ${navigator.userAgent}`,
    safeMode && 'Safe Mode is on',
    state.errorMessage && `What went wrong: ${state.errorMessage}`,
    state.errorCommand && `During: ${state.errorCommand}`,
    state.errorStderr && `What the engine said:\n${state.errorStderr}`,
  ].filter(Boolean).join('\n');

  // Note: Error state no longer blocks UI - it shows a banner instead

  /** Looks for the apps and writes them to the capture cache, without `leftOut` and without the files that these groups only keep. */
  const captureForSave = async (leftOut: readonly string[] = [], withoutKept: readonly string[] = []): Promise<CaptureResult> => {
    setSaveFlowCompleted(false);
    setIsRunning(true);
    setCaptureStage(null);
    setLiveAppEvents([]);
    setAutoBackupChip('idle');
    setOverviewRunningAction('capture');
    setOverviewActionStatus('capture', 'running');
    setOverviewActionProgress('capture', { message: 'Scanning installed applications...' });
    try {
      return await makeCapture(async (at) => {
        const result = await handleCaptureFromOverview(at, leftOut, withoutKept);
        setOverviewActionStatus('capture', 'success');
        setFlowHasWork(prev => ({ ...prev, save: true }));
        // The whole answer: the screen decides what it needs of it.
        return { ...result.envelopeData, appsIncluded: result.envelopeData?.appsIncluded && result.appsIncluded, draftText: result.draftText };
      });
    } finally {
      setIsRunning(false);
      setOverviewRunningAction(null);
    }
  };

  /**
   * The automatic online backup, after a person saved the whole computer. It sends the same file as
   * the manual push, silently and with `--if-changed`.
   */
  const backUpAfterSave = (capturedPath: string | undefined) => {
    if (!capturedPath || !autoBackupAvailable({
      hostedBackupSupported,
      ifChangedSupported,
      managedService: !selfHostedBackupService,
      status: backupStatusData,
    })) return;
    if (!settings.autoBackupPromptSeen) {
      // First eligible save: ask once (no push this time).
      setAutoBackupConsentOpen(true);
    } else if (settings.autoBackupEnabled) {
      // Auto-backup is a single stable per-machine backup (key `auto:this-computer`). The human label
      // is owned by the engine, which uses this name only on a first push.
      void runCaptureAutoBackup(capturedPath, 'auto:this-computer', 'This computer');
    }
  };

  // Always-mounted flow pages — hidden via CSS when not active to preserve internal state
  const saveSwitch: SaveSwitch | null = engineTakes(state.capabilities?.data, 'schedule', '--save-changes') ? {
    on: scheduleStatusData ? scheduleStatusData.saveChanges === true : null,
    busy: scheduleBusy,
    onChange: (on) => void handleSaveChangesToggle(on),
    daily: scheduleRegistrationBlocked ? { registered: false, ...scheduleRegistrationBlocked } : scheduleStatusData?.daily,
    onLook: () => { if (scheduleStatusData?.daily?.reason === 'NOT_KNOWN') void refreshScheduleStatus(); },
  } : null;

  /** On a page that needs the engine, while it cannot be used. */
  const engineLine = state.status === 'error' && (
    <p role="status" className="tone-history mb-4 text-center text-[15px]">
      <FactLine warns text="Endstate cannot use its engine. The settings say why" act={isAtWork ? undefined : { label: 'Try again', onPress: () => void loadInitialData() }} />
    </p>
  );

  const renderPersistentFlows = () => {
    /** Save and Setup draw their own bar, so it goes with a screen that broke. */
    const brokenBar = (title: string, icon: LucideIcon) => (leave?: () => void) => (
      <FlowBar title={title} icon={icon} onBack={leave} backTestId="stopped-back" onHistory={openHistory} tools={<SettingsButton onClick={() => void handleNavigate('settings')} />} />
    );
    const leaveSave = () => { setActiveFlowPage(null); setCurrentPage('landing'); };
    const leaveSetup = () => { setActiveFlowPage(null); setFlowHasWork(prev => ({ ...prev, setup: false })); setRecentlyImportedProfile(null); setNativeDragAccepted(false); setSetupFlowResetKey(k => k + 1); setCurrentPage('landing'); };
    return (
      <>
        <div className="h-full" style={{ display: currentPage === 'save' ? undefined : 'none' }}>
          <ScreenBoundary tone="tone-save" bar={brokenBar('Save this computer', HardDrive)} onStart={() => { setFlowHasWork(prev => ({ ...prev, save: false })); leaveSave(); }}>
            <SaveFlow
              open={currentPage === 'save'}
              asked={saveAsked}
              banner={engineLine || null}
              // The hidden page must not hold a second pair of the tools that the open one shows.
              tools={currentPage === 'save' && <SettingsButton onClick={() => void handleNavigate('settings')} />}
              onHistory={openHistory}
              onBack={leaveSave}
              saveNote={saveNote}
              onFlowReset={() => { setCaptureStage(null); setFlowHasWork(prev => ({ ...prev, save: false })); setSaveFlowCompleted(false); }}
              onSaved={() => setSaveFlowCompleted(true)}
              dailySave={saveSwitch}
              engineConnected={state.status !== 'error'}
              engineProblem={saveBlock(state.capabilities?.data, settings.engineMode === 'path')}
              isRunning={isRunning}
              captureStage={captureStage}
              waitsFor={waitsFor}
              liveAppEvents={liveAppEvents}
              hostedBackupSupported={hostedBackupSupported}
              hostedBackupProviderKind={backupProviderKind}
              hostedBackupSignedIn={!!backupStatusData?.signedIn}
              hostedBackupSubscriptionStatus={backupStatusData?.subscriptionStatus}
              autoBackupState={autoBackupChip}
              onOpenHostedBackup={() => handleNavigate('backup')}
              cloudInvitationShownAt={cloudInvitationConsumption.shownAt}
              cloudInvitationDismissed={cloudInvitationConsumption.dismissed}
              endstateCloudAvailable={cloudInvitationAvailable && backupStatusData !== null}
              cloudInvitationManagedAccountSeen={cloudInvitationManagedAccountSeen}
              // Pending = the consent dialog is open, or this capture still
              // owes it (same gate as the capture handler below). Either way
              // one capture must never produce two prompts.
              autoBackupConsentPending={
                autoBackupConsentOpen ||
                (!settings.autoBackupPromptSeen &&
                  autoBackupAvailable({
                    hostedBackupSupported,
                    ifChangedSupported,
                    managedService: !selfHostedBackupService,
                    status: backupStatusData,
                  }))
              }
              // Record before present — persisted ahead of the card rendering.
              onCloudInvitationShown={() =>
                (() => {
                  const updated = { ...cloudInvitationConsumptionRef.current, shownAt: new Date().toISOString() };
                  if (!saveCloudInvitationConsumption(updated)) return false;
                  cloudInvitationConsumptionRef.current = updated;
                  setCloudInvitationConsumption(updated);
                  return true;
                })()
              }
              onCloudInvitationDismissed={() =>
                (() => {
                  const updated = { ...cloudInvitationConsumptionRef.current, dismissed: true };
                  if (!saveCloudInvitationConsumption(updated)) return false;
                  cloudInvitationConsumptionRef.current = updated;
                  setCloudInvitationConsumption(updated);
                  return true;
                })()
              }
              onPushToHostedBackup={
                hostedBackupSupported
                && backupStatusData?.signedIn
                && (selfHostedBackupService || backupStatusData.subscriptionStatus === 'active')
                  ? (capturedPath: string) => new Promise<boolean>((resolve, reject) => {
                      void guardManualPush({ profile: capturedPath }, async () => {
                        // Reset counters and open the dialog before kicking off
                        // the push so the first chunk event lands into clean state.
                        setPushTotalChunks(0);
                        setPushUploadedChunks(0);
                        setPushCurrentChunkIndex(null);
                        setPushDialogOpen(true);
                        try {
                          await readCapture(capturedPath, () => backupPush(settings, {
                            profile: capturedPath,
                            onEvent: (event) => {
                              if (!isBackupChunkEvent(event)) return;
                              setPushTotalChunks(event.totalChunks);
                              if (event.status === 'uploading') {
                                setPushCurrentChunkIndex(event.chunkIndex);
                              } else if (event.status === 'uploaded') {
                                setPushUploadedChunks((prev) => prev + 1);
                              }
                            },
                          }));
                          const pushEmail = backupStatusData?.email;
                          if (backupProviderKind === 'endstate-cloud' && !hasSeenFirstPushFor(pushEmail)) {
                            showToast(
                              'First Endstate Cloud backup saved. Review which apps and settings can be restored on another computer.',
                              'success',
                            );
                            markFirstPushFor(pushEmail);
                          } else {
                            showToast(
                              backupProviderKind === 'self-hosted'
                                ? 'Uploaded to your self-hosted backup service.'
                                : backupProviderKind === 'endstate-cloud' ? 'Pushed to Endstate Cloud.' : 'Uploaded to your backup service.',
                              'success',
                            );
                          }
                          // Refresh the cloud index so the new backup gets a
                          // cloud badge in Setup immediately.
                          void cloudBackupIndex.refresh();
                          resolve(true);
                        } catch (err) {
                          // The screen of the save says it, where the person looks.
                          reject(err);
                        } finally {
                          setPushDialogOpen(false);
                        }
                      }, () => resolve(false));
                    })
                  : undefined
              }
              onStartCapture={() => captureForSave()}
              onCaptureWithout={captureForSave}
              folder={saveFolder && folderOfSaves(saveFolder)}
              choosesFolder={isTauriRuntime()}
              onIsTaken={isTauriRuntime() ? async (fileName) => {
                const storageDir = await getProfilesDirectory(settingsRef.current.storageDestination);
                return invoke<boolean>('check_file_exists', { path: joinLocalPath(storageDir, fileName) });
              } : undefined}
              onWrittenAt={isTauriRuntime() ? async (fileName) => {
                const storageDir = await getProfilesDirectory(settingsRef.current.storageDestination);
                return writtenAt(storageDir, joinLocalPath(storageDir, fileName));
              } : undefined}
              canLock={isTauriRuntime() && canLock(state.capabilities?.data)}
              savesWithoutPassword={settings.savesWithoutPassword === true}
              isFolderOnOwnDisk={onOwnDisk !== null && onOwnDisk.destination === settings.storageDestination}
              onPasswordChoice={(without) => { updateSettings({ savesWithoutPassword: without }); }}
              scheduledChecks={scheduleSupported && settings.scheduleEnabled}
              isOfChecks={(path) => isOneOf(path, filesOfChecks(), hostOs)}
              onDeleteSave={isTauriRuntime() ? handleDeleteSave : undefined}
              onSaveToFile={(captureResult, { fileName, place, password, onLocking, replaces, withLogin }) => readCapture(captureResult.outputPath, async () => {
                const isZip = captureResult.outputFormat === 'zip' && captureResult.outputPath;
                let savedPath: string | undefined;
                const locks = password !== undefined;
                // A file without the password must never stand in for one with it.
                if (locks && !(isZip && isTauriRuntime() && canLock(state.capabilities?.data))) {
                  throw new LockedSaveFailed(canLock(state.capabilities?.data)
                    ? failureOf('other', 'This Endstate cannot put a password on this save.')
                    : failureOf('needs-update', 'This Endstate is too old to put a password on a save. Update Endstate.'));
                }
                if (isTauriRuntime()) {
                  const storageDir = await getProfilesDirectory(settingsRef.current.storageDestination);
                  await ensureDirectory(storageDir);
                  let savePath: string | null = joinLocalPath(storageDir, fileName);
                  if (place === 'elsewhere') {
                    const { save } = await import('@tauri-apps/plugin-dialog');
                    savePath = await save({
                      defaultPath: savePath,
                      filters: isZip
                        ? [{ name: 'Endstate Bundle', extensions: locks ? [DEFAULT_BUNDLE_EXTENSION.slice(1)] : BUNDLE_DIALOG_EXTENSIONS }]
                        : [{ name: 'Endstate Profile', extensions: ['jsonc'] }],
                      title: 'Save Capture File',
                    });
                  }
                  if (!savePath) return { saved: false };
                  // The window of the system asked about a file that is there already, under the name that it gave.
                  let mayReplace = replaces || place === 'elsewhere';
                  if (locks && !savePath.toLowerCase().endsWith(DEFAULT_BUNDLE_EXTENSION)) {
                    savePath += DEFAULT_BUNDLE_EXTENSION;
                    mayReplace = false;
                  }
                  const isNoBaseline = captureResult.partial || locks;
                  if (isNoBaseline && await isOneOf(savePath, filesOfChecks(), hostOs)) {
                    throw new Error(NAME_IN_USE);
                  }
                  savedPath = savePath;
                  if (password !== undefined) {
                    await refuseOwnFolder(savePath);
                    await onLocking?.(savePath);
                    const lock = mayReplace && await invoke<boolean>('check_file_exists', { path: savePath }) ? lockSaveOver : lockSave;
                    await lock(settingsRef.current, captureResult.outputPath!, savePath, password);
                  } else if (isZip) {
                    await invoke('copy_file', { sourcePath: captureResult.outputPath, destPath: savePath });
                  } else {
                    await invoke('save_profile', { path: savePath, content: captureResult.draftText, metadata: null, createNew: false });
                  }
                  fileIsSaved(savePath);
                  // The next look at Set up has the new save.
                  void refreshProfiles();
                  // Record the saved capture as the continuous-protection
                  // baseline. The transient capture cache is wiped at app
                  // start, so only this durable user-saved copy is a valid
                  // manifest for the scheduled task. Engine 2.28.0 reads the
                  // manifest straight out of a bundle, so a saved .zip is now a
                  // baseline on its own — no sidecar to write, and nothing to
                  // keep paired with the bundle. If protection is already on,
                  // re-point the task at the fresh snapshot (idempotent).
                  // A save with something left out is not the computer that scheduled checks compare with.
                  // Nor is a file with a password: nobody types it for them.
                  const baselinePath = isNoBaseline
                    ? null
                    : resolveScheduleBaselinePath(savePath, scheduleBundleManifestCapable);
                  // It took the place of the last save of everything, so nothing may compare with this path any more.
                  if (isNoBaseline && await isOneOf(savePath, [settingsRef.current.scheduleManifestPath], hostOs)) updateSettings({ scheduleManifestPath: null });
                  if (baselinePath) {
                    if (!updateSettings({ scheduleManifestPath: baselinePath })) {
                      showToast('File saved, but Endstate could not remember it for scheduled setup checks.', 'warning');
                    } else if (scheduleSupported && settingsRef.current.scheduleEnabled) {
                      void assertScheduleEnabled({ manifest: baselinePath })
                        .then(() => refreshScheduleStatus())
                        .catch((err) => console.warn('schedule re-point failed:', err));
                    }
                  }
                  // Without an app that the person left out, it is not the whole computer.
                  noteNewSave(settingsRef.current, savePath, !captureResult.partial && engineTakes(state.capabilities?.data, 'saves', '--from'), locks ? captureResult.outputPath : savePath);
                } else {
                  // Web / browser-bridge: browser download.
                  // scheduleManifestPath is deliberately NOT updated on this
                  // branch: the browser owns the download location (often an
                  // auto-renamed file in Downloads the GUI never learns), so
                  // there is no stable on-disk path to bake into the
                  // scheduled task.
                  let blob: Blob;
                  let downloadName = fileName;
                  if (isZip) {
                    try {
                      const base64 = await invoke<string>('read_file_base64', { path: captureResult.outputPath });
                      if (!base64) throw new Error('The capture file is empty.');
                      const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
                      blob = new Blob([bytes], { type: 'application/zip' });
                    } catch {
                      // The text is the manifest alone, without the settings, so it stands in for the whole computer only.
                      if (captureResult.partial) {
                        throw new Error('Could not read the capture file. Try saving again.');
                      }
                      // A package-only capture has no manifest text to fall back to.
                      if (!captureResult.draftText.trim()) {
                        throw new Error('Could not read the capture file. Try saving again.');
                      }
                      // read_file_base64 unavailable — fall back to jsonc text
                      blob = new Blob([captureResult.draftText], { type: 'application/json' });
                      downloadName = fileName.replace(DEFAULT_BUNDLE_EXTENSION, '.jsonc');
                    }
                  } else {
                    blob = new Blob([captureResult.draftText], { type: 'application/json' });
                  }
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = downloadName;
                  a.click();
                  URL.revokeObjectURL(url);
                }
                if (!captureResult.partial) backUpAfterSave(captureResult.outputPath);
                if (!savedPath) return { saved: true };
                const ownFolders = (await Promise.all([getProfilesDirectory(), invoke<string>('get_capture_cache_directory')].map((one) => one.catch(() => null)))).filter((one) => typeof one === 'string');
                const newFile = savedPath;
                const stillThere = withLogin && (await Promise.all(withLogin.map(async (path) => (
                  await invoke<boolean>('check_file_exists', { path }).catch(() => true) === false || await isOneOf(path, [newFile], hostOs) ? [] : [path])))).flat();
                return { saved: true, path: savedPath, ...(stillThere && { withLogin: stillThere }), onThisDisk: onThisDisk(savedPath, ownFolders), ...(locks && { locked: true, stillThere: await readableBeside(savedPath, profiles) }) };
              })}
              onOpenSavedFolder={async (savedPath) => {
                const parentDirectory = savedPath.replace(/[\\/][^\\/]+$/, '');
                const result = await openFolder(parentDirectory);
                if (!result.ok && result.reason === 'web' && result.path) {
                  setFolderPathForModal(result.path);
                  setShowFolderPathModal(true);
                }
              }}
            />
          </ScreenBoundary>
        </div>
        <div className="h-full" style={{ display: currentPage === 'setup' ? undefined : 'none' }}>
          <ScreenBoundary tone="tone-setup" bar={brokenBar('Set up this computer', Download)} onStart={leaveSetup}>
            <SetupFlow
              banner={engineLine || null}
              // The hidden page must not hold a second pair of the tools that the open one shows.
              tools={currentPage === 'setup' && <SettingsButton onClick={() => void handleNavigate('settings')} />}
              onHistory={openHistory}
              onPark={() => setCurrentPage('landing')}
              onOpenWork={setOpenSetup}
              folder={saveFolder && folderOfSaves(saveFolder)}
              cloudSaves={{ state: cloudBackupIndex.authoritative ? 'known' : cloudBackupIndex.error ? 'unreachable' : 'looking', items: [...cloudBackupIndex.byId.values()] }}
              onGetCloudSave={getCloudSave}
              profiles={profiles}
              recentlyImportedProfile={recentlyImportedProfile}
              onRecentlyImportedConsumed={() => setRecentlyImportedProfile(null)}
              cloudBackupIndex={cloudEntryByKey}
              cloudStorageKnown={cloudBackupIndex.authoritative}
              hostedBackupSupported={hostedBackupSupported}
              hostedBackupProviderKind={backupProviderKind}
              hostedBackupSignedIn={!!backupStatusData?.signedIn}
              hostedBackupSubscriptionStatus={backupStatusData?.subscriptionStatus}
              onOpenHostedBackup={() => handleNavigate('backup')}
              onPushProfileToCloud={
              hostedBackupSupported &&
              backupStatusData?.signedIn &&
                (selfHostedBackupService || backupStatusData.subscriptionStatus === 'active')
                  ? async (profilePath: string, profileName: string) => {
                      await guardManualPush({ profile: profilePath }, async () => {
                        setPushTotalChunks(0);
                        setPushUploadedChunks(0);
                        setPushCurrentChunkIndex(null);
                        setPushDialogOpen(true);
                        try {
                          // Address the backup by stable id: re-host versions
                          // the profile's existing backup (--backup-id); a first
                          // host creates one (--name) and we record the returned
                          // id under the profile key so the badge flips + future
                          // hosts version the same backup.
                          const pushArgs = buildProfilePushArgs(settings, profilePath, profileName, cloudBackupIndex.byId);
                          const result = await backupPush(settings, {
                            ...pushArgs,
                            onEvent: (event) => {
                              if (!isBackupChunkEvent(event)) return;
                              setPushTotalChunks(event.totalChunks);
                              if (event.status === 'uploading') {
                                setPushCurrentChunkIndex(event.chunkIndex);
                              } else if (event.status === 'uploaded') {
                                setPushUploadedChunks((prev) => prev + 1);
                              }
                            },
                          });
                          // First host (no id passed) → persist the new backup id.
                          if (!pushArgs.backupId && result.backupId) {
                            updateSettings((current) => ({
                              profileBackupIds: {
                                ...current.profileBackupIds,
                                [profileKeyFor({ path: profilePath })]: result.backupId,
                              },
                            }));
                          }
                          const pushEmail = backupStatusData?.email;
                          if (backupProviderKind === 'endstate-cloud' && !hasSeenFirstPushFor(pushEmail)) {
                            showToast(
                              'First Endstate Cloud backup saved. Review which apps and settings can be restored on another computer.',
                              'success',
                            );
                            markFirstPushFor(pushEmail);
                          } else {
                            showToast(
                              backupProviderKind === 'self-hosted'
                                ? `${quotedName(profileName)} uploaded to your self-hosted backup service.`
                                : backupProviderKind === 'endstate-cloud' ? `${quotedName(profileName)} backed up to cloud.` : `${quotedName(profileName)} uploaded to your backup service.`,
                              'success',
                            );
                          }
                          void cloudBackupIndex.refresh();
                        } catch (err) {
                          const msg =
                            err instanceof Error ? err.message : String(err);
                          showToast(`Push failed — ${msg}`, 'error');
                        } finally {
                          setPushDialogOpen(false);
                        }
                      });
                    }
                  : undefined
              }
              onBack={leaveSetup}
              resetKey={setupFlowResetKey}
              onFlowReset={() => { setFlowHasWork(prev => ({ ...prev, setup: false })); setRecentlyImportedProfile(null); }}
              onOpenProfilesFolder={handleOpenProfilesFolder}
              onRefreshProfiles={refreshProfiles}
              profilesReadError={profilesReadError}
              profilesFolderMissing={profilesFolderMissing}
              onFileDrop={handleFileDrop}
              onUnsupportedFiles={showUnsupportedProfileFiles}
              refusedFiles={refusedFiles}
              addedFiles={addedFiles}
              onSaysRefused={onSaysRefused}
              profileImportActive={isProfileImporting}
              onBrowse={isTauriRuntime() ? handleBrowseFiles : undefined}
              onDeleteCloudSave={(backupId, name) => {
                setDeleteCloudId(backupId);
                setDeleteProfileName(name);
                setFileStaysOf(null);
                setShowDeleteProfileModal(true);
                void askAboutOnlyCopy();
                // Only a file that is there now counts. Without one the question says nothing: a file can have moved.
                const files = profiles.filter((one) => ownEntry(settings.profileBackupIds, profileKeyFor(one)) === backupId);
                void Promise.all(files.map(({ path }) => invoke<boolean>('check_file_exists', { path }).catch(() => false)))
                  .then((there) => { if (there.includes(true)) setFileStaysOf(backupId); });
              }}
              deletingCloudSaves={deletingCloudIds}
              onShowFile={isTauriRuntime() ? (path) => void openFolder(path.replace(/[\\/][^\\/]+$/, '')) : undefined}
              settingsFolderActions={settingsFolderActions}
              onDeleteProfile={(path: string, displayName: string) => {
                setDeleteCloudId(null);
                setDeleteProfilePath(path);
                setDeleteProfileName(displayName);
                setShowDeleteProfileModal(true);
                void askAboutOnlyCopy(path);
              }}
              isRunning={isRunning}
              setupProgress={actionProgressByAction['setup'] ?? null}
              waitsFor={waitsFor}
              liveAppEvents={joinAppEvents(liveAppEvents, setupRowsRef.current?.rows)}
              liveConfigEvents={liveConfigEvents}
              dryRun={settings.dryRunEnabled}
              profileInspectionSupported={state.capabilities?.data?.features?.profileInspection === true}
              onInspectProfile={(manifestPath) => inspectProfileContents(settings, manifestPath)}
              onReadProfilePackages={readProfilePackages}
              onPreview={async (profile, previewOptions) => {
                setIsRunning(true);
                setLiveAppEvents([]);
                setLiveConfigEvents([]);
                setLiveCounters({ installed: 0, alreadyPresent: 0, skipped: 0, failed: 0 });
                setOverviewRunningAction('setup');
                setOverviewActionStatus('setup', 'running');
                setOverviewActionProgress('setup', { message: 'Looking at this computer' });
                try {
                  await settingsFolderRun.current;
                  const result = await whileOpenedSaveRuns(profile.path, () => handlePreviewFromOverview(profile, previewOptions));
                  setOverviewActionStatus('setup', result.success === false ? 'error' : 'success');
                  setFlowHasWork(prev => ({ ...prev, setup: true }));
                  return result;
                } finally {
                  setIsRunning(false);
                  setOverviewRunningAction(null);
                }
              }}
              onApply={async (profile, restoreOptions) => {
                setIsRunning(true);
                setLiveAppEvents([]);
                setLiveConfigEvents([]);
                setLiveCounters({ installed: 0, alreadyPresent: 0, skipped: 0, failed: 0 });
                setOverviewRunningAction('setup');
                setOverviewActionStatus('setup', 'running');
                setOverviewActionProgress('setup', { message: 'Getting ready' });
                try {
                  await settingsFolderRun.current;
                  const run = () => whileOpenedSaveRuns(profile.path, () => handleApplyFromOverview(profile, restoreOptions));
                  const result = await (settings.dryRunEnabled ? run() : whileWorkChanges('apply', run));
                  setOverviewActionStatus(
                    'setup',
                    result.success === false || result.failed > 0 || result.settings?.some(setting => setting.status === 'failed') ? 'error'
                      : isUnknownApplyOutcome(result.outcome) || (!result.dryRun && result.outcome === 'partial') ? 'partial' : 'success',
                  );
                  setFlowHasWork(prev => ({ ...prev, setup: true }));
                  return result;
                } finally {
                  setIsRunning(false);
                  setOverviewRunningAction(null);
                }
              }}
              canSkipPendingUndo={engineSupportsCommandFlag(state.capabilities?.data, 'revert', '--skip-pending')}
              onUndoDryRun={async (skipPending) => {
                // An engine without the flag runs the real revert for this call.
                const blocked = undoPreviewBlock(state.capabilities?.data);
                if (blocked) throw new Error(blocked);
                setIsRunning(true);
                try {
                  return await withApps(runsFolder, await runEndstateOnce<EndstateEnvelope<EndstateRevertData>>(settings, 'revert', ['--dry-run', ...(skipPending ? ['--skip-pending'] : [])]));
                } finally {
                  setIsRunning(false);
                }
              }}
              onUndoExecute={async (skipPending) => {
                setIsRunning(true);
                try {
                  return await withApps(runsFolder, await runEndstateOnce<EndstateEnvelope<EndstateRevertData>>(settings, 'revert', skipPending ? ['--skip-pending'] : []));
                } finally {
                  setIsRunning(false);
                }
              }}
              onVerifyRun={async (profile, choicesPath, scope) => {
                const args = ['--profile', profile.path, ...scopeArgs(scope, 'verify')];
                if (choicesPath) {
                  if (!supportsDestinationChoices(state.capabilities?.data, 'verify')) {
                    throw new Error('This engine cannot verify the saved destination choices.');
                  }
                  args.push('--choices', choicesPath);
                }
                setIsRunning(true);
                try {
                  return await runEndstateOnce<EndstateEnvelope<EndstateVerifyData>>(settings, 'verify', args);
                } finally {
                  setIsRunning(false);
                }
              }}
              // Run undo has only run against the engine's Linux and macOS lanes
              // (describe-cross-os-setup task 2.5), so it needs a known non-Windows engine host.
              onRollbackRun={isUnixHost(hostOs) ? async (runId, dryRun) => {
                setIsRunning(true);
                try {
                  return await runEndstateOnce<EndstateEnvelope<EndstateRollbackData>>(settings, 'rollback', ['--run-id', runId, '--enable-restore', dryRun ? '--dry-run' : '--confirm']);
                } finally {
                  setIsRunning(false);
                }
              } : undefined}
              onListGenerations={isUnixHost(hostOs) ? async () => {
                setIsRunning(true);
                try {
                  return await runEndstateOnce<EndstateEnvelope<EndstateGenerationsData>>(settings, 'generations');
                } finally {
                  setIsRunning(false);
                }
              } : undefined}
              onListSavedSetups={async () => (profilesDirectory ? await loadSetupRuns(profilesDirectory) : [])
                .filter(({ summary }) => summary.mode === 'apply')
                .map(({ summary: { stateRunId, profileName, timestamp } }) => ({ runId: stateRunId, profileName, timestamp }))}
              onUndoComplete={(result) => showToast(result.title, ['Back to how it was', 'The settings are back'].includes(result.title) ? 'success' : 'info')}
              saveToOpen={saveToOpen}
              onSaveOpened={() => setSaveToOpen(null)}
              onSaveLeft={(path) => void leaveOpenedSave(path)}
              unlocking={lockedOpening}
              onUnlock={(path) => void askForPassword(path)}
              tooOld={tooOld === null ? null : { text: tooOld, act: state.capabilities?.data && settings.engineMode !== 'path' ? { label: 'Update Endstate', onPress: () => void handleNavigate('settings') } : undefined }}
              copies={{ ...copyActions, folderOf: folderOfCopy }}
              onSaveGone={(path) => {
                const locked = lockedFileOfRemoved(path);
                if (!locked) return false;
                profileImportDependencies.openSetup();
                void askForPassword(locked);
                return true;
              }}
              pendingUndo={setupPendingUndo}
              onPendingUndoConsumed={() => setSetupPendingUndo(false)}
              onSetupUndone={noteSetupUndone}
              // The history stays where the person opened it from.
              onLeaveToHistory={() => { setHistoryOpen(true); setCurrentPage('manage'); }}
            />
          </ScreenBoundary>
        </div>
        <div className="h-full" style={{ display: currentPage === 'manage' ? undefined : 'none' }}>
          <ScreenBoundary tone="tone-manage" onStart={() => void handleNavigate('landing')}>
            <SetupHistoryContext.Provider value={setupHistory}>
              <ManageScreen
                settings={settings}
                open={currentPage === 'manage'}
                atStart={currentPage === 'landing'}
                canLookForUpdates={engineHasCommand(state.capabilities?.data, 'updates')}
                canUpdate={engineHasCommand(state.capabilities?.data, 'install-updates')}
                keepsSaves={engineHasCommand(state.capabilities?.data, 'saves')}
                onRunning={setUpdatingApps}
                onRestarts={setRestartLine}
                save={settings.scheduleManifestPath ?? ''}
                saveMark={scheduleStatusData ? scheduleStatusData.lastRun?.timestampUtc ?? '' : null}
                dailyCheck={scheduleSupported && !scheduleRegistrationBlocked
                  ? { on: settings.scheduleEnabled, busy: scheduleBusy, onChange: (on) => void handleScheduleToggle(on) }
                  : null}
                saveSwitch={saveSwitch}
                onChecked={(check) => { saveLastUpdateCheck(check); setLastUpdateCheck(check); }}
                history={historyOpen}
                onHistory={showHistory}
                onSave={() => { setSaveAsked((times) => times + 1); void handleNavigate('save'); }}
                onBack={() => void handleNavigate('landing')}
              />
            </SetupHistoryContext.Provider>
          </ScreenBoundary>
        </div>
      </>
    );
  };

  const endpointButton = !cloudInvitationAvailable && selfHostedEndpoint && (
    <SideButton type="button" className="mt-3.5 h-12 w-full" onClick={() => void openExternal(selfHostedEndpoint)}>Open configured endpoint</SideButton>
  );
  const sessionCheckPage = () => (
    <HostedBackupSessionCheck
      providerKind={backupProviderKind}
      failed={claimSessionCheckFailed && !claimOnboarding.sessionCheckPending}
      busy={claimSessionCheckBusy}
      onRetry={() => void retryClaimSessionCheck()}
    >
      {endpointButton}
    </HostedBackupSessionCheck>
  );
  const signInPage = () => (
    <AuthPane
      key={claimOnboarding.claimSetup?.requestId ?? 'regular-auth'}
      settings={settings}
      providerKind={backupProviderKind}
      initialTab={authInitialTab}
      initialClaimMode={claimOnboarding.claimSetup !== null}
      initialClaimToken={claimOnboarding.claimSetup?.token ?? ''}
      onRecoveryPendingChange={setAuthRecoveryPending}
      onKeyLeft={noteKeyFile}
      onAuthenticated={async (result) => {
        // Refresh hosted-backup status; on success, route to the
        // backup pane. The signed-up flow has already passed through
        // the recovery-key dialog by the time the AuthPane fires
        // `kind === 'signed-up'`, so we just continue.
        invalidateBackupStatusRequests();
        setAuthSessionTruth(authSucceeded);
        setBackupStatusData((current) => current ? {
          ...current,
          signedIn: true,
          email: result.data.email,
          userId: result.data.userId,
          subscriptionStatus: 'subscriptionStatus' in result.data
            ? result.data.subscriptionStatus
            : current.subscriptionStatus,
        } : current);
        try {
          const status = await readAndApplyBackupStatus();
          // Warm the list cache so the Backup pane lands instantly.
          if (status?.signedIn && (selfHostedBackupService || status.subscriptionStatus !== 'none')) {
            void backupList(settings)
              .then((data) => setBackupListData(data.backups))
              .catch((err) => {
                console.warn('post-auth list prefetch failed:', err);
              });
          } else {
            setBackupListData(null);
          }
          // Restore-on-new-machine wizard trigger:
          //   - we know the user just signed in / recovered
          //   - have a `lastBackupAt` (i.e. remote backups exist), and
          //   - local profiles directory is empty
          // The kindness here is a one-prompt wizard rather than a
          // dropdown they have to discover. See contract §6 / Phase 6.
          if (
            result.kind !== 'signed-up' &&
            status?.signedIn &&
            status.lastBackupAt &&
            profiles.length === 0
          ) {
            setRestoreWizardOpen(true);
          }
        } catch (err) {
          // Non-fatal — fall through to the backup pane and let it
          // surface the error.
          console.warn('post-auth status refresh failed:', err);
        }
        claimOnboarding.clearClaimSetup();
        await handleNavigate('backup');
      }}
    >
      {endpointButton}
    </AuthPane>
  );

  const openSignIn = (tab: 'sign-in' | 'sign-up') => {
    claimOnboarding.clearClaimSetup();
    setAuthInitialTab(tab);
    void handleNavigate('auth');
  };

  /** After signing out, and after deleting the account. The list belongs to the person who was signed in. */
  const leaveAccount = async () => {
    setBackupListData(null);
    invalidateBackupStatusRequests();
    setAuthSessionTruth(sessionSignedOut);
    setBackupStatusData(markBackupStatusSignedOut);
    // At once: a page that comes later takes the message about what was done away with it.
    void handleNavigate('auth');
    try {
      await readAndApplyBackupStatus();
    } catch (err) {
      console.warn('post-logout status refresh failed:', err);
    }
  };

  const renderPage = () => {

    // State of the scheduled check from the engine's `schedule status` (pure mapping —
    // no drift logic client-side).
    const scheduleDrift = driftStateFromStatus(scheduleStatusData);
    const canManage = !state.capabilities || engineHasCommand(state.capabilities.data, 'scan');
    const configuredEndpointAction = !cloudInvitationAvailable && selfHostedEndpoint ? (
      <Button
        type="button"
        variant="secondary"
        className="mb-4"
        onClick={() => void openExternal(selfHostedEndpoint)}
      >
        Open configured endpoint
      </Button>
    ) : null;

    switch (currentPage) {
      case 'landing':
        return (
          <IntentLanding
            onSelectSave={() => { setActiveFlowPage('save'); setCurrentPage('save'); }}
            onSelectSetup={() => { setActiveFlowPage('setup'); setCurrentPage('setup'); }}
            engineConnected={state.status !== 'error'}
            onTryEngineAgain={isAtWork ? undefined : () => void loadInitialData()}
            ownUpdate={ownUpdate}
            saveHasSession={flowHasWork.save}
            openSetup={flowHasWork.setup ? openSetup : null}
            onSelectManage={() => void handleNavigate('manage')}
            canManage={canManage}
            lastUpdateCheck={lastUpdateCheck}
            updatingApps={updatingApps}
            restartLine={restartLine}
            cameFrom={cameFromManage ? 'manage' : null}
            notices={[
              ...(cutOffSetup && !isAtWork ? [cutOffNotice(cutOffSetup, !!openHistory)] : []),
              ...(heldKeys.length > 0 ? [{
                id: 'key' as const, tone: 'warn' as const, act: 'key' as const,
                text: heldKeys.length === 1 ? 'Your recovery key is still in a file on this computer' : `${heldKeys.length} recovery keys are still in files on this computer`,
              }] : []),
              ...scheduleNotices(scheduleStatusData, { managed: backupProviderKind === 'endstate-cloud', providerKind: backupProviderKind, canManage }),
            ]}
            onNoticeAct={(act) => {
              if (act === 'key') return setShownKeyFile(heldKeys[0]);
              if (act !== 'history') return void handleNavigate(act === 'sign-in' ? 'auth' : act);
              if (cutOffSetup) noteSetupSeen(cutOffSetup.id);
              showHistory(true);
            }}
          />
        );

      // Save, Setup and Manage are always mounted via renderPersistentFlows — skip here
      case 'save':
      case 'setup':
      case 'manage':
        return null;

      case 'auth':
        if (!hostedBackupSupported) {
          // Defensive: gate hides the entry, but if the user lands here
          // somehow, route them home rather than rendering a bare pane.
          return (
            <div className="m-6 text-sm text-muted-foreground">
              Endstate Cloud is not available with the bundled engine. Update Endstate to
              enable it.
            </div>
          );
        }
        return backupSessionView === 'checking' && !authRecoveryPending ? sessionCheckPage() : signInPage();

      case 'backup':
        if (!hostedBackupSupported) {
          return (
            <div className="m-6 text-sm text-muted-foreground">
              Endstate Cloud is not available with the bundled engine. Update Endstate to
              enable it.
            </div>
          );
        }
        if (backupSessionView === 'checking') return sessionCheckPage();
        if (needsSignIn) return null;
        return (
          <>
            {engineLine}
            {configuredEndpointAction}
            <BackupPane
              settings={settings}
              providerKind={backupProviderKind}
              selectedProfilePath={selectedProfilePath || null}
              selectedProfileName={selectedProfile || null}
              initialStatus={backupStatusData}
              initialBackups={backupListData}
              renameSupported={renameSupported}
              onBackupDeleted={forgetCloudSave}
              onRestored={(writtenTo, backupId, isWhole) => void linkRestored(writtenTo, backupId, isWhole)}
              isReauthOpen={() => reauthOpenRef.current}
              onAuthLost={() => {
                invalidateBackupStatusRequests();
                // Recursion guard: a focus-triggered status refresh can fire
                // AUTH_REQUIRED while the dialog is already open. Don't queue
                // a second dialog instance.
                if (reauthOpenRef.current) return;
                setReauthExpectedEmail(backupStatusData?.email);
                setReauthDialogOpen(true);
              }}
              onRequestCapture={() => {
                setActiveFlowPage('setup');
                setCurrentPage('setup');
              }}
              autoBackupPaused={autoBackupAuthPaused}
              onResumeAutoBackup={() => {
                if (reauthOpenRef.current) return;
                setReauthExpectedEmail(backupStatusData?.email);
                setReauthDialogOpen(true);
              }}
            />
            <RestoreWizard
              open={restoreWizardOpen}
              settings={settings}
              providerKind={backupProviderKind}
              defaultDestination={profilesDirectory}
              onDismiss={() => setRestoreWizardOpen(false)}
              onComplete={(writtenTo, backupId, isWhole) => {
                setRestoreWizardOpen(false);
                if (writtenTo && backupId) void linkRestored(writtenTo, backupId, isWhole);
                else void refreshProfiles();
              }}
            />
          </>
        );

      case 'report':
        // Recent runs are the saved run folders, newest first. Where none are saved
        // (web preview, first run) the lifecycle state's latest run of each kind stands in.
        const lifecycleRuns: Array<{
          id: string;
          timestamp: string;
          command: string;
          mode: 'preview' | 'apply' | 'capture' | 'verify';
          profile?: string;
          status: 'success' | 'partial' | 'failed' | 'unknown';
          summary: { installed?: number; alreadyPresent?: number; failed?: number; captured?: number };
          artifactPaths?: { logFile?: string; eventsFile?: string; bundleDir?: string; diagnosticsFile?: string };
        }> = [];
        
        // Add from lifecycle state - include artifactPaths directly
        if (lifecycleState.lastApply) {
          lifecycleRuns.push({
            id: `apply-${lifecycleState.lastApply.timestamp}`,
            timestamp: lifecycleState.lastApply.timestamp,
            command: 'apply',
            mode: 'apply',
            profile: lifecycleState.lastApply.profile,
            status: lifecycleState.lastApply.success 
              ? (lifecycleState.lastApply.summary?.failed ? 'partial' : 'success') 
              : 'failed',
            summary: {
              installed: lifecycleState.lastApply.summary?.installed,
              alreadyPresent: lifecycleState.lastApply.summary?.alreadyPresent,
              failed: lifecycleState.lastApply.summary?.failed,
            },
            artifactPaths: lifecycleState.lastApply.artifactPaths,
          });
        }
        
        if (lifecycleState.lastPreview) {
          lifecycleRuns.push({
            id: `preview-${lifecycleState.lastPreview.timestamp}`,
            timestamp: lifecycleState.lastPreview.timestamp,
            command: 'apply --dry-run',
            mode: 'preview',
            profile: lifecycleState.lastPreview.profile,
            status: lifecycleState.lastPreview.success ? 'success' : 'failed',
            summary: {
              installed: lifecycleState.lastPreview.summary?.installed,
              alreadyPresent: lifecycleState.lastPreview.summary?.alreadyPresent,
              failed: lifecycleState.lastPreview.summary?.failed,
            },
            artifactPaths: lifecycleState.lastPreview.artifactPaths,
          });
        }
        
        if (lifecycleState.lastCapture) {
          lifecycleRuns.push({
            id: `capture-${lifecycleState.lastCapture.timestamp}`,
            timestamp: lifecycleState.lastCapture.timestamp,
            command: 'capture',
            mode: 'capture',
            status: lifecycleState.lastCapture.success ? 'success' : 'failed',
            summary: {
              captured: lifecycleState.lastCapture.summary?.total,
            },
            artifactPaths: lifecycleState.lastCapture.artifactPaths,
          });
        }
        
        // Add from lastRunCapture/lastRunApply if not already in lifecycle (legacy, no artifact paths)
        if (lastRunCapture && !lifecycleState.lastCapture) {
          lifecycleRuns.push({
            id: `capture-legacy-${lastRunCapture.timestamp}`,
            timestamp: lastRunCapture.timestamp,
            command: 'capture',
            mode: 'capture',
            status: lastRunCapture.outcome.failed ? 'partial' : 'success',
            summary: {
              captured: lastRunCapture.outcome.succeeded,
            },
          });
        }
        
        if (lastRunApply && !lifecycleState.lastApply) {
          lifecycleRuns.push({
            id: `apply-legacy-${lastRunApply.timestamp}`,
            timestamp: lastRunApply.timestamp,
            command: 'apply',
            mode: 'apply',
            profile: lastRunApply.profile,
            status: lastRunApply.outcome.needsAttention ? 'partial' : 'success',
            summary: {
              installed: lastRunApply.outcome.installed,
              alreadyPresent: lastRunApply.outcome.alreadyPresent,
              failed: lastRunApply.outcome.needsAttention,
            },
          });
        }
        
        // Sort by timestamp descending
        lifecycleRuns.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

        const saved = typeof savedRuns === 'object' && savedRuns !== null && savedRuns.total > 0 ? savedRuns : null;
        const recentRuns = saved
          ? saved.runs.map(({ bundle, summary }): (typeof lifecycleRuns)[number] => ({
              id: summary.runId,
              timestamp: summary.timestamp,
              command: summary.mode === 'preview' ? 'apply --dry-run' : summary.command,
              mode: summary.mode,
              profile: summary.profileName,
              status: summary.outcome,
              summary: {
                installed: summary.counts?.installed,
                alreadyPresent: summary.counts?.alreadyPresent,
                failed: summary.counts?.failed,
                captured: summary.counts?.captured,
              },
              // A saved run's files sit in its own folder, so a summary that names none still has them.
              artifactPaths: {
                logFile: bundle.logPath,
                ...summary.artifactPaths,
                bundleDir: bundle.directory,
                diagnosticsFile: bundle.diagnosticsPath,
              },
            }))
          : lifecycleRuns;
        const recentRunsCount = saved
          ? runCountLabel(saved.runs.length, saved.total)
          : lifecycleRuns.length > 0 ? 'Latest capture, preview and setup' : null;
        
        return (
          <div className="space-y-6">
            {engineLine}
            <PageHeader
              title="Reports"
              subtitle="View recent activity and run history"
            />
            
            {/* Active run banner */}
            {isRunning && (
              <Card className="border-primary/30 bg-primary/5">
                <CardContent className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    <div>
                      <p className="text-sm font-medium">Run in progress</p>
                      <p className="text-xs text-muted-foreground">
                        {overviewRunningAction === 'capture' ? 'Capturing applications...' :
                         overviewRunningAction === 'setup' ? 'Setting up applications...' :
                         overviewRunningAction === 'check' ? 'Checking computer...' :
                         'Running...'}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleNavigate(overviewRunningAction === 'capture' ? 'save' : 'setup')}
                  >
                    View details
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Resumable flow session banner */}
            {!isRunning && activeFlowPage && flowHasWork[activeFlowPage] && (
              <Card className={cn(
                'border-l-2',
                activeFlowPage === 'save' ? 'border-l-blue-500/50 bg-blue-500/5' : 'border-l-green-500/50 bg-green-500/5'
              )}>
                <CardContent className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {activeFlowPage === 'save'
                      ? <HardDrive className="h-4 w-4 text-blue-500" />
                      : <Download className="h-4 w-4 text-green-500" />
                    }
                    <p className="text-sm font-medium">
                      {activeFlowPage === 'save'
                        ? saveFlowCompleted ? 'Your backup is saved' : 'You have an unsaved capture'
                        : 'You have setup results to review'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleNavigate(activeFlowPage)}
                  >
                    Resume
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Recent Runs */}
            <Card data-testid="recent-runs-card">
              <CardHeader>
                <CardTitle>Recent Runs</CardTitle>
                {savedRuns === 'unreadable' && (
                  <CardDescription data-testid="recent-runs-error" className="text-destructive">
                    Saved runs can't be read. Check that the profiles folder is readable.
                  </CardDescription>
                )}
                {savedRuns !== 'unreadable' && recentRunsCount && (
                  <CardDescription data-testid="recent-runs-count">{recentRunsCount}</CardDescription>
                )}
              </CardHeader>
              <CardContent>
                {recentRuns.length > 0 ? (
                  <div className="space-y-3">
                    {recentRuns.map((run) => (
                      <details key={run.id} data-testid="recent-run-row" className="group border border-border rounded-lg">
                        <summary className="flex items-center justify-between p-3 cursor-pointer hover:bg-muted/50">
                          <div className="flex items-center gap-3">
                            <div className={`w-2 h-2 rounded-full ${
                              run.status === 'success' ? 'bg-success' : 
                              run.status === 'partial' || run.status === 'unknown' ? 'bg-warning' : 'bg-destructive'
                            }`} />
                            <div>
                              <span className="font-medium">{runKindLabel(run.mode)}</span>
                              {run.profile && (
                                <span className="text-muted-foreground ml-2">• {run.profile}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-3 text-sm text-muted-foreground">
                            <span>{formatRelativeTime(run.timestamp)}</span>
                            <ChevronRight className="h-4 w-4 group-open:rotate-90 transition-transform" />
                          </div>
                        </summary>
                        {/* Always show summary info when expanded - runs must remain clickable in all modes */}
                        <div className="px-3 pb-3 pt-1 border-t border-border bg-muted/30">
                          <div className="grid grid-cols-2 gap-2 text-sm">
                            <div>
                              <span className="text-muted-foreground">Command: </span>
                              <code className="text-xs bg-muted px-1 rounded">{run.command}</code>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Time: </span>
                              <span>{new Date(run.timestamp).toLocaleString()}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Status: </span>
                              <span className={`font-medium ${
                                run.status === 'success' ? 'text-status-success' :
                                run.status === 'partial' || run.status === 'unknown' ? 'text-status-warning' : 'text-status-danger'
                              }`}>
                                {run.status === 'success' ? 'Success' : 
                                 run.status === 'partial' ? 'Partial' :
                                 run.status === 'unknown' ? 'Unknown' : 'Failed'}
                              </span>
                            </div>
                            {run.mode === 'capture' && run.summary.captured !== undefined && (
                              <div>
                                <span className="text-muted-foreground">Captured: </span>
                                <span className="font-medium">{run.summary.captured}</span>
                              </div>
                            )}
                            {(run.mode === 'apply' || run.mode === 'preview') && (
                              <>
                                {run.summary.installed !== undefined && (
                                  <div>
                                    <span className="text-muted-foreground">
                                      {run.mode === 'preview' ? 'To install: ' : 'Installed: '}
                                    </span>
                                    <span className="font-medium">{run.summary.installed}</span>
                                  </div>
                                )}
                                {run.summary.alreadyPresent !== undefined && (
                                  <div>
                                    <span className="text-muted-foreground">Already present: </span>
                                    <span className="font-medium">{run.summary.alreadyPresent}</span>
                                  </div>
                                )}
                                {run.summary.failed !== undefined && run.summary.failed > 0 && (
                                  <div>
                                    <span className="text-muted-foreground">Failed: </span>
                                    <span className="font-medium text-destructive">{run.summary.failed}</span>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                          
                          {/* Artifact status and actions - only show in Advanced mode */}
                          {settings.showDetails && (
                          <div className="col-span-2 pt-2 border-t border-border mt-2">
                            {isRunning && overviewRunningAction === run.mode ? (
                              <span className="text-xs text-muted-foreground italic">
                                Run in progress
                              </span>
                            ) : run.artifactPaths?.logFile ? (
                              <>
                                {/* Details disclosure - only shown when setting enabled */}
                                {settings.showDetails && (
                                  <details className="mb-2">
                                    <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground">
                                      Details
                                    </summary>
                                    <div className="mt-1 p-2 bg-muted/50 rounded text-xs font-mono space-y-1">
                                      <div><span className="text-muted-foreground">Log path:</span> {run.artifactPaths.logFile}</div>
                                      {run.artifactPaths.eventsFile && (
                                        <div><span className="text-muted-foreground">Events path:</span> {run.artifactPaths.eventsFile}</div>
                                      )}
                                    </div>
                                  </details>
                                )}
                                {settings.showDetails && (
                                  <div className="flex items-center gap-2">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 text-xs gap-1"
                                      onClick={() => openLogViewer(run.artifactPaths!.logFile!, `${runKindLabel(run.mode)} Log`)}
                                    >
                                      <FileText className="h-3 w-3" />
                                      View log
                                    </Button>
                                    {isTauriRuntime() && run.artifactPaths.bundleDir && (
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 text-xs gap-1"
                                        onClick={async () => {
                                          try {
                                            await openFolder(run.artifactPaths!.bundleDir!);
                                          } catch (err) {
                                            console.error('Failed to open folder:', err);
                                          }
                                        }}
                                      >
                                        <FolderOpen className="h-3 w-3" />
                                        Open folder
                                      </Button>
                                    )}
                                    {!isTauriRuntime() && run.artifactPaths.bundleDir && (
                                      <CopyButton read={() => run.artifactPaths!.bundleDir!}>
                                        <Copy className="h-3 w-3" />
                                        Copy path
                                      </CopyButton>
                                    )}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-xs text-muted-foreground italic">
                                No logs captured for this run
                              </span>
                            )}
                          </div>
                          )}
                          {run.artifactPaths?.diagnosticsFile && (
                            <div className="pt-2">
                              <CopyButton read={() => invoke<string>('read_text_file', { path: run.artifactPaths!.diagnosticsFile! })}>
                                <FileText className="h-3 w-3" />
                                Copy diagnostics
                              </CopyButton>
                            </div>
                          )}
                        </div>
                      </details>
                    ))}
                  </div>
                ) : !recentRunsCount && savedRuns !== 'unreadable' ? (
                  <p className="text-sm text-muted-foreground italic">No recent activity</p>
                ) : null}
              </CardContent>
            </Card>
            
            {/* Web mode notice */}
            {!isTauriRuntime() && (
              <div className="text-xs text-muted-foreground text-center py-3 px-4 rounded-md border border-dashed border-border">
                Run artifacts are only persisted in the desktop app
              </div>
            )}
          </div>
        );

      case 'settings':
        return (
          <SettingsScreen
            settings={settings}
            onChange={updateSettings}
            saveSwitch={saveSwitch}
            compare={scheduleSupported ? {
              providerKind: backupProviderKind,
              enabled: settings.scheduleEnabled,
              time: settings.scheduleTime,
              autoPush: settings.scheduleAutoPush,
              autoPushAvailable: scheduleAutoPushCapable && autoBackupAvailable({ hostedBackupSupported, ifChangedSupported, managedService: !selfHostedBackupService, status: backupStatusData }),
              manifestAvailable: !!settings.scheduleManifestPath,
              registrationBlock: scheduleRegistrationBlocked,
              busy: scheduleBusy,
              uploadUncertainArtifactSha256: scheduleDrift.kind === 'upload-uncertain' ? scheduleStatusData?.pendingUpload?.artifactSha256 : undefined,
              onDiscardAmbiguousUpload: scheduleDrift.kind === 'upload-uncertain' && scheduleStatusData?.pendingUpload?.artifactSha256
                ? () => void handleDiscardAmbiguousUpload(scheduleStatusData.pendingUpload!.artifactSha256!) : undefined,
              onToggle: (on) => void handleScheduleToggle(on),
              onTimeChange: (time) => void handleScheduleTimeChange(time),
              onAutoPushToggle: (on) => void handleScheduleAutoPushToggle(on),
            } : null}
            folder={profilesDirectory}
            copies={copyActions}
            cloud={hostedBackupSupported ? {
              providerKind: backupProviderKind,
              session: backupSessionView,
              canCopy: ifChangedSupported,
              status: backupStatusData,
              onCheckAgain: claimSessionCheckFailed && !claimOnboarding.sessionCheckPending && !claimSessionCheckBusy ? () => void retryClaimSessionCheck() : undefined,
              onSignIn: () => openSignIn('sign-in'),
              onUseCode: claimOnboarding.startManualClaim,
              onSeeSaves: () => void handleNavigate('backup'),
              onSignedOut: () => void leaveAccount(),
              onDeleted: () => void leaveAccount(),
              onAuthLost: () => {
                invalidateBackupStatusRequests();
                if (reauthOpenRef.current) return;
                setReauthExpectedEmail(backupStatusData?.email);
                setReauthDialogOpen(true);
              },
            } : null}
            engine={{
              version: state.capabilities?.cliVersion,
              broken: state.status === 'error' ? state.errorMessage || 'It did not say why' : null,
              isAtWork,
              onStart: () => void loadInitialData(),
              onSafeMode: () => { setSafeMode(true); setState((prev) => ({ ...prev, status: 'ready' })); },
            }}
            onReset={resetSettings}
            onRuns={() => void handleNavigate('report')}
            report={reportText}
          />
        );

      default:
        return null;
    }
  };

  // Generate page title based on current page
  const getPageTitle = () => {
    switch (currentPage) {
      case 'manage': return 'Manage this computer';
      case 'backup': return backupSessionView !== 'signed-in' ? '' : backupProviderKind === 'self-hosted' ? 'Self-hosted backup' : backupProviderKind === 'endstate-cloud' ? 'Endstate Cloud' : 'Backup service';
      default: return '';
    }
  };

  return (
    <HostOsContext.Provider value={hostOs}>
      <AppShell
        currentPage={currentPage}
        onNavigate={handleNavigate}
        pageTitle={getPageTitle()}
        isColumn={currentPage === 'report' || (currentPage === 'backup' && backupSessionView === 'signed-in')}
        history={keepsHistory ? { open: historyOpen, onOpenChange: showHistory } : undefined}
        onBack={handleBack}
        // The start screen has this line itself.
        foot={currentPage === 'landing' ? undefined : <OwnUpdateFoot />}
      >
        {renderPersistentFlows()}
        <ScreenBoundary key={currentPage} onStart={() => void handleNavigate('landing')}>
          <Page render={renderPage} />
        </ScreenBoundary>
      </AppShell>

      <NativeProfileDropFeedback visible={nativeDragAccepted} />

      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        onNavigate={handleNavigate}
        showBackupNav={hostedBackupSupported}
        showManageNav={engineHasCommand(state.capabilities?.data, 'scan')}
        onUndoSettings={isAtWork ? undefined : () => {
          if (isPageHeld() || blockProfileImportNavigation()) return;
          setSetupPendingUndo(true);
          setCurrentPage('setup');
        }}
      />

      {/* App-level push progress dialog — driven from the post-save inline
          CTA in SaveFlow. The Backup pane uses its own instance via
          useBackupState; this one is independent so the Save flow doesn't
          need to navigate away while pushing. */}
      <PushProgressDialog
        open={pushDialogOpen}
        totalChunks={pushTotalChunks}
        uploadedChunks={pushUploadedChunks}
        currentChunkIndex={pushCurrentChunkIndex}
      />

      {/* Soft pre-push quota warning for the Save/Setup "push to cloud" actions. */}
      {prePushGuardDialog}

      {/* One-time auto-backup consent prompt. App-level so it can appear after a
          capture from the Save flow (not just on the Backup pane). */}
      <AutoBackupConsent
        open={autoBackupConsentOpen}
        onDecision={handleAutoBackupConsent}
      />

      {/* Folder Path Modal (web fallback) */}
      <Dialog open={showFolderPathModal} onOpenChange={setShowFolderPathModal}>
        <DialogContent data-testid="folder-path-modal" role="dialog">
          <DialogHeader>
            <DialogTitle>Profiles folder</DialogTitle>
            <DialogDescription>
              Your profiles are stored in the following location:
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <div className="flex items-center gap-2">
              <Input 
                value={folderPathForModal} 
                readOnly 
                className="flex-1 font-mono text-sm select-all"
                data-testid="folder-path-input"
              />
              <Button
                ref={folderPathCopyFeedback.buttonRef}
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await folderPathCopyFeedback.triggerAsync(
                    () => copyText(folderPathForModal),
                    'Copied',
                    'Copy failed'
                  );
                }}
                aria-label="Copy path"
                className="relative"
              >
                <Copy className="h-4 w-4" />
                <InlineFeedbackPopover feedback={folderPathCopyFeedback.feedback} />
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setShowFolderPathModal(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Profile Name Modal */}
      <Dialog open={showProfileNameModal} onOpenChange={(open) => {
        if (!open && !profileNameModalSuccess) {
          // Treat closing via X button same as Cancel - delete profile in save mode
          handleCancelProfileName();
        }
      }}>
        <DialogContent 
          data-testid="profile-name-modal" 
          role="dialog"
          onInteractOutside={(e) => {
            if (!profileNameModalSuccess) {
              e.preventDefault();
            }
          }}
          onEscapeKeyDown={(e) => {
            if (!profileNameModalSuccess) {
              e.preventDefault();
              // Treat Escape same as Cancel - delete profile in save mode
              handleCancelProfileName();
            }
          }}
        >
          {profileNameModalSuccess ? (
            // Transitory success state - calm, intentional animation (2x slower)
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              className="py-12 flex flex-col items-center justify-center gap-4"
            >
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.2, duration: 0.8, ease: [0.34, 1.56, 0.64, 1] }}
                className="w-16 h-16 rounded-full bg-success/10 flex items-center justify-center"
              >
                <CheckCircle2 className="w-10 h-10 text-success" />
              </motion.div>
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4, duration: 0.6 }}
                className="text-center space-y-1"
              >
                <p className="text-lg font-semibold text-status-success">Profile saved</p>
                <p className="text-sm text-muted-foreground">{savedProfileDisplayName}</p>
              </motion.div>
            </motion.div>
          ) : (
            // Normal input state
            <>
              <DialogHeader>
                <DialogTitle>Save profile</DialogTitle>
                <DialogDescription>
                  Give this profile a name (optional). Leave empty to use filename.
                </DialogDescription>
              </DialogHeader>
              <div className="py-4 space-y-3">
            {/* Capture summary */}
            {pendingCaptureDraft && settings.showDetails && (
              <div className="p-2 bg-muted/30 rounded text-xs">
                <span className="font-mono">{pendingCaptureDraft.capturedAppsCount} apps captured</span>
              </div>
            )}
            <Input 
              value={profileNameModalValue}
              onChange={(e) => setProfileNameModalValue(e.target.value)}
              placeholder="Profile name"
              className="w-full"
              data-testid="profile-name-input"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleSaveProfileName();
                }
              }}
            />
              </div>
              <DialogFooter className="gap-2 sm:gap-0">
                <Button variant="secondary" onClick={handleCancelProfileName} data-testid="profile-name-cancel">
                  Cancel
                </Button>
                <Button onClick={handleSaveProfileName} data-testid="profile-name-save" disabled={isSavingProfile}>
                  {isSavingProfile ? 'Saving...' : 'Save profile'}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Question open={showDeleteProfileModal} onClose={() => setShowDeleteProfileModal(false)} title={`Delete ${deleteProfileName}?`} text={<span role="status">{[!deleteCloudId ? 'You cannot get it back.' : 'All its online versions go, and you cannot get them back.', deleteCloudId && fileStaysOf === deleteCloudId ? 'Its file on this computer stays.' : deleteSays].filter(Boolean).join(' ')}</span>} className="tone-setup">
        <GoButton onClick={() => setShowDeleteProfileModal(false)}>Keep it</GoButton>
        <SideButton onClick={() => void (deleteCloudId ? handleDeleteCloudSave(deleteCloudId) : handleDeleteProfile())}>Delete it</SideButton>
      </Question>

      {/* Log Viewer Modal */}
      <LogViewerModal
        open={showLogViewerModal}
        onOpenChange={setShowLogViewerModal}
        logContent={logViewerContent}
        title={logViewerTitle}
        isLoading={logViewerLoading}
        error={logViewerError}
      />

      <Dialog
        open={claimOnboarding.collisionPending !== null}
        onOpenChange={(open) => {
          if (!open && !claimOnboarding.logoutBusy) claimOnboarding.cancelCollision();
        }}
      >
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Set up another account?</DialogTitle>
            <DialogDescription>
              This purchase link sets up another Endstate account. Sign out of your current
              account to continue, or cancel to keep working in this account.
            </DialogDescription>
          </DialogHeader>
          {claimOnboarding.logoutError && (
            <div
              role="alert"
              className="rounded-md border border-danger/30 bg-danger/10 p-3 text-sm text-danger-foreground"
            >
              {claimOnboarding.logoutError}
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="secondary"
              disabled={claimOnboarding.logoutBusy}
              onClick={claimOnboarding.cancelCollision}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={claimOnboarding.logoutBusy}
              onClick={() => void claimOnboarding.signOutAndContinue()}
            >
              {claimOnboarding.logoutBusy ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Signing out
                </>
              ) : (
                'Sign out and continue'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ClaimSessionCheckDialog
        open={shouldShowSessionCheckModal(
          authSessionTruth,
          claimSessionCheckFailed,
          claimOnboarding.sessionCheckPending,
        )}
        busy={claimSessionCheckBusy}
        onRetry={() => void retryClaimSessionCheck()}
      />

      <ReauthDialog
        open={reauthDialogOpen}
        settings={settings}
        providerKind={backupProviderKind}
        expectedEmail={reauthExpectedEmail}
        onDismiss={() => setReauthDialogOpen(false)}
        onReauthenticated={async () => {
          setReauthDialogOpen(false);
          invalidateBackupStatusRequests();
          setAuthSessionTruth(authSucceeded);
          // Engine has a fresh session — refresh status (and list).
          // If anything errors here, the pane keeps its prior state
          // and the user can retry manually from the pane's CTA.
          try {
            const next = await readAndApplyBackupStatus();
            if (next?.signedIn && (selfHostedBackupService || next.subscriptionStatus !== 'none')) {
              const list = await backupList(settings);
              setBackupListData(list.backups);
            }
          } catch {
            // Leave pane state intact; the pane will surface the
            // next failure via its own error card.
          }
        }}
      />
      {shownKeyFile !== null && (
        <RecoveryKeyDialog
          key={shownKeyFile} open recoveryKeySavedTo={shownKeyFile}
          onContinue={(isFileLeft) => {
            // To the end, so that a file without a key does not hide the next one. This also looks at the files again.
            noteKeyFile(shownKeyFile);
            if (!isFileLeft) setHeldKeys((files) => files.filter((file) => file !== shownKeyFile));
            setShownKeyFile(null);
          }}
        />
      )}
      <LeaveGuard tone={currentPage === 'setup' ? 'tone-setup' : currentPage === 'manage' ? 'tone-manage' : 'tone-history'} />
    </HostOsContext.Provider>
  );
}

function App() {
  return (
    <ToastProvider>
      <UpdatePrompt />
      <AppContent />
    </ToastProvider>
  );
}

export default App;
