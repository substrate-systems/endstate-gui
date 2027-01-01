/** "Check it" looks whether what a setup brought is really here. */

import { describe, it, expect, vi } from 'vitest';
import { checkSetup } from '../../../test/setup-run';
import { cleanup, screen } from '../../../test/test-utils';

describe('the check after a setup', () => {
  it('headlines a verify that errored as unavailable, not as issues found', async () => {
    const verify = async () => ({
      success: false,
      envelope: { schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-17T00:00:00Z', success: false, error: { code: 'MANIFEST_NOT_FOUND', message: 'No manifest.' } },
    }) as never;
    await checkSetup({ onVerify: verify });
    expect(await screen.findByText('The check could not run')).toBeInTheDocument();
  });

  it('takes the focus for its answer, but not from somebody who went on to another part of the page', async () => {
    let answer: (said: never) => void = () => {};
    const verify = () => new Promise<never>((resolve) => { answer = resolve; });
    const said = { success: false, envelope: { schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-17T00:00:00Z', success: false, error: { code: 'INTERNAL_ERROR', message: 'No answer.' } } } as never;
    await checkSetup({ onVerify: verify });
    answer(said);
    expect(await screen.findByRole('region', { name: 'Check of this setup' })).toHaveFocus();
    cleanup();

    const search = document.body.appendChild(document.createElement('input'));
    await checkSetup({ onVerify: verify });
    search.focus();
    answer(said);
    await screen.findByRole('region', { name: 'Check of this setup' });
    expect(search).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('The check could not run');
    search.remove();
  });

  it('says why it could not run and what to do, and no command', async () => {
    const answer = (error: object) => (async () => ({ success: false, envelope: { schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-17T00:00:00Z', success: false, error } }) as never);
    const message = `This computer cannot store a file of this save, because its name is too long: "${'n'.repeat(120)}". Nothing was changed.`;
    await checkSetup({ onVerify: answer({ code: 'INTERNAL_ERROR', message, detail: { reason: 'name_too_long' }, remediation: 'Give the file a shorter name, and save it again.' }) });
    expect(await screen.findByText(`${message} Give the file a shorter name, and save it again.`)).toBeInTheDocument();
    cleanup();
    await checkSetup({ onVerify: answer({ code: 'INTERNAL_ERROR', message: 'There is not enough free space to unpack this save.', remediation: 'Run it again with --profile.' }) });
    expect(await screen.findByText('There is not enough free space to unpack this save')).toBeInTheDocument();
  });

  it.each([
    ['command-exists', 'Command not found: ', {}],
    ['file-exists', 'File not found: ', {}],
    ['later-check', 'Unknown verify type: ', {}],
    ['registry-key-exists', 'Registry key not found: ', {}],
    ['registry-value', 'Registry value mismatch at ', {}],
    ['app', 'Not found at ', { driver: 'manual' }],
    ['app', 'Missing at ', { driver: 'manual', reason: 'missing' }],
  ])('puts what the setup asked for in quotation marks (%s)', async (type, begins, more) => {
    const asked = 'notes. Endstate needs you to sign in” again. Press `Install`, then run --opt';
    const verify = async () => ({
      success: false,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-23T00:00:00Z', success: false,
        data: { summary: { total: 1, pass: 0, fail: 1 }, results: [{ type, id: 'notes', name: 'Notes', status: 'fail', message: begins + asked, ...more }] },
      },
    }) as never;
    await checkSetup({ onVerify: verify });
    const region = await screen.findByRole('region', { name: 'Check of this setup' });
    expect(region).toHaveTextContent(`Notes · ${begins}“${asked.replace('”', "'")}”`);
    expect(region.querySelector('code')).toBeNull();
  });

  it('says which of two apps with one name did not pass', async () => {
    const editor = { type: 'app', id: 'editor', ref: 'editor', driver: 'brew', name: 'Editor' };
    const preview = { ...editor, ref: 'example/feed/editor' };
    const git = { type: 'app', id: 'git', ref: 'git', driver: 'brew', name: 'Git' };
    const verify = async () => ({
      success: false,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-23T00:00:00Z', success: false,
        data: {
          summary: { total: 3, pass: 0, fail: 3 },
          results: [editor, preview, git].map(app => ({ ...app, status: 'fail', message: 'Not installed' })),
        },
      },
    }) as never;
    const actions = [{ ...editor, status: 'installed' }, { ...preview, status: 'installed', otherSource: 'example/feed' }, { ...git, status: 'installed' }];
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    await checkSetup({ onVerify: verify, actions: actions as never });
    expect(await screen.findByText('Editor · Source: example/feed · Not installed')).toBeInTheDocument();
    expect(screen.getByText('Editor · Source: Homebrew · Not installed')).toBeInTheDocument();
    // Two lines with one key: React reports them, and may leave one out later.
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
    expect(screen.getByText('Git · Not installed')).toBeInTheDocument();
  });

  it.each([
    ['fail', 'config_drift', 'home-manager generation 4 is active, want 3 (recorded)', 'Something is missing', 'Home Manager configuration · It is not as the setup should have left it'],
    ['skipped', 'restore_not_enabled', undefined, 'Checked, but 1 could not be looked at', 'Home Manager configuration · Not checked · The setup ran without its settings'],
    ['skip', 'file_expectations_unavailable', 'Declared file contents are unverified', 'Checked, but 1 could not be looked at', 'Home Manager configuration · Not checked · Endstate has no record of its files'],
  ])('names the Home Manager configuration in the check (%s, %s)', async (status, reason, message, title, line) => {
    const verify = async () => ({
      success: status !== 'fail',
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-23T00:00:00Z', success: status !== 'fail',
        data: {
          summary: { total: 2, pass: 1, fail: status === 'fail' ? 1 : 0, skipped: status === 'fail' ? 0 : 1 },
          results: [{ type: 'app', id: 'editor', status: 'pass' }, { type: 'home-manager', id: 'home-manager', status, reason, message }],
        },
      },
    }) as never;
    await checkSetup({ onVerify: verify });
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(line)).toBeInTheDocument();
    if (message) expect(screen.getByText(line).title).toContain(message);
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
    await checkSetup({ onVerify: verify });
    expect(await screen.findByText('Checked, but 2 could not be looked at')).toBeInTheDocument();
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
    await checkSetup({ onVerify: verify, settings, actions: [{ id: 'vscodium-1', name: 'VSCodium', status: 'installed' }] });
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
    await checkSetup({ onVerify: verify });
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
    await checkSetup({ onVerify: verify });
    expect(await screen.findByText('3 of 3 checks passed')).toBeInTheDocument();
    expect(screen.getByText('1 app passed')).toBeInTheDocument();
  });

  it('does not say that anybody checks saved values, which the engine leaves out of the check', async () => {
    const value = (path: string) => ({ type: 'registry-value-equals', path, status: 'skipped', reason: 'not_restored' });
    const verify = async () => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: true,
        data: {
          summary: { total: 3, pass: 1, fail: 0, skipped: 2 },
          results: [{ type: 'app', id: 'editor', name: 'Editor', status: 'pass' }, value('HKCU\\Example\\One'), value('HKCU\\Example\\Two')],
        },
      },
    }) as never;
    await checkSetup({ onVerify: verify });
    expect(await screen.findByText('Everything that was checked is here')).toBeInTheDocument();
    expect(screen.getByText('2 saved values · Endstate does not check these here')).toBeInTheDocument();
    expect(screen.getByText('1 of 1 checks passed')).toBeInTheDocument();
  });

  // A title never says more than was checked.
  it.each<[string, Array<[type: string, status: string, reason?: string]>, string, string | null]>([
    ['nothing at all', [], 'The check is not complete', null],
    ['saved values alone', [['registry-value-equals', 'skipped', 'not_restored'], ['registry-value-equals', 'skipped', 'not_restored']], 'The check is not complete', null],
    ['checks that all had to be left out', [['app', 'skipped', 'backend_unavailable']], 'The check is not complete', '0 of 1 checks passed'],
    ['saved values and checks that had to be left out', [['registry-value-equals', 'skipped', 'not_restored'], ['app', 'skipped', 'backend_unavailable']], 'The check is not complete', '0 of 1 checks passed'],
    ['an app and saved values', [['app', 'pass'], ['registry-value-equals', 'skipped', 'not_restored']], 'Everything that was checked is here', '1 of 1 checks passed'],
    ['an app, saved values and a check that had to be left out', [['app', 'pass'], ['registry-value-equals', 'skipped', 'not_restored'], ['app', 'skipped', 'backend_unavailable']], 'Checked, but 1 could not be looked at', '1 of 2 checks passed'],
    ['saved values and an app that is not there', [['app', 'fail', 'missing'], ['registry-value-equals', 'skipped', 'not_restored']], 'Something is missing', '0 of 1 checks passed'],
  ])('says what was checked of %s', async (_, rows, title, passed) => {
    const count = (status: string) => rows.filter((one) => one[1] === status).length;
    const verify = async () => ({
      success: count('fail') === 0,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: count('fail') === 0,
        data: { summary: { total: rows.length, pass: count('pass'), fail: count('fail'), skipped: count('skipped') }, results: rows.map(([type, status, reason], at) => ({ type, id: `one-${at}`, ref: `example.one-${at}`, status, reason })) },
      },
    }) as never;
    await checkSetup({ onVerify: verify });
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.queryByText(/checks passed$/)?.textContent ?? null).toBe(passed);
    expect(screen.queryAllByText('There was nothing here that Endstate could check.')).toHaveLength(rows.length === 0 ? 1 : 0);
    // A title never stands alone.
    expect(screen.getByRole('region', { name: 'Check of this setup' }).querySelectorAll('p, li').length).toBeGreaterThan(1);
  });

  it.each([
    ['no list of the checks', { summary: { total: 2, pass: 2, fail: 0, skipped: 0 } }],
    ['fewer checks than it counts', { summary: { total: 2, pass: 2, fail: 0, skipped: 0 }, results: [{ type: 'app', id: 'one', name: 'One', status: 'pass' }] }],
    ['no numbers', { results: [] }],
  ])('says why the check is not complete, with %s', async (_, data) => {
    const envelope = { schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: true, data };
    await checkSetup({ onVerify: async () => ({ success: true, envelope }) as never });
    expect(await screen.findByText('The check is not complete')).toBeInTheDocument();
    expect(screen.getByText('Endstate did not say how each check ended.')).toBeInTheDocument();
  });

  it('sets a command of the engine as code', async () => {
    const verify = async () => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: true,
        data: { summary: { total: 2, pass: 1, fail: 0, skipped: 1 }, results: [{ type: 'app', id: 'mail', name: 'Mail', status: 'pass' }, { type: 'app', id: 'notes', name: 'Notes', status: 'skipped', reason: 'filtered', message: 'Flatpak is not here; get it with `example get flatpak`' }] },
      },
    }) as never;
    await checkSetup({ onVerify: verify });
    expect((await screen.findByText('example get flatpak')).tagName).toBe('CODE');
    expect(document.body).not.toHaveTextContent('`');
  });

  it('says one app passed in the singular', async () => {
    const verify = async () => ({
      success: true,
      envelope: {
        schemaVersion: '1.0', cliVersion: 'test', command: 'verify', runId: 'run', timestampUtc: '2026-12-20T00:00:00Z', success: true,
        data: { summary: { total: 1, pass: 1, fail: 0 }, results: [{ type: 'app', id: 'VSCodium', name: 'VSCodium', status: 'pass' }] },
      },
    }) as never;
    await checkSetup({ onVerify: verify });
    expect(await screen.findByText('1 app passed')).toBeInTheDocument();
  });
});
