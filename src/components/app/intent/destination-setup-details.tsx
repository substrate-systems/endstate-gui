import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import type { ApplyAction, CommandWarning, DestinationChoice, DestinationChoices, PortableSettingResult } from '@/types';
import { moduleNamesFromActions, nameModulesInText } from '@/lib/module-names';
import { oneLine, plainName, quotedName } from '@/lib/setup-text';
import { packageRowIdentity } from '@/lib/source-inventory';
import { entriesOf } from '@/lib/join-apps';

/** The reasons whose sentence names what the row is: an app, or a source package left to the person. */
const kindReasons = (noun: 'app' | 'package') => new Map(Object.entries({
  excluded_by_profile: `You chose to skip this ${noun}.`,
  unsupported_on_linux: `This ${noun} is unavailable on Linux.`,
  unsupported_on_windows: `This ${noun} is unavailable on Windows.`,
  unsupported_on_darwin: `This ${noun} is unavailable on macOS.`,
  build_failed: `Couldn't download or build this ${noun}.`,
}));

const reasons = new Map([...kindReasons('app'), ...Object.entries({
  host_provided: 'Already installed on this computer.',
  backend_unavailable: 'This computer is not set up for it yet.',
  file_conflict: 'Another app already provides one of its files.',
  native_unknown: 'The package manager could not check this package.',
  native_missing: 'No matching package in the configured repositories.',
  native_metadata_missing: 'No package is listed for this system.',
  native_ambiguous: 'Several packages match this app.',
  native_approval_unavailable: 'This system does not support a separate package approval.',
  native_preview_required: 'This system package needs a separate administrator approval.',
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
  app_migration_pending: 'Start the current version of this app once, close it, then try again.',
  // Engine reason on an install row whose package is not on this computer yet.
  missing: 'Not installed on this computer yet.',
  no_package_identity: 'The profile has no package ID for this app.',
  conflicting_install_claim: 'The catalogue lists conflicting packages.',
  ambiguous_install: 'The catalogue lists several possible installers.',
  consent_required: 'This match needs your approval.',
  unfree_consent_required: 'This package needs approval for non-free software.',
  alternative_not_available: 'The saved alternative is unavailable.',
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
  process_observation_failed: 'Endstate could not check whether the app is open. Close it, then try again.',
  recovery_required: 'An interrupted restore has to be finished first.',
  desktop_change_refused: 'The desktop refused this change.',
  target_not_detected: 'No copy of the app was found here.',
})]);

/** For a reason this app has no words for and the engine sent no sentence with. A code is never shown. */
const UNEXPLAINED_REASON = 'This version of Endstate cannot explain why. Update the app.';

/** A program left out on a computer where the one-time setup exists, and was not run or did not finish. */
export const NEEDS_SETUP = 'Needs the one-time setup';

/**
 * `needsSetup`: the run that skipped the program also reported the one-time setup, or the person declined it.
 * `message` is the engine's own sentence, which stands for a code this app does not know.
 */
export function reasonText(reason: string | undefined, needsSetup = false, message?: string) {
  if (!reason) return null;
  if (needsSetup && reason === 'backend_unavailable') return NEEDS_SETUP;
  return reasons.get(reason) ?? (message?.trim() || UNEXPLAINED_REASON);
}

/** The engine's sentence for a reason: its warning with that code, for that module when it names one. */
function warningMessage(warnings: CommandWarning[] | undefined, reason: string, moduleId: string | undefined) {
  return warnings?.find(warning => warning.code === reason && (!warning.moduleId || warning.moduleId === moduleId))?.message;
}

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

/** The engine writes for the command line too. Here a person chooses on the row, so the clause that sends them to a choices file goes. */
function forScreen(text: string): string {
  return text
    .replace(/[:;]\s[^.:;]*\bchoices file\b[^.]*/gi, '')
    .replace(/[^.]*\bchoices file\b[^.]*\.?/gi, '')
    .trim();
}

