import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen } from '../../../test/test-utils';
import { SetupRunControls } from './setup-run-controls';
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

async function openPreview(onRollback: (dryRun: boolean) => Promise<never>) {
  renderWithProviders(<SetupRunControls onRollback={onRollback} />);
  await userEvent.click(screen.getByRole('button', { name: 'Preview undo' }));
}

describe('SetupRunControls undo', () => {
  it('says a preview that cannot run is unavailable, not a failed undo', async () => {
    await openPreview(async () => rollbackResult(false, undefined, 'Only the newest outstanding apply run can be undone.'));
    expect(await screen.findByText('Undo preview unavailable')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Only the newest outstanding apply run can be undone.');
    expect(screen.queryByRole('button', { name: 'Confirm undo' })).toBeNull();
  });

  it('warns that a generation switch removes more than the listed packages before it offers confirmation', async () => {
    await openPreview(async () => rollbackResult(true, { toNative: 'previous' }));
    expect(await screen.findByText(/removes packages that this preview does not name/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm undo' })).toBeInTheDocument();
  });

  it('headlines a confirmed undo that kept a preference as partial and names the kept row', async () => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
      : rollbackResult(true, {
        dryRun: false,
        settings: [{ appId: 'editor', moduleId: 'apps.editor', id: 'wrap', class: 'exact', status: 'kept', reason: 'setting_conflict' }],
        warnings: [{ code: 'packages_kept', message: "This run's apps stay installed with the kept preferences." }],
      } as never));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Undo partially completed')).toBeInTheDocument();
    expect(screen.getByText(/Kept/)).toBeInTheDocument();
    expect(screen.getByText(/apps stay installed/)).toBeInTheDocument();
  });
});

describe('SetupRunControls undo retry', () => {
  it('offers a new preview after a confirmed undo ended partial, and not after a complete one', async () => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
      : rollbackResult(true, { dryRun: false, partial: true, failedRefs: ['org.example.Editor'] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Undo partially completed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Preview undo' })).toBeInTheDocument();
  });

  it('hides the preview once an undo completed', async () => {
    await openPreview(async dryRun => dryRun
      ? rollbackResult(true, { removedRefs: ['org.example.Editor'] })
      : rollbackResult(true, { dryRun: false, removedRefs: ['org.example.Editor'] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Undo complete')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview undo' })).toBeNull();
  });
});

describe('SetupRunControls undone run', () => {
  const actions = [{ id: 'VSCodium', ref: 'com.vscodium.codium', driver: 'flatpak', name: 'VSCodium', status: 'to_install' }];

  it('names packages by app, and tells the screen the run is undone instead of offering to verify it', async () => {
    const onUndone = vi.fn();
    const onRollback = async (dryRun: boolean) => rollbackResult(true, { dryRun, removedRefs: ['com.vscodium.codium', 'org.example.Unknown'] });
    renderWithProviders(<SetupRunControls onVerify={vi.fn() as never} onRollback={onRollback} onUndone={onUndone} actions={actions as never} />);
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
    const onRollback = async (dryRun: boolean) => rollbackResult(true, dryRun ? {} : { dryRun: false, partial: true });
    renderWithProviders(<SetupRunControls onVerify={vi.fn() as never} onRollback={onRollback} onUndone={onUndone} />);
    await userEvent.click(screen.getByRole('button', { name: 'Preview undo' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm undo' }));
    expect(await screen.findByText('Undo partially completed')).toBeInTheDocument();
    expect(onUndone).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Verify setup' })).toBeInTheDocument();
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

  it('names each app the check passed, as it does each setting', async () => {
    const verify = async () => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: true,
        data: {
          summary: { total: 2, pass: 2, fail: 0 },
          results: [
            { type: 'app', id: 'VSCodium', name: 'VSCodium', status: 'pass' },
            { type: 'setting', id: 'editor.fontSize', name: 'apps.vscodium', status: 'pass' },
          ],
        },
      },
    }) as never;
    renderWithProviders(<SetupRunControls onVerify={verify} />);
    await userEvent.click(screen.getByRole('button', { name: 'Verify setup' }));
    expect(await screen.findByText('2 of 2 checks passed')).toBeInTheDocument();
    expect(screen.getByText('VSCodium · Verified')).toBeInTheDocument();
    expect(screen.getByText(/editor\.fontSize/).closest('li')).toHaveTextContent('Verified');
  });
});
