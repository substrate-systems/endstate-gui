/** The reasons of the engine in plain words, for every screen of a setup. */
import type { ApplyAction, CommandWarning, PortableSettingResult } from '@/types';
import { causeSaid, engineSentence, forScreen, hasSeveralCauses, withSentences } from './engine-sentence';
import { entriesOfApp } from './join-apps';
import { nameModulesInText } from './module-names';
import { adviceText, plainName, plainSentences, quotedName, withQuotedTexts } from './setup-text';
import { packageRowIdentity } from './source-inventory';

/** The engine could not read which apps run. To close one of them helps nobody then, before a run and after it. */
export const cannotSeeWhether = (apps: string, areMany = false): string =>
  `Endstate could not check whether ${apps} ${areMany ? 'are' : 'is'} open. Restart the computer and leave ${areMany ? 'them' : apps} closed, then try again.`;

/** The reasons whose sentence names what the row is: an app, or a source package left to the person. */
const kindReasons = (noun: 'app' | 'package') => new Map(Object.entries({
  excluded_by_profile: `You chose to skip this ${noun}.`,
  unsupported_on_linux: `This ${noun} is unavailable on Linux.`,
  unsupported_on_windows: `This ${noun} is unavailable on Windows.`,
  unsupported_on_darwin: `This ${noun} is unavailable on macOS.`,
  build_failed: `Couldn't download or build this ${noun}.`,
}));

const NEEDS_ADMINISTRATOR = 'It needs the administrator password, so you install it yourself.';

