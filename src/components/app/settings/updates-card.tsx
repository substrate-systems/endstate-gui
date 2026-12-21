import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { runUpdateCheck } from '@/components/UpdatePrompt';
import { useHostOs } from '@/lib/host-os';
import { getBundleType, isTauriRuntime, type BundleType } from '@/lib/tauri-bridge';
import { canUpdateOnLinux } from '@/lib/update-support';

/** `undefined` while the runtime has not answered; `null` when it answered "unknown". */
function useBundleType(enabled: boolean): BundleType | null | undefined {
  const [bundleType, setBundleType] = useState<BundleType | null | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void getBundleType().then((type) => { if (!cancelled) setBundleType(type); });
    return () => { cancelled = true; };
  }, [enabled]);
  return bundleType;
}

export function UpdatesCard() {
  const desktop = isTauriRuntime();
  const hostOs = useHostOs();
  const onLinux = hostOs === 'linux';
  const bundleType = useBundleType(onLinux);
  // A Linux update installs only into a package that the updater knows how to replace.
  // Any other build, including one whose bundle type the runtime cannot report, gets no check.
  if (onLinux && bundleType !== undefined && !canUpdateOnLinux(bundleType)) {
    return <Card>
      <CardHeader>
        <CardTitle>Updates</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">Updates for Linux are not published yet.</p>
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
        disabled={!desktop || (onLinux && bundleType === undefined)}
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
