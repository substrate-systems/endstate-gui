import { describe, it, expect, vi } from 'vitest';
import { confirmButton, confirmUndo, lookAgainButton, openRunUndo } from '../../../test/setup-run';
import { cleanup, screen, waitFor } from '../../../test/test-utils';
import type { EndstateRollbackData } from '../../../types';
import { gone, leaving } from '../../../test/undo-page';

function rollbackResult(success: boolean, data?: Partial<EndstateRollbackData>, message?: string) {
  return {
    success,
    envelope: {
      schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'run', timestampUtc: '2026-12-17T00:00:00Z',
      success,
      data: data ? { dryRun: true, ...data } : undefined,
      error: message ? { code: 'ROLLBACK_FAILED', message } : undefined,
    },
  } as never;
}

const openPreview = (onRollback: (dryRun: boolean) => Promise<never>, homeManager?: boolean) => openRunUndo({ onRollback, homeManager });

describe('the undo of a setup', () => {
  it('says a preview that cannot run is unavailable, not a failed undo', async () => {
    await openPreview(async () => rollbackResult(false, undefined, 'Only the newest outstanding apply run can be undone.'));
    expect(await screen.findByText('Endstate can’t undo this now')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Only the newest outstanding apply run can be undone');
    expect(confirmButton()).toBeNull();
  });

  it('says the packages return to their state before the setup, not a generation name, and claims no removal it cannot name', async () => {
    // "empty" is the engine's native generation name for the state before the first package.
    await openPreview(async () => rollbackResult(true, { toNative: 'empty' }));
    expect(await screen.findByText('Packages return to their state before this setup')).toBeInTheDocument();
    expect(screen.queryByText(/generation/i)).toBeNull();
    expect(screen.queryByText(/^To remove/)).toBeNull();
    expect(screen.queryByText(/does not name/)).toBeNull();
    expect(confirmButton()).toBeEnabled();
  });

  it('says the packages returned after a confirmed undo, with no new generation number', async () => {
    await openPreview(async dryRun => rollbackResult(true, { dryRun, toNative: dryRun ? 'empty' : '2', removedRefs: ['ripgrep'], removedPackages: [{ ref: 'ripgrep' }] }));
    await confirmUndo();
    expect(await screen.findByText('Packages returned to their state before this setup')).toBeInTheDocument();
    expect(gone()).toContain('ripgrep');
    expect(screen.queryByText(/generation/i)).toBeNull();
  });

  it('shows a package\'s ref, never its manifest id, when the run names no app for it', async () => {
    const onRollback = async () => rollbackResult(true, {
      toNative: 'previous',
      removedRefs: ['org.example.Editor'],
      removedPackages: [{ id: 'editor', ref: 'org.example.Editor' }],
    });
    await openRunUndo({ onRollback });
    await waitFor(() => expect(leaving()).toContain('org.example.Editor'));
    expect(leaving()).not.toContain('editor');
  });

  it('names the packages a generation switch removes by app', async () => {
    const actions = [{ id: 'codium', ref: 'com.vscodium.codium', name: 'VSCodium', status: 'to_install' }];
    const onRollback = async () => rollbackResult(true, {
      toNative: 'previous',
      removedRefs: ['nixpkgs#vscodium', 'nixpkgs#ripgrep'],
      removedPackages: [{ id: 'codium', ref: 'nixpkgs#vscodium' }, { ref: 'nixpkgs#ripgrep' }],
    });
    await openRunUndo({ onRollback, actions: actions as never });
    expect(leaving()).toEqual(['VSCodium', 'nixpkgs#ripgrep']);
    expect(confirmButton()).toBeEnabled();
  });

  it('does not repeat the apply note about the user bin folder on the undo card', async () => {
    await openPreview(async dryRun => rollbackResult(true, {
      dryRun,
      removedRefs: ['org.example.Editor'],
      warnings: [
        { code: 'user_bin_not_on_path', message: 'Add ~/.local/bin to PATH to use the managed commands.' },
        { code: 'packages_kept', message: "This run's apps stay installed with the kept preferences." },
      ],
    }));
    expect(await screen.findByText(/^The apps of this run stay, /)).toBeInTheDocument();
    expect(screen.queryByText(/~\/\.local\/bin/)).toBeNull();
    await confirmUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.queryByText(/~\/\.local\/bin/)).toBeNull();
  });

  it('says that nothing was undone when the only preference was kept, and names the kept row', async () => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
      : rollbackResult(true, {
        dryRun: false,
        settings: [{ appId: 'editor', moduleId: 'apps.editor', id: 'wrap', class: 'exact', status: 'kept', reason: 'setting_conflict' }],
        warnings: [{ code: 'packages_kept', message: "This run's apps stay installed with the kept preferences." }],
      } as never));
    await confirmUndo();
    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.getByText(/Kept/)).toBeInTheDocument();
    expect(screen.getByText(/^The apps of this run stay, /)).toBeInTheDocument();
  });
});

