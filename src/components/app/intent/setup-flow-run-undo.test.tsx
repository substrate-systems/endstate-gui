import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { NEW_RUN, UndoEngine, type UndoRun } from '../../../test/undo-engine';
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

const row = (target: string, status: RestoreResult['status']): RestoreResult => ({ id: target, source: '', target, status, backupCreated: false, targetExistedBefore: true });

/** A setup that installed an app and restored one file, and the rows of its other files. */
function applied(others: RestoreResult[] = []) {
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
    restoreItems: [row('/home/example/.gitconfig', 'restored'), ...others],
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

type Engine = Pick<ReturnType<typeof engine>, 'onRollbackRun' | 'onUndoDryRun' | 'onUndoExecute'>;

const base = {
  profiles: [profile], onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(), isRunning: false, setupProgress: null,
  liveAppEvents: [], onVerifyRun: vi.fn(),
};

async function applySetup(run: Engine, others?: RestoreResult[], result = {}) {
  const props = {
    ...base, onPreview: vi.fn().mockResolvedValue(preview), onApply: vi.fn().mockResolvedValue({ ...applied(others), ...result }), ...run,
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
    ['"Undo settings"', 'restored', 'Partly undone'], ['"Undo settings"', 'skipped_up_to_date', 'Settings undone'],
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
    await applySetup(run, [row('/home/example/.editorrc', status)]);
    if (route === 'its own card') await previewAndConfirm();
    else {
      await userEvent.click(screen.getByRole('button', { name: /undo settings/i }));
      await userEvent.click(await screen.findByRole('button', { name: /^undo$/i }));
    }

    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText('1 file had nothing to put back.')).toBeInTheDocument();
    expect(screen.queryAllByText('Files that this setup placed stay as they are.')).toHaveLength(status === 'restored' ? 1 : 0);
    // "Undo settings" leaves the app that the setup installed.
    expect(screen.queryAllByText(/^(Apps and app preferences are not part of this undo|The apps of this setup stay installed)\.$/)).toHaveLength(route === 'its own card' ? 0 : 1);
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

describe('SetupFlow — the same undo from three places', () => {
  const [FILE, EDITED] = ['/home/example/.gitconfig', '/home/example/.editorrc'];
  const NO_RECORD = 'This app has no record of what the setup changed, so it cannot tell whether everything is back.';
  const MAY_STAY = 'Other files that this setup placed may stay.';

  /** The screens over a simulated computer. After a restart the app has seen no setup. */
  async function start(run: Partial<UndoRun>, place: string) {
    const engine = new UndoEngine([{ id: NEW_RUN, apps: ['Git.Git'], ...run }]);
    const commands = {
      onRollbackRun: engine.rollback, onListGenerations: engine.generations, canSkipPendingUndo: true,
      onUndoDryRun: (skipPending?: boolean) => engine.revert(true, skipPending), onUndoExecute: (skipPending?: boolean) => engine.revert(false, skipPending),
    } as never as Engine;
    if (place === 'after a restart') renderWithProviders(<SetupFlow {...base} onPreview={vi.fn()} onApply={vi.fn()} {...commands} />);
    else await applySetup(commands, [], { ...engine.result(NEW_RUN), stateRunId: NEW_RUN });
    if (place === 'the profile list') await userEvent.click(screen.getByTestId('setup-flow-back'));
    return engine;
  }
  const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
  /** The undo that the screen offers, also when it first says why the settings have to stay. */
  async function undo(place: string) {
    await press(place === 'its own results' ? 'Preview undo' : 'Undo changes');
    const [first] = await screen.findAllByRole('button', { name: /^(Show that undo|Confirm undo|Undo)$/ });
    if (first.textContent === 'Show that undo') await userEvent.click(first);
    await press(/^(Confirm undo|Undo)$/);
    await waitFor(() => expect(title()).toBeTruthy());
  }
  const title = () => screen.queryByText(/^(Undone|Settings undone|Partly undone|Nothing was undone|Undo did not finish)$/)?.textContent;
  const sentences = () => [NO_RECORD, MAY_STAY, 'Files that this setup placed stay as they are.', 'Endstate does not say whether the setup changed it.']
    .filter((text) => screen.queryByText(text));

  it.each<[string, string, Partial<UndoRun>, string, string[]]>([
    ['an app and a file', 'its own results', { files: [FILE] }, 'Undone', []],
    ['an app and a file', 'the profile list', { files: [FILE] }, 'Undone', []],
    ['an app and a file', 'after a restart', { files: [FILE] }, 'Partly undone', [NO_RECORD]],
    ['an app, and a file that was there before', 'the profile list', { inPlace: [FILE] }, 'Undone', []],
    ['an app, and a file without a copy', 'its own results', { replaced: [FILE] }, 'Partly undone', ['Files that this setup placed stay as they are.']],
    // The list offers the apps without a look at the settings, which have nothing to put back.
    ['an app, and a file without a copy', 'the profile list', { replaced: [FILE] }, 'Partly undone', [MAY_STAY]],
    ['an app, and a file that it could not finish', 'its own results', { failed: [FILE] }, 'Partly undone', ['Endstate does not say whether the setup changed it.']],
    ['an app, and a file edited since', 'its own results', { editedFiles: [EDITED] }, 'Partly undone', []],
    ['an app, and a file edited since', 'the profile list', { editedFiles: [EDITED] }, 'Partly undone', [MAY_STAY]],
    ['an app, and a file edited since', 'after a restart', { editedFiles: [EDITED] }, 'Partly undone', [NO_RECORD]],
  ])('says of %s, from %s, only what is so', async (_setup, place, run, expected, why) => {
    const engine = await start(run, place);
    await undo(place);
    expect(title()).toBe(expected);
    expect(sentences()).toEqual(why);
    expect(engine.calls).toContain(`rollback live ${NEW_RUN}`);
    if (expected === 'Undone') expect(engine.notBack(NEW_RUN)).toEqual([]);
  });

  it.each(['at once', 'from the profile list'])('remembers what the first of two undos put back, when it was "Undo settings", and removes the app %s', async (way) => {
    const engine = await start({ files: [FILE] }, 'its own results');
    await press(/undo settings/i);
    await press(/^undo$/i);
    // Linux has the way to remove the app right here, and the profile list has it too.
    expect(await screen.findByText('The apps of this setup stay installed.')).toBeInTheDocument();
    expect(title()).toBe('Settings undone');
    expect(screen.getByText('The apps of this setup can be undone.')).toBeInTheDocument();
    if (way === 'at once') {
      await press('Show that undo');
      await press('Confirm undo');
      await waitFor(() => expect(title()).toBe('Undone'));
    } else {
      await press('Back to profiles');
      await undo('the profile list');
    }
    expect(title()).toBe('Undone');
    expect(engine.notBack(NEW_RUN)).toEqual([]);
  });

  it('remembers what the first of two undos put back, when it was the apps', async () => {
    const engine = await start({ editedFiles: [EDITED] }, 'its own results');
    await undo('its own results');
    expect(title()).toBe('Partly undone');
    // The person puts the file back as the setup wrote it, as the engine asks.
    Object.assign(engine.run(NEW_RUN), { files: [EDITED], editedFiles: undefined });
    engine.computer[EDITED] = `from ${NEW_RUN}`;
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await undo('the profile list');
    expect(title()).toBe('Undone');
    expect(engine.notBack(NEW_RUN)).toEqual([]);
  });
});
