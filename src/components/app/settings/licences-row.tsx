import { useState } from 'react';
import { isTauriRuntime, licencesFolder, openFolder } from '@/lib/tauri-bridge';
import { RowButton, SettingRow } from './setting-rows';

/** Opens the folder with the licences of the app, of its engine and of the software in both. */
export function LicencesRow() {
  const [failure, setFailure] = useState<string>();
  // Only an installed app has the folder.
  if (!isTauriRuntime()) return null;

  const open = async () => {
    setFailure(undefined);
    let folder = 'the licences folder';
    try {
      folder = await licencesFolder();
      await openFolder(folder);
    } catch {
      setFailure(`Could not open ${folder}`);
    }
  };
  return (
    <SettingRow title="Open-source licences" says={failure ? <span role="alert">{failure}</span> : 'Of Endstate, its engine, and the software in both'} warns={!!failure}>
      <RowButton onClick={() => void open()}>Open the folder</RowButton>
    </SettingRow>
  );
}
