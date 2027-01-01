import { describe, it, expect, vi } from 'vitest';
import { looks } from '../../../test/fake-look';
import { openAbout } from '../../../test/setup-flow';
import { renderWithProviders, screen, userEvent, within } from '../../../test/test-utils';
import { SetupFlow } from './setup-flow';
import type { BackupListItem } from '../../../types';
import type { DiscoveredProfile } from '../../../file-discovery';

const profiles: DiscoveredProfile[] = [
  { name: 'work-laptop', path: 'C:\\profiles\\work-laptop.jsonc', displayName: 'Work Laptop' },
  { name: 'gaming-pc', path: 'C:\\profiles\\gaming-pc.jsonc' },
  { name: 'tablet', path: 'C:\\profiles\\tablet.jsonc' },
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
};

// The cloud index is now keyed by profileKey (the profile's path), not name —
// badges derive from the id-mapping, never from a name match. The test
// profiles live at `C:\profiles\<name>.jsonc`, so key on that path.
function makeIndex(names: string[]): Map<string, BackupListItem> {
  const m = new Map<string, BackupListItem>();
  for (const name of names) {
    m.set(`C:\\profiles\\${name}.jsonc`, {
      id: `b-${name}`,
      name,
      versionCount: 2,
      totalSize: 1024,
      updatedAt: '2026-05-10T20:00:00Z',
    });
  }
  return m;
}

// Old-style map keyed by NAME — used to prove the badge no longer flips on a
// name match alone (the bug this change fixes).
function makeIndexKeyedByName(names: string[]): Map<string, BackupListItem> {
  const m = new Map<string, BackupListItem>();
  for (const name of names) {
    m.set(name, {
      id: `b-${name}`,
      name,
      versionCount: 2,
      totalSize: 1024,
      updatedAt: '2026-05-10T20:00:00Z',
    });
  }
  return m;
}

it('setup-from-save: says what an online save is, and its card is the place to delete it', async () => {
  const onDeleteCloudSave = vi.fn();
  const item: BackupListItem = { id: 'b-1', name: 'studio', versionCount: 1, totalSize: 1024, updatedAt: new Date(2026, 4, 10, 20, 15).toISOString(), profile: { appCount: 12 } as BackupListItem['profile'] };
  renderWithProviders(<SetupFlow {...baseProps} profiles={[]} hostedBackupSupported hostedBackupSignedIn hostedBackupProviderKind="endstate-cloud" cloudSaves={{ state: 'known', items: [item] }} onOpenHostedBackup={vi.fn()} onGetCloudSave={vi.fn()} onDeleteCloudSave={onDeleteCloudSave} />);
  const card = await openAbout('b-1');
  expect(card).toHaveTextContent(/studioSaved 10 May.*, 20:15/);
  expect(card).toHaveTextContent('In it12 appsWhereEndstate Cloud');
  await userEvent.click(within(card).getByRole('button', { name: 'Delete it' }));
  expect(onDeleteCloudSave).toHaveBeenCalledWith('b-1', 'studio');
});

describe('SetupFlow — cloud-backed badge', () => {
  it('renders the cloud badge only on profile cards that match the index', () => {
    renderWithProviders(
      <SetupFlow {...baseProps} cloudBackupIndex={makeIndex(['work-laptop', 'tablet'])} />,
    );

    expect(
      screen.getByTestId('profile-card-work-laptop-cloud-badge'),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('profile-card-tablet-cloud-badge'),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('profile-card-gaming-pc-cloud-badge'),
    ).not.toBeInTheDocument();
  });

  it('renders no cloud badges when the index is empty', () => {
    renderWithProviders(<SetupFlow {...baseProps} cloudBackupIndex={new Map()} />);

    for (const p of profiles) {
      expect(
        screen.queryByTestId(`profile-card-${p.name}-cloud-badge`),
      ).not.toBeInTheDocument();
    }
  });

  it('renders no cloud badges when no index is provided', () => {
    renderWithProviders(<SetupFlow {...baseProps} />);

    for (const p of profiles) {
      expect(
        screen.queryByTestId(`profile-card-${p.name}-cloud-badge`),
      ).not.toBeInTheDocument();
    }
  });

  it('withholds cloud badges and storage details until the account index is authoritative', () => {
    renderWithProviders(
      <SetupFlow
        {...baseProps}
        cloudBackupIndex={makeIndex(['work-laptop'])}
        cloudStorageKnown={false}
      />,
    );

    expect(screen.queryByTestId('profile-card-work-laptop-cloud-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('profile-card-work-laptop-storage-chip')).not.toBeInTheDocument();
  });

  it('does NOT render a badge when only the name (not the path key) is in the index', () => {
    // Regression guard: a name match must no longer flip the badge.
    renderWithProviders(
      <SetupFlow {...baseProps} cloudBackupIndex={makeIndexKeyedByName(['work-laptop'])} />,
    );
    expect(
      screen.queryByTestId('profile-card-work-laptop-cloud-badge'),
    ).not.toBeInTheDocument();
  });

  it('says on the row when it was backed up, and on its card how many versions there are', async () => {
    renderWithProviders(
      <SetupFlow {...baseProps} onPreview={looks(() => ({ dryRun: true, appEvents: [], actions: [{ id: 'notes', ref: 'Example.Notes', name: 'Notes', driver: 'winget', status: 'to_install' }] }))} cloudBackupIndex={makeIndex(['work-laptop'])} />,
    );
    expect(screen.getByTestId('profile-card-work-laptop-cloud-badge')).toHaveTextContent(/^Backed up 10 May/);
    expect(await openAbout('work-laptop')).toHaveTextContent('Online2 versions, backed up 10 May');
  });
});