const REASONS = new Map([...kindReasons('app'), ...Object.entries({
  host_provided: 'Already installed on this computer.',
  backend_unavailable: 'This computer is not set up for it yet.',
  file_conflict: 'Another app already provides one of its files.',
  native_unknown: 'The package manager could not check this package. It can help to look again in a few minutes.',
  native_missing: 'No matching package in the configured repositories.',
  native_metadata_missing: 'No package is listed for this system.',
  native_ambiguous: 'Several packages match this app.',
  native_approval_unavailable: NEEDS_ADMINISTRATOR,
  native_preview_required: NEEDS_ADMINISTRATOR,
  choose_playback_device: 'Choose a playback device on this computer.',
  playback_unavailable: 'The selected playback device is unavailable on this computer.',
  playback_discovery_failed: 'Endstate could not check the playback devices.',
  choose_in_system_settings: 'Choose this app in Windows Settings under Default apps.',
  handler_overridden: 'The desktop uses a different default. Check its default apps.',
  handler_unavailable: 'This app has no matching desktop entry here.',
  conflicting_handlers: 'Two apps request the same default. Choose one app.',
  setting_write_failed: 'Endstate could not apply or verify this setting.',
  setting_owner_unavailable: 'This setting needs a matching installation of the original app.',
  invalid_setting: 'Endstate does not support this value.',
  setting_unreadable: 'Endstate could not read this setting.',
  app_running: 'Close the app, then try again.',
  app_migration_pending: 'Its settings can come back only after a start of the app.',
  needs_administrator: 'It needed the password of an administrator of this Mac.',
  cancelled_by_user: 'It did not get your yes.',
  user_denied: 'It did not get your yes.',
  // Engine reason on an install row whose package is not on this computer yet.
  missing: 'Not installed on this computer yet.',
  no_package_identity: 'The save does not say where to get this app.',
  conflicting_install_claim: 'The catalogue lists conflicting packages.',
  ambiguous_install: 'The catalogue lists several possible installers.',
  consent_required: 'This match needs your approval.',
  unfree_consent_required: 'This package needs approval for non-free software.',
  alternative_not_available: 'The saved alternative is unavailable.',
  network_path_not_checked: 'Endstate has not looked for this app yet.',
  not_checked: 'Endstate has not looked for this app yet.',
  target_collision: 'Another part of this setup writes the same files.',
  duplicate_package: 'Another app in this setup uses the same package.',
  conflicting_choices: 'Your saved choices for this app contradict each other.',
  restore_disabled: 'Settings restoration is off.',
  setting_unavailable: 'This setting is unavailable here.',
  package_unavailable: 'The app is unavailable.',
  setting_conflict: 'The setting changed after setup.',
  config_drift: 'The setting differs from the setup.',
  restore_not_enabled: 'Settings restoration was off.',
  setting_target_changed: 'The setting has moved since setup, so its value stays.',
  settings_file_moved: 'The settings folder is not the one setup used.',
  app_version_unsupported: 'The installed version is too old. Update the app, then try again.',
  process_observation_failed: cannotSeeWhether('the app'),
  recovery_required: 'An interrupted restore has to be finished first.',
  desktop_change_refused: 'The desktop refused this change.',
  settings_strategy_unavailable: 'This version of Endstate cannot put these settings back here.',
  ambiguous_target_instance: 'Several versions of the app are here.',
  target_not_detected: 'No copy of the app was found here.',
  source_missing: 'The save does not have these files.',
  // One app has no folder for them yet, and another one writes over them at that start.
  first_start_needed: 'Its settings can come back only after a start of the app.',
  other_version_chosen: 'The save has several versions of them, and these were not chosen.',
  only_another_folder_fits: 'They fit only the folder of another version of the app.',
  app_not_in_setup: 'This setup does not install the app, and it is not on this computer.',
  mapped_target_not_detected: 'The version of the app that you chose is not here.',
  mapped_target_incompatible: 'They do not fit the version of the app that you chose.',
  // What stopped a run at saved settings. The engine's own sentence for these is about the look before it.
  payload_integrity_failed: 'The saved files are damaged.',
  staging_validation_failed: 'The saved files did not pass a check.',
  target_validation_failed: 'The new files did not pass a check.',
  backup_failed: 'Endstate could not back up what is there now.',
  commit_failed: 'Endstate could not write all the files.',
  journal_intent_failed: 'Endstate could not keep its own record of this.',
  journal_completion_failed: 'Endstate could not keep its own record of this.',
  // Whether saved settings fit what is here.
  unknown_generation: 'Endstate does not know settings for the version that is here.',
  ambiguous_generation: 'Endstate cannot tell which form of these settings the version here uses.',
  downgrade_unsupported: 'They are from a newer version of the app than the one here.',
  migration_path_missing: 'They are from another version of the app, and Endstate cannot change them for the one here.',
  platform_mapping_missing: 'They are from another system, and Endstate cannot bring them across.',
  unsupported_module_schema: 'This version of Endstate is too old for these settings.',
  catalog_module_missing: 'This version of Endstate does not know these settings.',
  config_set_missing: 'This version of Endstate does not know these settings.',
  source_generation_unknown: 'This version of Endstate does not know the form that they were saved in.',
  source_generation_definition_changed: 'This version of Endstate does not know the form that they were saved in.',
  target_detection_failed: 'Endstate could not find out where they go here.',
  home_files_would_be_removed: 'Without the other settings of Home Manager, some of your files would go away.',
  home_manager_import_required: 'You have to add them to your own Home Manager configuration yourself.',
  restore_failed: 'Endstate could not write all the files.',
  restore_filtered: 'They were not in this run.',
  already_up_to_date: 'They are here already.',
  config_read_failed: 'Endstate could not read them here.',
  config_content_unchecked: 'There was nothing to compare.',
  // Why an app did not come.
  install_failed: 'It could not be installed.',
  reboot_required: 'The computer has to restart first.',
  version_drift: 'Another version is installed.',
  version_unknown: 'Endstate could not read which version is installed.',
  not_found: 'Its source does not have this app. It can be gone, or have another name there now.',
  unavailable: 'Its source has no package for this system.',
  unfree: 'This package needs approval for non-free software.',
  broken: 'Its source marks this package as broken.',
  insecure: 'Its source marks this package as not safe.',
  eval_failed: 'Endstate could not check this package.',
  source_unreadable: 'Endstate could not read the source of this package.',
})]);
/** The words of this app for a reason. Undefined for one that it does not know. */
export const knownReason = (reason: string | null | undefined): string | undefined => REASONS.get(reason ?? '');

/** A program left out on a computer where the one-time setup exists, and was not run or did not finish. */
export const NEEDS_SETUP = 'Needs the one-time setup';

/** The words of this app stand for the reason: it has some, and the engine names no cause beside them. */
const isOurs = (reason: string | null | undefined, said: string | null | undefined): boolean => knownReason(reason) !== undefined && causeSaid(reason, said) === undefined;

