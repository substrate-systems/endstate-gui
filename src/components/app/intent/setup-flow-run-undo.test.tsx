import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen } from '../../../test/test-utils';
import { SetupFlow } from './setup-flow';
import { reconcileLiveActivity } from '../../../lib/apply-utils';
import { restoreEventToAppEvent } from '../../../lib/restore-activity';
import type { EndstateRevertData, RestoreResult } from '../../../types';

const profile = { name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' };
const actions = [{ id: 'git-git', ref: 'Git.Git', driver: 'flatpak', name: 'Git', status: 'installed' }];
const preview = {
  installed: 1, alreadyPresent: 0,
  appEvents: [{ app: 'Git.Git', action: 'To install', name: 'Git', timestamp: 1, statusKey: 'to_install' }],
  restoreModulesAvailable: [{ id: 'git', displayName: 'Git' }],
  configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
};

function applied(restoreItems?: RestoreResult[]) {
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
    restoreItems,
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

const removing = (dryRun: boolean) => envelope('rollback', { dryRun, removedRefs: ['Git.Git'] });

function engine(revertRun: string) {
  const calls: string[] = [];
  return {
    calls,
    onRollbackRun: vi.fn(async (runId: string, dryRun: boolean) => {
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

async function applySetup(run: Engine, restoreItems?: RestoreResult[]) {
  const props = {
    ...base, onPreview: vi.fn().mockResolvedValue(preview), onApply: vi.fn().mockResolvedValue(applied(restoreItems)),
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

    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(run.calls).toEqual(['rollback run-1 preview', 'revert preview', 'rollback run-1 live', 'revert preview', 'revert live']);
    expect(screen.queryByText('Setup complete')).toBeNull();
    expect(screen.queryByText('Git · .gitconfig')).toBeNull();
    expect(screen.queryByRole('button', { name: '1 setting restored' })).toBeNull();
    expect(screen.queryByRole('button', { name: /undo settings/i })).toBeNull();
    expect(screen.getByText('1 setting was put back.')).toBeInTheDocument();
  });

  it('never reverts a restore of another run, and keeps this run\'s settings on screen', async () => {
    const run = engine('run-2');
    await applySetup(run);
    await previewAndConfirm();

    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
    expect(screen.getByText('Git · .gitconfig')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 setting restored' })).toBeInTheDocument();
    expect(screen.getByText('Restored settings and files were not undone.')).toBeInTheDocument();
  });

  it.each([
    ['its own card', 'restored', 'Partly undone'], ['its own card', 'skipped_up_to_date', 'Undone'],
    ['"Undo settings"', 'restored', 'Partly undone'], ['"Undo settings"', 'skipped_up_to_date', 'Undone'],
  ] as const)('reads in the run\'s own rows what became of a file that the engine skipped (%s, %s)', async (route, status, title) => {
    const run = engine('run-1');
    const skips = (dryRun: boolean) => {
      const answer = structuredClone(revertOf('run-1', dryRun)) as { envelope: { data: EndstateRevertData } };
      answer.envelope.data.skipCount = 1;
      answer.envelope.data.results.push({ id: 'r2', targetPath: '/home/example/.editorrc', type: 'revert', status: 'skip', reason: 'nothing to revert' });
      return answer as never;
    };
    run.onUndoDryRun.mockResolvedValue(skips(true));
    run.onUndoExecute.mockResolvedValue(skips(false));
    await applySetup(run, [{ id: 'r2', source: '', target: '/home/example/.editorrc', status, backupCreated: false, targetExistedBefore: true }]);
    if (route === 'its own card') await previewAndConfirm();
    else {
      await userEvent.click(screen.getByRole('button', { name: /undo settings/i }));
      await userEvent.click(await screen.findByRole('button', { name: /^undo$/i }));
    }

    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText('1 file had nothing to put back.')).toBeInTheDocument();
    expect(screen.queryAllByText('Files that this setup placed stay as they are.')).toHaveLength(status === 'restored' ? 1 : 0);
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

    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.queryByText('Setup complete')).toBeNull();
    expect(screen.getByText(/^Removed · /)).toBeInTheDocument();
    expect(screen.getByText('The undo of the restored settings and files did not finish.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('The engine could not revert.');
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

    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.getByText('The latest settings restore is not from this setup, so it is left alone.')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
  });
});
