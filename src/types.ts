export interface EndstateEnvelope<T = unknown> {
  schemaVersion: string;
  cliVersion: string;
  command: string;
  runId: string;
  timestampUtc: string;
  success: boolean;
  data: T;
  error: EndstateError | null;
}

export interface EndstateError {
  code: string;
  message: string;
  detail?: Record<string, unknown>;
  remediation?: string;
  docsKey?: string;
}

/** Engine-owned compatibility decision for one captured configuration set. */
export type ConfigResolutionKind =
  | 'direct'
  | 'migrate'
  | 'incompatible'
  | 'unknown'
  | 'legacy_unverified';

/** Terminal configuration outcome from a completed command envelope. */
export type ConfigResolutionStatus =
  | 'planned'
  | 'restored'
  | 'skipped'
  | 'failed'
  | 'rolled_back'
  | 'rollback_failed';

/** Portable detection evidence supplied by the engine. Extra keys are additive. */
export interface ConfigDetectionEvidence {
  type: string;
  appId?: string;
  backend?: string;
  platform?: string;
  ref?: string;
  driver?: string;
  [key: string]: unknown;
}

/** Portable, non-secret source instance supplied by the engine. */
export interface ConfigInstanceEvidence {
  id: string;
  detectorId: string;
  rawVersion: string;
  normalizedVersion: string;
  evidence: ConfigDetectionEvidence;
}

/** Portable target candidate supplied by the engine. */
export interface ConfigTargetCandidate {
  id: string;
  moduleId: string;
  detectorId: string;
  rawVersion: string;
  normalizedVersion: string;
  evidence: ConfigDetectionEvidence;
  targetGeneration?: string;
  targetGenerationFingerprint?: string;
  restoreModuleRevision: string;
}

/** A settings folder of an app on this computer. */
export interface ConfigFolder {
  targetInstanceId: string;
  /** Absent when its name has none. */
  version?: string;
  /** The finished value of `--restore-target`. Absent when no saved version fits the folder. */
  restoreTarget?: string;
}

/** Final engine result for one captured configuration set. */
export interface ConfigResolution {
  captureId: string;
  moduleId: string;
  configSetId: string;
  sourceInstance?: ConfigInstanceEvidence;
  sourceInstanceId?: string;
  targetInstanceId?: string;
  targetCandidates: ConfigTargetCandidate[];
  sourceGeneration?: string;
  sourceGenerationFingerprint?: string;
  targetGeneration?: string;
  resolution: ConfigResolutionKind;
  reason: string | null;
  migrationPath: string[];
  captureModuleRevision?: string;
  restoreModuleRevision?: string;
  resolvedTargets: string[];
  status: ConfigResolutionStatus;
  label: string;
  message: string;
  remediation: string | null;
  /** See `ApplyAction`. */
  selected?: boolean;
  // The versions of the settings and of the folders ("Versions and Folders of a Row"). Without a field the engine does
  // not say it, and so does the app.
  /** The version of the folder that they go into, when it is another one than their own. */
  folderVersion?: string;
  installedVersion?: string;
  /** No folder belongs to `installedVersion` yet. */
  installedWithoutFolder?: boolean;
  /** The versions of all saved copies of this set, when there are several. */
  savedVersions?: string[];
  /** Folders that get nothing although a person can expect it. */
  unfilledFolders?: ConfigFolder[];
  /** Each folder that a person can choose for them, besides the one that they go into anyway. */
  folderChoices?: ConfigFolder[];
  /** Set by this app and never by the engine: the events of the files say that some came and some did not. See `withFileEnds`. */
  cameInPart?: boolean;
}

/** Engine-owned aggregate counts for configuration resolutions. */
export interface ConfigResolutionSummary {
  total: number;
  direct: number;
  migrate: number;
  incompatible: number;
  unknown: number;
  legacyUnverified: number;
  selected: number;
  skipped: number;
  failed: number;
}

/** Explicit capture-to-target choice passed back to the engine. */
export interface RestoreTargetMapping {
  captureId: string;
  targetInstanceId: string;
  /** The value of the option as the engine wrote it. Absent for the folder that they go into anyway. */
  restoreTarget?: string;
}

/** The part of a setup that a command is about, from `runScope`. */
export interface RunScope {
  /** What `--only` names: the ids of the apps, and the chosen modules. Absent when it can name nothing, or not every app. */
  onlyAppIds?: string[];
  /** The person left no app of the setup out. */
  everyApp: boolean;
  /** The modules that the person chose, for `--restore-filter`. */
  selectedModules: string[];
  /** The engine's word for what the setup does itself, for the same list. Only when the person chose that part. */
  ownWord?: string;
  /** Which saved version goes to which version of an app, for `--restore-target`. Only what the person chose. */
  restoreTargets?: RestoreTargetMapping[];
  /** The extensions and tools to install, as `kind:name`, for `--install-added`. A preview never gets them. */
  additions?: string[];
}

/** An extension of an editor or a command-line tool that a person added (profile-contract.md, "What a person added to an app"). */
export interface SavedAddition {
  /** `vscode`, `npm` and the like. A newer engine can have another. */
  kind: string;
  name: string;
  version?: string;
  source?: string;
  /** The settings module of the app that it belongs to. */
  app?: string;
}

/** What a setup does with one of them (cli-json-contract.md, `additions`). */
export interface AdditionRow extends SavedAddition {
  shop?: string;
  status: string;
  reason?: string;
  message?: string;
  /** A line for a terminal. The app shows it as text and never runs it. */
  command?: string;
  place?: string;
  commandsIn?: string;
  /** In a preview: the id of the app that the same run installs first. */
  afterApp?: string;
}

