/** A save with a password in the setup: its row, the way to its password, and the readable copy in each result. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscoveredProfile } from '../../../file-discovery';
import { looks } from '../../../test/fake-look';
import { install, openAbout, openSetup } from '../../../test/setup-flow';
import { renderWithProviders, screen, userEvent, within } from '../../../test/test-utils';

const saves = vi.hoisted(() => ({ copies: [] as unknown[], goes: '' }));
vi.mock('../../../lib/opened-saves', async (load) => ({ ...(await load<object>()), useReadableCopies: () => saves.copies, goesWhenLeft: (path: string) => path === saves.goes }));
import { SetupFlow } from './setup-flow';

const FOLDER = '/data/opened-saves/opened-1';
const COPY = 'A copy of your save, without a password';
const locked: DiscoveredProfile = { name: 'work (locked).endstate', path: '/setups/work (locked).endstate', locked: true, modified: new Date(2031, 11, 22, 12).getTime() };
const opened: DiscoveredProfile = { name: 'work.endstate', path: `${FOLDER}/work.endstate` };
const ordinary: DiscoveredProfile = { name: 'desk.endstate', path: '/setups/desk.endstate' };
const notes = (status: string) => ({ id: 'notes', ref: 'org.example.Notes', name: 'Notes', driver: 'flatpak', status });

const props = (more: Partial<Parameters<typeof SetupFlow>[0]> = {}): Parameters<typeof SetupFlow>[0] => ({
  profiles: [],
  onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue([]), onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(),
  isRunning: false, setupProgress: null, liveAppEvents: [],
  onPreview: looks(() => ({ dryRun: true, appEvents: [], actions: [notes('to_install')] })),
  onApply: vi.fn(async (_profile, scope) => ({ installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [], actions: [notes('installed')], scope }) as never),
  profileInspectionSupported: true, onInspectProfile: vi.fn().mockRejectedValue(new Error('no')),
  copies: { onRemove: vi.fn(), isNeeded: vi.fn(), folderOf: (path) => (path.startsWith(FOLDER) ? FOLDER : undefined) },
  ...more,
});

beforeEach(() => { saves.copies = [{ folder: FOLDER, isStuck: false }]; saves.goes = ''; });

describe('the row of a save with a password', () => {
  it('has the day of the file and no apps, asks for the password, and starts no look', async () => {
    const at = props({ profiles: [locked], onUnlock: vi.fn(), onPreview: vi.fn() });
    renderWithProviders(<SetupFlow {...at} />);
    const row = screen.getByTestId(`profile-card-${locked.name}`);
    expect(row).toHaveTextContent(/Locked, from 22 Dec/);
    expect(row).not.toHaveTextContent(/\bapps?\b/);
    await openSetup(locked.name);
    expect(at.onUnlock).toHaveBeenCalledWith(locked.path);
    expect(at.onPreview).not.toHaveBeenCalled();
    expect(at.onInspectProfile).not.toHaveBeenCalled();
  });

  it('says what is known of it, and can delete it', async () => {
    const at = props({ profiles: [locked] });
    renderWithProviders(<SetupFlow {...at} />);
    const card = await openAbout(locked.name);
    expect(within(card).getByText(/^Locked, from /)).toBeVisible();
    expect(within(card).queryByText('In it')).toBeNull();
    await userEvent.click(within(card).getByRole('button', { name: 'Delete it' }));
    expect(at.onDeleteProfile).toHaveBeenCalledWith(locked.path, locked.name);
  });
});

describe('the readable copy before the setup', () => {
  const SAYS = 'A copy without a password is in Endstate’s own folder. It goes after you leave this save or close Endstate';
  it('is named until a setup begins', async () => {
    saves.goes = opened.path;
    renderWithProviders(<SetupFlow {...props({ profiles: [opened] })} />);
    await openSetup(opened.name);
    expect(await screen.findByText(SAYS)).toBeVisible();
  });

  it('is not named for an ordinary save', async () => {
    saves.goes = opened.path;
    renderWithProviders(<SetupFlow {...props({ profiles: [ordinary] })} />);
    await openSetup(ordinary.name);
    await screen.findByTestId('setup-flow-apply');
    expect(screen.queryByText(SAYS)).toBeNull();
  });
});

describe('the readable copy in the result', () => {
  it('is named when the setup is done', async () => {
    renderWithProviders(<SetupFlow {...props({ profiles: [opened] })} />);
    await openSetup(opened.name);
    await install();
    expect(await screen.findByText(COPY)).toBeVisible();
  });

  it('is named when the setup stopped', async () => {
    renderWithProviders(<SetupFlow {...props({ profiles: [opened], onApply: vi.fn().mockRejectedValue(new Error('Endstate stopped responding.')) })} />);
    await openSetup(opened.name);
    await install();
    expect(await screen.findByText(COPY)).toBeVisible();
  });

  it('is not named for an ordinary save', async () => {
    renderWithProviders(<SetupFlow {...props({ profiles: [ordinary] })} />);
    await openSetup(ordinary.name);
    await install();
    await screen.findByRole('button', { name: 'Done' });
    expect(screen.queryByText(COPY)).toBeNull();
  });
});
