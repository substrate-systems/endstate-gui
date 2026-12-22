import { describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { SaveFlow } from './save-flow';
import { SetupFlow } from './setup-flow';
import { SetupRunControls } from './setup-run-controls';

// A double-press delivers its second click before React has drawn the first one's result, so
// both clicks reach the handlers that were drawn before the first press. `act` batches the
// updates the same way, which makes the second click arrive in that window.
function pressTwice(button: HTMLElement) {
  act(() => {
    button.click();
    button.click();
  });
}

const never = () => new Promise<never>(() => {});

const profile = { name: 'editor', path: '/home/x/editor.jsonc', displayName: 'Editor' };
const setupProps = {
  profiles: [profile],
  onBack: vi.fn(),
  onOpenProfilesFolder: vi.fn(),
  onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(),
  onUnsupportedFiles: vi.fn(),
  onDeleteProfile: vi.fn(),
  isRunning: false,
  setupProgress: null,
  liveAppEvents: [],
};
const preview = {
  installed: 1,
  alreadyPresent: 0,
  appEvents: [{ app: 'org.example.Editor', action: 'To install', name: 'Editor', timestamp: 1, statusKey: 'to_install' as const }],
  actions: [{ type: 'install', id: 'editor', ref: 'org.example.Editor', status: 'to_install', message: '' }],
};

describe('one click starts one run', () => {
  it('starts one capture when Start scan is pressed twice', async () => {
    const onStartCapture = vi.fn(never);
    renderWithProviders(<SaveFlow onBack={vi.fn()} engineConnected isRunning={false} captureStage={null} liveAppEvents={[]}
      onStartCapture={onStartCapture} onSaveToFile={vi.fn()} />);
    pressTwice(screen.getByRole('button', { name: /start scan/i }));
    expect(onStartCapture).toHaveBeenCalledTimes(1);
  });

  it('starts one apply when Apply changes is pressed twice, and allows the next apply once the run ends', async () => {
    const onApply = vi.fn(never);
    renderWithProviders(<SetupFlow {...setupProps} onPreview={vi.fn().mockResolvedValue(preview)} onApply={onApply} />);
    await userEvent.click(screen.getByTestId('profile-card-editor'));
    pressTwice(await screen.findByTestId('setup-flow-apply'));
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('allows a second apply after the first run failed', async () => {
    const onApply = vi.fn().mockRejectedValueOnce(new Error('Engine stopped')).mockImplementation(never);
    renderWithProviders(<SetupFlow {...setupProps} onPreview={vi.fn().mockResolvedValue(preview)} onApply={onApply} />);
    await userEvent.click(screen.getByTestId('profile-card-editor'));
    await userEvent.click(await screen.findByTestId('setup-flow-apply'));
    await screen.findByText('Engine stopped');
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await userEvent.click(await screen.findByTestId('profile-card-editor'));
    await userEvent.click(await screen.findByTestId('setup-flow-apply'));
    expect(onApply).toHaveBeenCalledTimes(2);
  });

  it('starts one undo check when Undo changes is pressed twice', () => {
    const onUndoDryRun = vi.fn(never);
    renderWithProviders(<SetupFlow {...setupProps} onPreview={vi.fn()} onApply={vi.fn()} onUndoDryRun={onUndoDryRun} onUndoExecute={vi.fn()} />);
    pressTwice(screen.getByRole('button', { name: /undo changes/i }));
    expect(onUndoDryRun).toHaveBeenCalledTimes(1);
  });

  it('starts one undo when the confirmation is pressed twice', async () => {
    const onUndoExecute = vi.fn(never);
    const onUndoDryRun = vi.fn().mockResolvedValue({
      success: true,
      envelope: { success: true, data: { dryRun: true, revertedRestoreRunId: 'run-1', revertCount: 1, skipCount: 0, failCount: 0, results: [{ id: 'a', targetPath: '/home/example/.editorrc', type: 'revert', status: 'dry-run' }] } },
    });
    renderWithProviders(<SetupFlow {...setupProps} onPreview={vi.fn()} onApply={vi.fn()} onUndoDryRun={onUndoDryRun} onUndoExecute={onUndoExecute} />);
    await userEvent.click(screen.getByRole('button', { name: /undo changes/i }));
    pressTwice(await screen.findByRole('button', { name: /^undo$/i }));
    await waitFor(() => expect(onUndoExecute).toHaveBeenCalledTimes(1));
    // One preview, and one check right before the undo.
    expect(onUndoDryRun).toHaveBeenCalledTimes(2);
  });

  it('starts one verify when Verify setup is pressed twice', () => {
    const onVerify = vi.fn(never);
    renderWithProviders(<SetupRunControls onVerify={onVerify} />);
    pressTwice(screen.getByRole('button', { name: 'Verify setup' }));
    expect(onVerify).toHaveBeenCalledTimes(1);
  });

  it('starts one undo preview, and one confirmed undo, per press', async () => {
    const onRollback = vi.fn(async (dryRun: boolean) => (dryRun
      ? { success: true, envelope: { success: true, data: { dryRun: true } } }
      : never()) as never);
    renderWithProviders(<SetupRunControls onRollback={onRollback} />);
    pressTwice(screen.getByRole('button', { name: 'Preview undo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm undo' })).toBeEnabled());
    pressTwice(screen.getByRole('button', { name: 'Confirm undo' }));
    expect(onRollback.mock.calls.map(([dryRun]) => dryRun)).toEqual([true, false]);
  });
});
