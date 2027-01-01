import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { looks } from '../../../test/fake-look';
import { bringSettings, install, openSetup, settingsSwitch } from '../../../test/setup-flow';
import { SetupFlow, type SetupFlowProps } from './setup-flow';
import { reconcileLiveActivity } from '../../../lib/apply-utils';
import { restoreEventToAppEvent } from '../../../lib/restore-activity';
import { NEW_RUN, UndoEngine, type UndoRun } from '../../../test/undo-engine';
import { gone, pressUndo, UNDO } from '../../../test/undo-page';

const profile = { name: 'editor', path: '/profiles/editor.jsonc', displayName: 'Editor setup' };
const actions = [{ id: 'Git.Git', ref: 'Git.Git', driver: 'flatpak', name: 'Git', status: 'installed' }];
const preview = {
  installed: 1, alreadyPresent: 0,
  appEvents: [{ app: 'Git.Git', action: 'To install', name: 'Git', timestamp: 1, statusKey: 'to_install' }],
  restoreModulesAvailable: [{ id: 'apps.git', displayName: 'Git' }],
  configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
};

function applied(stateRunId?: string) {
  const restoreRow = restoreEventToAppEvent({
    event: 'restore-item', version: 1, runId: 'apply', timestamp: '2026-12-20T00:00:00.000Z',
    id: 'copy:./configs/git/.gitconfig', module: 'apps.git', restorer: 'copy',
    source: './configs/git/.gitconfig', target: '$HOME/.gitconfig',
    status: 'restored', reason: null, backupPath: null, targetExisted: true,
  }, { restoreModulesAvailable: preview.restoreModulesAvailable });
  const installed = preview.appEvents.map(event => ({ ...event, action: 'Installed', statusKey: 'installed' as const }));
  return {
    installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, stateRunId,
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

const base = {
  profiles: [profile], onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(), isRunning: false, setupProgress: null,
  liveAppEvents: [], onVerifyRun: vi.fn(),
};

const DONE = '1 app is ready to use';

async function applySetup(run: Partial<SetupFlowProps>, stateRunId: string | undefined = 'run-1') {
  const props = {
    ...base, onPreview: looks(vi.fn().mockResolvedValue(preview)), onApply: vi.fn().mockResolvedValue(applied(stateRunId)), ...run,
  };
  const view = renderWithProviders(<SetupFlow {...props} />);
  await openSetup('editor');
  await bringSettings();
  expect(await settingsSwitch()).toBeChecked();
  await install();
  expect(await screen.findByRole('heading', { name: DONE })).toBeVisible();
  return { busy: (extra?: { pendingUndo: boolean }) => view.rerender(<SetupFlow {...props} {...extra} isRunning />) };
}

/** Opens the undo of the setup on screen, and confirms it. */
async function undoIt() {
  await userEvent.click(screen.getByRole('button', { name: 'Undo this setup' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Undo this setup' }));
}

/** What a result says after an undo: it can be out of date, and what is left is on the page that looks at every setup. */
function isOutOfDate() {
  expect(screen.getByRole('heading', { name: DONE })).toBeVisible();
  expect(screen.getByText('You started an undo since, so this may no longer be true. “Undo changes” shows what can still go back.')).toBeVisible();
  expect(screen.getAllByRole('button', { name: /^Undo/ }).map(({ textContent }) => textContent)).toEqual(['Undo changes']);
}

describe('SetupFlow — the undo on a setup\'s own results', () => {
  it('reverses the apps and then the restored files, and leads back to a result that says so', async () => {
    const run = engine('run-1');
    await applySetup(run);
    await undoIt();

    expect(await screen.findByText('Back to how it was')).toBeInTheDocument();
    expect(run.calls).toEqual(['rollback run-1 preview', 'revert preview', 'rollback run-1 live', 'revert preview', 'revert live']);
    expect(screen.queryByRole('heading', { name: DONE })).toBeNull();
    expect(screen.queryByRole('button', { name: UNDO })).toBeNull();
    expect(screen.getByText('1 setting')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    isOutOfDate();
  });

  it('never reverts a restore of another run, and says that this run\'s settings stay', async () => {
    const run = engine('run-2');
    await applySetup(run);
    await undoIt();

    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
    expect(screen.getByText('Restored settings and files were not undone')).toBeVisible();
  });

  it('leads from a run to which an older engine gave no name to the page that looks at every setup', async () => {
    const run = engine('run-1');
    await applySetup({ ...run, onApply: vi.fn().mockResolvedValue(applied()) });
    await userEvent.click(screen.getByRole('button', { name: 'Undo changes' }));
    await pressUndo();

    expect(await screen.findByText('The settings are back')).toBeInTheDocument();
    // The settings alone: nothing says which apps such a run installed.
    expect(run.calls.filter((call) => call.endsWith('live'))).toEqual(['revert live']);
  });

  it('leads there also after a run that ended without a word of its settings', async () => {
    const run = engine('run-1');
    const lost = { ...applied(), outcome: 'unknown', appEvents: [] };
    renderWithProviders(<SetupFlow {...base} {...run} onPreview={looks(vi.fn().mockResolvedValue(preview))} onApply={vi.fn().mockResolvedValue(lost)} />);
    await openSetup('editor');
    await bringSettings();
    await install();
    // The run was to write settings, and nobody knows whether it did.
    expect(await screen.findByRole('button', { name: 'Undo changes' })).toBeEnabled();
  });

  it('offers no undo of a run that changed nothing, and has one when nobody knows', async () => {
    const [app] = applied().actions!;
    const failed = { ...applied('run-1'), appEvents: [], outcome: 'partial', actions: [{ ...app, status: 'failed', reason: 'install_failed' }] };
    const end = async (run: object) => {
      const { unmount } = renderWithProviders(<SetupFlow {...base} {...engine('run-1')} onPreview={looks(vi.fn().mockResolvedValue(preview))} onApply={vi.fn().mockResolvedValue(run)} />);
      await openSetup('editor');
      await install();
      await screen.findByTestId('setup-result');
      const has = !!screen.queryByRole('button', { name: 'Undo this setup' });
      const way = screen.queryByTestId('way-back')?.textContent;
      unmount();
      return [has, way];
    };
    expect(await end(failed)).toEqual([false, 'Nothing was installed, so there is nothing to undo']);
    expect(await end({ ...failed, outcome: 'unknown' })).toEqual([true, undefined]);
  });

  it('goes back from an undo to the result that it started from', async () => {
    await applySetup(engine('run-1'));
    await userEvent.click(screen.getByRole('button', { name: 'Undo this setup' }));
    await screen.findByRole('button', { name: 'Undo this setup' });
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    expect(screen.getByRole('heading', { name: DONE })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo this setup' })).toBeEnabled();
  });

  it('starts no other undo while the engine is running', async () => {
    const run = engine('run-1');
    const { busy } = await applySetup(run);
    busy();

    expect(screen.getByRole('button', { name: 'Undo this setup' })).toBeDisabled();
    // Nor from the command palette, which starts an undo without a button to disable.
    busy({ pendingUndo: true });
    expect(run.onUndoDryRun).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: DONE })).toBeVisible();
  });

  it('says which part was undone when the engine refuses the revert', async () => {
    const run = engine('run-1');
    run.onUndoExecute.mockResolvedValue(envelope('revert', undefined, {
      code: 'RESTORE_FAILED', message: 'The engine could not revert.', detail: { reason: 'target_changed_since_restore' },
    }));
    await applySetup(run);
    await undoIt();

    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: DONE })).toBeNull();
    expect(gone()).toHaveLength(1);
    expect(screen.getByText('The undo of the restored settings and files did not finish')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('The engine could not revert');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });
});

describe('SetupFlow — the undo on a setup\'s own results, with an engine that has no rollback of a run', () => {
  const settingsOnly = async (run: ReturnType<typeof engine>) => {
    await applySetup({ ...run, onRollbackRun: undefined });
    await userEvent.click(screen.getByRole('button', { name: 'Undo the settings' }));
  };

  it('leads back to a result that says that its settings are undone, and only then', async () => {
    const run = engine('run-1');
    await settingsOnly(run);
    await screen.findByRole('heading', { name: /^Undo the settings from .+\?$/ });
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    expect(screen.getByRole('heading', { name: DONE })).toBeVisible();
    expect(screen.queryByTestId('since')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Undo the settings' }));
    await pressUndo();
    expect(await screen.findByText('The settings are back')).toBeInTheDocument();
    expect(screen.queryByTestId('setup-flow-back')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    isOutOfDate();
  });

  it('does not offer to undo a restore that another run made', async () => {
    const run = engine('run-2');
    await settingsOnly(run);

    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.getByText(/The latest settings restore is not from this setup/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: UNDO })).toBeNull();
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
    await settingsOnly(run);

    expect(await screen.findByText('Endstate does not tie the settings left to undo to this setup, so they are left alone. Use Undo changes on the page with your saves.')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
  });

  it('checks the newest restore again before it reverts', async () => {
    const run = engine('run-1');
    await settingsOnly(run);
    await screen.findByRole('heading', { name: /^Undo the settings from .+\?$/ });
    run.onUndoDryRun.mockResolvedValue(revertOf('run-2', true));
    await pressUndo();

    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.getByText('The latest settings restore is not from this setup, so it is left alone')).toBeInTheDocument();
    expect(run.onUndoExecute).not.toHaveBeenCalled();
  });
});

describe('SetupFlow — the same undo from three places', () => {
  const FILE = '/home/example/.gitconfig';
  const NO_APPS = 'This undo does not cover apps or app preferences. Undo changes on the page with your saves shows what else can be undone.';
  const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));

  /** The screens over the stand-in engine. After a restart the app has seen no setup. */
  async function start(run: Partial<UndoRun>, place = 'its own results') {
    const engine = new UndoEngine([{ id: NEW_RUN, apps: ['Git.Git'], ...run }]);
    const commands = {
      onRollbackRun: engine.rollback, onListGenerations: engine.generations, canSkipPendingUndo: true,
      onUndoDryRun: (skipPending?: boolean) => engine.revert(true, skipPending), onUndoExecute: (skipPending?: boolean) => engine.revert(false, skipPending),
    };
    if (place === 'after a restart') renderWithProviders(<SetupFlow {...base} onPreview={vi.fn()} onApply={vi.fn()} {...commands} />);
    else await applySetup(commands, NEW_RUN);
    if (place === 'the profile list') await userEvent.click(screen.getByTestId('setup-flow-back'));
    return engine;
  }
  /** The undo that the screen offers, also when it first says why the settings have to stay. */
  async function undo(place: string) {
    await press(place === 'its own results' ? 'Undo this setup' : 'Undo changes');
    const [first] = await screen.findAllByRole('button', { name: /^(Show that undo|Undo this setup)$/ });
    if (first.textContent === 'Show that undo') await userEvent.click(first);
    await press('Undo this setup');
  }

  const PARTS_STAY = 'Some apps bring other parts along, and those can stay on this computer. Endstate keeps no list of them.';
  it.each<[string, string, Partial<UndoRun>, string, string[]]>([
    ['an app and a file', 'its own results', { files: [FILE] }, 'The apps are back to how they were', ['1 app', '1 setting', PARTS_STAY]],
    ['an app and a file', 'the profile list', { files: [FILE] }, 'The apps are back to how they were', ['1 app', '1 setting', PARTS_STAY]],
    ['an app and a file', 'after a restart', { files: [FILE] }, 'The apps are back to how they were', ['1 app', '1 setting', PARTS_STAY]],
    ['an app, and a file that the engine left', 'its own results', { inPlace: [FILE] }, 'The apps are back to how they were', ['1 app', '.gitconfig', 'Left as it is', PARTS_STAY]],
    ['an app, and a file edited since', 'its own results', { editedFiles: [FILE] }, 'Partly undone', ['1 app', 'Restored settings and files were not undone']],
    // The screen before this one said why the settings stay, and offered the apps alone.
    ['an app, and a file edited since', 'the profile list', { editedFiles: [FILE] }, 'The apps are back to how they were', ['1 app', 'If the setup also put back settings or files, they are not part of this undo']],
    ['an app, and a file edited since', 'after a restart', { editedFiles: [FILE] }, 'The apps are back to how they were', ['1 app', 'If the setup also put back settings or files, they are not part of this undo']],
  ])('says of %s, from %s, what the answers say', async (_setup, place, run, title, lines) => {
    const engine = await start(run, place);
    await undo(place);
    expect(await screen.findByText(title)).toBeInTheDocument();
    // After a restart the screen has only the name of the package.
    expect(gone()).toEqual([place === 'after a restart' ? 'Git.Git' : 'Git']);
    lines.forEach((line) => expect(screen.getByText(line)).toBeInTheDocument());
    expect(screen.queryByText(NO_APPS)).toBeNull();
    expect(engine.calls).toContain(`rollback live ${NEW_RUN}`);
  });
});

