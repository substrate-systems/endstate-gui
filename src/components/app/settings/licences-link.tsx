import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { isTauriRuntime, licencesFolder, openFolder } from '@/lib/tauri-bridge';

/** Opens the folder with the licences of the app, of its engine and of the software in both. */
export function LicencesLink() {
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
  return <>
    <Button variant="link" size="inline" className="text-xs text-muted-foreground underline" onClick={() => void open()}>
      Open-source licences
    </Button>
    {failure && <span role="alert" className="text-xs text-danger">{failure}</span>}
  </>;
}
