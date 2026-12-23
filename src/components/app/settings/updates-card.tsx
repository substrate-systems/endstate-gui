import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { runUpdateCheck } from '@/components/UpdatePrompt';
import { isTauriRuntime } from '@/lib/tauri-bridge';
import { UPDATES_UNAVAILABLE, updateSupport, type UpdateSupport } from '@/lib/update-support';

/** `undefined` while the runtime has not answered. */
function useUpdateSupport(enabled: boolean): UpdateSupport | undefined {
  const [support, setSupport] = useState<UpdateSupport | undefined>(undefined);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void updateSupport().then((answer) => { if (!cancelled) setSupport(answer); });
    return () => { cancelled = true; };
  }, [enabled]);
  return support;
}

export function UpdatesCard() {
  const desktop = isTauriRuntime();
  const support = useUpdateSupport(desktop);
  if (support === 'none') {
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
        disabled={!desktop || support === undefined}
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
