/**
 * A run can change both things that the engine undoes with two commands: `rollback` for packages
 * and app preferences, `revert` for restored settings and files. The card undoes both, never
 * another run's restore, and says which part was undone and which was not.
 */
import { describe, it, expect, vi } from 'vitest';
import { confirmButton, confirmUndo, lookAgainButton, openRunUndo } from '../../../test/setup-run';
import { act, screen, userEvent, within } from '../../../test/test-utils';
import type { EndstateRevertData, EndstateRollbackData, RevertResultItem } from '../../../types';
import { gone, leaving } from '../../../test/undo-page';

const RUN = 'apply-20261220-100000-000-aaaaaaaa-host';
const OTHER = 'apply-20261221-100000-000-bbbbbbbb-host';
const installed = [{ id: 'editor', ref: 'org.example.Editor', name: 'Editor', status: 'installed' }];
const present = [{ id: 'editor', ref: 'org.example.Editor', name: 'Editor', status: 'present' }];

function envelope(command: string, data: unknown, error?: { code: string; message: string; detail?: Record<string, unknown> }) {
  return {
    success: !error,
    envelope: {
      schemaVersion: '1.0', cliVersion: 'test', command, runId: `${command}-run`, timestampUtc: '2026-12-20T00:00:00Z',
      success: !error, data, error,
    },
    ...(error ? { error: { kind: 'command_failed', message: error.message } } : {}),
    stdout: '', stderr: '', exitCode: error ? 1 : 0,
  } as never;
}

const rollbackOk = (dryRun: boolean, data: Partial<EndstateRollbackData> = {}) =>
  envelope('rollback', { dryRun, removedRefs: ['org.example.Editor'], ...data });
const rollbackNoRun = () =>
  envelope('rollback', undefined, { code: 'GENERATION_NOT_FOUND', message: 'There is no outstanding apply run.' });

const item = (status: string, extra: Partial<RevertResultItem> = {}): RevertResultItem =>
  ({ id: 'file', targetPath: '/home/example/.config/editorrc', type: 'copy', status, reason: null, ...extra });

function revert(dryRun: boolean, data: Partial<EndstateRevertData> = {}) {
  return envelope('revert', {
    dryRun, revertedRestoreRunId: RUN, revertCount: 1, skipCount: 0, failCount: 0, pendingCount: 0, keptCount: 0,
    backupLocation: '/home/example/backups/one', results: [item(dryRun ? 'dry-run' : 'reverted')], ...data,
  });
}
const nothingToRevert = (dryRun: boolean) => revert(dryRun, { revertedRestoreRunId: null, revertCount: 0, results: [] });

type Answer<T = never> = (dryRun: boolean) => T | Promise<T>;

async function setup({ rollback = rollbackOk as Answer, revertAnswer = revert as Answer, actions = installed, restored = true } = {}) {
  const calls: string[] = [];
  const onRollback = vi.fn(async (dryRun: boolean) => {
    calls.push(dryRun ? 'rollback preview' : 'rollback');
    return rollback(dryRun) as never;
  });
  const onRevert = vi.fn(async (dryRun: boolean) => {
    calls.push(dryRun ? 'revert preview' : 'revert');
    return revertAnswer(dryRun) as never;
  });
  const onUndone = vi.fn();
  await openRunUndo({ runId: RUN, restored, onRollback, onRevert, onUndone, actions: actions as never });
  return { calls, onUndone };
}
const lookAgain = () => userEvent.click(lookAgainButton()!);