describe('the undo of a setup, preview that changes nothing', () => {
  const waits = { appId: 'editor', moduleId: 'apps.editor', id: 'wrap', class: 'exact', status: 'skipped', reason: 'app_running' };
  const message = 'Close Editor. Then run the command again.';
  const warnings = [{ code: 'app_running', moduleId: 'apps.editor', message }];

  it('offers no undo while every preference has to wait, and says what to do', async () => {
    await openPreview(async () => rollbackResult(true, { settings: [waits], warnings }));
    expect(await screen.findByText('Endstate can’t undo this now')).toBeInTheDocument();
    expect(screen.getAllByText(/“Editor” is open, so its settings stay as they are\. Close it, then try again/).length).toBeGreaterThan(0);
    expect(confirmButton()).toBeNull();
    expect(lookAgainButton()).toBeEnabled();
  });

  it('still offers the apps beside a preference that has to wait', async () => {
    await openPreview(async () => rollbackResult(true, { removedRefs: ['org.example.Viewer'], settings: [waits], warnings }));
    await waitFor(() => expect(leaving()).toContain('org.example.Viewer'));
    expect(confirmButton()).toBeEnabled();
  });

  it('says why it offers an undo that names nothing', async () => {
    await openPreview(async () => rollbackResult(true, {}));
    expect(await screen.findByText(/^Endstate names nothing to undo here\. This undo marks the setup as undone/)).toBeInTheDocument();
    expect(confirmButton()).toBeEnabled();
  });
});

describe('the undo of a setup, verdict of a confirmed undo', () => {
  const removing = async (dryRun: boolean) => rollbackResult(true, { dryRun, removedRefs: ['org.example.Editor'] });
  const keeping = (...others: string[]) => async (dryRun: boolean) => dryRun
    ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
    : rollbackResult(true, {
      dryRun: false,
      settings: ['kept', ...others].map((status, index) => ({ appId: 'editor', moduleId: 'apps.editor', id: `wrap${index}`, class: 'exact', status })),
    } as never);

  const HOME_MANAGER = 'Files that Home Manager placed stay as they are';

  it.each([true, false])('says that the files of Home Manager stay only of a run that activated it (%s)', async (homeManager) => {
    await openPreview(removing, homeManager);
    expect(screen.queryAllByText('This undo does not bring back what Home Manager replaced')).toHaveLength(homeManager ? 1 : 0);
    expect(screen.queryByText(HOME_MANAGER)).toBeNull();
    await confirmUndo();
    expect(await screen.findByText(homeManager ? 'Partly undone' : 'The apps are back to how they were')).toBeInTheDocument();
    expect(screen.queryAllByText(HOME_MANAGER)).toHaveLength(homeManager ? 1 : 0);
    expect(screen.queryByText(/does not bring back/)).toBeNull();
  });

  it('calls an undo that kept a preference partial only when it undid another', async () => {
    await openPreview(keeping('reverted'));
    await confirmUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    cleanup();
    await openPreview(keeping(), true);
    await confirmUndo();
    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.queryByText(HOME_MANAGER)).toBeNull();
    // The engine closed the run, so there is no other try.
    expect(lookAgainButton()).toBeNull();
  });
});

