import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen } from '../../../test/test-utils';
import { SetupFlow } from './setup-flow';
import { reconcileLiveActivity } from '../../../lib/apply-utils';
import { restoreEventToAppEvent } from '../../../lib/restore-activity';

const profile = { name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' };
const actions = [{ id: 'git-git', ref: 'Git.Git', driver: 'flatpak', name: 'Git', status: 'installed' }];
const preview = {
  installed: 1, alreadyPresent: 0,
  appEvents: [{ app: 'Git.Git', action: 'To install', name: 'Git', timestamp: 1, statusKey: 'to_install' }],
  restoreModulesAvailable: [{ id: 'git', displayName: 'Git' }],
  configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
};

function applied() {
  const restoreRow = restoreEventToAppEvent({
    event: 'restore-item', version: 1, runId: 'apply', timestamp: '2026-12-20T00:00:00.000Z',
    id: 'copy:./configs/git/.gitconfig', module: 'apps.git', restorer: 'copy',
    source: './configs/git/.gitconfig', target: '$HOME/.gitconfig',
    status: 'restored', reason: null, backupPath: null, targetExisted: true,
  }, { restoreModulesAvailable: preview.restoreModulesAvailable });
  const installed = preview.appEvents.map(event => ({ ...event, action: 'Installed', statusKey: 'installed' as const }));
  return {
    installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId: 'run-1',
    appEvents: reconcileLiveActivity([...installed, restoreRow], actions),
    actions,
    configModuleMap: preview.configModuleMap,
  };
}

function envelope(command: string, data: unknown, error?: { code: string; message: string; detail?: Record<string, unknown> }) {
  return {
    success: !error,
    envelope: {
      schemaVersion: '1.0', cliVersion: 'test', command, runId: command, timestampUtc: '2026-12-21T00:00:00Z',
      success: !error, data: error ? undefined : data, error,
    },
    stdout: '', stderr: '', exitCode: error ? 1 : 0,
    ...(error ? { error: { kind: 'command_failed', message: error.message } } : {}),
  } as never;
}

/** A revert answer for the restore of `run`. */
function revertOf(run: string, dryRun: boolean) {
  return envelope('revert', {
    dryRun, revertedRestoreRunId: run, revertCount: 1, skipCount: 0, failCount: 0, pendingCount: 0, keptCount: 0,
    backupLocation: dryRun ? null : '/backups/one',
    results: [{ id: 'r1', targetPath: '/home/example/.gitconfig', type: 'file', status: dryRun ? 'dry-run' : 'reverted', reason: null }],
  });
}

const noRun = { code: 'GENERATION_NOT_FOUND', message: 'Only the newest outstanding apply run can be undone.' };
const removing = (dryRun: boolean) => envelope('rollback', { dryRun, removedRefs: ['Git.Git'] });

function engine(revertRun: string) {
  const calls: string[] = [];
  return {
    calls,
    onRollbackRun: vi.fn(async (runId: string | undefined, dryRun: boolean) => {
      calls.push(`rollback ${runId} ${dryRun ? 'preview' : 'live'}`);
      return removing(dryRun);
    }),
    onUndoDryRun: vi.fn(async () => {
      calls.push('revert preview');
      return revertOf(revertRun, true);
    }),
    onUndoExecute: vi.fn(async () => {
      calls.push('revert live');
      return revertOf(revertRun, false);
    }),
  };
}

type Engine = ReturnType<typeof engine>;

const base = {
  profiles: [profile], onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(), isRunning: false, setupProgress: null,
  liveAppEvents: [], onVerifyRun: vi.fn(),
};

async function applySetup(run: Engine) {
  const props = {
    ...base, onPreview: vi.fn().mockResolvedValue(preview), onApply: vi.fn().mockResolvedValue(applied()),
    onRollbackRun: run.onRollbackRun, onUndoDryRun: run.onUndoDryRun, onUndoExecute: run.onUndoExecute,
  };
  const view = renderWithProviders(<SetupFlow {...props} />);
  await userEvent.click(screen.getByTestId('profile-card-editor'));
  await userEvent.click(await screen.findByRole('radio', { name: /settings/i }));
  await userEvent.click(await screen.findByRole('checkbox', { name: /^Git/ }));
  await userEvent.click(screen.getByTestId('setup-flow-apply'));
  expect(await screen.findByText('Setup complete')).toBeInTheDocument();
  return { busy: (extra?: { pendingUndo: boolean }) => view.rerender(<SetupFlow {...props} {...extra} isRunning />) };
}

async function previewAndConfirm() {
  await userEvent.click(screen.getByRole('button', { name: 'Preview undo' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
}

describe('SetupFlow — the undo on a setup\'s own results', () => {
  it('reverses the apps and then the restored files, and stops describing both as done', async () => {
    const run = engine('run-1');
    await applySetup(run);
    await previewAndConfirm();

    expect(await screen.findByText('Undo complete')).toBeInTheDocument();
    expect(run.calls).toEqual(['rollback run-1 preview', 'revert preview', 'rollback run-1 live', 'revert preview', 'revert live']);
    expect(screen.queryByText('Setup complete')).toBeNull();
    expect(screen.queryByText('Git · .gitconfig')).toBeNull();
    expect(screen.queryByRole('button', { name: '1 setting restored' })).toBeNull();
    expect(screen.queryByRole('button', { name: /undo settings/i })).toBeNull();
    expect(screen.getByText('Restored settings and files were undone.')).toBeInTheDocument();
  });

  it('never reverts a restore of another run, and keeps this run\'s settings on screen', async () => {
    const run = engine('run-2');
    await applySetup(run);
    await previewAndConfirm();

    expect(await screen.findByText('Undo finished, settings files stay')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
    expect(screen.getByText('Git · .gitconfig')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 setting restored' })).toBeInTheDocument();
    expect(screen.getByText('Restored settings and files were not undone.')).toBeInTheDocument();
  });

  it('starts no other undo while the engine is running', async () => {
    const run = engine('run-1');
    const { busy } = await applySetup(run);
    busy();

    expect(screen.getByRole('button', { name: /undo settings/i })).toBeDisabled();
    // Nor from the command palette, which starts an undo without a button to disable.
    busy({ pendingUndo: true });
    expect(run.onUndoDryRun).not.toHaveBeenCalled();
    expect(screen.getByText('Setup complete')).toBeInTheDocument();
  });

  it('says which part was undone when the engine refuses the revert', async () => {
    const run = engine('run-1');
    run.onUndoExecute.mockResolvedValue(envelope('revert', undefined, {
      code: 'RESTORE_FAILED', message: 'The engine could not revert.', detail: { reason: 'target_changed_since_restore' },
    }));
    await applySetup(run);
    await previewAndConfirm();

    expect(await screen.findByText('Undo partially completed')).toBeInTheDocument();
    expect(screen.queryByText('Setup complete')).toBeNull();
    expect(screen.getByText('Apps and app preferences were undone.')).toBeInTheDocument();
    expect(screen.getByText('Restored settings and files were not undone.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\d+ (apps?|installed|present)/ })).toBeNull();
    expect(screen.getByText('Git · .gitconfig')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /undo settings/i })).toBeInTheDocument();
  });
});

describe('SetupFlow — "Undo settings" on a setup\'s own results', () => {
  it('does not offer to undo a restore that another run made', async () => {
    const run = engine('run-2');
    await applySetup(run);
    await userEvent.click(screen.getByRole('button', { name: /undo settings/i }));

    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.getByText(/The latest settings restore is not from this setup/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^undo$/i })).toBeNull();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
    expect(run.onRollbackRun).not.toHaveBeenCalled();
  });

  it('does not call a restore another setup\'s when the preview names no run', async () => {
    const run = engine('run-1');
    run.onUndoDryRun.mockResolvedValue(envelope('revert', {
      dryRun: true, revertedRestoreRunId: null, revertCount: 1, skipCount: 0, failCount: 0, pendingCount: 0, keptCount: 0,
      backupLocation: null,
      results: [{ id: 'r1', targetPath: '/home/example/.gitconfig', type: 'file', status: 'dry-run', reason: null }],
    }));
    await applySetup(run);
    await userEvent.click(screen.getByRole('button', { name: /undo settings/i }));

    expect(await screen.findByText('Endstate does not tie the settings left to undo to this setup, so they are left alone. Use Undo changes in the profile list.')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
  });

  it('checks the newest restore again before it reverts', async () => {
    const run = engine('run-1');
    await applySetup(run);
    await userEvent.click(screen.getByRole('button', { name: /undo settings/i }));
    await screen.findByText('Undo settings changes');
    run.onUndoDryRun.mockResolvedValue(revertOf('run-2', true));
    await userEvent.click(screen.getByRole('button', { name: /^undo$/i }));

    expect(await screen.findByText('The latest settings restore changed since the preview, so nothing was undone.')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
  });
});

describe('SetupFlow — "Undo changes" in the profile list', () => {
  async function openUndo(run: Engine) {
    renderWithProviders(
      <SetupFlow {...base} onPreview={vi.fn()} onApply={vi.fn()} onRollbackRun={run.onRollbackRun}
        onUndoDryRun={run.onUndoDryRun} onUndoExecute={run.onUndoExecute} />,
    );
    await userEvent.click(screen.getByRole('button', { name: /undo changes/i }));
  }

  it('undoes the apps and the files of the run that the revert names', async () => {
    const run = engine('run-9');
    await openUndo(run);
    expect(await screen.findByText('Undo preview')).toBeInTheDocument();
    expect(screen.getByText('To remove · Git.Git')).toBeInTheDocument();
    expect(screen.getByText('To undo · .gitconfig')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm undo' }));

    expect(await screen.findByText('Restored settings and files were undone.')).toBeInTheDocument();
    expect(run.calls).toEqual(['revert preview', 'rollback run-9 preview', 'rollback run-9 live', 'revert preview', 'revert live']);
  });

  /** The newest apply run restored nothing, so the newest restore belongs to an earlier one. */
  function newerAppsEngine() {
    const run = engine('run-old');
    run.onRollbackRun.mockImplementation(async (runId: string | undefined, dryRun: boolean) => {
      run.calls.push(`rollback ${runId} ${dryRun ? 'preview' : 'live'}`);
      return runId === 'run-old' ? envelope('rollback', undefined, noRun) : removing(dryRun);
    });
    return run;
  }

  it('keeps the app undo of a different setup apart from the settings undo', async () => {
    const run = newerAppsEngine();
    await openUndo(run);
    expect(await screen.findByText('Undo settings changes')).toBeInTheDocument();
    expect(screen.getByText('1 setting will be restored to how they were before Endstate restored them')).toBeInTheDocument();
    expect(screen.getByText('Apps and app preferences from a different setup are not part of this undo.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Show that app undo' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));

    expect(run.calls).toEqual(['revert preview', 'rollback run-old preview', 'rollback undefined preview', 'rollback undefined live']);
    expect(run.onUndoExecute).not.toHaveBeenCalled();
  });

  it('still offers the app undo when the engine refuses the revert', async () => {
    const run = engine('run-1');
    run.onUndoDryRun.mockResolvedValue(envelope('revert', undefined, {
      code: 'RESTORE_FAILED', message: 'The engine could not revert.', detail: { reason: 'target_changed_since_restore' },
    }));
    await openUndo(run);
    await userEvent.click(await screen.findByRole('button', { name: 'Show that app undo' }));

    expect(await screen.findByText('To remove · Git.Git')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
  });
});
