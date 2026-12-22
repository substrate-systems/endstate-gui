import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, renderWithProviders, screen } from '../../../test/test-utils';
import { SetupRunControls } from './setup-run-controls';
import type { SetupRecord } from '../../../lib/setup-record';
import type { EndstateRollbackData } from '../../../types';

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

/** What the app knows of a setup that restored no file, of one whose files Home Manager activated, and of one before a restart. */
const RECORDS: Record<string, SetupRecord | undefined> = {
  'apps alone': { restoreItems: [] }, 'files, too': { restoreItems: [], homeManager: { activated: true } }, 'not known': undefined,
};

async function openPreview(onRollback: (dryRun: boolean) => Promise<never>, record?: SetupRecord) {
  renderWithProviders(<SetupRunControls onRollback={onRollback} record={record} />);
  await userEvent.click(screen.getByRole('button', { name: 'Preview undo' }));
}

describe('SetupRunControls undo', () => {
  it('says a preview that cannot run is unavailable, not a failed undo', async () => {
    await openPreview(async () => rollbackResult(false, undefined, 'Only the newest outstanding apply run can be undone.'));
    expect(await screen.findByText('Undo preview unavailable')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Only the newest outstanding apply run can be undone.');
    expect(screen.queryByRole('button', { name: 'Confirm undo' })).toBeNull();
  });

  it('says the packages return to their state before the setup, not a generation name, and claims no removal it cannot name', async () => {
    // "empty" is the engine's native generation name for the state before the first package.
    await openPreview(async () => rollbackResult(true, { toNative: 'empty' }));
    expect(await screen.findByText('Packages return to their state before this setup')).toBeInTheDocument();
    expect(screen.queryByText(/generation/i)).toBeNull();
    expect(screen.queryByText(/^To remove/)).toBeNull();
    expect(screen.queryByText(/does not name/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirm undo' })).toBeInTheDocument();
  });

  it('says the packages returned after a confirmed undo, with no new generation number', async () => {
    await openPreview(async dryRun => rollbackResult(true, { dryRun, toNative: dryRun ? 'empty' : '2', removedRefs: ['ripgrep'], removedPackages: [{ ref: 'ripgrep' }] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Packages returned to their state before this setup')).toBeInTheDocument();
    expect(screen.getByText('Removed · ripgrep')).toBeInTheDocument();
    expect(screen.queryByText(/generation/i)).toBeNull();
  });

  it('shows a package\'s ref, never its manifest id, when the run names no app for it', async () => {
    const onRollback = async () => rollbackResult(true, {
      toNative: 'previous',
      removedRefs: ['org.example.Editor'],
      removedPackages: [{ id: 'editor', ref: 'org.example.Editor' }],
    });
    renderWithProviders(<SetupRunControls onRollback={onRollback} />);
    await userEvent.click(screen.getByRole('button', { name: 'Preview undo' }));
    expect(await screen.findByText('To remove · org.example.Editor')).toBeInTheDocument();
    expect(screen.queryByText('To remove · editor')).toBeNull();
  });

  it('names the packages a generation switch removes by app', async () => {
    const actions = [{ id: 'codium', ref: 'com.vscodium.codium', name: 'VSCodium', status: 'to_install' }];
    const onRollback = async () => rollbackResult(true, {
      toNative: 'previous',
      removedRefs: ['nixpkgs#vscodium', 'nixpkgs#ripgrep'],
      removedPackages: [{ id: 'codium', ref: 'nixpkgs#vscodium' }, { ref: 'nixpkgs#ripgrep' }],
    });
    renderWithProviders(<SetupRunControls onRollback={onRollback} record={{ actions }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Preview undo' }));
    expect(await screen.findByText('To remove · VSCodium')).toBeInTheDocument();
    expect(screen.getByText('To remove · nixpkgs#ripgrep')).toBeInTheDocument();
    expect(screen.getAllByText(/^To remove/)).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Confirm undo' })).toBeInTheDocument();
  });

  it('does not repeat the apply note about the user bin folder on the undo card', async () => {
    await openPreview(async dryRun => rollbackResult(true, {
      dryRun,
      removedRefs: ['org.example.Editor'],
      warnings: [
        { code: 'user_bin_not_on_path', message: 'Add ~/.local/bin to PATH to use the managed commands.' },
        { code: 'packages_kept', message: "This run's apps stay installed with the kept preferences." },
      ],
    }), RECORDS['apps alone']);
    expect(await screen.findByText(/apps stay installed/)).toBeInTheDocument();
    expect(screen.queryByText(/Add ~\/\.local\/bin to PATH/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(screen.queryByText(/Add ~\/\.local\/bin to PATH/)).toBeNull();
  });

  it('says that nothing was undone when the only preference was kept, and names the kept row', async () => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
      : rollbackResult(true, {
        dryRun: false,
        settings: [{ appId: 'editor', moduleId: 'apps.editor', id: 'wrap', class: 'exact', status: 'kept', reason: 'setting_conflict' }],
        warnings: [{ code: 'packages_kept', message: "This run's apps stay installed with the kept preferences." }],
      } as never));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.getByText(/Kept/)).toBeInTheDocument();
    expect(screen.getByText(/apps stay installed/)).toBeInTheDocument();
  });
});

describe('SetupRunControls preview that changes nothing', () => {
  const waits = { appId: 'editor', moduleId: 'apps.editor', id: 'wrap', class: 'exact', status: 'skipped', reason: 'setting_app_running' };
  const message = 'Close Editor. Then run the command again.';
  const warnings = [{ code: 'setting_app_running', moduleId: 'apps.editor', message }];

  it('offers no undo while every preference has to wait, and says what to do', async () => {
    await openPreview(async () => rollbackResult(true, { settings: [waits], warnings }));
    expect(await screen.findByText('Undo preview unavailable')).toBeInTheDocument();
    expect(screen.getAllByText(new RegExp(message)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Confirm undo' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Preview undo' })).toBeInTheDocument();
  });

  it('still offers the apps beside a preference that has to wait', async () => {
    await openPreview(async () => rollbackResult(true, { removedRefs: ['org.example.Viewer'], settings: [waits], warnings }));
    expect(await screen.findByText('To remove · org.example.Viewer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm undo' })).toBeInTheDocument();
  });

  it('says why it offers an undo that names nothing', async () => {
    await openPreview(async () => rollbackResult(true, {}));
    expect(await screen.findByText(/^Endstate names nothing to undo here\. Confirm undo marks this setup as undone/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm undo' })).toBeInTheDocument();
  });
});

describe('SetupRunControls verdict of a confirmed undo', () => {
  const removing = async (dryRun: boolean) => rollbackResult(true, { dryRun, removedRefs: ['org.example.Editor'] });
  const keeping = (...others: string[]) => async (dryRun: boolean) => dryRun
    ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
    : rollbackResult(true, {
      dryRun: false,
      settings: ['kept', ...others].map((status, index) => ({ appId: 'editor', moduleId: 'apps.editor', id: `wrap${index}`, class: 'exact', status })),
    } as never);

  it.each<[string, string, string | null]>([
    ['apps alone', 'Undone', null],
    ['files, too', 'Partly undone', 'Files that this setup placed stay as they are.'],
    // Nothing in the rollback result is about files, so without a record nothing proves that the setup placed none.
    ['not known', 'Partly undone', 'This app has no record of what the setup changed, so it cannot tell whether everything is back.'],
  ])('with what the run changed being %s, says "%s"', async (changed, verdict, why) => {
    await openPreview(removing, RECORDS[changed]);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText(verdict)).toBeInTheDocument();
    expect(screen.queryAllByText(/that this setup placed|has no record/).map(({ textContent }) => textContent)).toEqual(why ? [why] : []);
  });

  it.each(Object.keys(RECORDS))(
    'calls an undo that kept a preference partial only when it undid another, whatever the run changed (%s)',
    async (changed) => {
      await openPreview(keeping('reverted'), RECORDS[changed]);
      await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
      expect(await screen.findByText('Partly undone')).toBeInTheDocument();
      cleanup();
      await openPreview(keeping(), RECORDS[changed]);
      await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
      expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
      expect(screen.queryByText(/^(Undone|Partly undone)$/)).toBeNull();
      // The engine closed the run, so there is no other try.
      expect(screen.queryByRole('button', { name: 'Preview undo' })).toBeNull();
    },
  );
});

describe('SetupRunControls undo retry', () => {
  it.each([
    ['Partly undone', ['org.example.Viewer']],
    // "partial" says that something is left; without a removal, nothing was undone.
    ['Nothing was undone', undefined],
  ])('offers a new preview after an undo that could not remove every app (%s)', async (verdict, removedRefs) => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor', 'org.example.Viewer'] })
      : rollbackResult(true, { dryRun: false, partial: true, removedRefs, failedRefs: ['org.example.Editor'] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText(verdict)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preview undo' })).toBeInTheDocument();
  });

  it('hides the preview once an undo completed', async () => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
      : rollbackResult(true, { dryRun: false, removedRefs: ['org.example.Editor'] }), RECORDS['apps alone']);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Undone')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview undo' })).toBeNull();
  });
});

describe('SetupRunControls undone run', () => {
  const actions = [{ id: 'VSCodium', ref: 'com.vscodium.codium', driver: 'flatpak', name: 'VSCodium', status: 'to_install' }];

  it('names packages by app, and tells the screen the run is undone instead of offering to verify it', async () => {
    const onUndone = vi.fn();
    const onRollback = async (dryRun: boolean) => rollbackResult(true, { dryRun, removedRefs: ['com.vscodium.codium', 'org.example.Unknown'] });
    renderWithProviders(<SetupRunControls onVerify={vi.fn() as never} onRollback={onRollback} onUndone={onUndone} record={{ actions }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Preview undo' }));
    expect(await screen.findByText('To remove · VSCodium')).toBeInTheDocument();
    expect(screen.getByText('To remove · org.example.Unknown')).toBeInTheDocument();
    expect(onUndone).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Removed · VSCodium')).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Verify setup' })).toBeNull();
  });

  it('does not call a partly kept undo undone', async () => {
    const onUndone = vi.fn();
    const onRollback = async (dryRun: boolean) => rollbackResult(true, dryRun ? {} : { dryRun: false, partial: true, removedRefs: ['org.example.Editor'] });
    renderWithProviders(<SetupRunControls onVerify={vi.fn() as never} onRollback={onRollback} onUndone={onUndone} />);
    await userEvent.click(screen.getByRole('button', { name: 'Preview undo' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(onUndone).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Verify setup' })).toBeInTheDocument();
  });
});

describe('SetupRunControls after a rollback that failed', () => {
  const live = (code: string, message: string, data: object) => async (dryRun: boolean) => (dryRun ? rollbackResult(true, { toNative: 'previous' })
    : { success: false, envelope: { schemaVersion: '1.0', cliVersion: 'test', command: 'rollback', runId: 'r', timestampUtc: '2026-12-20T00:00:00Z', success: false, data: { dryRun: false, partial: true, toNative: 'previous', ...data }, error: { code, message } } } as never);

  // With app preferences the engine returns its data beside every error code.
  it.each(['ROLLBACK_FAILED', 'GENERATION_NOT_FOUND', 'INTERNAL_ERROR'])('does not count the package state that the undo never went back to (%s)', async (code) => {
    await openPreview(live(code, 'The package profile could not be switched.', {}));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Undo did not finish')).toBeInTheDocument();
    expect(screen.queryByText(/Packages returned/)).toBeNull();
  });

  it.each([
    ['ROLLBACK_FAILED', 'Some packages could not be removed.', { newGeneration: 9, failedRefs: ['org.example.Viewer'] }],
    ['PROVENANCE_WRITE_FAILED', 'State committed, but provisioning provenance could not be saved.', {}],
  ])('says that a part is undone when the answer proves it (%s)', async (code, message, data) => {
    await openPreview(live(code, message, data));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
  });

  it.each([
    ['one', (reasons: string[]) => reasons[0]],
    ['every', (reasons: string[]) => reasons.join(' ')],
  ])('shows each reason why preferences wait once, when the error has %s of them', async (_count, message) => {
    const reasons = ['Editor is running. Close it, then undo again.', 'theme of Viewer is not undone. An earlier restore was interrupted.'];
    await openPreview(live('ROLLBACK_FAILED', message(reasons), {
      toNative: undefined, warnings: [{ code: 'setting_app_running', message: reasons[0] }, { code: 'recovery_required', message: reasons[1] }],
    }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    await screen.findByText('Undo did not finish');
    const said = screen.getByRole('region', { name: 'Run actions' }).textContent!;
    reasons.forEach((reason) => expect(said.split(reason)).toHaveLength(2));
  });
});

describe('SetupRunControls with an engine that names only what a failed rollback did', () => {
  const message = 'Cannot undo wrap of Editor in /home/example/.config/editor.json: permission denied. Check that Endstate can read and write that file, then undo again.';
  const setting = (id: string, status: string, reason?: string) => ({ appId: 'editor', moduleId: 'apps.editor', id, class: 'exact', status, reason });
  const failing = (settings: object[]) => async (dryRun: boolean) => (dryRun ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
    : rollbackResult(false, { dryRun: false, partial: true, removedRefs: [], settings, warnings: [{ code: 'setting_write_failed', moduleId: 'apps.editor', message }] } as never, message));

  it.each([
    ['another went back', [setting('wrap', 'failed', 'setting_write_failed'), setting('ruler', 'reverted')], 'Partly undone'],
    ['no other went back', [setting('wrap', 'failed', 'setting_write_failed')], 'Undo did not finish'],
  ])('names a preference that could not be put back, in the words of an undo, and tries again (%s)', async (_other, settings, verdict) => {
    await openPreview(failing(settings));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText(verdict)).toBeInTheDocument();
    const said = screen.getByRole('region', { name: 'Run actions' }).textContent!;
    expect(said.split(message)).toHaveLength(2);
    expect(said).toContain('Endstate could not put this setting back.');
    expect(said).not.toMatch(/apply or verify|Removed ·/);
    expect(screen.getByRole('button', { name: 'Preview undo' })).toBeInTheDocument();
  });

  it('calls an undo partial when the uninstaller went away after the first package', async () => {
    await openPreview(async (dryRun) => rollbackResult(true, dryRun ? { removedRefs: ['org.example.Editor', 'org.example.Viewer'] }
      : { dryRun: false, partial: true, removedRefs: ['org.example.Editor'], failedRefs: ['org.example.Viewer'], newGeneration: 9 }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.getByText('Failed to remove · org.example.Viewer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preview undo' })).toBeInTheDocument();
  });
});

describe('SetupRunControls verify', () => {
  it('headlines a verify that errored as unavailable, not as issues found', async () => {
    const verify = async () => ({
      success: false,
      envelope: { schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-17T00:00:00Z', success: false, error: { code: 'MANIFEST_NOT_FOUND', message: 'No manifest.' } },
    }) as never;
    renderWithProviders(<SetupRunControls onVerify={verify} />);
    await userEvent.click(screen.getByRole('button', { name: 'Verify setup' }));
    expect(await screen.findByText('Verification unavailable')).toBeInTheDocument();
  });

  it('lists what verify did not check instead of calling the whole check incomplete', async () => {
    const verify = async () => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-18T00:00:00Z', success: true,
        data: {
          summary: { total: 3, pass: 1, fail: 0, skipped: 2 },
          results: [
            { type: 'app', id: 'editor', status: 'pass' },
            { type: 'app', id: 'player', name: 'Player', status: 'skipped', reason: 'excluded_by_profile' },
            { type: 'setting', id: 'wrap', name: 'Editor', status: 'skipped', reason: 'restore_disabled' },
          ],
        },
      },
    }) as never;
    renderWithProviders(<SetupRunControls onVerify={verify} />);
    await userEvent.click(screen.getByRole('button', { name: 'Verify setup' }));
    expect(await screen.findByText('Verification complete, 2 not checked')).toBeInTheDocument();
    expect(screen.getByText(/Player · Not checked · You chose to skip this app\./)).toBeInTheDocument();
    expect(screen.getByText(/Settings restoration is off\./)).toBeInTheDocument();
  });

  it('names a verified setting by the app that owns its module in this run', async () => {
    const verify = async () => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-21T00:00:00Z', success: true,
        data: {
          summary: { total: 1, pass: 1, fail: 0, skipped: 0 },
          results: [{ type: 'setting', id: 'editor.fontSize', name: 'apps.vscodium', status: 'pass' }],
        },
      },
    }) as never;
    const settings = [{ appId: 'vscodium-1', moduleId: 'apps.vscodium', id: 'editor.fontSize', class: 'exact', status: 'applied' }];
    renderWithProviders(<SetupRunControls onVerify={verify} record={{ settings, actions: [{ id: 'vscodium-1', name: 'VSCodium', status: 'installed' }] }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Verify setup' }));
    expect(await screen.findByText('VSCodium · editor.fontSize')).toBeInTheDocument();
    expect(screen.queryByText(/apps\.vscodium/)).toBeNull();
  });

  it('counts the apps the check passed on one line and names the ones that need attention', async () => {
    const passed = Array.from({ length: 40 }, (_, index) => ({ type: 'app', id: `app${index}`, name: `App ${index}`, status: 'pass' }));
    const verify = async () => ({
      success: false,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: false,
        data: {
          summary: { total: 43, pass: 41, fail: 1, skipped: 1 },
          results: [
            ...passed,
            { type: 'app', id: 'broken', name: 'Broken app', status: 'fail', message: 'Not installed' },
            { type: 'app', id: 'player', name: 'Player', status: 'skipped', reason: 'user_skipped' },
            { type: 'setting', id: 'editor.fontSize', name: 'apps.vscodium', status: 'pass' },
          ],
        },
      },
    }) as never;
    renderWithProviders(<SetupRunControls onVerify={verify} />);
    await userEvent.click(screen.getByRole('button', { name: 'Verify setup' }));
    expect(await screen.findByText('41 of 43 checks passed')).toBeInTheDocument();
    expect(screen.getByText('40 apps passed')).toBeInTheDocument();
    expect(screen.queryByText(/App 0\b/)).toBeNull();
    expect(screen.getByText('Broken app · Not installed')).toBeInTheDocument();
    expect(screen.getByText(/Player · Not checked/)).toBeInTheDocument();
    expect(screen.getByText(/editor\.fontSize/).closest('li')).toHaveTextContent('Verified');
  });

  it('counts only apps in the passed line, not captured configuration or manifest checks', async () => {
    const verify = async () => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: true,
        data: {
          summary: { total: 3, pass: 3, fail: 0, skipped: 0 },
          results: [
            { type: 'app', id: 'editor', name: 'Editor', status: 'pass' },
            { type: 'config', id: 'apps.editor', name: 'Editor settings', status: 'pass' },
            { type: 'verify', id: 'file-exists', name: 'Manifest check', status: 'pass' },
          ],
        },
      },
    }) as never;
    renderWithProviders(<SetupRunControls onVerify={verify} />);
    await userEvent.click(screen.getByRole('button', { name: 'Verify setup' }));
    expect(await screen.findByText('3 of 3 checks passed')).toBeInTheDocument();
    expect(screen.getByText('1 app passed')).toBeInTheDocument();
  });

  it('says one app passed in the singular', async () => {
    const verify = async () => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: true,
        data: { summary: { total: 1, pass: 1, fail: 0 }, results: [{ type: 'app', id: 'VSCodium', name: 'VSCodium', status: 'pass' }] },
      },
    }) as never;
    renderWithProviders(<SetupRunControls onVerify={verify} />);
    await userEvent.click(screen.getByRole('button', { name: 'Verify setup' }));
    expect(await screen.findByText('1 app passed')).toBeInTheDocument();
  });
});