describe('the undo of a setup, undo retry', () => {
  it.each([
    ['Partly undone', ['org.example.Viewer']],
    // "partial" says that something is left; without a removal, nothing was undone.
    ['Nothing was undone', undefined],
  ])('offers a new preview after an undo that could not remove every app (%s)', async (verdict, removedRefs) => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor', 'org.example.Viewer'] })
      : rollbackResult(true, { dryRun: false, partial: true, removedRefs, failedRefs: ['org.example.Editor'] }));
    await confirmUndo();
    expect(await screen.findByText(verdict)).toBeInTheDocument();
    expect(lookAgainButton()).toBeEnabled();
  });

  it('hides the preview once an undo completed', async () => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
      : rollbackResult(true, { dryRun: false, removedRefs: ['org.example.Editor'] }));
    await confirmUndo();
    expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
    expect(lookAgainButton()).toBeNull();
  });
});

describe('the undo of a setup, undone run', () => {
  const actions = [{ id: 'VSCodium', ref: 'com.vscodium.codium', driver: 'flatpak', name: 'VSCodium', status: 'to_install' }];

  it('names packages by app, and tells the screen that the run is undone', async () => {
    const onUndone = vi.fn();
    const onRollback = async (dryRun: boolean) => rollbackResult(true, { dryRun, removedRefs: ['com.vscodium.codium', 'org.example.Unknown'] });
    await openRunUndo({ onRollback, onUndone, actions: actions as never });
    await waitFor(() => expect(leaving()).toContain('VSCodium'));
    expect(leaving()).toContain('org.example.Unknown');
    expect(onUndone).not.toHaveBeenCalled();
    await confirmUndo();
    await waitFor(() => expect(gone()).toContain('VSCodium'));
    expect(onUndone).toHaveBeenCalledTimes(1);
  });

  it.each([[['org.example.Editor'], 'Partly undone', 1], [[], 'Nothing was undone', 0]] as const)('tells the screen only of an undo that took something back (%j)', async (removedRefs, title, calls) => {
    const onUndone = vi.fn();
    const onRollback = async (dryRun: boolean) => rollbackResult(true, dryRun ? {} : { dryRun: false, partial: true, removedRefs: [...removedRefs] });
    await openRunUndo({ onRollback, onUndone });
    await confirmUndo();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledTimes(calls);
  });

  it.each([true, false])('shows why an app stayed and closes the confirmed undo (name known: %s)', async (named) => {
    const onUndone = vi.fn();
    const message = 'Endstate leaves org.example.Editor. It cannot see when this copy came onto the computer, so it can be one that you installed yourself.';
    const onRollback = async (dryRun: boolean) => rollbackResult(true, {
      dryRun, toNative: 'previous', removedRefs: ['org.example.Viewer'],
      warnings: [{ code: 'package_left', driver: 'flatpak', ref: 'org.example.Editor', message }],
    });
    const actions = named ? [{ id: 'editor', name: 'Editor', ref: 'org.example.Editor', status: 'installed' }] : undefined;
    await openRunUndo({ onRollback, onUndone, actions });
    const explanation = named ? message.replace('org.example.Editor', '“Editor”') : message;
    expect(await screen.findByText('The other packages return to their state before this setup')).toBeVisible();
    expect(screen.getAllByText(explanation)).toHaveLength(1);
    await confirmUndo();
    expect(await screen.findByRole('heading', { name: 'Partly undone' })).toBeVisible();
    expect(screen.getAllByText(explanation)).toHaveLength(1);
    expect(lookAgainButton()).toBeNull();
    expect(onUndone).toHaveBeenCalledOnce();
  });
});

