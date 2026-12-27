import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { openSave, saveButton } from '../../../test/save-flow';
import { install, openSetup, startButton } from '../../../test/setup-flow';
import { UNDO } from '../../../test/undo-page';
import { looks } from '../../../test/fake-look';
import { SetupFlow } from './setup-flow';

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
  it('starts one capture when Save opens, and one save when Save is pressed twice', async () => {
    const { props } = await openSave({ onSaveToFile: vi.fn(never) });
    expect(props.onStartCapture).toHaveBeenCalledTimes(1);
    pressTwice(saveButton());
    await waitFor(() => expect(props.onSaveToFile).toHaveBeenCalledTimes(1));
  });

  it('starts one run when Install is pressed twice', async () => {
    const onApply = vi.fn(never);
    renderWithProviders(<SetupFlow {...setupProps} onPreview={looks(vi.fn().mockResolvedValue(preview))} onApply={onApply} />);
    await openSetup('editor');
    pressTwice(await startButton());
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('allows a second apply after the first run failed', async () => {
    const onApply = vi.fn().mockRejectedValueOnce(new Error('Engine stopped')).mockImplementation(never);
    renderWithProviders(<SetupFlow {...setupProps} onPreview={looks(vi.fn().mockResolvedValue(preview))} onApply={onApply} />);
    await openSetup('editor');
    await install();
    await screen.findByText('Engine stopped');
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await openSetup('editor');
    await install();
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
    pressTwice(await screen.findByRole('button', { name: UNDO }));
    await waitFor(() => expect(onUndoExecute).toHaveBeenCalledTimes(1));
    // One preview, and one check right before the undo.
    expect(onUndoDryRun).toHaveBeenCalledTimes(2);
  });

  /** The result of a run that installed one app. */
  async function openResult(props: Partial<ComponentProps<typeof SetupFlow>>) {
    const done = { installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1', scope: { selectedModules: [] }, appEvents: [], actions: [{ id: 'editor', ref: 'org.example.Editor', name: 'Editor', status: 'installed' }] };
    renderWithProviders(<SetupFlow {...setupProps} onPreview={looks(vi.fn().mockResolvedValue(preview))} onApply={vi.fn().mockResolvedValue(done)} {...props} />);
    await openSetup('editor');
    await install();
    await screen.findByRole('group', { name: 'The result' });
  }

  it('starts one check when Check it is pressed twice', async () => {
    const onVerifyRun = vi.fn(never);
    await openResult({ onVerifyRun });
    pressTwice(screen.getByRole('button', { name: 'Check it' }));
    expect(onVerifyRun).toHaveBeenCalledTimes(1);
  });

  it('starts one look at the undo of a run, and one undo, per press', async () => {
    const onRollbackRun = vi.fn(async (_run: string, dryRun: boolean) => (dryRun
      ? { success: true, envelope: { success: true, data: { dryRun: true, removedRefs: ['org.example.Editor'] } } }
      : never()) as never);
    await openResult({ onRollbackRun });
    pressTwice(screen.getByRole('button', { name: 'Undo this setup' }));
    await screen.findByRole('list', { name: 'Apps that leave' });
    pressTwice(await screen.findByRole('button', { name: UNDO }));
    await waitFor(() => expect(onRollbackRun).toHaveBeenLastCalledWith('run-1', false));
    const lives = onRollbackRun.mock.calls.map(([, dryRun]) => !dryRun);
    expect(lives.filter(Boolean)).toHaveLength(1);
    // One look to show it, and one right before the undo.
    expect(lives.filter((live) => !live).length).toBeLessThanOrEqual(2);
  });
});
