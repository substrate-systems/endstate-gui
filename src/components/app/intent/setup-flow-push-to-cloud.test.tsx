import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, within } from '../../../test/test-utils';
import { aboutSave } from '../../../test/setup-flow';
import { looks } from '../../../test/fake-look';
import { SetupFlow } from './setup-flow';
import type { BackupListItem } from '../../../types';
import type { DiscoveredProfile } from '../../../file-discovery';

const profiles: DiscoveredProfile[] = [
  { name: 'cloud-pc', path: 'C:\\profiles\\cloud-pc.jsonc' },
  { name: 'local-pc', path: 'C:\\profiles\\local-pc.jsonc' },
  {
    name: 'renamed-pc',
    path: 'C:\\profiles\\renamed-pc.jsonc',
    displayName: 'Gaming Rig',
  },
];

const baseProps = {
  profiles,
  onBack: vi.fn(),
  onOpenProfilesFolder: vi.fn(),
  onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(),
  onUnsupportedFiles: vi.fn(),
  onDeleteProfile: vi.fn(),
  isRunning: false,
  setupProgress: null,
  liveAppEvents: [],
  onPreview: vi.fn(),
  onApply: vi.fn(),
  hostedBackupProviderKind: 'endstate-cloud' as const,
};

// Keyed by profileKey (path) — the cloud badge now derives from the id-mapping,
// so a hosted profile is identified by its path key, not its name.
const cloudIndex: Map<string, BackupListItem> = new Map([
  ['C:\\profiles\\cloud-pc.jsonc', {
    id: 'b-cloud-pc',
    name: 'cloud-pc',
    versionCount: 2,
    totalSize: 1024,
    updatedAt: '2026-05-10T20:00:00Z',
  }],
]);

const signedIn = {
  hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: 'active' as const, cloudBackupIndex: cloudIndex, cloudStorageKnown: true, onOpenHostedBackup: vi.fn(),
};
/** What the person can do with this save, besides opening it. */
async function offers(name: string): Promise<string[]> {
  await userEvent.click(screen.getByTestId(`save-more-${name}`));
  const labels = within(screen.getByRole('dialog')).getAllByRole('button').map((button) => button.textContent!);
  await userEvent.keyboard('{Escape}');
  return labels.filter((label) => label !== 'Close');
}

describe('SetupFlow: a copy of a save goes online', () => {
  it.each([
    ['signed out', { hostedBackupSignedIn: false }],
    ['without a plan that is active', { hostedBackupSubscriptionStatus: 'grace' as const }],
    ['without a way to push', { onPushProfileToCloud: undefined }],
  ])('offers no copy %s', async (_when, more) => {
    renderWithProviders(<SetupFlow {...baseProps} {...signedIn} onPushProfileToCloud={vi.fn()} {...more} />);
    expect(await offers('local-pc')).toEqual(['See what is inside', 'Delete it']);
  });

  it('offers it for a save that is only here, and says of the other one that it is online', async () => {
    renderWithProviders(<SetupFlow {...baseProps} {...signedIn} onPushProfileToCloud={vi.fn()} />);
    expect(await offers('local-pc')).toEqual(['See what is inside', 'Copy it to Endstate Cloud', 'Delete it']);
    expect(await offers('cloud-pc')).toEqual(['See what is inside', 'Delete it']);
    expect(screen.getByTestId('profile-card-cloud-pc-cloud-badge')).toBeVisible();
  });

  it.each([
    ['local-pc', 'C:\\profiles\\local-pc.jsonc', 'local-pc'],
    ['renamed-pc', 'C:\\profiles\\renamed-pc.jsonc', 'Gaming Rig'],
  ])('sends %s with its path and the name that the person reads, and opens nothing', async (name, path, shown) => {
    const onPreview = vi.fn();
    const onPushProfileToCloud = vi.fn();
    renderWithProviders(<SetupFlow {...baseProps} {...signedIn} onPreview={looks(onPreview)} onPushProfileToCloud={onPushProfileToCloud} />);
    await aboutSave(name, 'Copy it to Endstate Cloud');
    expect(onPushProfileToCloud.mock.calls).toEqual([[path, shown]]);
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('needs no plan for a service of your own, and names it so', async () => {
    const onPushProfileToCloud = vi.fn();
    renderWithProviders(<SetupFlow {...baseProps} {...signedIn} hostedBackupProviderKind="self-hosted" hostedBackupSubscriptionStatus="none" onPushProfileToCloud={onPushProfileToCloud} />);
    await aboutSave('local-pc', 'Copy it to your own service');
    expect(onPushProfileToCloud).toHaveBeenCalledWith('C:\\profiles\\local-pc.jsonc', 'local-pc');
  });
});
