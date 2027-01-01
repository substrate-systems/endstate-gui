import { describe, it, expect, vi, beforeEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { looks } from '../../../test/fake-look';
import { bringSettings, closeDialog, install, openPart, openSetup, settingsSwitch } from '../../../test/setup-flow';
import { SetupFlow } from './setup-flow';
import { CommandPalette } from '../../layout/command-palette';
import type { ConfigResolution, EndstateEnvelope, EndstateRevertData } from '../../../types';
import { reconcileLiveActivity } from '../../../lib/apply-utils';
import { homeManagerRow, settleHomeManager } from '../../../lib/home-manager-item';
import { restoreEventToAppEvent } from '../../../lib/restore-activity';
import type { EngineExecResult } from '../../../lib/engine-exec';
import { gone, leaving, pressUndo, UNDO } from '../../../test/undo-page';

function makeRevertResult(
  overrides?: Partial<EndstateRevertData>,
): EngineExecResult<EndstateEnvelope<EndstateRevertData>> {
  return {
    success: true,
    envelope: {
      schemaVersion: '1.0',
      cliVersion: 'test-1.0',
      command: 'revert',
      runId: 'test-run-123',
      timestampUtc: new Date().toISOString(),
      success: true,
      data: {
        dryRun: false,
        revertedRestoreRunId: 'restore-run-abc',
        revertCount: 3,
        skipCount: 0,
        failCount: 0,
        backupLocation: 'C:\\Users\\test\\.endstate\\backups\\def456',
        results: [
          { id: 'r1', targetPath: 'C:\\Users\\test\\AppData\\Roaming\\vscode\\settings.json', type: 'revert', status: 'reverted', reason: null },
          { id: 'r2', targetPath: 'C:\\Users\\test\\.gitconfig', type: 'revert', status: 'reverted', reason: null },
          { id: 'r3', targetPath: 'C:\\Users\\test\\Documents\\PowerShell\\profile.ps1', type: 'revert', status: 'reverted', reason: null },
        ],
        ...overrides,
      },
      error: null,
    },
    stdout: '',
    stderr: '',
    exitCode: 0,
  };
}

/** The engine's record of one apply run that changed packages. */
const oneRecordedRun = async () => ({
  success: true,
  envelope: {
    schemaVersion: '1.0', cliVersion: 'test', command: 'generations', runId: 'g', timestampUtc: '2026-12-21T00:00:00Z', success: true,
    data: { generations: [{ runId: 'run-1' }] },
  },
}) as never;

function makeErrorResult(message: string): EngineExecResult<EndstateEnvelope<EndstateRevertData>> {
  return {
    success: false,
    error: {
      kind: 'command_failed',
      message,
    },
  };
}

function makeNoHistoryResult(): EngineExecResult<EndstateEnvelope<EndstateRevertData>> {
  return makeRevertResult({
    revertedRestoreRunId: null,
    revertCount: 0,
    skipCount: 0,
    failCount: 0,
    results: [],
  });
}

function makeRefusalResult(
  reason: string,
  extra: { message?: string; remediation?: string; backupLocation?: string } = {},
): EngineExecResult<EndstateEnvelope<EndstateRevertData>> {
  const message = extra.message ?? 'The engine could not complete the revert.';
  return {
    success: false,
    error: { kind: 'command_failed', message },
    envelope: {
      schemaVersion: '1.0',
      cliVersion: 'test-1.0',
      command: 'revert',
      runId: 'test-run-refused',
      timestampUtc: new Date().toISOString(),
      success: false,
      data: undefined as unknown as EndstateRevertData,
      error: {
        code: 'RESTORE_FAILED',
        message,
        detail: {
          reason,
          diagnostic: 'sha256 mismatch at C:\\Users\\test\\.config\\app\\settings.json',
          ...(extra.backupLocation ? { backupLocation: extra.backupLocation } : {}),
        },
        ...(extra.remediation ? { remediation: extra.remediation } : {}),
      },
    },
    stdout: '',
    stderr: '',
    exitCode: 1,
  };
}

const baseProps = {
  profiles: [],
  onBack: vi.fn(),
  onOpenProfilesFolder: vi.fn(),
  onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(),
  onUnsupportedFiles: vi.fn(),
  onDeleteProfile: vi.fn(),
  isRunning: false,
  setupProgress: null,
  liveAppEvents: [],
  onPreview: vi.fn(),
  onApply: vi.fn(),
};

describe('SetupFlow — Undo settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows "Undo changes" button in browse toolbar when undo props provided', () => {
    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onUndoDryRun={vi.fn().mockReturnValue(new Promise(() => {}))}
        onUndoExecute={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /undo changes/i })).toBeInTheDocument();
  });

  it('does not show "Undo changes" button when no undo props', () => {
    renderWithProviders(<SetupFlow {...baseProps} />);

    expect(screen.queryByRole('button', { name: /undo changes/i })).not.toBeInTheDocument();
  });

  it('shows undo-checking phase when Undo changes is clicked', async () => {
    const onDryRun = vi.fn().mockReturnValue(new Promise(() => {}));

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={vi.fn()} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByText('Looking at what can be undone')).toBeInTheDocument();
    });
    expect(onDryRun).toHaveBeenCalledTimes(1);
  });

  it('shows undo-confirm with file list when dry-run succeeds', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true }));

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={vi.fn()} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByText('Undo the settings?')).toBeInTheDocument();
    });

    // File count in subtitle
    expect(screen.getByText(/3 settings will be restored/i)).toBeInTheDocument();

    // File names visible
    expect(screen.getByText('C:\\Users\\test\\AppData\\Roaming\\vscode\\settings.json')).toBeInTheDocument();
    expect(screen.getByText('C:\\Users\\test\\.gitconfig')).toBeInTheDocument();
    expect(screen.getByText('C:\\Users\\test\\Documents\\PowerShell\\profile.ps1')).toBeInTheDocument();

    // Buttons
    expect(screen.getByRole('button', { name: UNDO })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('shows undo-empty when no history found', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeNoHistoryResult());

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={vi.fn()} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByText('Nothing to undo')).toBeInTheDocument();
    });

    expect(screen.getByText(/^Endstate has no settings of a setup to put back\./)).toBeInTheDocument();
  });

  it('shows undo-error when dry-run fails', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeErrorResult('CLI not found'));

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={vi.fn()} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    });

    expect(screen.getByText('CLI not found')).toBeInTheDocument();
  });

  it('executes undo and shows undo-done on success', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true }));
    const onExecute = vi.fn().mockResolvedValue(makeRevertResult());

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={onExecute} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: UNDO })).toBeInTheDocument();
    });

    screen.getByRole('button', { name: UNDO }).click();

    await waitFor(() => {
      expect(screen.getByText('The settings are back')).toBeInTheDocument();
    });

    expect(screen.getByText('3 settings')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /done/i })).toBeInTheDocument();
  });

  it('says undo backs up the current files and names the backup folder the engine returns', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true, backupLocation: null }));
    const onExecute = vi.fn().mockResolvedValue(makeRevertResult({ backupLocation: '/state/backups/revert-run-1' }));

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={onExecute} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();
    await screen.findByText(/undo backs up the current files first/i);
    expect(screen.queryByText(/no other copy/i)).not.toBeInTheDocument();

    screen.getByRole('button', { name: UNDO }).click();
    expect(await screen.findByText('A copy of the files is in: /state/backups/revert-run-1')).toBeInTheDocument();
  });

  describe('settings that only their own desktop can change back', () => {
    const waiting = {
      id: 'd1', targetPath: 'kconfig:kwinrc[Windows]ElectricBorderMaximize', type: 'revert', status: 'pending',
      reason: 'KDE Plasma does not run.', remediation: 'Log in to a Plasma session. Then undo again.',
    };
    const done = { id: 'r1', targetPath: '/home/test/.config/app/settings.json', type: 'revert', status: 'reverted', reason: null };

    it('undoes the rest, and says which settings wait and why', async () => {
      const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({
        dryRun: true, revertCount: 1, pendingCount: 2, results: [{ ...done, status: 'dry-run' }, waiting, { ...waiting, id: 'd2' }],
      }));
      const onExecute = vi.fn().mockResolvedValue(makeRevertResult({
        revertCount: 1, pendingCount: 2, results: [done, waiting, { ...waiting, id: 'd2' }],
      }));
      renderWithProviders(<SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={onExecute} />);

      screen.getByRole('button', { name: /undo changes/i }).click();
      expect(await screen.findByText(/1 setting will be restored/i)).toBeInTheDocument();
      expect(screen.getByText('2 settings have to wait')).toBeInTheDocument();

      screen.getByRole('button', { name: UNDO }).click();
      expect(await screen.findByText('Partly undone')).toBeInTheDocument();
      expect(screen.getByText('“ElectricBorderMaximize”: KDE Plasma does not run. Log in to a Plasma session. Then undo again.')).toBeInTheDocument();
    });

    it('names a setting the person changed since, which the undo leaves as it is', async () => {
      const kept = { ...waiting, status: 'kept', reason: 'This setting changed after the restore.', remediation: undefined };
      const result = makeRevertResult({ revertCount: 1, keptCount: 1, results: [done, kept] });
      renderWithProviders(
        <SetupFlow {...baseProps} onUndoDryRun={vi.fn().mockResolvedValue(result)} onUndoExecute={vi.fn().mockResolvedValue(result)} />,
      );

      screen.getByRole('button', { name: /undo changes/i }).click();
      expect(await screen.findByText(/1 setting will be restored/i)).toBeInTheDocument();
      screen.getByRole('button', { name: UNDO }).click();
      expect(await screen.findByText('Partly undone')).toBeInTheDocument();
      expect(screen.getByText('1 setting stays as it is')).toBeInTheDocument();
    });

    it('never says "nothing to undo" when every setting waits, and passes over that run only when asked', async () => {
      const blocked = makeRevertResult({ dryRun: true, revertedRestoreRunId: null, revertCount: 0, pendingCount: 1, results: [waiting] });
      const earlier = makeRevertResult({ dryRun: true, revertCount: 1, pendingCount: 1, results: [{ ...done, status: 'dry-run' }, waiting] });
      const onDryRun = vi.fn((skipPending: boolean) => Promise.resolve(skipPending ? earlier : blocked));
      const onExecute = vi.fn().mockResolvedValue(earlier);
      renderWithProviders(<SetupFlow {...baseProps} canSkipPendingUndo onUndoDryRun={onDryRun} onUndoExecute={onExecute} />);

      screen.getByRole('button', { name: /undo changes/i }).click();
      expect(await screen.findByText('These settings cannot be undone right now')).toBeInTheDocument();
      expect(screen.getByText(/Log in to a Plasma session/)).toBeInTheDocument();
      expect(screen.queryByText('Nothing to undo')).not.toBeInTheDocument();

      screen.getByRole('button', { name: 'Show that undo' }).click();
      (await screen.findByRole('button', { name: UNDO })).click();
      await screen.findByText('Partly undone');
      expect(onExecute).toHaveBeenCalledWith(true);
    });

    it('offers an undo that only finishes an interrupted restore, although no run is named', async () => {
      const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({
        dryRun: true, revertedRestoreRunId: null, revertCount: 1, results: [{ ...done, status: 'dry-run' }],
      }));
      const onExecute = vi.fn().mockResolvedValue(makeRevertResult({ revertedRestoreRunId: null, revertCount: 1, results: [done] }));
      renderWithProviders(<SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={onExecute} />);

      screen.getByRole('button', { name: /undo changes/i }).click();
      (await screen.findByRole('button', { name: UNDO })).click();
      expect(await screen.findByText('The settings are back')).toBeInTheDocument();
    });

    it('names a kept setting even when there is nothing else to undo', async () => {
      const kept = { ...waiting, status: 'kept', reason: 'This setting changed after the restore.', remediation: undefined };
      renderWithProviders(<SetupFlow {...baseProps} onUndoExecute={vi.fn()} onUndoDryRun={vi.fn().mockResolvedValue(
        makeRevertResult({ dryRun: true, revertedRestoreRunId: null, revertCount: 0, keptCount: 1, results: [kept] }),
      )} />);

      screen.getByRole('button', { name: /undo changes/i }).click();
      expect(await screen.findByText('1 setting stays as it is')).toBeInTheDocument();
    });

    it('never sends the flag to pass over a run to an engine that does not know it', async () => {
      const blocked = makeRevertResult({ dryRun: true, revertedRestoreRunId: null, revertCount: 0, pendingCount: 1, results: [waiting] });
      const onDryRun = vi.fn().mockResolvedValue(blocked);
      renderWithProviders(<SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={vi.fn()} />);

      screen.getByRole('button', { name: /undo changes/i }).click();
      expect(await screen.findByText('These settings cannot be undone right now')).toBeInTheDocument();
      expect(onDryRun.mock.calls).toEqual([[false]]);
    });
  });

  it('names what went back and what did not on a partial failure', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true }));
    const onExecute = vi.fn().mockResolvedValue(makeRevertResult({
      revertCount: 2,
      skipCount: 0,
      failCount: 1,
    }));

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={onExecute} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: UNDO })).toBeInTheDocument();
    });

    screen.getByRole('button', { name: UNDO }).click();

    await waitFor(() => {
      expect(screen.getByText('Partly undone')).toBeInTheDocument();
    });

    expect(screen.getByText('2 settings')).toBeInTheDocument();
    expect(screen.getByText('1 setting could not be put back')).toBeInTheDocument();
  });

  it('fires onUndoComplete callback on success', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true }));
    const onExecute = vi.fn().mockResolvedValue(makeRevertResult());
    const onComplete = vi.fn();

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onUndoDryRun={onDryRun}
        onUndoExecute={onExecute}
        onUndoComplete={onComplete}
      />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: UNDO })).toBeInTheDocument();
    });

    screen.getByRole('button', { name: UNDO }).click();

    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'The settings are back', changed: true }),
      );
    });
  });

  it('auto-starts undo when pendingUndo is true', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true }));
    const onConsumed = vi.fn();

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onUndoDryRun={onDryRun}
        onUndoExecute={vi.fn()}
        pendingUndo={true}
        onPendingUndoConsumed={onConsumed}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Undo the settings?')).toBeInTheDocument();
    });

    expect(onDryRun).toHaveBeenCalledTimes(1);
    expect(onConsumed).toHaveBeenCalledTimes(1);
  });

  it('returns to browse when back is clicked from undo phase', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeNoHistoryResult());

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        profiles={[{ name: 'test', path: '/test', displayName: 'Test Profile' }]}
        onUndoDryRun={onDryRun}
        onUndoExecute={vi.fn()}
      />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByText('Nothing to undo')).toBeInTheDocument();
    });

    screen.getByTestId('setup-flow-back').click();

    // Should be back in browse showing profiles
    await waitFor(() => {
      expect(screen.getByText('Test Profile')).toBeInTheDocument();
    });
  });
});

