/**
 * SetupFlow - Import + apply flow (ADR-001)
 *
 * Presents a drop zone for zip/manifest import alongside a list of existing
 * profiles. Selecting a profile triggers the preview/apply flow inline.
 */

import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Download, FolderOpen, RefreshCw, Loader2, CheckCircle2, XCircle, Play, Eye, Trash2, Settings2, RotateCcw, Info, Cloud } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FilterChip } from '@/components/ui/filter-chip';
import { NavButton } from '@/components/ui/nav-button';
import { Card, CardContent } from '@/components/ui/card';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { DropZone, NativeProfileDropFeedback } from './drop-zone';
import { prefersReducedMotion, DURATIONS, EASING } from '@/lib/motion';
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
  EndstateRevertData,
  EndstateRollbackData,
  EndstateVerifyData,
  DestinationChoices,
  RestoreIntent,
  RestoreModuleRef,
  RestoreTargetMapping,
  ProfileInspectionData,
} from '@/types';
import type { EngineExecResult } from '@/lib/engine-exec';
import type { ConfigProgressEvent } from '@/lib/streaming-events';
import { RestoreIntentToggle } from '@/components/app/overview/components/restore-intent-toggle';
import { ConfigModuleSelector } from '@/components/app/overview/components/config-module-selector';
import { ConfigResolutionList } from './config-resolution-list';
import { ConfigMigrationProgress } from './config-migration-progress';
import { ProfileContentsModal } from './profile-contents-modal';
import { EngineEnvelopeError } from '@/lib/engine-envelope-error';
import {
  type AppEvent,
  type StatusKey,
  type SemanticColor,
  getColorClasses,
  getPhaseAwareStatus,
  getPhaseAwareStatusForEvent,
  getActivityRowLabel,
  getRestoreUiStatus,
  isUnknownApplyOutcome,
  appRowHasSettings,
} from '@/lib/apply-utils';
import { countRestoreOutcomes } from '@/lib/restore-activity';
import {
  NON_APP_SETTINGS_KINDS,
  SETTINGS_GROUP_COPY,
  appModuleKey,
  settingsKind,
  settingIdsOfModules,
  settingsModulesPhrase,
} from '@/lib/settings-kind';
import { formatAppIdentity } from '@/lib/app-identity';
import type { SourceInventory } from '@/lib/source-inventory';
import { UNDO_LABEL, setupLeftover } from '@/lib/undo-copy';
import type { ConfigModuleInfo, SubscriptionStatus } from '@/types';
import { HostedBackupChip } from '@/components/app/backup/hosted-backup-chip';
import { ProfileCloudBadge } from '@/components/app/backup/profile-cloud-badge';
import { profileKeyFor } from '@/lib/profile-key';
import { ProfileStorageChip } from '@/components/app/backup/profile-storage-chip';
import { CommandWarningList } from '@/components/app/command-warning-list';
import { BackendSetupNotice } from '@/components/app/backend-setup-notice';
import { readBackendSetup, withoutBackendSetup, type BackendSetupAnswer, type BackendSetupState } from '@/lib/backend-setup';
import { DestinationSetupDetails, NEEDS_SETUP, programIdentity, reasonText, SetupSettingResults, settingAppName, skippedReason } from './destination-setup-details';
import { SetupRunControls, type UndoReport } from './setup-run-controls';
import { UndoExceptions } from './undo-exceptions';
import { leftAloneReason, revertHasSomething, revertTarget, type RevertResult } from '@/lib/run-undo';
import { mergeDestinationChoice } from '@/lib/destination-choices';
import { allEntries, entriesOf } from '@/lib/join-apps';
import { onlyPendingUndo, pendingUndoItems, undoRefusal, type UndoRefusal } from '@/lib/undo-refusal';
import { useOneRun } from '@/lib/use-one-run';
import { rollbackFoundNoRun, rollbackHasChanges, type RollbackResult } from '@/lib/rollback-newest-run';

/** The outcomes of a setup after which the same consent can simply be given again. */
const SETUP_RETRY_STATES: ReadonlySet<BackendSetupState | 'none'> = new Set(['cancelled', 'not-authorized', 'failed']);

type SetupPhase = 'browse' | 'previewing' | 'preview-done' | 'applying' | 'apply-done' | 'error'
  | 'undo-checking' | 'undo-confirm' | 'undo-rollback' | 'undo-empty' | 'undo-running' | 'undo-done' | 'undo-error';

/**
 * A filter chip's classes for a row status colour, so a chip matches the rows
 * it filters. The muted token's 10% fill does not show, so a muted chip takes
 * a half-strength muted surface to keep its shape.
 */
function chipColorClasses(color: SemanticColor): string {
  const colors = getColorClasses(color);
  return `${color === 'muted' ? 'bg-muted/50' : colors.bg} ${colors.text}`;
}

function appIdSet(appIds: string[] | undefined): Set<string> {
  return new Set(appIds ?? []);
}

function isConfigOnlyApp(event: AppEvent, synthesizedAppIds: Set<string>): boolean {
  return synthesizedAppIds.has(event.app);
}

interface ApplyAppCounts {
  total: number;
  installed: number;
  present: number;
  skipped: number;
  failed: number;
  unknown: number;
}

function countApplyActions(
  actions: EndstateApplyData['actions'],
  synthesizedAppIds: Set<string>,
  dryRun: boolean,
): ApplyAppCounts | null {
  if (!actions?.length) return null;

  const authoredActions = actions.filter((action) =>
    !isConfigOnlyAction(action, synthesizedAppIds),
  );
  const installed = authoredActions.filter((action) =>
    action.status === 'installed' || (dryRun && action.status === 'to_install'),
  ).length;
  const present = authoredActions.filter((action) => action.status === 'present').length;
  const failed = authoredActions.filter((action) => action.status === 'failed').length;
  const skipped = authoredActions.filter(action => ['skipped', 'cancelled', 'manual'].includes(action.status)).length;
  const unknown = authoredActions.length - installed - present - failed - skipped;

  return { total: authoredActions.length, installed, present, skipped, failed, unknown };
}

/** Count synthesized terminal rows so legacy callers can adjust action totals per status. */
function countSynthesizedApplyEvents(
  events: AppEvent[],
  synthesizedAppIds: Set<string>,
  dryRun: boolean,
): ApplyAppCounts {
  const synthesizedRows = events.filter((event) =>
    (!event.kind || event.kind === 'app')
    && event.app !== '── APPLY ──'
    && event.app !== '── VERIFY ──'
    && !event.app.startsWith('copy:')
    && isConfigOnlyApp(event, synthesizedAppIds),
  );
  const installed = synthesizedRows.filter((event) =>
    event.statusKey === 'installed' || (dryRun && event.statusKey === 'to_install'),
  ).length;
  const present = synthesizedRows.filter((event) => event.statusKey === 'present').length;
  const failed = synthesizedRows.filter((event) => event.statusKey === 'failed').length;
  const skipped = synthesizedRows.filter(event => event.statusKey && ['skipped', 'cancelled', 'manual'].includes(event.statusKey)).length;
  const unknown = synthesizedRows.length - installed - present - failed - skipped;

  return { total: synthesizedRows.length, installed, present, skipped, failed, unknown };
}

/**
 * The engine's config map is catalog metadata. Only restore modules explicitly
 * advertised for this profile are evidence that the profile carries settings.
 */
function profileConfigModuleMap(
  configMap: Record<string, string> | undefined,
  restoreModules: RestoreModuleRef[] | undefined,
): Record<string, string> {
  const availableModuleIds = new Set(
    (restoreModules ?? []).map((moduleRef) => appModuleKey(moduleRef.id)),
  );
  if (availableModuleIds.size === 0) return {};

  return Object.fromEntries(
    Object.entries(configMap ?? {}).filter(([, moduleId]) =>
      availableModuleIds.has(appModuleKey(moduleId))),
  );
}

interface PreviewResult {
  success?: boolean;
  error?: EndstateError | null;
  installed: number;
  alreadyPresent: number;
  appEvents: AppEvent[];
  /**
   * Envelope actions from the dry-run preview. Each action carries the
   * manifest app `id` (the value `apply --only` matches on) alongside the
   * winget `ref` the streamed item events are keyed by. Optional so older
   * callers/tests without envelope data keep working — the per-app picker
   * simply stays dark without it.
   */
  actions?: EndstateApplyData['actions'];
  /** Ref-less manual rows appended by the engine, not authored profile apps. */
  synthesizedAppIds?: string[];
  /** Ids of the profile's own apps, the only ones `apply --only` accepts. Absent when the profile could not be read. */
  authoredAppIds?: string[];
  restoreModulesAvailable?: RestoreModuleRef[];
  /** Maps winget ID → config module name for apps with settings */
  configModuleMap?: Record<string, string>;
  configResolutions?: ConfigResolution[];
  configResolutionSummary?: ConfigResolutionSummary;
  warnings?: CommandWarning[];
  settings?: EndstateApplyData['settings'];
  destinationChoices?: DestinationChoices;
  destinationChoicesPath?: string;
}