/** What an undo does with one of them. */
export type RollbackAddition = Pick<AdditionRow, 'kind' | 'name' | 'version' | 'status' | 'reason' | 'message' | 'command'>;

/** Explicit GUI choices supplied to `apply`; omitted fields keep engine defaults. */
export interface ApplyRestoreOptions extends RunScope {
  /** The setup file that the person saw. The engine refuses the run when the file is another one now. */
  manifestHash: string;
  destinationChoicesPath?: string;
  /**
   * Engine display-name context from the preview envelope, threaded so live
   * restore rows resolve `<module> · <file>` (e.g. "Notepad++ · contextMenu.xml")
   * during streaming rather than only after the terminal envelope lands.
   */
  configModuleMap?: Record<string, string>;
  restoreModulesAvailable?: RestoreModuleRef[];
  /**
   * The answer to the one-time setup that the preview's `backend_setup_required` warning asked
   * about. Omitted when the engine asked nothing.
   */
  backendSetup?: 'consent' | 'decline';
}

/** Engine-authored advisory attached to a completed command result. */
/** An engine warning (`data.warnings`) from capture, plan, apply, restore, rollback or verify. */
export interface CommandWarning {
  code: string;
  message: string;
  driver?: string;
  /** WinGet source the warning concerns (`winget` or `msstore`). */
  source?: string;
  ref?: string;
  /** Config module the warning concerns, e.g. for `config_secret_scope_conflict`. */
  moduleId?: string;
  /** The `target` of the restore item that the warning is about, as the event of the item has it. */
  target?: string;
  /** The file of the setup that the warning is about, the first of `files`, and the line in it. */
  path?: string;
  line?: number;
  files?: number;
  /** The option that changes the outcome, for a person at a terminal. No screen shows it. */
  terminalHint?: string;
}

export interface EndstateHostedBackupCapability {
  supported: boolean;
  /**
   * Engine-normalized identity of the effective backup provider. This is the
   * only signal the GUI may use for Endstate Cloud eligibility; absent or
   * unknown values keep the invitation dark for older engines.
   */
  providerKind?: 'endstate-cloud' | 'self-hosted' | 'unknown';
  minSchemaVersion?: string;
  issuerUrl?: string;
  audience?: string;
  /**
   * True when the engine supports `backup push --if-changed` (content-hash
   * dedup). Tolerant fallback for the capability gate; the canonical signal is
   * `--if-changed` appearing in the backup command's advertised flags. Absent
   * until engine #62 / task 0.3 lands → auto-backup stays dark.
   */
  ifChanged?: boolean;
  /**
   * True when the engine supports `backup rename` (mutable backup labels via
   * PATCH). Rename reuses `--backup-id`/`--name`, so it cannot be probed via the
   * flag list — this explicit boolean is the only signal. Absent until the
   * engine ships it → the GUI's rename affordance stays hidden.
   */
  rename?: boolean;
}

export interface EndstateCapabilitiesData {
  supportedSchemaVersions?: {
    min: string;
    max: string;
  };
  commands?: string[] | Record<string, { flags?: string[] }>;
  features?: {
    streaming?: boolean;
    parallelInstall?: boolean;
    configModules?: boolean;
    /** The engine knows the extensions and tools that a person added, and installs them with `--install-added`. */
    additions?: boolean;
    /** Additive read-only `profile inspect` capability (engine v2.30+). */
    profileInspection?: boolean;
    /** The commands that take a setup also take a save file (`.endstate` or `.zip`) and read it as its archive. */
    profileArchives?: boolean;
    /**
     * `--restore-filter` limits everything that a restore writes, and `manifestEntries` is the word that
     * selects in it what belongs to no module. Absent on engines without that limit.
     */
    restoreFilter?: { manifestEntries: string };
    /** `apply --dry-run --show-left-out` says all that `plan` says of a setup, so a look needs no `plan` before it. */
    previewNetworkPaths?: boolean;
    /** The answer of `capture` says what Save needs: `excludeId`, `names` and `moduleIds` at each app. */
    captureNames?: boolean;
    jsonOutput?: boolean;
    manualApps?: boolean;
    /**
     * GNOME and KDE Plasma settings. Describes the engine build, not the running
     * session. Absent on engines without them, which means unsupported.
     */
    desktopSettings?: { supported: boolean; backends: string[] };
    hostedBackup?: EndstateHostedBackupCapability;
    /**
     * Scheduled setup-check capability. Additive in
     * schema 1.x; absent on engines that predate the `schedule` command family
     * (≤ 2.21) → the entire feature stays dark. `supported` is true only on
     * Windows where schtasks.exe is available; `autoPush` advertises that
     * `schedule run` can capture+push via the persisted keychain session.
     */
    schedule?: {
      supported: boolean;
      autoPush: boolean;
      /** Engine can read a manifest directly from .endstate and legacy .zip bundles. */
      bundleManifestSupported?: boolean;
      /**
       * Whether the engine can register the schedule with this computer's
       * scheduler. Manual runs (`supported`) work without it. Absent on engines
       * that predate it. `reason` is a stable code, for example
       * `EPHEMERAL_EXECUTABLE` when the engine runs from an AppImage mount;
       * `remedy` (else `detail`) says what to do about it.
       */
      registration?: {
        supported: boolean;
        backend?: string;
        reason?: string;
        detail?: string;
        remedy?: string;
      };
    };
  };
  platform?: {
    os: string;
    drivers: string[];
  };
  gitCommit?: string | null;
  gitDirty?: boolean;
  bootstrapTimestamp?: string | null;
}

