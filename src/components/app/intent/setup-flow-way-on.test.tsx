/** A setup whose apps wait for something that only the engine can name: the page says it, and looks again. */
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent } from '@/test/test-utils';
import { openSetup, rowOf, showList, startButton } from '@/test/setup-flow';
import { looks } from '@/test/fake-look';
import type { ApplyAction, CommandWarning } from '@/types';
import { SetupFlow } from './setup-flow';

vi.mock('@/lib/engine-exec', () => ({ runEndstateOnce: vi.fn() }));

const profile = { name: 'setup', path: '/saves/setup.jsonc', displayName: 'setup', extension: '.jsonc' as const, isBundle: false };
const row = (id: string, more: Partial<ApplyAction>): ApplyAction => ({ id, ref: `org.example.${id}`, driver: 'flatpak', name: id[0].toUpperCase() + id.slice(1), status: 'to_install', ...more });
const openWith = (...answers: ApplyAction[][]) => open(answers);
const open = async (answers: ApplyAction[][], warnings?: CommandWarning[]) => {
  const onPreview = vi.fn(looks(async () => ({ actions: answers.length > 1 ? answers.shift()! : answers[0], warnings })));
  renderWithProviders(
    <SetupFlow
      profiles={[profile]} onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn(async () => undefined)} onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()}
      onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null} liveAppEvents={[]} onPreview={onPreview} onApply={vi.fn()}
    />,
  );
  await openSetup('setup');
};
const FLATPAK = 'Flatpak is not installed; install it with `sudo apt install flatpak`, then re-run';

describe('a setup whose apps wait for a program that is not here', () => {
  it.each([
    [FLATPAK, 'filtered', 'flatpak', (_: string, one: Element | null) => one?.tagName === 'P' && one.textContent === 'Flatpak is not installed; install it with sudo apt install flatpak, then re-run'],
    ['Chocolatey is unavailable; read-only commands will not install package backends', 'filtered', 'chocolatey', /^Chocolatey is not set up on this computer\. Its apps need that first\.$/],
    ['The blue lamp of the tool is still warm.', 'a_code_of_tomorrow', 'flatpak', /^The blue lamp of the tool is still warm$/],
  ])('has the sentence of the engine once, and a way to look again: %s', async (message, reason, driver, text) => {
    const waits = { status: 'skipped', reason, message, driver } as const;
    await openWith([row('notes', waits), row('mail', waits)], [row('notes', { driver }), row('mail', { driver })]);
    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.queryByText(/cannot explain|gave no reason|Update the app/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await startButton()).toHaveTextContent('Install 2 apps');
    expect(screen.queryByText(text)).toBeNull();
  });

  it.each([['winget', 'Winget'], ['brew', 'Homebrew']])('offers no other look for a manager that this system cannot have, and names it: %s', async (driver, name) => {
    await openWith([row('notes', { status: 'skipped', reason: 'filtered', driver, message: `${driver} driver unavailable on this host` }), row('mail', { driver: 'nix' })]);
    await startButton();
    await showList();
    expect(rowOf('Notes')).toHaveTextContent(`Endstate cannot get apps from ${name} on this computer`);
    expect(document.body).not.toHaveTextContent(/driver|this host/);
    expect(await startButton()).toHaveTextContent('Install 1 app');
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
  });

  it('says it once when a warning says the same', async () => {
    const message = 'Chocolatey is unavailable; read-only commands will not install package backends';
    await open([[row('notes', { status: 'skipped', reason: 'filtered', driver: 'chocolatey', message }), row('mail', { driver: 'nix' })]], [{ code: 'optional_driver_unavailable', driver: 'chocolatey', message }]);
    await startButton();
    expect(screen.getAllByText(/^Chocolatey is not set up on this computer/)).toHaveLength(1);
    expect(screen.queryByText(/Notes? about this setup/)).toBeNull();
  });

  it('says it also when other apps can come', async () => {
    await openWith([row('notes', { status: 'skipped', reason: 'filtered', message: FLATPAK }), row('mail', { driver: 'nix' })]);
    expect(await startButton()).toHaveTextContent('Install 1 app');
    expect(screen.getByRole('button', { name: 'Check again' })).toBeVisible();
    expect(screen.getByText((_, one) => one?.tagName === 'P' && one.textContent === 'Flatpak is not installed; install it with sudo apt install flatpak, then re-run')).toBeVisible();
    expect(screen.queryByText(/cannot explain|gave no reason|Update the app/)).toBeNull();
  });
});