describe('SetupFlow — Undo refused by the engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const engineRemediation = 'A setting was changed after the restore. Change it back to the value the restore wrote or to its earlier value, then revert again.';

  it('says a setting was edited after the restore, shows the engine remediation and none of the diagnostic', async () => {
    const onDryRun = vi.fn().mockResolvedValue(
      makeRefusalResult('target_changed_since_restore', { message: 'Failed to preview the revert.', remediation: engineRemediation }),
    );

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={vi.fn()} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByText('Nothing was undone')).toBeInTheDocument();
    });
    expect(screen.getByText(/edited after Endstate restored it/i)).toBeInTheDocument();
    expect(screen.getByText(engineRemediation)).toBeInTheDocument();
    expect(screen.queryByText(/sha256 mismatch/i)).toBeNull();
    expect(screen.queryByText('Failed to preview the revert')).toBeNull();
    // Nothing to retry from this screen: the person fixes the setting, then starts Undo again.
    expect(screen.queryByRole('button', { name: UNDO })).toBeNull();
  });

  it('gives its own next step for a refused edit when the engine sent no remediation', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true }));
    const message = 'Failed to execute the revert. Before that, this command changed back: /home/example/panel.';
    const onExecute = vi.fn().mockResolvedValue(makeRefusalResult('target_changed_since_restore', { message }));

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={onExecute} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: UNDO })).toBeInTheDocument();
    });
    screen.getByRole('button', { name: UNDO }).click();

    // Only the engine's message can name what a live undo changed back before it stopped.
    await waitFor(() => {
      expect(screen.getByText('Undo ran into a problem')).toBeInTheDocument();
    });
    expect(screen.getByText(new RegExp(message))).toBeInTheDocument();
    expect(screen.queryByText('Nothing was undone')).toBeNull();
    expect(screen.getByText(/change the setting back to the value setup wrote/i)).toBeInTheDocument();
    expect(screen.queryByText(/sha256 mismatch/i)).toBeNull();
    expect(screen.queryByText(/copy of the files/i)).toBeNull();
  });

  it('says where a copy of the files is when a live undo fails, and claims no change', async () => {
    const onDryRun = vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true }));
    const onExecute = vi.fn().mockResolvedValue(
      makeRefusalResult('target_changed_since_restore', { backupLocation: '/home/test/.local/share/endstate/state/backups/20261220-101500' }),
    );

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={onExecute} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: UNDO })).toBeInTheDocument();
    });
    screen.getByRole('button', { name: UNDO }).click();

    await waitFor(() => {
      expect(screen.getByText('Undo ran into a problem')).toBeInTheDocument();
    });
    expect(screen.getByText('A copy of the files is in: /home/test/.local/share/endstate/state/backups/20261220-101500')).toBeInTheDocument();
    expect(screen.queryByText(/replaced|put back|partly/i)).toBeNull();
  });

  it('tells the person Undo finishes an interrupted restore, and Undo then runs the live undo', async () => {
    const onDryRun = vi.fn().mockResolvedValue(
      makeRefusalResult('recovery_required', {
        message: 'An interrupted configuration restore blocks the revert preview.',
        remediation: 'Run the restore or revert again to finish the interrupted restore, then preview the revert.',
      }),
    );
    const onExecute = vi.fn().mockResolvedValue(makeRevertResult());

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={onExecute} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByText('Undo has to finish a restore first')).toBeInTheDocument();
    });
    expect(screen.getByText('An interrupted configuration restore blocks the revert preview')).toBeInTheDocument();
    expect(screen.getByText('Choose Undo to try to put back what it changed')).toBeInTheDocument();
    expect(screen.getByText(/^Cause: .*sha256 mismatch/)).toBeInTheDocument();
    expect(onExecute).not.toHaveBeenCalled();

    screen.getByRole('button', { name: UNDO }).click();

    await waitFor(() => {
      expect(screen.getByText('The settings are back')).toBeInTheDocument();
    });
    expect(onExecute).toHaveBeenCalledTimes(1);
  });

  it('shows the engine message for a reason it does not know, whatever words the message holds', async () => {
    // The message names a known reason; only error.detail.reason decides the copy.
    const onDryRun = vi.fn().mockResolvedValue(
      makeRefusalResult('store_unreadable', {
        message: 'Not recovery_required and not target_changed_since_restore: the store is unreadable.',
        remediation: 'Restart the computer. Then run the command again.',
      }),
    );

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={vi.fn()} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    await waitFor(() => {
      expect(screen.getByText('Something went wrong')).toBeInTheDocument();
    });
    expect(screen.getByText(/the store is unreadable/i)).toBeInTheDocument();
    expect(screen.queryByText('Nothing was undone')).toBeNull();
    expect(screen.queryByText('Undo has to finish a restore first')).toBeNull();
    expect(screen.getByText('Restart the computer. Then run the command again.')).toBeInTheDocument();
    expect(screen.getByText(/^Cause: .*sha256 mismatch/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: UNDO })).toBeNull();
  });
});