/** Engine-authored ownership classification for one app-settings row. */
export type ProfileInspectionAssociationStatus =
  | 'included'
  | 'not_in_profile'
  | 'ambiguous'
  | 'unresolved';

/** Impact level for an engine-authored profile-inspection warning. */
export type ProfileInspectionWarningImpact = 'diagnostic' | 'inventory_incomplete';

/** Saved-profile identity reported by `endstate profile inspect --json`. */
export interface ProfileInspectionProfile {
  name: string | null;
  capturedAt: string | null;
  manifestVersion: number;
  manifestPath: string;
  /** The system that the save is from. Absent when the save does not say it. */
  sourceSystem?: 'windows' | 'linux' | 'darwin';
}

/** Finalized inspection counts, derived by the engine from returned rows. */
export interface ProfileInspectionSummary {
  appCount: number;
  settingsRowCount: number;
  verifiedSettingsAppCount: number;
  unidentifiedSettingsRowCount: number;
}

/** One Apps-inventory row from the read-only profile inspection. */
export interface ProfileInspectionApp {
  id: string;
  manifestAppId: string;
  displayName: string;
  packageRefs: string[];
  hasSettings: boolean;
  /** A PNG as a `data:` address, from the save itself. */
  icon?: string;
  maker?: string;
  /** What the app is, in one line. */
  description?: string;
  descriptionBy?: 'endstate' | 'package';
}

/** One grouped, profile-owned app-settings row from the inspection. */
export interface ProfileInspectionSettingsApp {
  id: string;
  displayName: string;
  associationStatus: ProfileInspectionAssociationStatus;
  ownerId: string | null;
  appId: string | null;
  appIncluded: boolean;
  packageRefs: string[];
  moduleIds: string[];
  candidateAppIds: string[];
  capturedEntryCount: number;
}

/** Engine-authored profile-inspection warning. */
export interface ProfileInspectionWarning {
  code: string;
  message: string;
  impact: ProfileInspectionWarningImpact;
}

/** Complete successful `profile inspect` payload. */
export interface ProfileInspectionData {
  profile: ProfileInspectionProfile;
  summary: ProfileInspectionSummary;
  apps: ProfileInspectionApp[];
  settingsApps: ProfileInspectionSettingsApp[];
  warnings: ProfileInspectionWarning[];
  /** The package names of the setup by package manager. Absent when the setup has none, and on an older engine. */
  sourceInventory?: unknown;
}

// -----------------------------------------------------------------------------
// Scheduled setup checks
//
// Response shapes for the `endstate schedule *` subcommand family, per the
// engine's cli-json-contract.md "Command: schedule". The GUI renders these
// verbatim — drift truth lives entirely in the engine (CLI is source of truth).
// -----------------------------------------------------------------------------

/** Aggregated verify counts from a scheduled drift-check run. */
export interface ScheduleVerifySummary {
  total: number;
  pass: number;
  fail: number;
}

/** A single drifted item recorded by a scheduled drift-check run. */
export interface ScheduleDriftItem {
  id: string;
  name?: string;
  status: string;
  reason?: string;
}

/** Verify outcome (summary + drifted items) from a scheduled run. */
export interface ScheduleLastRunVerify {
  summary: ScheduleVerifySummary;
  drifted?: ScheduleDriftItem[];
}

/** Outcome of the optional auto-backup step of a scheduled run. */
export interface ScheduleLastRunBackup {
  outcome: 'pushed' | 'skipped' | 'auth_required' | 'subscription_required' | 'setup_required' | 'upload_uncertain' | 'error';
  backupId?: string;
  versionId?: string;
}

/** Engine-owned upload truth for the saved baseline after scheduled checks. */
export interface SchedulePendingUpload {
  pending: boolean;
  /** Number of queued fresh captures; absent engines imply one when pending. */
  count?: number;
  artifactSha256?: string;
  lastOutcome?: 'pushed' | 'skipped' | 'auth_required' | 'subscription_required' | 'setup_required' | 'upload_uncertain' | 'error' | 'offline';
}

/** Hard failure that prevented a scheduled run from completing. */
export interface ScheduleLastRunError {
  code: string;
  message: string;
}

/** Persisted outcome of the most recent scheduled drift-check run. */
export interface ScheduleLastRun {
  schemaVersion: string;
  runId: string;
  timestampUtc: string;
  /** Additive run marker. `running` is written before scheduled work starts;
   * `completed`/`failed` are terminal, and unknown non-empty values fail closed. */
  status?: string;
  verify?: ScheduleLastRunVerify | null;
  autoBackup?: ScheduleLastRunBackup | null;
  error?: ScheduleLastRunError | null;
  /** What became of the automatic save. Only from an engine that keeps saves. */
  save?: { status: string; reason?: string; id?: string } | null;
}

/** The daily run of Endstate, also one that another copy of Endstate registered. */
export interface ScheduleDailyRun {
  /** Absent when the system did not answer in time (`NOT_KNOWN`). */
  registered?: boolean;
  interval?: string;
  reason?: string;
  remedy?: string;
}