/**
 * What a person reads for a reason. `said` is the sentence that the engine sent with it. It stands when this app has no
 * words for the reason, or when it names one of several causes. `needsSetup`: the run that skipped the program also
 * reported the one-time setup, or the person declined it.
 */
export function reasonText(reason: string | null | undefined, said: string | null | undefined, needsSetup = false) {
  if (!reason) return null;
  if (needsSetup && reason === 'backend_unavailable') return NEEDS_SETUP;
  return causeSaid(reason, said) ?? knownReason(reason) ?? engineSentence(said);
}

const CHOOSE_VERSION = 'Set up again and choose a version.';
const CHOOSE_ANOTHER = 'Set up again and choose another version.';
const UPDATE_ENDSTATE = 'Update Endstate, then set up again.';
const OTHER_SAVE = 'Use another save, or make a new one.';
/** What a person can do about a reason whose words do not say it. Empty when they do, or when there is nothing to do. */
const NEXT = new Map(Object.entries({
  target_collision: 'Set up again and leave one of them out.',
  setting_write_failed: 'Set up again to try once more.',
  file_conflict: 'Keep only one of the two.',
  build_failed: 'Check the internet connection, then try again. If that does not help, look for an update of Endstate.',
  ambiguous_target_instance: CHOOSE_VERSION, other_version_chosen: CHOOSE_VERSION, only_another_folder_fits: CHOOSE_VERSION,
  first_start_needed: 'Start it once, then set up again.', app_migration_pending: 'Start it once, then set up again.',
  app_not_in_setup: 'Install it, start it once, then set up again.',
  mapped_target_not_detected: CHOOSE_ANOTHER, mapped_target_incompatible: CHOOSE_ANOTHER,
  payload_integrity_failed: OTHER_SAVE, source_missing: OTHER_SAVE,
  downgrade_unsupported: 'Update the app, then set up again.',
  unsupported_module_schema: UPDATE_ENDSTATE, catalog_module_missing: UPDATE_ENDSTATE, config_set_missing: UPDATE_ENDSTATE,
  source_generation_unknown: UPDATE_ENDSTATE, source_generation_definition_changed: UPDATE_ENDSTATE, unknown_generation: UPDATE_ENDSTATE, ambiguous_generation: UPDATE_ENDSTATE,
  home_files_would_be_removed: 'Set up again and choose those too, or leave these out.',
  ...Object.fromEntries(['choose_playback_device', 'choose_in_system_settings', 'handler_overridden', 'conflicting_handlers', 'app_running', 'app_version_unsupported',
    'process_observation_failed', 'settings_strategy_unavailable', 'home_manager_import_required', 'platform_mapping_missing', 'migration_path_missing'].map((reason) => [reason, ''])),
}));
/** The settings of an answer, each with the sentence that the engine has for its reason. `areNoted`: the screen has the sentences of all `warnings` beside them. */
export const saidSettings = <T extends PortableSettingResult>(settings: readonly T[] | undefined, warnings: readonly CommandWarning[] | undefined, areNoted = false): T[] =>
  withSentences(settings ?? [], warnings, (code) => knownReason(code) !== undefined && (areNoted || !hasSeveralCauses(code)));

/** What a person can do then. Undefined when this app has no advice of its own, as for a cause that only the engine's sentence `said` names. */
export const nextStep = (reason: string | null | undefined, said?: string | null): string | undefined => (isOurs(reason, said) ? NEXT.get(reason ?? '') : undefined);

/** What the engine says of saved settings and of the version here, when it gives no reason. The version numbers have a line of their own. */
const FITS = new Map(Object.entries({
  migrate: 'They change into the form that the version here uses.',
  incompatible: 'They do not fit the version that is here.',
  unknown: 'Endstate could not tell whether they fit the version that is here.',
  legacy_unverified: 'Endstate could not check whether they fit the version that is here.',
}));
/** What a person reads of settings: why they stay out, or how they fit. Undefined when they simply come. */
export const fitText = ({ reason, resolution, message }: { reason?: string | null; resolution: string; message: string | null | undefined }): string | undefined => reasonText(reason, message) ?? FITS.get(resolution);
/** What a person can do about them. A reason in the words of this app has its advice too, because the engine writes for a terminal. Else that of the engine stands. */
export const fitAdvice = ({ reason, message, remediation }: { reason?: string | null; message: string | null | undefined; remediation?: string | null }): string | undefined => (
  isOurs(reason, message) ? nextStep(reason, message) : adviceText(remediation)) || undefined;