function isSelectableSetting(setting: NonNullable<PreviewResult['settings']>[number]): boolean {
  return setting.status === 'planned' || setting.reason === 'restore_disabled';
}

function setupRestoreModules(preview: PreviewResult | null): RestoreModuleRef[] {
  const modules = new Map((preview?.restoreModulesAvailable ?? []).map(module => [module.id, module]));
  for (const setting of preview?.settings ?? []) {
    const id = setting.moduleId;
    if (isSelectableSetting(setting) && id && !modules.has(id)) {
      modules.set(id, { id, displayName: settingAppName(setting, preview?.actions) ?? id });
    }
  }
  return [...modules.values()];
}

/** The settings of these modules the preview lists, one id per setting (see `settingIdsOfModules`). */
function previewSettingIds(preview: PreviewResult | null, moduleIds: readonly string[]): string[] {
  const rows = new Map<string, number>();
  for (const setting of preview?.settings ?? []) {
    if (isSelectableSetting(setting) && setting.moduleId) {
      rows.set(setting.moduleId, (rows.get(setting.moduleId) ?? 0) + 1);
    }
  }
  return settingIdsOfModules(moduleIds, rows);
}

export interface SetupPreviewOptions {
  restoreIntent: RestoreIntent;
  destinationChoices?: DestinationChoices;
}

function isConfigOnlyAction(
  action: NonNullable<EndstateApplyData['actions']>[number],
  synthesizedAppIds: Set<string>,
): boolean {
  return !!action.id && synthesizedAppIds.has(action.id);
}

/**
 * Every manifest app with an id is selectable except a synthesized settings
 * row and an app the plan skips: a tick on a skipped app would promise an
 * install that never happens. A user-authored manual app is still an app even
 * though it has no package-manager ref. An app already present stays
 * selectable, because its tick decides whether the run covers its settings.
 * This running app has nothing to choose. A row that joins several entries
 * stands for all of them under one id.
 */
function selectablePickerIds(
  actions: EndstateApplyData['actions'],
  synthesizedAppIds: Set<string>,
): string[] {
  return (actions ?? [])
    .filter((action) => action.id && action.status !== 'skipped' && !action.thisApp && !isConfigOnlyAction(action, synthesizedAppIds))
    .map((action) => action.id!);
}

/**
 * Subset mode is only safe when every installable action carries a manifest
 * id. An action with a `ref` but no `id` cannot be expressed in `--only`, so
 * a subset run would silently skip that app — fall back to a full apply
 * instead of dropping it. (The engine always sets ids today; this guards the
 * boundary against future envelope shapes.)
 */
function hasUnmappableInstallable(actions: EndstateApplyData['actions']): boolean {
  return (allEntries(actions) ?? []).some((a) => a.ref && !a.id);
}

function isSelectedConfigModule(moduleId: string, selectedModules: string[]): boolean {
  const selectionKey = appModuleKey(moduleId);
  return selectedModules.some((selectedModule) => appModuleKey(selectedModule) === selectionKey);
}

function selectedCaptureIds(
  resolutions: ConfigResolution[] | undefined,
  selectedModules: string[],
): Set<string> {
  return new Set(
    (resolutions ?? [])
      .filter((resolution) => isSelectedConfigModule(resolution.moduleId, selectedModules))
      .map((resolution) => resolution.captureId),
  );
}

function moduleDisplayNameMap(
  moduleRefs: RestoreModuleRef[] | undefined,
): Record<string, string> {
  const displayNames: Record<string, string> = {};
  for (const moduleRef of moduleRefs ?? []) {
    const displayName = moduleRef.displayName?.trim();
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

    for (const alias of aliases) displayNames[alias] = displayName;
  }
  return displayNames;
}

/**
 * Build the `--only` id list for a subset apply, in envelope action order:
 * every id except the apps the user unticked. Config-only ids and apps the
 * plan skips have no tick, so they are always included and a subset run
 * reports them exactly as an unfiltered run does. The exception is a skipped
 * package from the source system's own list: the profile holds no app for it,
 * and the engine refuses an id it does not know.
 *
 * Note: deselecting a winget app also removes its matched config modules from
 * the engine's restore scope (subset apply = subset restore), even if that
 * module is still checked in the module selector — the engine matches modules
 * against the filtered app set.
 */
function buildOnlyAppIds(
  actions: EndstateApplyData['actions'],
  unticked: Set<string>,
  synthesizedAppIds: Set<string>,
  authoredAppIds: string[] | undefined,
): string[] {
  const authored = authoredAppIds && new Set(authoredAppIds);
  const out: string[] = [];
  for (const a of allEntries(actions) ?? []) {
    if (!a.id) continue;
    if (!isConfigOnlyAction(a, synthesizedAppIds)) {
      if (unticked.has(a.id)) continue;
      // The engine skips this running app, whatever its row says here.
      if ((a.status === 'skipped' || a.thisApp) && authored && !authored.has(a.id)) continue;
    }
    out.push(a.id);
  }
  return out;
}

