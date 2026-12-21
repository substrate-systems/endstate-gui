import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { runUpdateCheck } from '@/components/UpdatePrompt';
import { isTauriRuntime } from '@/lib/tauri-bridge';
import { UPDATES_UNAVAILABLE, canInstallUpdates } from '@/lib/update-support';

/** `undefined` while the runtime has not answered. */
function useCanInstallUpdates(enabled: boolean): boolean | undefined {
  const [canInstall, setCanInstall] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void canInstallUpdates().then((answer) => { if (!cancelled) setCanInstall(answer); });
    return () => { cancelled = true; };
  }, [enabled]);
  return canInstall;
}

export function UpdatesCard() {
  const desktop = isTauriRuntime();
  const canInstall = useCanInstallUpdates(desktop);
  if (canInstall === false) {
    return <Card>
      <CardHeader>
        <CardTitle>Updates</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">{UPDATES_UNAVAILABLE}</p>
      </CardContent>
    </Card>;
  }
  return <Card>
    <CardHeader>
      <CardTitle>Updates</CardTitle>
      <CardDescription>
        Endstate checks for updates automatically on launch. You can also check manually.
      </CardDescription>
    </CardHeader>
    <CardContent>
      <Button
        variant="secondary"
        onClick={() => { void runUpdateCheck({ manual: true }); }}
        disabled={!desktop || canInstall === undefined}
      >
        Check for updates
      </Button>
      {!desktop && (
        <p className="text-xs text-muted-foreground mt-2">
          Updates are only available in the desktop app.
        </p>
      )}
    </CardContent>
  </Card>;
}
