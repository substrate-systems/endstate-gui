import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { RowButton } from './setting-rows';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { browseStorageFolder, getProfilesDirectory, invoke } from '@/lib/tauri-bridge';
import { isUnixHost, useHostOs } from '@/lib/host-os';
import { PROVIDER_NAMES, isWithinWindowsPath, syncDestination, unsupportedSyncFolders, type StorageDestination, type SyncProviderDiscovery } from '@/lib/storage-destination';

/** Below the row "Where they are kept", while the person chooses another folder. */
export function StorageLocation({ destination, onChange, onRefused }: {
  destination: StorageDestination | null;
  onChange: (destination: StorageDestination | null) => void;
  /** The folder that the person typed or picked cannot be used, and the reason stands here now. */
  onRefused?: () => void;
}) {
  const hostOs = useHostOs();
  const [providers, setProviders] = useState<SyncProviderDiscovery[]>([]);
  const [defaultPath, setDefaultPath] = useState('');
  const [error, setErrorText] = useState('');
  const setError = (text: string) => { setErrorText(text); if (text) onRefused?.(); };
  const folderInput = useRef<HTMLInputElement>(null);
  // Typed text stays a draft until blur or Enter. Committing each keystroke
  // would list every partial path ("D:", "D:\S") and toast its errors.
  const [draft, setDraft] = useState(destination?.path || '');
  useEffect(() => { setDraft(destination?.path || ''); }, [destination?.path]);
  // A typed folder and a picked folder go through the same host check: the host makes the folder when it
  // is missing and refuses anything it cannot use, with one plain line.
  const keepFolder = async (path: string) => {
    let problem: string | null;
    try {
      problem = await invoke<string | null>('prepare_storage_folder', { path });
    } catch (e) {
      setError(String(e));
      return;
    }
    if (problem) { setError(problem); return; }
    setError('');
    onChange({ kind: 'folder', path });
  };
  const commitDraft = async () => {
    if (!draft.trim()) { setDraft(destination?.path || ''); setError(''); return; }
    if (draft === destination?.path) return;
    await keepFolder(draft);
  };
  // An arrow key selects the radio it moves onto, and focus has to stay there for the next arrow press.
  // Only a pointer choice of "Custom folder" moves on to the text box.
  const selectedByKey = useRef(false);
  useEffect(() => {
    let cancelled = false;
    getProfilesDirectory(null).then(path => { if (!cancelled) setDefaultPath(path); })
      .catch(e => { if (!cancelled) setError(String(e)); });
    invoke<SyncProviderDiscovery[]>('discover_sync_folders').then(results => {
      if (!cancelled) setProviders(results);
    }).catch(() => {
      if (!cancelled) setProviders(unsupportedSyncFolders().map(p => ({ ...p, status: 'error', message: 'Discovery failed. Choose a custom folder or try again after reopening Settings.' })));
    });
    return () => { cancelled = true; };
  }, []);
  const locations = providers.flatMap(p => p.locations);
  // The radio shows the stored destination and nothing else: a refused entry changes neither.
  const selected = destination === null ? 'default' :
    locations.find(l => isWithinWindowsPath(destination.path, syncDestination(l.path).path) &&
      isWithinWindowsPath(syncDestination(l.path).path, destination.path))?.id || 'custom';
  // Sync-folder discovery only exists on Windows, so on Linux and macOS every
  // provider answers "unsupported" with the same text: show it once, unlabelled.
  const discoveryUnsupported = isUnixHost(hostOs) && providers.length > 0 && providers.every(p => p.status === 'unsupported');
  const syncedDefault = providers.find(p => p.provider === 'onedrive')?.locations.some(l => isWithinWindowsPath(defaultPath, l.path));
  return <div className="space-y-4">
      <RadioGroup aria-label="Where your saves are kept" value={selected}
        onKeyDown={() => { selectedByKey.current = true; }}
        onPointerDown={() => { selectedByKey.current = false; }}
        onValueChange={value => {
        if (value === 'default') onChange(null);
        else if (value === 'custom') { if (!selectedByKey.current) folderInput.current?.focus(); }
        else {
          const location = locations.find(l => l.id === value);
          if (location) onChange(syncDestination(location.path));
        }
      }}>
        <div className="flex items-start gap-2">
          <RadioGroupItem id="storage-default" value="default" />
          <label htmlFor="storage-default" className="text-sm">{isUnixHost(hostOs) ? 'Default folder' : 'Documents (default)'}
            {syncedDefault && <span className="block text-xs text-muted-foreground">Synced with OneDrive</span>}
            <span className="block text-xs text-muted-foreground break-all">{defaultPath}</span>
          </label>
        </div>
        {providers.length === 0 && <p className="text-sm text-muted-foreground">Looking for sync folders...</p>}
        {discoveryUnsupported && <p className="text-xs text-muted-foreground">{providers[0].message}</p>}
        {!discoveryUnsupported && providers.map(provider => <div key={provider.provider} className="space-y-2">
          {provider.locations.map(location => <div key={location.id} className="flex items-start gap-2">
            <RadioGroupItem id={`storage-${location.id}`} value={location.id} />
            <label htmlFor={`storage-${location.id}`} className="text-sm">{location.label}
              <span className="block text-xs text-muted-foreground break-all">{syncDestination(location.path).path}</span>
            </label>
          </div>)}
          {(provider.status !== 'detected') && <p className="text-xs text-muted-foreground">
            {PROVIDER_NAMES[provider.provider]}: {provider.message || 'Not detected. Install and set up the sync app, or choose its folder manually.'}
          </p>}
        </div>)}
        <div className="flex items-center gap-2">
          <RadioGroupItem id="storage-custom" value="custom" />
          <label htmlFor="storage-custom" className="text-sm">Custom folder</label>
        </div>
      </RadioGroup>
      <div className="flex gap-2">
        <Input ref={folderInput} className="rounded-xl border-foreground/[0.28] px-3.5" aria-label="Custom storage folder" value={draft}
          placeholder="Enter a folder path"
          onChange={e => { setError(''); setDraft(e.target.value); }}
          onBlur={commitDraft}
          onKeyDown={e => { if (e.key === 'Enter') commitDraft(); }} />
        <RowButton className="h-10" onClick={async () => {
          try {
            const folder = await browseStorageFolder();
            // Cancelling the picker changes nothing: a refused typed path keeps its alert, so the field
            // never shows a path that is not the folder in use while no alert says why.
            if (!folder) return;
            // The picked folder replaces the typed text, so the field and any alert name the same path,
            // also when the pick is the folder already in use and the stored destination does not change.
            setDraft(folder);
            await keepFolder(folder);
          } catch (e) {
            setDraft(destination?.path || '');
            setError(String(e));
          }
        }}>Browse</RowButton>
      </div>
      {error && <p role="alert" className="text-sm text-status-warning">{error}</p>}
      <p className="text-xs text-muted-foreground">Files in this location sync as-is and aren&apos;t encrypted by Endstate.</p>
  </div>;
}