/** Response shape for `endstate schedule status --json`. */
export interface ScheduleStatusData {
  enabled: boolean;
  manifest?: string;
  interval?: string;
  time?: string;
  autoPush: boolean;
  taskName?: string;
  /** Additive pinned backup target for scheduled Cloud uploads. */
  backupId?: string;
  /** Absent on older engines: upload state is then unknown, never healthy. */
  pendingUpload?: SchedulePendingUpload;
  /** Null/absent when the schedule has never run. */
  lastRun?: ScheduleLastRun | null;
  /** The switch for the automatic save. Absent until somebody has chosen, and from an older engine. */
  saveChanges?: boolean;
  daily?: ScheduleDailyRun;
}

/** Response shape for `endstate schedule enable --json`. */
export interface ScheduleEnableData {
  enabled: boolean;
  manifest: string;
  interval: string;
  time: string;
  autoPush: boolean;
  taskName: string;
  root: string;
  backupId?: string;
}

/** Response shape for `endstate schedule disable --json`. */
export interface ScheduleDisableData {
  enabled: boolean;
  taskName: string;
}

/**
 * Hosted-backup subscription state per contract §10.
 * - `none`: never subscribed or fully cancelled past retention
 * - `active`: subscription paid, current
 * - `grace`: payment failed, in 30-day grace window (read OK, write blocked)
 * - `cancelled`: user cancelled, in 30-day retention (read OK, write blocked)
 */
export type SubscriptionStatus = 'none' | 'active' | 'grace' | 'cancelled';

/** Response shape for `endstate backup signup --json`. */
export interface BackupSignupData {
  userId: string;
  email: string;
  subscriptionStatus?: SubscriptionStatus;
  /** Absolute path to the temp file the engine wrote the 24-word mnemonic to. */
  recoveryKeySavedTo: string;
}

/** Response shape for `endstate backup login --json`. */
export interface BackupLoginData {
  userId: string;
  email: string;
  subscriptionStatus?: SubscriptionStatus;
}

/** Response shape for `endstate backup logout --json`. */
export interface BackupLogoutData {
  signedOut: boolean;
}

/** Response shape for `endstate backup status --json`. */
export interface BackupStatusData {
  signedIn: boolean;
  email?: string;
  userId?: string;
  subscriptionStatus?: SubscriptionStatus;
  issuerUrl: string;
  /** ISO 8601 timestamp of the most recent successful push, if any. */
  lastBackupAt?: string;
  /** Set when the OS keychain failed; auth still works but session won't persist. */
  keychainError?: string;
  /**
   * Storage usage across all backups for the signed-in user, in bytes.
   * Coordinated separately with the engine — the GUI treats this as optional
   * so the field can ship in any order. Substrate computes the underlying
   * value via `sumActiveStorageForUser`.
   */
  quotaUsedBytes?: number;
  /** Total storage allotment for the user's plan, in bytes. */
  quotaTotalBytes?: number;
  /** Number of versions across all backups for the user. */
  versionCount?: number;
  /**
   * ISO 8601 timestamp marking the end of the 30-day grace window. Set when
   * `subscriptionStatus === 'grace'`; absent otherwise.
   */
  graceEndsAt?: string;
}

/** A single backup row from `endstate backup list --json`. */
export interface BackupListItem {
  id: string;
  name: string;
  latestVersionId?: string;
  versionCount: number;
  totalSize: number;
  /** ISO 8601 timestamp of the latest version. */
  updatedAt: string;
  /** What the latest version holds. Absent when the engine does not say it. */
  profile?: { appCount?: number };
}

/** Response shape for `endstate backup list --json`. */
export interface BackupListData {
  backups: BackupListItem[];
}

/** A single version row from `endstate backup versions --json`. */
export interface BackupVersionItem {
  versionId: string;
  /** ISO 8601 timestamp of version creation. */
  createdAt: string;
  /** Encrypted size in bytes. */
  size: number;
  /** SHA-256 of the encrypted manifest blob, hex-encoded. */
  manifestSha256: string;
}

/** Response shape for `endstate backup versions --json`. */
export interface BackupVersionsData {
  backupId: string;
  versions: BackupVersionItem[];
}

/** Response shape for `endstate backup push --json`. */
export interface BackupPushData {
  backupId: string;
  /** Absent when `--if-changed` skipped the upload (content unchanged). */
  versionId?: string;
  /** True when `--if-changed` found the content unchanged; no new version created. */
  skipped?: boolean;
}

/**
 * Response shape for `endstate backup estimate --json` — the exact bytes a push
 * of the same profile would upload, computed client-side with no network call.
 * Used to warn before a push that would approach/exceed the quota.
 */
export interface BackupEstimateData {
  /** Encrypted chunks + encrypted manifest — the bytes counted against quota. */
  estimatedUploadBytes: number;
  /** Tarred profile size before encryption. */
  plaintextBytes: number;
  chunkCount: number;
}

/** Response shape for `endstate backup pull --json`. */
export interface BackupPullData {
  backupId: string;
  versionId: string;
  /** Absolute path the profile was restored to. */
  writtenTo: string;
  /** Files and folders of the save that this computer cannot have because of their names. The rest was written. */
  leftOut?: string[];
}

/** Response shape for `endstate backup delete --json`. */
export interface BackupDeleteData {
  backupId: string;
  deleted: boolean;
}

/** Response shape for `endstate backup rename --json`. The id is unchanged
 *  identity; `name` is the new label echoed by the backend. */
export interface BackupRenameData {
  backupId: string;
  name: string;
  updatedAt?: string;
}

/** Response shape for `endstate backup delete-version --json`. */
export interface BackupDeleteVersionData {
  backupId: string;
  versionId: string;
  deleted: boolean;
}

/** Response shape for `endstate backup recover --json`. */
export interface BackupRecoverData {
  userId: string;
  email: string;
}