describe('the undo of a setup, after a rollback that failed', () => {
  const live = (code: string, message: string, data: object) => async (dryRun: boolean) => (dryRun ? rollbackResult(true, { toNative: 'previous' })
    : { success: false, envelope: { schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'r', timestampUtc: '2026-12-20T00:00:00Z', success: false, data: { dryRun: false, partial: true, toNative: 'previous', ...data }, error: { code, message } } } as never);

  // With app preferences the engine returns its data beside every error code.
  it.each(['ROLLBACK_FAILED', 'GENERATION_NOT_FOUND', 'INTERNAL_ERROR'])('does not count the package state that the undo never went back to (%s)', async (code) => {
    await openPreview(live(code, 'The package profile could not be switched.', {}));
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(screen.queryByText(/Packages returned/)).toBeNull();
  });

  it.each([
    ['ROLLBACK_FAILED', 'Some packages could not be removed.', { newGeneration: 9, failedRefs: ['org.example.Viewer'] }],
    ['PROVENANCE_WRITE_FAILED', 'State committed, but provisioning provenance could not be saved.', {}],
  ])('says that a part is undone when the answer proves it (%s)', async (code, message, data) => {
    await openPreview(live(code, message, data));
    await confirmUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(screen.getByText(/ackages returned to their state before this setup$/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(message.replace(/\.$/, ''));
  });

  it.each([
    ['one', (reasons: string[]) => reasons[0]],
    ['every', (reasons: string[]) => reasons.join(' ')],
  ])('shows each reason why preferences wait once, when the error has %s of them', async (_count, message) => {
    const reasons = ['Editor is running. Close it, then undo again.', 'theme of Viewer is not undone. An earlier restore was interrupted.'];
    await openPreview(live('ROLLBACK_FAILED', message(reasons), {
      toNative: undefined, warnings: [{ code: 'app_running', message: reasons[0] }, { code: 'recovery_required', message: reasons[1] }],
    }));
    await confirmUndo();
    await screen.findByText('Undo ran into a problem');
    const said = document.body.textContent!;
    reasons.forEach((reason) => expect(said.split(reason)).toHaveLength(2));
  });
});

describe('the undo of a setup, with an engine that names only what a failed rollback did', () => {
  const message = 'Cannot undo wrap of Editor in /home/example/.config/editor.json: permission denied. Check that Endstate can read and write that file, then undo again.';
  const setting = (id: string, status: string, reason?: string) => ({ appId: 'editor', moduleId: 'apps.editor', id, class: 'exact', status, reason });
  const failing = (settings: object[]) => async (dryRun: boolean) => (dryRun ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
    : rollbackResult(false, { dryRun: false, partial: true, removedRefs: [], settings, warnings: [{ code: 'setting_write_failed', moduleId: 'apps.editor', message }] } as never, message));

  it.each([
    ['another went back', [setting('wrap', 'failed', 'setting_write_failed'), setting('ruler', 'reverted')], 'Undo ran into a problem'],
    ['no other went back', [setting('wrap', 'failed', 'setting_write_failed')], 'Undo ran into a problem'],
  ])('names a preference that could not be put back, in the words of an undo, and tries again (%s)', async (_other, settings, verdict) => {
    await openPreview(failing(settings));
    await confirmUndo();
    expect(await screen.findByText(verdict)).toBeInTheDocument();
    const said = document.body.textContent!;
    expect(said.split(message)).toHaveLength(2);
    expect(said).toContain('Endstate could not put this setting back.');
    expect(said).not.toMatch(/apply or verify|Removed ·/);
    expect(lookAgainButton()).toBeEnabled();
  });

  it('calls an undo partial when the uninstaller went away after the first package', async () => {
    await openPreview(async (dryRun) => rollbackResult(true, dryRun ? { removedRefs: ['org.example.Editor', 'org.example.Viewer'] }
      : { dryRun: false, partial: true, removedRefs: ['org.example.Editor'], failedRefs: ['org.example.Viewer'], newGeneration: 9 }));
    await confirmUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('org.example.ViewerIt could not be removed');
    expect(lookAgainButton()).toBeEnabled();
  });
});