/** The engine's note on a program. A note on a shared package names the other app by its id; `names` holds the name that app has on the lists. */
function engineNote(action: ApplyAction, names: ReadonlyMap<string, string>): string | null {
  const note = action.mapping?.note;
  if (!note) return null;
  return forScreen(action.mapping?.reason === 'duplicate_package' ? nameModulesInText(note, names) : note) || null;
}

/** By entry id, as a note can name an entry that its row joins with another. */
const programNames = (actions: ApplyAction[] | undefined) =>
  new Map((actions ?? []).flatMap(action => entriesOf(action).map(entry => [entry.id, programIdentity(action).name] as const)));

/**
 * Why the plan skips a program, one line per statement: the reason, then the engine's note. A note
 * on a program with no install here already says so, and better, so it stands alone.
 */
export function skippedReason(action: ApplyAction, actions: ApplyAction[] | undefined, needsSetup = false): string[] {
  const note = engineNote(action, programNames(actions));
  const code = action.mapping?.reason ?? action.reason;
  const reason = note && code?.startsWith('unsupported_on_') ? null : rowReason(action, programIdentity(action).noun, needsSetup);
  return [reason, note].filter(line => line !== null);
}

/**
 * Why a row is as it is, in plain words. A reason code the GUI knows reads as its own text. For a
 * code it does not know, the engine's sentence stands, without the `(module <id>)` and `: <note>`
 * parts that the engine appends: people do not read module ids, and the note has its own line.
 */
function rowReason(action: ApplyAction, noun: 'app' | 'package', needsSetup: boolean): string | null {
  const mapping = action.mapping;
  const code = mapping?.reason ?? action.reason;
  if (needsSetup && code === 'backend_unavailable') return NEEDS_SETUP;
  const known = code ? kindReasons(noun).get(code) ?? reasons.get(code) : undefined;
  if (known) return known;
  let sentence = action.message?.trim() ?? '';
  if (mapping?.note && sentence.endsWith(`: ${mapping.note}`)) sentence = sentence.slice(0, -(mapping.note.length + 2));
  if (mapping?.moduleId) sentence = sentence.replace(` (module ${mapping.moduleId})`, '');
  return forScreen(sentence) || null;
}