/** Response shape for `endstate account delete --json`. */
export interface AccountDeleteData {
  deleted: boolean;
}

/**
 * Response shape for `endstate backup subscribe --json`.
 *
 * The engine calls substrate's checkout endpoint with the user's session and
 * returns a checkout-transaction URL. The GUI opens `checkoutUrl` in the
 * system browser; substrate's `/endstate` landing renders the payment overlay
 * from the URL params. The GUI never renders checkout itself (see
 * hosted-backup contract §7). Payment provider lives substrate-side and is
 * not surfaced in this contract.
 */
export interface BackupSubscribeData {
  /** Checkout-transaction URL, e.g. `https://…/endstate?_ptxn=<txn>`. */
  checkoutUrl: string;
  /** Transaction id minted for this checkout. */
  transactionId: string;
}

/**
 * Response shape for `endstate backup browser-session --json`.
 *
 * Returned by the engine after POSTing to substrate's `/api/auth/browser-session`
 * with the user's session. The GUI composes `${accountUrl}?session=${sessionToken}`
 * and opens it in the system browser; substrate's `/account/start` route swaps
 * the 60s JWT for an HttpOnly cookie and redirects to the cookie-only `/account`
 * page (hosted-backup contract §5).
 */
export interface BackupBrowserSessionData {
  /** 60s EdDSA JWT, aud=endstate-account. Single-use. */
  sessionToken: string;
  /** Substrate-advertised portal landing, e.g. `https://…/account/start`. */
  accountUrl: string;
}

export interface EndstateVerifyData {
  manifest?: { path: string; name: string; hash: string };
  summary?: { total: number; pass: number; fail: number; skipped?: number };
  results?: Array<{ type: string; id: string; ref?: string; driver?: string; name?: string; status: string; reason?: string; message?: string }>;
  warnings?: CommandWarning[];
}

export interface EndstateReportData {
  reports?: Array<{
    runId: string;
    timestamp: string;
    command: string;
    dryRun?: boolean;
    machine?: string;
    manifest?: {
      name: string;
      path: string;
      hash: string;
    };
    summary?: {
      success?: number;
      skipped?: number;
      failed?: number;
    };
    actions?: unknown;
  }>;
}

export interface EndstateApplyData {
  stateRunId?: string;
  outcome?: string;
  settings?: PortableSettingResult[];
  dryRun?: boolean;
  manifest?: {
    path: string;
    name: string;
    hash: string;
  };
  /**
   * Aggregate result counts — the apply envelope's aggregate field, not a
   * legacy one. It was previously annotated as superseded by `counts`, a field
   * the apply envelope has never carried (`counts` belongs to `capture`), which
   * is how the GUI came to read a field that is always absent.
   */
  summary?: {
    total?: number;
    success?: number;
    skipped?: number;
    failed?: number;
  };
  /**
   * Per-app results, and the authoritative final state for reconciliation.
   * There is no `items` field on an apply envelope — that belongs to
   * `generations`. See docs/contracts/cli-json-contract.md, "Apply result
   * fields: summary and actions".
   */
  actions?: ApplyAction[];
  /** The extensions and tools of the save, each with what becomes of it. */
  additions?: AdditionRow[];
  configModuleMap?: Record<string, string>;
  /** The modules that claim a package, keyed `winget:<ref>` or `chocolatey:<lower-case id>`. */
  packageModuleMap?: Record<string, string[]>;
  restoreItems?: RestoreResult[];
  restoreModulesAvailable?: RestoreModuleRef[];
  restoreEntries?: RestoreEntryRow[];
  /** As in `EndstatePlanData`, in a dry run of an engine with `features.previewNetworkPaths`. */
  networkPaths?: string[];
  pruned?: string[];
  /**
   * The Home Manager configuration stage, present only when it ran (Nix realizer, apply with
   * restore on). `activated` is false on a dry run. A rollback of a run never reverts it: a
   * run-selected rollback is package-only for Home Manager (cli-json-contract.md, "rollback").
   */
  homeManager?: {
    flake?: string;
    generated?: boolean;
    activated?: boolean;
    /** Set when the person has a Home Manager configuration of their own: they import `modulePath` into it. */
    ownershipAction?: { modulePath?: string; message?: string };
    /** `home_manager_not_evaluated`: this look did not check the configuration that the setup brings. */
    reason?: string;
    message?: string;
  };
  /** Generation-aware configuration results; omitted for config-free input. */
  configResolutions?: ConfigResolution[];
  /** Engine-owned counts for configResolutions; omitted for config-free input. */
  configResolutionSummary?: ConfigResolutionSummary;
  /** What the run does not write here, of the settings that it was about. Absent from an engine that does not say it. */
  staying?: StayingItem[];
  /** What the capture of the save could not read. Absent when there is nothing to say. */
  unread?: SaveUnread;
  warnings?: CommandWarning[];
}

/** What the computer had, or can have had, and its save does not (cli-json-contract.md, "What the save could not read"). */
export interface SaveUnread {
  apps?: Array<{ source: string; ref: string; name?: string }>;
  /** `*` as the module: the capture had no settings at all to look for. */
  settings?: Array<{ moduleId: string; displayName?: string }>;
  sources?: string[];
  /** Entries of the list of installed programs that nobody can name. */
  unmatchedUninstallEntries?: number;
}