describe('SetupFlow — the look at what can be undone', () => {
  const LOOKS = 'Looking at what can be undone';
  const back = () => screen.getByTestId('setup-flow-back');
  const noRestore = envelope('revert', { dryRun: true, revertedRestoreRunId: null, revertCount: 0, skipCount: 0, failCount: 0, results: [] });

  /** The first look at the settings takes its time. */
  function slow(run: Partial<SetupFlowProps>, answer: unknown) {
    let end = () => {};
    const waits = new Promise<void>((resolve) => { end = resolve; });
    return { run: { ...run, onUndoDryRun: vi.fn(async () => { await waits; return answer as never; }) }, end: () => end() };
  }

  it('has a way back to the saves, and what comes then shows nothing and asks nothing more', async () => {
    const onListGenerations = vi.fn();
    const { run, end } = slow({ ...engine('run-1'), onListGenerations }, revertOf('run-1', true));
    renderWithProviders(<SetupFlow {...base} {...run} onPreview={vi.fn()} onApply={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /undo changes/i }));
    expect(await screen.findByRole('heading', { name: LOOKS })).toBeVisible();
    expect(back()).toBeEnabled();
    await userEvent.click(back());

    expect(screen.getByRole('heading', { name: 'Set up from what?' })).toBeVisible();
    expect(screen.getByText('Endstate still ends the last look. You can already choose the next save.')).toBeVisible();
    end();
    await waitFor(() => expect(screen.queryByText(/still ends the last look/)).toBeNull());
    expect(screen.getByRole('heading', { name: 'Set up from what?' })).toBeVisible();
    expect(onListGenerations).not.toHaveBeenCalled();
  });

  it('has a way back to the result, which waits for the end of that look and says so', async () => {
    let end = () => {};
    const waits = new Promise<void>((resolve) => { end = resolve; });
    const run = engine('run-1');
    run.onRollbackRun.mockImplementationOnce(async () => { await waits; return removing(true); });
    await applySetup(run);
    await userEvent.click(screen.getByRole('button', { name: 'Undo this setup' }));
    expect(await screen.findByRole('heading', { name: LOOKS })).toBeVisible();
    await userEvent.click(back());

    expect(screen.getByRole('heading', { name: DONE })).toBeVisible();
    expect(screen.getByText('Endstate still ends the last look. Then you can go on.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo this setup' })).toBeDisabled();
    end();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Undo this setup' })).toBeEnabled());
    expect(screen.queryByText(/still ends the last look/)).toBeNull();
    expect(screen.getByRole('heading', { name: DONE })).toBeVisible();
    // The look that nobody waits for asked for no settings.
    expect(run.onUndoDryRun).not.toHaveBeenCalled();
    await undoIt();
    expect(await screen.findByText('Back to how it was')).toBeInTheDocument();
  });

  it('ends with a reason when nobody can read the answer', async () => {
    const run = { ...engine('run-1'), onListGenerations: vi.fn(async () => envelope('generations', { generations: 7 })) };
    renderWithProviders(<SetupFlow {...base} {...run} onPreview={vi.fn()} onApply={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /undo changes/i }));

    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeVisible();
    expect(screen.getByText('Endstate could not read what the engine said')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Leave it' }));
    expect(screen.getByRole('heading', { name: 'Set up from what?' })).toBeVisible();
  });

  it('has no way back while it passes a setup, because that changes the records of the engine', async () => {
    const run = engine('run-1');
    const passed = envelope('revert', { dryRun: true, revertedRestoreRunId: 'run-1', revertCount: 0, skipCount: 0, failCount: 0, results: [] });
    run.onUndoDryRun.mockResolvedValueOnce(passed).mockResolvedValueOnce(passed).mockResolvedValue(noRestore);
    let end = () => {};
    run.onUndoExecute.mockImplementationOnce(async () => { await new Promise<void>((resolve) => { end = resolve; }); return passed; });
    renderWithProviders(<SetupFlow {...base} {...run} onPreview={vi.fn()} onApply={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /undo changes/i }));
    await userEvent.click(await screen.findByRole('button', { name: 'Go on' }));

    expect(await screen.findByRole('heading', { name: 'Going on to an earlier setup' })).toBeVisible();
    expect(screen.queryByTestId('setup-flow-back')).toBeNull();
    await waitFor(() => expect(run.onUndoExecute).toHaveBeenCalled());
    end();
    expect(await screen.findByRole('heading', { name: 'Nothing to undo' })).toBeVisible();
  });
});