export function DestinationSetupDetails({
  actions,
  choices,
  onChange,
  needsSetup = false,
}: {
  needsSetup?: boolean;
  actions: ApplyAction[] | undefined;
  choices?: DestinationChoices;
  onChange?: (sourceId: string, choice: DestinationChoice | null, scope?: 'app' | 'device') => void;
}) {
  const mapped = actions?.filter(action => action.mapping) ?? [];
  if (!mapped.length) return null;
  const names = programNames(actions);
  const packageNames = new Map(mapped.flatMap(action => {
    const native = action.mapping?.native;
    return native ? [[native.ref, native.package] as const] : [];
  }));
  return (
    <section aria-label="Destination matches" className="mt-4 space-y-3">
      <p className="text-sm font-medium">Destination matches</p>
      <div className="max-h-72 space-y-2 overflow-y-auto">
      {mapped.map(action => {
        const mapping = action.mapping!;
        const sourceId = mapping.sourceId;
        const choice = sourceId && choices && Object.prototype.hasOwnProperty.call(choices, sourceId) ? choices[sourceId] : undefined;
        const lossyApproved = !!choice && 'allowLossy' in choice && choice.allowLossy === true;
        const unfreeApproved = mapping.requiresUnfree === true && !!choice && 'allowUnfree' in choice && choice.allowUnfree === true;
        let selected = 'default';
        if (choice && 'skip' in choice) selected = 'skip';
        if (lossyApproved) selected = 'allow-lossy';
        if (choice && 'alternative' in choice) selected = `alternative:${choice.alternative}`;
        const suggestions = mapping.suggestions ?? [];
        const allowLossy = mapping.reason === 'consent_required' || lossyApproved;
        const { name, manager, noun } = programIdentity(action);
        const reason = rowReason(action, noun, needsSetup);
        const note = engineNote(action, names);
        const native = mapping.native;
        return (
          <div key={action.id} className="rounded-md border p-3 text-xs">
            <p className="break-words font-medium">
              {name}
              {manager && <span className="font-normal text-muted-foreground"> · {manager}</span>}
            </p>
            <p className="break-words text-muted-foreground">
              {reason ?? (mapping.class === 'exact' ? 'Exact match' : mapping.class === 'lossy' ? 'Approved match with differences' : 'Mapping status unknown')}
            </p>
            {!native && action.ref && <p className="break-words text-muted-foreground">Matched package · {oneLine(action.ref)}</p>}
            {note && <p className="mt-1 break-words text-muted-foreground">{note}</p>}
            {native && (
              <details className="mt-2 break-words">
                <summary className="cursor-pointer">System package · {native.package}</summary>
                <p>{[native.distribution, native.release, native.architecture].filter(Boolean).join(' · ')}</p>
                {native.transport && <p>Installer · {native.transport}</p>}
                {native.replaces?.map(pkg => <p key={pkg}>Conflicts with {pkg}</p>)}
                {native.simulation && <p>{native.simulation === 'complete' ? 'Estimated package changes' : 'Package preview incomplete'}</p>}
                {native.simulationGroup && (
                  <p>{native.simulationGroup === native.ref
                    ? 'This preview includes all selected system packages.'
                    : `See ${quotedName(packageNames.get(native.simulationGroup), native.simulationGroup)} for the combined preview.`}</p>
                )}
                {native.effects?.map(effect => (
                  <p key={JSON.stringify([effect.action, effect.packageId])}>{effect.action} · {effect.packageId}</p>
                ))}
                {native.restarts?.map(pkg => <p key={pkg}>Restart required · {pkg}</p>)}
              </details>
            )}
            {sourceId && choices && onChange && (
              <>
              <Select value={selected} onValueChange={(value) => {
                if (value === 'default') onChange(sourceId, unfreeApproved ? { allowUnfree: true } : null);
                else if (value === 'skip') onChange(sourceId, { skip: true });
                else if (value === 'allow-lossy' && allowLossy) {
                  onChange(sourceId, unfreeApproved ? { allowLossy: true, allowUnfree: true } : { allowLossy: true });
                }
                else {
                  const alternative = suggestions.find(option => value === `alternative:${option.id}`);
                  if (alternative) onChange(sourceId, { alternative: alternative.id });
                }
              }}>
                <SelectTrigger aria-label={`Destination choice for ${name}`} className="mt-2 h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Use default match</SelectItem>
                  <SelectItem value="skip">Skip this {noun}</SelectItem>
                  {allowLossy && <SelectItem value="allow-lossy">Allow this match with differences</SelectItem>}
                  {suggestions.map(option => (
                    <SelectItem key={option.id} value={`alternative:${option.id}`}>
                      {option.note ? `${option.name} · ${option.note}` : option.name}
                    </SelectItem>
                  ))}
                  {choice && 'alternative' in choice && !suggestions.some(option => option.id === choice.alternative) && (
                    <SelectItem value={`alternative:${choice.alternative}`} disabled>Saved alternative unavailable</SelectItem>
                  )}
                </SelectContent>
              </Select>
              {mapping.requiresUnfree && !(choice && ('skip' in choice || 'alternative' in choice)) && (
                <label className="mt-2 flex items-center gap-2">
                  <Checkbox
                    checked={unfreeApproved}
                    onCheckedChange={checked => {
                      if (checked === true) {
                        onChange(sourceId, lossyApproved ? { allowLossy: true, allowUnfree: true } : { allowUnfree: true });
                      } else {
                        onChange(sourceId, lossyApproved ? { allowLossy: true } : null);
                      }
                    }}
                  />
                  Allow non-free software
                </label>
              )}
              </>
            )}
          </div>
        );
      })}
      </div>
    </section>
  );
}