/** A saved file, folder, registry setting or config set that a run does not write on this computer. */
export interface StayingItem {
  /** Absent for an entry of the setup's own. */
  moduleId?: string;
  /** Its name in the save. */
  path: string;
  /** `no_place_on_this_system`, `not_saved`, `save_again`, `not_compared`, `for_another_system`, `in_earlier_save`, `kept_only`. A newer engine can send others. */
  reason: string;
  /** One sentence for the person. */
  message: string;
}

/** One thing that a restore can write, as the engine lists it before anything runs (cli-json-contract.md, `plan`). */
export interface RestoreEntryRow {
  /** `copy`, `append`, `delete-glob`, `config-set`, `home-manager` and more. A newer engine can send others. */
  type: string;
  target?: string;
  /** Linux: the place that it writes instead of `target` when another package provides the app. */
  otherTarget?: string;
  source?: string;
  /** The place outside the setup that a link takes the source to. */
  sourceLeadsTo?: string;
  /** Everything in the source folder is written below the target. */
  folder?: boolean;
  /** `delete-glob`: the files that it deletes inside `target`. */
  pattern?: string;
  /** `registry-set`: the value that it writes; `target` names the place. */
  data?: string;
  /** The module that it belongs to. A row without one belongs to no module, whatever `claimedModule` says. */
  module?: string;
  /** The name of `module` in the engine's catalogue. Absent without `module`, and from an older engine. */
  displayName?: string;
  /** The module that the setup names and the engine's catalogue does not confirm. */
  claimedModule?: string;
  /** `config-set`: the id that its row in `configResolutions` has too. */
  captureId?: string;
  configSetId?: string;
  /** See `ApplyAction`. */
  selected?: boolean;
}

/** `plan`: the part that the app reads. `restoreEntries` is absent when the setup writes nothing. */
export interface EndstatePlanData {
  restoreEntries?: RestoreEntryRow[];
  /** Places on a network that a check of this setup looks at. Absent when there are none. */
  networkPaths?: string[];
  manifest?: { hash?: string };
  /** What an apply does not write here, of the whole setup. Empty when everything comes, and absent from an engine that does not say it. */
  staying?: StayingItem[];
  unread?: SaveUnread;
  warnings?: CommandWarning[];
  /** The settings in the file, with the names from the catalogue. Only an answer with `--target` has them. */
  modules?: Array<{ moduleId: string; displayName: string }>;
}

/** Enriched module reference from engine (v1.5+), or plain string ID from older CLIs. */
export interface RestoreModuleRef {
  id: string;
  displayName: string;
  /**
   * How many of the profile's restore entries resolve to this module. Always
   * > 0 — the engine omits modules it would restore nothing for.
   *
   * Optional because engines predating the profile-scoping change do not emit
   * it. Those engines also do not scope the list, so a consumer seeing entries
   * without `entryCount` is looking at every catalog module matching the app
   * list rather than what the profile carries.
   */
  entryCount?: number;
}

export interface CapturedApp {
  settingIds?: string[];
  id: string;
  /** Every exact name that the app has on this computer, written like `excludeId`. Two apps never have the same one. */
  names?: string[];
  /** By module, the preferences of another app that stay in the save with this app when the other one leaves. */
  keepsSettingIds?: Record<string, string[]>;
  /** The app's id in the written manifest: what `--only` takes. */
  manifestId?: string;
  /** What `--exclude` takes for this package, exactly as it is. An older engine does not send it. */
  excludeId?: string;
  /** The settings modules of the app. An older engine does not send them. */
  moduleIds?: string[];
  /** The module of each preference in `settingIds`. */
  settingIdsByModule?: Record<string, string[]>;
  source?: string;
  /** Friendly display name from engine (e.g., "Visual Studio Code") */
  name?: string;
  /** What newer engines read of the installed app. The icon is a PNG data address. */
  maker?: string;
  version?: string;
  icon?: string;
}

/** Capture warnings share the engine's one warning shape. */
export type CaptureWarning = CommandWarning;

export interface CaptureCounts {
  totalFound: number;
  included: number;
  skipped: number;
  filteredRuntimes: number;
  filteredStoreApps: number;
  sensitiveExcludedCount: number;
}

export interface EndstateCaptureData {
  outputPath?: string;
  sanitized?: boolean;
  isExample?: boolean;
  counts?: CaptureCounts;
  appsIncluded?: CapturedApp[];
  /** Warning codes from capture (e.g., WINGET_EXPORT_FAILED_FALLBACK_USED) */
  captureWarnings?: string[];
  /** The apps whose saved settings can hold a login. An empty or missing list does not say that there is none. */
  privateContent?: Array<{ moduleId?: string; displayName: string; reason: 'login_found' | 'can_hold_login' }>;
  /** Structured non-fatal source and portability warnings from the engine. */
  warnings?: CaptureWarning[];
  /** Output format: 'jsonc' (manifest only) or 'zip' (bundle with configs) */
  outputFormat?: 'jsonc' | 'zip';
  /** Config module IDs successfully captured into the bundle */
  configsIncluded?: string[];
  /** Config module IDs skipped (no files found) */
  configsSkipped?: string[];
  /** Config module IDs with capture errors */
  configsCaptureErrors?: string[];
  /** Structured config module metadata (engine-provided appId associations) */
  configModules?: CaptureConfigModule[];
  /**
   * Native packages the capture recorded, as a count per package manager
   * (e.g. `{ "apt": 12 }`). Absent when the manifest records none: absent is not zero.
   */
  sourceInventoryCounts?: Record<string, number>;
  /** The extensions and tools in the save. */
  additions?: SavedAddition[];
  /** Config module IDs per package, as `driver:ref`. */
  packageModuleMap?: Record<string, string[]>;
  /** The settings modules that belong to no app of the answer. An older engine does not send them. */
  modulesWithoutApp?: Array<{ id: string; displayName?: string; settingIds?: string[] }>;
  /** What the engine looked at, and what it found there. Only on Linux. */
  discovery?: CaptureDiscovery;
}

