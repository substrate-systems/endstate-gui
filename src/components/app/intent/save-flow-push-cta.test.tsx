import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '../../../test/test-utils';
import { capture, closeCard, openApp, openSave, rested, saveNow } from '../../../test/save-flow';
import type { SaveFlowProps } from './save-flow';

const copyButton = () => screen.queryByRole('button', { name: 'Copy to Endstate Cloud' });
async function saved(more: Partial<SaveFlowProps>) {
  const view = await openSave(more);
  await saveNow();
  return view;
}

describe('the copy to the online backup, from the receipt', () => {
  it('is not there for a person who cannot use the service', async () => {
    await saved({});
    expect(copyButton()).toBeNull();
  });

  it('sends the captured file', async () => {
    const onPushToHostedBackup = vi.fn().mockResolvedValue(true);
    await saved({ onPushToHostedBackup });
    fireEvent.click(copyButton()!);
    expect(onPushToHostedBackup).toHaveBeenCalledWith('C:\\cache\\capture.endstate');
  });

  it('does not offer to send a save with something left out, which would replace the full backup', async () => {
    await openSave({ onPushToHostedBackup: vi.fn(), onCaptureWithout: vi.fn().mockResolvedValue(capture()) });
    fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Save this app' }));
    closeCard();
    rested();
    await saveNow();
    expect(copyButton()).toBeNull();
  });

  it('is not there when the capture has no outputPath', async () => {
    await saved({ onStartCapture: vi.fn().mockResolvedValue(capture({ outputPath: undefined })), onPushToHostedBackup: vi.fn() });
    expect(copyButton()).toBeNull();
  });

  // The automatic backup already covers this save, and the receipt says so.
  it.each([['backing-up', 'Copying this save'], ['backed-up', 'This save is there on any computer where you sign in']] as const)('gives way to the automatic backup while it is "%s"', async (autoBackupState, words) => {
    await saved({ onPushToHostedBackup: vi.fn(), autoBackupState });
    expect(copyButton()).toBeNull();
    expect(screen.getByText(words)).toBeVisible();
  });

  it.each(['idle', 'paused'] as const)('stays while the automatic backup is "%s"', async (autoBackupState) => {
    await saved({ onPushToHostedBackup: vi.fn(), autoBackupState });
    expect(copyButton()).toBeVisible();
  });
});