/**
 * The name a program has on every list: the engine's name for it, else its id. The engine names a
 * source package it leaves to the person by `<manager>:<name>`: such a row shows the package, its
 * manager beside it, and speaks of a package.
 */
export function programIdentity(action: ApplyAction): { name: string; manager?: string; noun: 'app' | 'package' } {
  const identity = packageRowIdentity({ id: action.id, name: action.name }, action.mapping?.sourceId);
  return identity
    ? { name: plainName(identity.name), manager: plainName(identity.manager), noun: 'package' }
    : { name: plainName(action.name, action.id), noun: 'app' };
}

/** The sentence of the engine for a program that it left out, when this app has no words for the reason. */
export function unknownReason(action: ApplyAction): string | undefined {
  const code = action.mapping?.reason ?? action.reason;
  return action.status === 'skipped' && code && !kindReasons('app').has(code) && knownReason(code) === undefined && action.message
    ? rowReason(action, programIdentity(action).noun, false) ?? undefined : undefined;
}

/** The engine's note on a program. A note on a shared package names the other app by its id; `names` holds the name that app has on the lists. */
export function engineNote(action: ApplyAction, names: ReadonlyMap<string, string>): string | null {
  const note = action.mapping?.note;
  if (!note) return null;
  const carrier = action.mapping?.carriedBy;
  // The setup gave the other app its id and its name. `forScreen` takes sentences away, so no text of the setup may be in it then.
  const [before, after] = carrier && note.endsWith(carrier) ? [note.slice(0, -carrier.length), quotedName(names.get(carrier), carrier)] : [note, ''];
  return `${forScreen(action.mapping?.reason === 'duplicate_package' && !after ? nameModulesInText(before, names) : before)}${after && ` ${after}`}`.trim() || null;
}

/** By entry id, as a note can name an entry that its row joins with another. */
export const programNames = (actions: ApplyAction[] | undefined) =>
  new Map((actions ?? []).flatMap(action => [action, ...(action.carried ?? [])])
    .flatMap(app => entriesOfApp(app).map(entry => [entry.id, programIdentity(app).name] as const)));

/**
 * Why the plan skips a program, one line per statement: the reason, then the engine's note. A note
 * on a program with no install here, or on one that only the person can confirm, already says so, and better, so it stands alone.
 */
export function skippedReason(action: ApplyAction, actions: ApplyAction[] | undefined, needsSetup = false): string[] {
  const note = engineNote(action, programNames(actions));
  const code = action.mapping?.reason ?? action.reason;
  const reason = note && (code === 'no_package_identity' || code?.startsWith('unsupported_on_')) ? null : rowReason(action, programIdentity(action).noun, needsSetup);
  return [reason, note].filter(line => line !== null);
}

/**
 * Why a row is as it is, in plain words. A reason code the GUI knows reads as its own text. For a code
 * it does not know, and without a code, the sentence of the engine stands, without the `(module <id>)` and `: <note>`
 * parts that the engine appends: people do not read module ids, and the note has its own line.
 */
function rowReason(action: ApplyAction, noun: 'app' | 'package', needsSetup: boolean): string | null {
  const mapping = action.mapping;
  const code = mapping?.reason ?? action.reason;
  if (needsSetup && code === 'backend_unavailable') return NEEDS_SETUP;
  let sentence = action.message?.trim() ?? '';
  if (mapping?.note && sentence.endsWith(`: ${mapping.note}`)) sentence = sentence.slice(0, -(mapping.note.length + 2));
  if (mapping?.moduleId) sentence = sentence.replace(` (module ${mapping.moduleId})`, '');
  return withQuotedTexts(sentence, action, (said) => {
    if (!code) return plainSentences(forScreen(said)) || null;
    // A failed one has the sentence of the engine on a line of its own.
    return (action.status === 'failed' ? undefined : causeSaid(code, said)) ?? kindReasons(noun).get(code) ?? REASONS.get(code) ?? engineSentence(said);
  });
}