/** One thing that the engine saw of an app: a package, a program, an entry of a menu or a settings file. */
export interface DiscoveryEvidence {
  source: string;
  kind?: string;
  ref: string;
  displayName?: string;
}

export interface CaptureDiscovery {
  sources?: Array<{ id: string; state: string; reason?: string; message?: string }>;
  resolved?: Array<{ id: string; displayName?: string; evidence?: DiscoveryEvidence[] }>;
  settings?: Array<{ id: string; moduleId?: string; displayName?: string; packageId?: string }>;
  /** Seen, and not in the list of apps. `package`: the engine knows the package. An older engine does not say it. */
  unresolved?: Array<{ id: string; displayName?: string; reason?: string; evidence?: DiscoveryEvidence[]; package?: string; inSave?: boolean }>;
  warnings?: Array<{ code: string; source?: string; itemId?: string; message?: string }>;
}

/** Manual app metadata from the engine for apps that can't be auto-installed. */
export interface ManualAppInfo {
  verifyPath: string;
  launch?: string;
  instructions?: string;
  fallback?: string;
}

export interface ApplyItem {
  id: string;
  driver: string;
  status: 'ok' | 'skipped' | 'failed';
  reason?: string;
  message?: string;
  /** Present when driver is "manual" and the app is not installed. */
  manual?: ManualAppInfo | null;
  /** Display name from engine (e.g., "Visual Studio Code"). */
  name?: string;
}

/**
 * One per-app result from the apply envelope's `actions[]`.
 *
 * Shape mirrors the engine's ApplyAction (see the engine repo's
 * docs/contracts/cli-json-contract.md). `status` is the terminal state:
 * `to_install` appears only on a dry run and is never final on a real apply.
 */
export interface ApplyAction {
  id: string;
  ref?: string | null;
  driver?: string;
  source?: string;
  /** Where the package comes from, when that is not the standard source of its driver. */
  otherSource?: string;
  /** Engine-supplied display name. Absent until the engine resolves the package. */
  name?: string;
  status: 'to_install' | 'installed' | 'present' | 'failed' | string;
  reason?: string;
  message?: string;
  version?: string;
  manual?: ManualAppInfo | null;
  mapping?: DestinationMapping;
  /** A PNG as a `data:` address. Newer engines send it, and the two below. */
  icon?: string;
  maker?: string;
  /** What the app is, in one line. */
  description?: string;
  descriptionBy?: 'endstate' | 'package';
  /** The app is here, and works in full only after a restart of the computer. */
  rebootRequired?: boolean;
  /** The install failed and the package is there all the same. */
  addedOnFailure?: boolean;
  /** The engine made this row for the settings of this module. No app of the file stands behind it. */
  standsFor?: string;
  /** With `--show-left-out`: the command acts on this row. */
  selected?: boolean;
  /** GUI only, set by `lib/join-apps`: the manifest entries of this app when a run lists more than one. */
  entries?: ApplyAction[];
  /** GUI only, set by `lib/join-apps`: other apps of the setup that lead to the package of this one, so they come with it. */
  carried?: ApplyAction[];
  /** GUI only, set by `lib/join-apps`: this entry is the running Endstate app. */
  thisApp?: boolean;
}

export type DestinationChoice = { alternative: string } | { skip: true }
  | { playbackDevice: string; allowLossy?: true; allowUnfree?: true }
  | { allowLossy: true; allowUnfree?: true; playbackDevice?: string } | { allowUnfree: true; allowLossy?: true; playbackDevice?: string };
export type DestinationChoices = Record<string, DestinationChoice>;

/** Short texts about an app, or about a suggestion for it. The engine leaves out each that it does not know. */
export interface MappingFacts {
  what?: string;
  lose?: string;
  need?: string;
  do?: string;
  risk?: string;
}

export interface DestinationMapping {
  /** What a person gets for the app, in one code. A code that this app does not know counts as absent. */
  outcome?: 'same_app' | 'stand_in' | 'partial' | 'elsewhere' | 'not_needed' | 'no_match' | 'unknown' | (string & {});
  facts?: MappingFacts;
  native?: {
    ref: string;
    package: string;
    distribution: string;
    release?: string;
    architecture: string;
    status: string;
    simulation?: string;
    simulationGroup?: string;
    transport?: string;
    effects?: Array<{ action: string; packageId: string }>;
    replaces?: string[];
    restarts?: string[];
  };
  sourceId?: string;
  class: string;
  moduleId?: string;
  note?: string;
  /** With the reason `duplicate_package`: the id of the row that has the package. */
  carriedBy?: string;
  reason?: string;
  alternative?: string;
  requiresUnfree?: boolean;
  suggestions?: Array<{
    id: string;
    name: string;
    note: string;
    /** How the suggestion installs. `packagekit` is the package manager of the system, which needs the administrator password. */
    install?: { driver?: string; ref?: string };
    facts?: MappingFacts;
    /** It is the same app under another package, and not another app. */
    sameApp?: boolean;
    /** This computer has it already. Never `false`: the engine did not find it, or could not look. */
    installed?: boolean;
  }>;
}

