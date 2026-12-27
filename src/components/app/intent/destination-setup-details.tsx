import { ownEntry } from '@/lib/own-entry';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ApplyAction, DestinationChoice, DestinationChoices, PortableSettingResult } from '@/types';
import { moduleNamesFromActions } from '@/lib/module-names';
import { plainName, quotedName } from '@/lib/setup-text';
import { reasonText } from '@/lib/setup-reasons';
import { LOOK_WORDS } from './config-resolution-list';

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
  const saved = ownEntry(choices, sourceId);
  const selected = saved && 'playbackDevice' in saved ? saved.playbackDevice : '';
  return (
    <Select value={selected || 'keep'} onValueChange={(id) => {
      if (id === 'keep') onChange(sourceId, null, 'device');
      else if (devices.includes(id)) onChange(sourceId, { playbackDevice: id }, 'device');
    }}>
      <SelectTrigger aria-label={`Playback device for ${quotedName(appName)}`} className="mt-2 h-8">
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

export function SetupSettingResults({ items, actions, undo = false, isLook = false, choices, onChange }: {
  choices?: DestinationChoices;
  /** The run's apps, to name the app that a setting belongs to: `settings[].appId` is `actions[].id`. */
  actions?: ApplyAction[];
  onChange?: (sourceId: string, choice: DestinationChoice | null, scope?: 'app' | 'device') => void;
  items: Array<Pick<PortableSettingResult, 'id' | 'status' | 'reason' | 'message' | 'sourceId' | 'playbackDevices'> & { appId?: string; moduleId?: string; name?: string }> | undefined;
  undo?: boolean;
  /** The answer of a look, before a run. */
  isLook?: boolean;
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
              {' · '}{undo && item.status === 'planned' ? 'To undo' : (isLook && ownEntry(LOOK_WORDS, item.status)) || (settingStatuses.get(item.status) ?? 'Unknown')}
              {item.reason ? ` · ${undo && item.reason === 'setting_write_failed' ? 'Endstate could not put this setting back.'
                : reasonText(item.reason, item.message)}` : ''}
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
