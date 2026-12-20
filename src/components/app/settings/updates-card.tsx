import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { runUpdateCheck } from '@/components/UpdatePrompt';
import { useHostOs } from '@/lib/host-os';
import { isTauriRuntime } from '@/lib/tauri-bridge';

export function UpdatesCard() {
  const desktop = isTauriRuntime();
  const hostOs = useHostOs();
  // No signed Linux updater entries are published yet, so the check would only fail
  // with the updater's raw platform error. describe-cross-os-setup task 2.4
  // (openspec/changes/describe-cross-os-setup) publishes them and removes this branch.
  if (hostOs === 'linux') {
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
      <Button variant="secondary" onClick={() => { void runUpdateCheck({ manual: true }); }} disabled={!desktop}>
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