describe('a run undo that covers rollback and revert', () => {
  it('keeps the apps that leave on the page while it removes them, and says what the undo does', async () => {
    let removed = () => {};
    let restored = () => {};
    await setup({
      rollback: ((dryRun: boolean) => (dryRun ? rollbackOk(true) : new Promise((end) => { removed = () => end(rollbackOk(false)); }))) as Answer,
      revertAnswer: ((dryRun: boolean) => (dryRun ? revert(true) : new Promise((end) => { restored = () => end(revert(false)); }))) as Answer,
    });
    await screen.findByRole('heading', { name: 'Undo this setup?' });
    await confirmUndo();
    expect(await screen.findByRole('heading', { name: 'Going back' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Undoing this setupApp leaves, and settings go back');
    expect(leaving()).toContain('Editor');
    removed();
    await act(async () => { await Promise.resolve(); });
    // The page keeps its shape until the whole undo is done.
    expect(leaving()).toEqual(['Editor']);
    await act(async () => { await Promise.resolve(); });
    restored();
    expect(await screen.findByText('Back to how it was')).toBeInTheDocument();
  });

  it('previews both, then rolls back, checks the revert again and reverts', async () => {
    const { calls, onUndone } = await setup();
    expect(await screen.findByRole('heading', { name: 'Undo this setup?' })).toBeVisible();
    expect(leaving()).toContain('Editor');
    expect(screen.getByText('/home/example/.config/editorrc')).toBeInTheDocument();
    expect(screen.getByText(/^Undo backs up the current files first, then replaces them\. What you changed in them after the setup/)).toBeInTheDocument();
    expect(calls).toEqual(['rollback preview', 'revert preview']);

    await confirmUndo();
    expect(await screen.findByText('Back to how it was')).toBeInTheDocument();
    expect(calls).toEqual(['rollback preview', 'revert preview', 'rollback', 'revert preview', 'revert']);
    expect(screen.getByText('1 app').parentElement).toHaveTextContent('1 appRemoved');
    expect(screen.getByText('1 setting')).toBeInTheDocument();
    expect(screen.getByText(/backups\/one/)).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledTimes(1);
    expect(onUndone).toHaveBeenCalledTimes(1);
    expect(lookAgainButton()).toBeNull();
  });

  it('gives a setting the reason that the engine sent as a warning', async () => {
    const more = {
      settings: [{ appId: 'editor', moduleId: 'apps.editor', id: 'fontSize', class: 'exact', status: 'skipped', reason: 'a_code_of_tomorrow' }],
      warnings: [{ code: 'a_code_of_tomorrow', moduleId: 'apps.editor', message: 'The blue lamp of the tool is still warm.' }],
    } as Partial<EndstateRollbackData>;
    await setup({ rollback: (dryRun: boolean) => rollbackOk(dryRun, more) });
    expect((await screen.findByText(/fontSize/)).closest('li')).toHaveTextContent('The blue lamp of the tool is still warm');
    expect(document.body).not.toHaveTextContent('gave no reason');
  });

  it('never reverts another run\'s restore, and says that this run\'s settings stay', async () => {
    const { calls } = await setup({ revertAnswer: dryRun => revert(dryRun, { revertedRestoreRunId: OTHER }) });
    expect(await screen.findByText('Restored settings and files are not part of this undo')).toBeInTheDocument();
    expect(screen.getByText('The latest settings restore is not from this setup, so it is left alone')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Settings that go back', hidden: true })).toBeNull();

    await confirmUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.getByText('Restored settings and files were not undone')).toBeInTheDocument();
    expect(calls).toEqual(['rollback preview', 'revert preview', 'rollback']);
  });

  it('does not call a restore another setup\'s when the preview names no run', async () => {
    const { calls } = await setup({ revertAnswer: dryRun => revert(dryRun, { revertedRestoreRunId: null }) });
    expect(await screen.findByText('Endstate does not tie the settings left to undo to this setup, so they are left alone')).toBeInTheDocument();
    await confirmUndo();
    expect(calls).not.toContain('revert');
  });

  it('says nothing of another run\'s restore when this run restored nothing', async () => {
    const { calls } = await setup({ restored: false, revertAnswer: dryRun => revert(dryRun, { revertedRestoreRunId: OTHER }) });
    await confirmUndo();
    expect(await screen.findByText('Back to how it was')).toBeInTheDocument();
    expect(screen.queryByText(/Restored settings/)).toBeNull();
    expect(calls).toEqual(['rollback preview', 'revert preview', 'rollback']);
  });

  it('does not revert when the latest restore changed between the preview and the undo', async () => {
    let previews = 0;
    const { calls } = await setup({
      revertAnswer: dryRun => revert(dryRun, dryRun && ++previews > 1 ? { revertedRestoreRunId: OTHER } : {}),
    });
    await confirmUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(gone()).toContain('Editor');
    expect(screen.getByText('Restored settings and files were not undone')).toBeInTheDocument();
    expect(calls).not.toContain('revert');
  });

  it('undoes a run that only restored files with revert alone', async () => {
    const { calls, onUndone } = await setup({ actions: present, rollback: rollbackNoRun });
    expect(await screen.findByRole('heading', { name: 'Undo this setup?' })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    await confirmUndo();
    expect(await screen.findByText('Back to how it was')).toBeInTheDocument();
    expect(calls).toEqual(['rollback preview', 'revert preview', 'revert preview', 'revert']);
    expect(onUndone).toHaveBeenCalledTimes(1);
  });

  it('shows the refusal, not "nothing", when a run that installed apps has no package run left to undo', async () => {
    await setup({ rollback: rollbackNoRun, restored: false, revertAnswer: nothingToRevert });
    expect(await screen.findByText('Endstate can’t undo this now')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('There is no outstanding apply run');
  });

  it('says there is nothing to undo when neither command has anything of this run', async () => {
    await setup({ actions: present, rollback: rollbackNoRun, restored: false, revertAnswer: nothingToRevert });
    expect(await screen.findByText('Nothing to undo')).toBeInTheDocument();
    expect(confirmButton()).toBeNull();
  });

  it('still reverts the files when the rollback fails, says which part is left, and retries only that part', async () => {
    const { calls, onUndone } = await setup({
      rollback: dryRun => dryRun ? rollbackOk(true)
        : envelope('rollback', { dryRun: false }, { code: 'ROLLBACK_FAILED', message: 'Editor is running. Close it, then undo again.' }),
    });
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Editor is running. Close it, then undo again.');
    expect(screen.getByText('The undo of apps and app preferences did not finish')).toBeInTheDocument();
    expect(screen.getByText('1 setting')).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledTimes(1);

    calls.length = 0;
    await lookAgain();
    expect(await screen.findByRole('heading', { name: 'Undo this setup?' })).toBeVisible();
    expect(calls).toEqual(['rollback preview']);
  });

  it('keeps the rolled back apps when the revert is refused, says why, and retries only the revert', async () => {
    const { calls, onUndone } = await setup({
      revertAnswer: dryRun => dryRun ? revert(true) : envelope('revert', undefined, {
        code: 'RESTORE_FAILED', message: 'refused', detail: { reason: 'target_changed_since_restore' },
      }),
    });
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(gone()).toContain('Editor');
    expect(screen.getByText('The undo of the restored settings and files did not finish')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('refused');
    expect(screen.getByText('A settings file was edited after Endstate restored it')).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledTimes(1);

    calls.length = 0;
    await lookAgain();
    expect(await screen.findByRole('heading', { name: 'Undo this setup?' })).toBeVisible();
    expect(calls).toEqual(['revert preview']);
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledTimes(2);
  });

  it('does not say that files stay while its preview offers to put them back', async () => {
    let refuses = true;
    await setup({
      revertAnswer: dryRun => dryRun || !refuses ? revert(dryRun) : envelope('revert', undefined, { code: 'RESTORE_FAILED', message: 'refused' }),
    });
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    refuses = false;
    await lookAgain();
    expect(await screen.findByText('/home/example/.config/editorrc')).toBeInTheDocument();
    expect(screen.getByText('1 app').parentElement).toHaveTextContent('1 appRemoved');
    expect(screen.queryByText(/stay as they are/)).toBeNull();
    await confirmUndo();
    expect(await screen.findByText('Back to how it was')).toBeInTheDocument();
  });

  it.each<[string, string, Answer]>([
    ['fails', 'Undo ran into a problem', (dryRun) => dryRun ? revert(true) : envelope('revert', undefined, { code: 'RESTORE_FAILED', message: 'refused' })],
    ['finds only settings that changed since', 'Nothing was undone', (dryRun) => dryRun ? revert(true)
      : revert(false, { revertCount: 0, keptCount: 1, backupLocation: null, results: [item('kept')] })],
  ])('claims no undone app when the rollback only closed the run, and the revert %s', async (_revert, verdict, revertAnswer) => {
    await setup({ rollback: dryRun => rollbackOk(dryRun, { removedRefs: [], ...(!dryRun && { newGeneration: 9 }) }), revertAnswer });
    await confirmUndo();
    expect(await screen.findByText(verdict)).toBeInTheDocument();
    expect(screen.queryByText(/^Removed|^Put back/)).toBeNull();
  });

  it.each([
    ['the interrupted restore', undefined, true],
    ['a preference of the setup', 'apps.editor', false],
  ])('takes a kept setting for the end of an interrupted restore only when no module owns it (%s)', async (_owner, moduleId, finished) => {
    await setup({
      rollback: dryRun => dryRun ? rollbackOk(true) : envelope('rollback', {
        dryRun: false, partial: true, removedRefs: [], warnings: [{ code: 'setting_conflict', moduleId, message: 'wrap changed after the restore, so it stays as it is.' }],
      }, { code: 'ROLLBACK_FAILED', message: 'The undo stopped.' }),
      revertAnswer: () => envelope('revert', undefined, { code: 'RESTORE_FAILED', message: 'A restore was interrupted.', detail: { reason: 'recovery_required' } }),
    });
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(screen.queryAllByText(/^Try again to see what is left of them$/)).toHaveLength(finished ? 1 : 0);
  });

  it('says that the settings that changed since are not among the undone ones', async () => {
    await setup({ revertAnswer: dryRun => revert(dryRun, { keptCount: 1, results: [item(dryRun ? 'dry-run' : 'reverted'), item('kept', { targetPath: '/home/example/panel' })] }) });
    await confirmUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.getByText('1 setting')).toBeInTheDocument();
    expect(screen.getByText('1 setting stays as it is')).toBeInTheDocument();
  });

  it.each([
    ['the call fails', () => { throw new Error('Endstate stopped responding.'); }],
    ['the answer holds no result', () => ({ success: false, error: { kind: 'timeout', message: 'Endstate stopped responding.' }, stdout: '', stderr: '' }) as never],
  ])('does not claim that the files stayed when %s', async (_label, live) => {
    await setup({ revertAnswer: dryRun => dryRun ? revert(true) : live() });
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(screen.getByText('Endstate did not report what happened to the restored settings and files')).toBeInTheDocument();
    expect(screen.getByText('Endstate stopped responding')).toBeInTheDocument();
    expect(screen.queryByText('Restored settings and files were not undone')).toBeNull();
  });

  it('claims no change when the revert fails and only says where it copied the files to', async () => {
    await setup({
      actions: present, rollback: rollbackNoRun,
      revertAnswer: dryRun => dryRun ? revert(true) : envelope('revert', undefined, {
        code: 'RESTORE_FAILED', message: 'The engine could not finish.', detail: { backupLocation: '/home/example/backups/two' },
      }),
    });
    await confirmUndo();
    expect(await screen.findByText(/The engine could not finish/)).toBeInTheDocument();
    const card = document.body;
    expect(card).not.toHaveTextContent(/partially|partly|not fully|replaced|put back|Nothing was undone/i);
    expect(screen.getByText('Undo ran into a problem')).toBeInTheDocument();
    expect(card).toHaveTextContent('/home/example/backups/two');
  });

  it('does not claim that the apps stayed when the rollback returns no result', async () => {
    await setup({ rollback: dryRun => { if (dryRun) return rollbackOk(true); throw new Error('Endstate stopped responding.'); } });
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(screen.getByText('Endstate did not report what happened to apps and app preferences')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Endstate stopped responding');
  });

  it('shows what an answer without its lists still says', async () => {
    const none = null as never;
    await setup({
      rollback: dryRun => rollbackOk(dryRun, { removedPackages: none }),
      revertAnswer: dryRun => dryRun ? revert(true) : revert(false, { results: none, keptCount: 1 }),
    });
    await confirmUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(gone()).toContain('Editor');
    expect(screen.getByText('1 setting')).toBeInTheDocument();
    expect(screen.getByText('1 setting stays as it is')).toBeInTheDocument();
  });

  it('sends the person to the undo that tries to finish an interrupted restore', async () => {
    await setup({
      revertAnswer: () => envelope('revert', undefined, {
        code: 'RESTORE_FAILED', message: 'refused', detail: { reason: 'recovery_required' },
      }),
    });
    expect(await screen.findByText('refused Undo changes, on the page with your saves, tries to finish it first')).toBeInTheDocument();
  });

  it('names the settings that have to wait and does not call the undo complete', async () => {
    const waiting = item('pending', { reason: 'This setting needs its desktop.', remediation: 'Sign in to that desktop, then undo again.' });
    await setup({
      revertAnswer: dryRun => revert(dryRun, {
        pendingCount: 1,
        results: [item(dryRun ? 'dry-run' : 'reverted'), waiting],
      }),
    });
    await confirmUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.getByText('1 setting has to wait')).toBeInTheDocument();
    expect(screen.getByText('“editorrc”: This setting needs its desktop. Sign in to that desktop, then undo again.')).toBeInTheDocument();
  });

  it('says why the files cannot be undone when the revert cannot be previewed', async () => {
    await setup({ revertAnswer: () => { throw new Error('This engine cannot preview undo. Update Endstate.'); } });
    expect(await screen.findByText('Restored settings and files are not part of this undo')).toBeInTheDocument();
    expect(screen.getByText('This engine cannot preview undo. Update Endstate.')).toBeInTheDocument();
    expect(confirmButton()).toBeInTheDocument();
  });
});

it('shows the icon that the save has, because a run gives none', async () => {
  const icon = 'data:image/png;base64,iVBORw0KGgo=';
  await openRunUndo({ runId: RUN, onRollback: async (dryRun) => rollbackOk(dryRun), actions: installed as never, icons: new Map([['editor', icon]]) });
  expect(document.querySelector('[data-testid="undo-apps"] img')).toHaveAttribute('src', icon);
});

describe('the pages of an undo', () => {
  const FROM = 'the setup from “old desk (2)”';
  const APPS = ['Clock', 'Editor', 'Viewer'].map((name) => ({ id: name.toLowerCase(), ref: `org.example.${name}`, name, status: 'installed' }));
  const refs = APPS.map(({ ref }) => ref);
  const open = async ({ rollback = (dryRun: boolean) => rollbackOk(dryRun, { removedRefs: refs }), revertAnswer = revert as Answer, actions = APPS, onHistory = vi.fn() } = {}) => {
    const onRollback = vi.fn(async (dryRun: boolean) => rollback(dryRun) as never);
    await openRunUndo({
      setup: FROM, ranAt: 'Today, 21:41', runId: RUN, restored: true, onRollback, onRevert: async (dryRun: boolean) => revertAnswer(dryRun) as never, actions: actions as never, onHistory,
    });
    return { onRollback, onHistory };
  };

  it('undo: says which setup, what leaves, what goes back, and what is not touched', async () => {
    await open();
    expect(await screen.findByRole('heading', { name: `Undo ${FROM}?` })).toBeVisible();
    expect(screen.getByText('Its apps leave, and settings go back')).toBeVisible();
    expect(leaving()).toEqual(['Clock', 'Editor', 'Viewer']);
    expect(screen.getByText('3 apps').parentElement).toHaveTextContent('Added by this setup. They leave');
    expect(screen.getByText('1 setting').parentElement).toHaveTextContent('Goes back to how it was before the setup. What you changed since is then only in a backup');
    expect(screen.getByText('Your other apps').parentElement).toHaveTextContent('Stay on this computer');
    expect(screen.getByText('Your documents and photos').parentElement).toHaveTextContent('Not touched');
    expect(screen.getByText('/home/example/.config/editorrc')).not.toBeVisible();
    await userEvent.click(screen.getByText('Show the files'));
    expect(screen.getByText('/home/example/.config/editorrc')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Undo this setup' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeVisible();
  });

  it('undo: names the tools that leave, and what each other one waits for', async () => {
    const tool = (name: string, status: string, reason?: string) => ({ kind: 'npm', name, version: '1.0.0', status, reason });
    await open({ rollback: (dryRun) => rollbackOk(dryRun, { removedRefs: refs, additions: [tool('example-a', 'planned'), tool('example-b', 'planned'), tool('example-c', 'left', 'another_version')] } as never) });
    expect((await screen.findByText('2 tools')).parentElement).toHaveTextContent('Added by this setup. They leave: example-a and example-b');
    expect(screen.getByText(/example-c/).closest('li, div')).toHaveTextContent(/version/);
  });

  it('undo: says why when every tool has another version now', async () => {
    const rollback = (dryRun: boolean) => rollbackOk(dryRun, { removedRefs: [], additions: [{ kind: 'npm', name: 'example-c', status: 'left', reason: 'another_version' }] } as never);
    await open({ rollback, revertAnswer: () => { throw new Error('This engine cannot preview undo.'); } });
    expect(await screen.findByText(/example-c/)).toBeVisible();
    expect(document.body).not.toHaveTextContent('names nothing to undo here');
  });

  it('undo: says nothing of the documents when one of them goes back', async () => {
    await open({ revertAnswer: (dryRun) => revert(dryRun, { results: [item('dry-run', { targetPath: 'C:\\Users\\example\\Documents\\Example\\profile.ini' })] }) });
    await screen.findByRole('button', { name: 'Undo this setup' });
    expect(screen.queryByText('Your documents and photos')).toBeNull();
  });

  it('undo: says that the apps stay when only settings go back', async () => {
    await open({ rollback: rollbackNoRun, actions: present });
    expect(await screen.findByRole('button', { name: 'Undo the settings' })).toBeVisible();
    expect(screen.getByText('Your apps').parentElement).toHaveTextContent('Stay on this computer');
  });

  it.each([['darwin', 'brew', true], ['darwin', 'nix', false], ['linux', 'nix', false]] as const)('undo: says on %s who asks for a password before an app of %s leaves: %s', async (hostOs, driver, says) => {
    await openRunUndo({ runId: RUN, hostOs, onRollback: async (dryRun) => rollbackOk(dryRun), actions: installed.map((action) => ({ ...action, driver })) as never });
    const line = screen.queryByText('Homebrew may ask for the password of this Mac');
    expect(!!line).toBe(says);
    if (line) expect(line).toHaveTextContent('Endstate does not see it. Without it, parts of an app can stay, and the app may not open any more');
  });

  it('undoing: shows the apps and the work, without a count or a way out', async () => {
    await open({ rollback: (dryRun) => (dryRun ? rollbackOk(true, { removedRefs: refs }) : new Promise(() => {}) as never) });
    await confirmUndo();
    expect(await screen.findByRole('heading', { name: 'Going back' })).toBeVisible();
    expect(leaving()).toEqual(['Clock', 'Editor', 'Viewer']);
    expect(screen.getByRole('status')).toHaveTextContent(/Undoing .*Apps leave, and settings go back/);
    expect(document.body).not.toHaveTextContent(/ of 3/);
    expect(screen.queryByRole('button', { name: /Pause|Cancel|Done|Show the/ })).toBeNull();
  });

  it('undone: says what is gone and what is back, and leads to the history', async () => {
    const { onHistory } = await open();
    await confirmUndo();
    expect(await screen.findByRole('heading', { name: 'Back to how it was' })).toBeVisible();
    expect(screen.getByText('As it was before today, 21:41')).toBeVisible();
    expect(gone()).toEqual(['Clock', 'Editor', 'Viewer']);
    expect(screen.getByText('3 apps').parentElement).toHaveTextContent('Removed');
    expect(screen.getByText('1 setting').parentElement).toHaveTextContent('Put back');
    expect(document.body).not.toHaveTextContent('Checked');
    await userEvent.click(screen.getByRole('button', { name: 'See it in History' }));
    expect(onHistory).toHaveBeenCalledTimes(1);
  });

  it('undo-part: shows the app that is still here, why, and tries the undo again', async () => {
    const stuck = (dryRun: boolean) => (dryRun ? rollbackOk(true, { removedRefs: refs })
      : rollbackOk(false, { partial: true, removedRefs: ['org.example.Clock', 'org.example.Viewer'], failedRefs: ['org.example.Editor'], newGeneration: 9 }));
    const { onRollback } = await open({ rollback: stuck });
    await confirmUndo();
    expect(await screen.findByRole('heading', { name: 'Partly undone' })).toBeVisible();
    expect(screen.getByText('1 app is still here')).toBeVisible();
    expect(gone()).toEqual(['Clock', 'Viewer']);
    expect(leaving()).toEqual(['Editor, still here']);
    const row = screen.getByRole('listitem');
    expect(row).toHaveTextContent('EditorIt could not be removed');
    expect(screen.getAllByRole('button', { name: 'Try again' })).toEqual([within(row).getByRole('button')]);
    // It says once more what it would remove, and removes nothing before the yes.
    await userEvent.click(within(row).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Undo this setup' })).toBeVisible();
    expect(onRollback.mock.calls.map(([dryRun]) => dryRun)).toEqual([true, false, true]);
  });

  it('undo-part: has one button for the whole undo when more than an app is left', async () => {
    await open({ rollback: (dryRun) => (dryRun ? rollbackOk(true, { removedRefs: refs }) : rollbackOk(false, { partial: true, removedRefs: ['org.example.Clock'], failedRefs: ['org.example.Editor', 'org.example.Viewer'], newGeneration: 9 })) });
    await confirmUndo();
    expect(await screen.findByText('2 apps are still here')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
  });
});