describe('SetupFlow — an undo preview that fails', () => {
  it('shows what the engine said and never reads meaning from its text', async () => {
    // An engine that cannot undo is caught before the call by its capabilities, so this text is plain output.
    const onDryRun = vi.fn().mockResolvedValue({
      success: false,
      error: { kind: 'command_failed', message: 'revert failed', stderr: 'unknown command "revert"' },
      stdout: '',
      stderr: 'unknown command "revert"',
      exitCode: 2,
    });

    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={onDryRun} onUndoExecute={vi.fn()} />,
    );

    screen.getByRole('button', { name: /undo changes/i }).click();

    expect(await screen.findByText('unknown command "revert"')).toBeInTheDocument();
    expect(screen.queryByText(/installed CLI does not support undo/i)).toBeNull();
  });
});

describe('SetupFlow — a run that was undone', () => {
  const profile = { name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' };
  const rollback = async (_runId: string, dryRun: boolean) => ({
    success: true,
    envelope: {
      schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'rb', timestampUtc: '2026-12-20T00:00:00Z', success: true,
      data: { dryRun, removedRefs: ['com.vscodium.codium'] },
    },
  }) as never;

  it('stops calling the setup complete once its apps are removed, and names them by app', async () => {
    const onPreview = vi.fn().mockResolvedValue({
      installed: 1, alreadyPresent: 0,
      appEvents: [{ app: 'VSCodium.VSCodium', action: 'To install', name: 'VSCodium', timestamp: 1, statusKey: 'to_install' }],
      actions: [{ id: 'VSCodium.VSCodium', ref: 'com.vscodium.codium', driver: 'flatpak', name: 'VSCodium', status: 'to_install' }],
    });
    const onApply = vi.fn().mockResolvedValue({
      installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1',
      appEvents: [{ app: 'VSCodium.VSCodium', action: 'INSTALLED', name: 'VSCodium', timestamp: 1, statusKey: 'installed' }],
      actions: [{ id: 'VSCodium.VSCodium', ref: 'com.vscodium.codium', driver: 'flatpak', name: 'VSCodium', status: 'installed' }],
    });
    renderWithProviders(
      <SetupFlow {...baseProps} profiles={[profile]} onPreview={looks(onPreview)} onApply={onApply}
        onVerifyRun={vi.fn()} onRollbackRun={rollback} />,
    );
    await openSetup('editor');
    await install();
    expect(await screen.findByRole('heading', { name: /ready to use$/ })).toBeVisible();

    await pressUndo();
    await waitFor(() => expect(leaving()).toContain('VSCodium'));
    await pressUndo();

    expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
    // One verdict for the one undo: the header and the undo card do not each word it their own way.
    expect(screen.getAllByText(/^(Back to how it was|The apps are back to how they were|Partly undone)$/)).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: /ready to use$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Check it' })).toBeNull();
    expect(gone()).toContain('VSCodium');
  });

  it('stops advising the user bin folder once the run that needed it is undone', async () => {
    const pathNote = { code: 'user_bin_not_on_path', message: 'Add ~/.local/bin to PATH to use the managed commands.' };
    const actions = [{ id: 'VSCodium.VSCodium', ref: 'com.vscodium.codium', driver: 'flatpak', name: 'VSCodium', status: 'installed' }];
    const onApply = vi.fn().mockResolvedValue({
      installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1', warnings: [pathNote],
      appEvents: [{ app: 'VSCodium.VSCodium', action: 'INSTALLED', name: 'VSCodium', timestamp: 1, statusKey: 'installed' }],
      actions,
    });
    // An engine before 2.35.7 repeats the apply's note in its rollback result.
    const rollbackRepeatingTheNote = async (_runId: string, dryRun: boolean) => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'rb', timestampUtc: '2026-12-20T00:00:00Z', success: true,
        data: { dryRun, removedRefs: ['com.vscodium.codium'], warnings: [pathNote] },
      },
    }) as never;
    renderWithProviders(
      <SetupFlow {...baseProps} profiles={[profile]} onPreview={looks(async () => ({ installed: 1, alreadyPresent: 0, appEvents: [], actions: actions.map((row) => ({ ...row, status: 'to_install' })) }))} onApply={onApply}
        onVerifyRun={vi.fn()} onRollbackRun={rollbackRepeatingTheNote} />,
    );
    await openSetup('editor');
    await install();
    expect(await screen.findByRole('heading', { name: /ready to use$/ })).toBeVisible();
    const shown = 'A terminal does not find the commands of these apps yet. Add the folder ~/.local/bin to your PATH.';
    expect(screen.getByText(shown)).toBeInTheDocument();

    await pressUndo();
    await pressUndo();
    expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
    expect(screen.queryByText(shown)).toBeNull();
  });

  it.each([
    ['activated it', { status: 'configured' }, true],
    ['could not activate it', { status: 'failed', reason: 'target_collision' }, false],
    ['left it to the person', { status: 'action_required' }, false],
  ])('names the files of Home Manager that stay after the undo of a run that %s', async (_run, item, activated) => {
    // A run-selected rollback is package-only for Home Manager, and its result says nothing of it:
    // only the apply result on screen knows that a configuration was activated.
    const actions = [{ id: 'VSCodium.VSCodium', ref: 'com.vscodium.codium', driver: 'flatpak', name: 'VSCodium', status: 'installed' }];
    const onApply = vi.fn().mockResolvedValue({
      installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1',
      appEvents: [{ app: 'VSCodium.VSCodium', action: 'INSTALLED', name: 'VSCodium', timestamp: 1, statusKey: 'installed' }, homeManagerRow(item)],
      actions,
      homeManager: { flake: '/home/example/dotfiles#example', generated: false, activated },
    });
    renderWithProviders(
      <SetupFlow {...baseProps} profiles={[profile]} onPreview={looks(async () => ({ installed: 1, alreadyPresent: 0, appEvents: [], actions: actions.map((row) => ({ ...row, status: 'to_install' })) }))}
        onApply={onApply} onVerifyRun={vi.fn()} onRollbackRun={rollback} />,
    );
    await openSetup('editor');
    await install();
    expect(await screen.findByRole('heading', { name: /ready to use$/ })).toBeVisible();

    expect(screen.getByText('Home Manager configuration')).toBeVisible();

    await pressUndo();
    const confirm = await screen.findByRole('button', { name: 'Undo this setup' });
    expect(screen.queryAllByText('This undo does not bring back what Home Manager replaced')).toHaveLength(activated ? 1 : 0);
    await userEvent.click(confirm);

    expect(await screen.findByText(activated ? 'Partly undone' : 'The apps are back to how they were')).toBeInTheDocument();
    expect(screen.queryAllByText('Files that Home Manager placed stay as they are')).toHaveLength(activated ? 1 : 0);
  });

  it('keeps the restored settings rows and the way to undo them once the apps are removed', async () => {
    // Rollback removes packages only: a settings file the run restored is still on disk,
    // so the screen must not report the whole setup as undone or drop its rows.
    const preview = {
      installed: 2, alreadyPresent: 0,
      appEvents: [
        { app: 'Git.Git', action: 'To install', name: 'Git', timestamp: 1, statusKey: 'to_install' },
        { app: 'Mozilla.Firefox', action: 'To install', name: 'Firefox', timestamp: 2, statusKey: 'to_install' },
      ],
      restoreModulesAvailable: [{ id: 'apps.git', displayName: 'Git' }],
      configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
    };
    const actions = [
      { id: 'Git.Git', ref: 'Git.Git', driver: 'flatpak', name: 'Git', status: 'installed' },
      { id: 'Mozilla.Firefox', ref: 'Mozilla.Firefox', driver: 'flatpak', name: 'Firefox', status: 'installed' },
    ];
    const installedRows = preview.appEvents.map(event => ({ ...event, action: 'Installed', statusKey: 'installed' as const }));
    const restoreRow = restoreEventToAppEvent({
      event: 'restore-item', version: 1, runId: 'apply', timestamp: '2026-12-20T00:00:00.000Z',
      id: 'copy:./configs/git/.gitconfig', module: 'apps.git', restorer: 'copy',
      source: './configs/git/.gitconfig', target: '$HOME/.gitconfig',
      status: 'restored', reason: null, backupPath: null, targetExisted: true,
    }, { restoreModulesAvailable: preview.restoreModulesAvailable });
    const resolution: ConfigResolution = {
      moduleId: 'apps.git', configSetId: 'gitconfig', captureId: 'git-config', resolution: 'incompatible',
      label: 'Settings saved by a newer Git', targetCandidates: [], reason: null, migrationPath: [],
      resolvedTargets: [], status: 'skipped', message: 'Update Git before restoring these settings.', remediation: null,
    };
    const onApply = vi.fn().mockResolvedValue({
      installed: 2, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1',
      appEvents: reconcileLiveActivity([...installedRows, restoreRow], actions),
      actions,
      configModuleMap: preview.configModuleMap,
      configResolutions: [resolution],
    });
    const rollbackRemoving = async (_runId: string, dryRun: boolean) => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'rb', timestampUtc: '2026-12-20T00:00:00Z', success: true,
        data: { dryRun, removedRefs: ['Git.Git', 'Mozilla.Firefox'] },
      },
    }) as never;
    const profile = { name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' };
    renderWithProviders(
      <SetupFlow {...baseProps} profiles={[profile]} onPreview={looks(vi.fn().mockResolvedValue(preview))} onApply={onApply}
        onVerifyRun={vi.fn()} onRollbackRun={rollbackRemoving} onUndoDryRun={vi.fn()} onUndoExecute={vi.fn()} />,
    );
    await openSetup('editor');
    await bringSettings();
    expect(await settingsSwitch()).toBeChecked();
    await install();
    expect(await screen.findByRole('heading', { name: /ready to use$/ })).toBeVisible();
    expect(screen.getByText('Firefox')).toBeInTheDocument();

    await pressUndo();
    await pressUndo();

    // The verdict names what stays, never "Back to how it was" while a restored file remains, and the way to undo it is there.
    expect(await screen.findByRole('heading', { name: 'Partly undone' })).toBeVisible();
    expect(gone()).toContain('Firefox');
    expect(screen.getByText('Restored settings and files were not undone')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it.each([true, false])('says before "Undo settings" of the run on screen what does not come back, when it activated Home Manager (%s)', async (activated) => {
    // The setup's own undo asks for no history: the result on screen has the fact.
    const restoreRow = restoreEventToAppEvent({
      event: 'restore-item', version: 1, runId: 'apply', timestamp: '2026-12-20T00:00:00.000Z', id: 'copy:.gitconfig', module: 'apps.git', restorer: 'copy',
      source: './configs/git/.gitconfig', target: '$HOME/.gitconfig', status: 'restored', reason: null, backupPath: null, targetExisted: true,
    }, {});
    const homeManager = { flake: '/home/example/dotfiles#example', activated };
    const preview = { installed: 0, alreadyPresent: 0, appEvents: [], restoreModulesAvailable: [{ id: 'apps.git', displayName: 'Git' }], configModuleMap: { git: 'apps.git' } };
    renderWithProviders(
      <SetupFlow {...baseProps} profiles={[{ name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' }]} onPreview={looks(vi.fn().mockResolvedValue(preview))}
        onApply={vi.fn().mockResolvedValue({ installed: 0, alreadyPresent: 0, failed: 0, stateRunId: 'run-1', configModuleMap: preview.configModuleMap, homeManager, appEvents: settleHomeManager([restoreRow], homeManager) })}
        onUndoDryRun={vi.fn().mockResolvedValue(makeRevertResult({ dryRun: true, revertedRestoreRunId: 'run-1' }))} onUndoExecute={vi.fn()} />,
    );
    await openSetup('editor');
    await bringSettings();
    await install();
    // The configuration is not one of the settings, so the rows behind them leave it out.
    expect(await screen.findByText('Home Manager configuration')).toBeVisible();
    await openPart(/Settings came back: Git/);
    expect(screen.getByRole('dialog', { name: 'Settings after this setup' })).not.toHaveTextContent('Home Manager');
    await closeDialog();

    await pressUndo();
    expect(await screen.findByRole('heading', { name: 'Undo the settings from “Editor setup”?' })).toBeInTheDocument();
    expect(screen.queryAllByText('This undo does not bring back what Home Manager replaced')).toHaveLength(activated ? 1 : 0);
  });

  it('names the packages on the undo card from the setup that is still on screen', async () => {
    const preview = {
      installed: 1, alreadyPresent: 0,
      appEvents: [{ app: 'Git.Git', action: 'To install', name: 'Git', timestamp: 1, statusKey: 'to_install' }],
      restoreModulesAvailable: [{ id: 'apps.git', displayName: 'Git' }],
      configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
    };
    const actions = [{ id: 'git-git', ref: 'Git.Git', driver: 'flatpak', name: 'Git', status: 'installed' }];
    const installedRows = preview.appEvents.map(event => ({ ...event, action: 'Installed', statusKey: 'installed' as const }));
    const restoreRow = restoreEventToAppEvent({
      event: 'restore-item', version: 1, runId: 'apply', timestamp: '2026-12-20T00:00:00.000Z',
      id: 'copy:./configs/git/.gitconfig', module: 'apps.git', restorer: 'copy',
      source: './configs/git/.gitconfig', target: '$HOME/.gitconfig',
      status: 'restored', reason: null, backupPath: null, targetExisted: true,
    }, { restoreModulesAvailable: preview.restoreModulesAvailable });
    const onApply = vi.fn().mockResolvedValue({
      installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1',
      appEvents: reconcileLiveActivity([...installedRows, restoreRow], actions),
      actions,
      configModuleMap: preview.configModuleMap,
    });
    const rollbackRemoving = async (_runId: string, dryRun: boolean) => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'rb', timestampUtc: '2026-12-21T00:00:00Z', success: true,
        data: { dryRun, removedRefs: ['Git.Git'] },
      },
    }) as never;
    const profile = { name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' };
    renderWithProviders(
      <SetupFlow {...baseProps} profiles={[profile]} onPreview={looks(vi.fn().mockResolvedValue(preview))} onApply={onApply}
        onVerifyRun={vi.fn()} onRollbackRun={rollbackRemoving} onUndoDryRun={vi.fn().mockResolvedValue(makeNoHistoryResult())} onUndoExecute={vi.fn()} />,
    );
    await openSetup('editor');
    await bringSettings();
    expect(await settingsSwitch()).toBeChecked();
    await install();
    expect(await screen.findByRole('heading', { name: /ready to use$/ })).toBeVisible();

    await pressUndo();
    await waitFor(() => expect(leaving()).toContain('Git'));
    expect(leaving()).not.toContain('Git.Git');
  });
});

describe('SetupFlow — Undo changes after a setup whose settings went through the package generation', () => {
  function rollbackAnswer(dryRun: boolean, data: Record<string, unknown> | null, code?: string) {
    return {
      success: !code,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'rb', timestampUtc: '2026-12-21T00:00:00Z',
        success: !code,
        data: data ? { dryRun, ...data } : undefined,
        error: code ? { code, message: 'The engine could not undo.' } : undefined,
      },
      ...(code ? { error: { kind: 'command_failed', message: 'The engine could not undo.' } } : {}),
    } as never;
  }
  const undoes = (dryRun: boolean) => rollbackAnswer(dryRun, {
    removedRefs: ['org.example.Editor'], removedPackages: [{ id: 'Editor', ref: 'org.example.Editor' }],
    settings: [{ appId: 'Editor', moduleId: 'apps.editor', id: 'fontSize', class: 'exact', status: dryRun ? 'planned' : 'reverted' }],
  });

  async function openUndoEntry(onRollbackRun: (runId: string, dryRun: boolean) => Promise<never>) {
    renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={vi.fn().mockResolvedValue(makeNoHistoryResult())} onUndoExecute={vi.fn()} onRollbackRun={onRollbackRun} onListGenerations={oneRecordedRun} />,
    );
    await userEvent.click(screen.getByRole('button', { name: /undo changes/i }));
  }

  it('opens the newest run\'s undo preview, not "Nothing to undo", when the restore journal is empty', async () => {
    const onRollbackRun = vi.fn(async (_runId: string, dryRun: boolean) => undoes(dryRun));
    await openUndoEntry(onRollbackRun);
    expect(await screen.findByRole('heading', { name: 'Undo a setup that this app has no record of?' })).toBeInTheDocument();
    // The flow holds no run here, so the package shows its own ref and never the manifest id the engine paired with it.
    expect(leaving()).toContain('org.example.Editor');
    expect(leaving()).not.toContain('Editor');
    expect(screen.queryByText('Nothing to undo')).toBeNull();
    expect(onRollbackRun).toHaveBeenCalledWith('run-1', true);
  });

  it('says what it did when it holds no data of the run', async () => {
    const onRollbackRun = vi.fn(async (_runId: string, dryRun: boolean) => undoes(dryRun));
    await openUndoEntry(onRollbackRun);
    await pressUndo();
    expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
    expect(gone()).toContain('org.example.Editor');
  });

  describe('with the run still on screen', () => {
    const actions = [{ id: 'Editor', ref: 'org.example.Editor', driver: 'flatpak', name: 'Editor', status: 'installed' }];
    const editorProfile = { name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' };

    // Applies a setup, then starts the undo as the command palette does, while the results still show.
    async function undoFromTheResults(
      run: Record<string, unknown>,
      onRollbackRun: (runId: string, dryRun: boolean) => Promise<never> = async (_runId, dryRun) => undoes(dryRun),
    ) {
      const props = {
        ...baseProps, profiles: [editorProfile], onVerifyRun: vi.fn(),
        onPreview: looks(async () => ({ installed: 1, alreadyPresent: 0, appEvents: [], actions: actions.map((row) => ({ ...row, status: 'to_install' })) })),
        onApply: vi.fn().mockResolvedValue({
          installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1', actions,
          appEvents: [{ app: 'Editor', action: 'INSTALLED', name: 'Editor', timestamp: 1, statusKey: 'installed' }],
          ...run,
        }),
        onRollbackRun, onListGenerations: oneRecordedRun,
        onUndoDryRun: vi.fn().mockResolvedValue(makeNoHistoryResult()), onUndoExecute: vi.fn(),
      };
      const view = renderWithProviders(<SetupFlow {...props} />);
      await openSetup('editor');
      await install();
      expect(await screen.findByRole('heading', { name: /ready to use$/ })).toBeVisible();
      view.rerender(<SetupFlow {...props} pendingUndo onPendingUndoConsumed={vi.fn()} />);
      await pressUndo();
    }

    it('says which files stay when the run activated a Home Manager configuration', async () => {
      await undoFromTheResults({ homeManager: { flake: '/home/example/dotfiles#example', generated: false, activated: true } });
      expect(await screen.findByText('Partly undone')).toBeInTheDocument();
      expect(screen.getByText('Files that Home Manager placed stay as they are')).toBeInTheDocument();
    });

    it('undoes the run on screen by its id when it is the newest outstanding run', async () => {
      const onRollbackRun = vi.fn(async (_runId: string, dryRun: boolean) => undoes(dryRun));
      await undoFromTheResults({}, onRollbackRun);
      expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
      expect(onRollbackRun.mock.calls.every(([runId]) => runId === 'run-1')).toBe(true);
    });

    it('says nothing about the files of the run on screen when the undo rolls back an earlier one', async () => {
      const onRollbackRun = vi.fn(async (_runId: string, dryRun: boolean) => undoes(dryRun));
      await undoFromTheResults({ stateRunId: 'run-2', homeManager: { flake: '/home/example/dotfiles#example', generated: false, activated: true } }, onRollbackRun);
      expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
      expect(screen.queryByText(/Home Manager/)).toBeNull();
    });
  });

  it('labels the undo the same in the command palette and on the profile list', () => {
    const palette = renderWithProviders(<CommandPalette open onOpenChange={vi.fn()} onNavigate={vi.fn()} onUndoSettings={vi.fn()} />);
    const inPalette = screen.getByRole('button', { name: /undo/i }).textContent;
    palette.unmount();
    renderWithProviders(<SetupFlow {...baseProps} onUndoDryRun={vi.fn()} onUndoExecute={vi.fn()} />);
    // The palette row also shows its category tag after the label.
    expect(inPalette?.startsWith(screen.getByRole('button', { name: /undo/i }).textContent ?? '')).toBe(true);
    expect(inPalette).toContain('Undo changes');
  });

  it('names a removed package from the list the way the setup card names it, after that card is gone', async () => {
    const actions = [{ id: 'VSCodium.VSCodium', ref: 'com.vscodium.codium', driver: 'flatpak', name: 'VSCodium', status: 'installed' }];
    const onPreview = looks(async () => ({ installed: 1, alreadyPresent: 0, appEvents: [], actions: actions.map((row) => ({ ...row, status: 'to_install' })) }));
    const onApply = vi.fn().mockResolvedValue({
      installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1',
      appEvents: [{ app: 'VSCodium.VSCodium', action: 'INSTALLED', name: 'VSCodium', timestamp: 1, statusKey: 'installed' }],
      actions,
    });
    const removing = async (_runId: string, dryRun: boolean) => rollbackAnswer(dryRun, { removedRefs: ['com.vscodium.codium'], removedPackages: [{ id: 'VSCodium.VSCodium', ref: 'com.vscodium.codium' }] });
    const profile = { name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' };
    renderWithProviders(
      <SetupFlow {...baseProps} profiles={[profile]} onPreview={onPreview} onApply={onApply} onVerifyRun={vi.fn()}
        onRollbackRun={removing} onListGenerations={oneRecordedRun} onUndoDryRun={vi.fn().mockResolvedValue(makeNoHistoryResult())} onUndoExecute={vi.fn()} />,
    );
    await openSetup('editor');
    await install();
    expect(await screen.findByRole('heading', { name: /ready to use$/ })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));

    await userEvent.click(await screen.findByRole('button', { name: /undo changes/i }));
    await waitFor(() => expect(leaving()).toContain('VSCodium'));
    expect(leaving()).not.toContain('com.vscodium.codium');
  });

  it('says "Nothing to undo" only when the journal and the history are empty, not when the engine refuses a recorded run', async () => {
    const { unmount } = renderWithProviders(
      <SetupFlow {...baseProps} onUndoDryRun={vi.fn().mockResolvedValue(makeNoHistoryResult())} onUndoExecute={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole('button', { name: /undo changes/i }));
    expect(await screen.findByText('Nothing to undo')).toBeInTheDocument();
    unmount();

    await openUndoEntry(async (_runId, dryRun) => rollbackAnswer(dryRun, null, 'GENERATION_NOT_FOUND'));
    expect(await screen.findByText('The engine could not undo')).toBeInTheDocument();
    expect(screen.queryByText('Nothing to undo')).toBeNull();
  });

  it('offers the undo of a run that only updated packages', async () => {
    await openUndoEntry(async (_runId, dryRun) => rollbackAnswer(dryRun, { toNative: 'previous' }));
    expect(await screen.findByText('Packages return to their state before this setup')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: UNDO })).toBeInTheDocument();
  });

  it('says the preview is unavailable, not "Nothing to undo", when the engine refuses it for another reason', async () => {
    await openUndoEntry(async (_runId, dryRun) => rollbackAnswer(dryRun, null, 'ROLLBACK_FAILED'));
    expect(await screen.findByText('Endstate can’t undo this now')).toBeInTheDocument();
    expect(screen.queryByText('Nothing to undo')).toBeNull();
  });
});