export interface PortableSettingResult {
  sourceId?: string;
  playbackDevices?: string[];
  appId: string;
  moduleId: string;
  id: string;
  class: string;
  status: string;
  reason?: string;
  /** Set by this app and never by the engine: the sentence of the warning with this code. See `withSentences`. */
  message?: string;
  /** See `ApplyAction`. */
  selected?: boolean;
}

export interface EndstateRollbackData {
  dryRun: boolean;
  settings?: PortableSettingResult[];
  warnings?: CommandWarning[];
  fromNative?: string;
  toNative?: string;
  removedRefs?: string[];
  /** On the native path, each removed package paired with its app, on a dry run and after a live rollback; `id` is absent for an older generation record. Engines before 2.35.7 omit the list. */
  removedPackages?: Array<{ id?: string; ref: string }>;
  failedRefs?: string[];
  /** The extensions and tools that the run added. */
  additions?: RollbackAddition[];
  partial?: boolean;
  /** The record of a live rollback. Absent when it removed nothing. */
  newGeneration?: number;
  warning?: string;
}

export interface ApplyCounts {
  total: number;
  installed: number;
  alreadyInstalled: number;
  skippedFiltered: number;
  failed: number;
}

/**
 * @deprecated Use EndstateApplyData instead — the engine returns a single shape.
 * Kept for backward compatibility with existing tests.
 */
export type EndstateApplyResultData = EndstateApplyData;

/** Final result for one restore action in a completed command envelope. */
export interface RestoreResult {
  id: string;
  source: string;
  target: string;
  status: RestoreResultStatus;
  backupPath?: string;
  backupCreated: boolean;
  targetExistedBefore: boolean;
  error?: string;
  warnings?: string[];
  restoreType?: string;
  /** Human name of this restore entry, from its manifest `reason` (engine 2.32.0+). */
  label?: string;
  captureId?: string;
  configSetId?: string;
  targetInstanceId?: string;
  sourceGeneration?: string;
  targetGeneration?: string;
}

export type RestoreResultStatus =
  | 'restored'
  | 'skipped_up_to_date'
  | 'skipped_missing_source'
  | 'failed';

/**
 * Settings-restore outcome counts for one run, keyed by engine restore status.
 * The apply envelope carries no restore summary: these counts come from the
 * reconciled restore rows (`countRestoreOutcomes`), so each equals the rows
 * shown. See docs/ux-language.md, "RESTORE rows".
 */
export type RestoreOutcomeCounts = Record<RestoreResultStatus, number>;

/** Individual result item from revert command */
export interface RevertResultItem {
  id: string;
  targetPath: string;
  type: string;
  status: string; // 'skip' | 'dry-run' | 'reverted' | 'failed' | 'pending' | 'kept'
  reason: string | null;
  /** Pending items: what the person does so that a later undo finishes this one. Kept items: where the earlier content is. */
  remediation?: string;
  /** Pending items only: the restore run that still holds this one. */
  restoreRunId?: string;
  /** The app that the setting belongs to. The engine does not say it: this app adds it from its own file of the setup. */
  app?: string;
  /** The setup wrote nothing here, for example because the save has no such file. This app adds it from the same file. */
  unwritten?: boolean;
}

/** Revert command data from CLI envelope */
export interface EndstateRevertData {
  dryRun: boolean;
  revertedRestoreRunId: string | null;
  revertCount: number;
  skipCount: number;
  failCount: number;
  /** Desktop settings that only their own desktop can change back, so they wait. Absent on older engines. */
  pendingCount?: number;
  /** Files and desktop settings that the undo leaves as they are, for example because they changed after the restore. Absent on older engines. */
  keptCount?: number;
  outcome?: 'preview' | 'complete' | 'partial';
  backupLocation: string | null;
  results: RevertResultItem[];
  warnings?: CommandWarning[];
}

/** The recorded package and preference changes of `generations`, newest first; one run can have several. */
export interface EndstateGenerationsData {
  generations: Array<{
    runId?: string;
    number?: number;
    backend?: string;
    /** This record is an undo. `revertsRunId` names the run that it undid, when it undid a run. */
    rollback?: boolean;
    revertsRunId?: string;
    /** The undo took the package profile back to this record, so it undid the profile changes of every later one. */
    revertedNativeAfter?: number;
    /** Packages that the undo removed one by one. */
    removedRefs?: string[] | null;
    /** What the run changed: packages that it added, a state of the package profile, a Home Manager activation. */
    addedRefs?: string[] | null;
    native?: string;
    /** `activationFailed`: the engine does not know what the activation left behind. */
    homeManager?: { activationFailed?: boolean };
  }>;
}

/** Structured config module metadata from capture envelope (when --WithConfig used) */
export interface CaptureConfigModule {
  id: string;
  appId: string;
  displayName: string;
  status: 'captured' | 'skipped' | 'error';
  filesCaptured: number;
  /** Winget package IDs for exact matching against app events (e.g., ["Microsoft.VisualStudioCode"]) */
  wingetRefs?: string[];
  chocolateyRefs?: string[];
  /** Why settings were not saved, or not all of them. A stable code; a new one can come. */
  reason?: string;
  /** Collected config paths reported by the engine. */
  paths?: string[];
  /** Those of `paths` that the person puts back by hand. Absent when Endstate restores all. */
  byHand?: string[];
  /** Non-fatal module-level capture warnings authored by the engine. */
  warnings?: string[];
  /** Module-level capture errors authored by the engine. */
  errors?: string[];
  /** Files that a save holds for the person alone: a setup never writes them. With `saved: false` the person left them out. */
  keptOnly?: Array<{ message: string; saved: boolean }>;
}
