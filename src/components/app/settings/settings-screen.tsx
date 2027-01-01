/**
 * The settings: three boxes, and one row for each thing. What only a developer or a person with a broken engine needs is
 * behind "More". An engine that cannot be used says so below the title, for as long as that is so.
 */

import { useId, useState } from 'react';
import { FactLine } from '@/components/app/board/fact-line';
import { ARRIVES, StepHeading } from '@/components/app/board/parts';
import type { SaveSwitch } from '@/components/app/manage/daily-panel';
import { folderInWords } from '@/lib/save-name';
import { cn } from '@/lib/utils';
import type { AppSettings } from '@/settings';
import { CopySettings, type CopyActions } from '@/components/app/setup/copy-left';
import { CloudRows, type CloudRowsProps } from './cloud-rows';
import { CompareRows, SaveChangesRow, type CompareRowsProps } from './daily-check-rows';
import { LicencesRow } from './licences-row';
import { ReportRow } from './report-dialog';
import { RowButton, SettingBox, SettingRow, SwitchRow } from './setting-rows';
import { StorageLocation } from './storage-location';
import { VersionRow } from './version-row';

export interface SettingsScreenProps {
  settings: AppSettings;
  onChange: (change: Partial<AppSettings>) => void;
  /** Null for an engine without it. */
  saveSwitch: SaveSwitch | null;
  /** Null for an engine without it. */
  compare: CompareRowsProps | null;
  /** The folder of the saves, as the app uses it now. Empty while nobody knows it. */
  folder: string;
  /** For the readable copies of saves with a password. */
  copies?: CopyActions;
  /** Null for an engine without it. */
  cloud: Omit<CloudRowsProps, 'settings' | 'copies' | 'onCopies'> | null;
  engine: {
    version?: string;
    /** Why it cannot be used, or null when it can. */
    broken: string | null;
    /** Something runs, so nobody may start the engine afresh. */
    isAtWork: boolean;
    onStart: () => void;
    /** Goes on without the engine. */
    onSafeMode: () => void;
  };
  onReset: () => void;
  onRuns: () => void;
  report: () => string;
}

export function SettingsScreen({ settings, onChange, saveSwitch, compare, folder, copies, cloud, engine, onReset, onRuns, report }: SettingsScreenProps) {
  // Not taken away with the button: a folder that the person just typed is still on its way, and can be refused.
  const [where, setWhere] = useState<'never' | 'open' | 'shut'>('never');
  const isChoosing = where === 'open';
  const [showsMore, setShowsMore] = useState(false);
  const id = useId();
  const waits = 'Another run has to finish first';
  return (
    <div data-testid="settings-page" className="mx-auto flex min-h-full w-full max-w-[668px] flex-col justify-center px-6 pb-8 pt-6">
      <StepHeading
        step="settings"
        sub={engine.broken !== null ? <FactLine warns text={`Endstate cannot use its engine. ${engine.broken}`} act={engine.isAtWork ? undefined : { label: 'Try again', onPress: engine.onStart }} /> : undefined}
      >
        Settings
      </StepHeading>
      {engine.broken !== null && (
        <SettingBox title="Until the engine works">
          <SettingRow title="Safe Mode" says="You can look around, and nothing can be saved or set up"><RowButton onClick={engine.onSafeMode}>Go on without it</RowButton></SettingRow>
        </SettingBox>
      )}

      {(saveSwitch || compare) && (
        <SettingBox title="Daily check">
          {saveSwitch && <SaveChangesRow {...saveSwitch} />}
          {compare && <CompareRows {...compare} />}
        </SettingBox>
      )}

      <SettingBox title="Your saves">
        <SettingRow title="Where they are kept" says={folder ? folderInWords(folder) : 'Finding the folder'}>
          <RowButton aria-expanded={isChoosing} aria-controls={where === 'never' ? undefined : `${id}-where`} onClick={() => setWhere(isChoosing ? 'shut' : 'open')}>{isChoosing ? 'Done' : 'Change'}</RowButton>
        </SettingRow>
        {where !== 'never' && (
          <div id={`${id}-where`} hidden={!isChoosing} className={cn('py-4', ARRIVES)}>
            <StorageLocation destination={settings.storageDestination} onChange={(storageDestination) => onChange({ storageDestination })} onRefused={() => setWhere('open')} />
          </div>
        )}
        {copies && <CopySettings {...copies} />}
        {cloud && <CloudRows {...cloud} settings={settings} copies={settings.autoBackupEnabled} onCopies={(autoBackupEnabled) => onChange({ autoBackupEnabled })} />}
      </SettingBox>

      <SettingBox title="Endstate">
        <VersionRow />
        <ReportRow report={report} />
        <SettingRow title="More" says="The engine, past runs, and licences">
          <RowButton aria-expanded={showsMore} onClick={() => setShowsMore(!showsMore)}>{showsMore ? 'Hide' : 'Show'}</RowButton>
        </SettingRow>
        {showsMore && (
          <>
            <SettingRow title="Engine" says={engine.isAtWork ? waits : engine.version ? `Version ${engine.version}` : 'Its version is not known'}>
              <RowButton disabled={engine.isAtWork} onClick={engine.onStart}>Start it again</RowButton>
            </SettingRow>
            <SwitchRow title="Use the engine that is installed on this computer" says="For developers. Off, Endstate uses its own" disabled={engine.isAtWork} on={settings.engineMode === 'path'} onChange={(on) => onChange({ engineMode: on ? 'path' : 'bundled' })} />
            <SwitchRow title="Show details" says="Paths, package names, and what the engine says" on={settings.showDetails} onChange={(showDetails) => onChange({ showDetails })} />
            <SettingRow title="Past runs" says="What each run did, with its log"><RowButton onClick={onRuns}>Open</RowButton></SettingRow>
            <LicencesRow />
            <SettingRow title="All these settings" says={engine.isAtWork ? waits : 'As they were when Endstate was new. Your saves stay'}><RowButton disabled={engine.isAtWork} onClick={onReset}>Reset them</RowButton></SettingRow>
          </>
        )}
      </SettingBox>
    </div>
  );
}