const settingStatuses = new Map(Object.entries({
  planned: 'To restore',
  present: 'Already matches',
  drift: 'Different on this device',
  applied: 'Restored',
  reverted: 'Undone',
  kept: 'Kept',
  skipped: 'Skipped',
  failed: 'Failed',
  pass: 'Verified',
  skip: 'Skipped',
  fail: 'Failed',
}));

function PlaybackDeviceChoice({ sourceId, appName, devices, choices, onChange }: {
  sourceId: string;
  appName: string;
  devices: string[];
  choices: DestinationChoices;
  onChange: (sourceId: string, choice: DestinationChoice | null, scope?: 'app' | 'device') => void;
}) {
  const saved = choices[sourceId];
  const selected = saved && 'playbackDevice' in saved ? saved.playbackDevice : '';
  return (
    <Select value={selected || 'keep'} onValueChange={(id) => {
      if (id === 'keep') onChange(sourceId, null, 'device');
      else if (devices.includes(id)) onChange(sourceId, { playbackDevice: id }, 'device');
    }}>
      <SelectTrigger aria-label={`Playback device for ${appName}`} className="mt-2 h-8">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="keep">Keep current output</SelectItem>
        {selected && !devices.includes(selected) && (
          <SelectItem disabled value={selected}>Saved output unavailable</SelectItem>
        )}
        {devices.map(id => <SelectItem key={id} value={id}>{id}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/**
 * The app a setting belongs to, as a person knows it. `appId` is the id of one of the run's
 * apps, and that app carries the display name; the ids are the fallback when the run has none.
 */
export function settingAppName(
  item: { appId?: string; moduleId?: string; name?: string },
  actions: ReadonlyArray<Pick<ApplyAction, 'id' | 'name' | 'mapping' | 'entries'>> | undefined,
): string | undefined {
  return plainName(
    item.appId && actions?.find(action => action.id === item.appId || action.entries?.some(entry => entry.id === item.appId))?.name,
    item.name,
    item.moduleId && moduleNamesFromActions(actions).get(item.moduleId),
    item.appId,
    item.moduleId,
  ) || undefined;
}

export function SetupSettingResults({ items, actions, warnings, undo = false, choices, onChange }: {
  choices?: DestinationChoices;
  /** The run's warnings: a setting row carries a code, and the sentence for it is on the warning. */
  warnings?: CommandWarning[];
  /** The run's apps, to name the app that a setting belongs to: `settings[].appId` is `actions[].id`. */
  actions?: ApplyAction[];
  onChange?: (sourceId: string, choice: DestinationChoice | null, scope?: 'app' | 'device') => void;
  items: Array<Pick<PortableSettingResult, 'id' | 'status' | 'reason' | 'sourceId' | 'playbackDevices'> & { appId?: string; moduleId?: string; name?: string }> | undefined;
  undo?: boolean;
}) {
  if (!items?.length) return null;
  return (
    <section aria-label="Settings outcomes" className="mt-4">
      <p className="mb-1 text-sm font-medium">Settings</p>
      <ul className="max-h-64 space-y-1 overflow-y-auto text-xs">
        {items.map((item, index) => (
          <li key={JSON.stringify([item.appId, item.moduleId, item.id, index])} className="break-words rounded-md border px-2 py-1.5">
            <span className="font-medium">{[settingAppName(item, actions), plainName(item.id)].filter(Boolean).join(' · ')}</span>
            <span className="text-muted-foreground">
              {' · '}{undo && item.status === 'planned' ? 'To undo' : settingStatuses.get(item.status) ?? 'Unknown'}
              {item.reason ? ` · ${undo && item.reason === 'setting_write_failed' ? 'Endstate could not put this setting back.'
                : reasonText(item.reason, false, warningMessage(warnings, item.reason, item.moduleId))}` : ''}
            </span>
            {choices && onChange && item.sourceId && item.playbackDevices?.length ? (
              <PlaybackDeviceChoice
                sourceId={item.sourceId}
                appName={settingAppName(item, actions) || item.sourceId}
                devices={item.playbackDevices}
                choices={choices}
                onChange={onChange}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