interface ApplyResult {
  onlyAppIds?: string[];
  /** The modules this run asked the engine to restore; verify checks only these. */
  restoredModules?: string[];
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
  homeManager?: EndstateApplyData['homeManager'];
  warnings?: CommandWarning[];
  error?: EndstateError | null;
  outcome?: string;
  stateRunId?: string;
  settings?: EndstateApplyData['settings'];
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
  liveAppEvents: AppEvent[];
  liveConfigEvents?: ConfigProgressEvent[];
  onPreview: (profile: DiscoveredProfile, options: SetupPreviewOptions) => Promise<PreviewResult>;
  /**
   * `onlyAppIds` is present ONLY when the per-app picker is active and the
   * user selected a strict subset — the caller passes them as
   * `apply --only <ids>`. All-selected (or picker dark) omits the field so
   * the invocation is identical to today.
   */
  onApply: (profile: DiscoveredProfile, options?: ApplyRestoreOptions) => Promise<ApplyResult>;
  /** Capability gate for explicit `apply --restore-target` mappings. */
  restoreTargetSupported?: boolean;
  /**
   * Per-app picker capability gate: true only when the engine advertises
   * `apply --only` (see engineSupportsApplyOnly). False → the preview renders
   * exactly as before, with no checkboxes and no selection affordances.
   */
  applyOnlySupported?: boolean;
  /** Apply is set to change nothing, so it cannot run the one-time setup and asks for no consent. */
  dryRun?: boolean;
  // Undo settings flow
  /** The engine can pass over a run in which every setting has to wait. */
  canSkipPendingUndo?: boolean;
  /** `skipPending` passes over a run in which every setting has to wait. */
  onUndoDryRun?: (skipPending: boolean) => Promise<EngineExecResult<EndstateEnvelope<EndstateRevertData>>>;
  onUndoExecute?: (skipPending: boolean) => Promise<EngineExecResult<EndstateEnvelope<EndstateRevertData>>>;
  onUndoComplete?: (data: EndstateRevertData) => void;
  onVerifyRun?: (profile: DiscoveredProfile, choicesPath?: string, onlyAppIds?: string[], restoredModules?: string[]) => Promise<EngineExecResult<EndstateEnvelope<EndstateVerifyData>>>;
  /** Undo one setup run's apps and settings; without a run id, the newest outstanding run. */
  onRollbackRun?: (runId: string | undefined, dryRun: boolean) => Promise<EngineExecResult<EndstateEnvelope<EndstateRollbackData>>>;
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
  /** Opens the cold-start restore wizard (cloud → local profile). Visible as
   *  a prominent CTA above the drop zone whenever the user is signed in to
   *  Hosted Backup and has at least one cloud backup. Closes the new-machine
   *  discoverability gap — without it, a fresh install with no local profiles
   *  but a paid subscription has no obvious path to pull from the cloud. */
  onRestoreFromCloud?: () => void;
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

/** An app undo that the settings undo on screen does not cover, because it belongs to a different setup. */
function OtherAppsUndo({ onShow }: { onShow: () => void }) {
  return (
    <div className="mb-4 space-y-2 text-xs text-muted-foreground">
      <p>Apps and app preferences from a different setup are not part of this undo.</p>
      <Button variant="secondary" size="sm" onClick={onShow}>Show that app undo</Button>
    </div>
  );
}

export function SetupFlow({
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
  liveAppEvents,
  liveConfigEvents = [],
  onPreview,
  onApply,
  applyOnlySupported = false,
  dryRun = false,
  restoreTargetSupported = false,
  canSkipPendingUndo = false,
  onUndoDryRun,
  onUndoExecute,
  onUndoComplete,
  onVerifyRun,
  onRollbackRun,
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
  onRestoreFromCloud,
  onPushProfileToCloud,
  profileInspectionSupported = false,
  onInspectProfile,
  onReadProfilePackages,
}: SetupFlowProps) {
  const [refreshing, setRefreshing] = useState(false);
  const backupServiceName = hostedBackupProviderKind === 'self-hosted'
    ? 'self-hosted backup'
    : hostedBackupProviderKind === 'endstate-cloud' ? 'Endstate Cloud' : 'backup service';
  // Profile whose "What's inside" summary is open. Inspection is read-only and
  // independent of selection — looking inside a bundle must not start a run.
  const [inspectedProfile, setInspectedProfile] = useState<DiscoveredProfile | null>(null);
  const [phase, setPhase] = useState<SetupPhase>('browse');
  const [selectedProfile, setSelectedProfile] = useState<DiscoveredProfile | null>(null);
  const [previewResult, setPreviewResult] = useState<PreviewResult | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  // The apps of every setup this screen applied, kept after "Back to profiles" clears the result. An undo
  // opened from the profile list removes those same packages, and a ref names one package in any run.
  const [appliedActions, setAppliedActions] = useState<NonNullable<EndstateApplyData['actions']>>([]);
  useEffect(() => {
    const named = (applyResult && !applyResult.dryRun ? allEntries(applyResult.actions) ?? [] : []).filter(action => action.ref && action.name);
    if (named.length) setAppliedActions(earlier => [...named, ...earlier.filter(old => !named.some(action => action.ref === old.ref))]);
  }, [applyResult]);
  const [errorMessage, setErrorMessage] = useState('');
  const [errorRemediation, setErrorRemediation] = useState<string | null>(null);
  const [activeFilters, setActiveFilters] = useState<Set<string>>(new Set());
  const [restoreIntent, setRestoreIntent] = useState<RestoreIntent>('apps-only');
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [restoreTargets, setRestoreTargets] = useState<RestoreTargetMapping[]>([]);
  // Per-app picker: manifest app ids the user left OUT of the run (default
  // none). Kept as exclusions, so an app that a destination choice makes
  // installable arrives ticked in the next preview.
  // Presentation-only — planning stays in the engine.
  const [untickedAppIds, setUntickedAppIds] = useState<Set<string>>(new Set());
  // The answer to the one-time setup that the current run was started with.
  const [setupAnswer, setSetupAnswer] = useState<BackendSetupAnswer>();
  // Undo flow state
  const [undoDryRunData, setUndoDryRunData] = useState<EndstateRevertData | null>(null);
  const [undoExecuteData, setUndoExecuteData] = useState<EndstateRevertData | null>(null);
  // The newest setup run's undo preview, when the restore journal has nothing but the package history does.
  const [undoRollbackPreview, setUndoRollbackPreview] = useState<RollbackResult | null>(null);
  // The run the undo card rolls back when it is the run on screen; otherwise the newest outstanding run, unnamed.
  const [undoRollbackRunId, setUndoRollbackRunId] = useState<string | undefined>(undefined);
  const [undoError, setUndoError] = useState('');
  // Where the files a failed live undo had already replaced were backed up, when the engine says.
  const [undoErrorBackup, setUndoErrorBackup] = useState<string | null>(null);
  // Set when the engine refused the undo for a reason it names; it carries the screen's own title and next step.
  const [undoSkipsPending, setUndoSkipsPending] = useState(false);
  const [undoRefusalCopy, setUndoRefusalCopy] = useState<UndoRefusal | null>(null);
  // The run whose package changes a confirmed undo reversed, so its results stop reading as installed.
  const [undone, setUndone] = useState<(UndoReport & { runId: string }) | null>(null);
  // Set by a setup's own card: only that setup's settings may be undone from there.
  const [undoOwnRunId, setUndoOwnRunId] = useState<string | undefined>(undefined);
  /** Why a setup's own settings undo leaves the preview alone. */
  const [undoLeftAlone, setUndoLeftAlone] = useState('');
  /** The revert preview that goes with the rollback preview when both belong to one run. */
  const [undoRevertPreview, setUndoRevertPreview] = useState<RevertResult | null>(null);
  /** A package undo that the settings undo on screen does not cover, offered by itself. */
  const [undoOtherApps, setUndoOtherApps] = useState<RollbackResult | null>(null);
  const [undoNotViewed, setUndoNotViewed] = useState(false);
  const previewGenerationRef = useRef(0);
  const activePreviewRef = useRef<{
    profilePath: string;
    restoreIntent: RestoreIntent;
    generation: number;
  } | null>(null);
  const previewedProfilePathRef = useRef<string | null>(null);
  const recentlyImportedCardRef = useRef<HTMLDivElement | null>(null);
  const previewModuleDisplayNames = moduleDisplayNameMap(
    previewResult?.restoreModulesAvailable,
  );
  const applyModuleDisplayNames = moduleDisplayNameMap(
    applyResult?.restoreModulesAvailable?.length
      ? applyResult.restoreModulesAvailable
      : previewResult?.restoreModulesAvailable,
  );
  const previewProfileConfigMap = profileConfigModuleMap(
    previewResult?.configModuleMap,
    previewResult?.restoreModulesAvailable,
  );
  const applyRestoreModules = applyResult?.restoreModulesAvailable?.length
    ? applyResult.restoreModulesAvailable
    : previewResult?.restoreModulesAvailable;
  const applyProfileConfigMap = profileConfigModuleMap(
    applyResult?.configModuleMap ?? previewResult?.configModuleMap,
    applyRestoreModules,
  );
  const previewSynthesizedAppIds = appIdSet(previewResult?.synthesizedAppIds);
  // Apply runs the same profile plan as its preview. Keep using preview
  // provenance because the apply result only streams item rows, not actions.
  const applySynthesizedAppIds = previewSynthesizedAppIds;
  const applyActionCounts = applyResult
    ? countApplyActions(
        applyResult.actions,
        applySynthesizedAppIds,
        applyResult.dryRun ?? false,
      )
    : null;
  const synthesizedApplyCounts = applyResult
    ? countSynthesizedApplyEvents(
        applyResult.appEvents,
        applySynthesizedAppIds,
        applyResult.dryRun ?? false,
      )
    : { total: 0, installed: 0, present: 0, skipped: 0, failed: 0, unknown: 0 };
  const fallbackInstalled = Math.max(0, (applyResult?.installed ?? 0) - synthesizedApplyCounts.installed);
  const fallbackPresent = Math.max(0, (applyResult?.alreadyPresent ?? 0) - synthesizedApplyCounts.present);
  const fallbackSkipped = Math.max(0, (applyResult?.skipped ?? 0) - synthesizedApplyCounts.skipped);
  const fallbackFailed = Math.max(0, (applyResult?.failed ?? 0) - synthesizedApplyCounts.failed);
  const applyDisplayAppCounts: ApplyAppCounts = applyActionCounts ?? {
    total: fallbackInstalled + fallbackPresent + fallbackSkipped + fallbackFailed,
    installed: fallbackInstalled,
    present: fallbackPresent,
    skipped: fallbackSkipped,
    failed: fallbackFailed,
    unknown: 0,
  };
  // Settings counts come from the restore rows the results list shows, so the
  // header, the chip and the rows always agree.
  const applyRestoreCounts = countRestoreOutcomes(applyResult?.appEvents ?? []);
  const applyRestoreTotal = Object.values(applyRestoreCounts).reduce((sum, count) => sum + count, 0);
  const applyHasErrors = !!applyResult && (
    applyResult.success === false
    || applyDisplayAppCounts.failed > 0
    || !!applyResult.error
    || applyRestoreCounts.failed > 0
    || applyResult.settings?.some(setting => setting.status === 'failed')
  );
  const partialApply = applyResult?.outcome === 'partial';
  const applySetup = readBackendSetup(applyResult?.warnings);
  // The engine sends no warning after a no. Claim that something was left out only if it was: the
  // setup may have happened elsewhere since the preview. A setup for settings alone names no program.
  const leftForSetup = (actions: EndstateApplyData['actions']) => !!actions?.some(action => action.reason === 'backend_unavailable');
  const declinedSetup = setupAnswer === 'decline'
    && (leftForSetup(applyResult?.actions) || !leftForSetup(previewResult?.actions));
  // A program that this run left out for the setup says so on its own row.
  const applyNeedsSetup = applySetup.state !== 'none' || declinedSetup;
  const unknownApply = isUnknownApplyOutcome(applyResult?.outcome);
  const runUndone = !!applyResult?.stateRunId && applyResult.stateRunId === undone?.runId;
  // The two parts of a run's undo: the screen stops describing each as done once it is undone.
  const appsUndone = runUndone && !!undone?.apps;
  const filesUndone = runUndone && !!undone?.files;
  let applyVerdict = 'Setup complete';
  if (unknownApply) applyVerdict = applyResult?.dryRun ? 'Preview result unknown' : 'Setup result unknown';
  else if (applyResult?.dryRun) {
    applyVerdict = applyHasErrors ? 'Preview completed with errors — nothing was installed' : 'Preview complete — nothing was installed';
  } else if (applyResult?.outcome === 'failed') applyVerdict = 'Setup failed';
  else if (applyHasErrors) applyVerdict = 'Setup completed with errors';
  else if (partialApply) applyVerdict = 'Setup partially completed';
  // An undo of the apps leaves the files that the run placed. The run's own data says whether any stay.
  const undoLeftover = setupLeftover(applyResult, applyRestoreCounts.restored);
  const runRestored = applyRestoreCounts.restored > 0
    || !!applyResult?.configResolutions?.some(resolution => resolution.status === 'restored' || resolution.status === 'rollback_failed');
  // The undo's own verdict, said once: the undo card below this header leaves its title out.
  if (runUndone && undone) applyVerdict = undone.verdict;
  const reduced = prefersReducedMotion();
  const transition = reduced
    ? { duration: 0.01 }
    : { duration: DURATIONS.normal, ease: EASING.easeInOut };
  const interactionBlocked = isRunning || profileImportActive;
  // Apply and undo share one latch: a second press while any of them runs starts nothing.
  const oneRun = useOneRun();

  // Reset internal state when resetKey changes (parent signals a fresh start)
  useEffect(() => {
    if (resetKey !== undefined && resetKey > 0) {
      previewGenerationRef.current += 1;
      activePreviewRef.current = null;
      setPhase('browse');
      setSelectedProfile(null);
      setPreviewResult(null);
      setApplyResult(null);
      setErrorMessage('');
      setErrorRemediation(null);
      setActiveFilters(new Set());
      setRestoreIntent('apps-only');
      setSelectedModules([]);
      setRestoreTargets([]);
      setUntickedAppIds(new Set());
      previewedProfilePathRef.current = null;
      setUndoDryRunData(null);
      setUndoExecuteData(null);
      setUndoError('');
      setUndoErrorBackup(null);
      setUndoRefusalCopy(null);
      clearUndoScope();
    }
  }, [resetKey]);

  useEffect(() => {
    if (!recentlyImportedProfile || phase !== 'browse') return;
    const card = recentlyImportedCardRef.current;
    card?.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [phase, recentlyImportedProfile, reduced]);

  const toggleFilter = (key: string) => {
    setActiveFilters(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const clearFilters = () => setActiveFilters(new Set());

  /** Filter events based on active filter set (OR logic). */
  /**
   * Phase separator headers and raw config copy operations are internal engine
   * detail, never shown. Shared with the chip counts so a chip can never
   * advertise a number the list below it will not render.
   */
  const isDisplayableEvent = (e: AppEvent) =>
    e.app !== '── APPLY ──' && e.app !== '── VERIFY ──' && !e.app.startsWith('copy:');

  /** Restore rows are settings, never apps: app chips and app filters skip them. */
  const isAppRow = (e: AppEvent) => !e.kind || e.kind === 'app';

  /** An app row that carries settings: it has a settings module, or it exists only for its settings. */
  const carriesSettings = (
    e: AppEvent,
    configMap: Record<string, string>,
    synthesizedAppIds: Set<string>,
  ) => appRowHasSettings(e, configMap) || isConfigOnlyApp(e, synthesizedAppIds);

  /**
   * The rows the `settings` filter shows. A run that restored settings lists
   * each setting as its own row, so those are the settings rows; otherwise (a
   * preview, or a run with no restore rows) they are the app rows that carry
   * settings. The chip counts with this same test, so the chip always equals
   * the rows a click on it shows.
   */
  const settingsRowTest = (
    events: AppEvent[],
    configMap: Record<string, string>,
    synthesizedAppIds: Set<string>,
  ) => {
    const hasSettingRows = events.some((e) => isDisplayableEvent(e) && !isAppRow(e));
    return (e: AppEvent) => (hasSettingRows
      ? !isAppRow(e)
      : isAppRow(e) && carriesSettings(e, configMap, synthesizedAppIds));
  };

  const settingsRowCount = (
    events: AppEvent[],
    configMap: Record<string, string>,
    synthesizedAppIds: Set<string>,
  ) => {
    const isSettingsRow = settingsRowTest(events, configMap, synthesizedAppIds);
    return events.filter((e) => isDisplayableEvent(e) && isSettingsRow(e)).length;
  };

  /** Winget apps carrying no settings — the `apps_only` filter's rows. */
  const appsOnlyCount = (
    events: AppEvent[],
    configMap: Record<string, string>,
    synthesizedAppIds: Set<string>,
  ) =>
    events.filter(
      (e) =>
        isDisplayableEvent(e)
        && isAppRow(e)
        && !carriesSettings(e, configMap, synthesizedAppIds),
    ).length;

  const filterEvents = (
    events: AppEvent[],
    configMap: Record<string, string>,
    synthesizedAppIds: Set<string>,
  ) => {
    const filtered = events.filter(isDisplayableEvent);
    if (activeFilters.size === 0) return filtered;
    const isSettingsRow = settingsRowTest(filtered, configMap, synthesizedAppIds);
    return filtered.filter(event => {
      if (activeFilters.has('settings') && isSettingsRow(event)) return true;
      if (!isAppRow(event)) return false;
      const statusKey: StatusKey = event.statusKey || 'skipped';
      for (const f of activeFilters) {
        // The filter set had a positive "has settings" filter but no way to ask
        // the opposite question — "which of these are just app installs?" —
        // which is the more common one when reviewing a plan.
        if (f === 'apps_only' && !carriesSettings(event, configMap, synthesizedAppIds)) return true;
        // Manual and cancelled rows share the engine's skipped outcome.
        if (f === 'skipped' && ['skipped', 'manual', 'cancelled'].includes(statusKey)) return true;
        if (f === statusKey) return true;
      }
      return false;
    });
  };

  // The rows the results list shows. A rollback removes packages, so afterwards their rows go; a
  // revert puts settings and files back, so afterwards the settings rows and the settings-only
  // entries go too.
  const applyEvents = (applyResult?.appEvents ?? []).filter(e => {
    const installRow = isAppRow(e) && !isConfigOnlyApp(e, applySynthesizedAppIds);
    return installRow ? !appsUndone : !filesUndone;
  });

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshProfiles();
    } finally {
      setRefreshing(false);
    }
  };

  const previewIsActive = (
    profile: DiscoveredProfile,
    intent: RestoreIntent,
    generation: number,
  ) => {
    const active = activePreviewRef.current;
    return active?.profilePath === profile.path
      && active.restoreIntent === intent
      && active.generation === generation;
  };

  const handleSelectProfile = (profile: DiscoveredProfile) => {
    setSelectedProfile(profile);
    setRestoreIntent('apps-only');
    setSelectedModules([]);
    setRestoreTargets([]);
    previewedProfilePathRef.current = null;
    setUntickedAppIds(new Set());
    void handlePreview(profile, 'apps-only');
  };

  const handlePreview = async (
    profile: DiscoveredProfile,
    intent: RestoreIntent,
    destinationChoices?: DestinationChoices,
    keepSelection = !!destinationChoices,
  ) => {
    const generation = previewGenerationRef.current + 1;
    previewGenerationRef.current = generation;
    activePreviewRef.current = {
      profilePath: profile.path,
      restoreIntent: intent,
      generation,
    };
    setPhase('previewing');
    setPreviewResult(null);
    setApplyResult(null);
    setErrorMessage('');
    setErrorRemediation(null);
    setActiveFilters(new Set());
    if (!keepSelection) setSelectedModules([]);
    setRestoreTargets([]);
    try {
      const result = await onPreview(profile, {
        restoreIntent: intent,
        ...(destinationChoices ? { destinationChoices } : {}),
      });
      if (!previewIsActive(profile, intent, generation)) return;
      setPreviewResult(result);
      if (keepSelection) {
        const remainingModules = new Set(setupRestoreModules(result).map(module => module.id));
        setSelectedModules(current => current.filter(id => remainingModules.has(id)));
      }
      previewedProfilePathRef.current = profile.path;
      setPhase('preview-done');
    } catch (err) {
      if (!previewIsActive(profile, intent, generation)) return;
      const previewError = err instanceof Error ? err : new Error('Preview failed');
      setErrorMessage(previewError.message);
      setErrorRemediation(err instanceof EngineEnvelopeError ? err.remediation ?? null : null);
      setPhase('error');
    }
  };

  const handleReviewImportedProfile = (profile: DiscoveredProfile) => {
    onRecentlyImportedConsumed?.();
    handleSelectProfile(profile);
  };

  const changeDestinationChoice = (sourceId: string, choice: DestinationChoices[string] | null, scope: 'app' | 'device' = 'app') => {
    if (!selectedProfile || interactionBlocked || !previewResult?.destinationChoices) return;
    const row = previewResult.actions?.find(action => entriesOf(action).some(entry => entry.mapping?.sourceId === sourceId));
    const entries = row ? entriesOf(row) : [];
    // A choice on a row is a choice for every entry in it. A playback device belongs to the one source.
    const sourceIds = scope === 'app'
      ? new Set([sourceId, ...entries.flatMap(entry => entry.mapping?.sourceId ?? [])])
      : [sourceId];
    const choices = { ...previewResult.destinationChoices };
    for (const id of sourceIds) {
      const merged = mergeDestinationChoice(choices[id], choice, scope);
      if (merged) choices[id] = merged;
      else delete choices[id];
    }
    // A choice for an app asks for that app, so it is ticked again.
    const chosen = new Set(entries.map(entry => entry.id));
    setUntickedAppIds(current => new Set([...current].filter(id => !chosen.has(id))));
    void handlePreview(selectedProfile, restoreIntent, choices);
  };

  /** Look again after the person ran the setup in a terminal; what they chose stays chosen. */
  const checkSetupAgain = () => {
    if (!selectedProfile || interactionBlocked) return;
    void handlePreview(selectedProfile, restoreIntent, previewResult?.destinationChoices, true);
  };

  const handleApply = (backendSetup?: BackendSetupAnswer) => oneRun(async () => {
    if (!selectedProfile) return;
    const settingsCount = setupRestoreModules(previewResult).length;
    // Per-app subset: only when the engine advertises --only AND the user
    // deselected at least one app. All-selected omits the field entirely so
    // the apply invocation is byte-identical to a picker-less run.
    const pickerIds = selectablePickerIds(previewResult?.actions, previewSynthesizedAppIds);
    const unmappable = hasUnmappableInstallable(previewResult?.actions);
    if (unmappable && applyOnlySupported) {
      console.warn('[setup-flow] installable action without a manifest id in preview; per-app subset disabled for this apply');
    }
    const subsetActive = applyOnlySupported && !unmappable && pickerIds.some((id) => untickedAppIds.has(id));
    const allowedCaptureIds = selectedCaptureIds(previewResult?.configResolutions, selectedModules);
    const relevantRestoreTargets = restoreTargets.filter(
      (mapping) => allowedCaptureIds.has(mapping.captureId),
    );
    const explicitRestoreTargets = restoreIntent === 'apps-and-settings'
      && selectedModules.length > 0
      && relevantRestoreTargets.length > 0
      ? relevantRestoreTargets
      : undefined;
    const restoreOpts: ApplyRestoreOptions | undefined = settingsCount > 0 || previewResult?.destinationChoicesPath
      ? {
          restoreIntent,
          selectedModules,
          ...(previewResult?.destinationChoicesPath ? { destinationChoicesPath: previewResult.destinationChoicesPath } : {}),
          ...(explicitRestoreTargets ? { restoreTargets: explicitRestoreTargets } : {}),
          // Thread engine display-name context so live restore rows read
          // "Notepad++ · contextMenu.xml" during streaming, not just after the
          // terminal envelope lands.
          ...(previewResult?.restoreModulesAvailable ? { restoreModulesAvailable: previewResult.restoreModulesAvailable } : {}),
          ...(Object.keys(previewProfileConfigMap).length > 0 ? { configModuleMap: previewProfileConfigMap } : {}),
        }
      : undefined;
    const selected = subsetActive
      ? { ...(restoreOpts ?? {}), onlyAppIds: buildOnlyAppIds(previewResult?.actions, untickedAppIds, previewSynthesizedAppIds, previewResult?.authoredAppIds) }
      : restoreOpts;
    const options: ApplyRestoreOptions | undefined = backendSetup ? { ...(selected ?? {}), backendSetup } : selected;
    setSetupAnswer(backendSetup);
    setPhase('applying');
    setApplyResult(null);
    setErrorMessage('');
    setErrorRemediation(null);
    setActiveFilters(new Set());
    try {
      const result = await onApply(selectedProfile, options);
      setApplyResult({
        ...result,
        onlyAppIds: options?.onlyAppIds,
        restoredModules: options?.restoreIntent === 'apps-and-settings' ? options.selectedModules ?? [] : [],
      });
      setPhase('apply-done');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Apply failed');
      setErrorRemediation(err instanceof EngineEnvelopeError ? err.remediation ?? null : null);
      setPhase('error');
    }
  });

  const clearUndoScope = () => {
    setUndoOwnRunId(undefined);
    setUndoLeftAlone('');
    setUndoRevertPreview(null);
    setUndoOtherApps(null);
    setUndoNotViewed(false);
  };

  const handleBackToProfiles = () => {
    clearUndoScope();
    previewGenerationRef.current += 1;
    activePreviewRef.current = null;
    setPhase('browse');
    setSelectedProfile(null);
    setPreviewResult(null);
    setApplyResult(null);
    setErrorMessage('');
    setErrorRemediation(null);
    setRestoreIntent('apps-only');
    setSelectedModules([]);
    setRestoreTargets([]);
    setUntickedAppIds(new Set());
    previewedProfilePathRef.current = null;
    setUndoDryRunData(null);
    setUndoExecuteData(null);
    setUndoRollbackPreview(null);
    setUndoError('');
    setUndoErrorBackup(null);
    setUndoRefusalCopy(null);
    onFlowReset?.();
  };

  /** The newest setup's package undo, when it has something to undo. It is offered apart from a settings undo. */
  const newestRunChanges = async () => {
    if (!onRollbackRun) return null;
    try {
      const newest = await onRollbackRun(undefined, true);
      return rollbackHasChanges(newest) ? newest : null;
    } catch {
      // The settings undo on screen stands without this offer.
      return null;
    }
  };

  const showOtherApps = () => {
    setUndoRollbackPreview(undoOtherApps);
    setUndoRollbackRunId(undefined);
    setUndoRevertPreview(null);
    setPhase('undo-rollback');
  };

  /** A setup's own card never offers to pass over to the setup before it. */
  const waitingCopy = (copy: UndoRefusal, ownRunId: string | undefined) => (ownRunId ? { ...copy, offerEarlier: false } : copy);

  /**
   * Start the undo checking flow — fires dry-run and transitions based on result.
   * `ownRunId` is set by a setup's own card, which may undo that setup's settings and no other.
   */
  const handleStartUndo = (skipPending = false, ownRunId?: string) => oneRun(async () => {
    // A second undo beside a running one could revert a restore that the first one is about to reach.
    if (!onUndoDryRun || isRunning) return;
    setUndoSkipsPending(skipPending);
    setPhase('undo-checking');
    setUndoDryRunData(null);
    setUndoExecuteData(null);
    setUndoRollbackPreview(null);
    setUndoError('');
    setUndoErrorBackup(null);
    setUndoRefusalCopy(null);
    clearUndoScope();
    setUndoOwnRunId(ownRunId);
    try {
      const result = await onUndoDryRun(skipPending);
      if (!result.success) {
        const refusal = undoRefusal(result.envelope?.error, 'preview');
        // The engine can still undo apps and app preferences when it refuses the settings.
        if (!ownRunId) setUndoOtherApps(await newestRunChanges());
        if (refusal) {
          // The refusal names no run, so a live undo from a setup's own card could reach another's.
          setUndoRefusalCopy(ownRunId && refusal.offerUndo
            ? { ...refusal, offerUndo: false, nextStep: 'Undo changes, in the profile list, can finish it.' }
            : refusal);
          setUndoError(refusal.message);
          setPhase('undo-error');
          return;
        }
        // An engine that cannot undo never gets here: the host checks its capabilities before the call.
        const stderr = (result.stderr || result.error.stderr || '').trim();
        setUndoError(stderr || result.error.message);
        setPhase('undo-error');
        return;
      }
      const envelope = result.envelope as EndstateEnvelope<EndstateRevertData>;
      const data = envelope.data;
      if (ownRunId && revertHasSomething(data) && revertTarget(data) !== ownRunId) {
        setUndoLeftAlone(leftAloneReason(data));
        setPhase('undo-empty');
        return;
      }
      // An undo that only finishes an interrupted restore changes settings back and names no run.
      if (!data.revertedRestoreRunId && data.revertCount === 0) {
        // The restore journal holds only files restored by a copy. A setup whose settings went through
        // the package generation has its undo in the rollback, so the answer is not "nothing" yet.
        // The run on screen is previewed first: the engine undoes a named run only when it is the newest
        // outstanding one, and only then does that run's data say what the undo leaves.
        const onScreen = ownRunId ?? (applyResult && !applyResult.dryRun ? applyResult.stateRunId : undefined);
        const screenRunId = appsUndone ? undefined : onScreen;
        const screenRollback = onRollbackRun && screenRunId ? await onRollbackRun(screenRunId, true) : null;
        const ownRun = !!screenRollback && rollbackHasChanges(screenRollback);
        const rollback = ownRun || ownRunId ? screenRollback : onRollbackRun ? await onRollbackRun(undefined, true) : null;
        setUndoRollbackRunId(ownRun || ownRunId ? screenRunId : undefined);
        // A refusal that is not "no outstanding run" still names an undo that exists, so the card shows it.
        if (rollback && (rollbackHasChanges(rollback) || (rollback.envelope?.success !== true && !rollbackFoundNoRun(rollback)))) {
          setUndoNotViewed(!ownRun && !!screenRollback && rollbackFoundNoRun(screenRollback));
          setUndoRollbackPreview(rollback);
          setPhase('undo-rollback');
          return;
        }
        // Not "nothing to undo": every setting left to undo waits for its desktop.
        const waiting = onlyPendingUndo(data);
        if (waiting) {
          setUndoRefusalCopy(waitingCopy(waiting, ownRunId));
          setUndoError(waiting.message);
          setPhase('undo-error');
          return;
        }
        setUndoDryRunData(data);
        setPhase('undo-empty');
        return;
      }
      // The revert names its setup, so that setup's apps and preferences are undone with it.
      const target = revertTarget(data);
      if (!ownRunId && onRollbackRun && target) {
        const own = await onRollbackRun(target, true);
        if (rollbackHasChanges(own) || (own.envelope?.success !== true && !rollbackFoundNoRun(own))) {
          setUndoRollbackPreview(own);
          setUndoRollbackRunId(target);
          setUndoRevertPreview(result);
          setPhase('undo-rollback');
          return;
        }
        setUndoOtherApps(await newestRunChanges());
      }
      setUndoDryRunData(data);
      setPhase('undo-confirm');
    } catch (err) {
      setUndoError(err instanceof Error ? err.message : String(err));
      setPhase('undo-error');
    }
  });

  /** Execute the undo operation */
  const handleExecuteUndo = () => oneRun(async () => {
    if (!onUndoExecute) return;
    setPhase('undo-running');
    setUndoRefusalCopy(null);
    setUndoErrorBackup(null);
    try {
      // `revert` takes no run id, so a setup's own undo checks the newest restore again before it changes anything.
      if (undoOwnRunId) {
        const again = await onUndoDryRun?.(undoSkipsPending);
        if (!again?.success || revertTarget(again.envelope!.data) !== undoOwnRunId) {
          setUndoError('The latest settings restore changed since the preview, so nothing was undone.');
          setPhase('undo-error');
          return;
        }
      }
      const result = await onUndoExecute(undoSkipsPending);
      if (!result.success) {
        const refusal = undoRefusal(result.envelope?.error, 'live');
        const backup = result.envelope?.error?.detail?.backupLocation;
        setUndoRefusalCopy(refusal);
        setUndoErrorBackup(typeof backup === 'string' && backup ? backup : null);
        setUndoError(refusal ? refusal.message : result.error.message);
        setPhase('undo-error');
        return;
      }
      const envelope = result.envelope as EndstateEnvelope<EndstateRevertData>;
      const waiting = onlyPendingUndo(envelope.data);
      if (waiting) {
        setUndoRefusalCopy(waitingCopy(waiting, undoOwnRunId));
        setUndoError(waiting.message);
        setPhase('undo-error');
        return;
      }
      setUndoExecuteData(envelope.data);
      if (envelope.data.failCount > 0) {
        setUndoError(`Failed to undo ${envelope.data.failCount} of ${envelope.data.revertCount + envelope.data.skipCount + envelope.data.failCount} settings`);
        setPhase('undo-error');
      } else {
        setPhase('undo-done');
        onUndoComplete?.(envelope.data);
      }
    } catch (err) {
      setUndoError(err instanceof Error ? err.message : String(err));
      setPhase('undo-error');
    }
  });

  // Auto-start undo when triggered from Command Palette
  useEffect(() => {
    if (pendingUndo && onUndoDryRun) {
      handleStartUndo();
      onPendingUndoConsumed?.();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingUndo]);

  // Tail of live events for activity display (filter out phase separator headers)
  const recentEvents = liveAppEvents
    .filter((e) => e.app !== '── APPLY ──' && e.app !== '── VERIFY ──')
    .slice(-8);

  return (
    <motion.div
      initial={{ opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 16 }}
      transition={transition}
      className="min-h-[calc(100vh-4rem)]"
      data-testid="setup-flow"
    >
      {/* Back navigation */}
      <NavButton
        onClick={phase === 'browse' ? onBack : handleBackToProfiles}
        className="mb-6"
        data-testid="setup-flow-back"
        disabled={profileImportActive || phase === 'previewing' || phase === 'applying' || phase === 'undo-checking' || phase === 'undo-running'}
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {phase === 'browse' ? 'Back' : 'Back to profiles'}
      </NavButton>

      {/* Flow header */}
      <div className="flex items-center justify-between gap-3 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-green-500/10">
            <Download className="h-6 w-6 text-green-500" />
          </div>
          <div>
            <h2 className="text-2xl font-semibold">Set up this computer</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              {phase === 'browse'
                ? 'Import a saved setup or choose a profile to install your apps'
                : phase.startsWith('undo')
                ? 'Undo the changes from your last setup'
                : `Setting up from ${selectedProfile?.displayName || selectedProfile?.name || 'profile'}`}
            </p>
          </div>
        </div>
        {phase === 'browse' && onOpenHostedBackup && (
          <HostedBackupChip
            hostedBackupSupported={hostedBackupSupported}
            providerKind={hostedBackupProviderKind}
            signedIn={hostedBackupSignedIn}
            subscriptionStatus={hostedBackupSubscriptionStatus}
            onOpen={onOpenHostedBackup}
          />
        )}
      </div>

      <NativeProfileDropFeedback visible={nativeDragAccepted && phase !== 'browse'} />

      <AnimatePresence mode="wait">
        {/* Browse: Drop zone + Profile list */}
        {phase === 'browse' && (
          <motion.div
            key="browse"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
          >
            {/* Hosted Backup restore CTA — only when the user is signed in and
                has at least one cloud backup. Sits above the drop zone so the
                new-machine path ("I paid for cloud backup, now where is it?")
                is the first thing the user sees rather than a discoverability
                puzzle through the chip. */}
            {hostedBackupSignedIn &&
              onRestoreFromCloud &&
              cloudBackupIndex &&
              cloudBackupIndex.size > 0 && (
                <Card
                  className="mb-4 cursor-pointer border-primary/30 bg-primary/5 hover:border-primary/60 hover:shadow-md transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  onClick={() => !interactionBlocked && onRestoreFromCloud()}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !interactionBlocked) {
                      e.preventDefault();
                      onRestoreFromCloud();
                    }
                  }}
                  tabIndex={interactionBlocked ? -1 : 0}
                  role="button"
                  aria-label={`Restore from ${backupServiceName}`}
                  data-testid="setup-restore-from-cloud-cta"
                >
                  <CardContent className="py-4 px-5 flex items-center gap-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 shrink-0">
                      <Cloud className="h-5 w-5 text-primary" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">
                        Restore from {backupServiceName}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {cloudBackupIndex.size === 1
                          ? '1 backup available in the cloud — pull it to this machine.'
                          : `${cloudBackupIndex.size} backups available in the cloud — pick one to pull.`}
                      </p>
                    </div>
                    <Download className="h-4 w-4 text-primary" aria-hidden="true" />
                  </CardContent>
                </Card>
              )}

            {/* Drop zone for import */}
            <div className="mb-8">
              {profileImportActive && (
                <div
                  className="mb-3 rounded-lg border border-green-500/30 bg-green-500/5 px-4 py-3"
                  role="status"
                  data-testid="profile-import-progress"
                >
                  <p className="text-sm font-medium text-green-500">Importing profile…</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Validating and adding it to your setup list.
                  </p>
                </div>
              )}
              <DropZone
                onFileDrop={onFileDrop}
                onUnsupportedFiles={onUnsupportedFiles}
                onBrowse={onBrowse}
                disabled={interactionBlocked}
                nativeDragAccepted={nativeDragAccepted}
              />
            </div>

            {/* Profile list */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-medium">
                  {profiles.length > 0
                    ? `${profiles.length} ${profiles.length === 1 ? 'profile' : 'profiles'} available`
                    : profilesReadError
                      ? "Couldn't read your profiles folder"
                      : 'No profiles found'}
                </h3>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" size="sm" onClick={onOpenProfilesFolder}>
                    <FolderOpen className="h-3.5 w-3.5 mr-1.5" />
                    Open folder
                  </Button>
                  <Button variant="ghost" size="sm" onClick={handleRefresh} disabled={refreshing || interactionBlocked}>
                    <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
                    Refresh
                  </Button>
                  {onUndoDryRun && (
                    <Button variant="ghost" size="sm" onClick={() => handleStartUndo()} disabled={interactionBlocked}>
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      {UNDO_LABEL}
                    </Button>
                  )}
                </div>
              </div>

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
                {selectedProfile && previewedProfilePathRef.current === selectedProfile.path && (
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
          const previewSetup = readBackendSetup(previewResult.warnings);
          const asksForSetup = previewSetup.state === 'can-set-up' && !dryRun;
          const somethingToApply = previewResult.installed > 0 || activeSettingsCount > 0;
          const pickerIds = selectablePickerIds(pickerActions, previewSynthesizedAppIds);
          const pickerIdSet = new Set(pickerIds);
          const pickerEnabled = applyOnlySupported && pickerIds.length > 0;
          const pickerSelectedCount = pickerIds.filter((id) => !untickedAppIds.has(id)).length;
          // A row stands for every manifest entry that it joins, under one id.
          const memberIdsByRowId = new Map<string, string[]>();
          const manifestIdByEventKey = new Map<string, string>();
          if (pickerEnabled) {
            for (const a of pickerActions) {
              if (!a.id || !pickerIdSet.has(a.id)) continue;
              memberIdsByRowId.set(a.id, entriesOf(a).map((entry) => entry.id));
              for (const entry of entriesOf(a)) {
                if (entry.ref && entry.status !== 'skipped') manifestIdByEventKey.set(entry.ref, a.id);
                manifestIdByEventKey.set(entry.id, a.id);
              }
            }
          }
          // The plan row behind a list row. A streamed event is keyed by the
          // package ref of an app the plan acts on and by the id of any other;
          // a skipped app can share the ref of the app that has it.
          const actionByEventKey = new Map<string, (typeof pickerActions)[number]>();
          for (const a of pickerActions) {
            for (const entry of entriesOf(a)) if (entry.ref && entry.status !== 'skipped') actionByEventKey.set(entry.ref, a);
          }
          for (const a of pickerActions) for (const entry of entriesOf(a)) if (entry.id) actionByEventKey.set(entry.id, a);
          const selectedToInstall = pickerActions.filter((a) =>
            a.id && pickerIdSet.has(a.id) && !untickedAppIds.has(a.id) && (a.status === 'to_install' || a.status === 'installed')).length;
          const selectedPresent = pickerActions.filter((a) =>
            a.status === 'present' && (a.thisApp || (a.id && pickerIdSet.has(a.id) && !untickedAppIds.has(a.id)))).length;
          const displayInstalled = pickerEnabled ? selectedToInstall : adjustedInstalled;
          const displayPresent = pickerEnabled ? selectedPresent : adjustedPresent;
          // The "N apps" chip clears the filters, so it counts the app rows the
          // cleared list shows, manual and skipped apps included. With the
          // picker on it leaves the unticked ones out, like the chips beside it.
          const previewAppRows = previewResult.appEvents.filter((e) =>
            isDisplayableEvent(e) && isAppRow(e) && !isConfigOnlyApp(e, previewSynthesizedAppIds));
          const previewAppChipCount = pickerEnabled
            ? previewAppRows.filter((e) => {
                const appId = manifestIdByEventKey.get(e.app);
                return !appId || !untickedAppIds.has(appId);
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

                <CommandWarningList warnings={withoutBackendSetup(previewResult.warnings)} actions={previewResult.actions} />
                <DestinationSetupDetails
                  needsSetup={previewSetup.state !== 'none'}
                  actions={previewResult.actions}
                  choices={previewResult.destinationChoices}
                  onChange={changeDestinationChoice}
                />
                <SetupSettingResults
                  items={previewResult.settings}
                  actions={previewResult.actions}
                  warnings={previewResult.warnings}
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
                            onClick={() => setUntickedAppIds(new Set())}
                            disabled={pickerSelectedCount === pickerIds.length}
                            data-testid="app-picker-select-all"
                          >
                            Select all
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-auto py-0.5 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
                            onClick={() => setUntickedAppIds(new Set(pickerIds.flatMap((id) => memberIdsByRowId.get(id) ?? [id])))}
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
                        const isSelected = !appId || !untickedAppIds.has(appId);
                        const action = isConfigOnly ? undefined : actionByEventKey.get(event.app);
                        // A program matched to this system is listed above too, under the same name.
                        const name = (action?.mapping && programIdentity(action).name) || event.name || formatAppIdentity(event.app);
                        // A program that waits for the setup is streamed under its package ref, which
                        // finds no skipped plan row, so its line comes from the event itself.
                        const waitsForSetup = previewSetup.state !== 'none' && event.reason === 'backend_unavailable';
                        const skipLines = action?.status === 'skipped'
                          ? skippedReason(action, previewResult.actions, previewSetup.state !== 'none')
                          : waitsForSetup ? [NEEDS_SETUP] : [];
                        return (
                          <div key={`${isConfigOnly ? 'config-' : ''}${event.app}-${i}`} className="flex items-baseline gap-2 text-xs pt-0.5" title={event.title}>
                            {pickerEnabled && !isConfigOnly && (
                              <span className="w-4 flex-shrink-0 flex justify-center self-center">
                                {appId && (
                                  <Checkbox
                                    checked={isSelected}
                                    onCheckedChange={() => {
                                      setUntickedAppIds(prev => {
                                        const next = new Set(prev);
                                        const untick = !next.has(appId);
                                        for (const id of memberIdsByRowId.get(appId) ?? [appId]) {
                                          if (untick) next.add(id);
                                          else next.delete(id);
                                        }
                                        return next;
                                      });
                                    }}
                                    aria-label={`Include ${name}`}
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
                            <span className={`min-w-0 ${wrap || skipLines.length > 0 ? 'break-words' : 'truncate'} ${pickerEnabled && !isSelected ? 'text-muted-foreground' : ''}`}>
                              {name}
                              {event.secondary && (
                                <span className="text-muted-foreground"> · {event.secondary}</span>
                              )}
                              {skipLines.map((line) => <span key={line} className="block text-muted-foreground">{line}</span>)}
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

                {settingsCount > 0 && (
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
                                  : kind === 'desktop'
                                    ? "Changes this computer's GNOME or KDE preferences to match your saved setup."
                                    : undefined}
                                entryNoun={SETTINGS_GROUP_COPY[kind].entry}
                                testId={`config-module-selector-${kind}`}
                              />
                            );
                          })}
                        </>
                      );
                    })()}
                    {/* Choosing "apps and settings" but checking nothing sends
                        no --enable-restore at all, so the run silently becomes
                        apps-only. Say so rather than letting the label imply
                        settings will transfer. A skipped selection is a normal
                        outcome, so the note is neutral, never a warning
                        (docs/ux-guardrails.md). */}
                    {restoreIntent === 'apps-and-settings'
                      && settingsCount > 0
                      && selectedModules.length === 0 && (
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

                {/* Next to the run button, which must not hide that a setup is part of the run. */}
                <BackendSetupNotice setup={previewSetup} rows={previewResult.actions}>
                  {previewSetup.state === 'needs-terminal' && (
                    <Button variant="secondary" size="sm" disabled={interactionBlocked} onClick={checkSetupAgain}>
                      Check again
                    </Button>
                  )}
                </BackendSetupNotice>

                <div className="flex items-center gap-3 mt-4">
                  {previewResult.success === false
                    && selectedProfile
                    && restoreIntent === 'apps-and-settings' && (
                      <Button onClick={() => void handlePreview(selectedProfile, 'apps-and-settings')}>
                        Retry settings preview
                      </Button>
                    )}
                  {/* A run that needs the setup takes a yes or a no; there is no third button that hides the question. */}
                  {(asksForSetup || somethingToApply) && (
                    <Button
                      onClick={() => void handleApply(asksForSetup ? 'consent' : undefined)}
                      data-testid="setup-flow-apply"
                      disabled={
                        previewResult.success === false
                        || interactionBlocked
                        // The ticks do not cover what waits for the setup, so consent does not depend on them.
                        || (!asksForSetup && pickerEnabled && pickerSelectedCount === 0)
                      }
                      className="bg-green-600 hover:bg-green-700 text-white ring-green-600/30 hover:ring-green-600/50"
                    >
                      <Play className="h-4 w-4 mr-2" />
                      {asksForSetup ? 'Set up and apply' : 'Apply changes'}
                    </Button>
                  )}
                  {asksForSetup && somethingToApply && (
                    <Button
                      variant="secondary"
                      onClick={() => void handleApply('decline')}
                      disabled={
                        previewResult.success === false
                        || interactionBlocked
                        || (pickerEnabled && pickerSelectedCount === 0)
                      }
                    >
                      Apply without setup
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
                    {/* The setup has no progress events; the first program row ends it. */}
                    {setupAnswer === 'consent' && recentEvents.length === 0 && (
                      <p role="status" className="text-xs text-muted-foreground mt-0.5">
                        Running the one-time setup. This can take several minutes.
                      </p>
                    )}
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
                    {!appsUndone && applyResult.appEvents.length === 0 && applyDisplayAppCounts.total > 0 && (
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
                {!appsUndone && applyResult.error && (
                  <div className="mb-4 rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2" role="alert">
                    <p className="text-sm text-foreground">{applyResult.error.message}</p>
                    {applyResult.error.remediation && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {applyResult.error.remediation}
                      </p>
                    )}
                  </div>
                )}

                {!appsUndone && (
                  <BackendSetupNotice setup={applySetup} rows={applyResult.actions}>
                    {SETUP_RETRY_STATES.has(applySetup.state) && (
                      <Button variant="secondary" size="sm" disabled={interactionBlocked} onClick={() => void handleApply('consent')}>
                        Try again
                      </Button>
                    )}
                    {(applySetup.state === 'needs-terminal' || applySetup.state === 'blocked') && (
                      <Button variant="secondary" size="sm" disabled={interactionBlocked} onClick={checkSetupAgain}>
                        Check again
                      </Button>
                    )}
                  </BackendSetupNotice>
                )}
                {!appsUndone && declinedSetup && (
                  <div className="mt-4 space-y-2 text-sm text-foreground">
                    <p>The one-time setup was not run. Everything that needs it was skipped.</p>
                    {/* The same selection again with a yes: what this run installed is then present. */}
                    <Button variant="secondary" size="sm" disabled={interactionBlocked} onClick={() => void handleApply('consent')}>
                      Set up and apply
                    </Button>
                  </div>
                )}
                {!appsUndone && <CommandWarningList warnings={withoutBackendSetup(applyResult.warnings)} actions={applyResult.actions} />}
                {!appsUndone && <DestinationSetupDetails needsSetup={applyNeedsSetup} actions={applyResult.actions} />}
                {!appsUndone && <SetupSettingResults items={applyResult.settings} actions={applyResult.actions} warnings={applyResult.warnings} />}
                {restoreIntent === 'apps-and-settings' && (applyResult.configResolutions?.length ?? 0) > 0 && (
                  <ConfigResolutionList
                    resolutions={(applyResult.configResolutions ?? []).filter(resolution => !filesUndone || resolution.status !== 'restored')}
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
                  const applySettingsFailed = filesUndone ? 0 : applyRestoreCounts.failed;
                  const applySettingsProcessed = filesUndone ? 0 : applyRestoreTotal;
                  // With no restore rows, the chip counts the app rows its
                  // filter shows (only when restore was requested).
                  const configMapSettingsCount = restoreIntent === 'apps-and-settings' && !filesUndone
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
                          {applyNeedsSetup && event.reason === 'backend_unavailable' && (
                            <span className="block text-muted-foreground">{reasonText(event.reason, true)}</span>
                          )}
                        </span>
                      </div>
                    );
                  };
                  const showListBox = applyWingetEvents.length > 0 || showApplyConfigOnlySection;
                  // The app counts describe installs that a rollback has just removed.
                  const appCounts = appsUndone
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
                    onRevert={onUndoDryRun && onUndoExecute ? dryRun => (dryRun ? onUndoDryRun(false) : onUndoExecute(false)) : undefined}
                    runId={applyResult.stateRunId}
                    restored={runRestored}
                    onUndone={report => setUndone({ ...report, runId: applyResult.stateRunId! })}
                    actions={applyResult.actions}
                    settings={applyResult.settings}
                    undoneAbove={runUndone}
                    leftover={undoLeftover}
                    leftoverAfterRevert={setupLeftover(applyResult, 0, true)}
                  />
                )}
                <div className="flex items-center gap-3 mt-6">
                  <Button variant="ghost" disabled={isRunning} onClick={handleBackToProfiles}>
                    Back to profiles
                  </Button>
                  {onUndoDryRun && !applyResult.dryRun && !filesUndone && restoreIntent === 'apps-and-settings' && (applyRestoreCounts.restored > 0 || Object.keys(applyProfileConfigMap).length > 0) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isRunning}
                      onClick={() => handleStartUndo(false, applyResult.stateRunId)}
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
                    {undoNotViewed && <p className="text-xs text-muted-foreground mt-0.5">This is not the setup you just viewed.</p>}
                  </div>
                </div>
                {/* Keyed by the run, so a different run's undo starts from its own preview. */}
                <SetupRunControls
                  key={undoRollbackRunId ?? 'newest'}
                  initialRollback={undoRollbackPreview}
                  initialRevert={undoRevertPreview ?? undefined}
                  onRollback={dryRun => onRollbackRun!(undoRollbackRunId, dryRun)}
                  onRevert={undoRevertPreview && onUndoDryRun && onUndoExecute
                    ? dryRun => (dryRun ? onUndoDryRun(undoSkipsPending) : onUndoExecute(undoSkipsPending))
                    : undefined}
                  runId={undoRollbackRunId}
                  restored={!!undoRevertPreview}
                  actions={applyResult?.actions}
                  earlierActions={appliedActions}
                  leftover={undoRollbackRunId && undoRollbackRunId === applyResult?.stateRunId ? undoLeftover : 'unknown'}
                  leftoverAfterRevert={undoRollbackRunId && undoRollbackRunId === applyResult?.stateRunId ? setupLeftover(applyResult, 0, true) : 'unknown'}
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
                    <p className="text-sm font-medium">{undoLeftAlone ? 'Nothing was undone' : 'Nothing to undo'}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {undoLeftAlone
                        ? `${undoLeftAlone} Use Undo changes in the profile list.`
                        : 'No recent setup changes found. Undo only works after a setup that changed your settings.'}
                    </p>
                  </div>
                </div>
                {undoDryRunData && <UndoExceptions data={undoDryRunData} />}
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
            (r) => r.status !== 'skip' && r.status !== 'skipped' && r.status !== 'pending' && r.status !== 'kept',
          );
          const actionableCount = actionableItems.length;
          return (
          <motion.div
            key="undo-confirm"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={transition}
          >
            <Card className="border-l-2 border-l-amber-500/50">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  <RotateCcw className="h-5 w-5 text-amber-500" />
                  <div>
                    <p className="text-sm font-medium">Undo settings changes</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {actionableCount} {actionableCount === 1 ? 'setting' : 'settings'} will be restored to how they were before {undoOtherApps ? 'Endstate restored them' : 'your last setup'}
                    </p>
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

                <UndoExceptions data={undoDryRunData} />

                <p className="text-xs text-amber-500 mb-4">
                  Undo backs up the current files first, then replaces them.
                </p>

                {undoOtherApps && <OtherAppsUndo onShow={showOtherApps} />}

                <DetailsDisclosure title="Details">
                  <div className="space-y-1 text-xs text-muted-foreground">
                    {actionableItems.map((item, idx) => (
                      <div key={`path-${idx}`} className="font-mono truncate" title={item.targetPath}>
                        {item.targetPath}
                      </div>
                    ))}
                    {undoDryRunData.revertedRestoreRunId && (
                      <div className="pt-1">
                        Restore run: <span className="font-mono">{undoDryRunData.revertedRestoreRunId}</span>
                      </div>
                    )}
                    {undoDryRunData.backupLocation && (
                      <div>Backup to: <span className="font-mono truncate">{undoDryRunData.backupLocation}</span></div>
                    )}
                  </div>
                </DetailsDisclosure>

                <div className="flex items-center gap-3 mt-6">
                  <Button
                    onClick={handleExecuteUndo}
                    className="bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    Undo
                  </Button>
                  <Button variant="ghost" onClick={handleBackToProfiles}>
                    Cancel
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
            <Card className="border-l-2 border-l-green-500/50">
              <CardContent className="py-6 px-6">
                <div className="flex items-center gap-3 mb-4">
                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                  <div>
                    <p className="text-sm font-medium">
                      {pendingUndoItems(undoExecuteData).length > 0 ? 'Some changes undone' : 'Changes undone'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {undoExecuteData.revertCount} {undoExecuteData.revertCount === 1 ? 'setting' : 'settings'} restored successfully
                      {undoExecuteData.skipCount > 0 && ` · ${undoExecuteData.skipCount} skipped`}
                    </p>
                  </div>
                </div>
                <UndoExceptions data={undoExecuteData} />
                {undoExecuteData.backupLocation && (
                  <p className="text-xs text-muted-foreground mb-4 break-all">
                    The files it replaced were backed up to: <span className="font-mono">{undoExecuteData.backupLocation}</span>
                  </p>
                )}
                <Button onClick={handleBackToProfiles}>
                  Done
                </Button>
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
                {undoOtherApps && <OtherAppsUndo onShow={showOtherApps} />}
                <div className="flex items-center gap-3">
                  {undoRefusalCopy?.offerUndo && (
                    <Button
                      onClick={handleExecuteUndo}
                      className="bg-amber-600 hover:bg-amber-700 text-white"
                    >
                      Undo
                    </Button>
                  )}
                  {undoRefusalCopy?.offerEarlier && canSkipPendingUndo && !undoSkipsPending && (
                    <Button variant="secondary" onClick={() => handleStartUndo(true)}>
                      Undo the setup before it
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
