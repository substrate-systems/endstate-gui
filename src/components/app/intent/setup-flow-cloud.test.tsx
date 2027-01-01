/** Set up from a save that is online: it comes to this computer first, and then it opens as every other save. */
import { describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, screen, userEvent, waitFor, within } from '../../../test/test-utils';
import { looks } from '../../../test/fake-look';
import type { DiscoveredProfile } from '../../../file-discovery';
import type { BackupListItem } from '../../../types';
import { SetupFlow, type SetupFlowProps } from './setup-flow';

const studio: BackupListItem = { id: 'b-1', name: 'studio', versionCount: 2, totalSize: 1024, updatedAt: '2026-05-10T20:00:00Z' };
const tablet: BackupListItem = { ...studio, id: 'b-2', name: 'tablet' };
const arrived: DiscoveredProfile = { name: 'studio', path: '/saves/studio 2026-05-10/manifest.jsonc' };
const preview = { installed: 1, alreadyPresent: 0, appEvents: [], actions: [{ id: 'notes', ref: 'org.example.Notes', name: 'Notes', status: 'to_install' }] };

function flow(more: Partial<SetupFlowProps> = {}) {
  const { onPreview = vi.fn().mockResolvedValue(preview), ...rest } = more;
  return (
    <SetupFlow
      profiles={[]} onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn().mockResolvedValue(undefined)}
      onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()} onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null} liveAppEvents={[]}
      onApply={vi.fn()} hostedBackupSupported hostedBackupProviderKind="endstate-cloud" hostedBackupSignedIn cloudStorageKnown onOpenHostedBackup={vi.fn()}
      cloudSaves={{ state: 'known', items: [studio, tablet] }} onGetCloudSave={vi.fn().mockResolvedValue(arrived)}
      {...rest} onPreview={looks(onPreview)}
    />
  );
}
const place = (name = 'Endstate Cloud') => within(screen.getByRole('region', { name }));

describe('SetupFlow: the saves that are online', () => {
  it('lists them by name and by when they were saved', () => {
    renderWithProviders(flow());
    expect(place().getAllByRole('listitem').map((item) => item.textContent)).toEqual([expect.stringMatching(/^studioSaved /), expect.stringMatching(/^tabletSaved /)]);
  });

  it('setup-from: says how many apps a save has when the engine sends the number, and never a number that is none', () => {
    const items = [{ ...studio, profile: { appCount: 12 } }, { ...tablet, profile: { appCount: -1 } }, { ...tablet, id: 'b-3', name: 'old', profile: {} }];
    renderWithProviders(flow({ cloudSaves: { state: 'known', items } }));
    expect(place().getAllByRole('listitem').map((item) => item.textContent)).toEqual([expect.stringMatching(/^studio12 apps, saved /), expect.stringMatching(/^tabletSaved /), expect.stringMatching(/^oldSaved /)]);
  });

  it.each([
    ['endstate-cloud', 'Endstate Cloud'], ['self-hosted', 'Self-hosted backup'], ['unknown', 'Online backup'],
  ] as const)('names the service of %s', (kind, name) => {
    renderWithProviders(flow({ hostedBackupProviderKind: kind }));
    expect(place(name).getAllByRole('listitem')).toHaveLength(2);
  });

  it('asks a person who is signed out to sign in, and names no save', async () => {
    const onOpenHostedBackup = vi.fn();
    renderWithProviders(flow({ hostedBackupSignedIn: false, onOpenHostedBackup }));
    expect(place().getByText('Sign in to see your saves')).toBeVisible();
    expect(place().queryByRole('listitem')).toBeNull();
    await userEvent.click(place().getByRole('button', { name: 'Sign in' }));
    expect(onOpenHostedBackup).toHaveBeenCalledTimes(1);
  });

  it('does not take a list that it could not read for an empty one', async () => {
    const { rerender } = renderWithProviders(flow({ cloudSaves: { state: 'looking', items: [] } }));
    expect(place().getByRole('status')).toHaveTextContent('Looking');
    rerender(flow({ cloudSaves: { state: 'unreachable', items: [] } }));
    expect(place().getByText('Endstate can’t reach it now')).toBeVisible();
    expect(place().getByRole('button', { name: 'Open it' })).toBeVisible();
    rerender(flow({ cloudSaves: { state: 'known', items: [] } }));
    expect(place().getByText('Nothing here yet')).toBeVisible();
  });

  it('has no place for them in a version that keeps none online', () => {
    renderWithProviders(flow({ hostedBackupSupported: false }));
    expect(screen.queryByRole('region', { name: 'Endstate Cloud' })).toBeNull();
  });
});

describe('SetupFlow: a save comes from online', () => {
  it('says that it comes, and opens the setup once it is here', async () => {
    let arrive = (_: DiscoveredProfile | null) => {};
    const onGetCloudSave = vi.fn(() => new Promise<DiscoveredProfile | null>((resolve) => { arrive = resolve; }));
    const onPreview = vi.fn().mockResolvedValue(preview);
    renderWithProviders(flow({ onGetCloudSave, onPreview }));
    await userEvent.click(place().getByRole('button', { name: /^studio/ }));

    expect(screen.getByRole('heading', { name: 'Getting “studio”' })).toBeVisible();
    expect(screen.getByText('It comes to this computer first. This can take a few minutes.')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Endstate Cloud' })).toBeNull();
    expect(onPreview).not.toHaveBeenCalled();

    await act(async () => arrive(arrived));
    expect(await screen.findByRole('group', { name: 'In this setup' })).toBeVisible();
    expect(onGetCloudSave.mock.calls).toEqual([['b-1']]);
    expect(onPreview).toHaveBeenCalledWith(arrived, {});
  });

  it('opens nothing by itself after the person went back to the places', async () => {
    let arrive = (_: DiscoveredProfile | null) => {};
    const onPreview = vi.fn().mockResolvedValue(preview);
    const onBack = vi.fn();
    renderWithProviders(flow({ onBack, onPreview, onGetCloudSave: vi.fn(() => new Promise<DiscoveredProfile | null>((resolve) => { arrive = resolve; })) }));
    await userEvent.click(place().getByRole('button', { name: /^studio/ }));
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    expect(place().getAllByRole('listitem')).toHaveLength(2);
    expect(onBack).not.toHaveBeenCalled();
    await act(async () => arrive(arrived));
    expect(place().getAllByRole('listitem')).toHaveLength(2);
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('waits with the look until the import has ended', async () => {
    const onPreview = vi.fn().mockResolvedValue(preview);
    const { rerender } = renderWithProviders(flow({ onPreview, onGetCloudSave: vi.fn(async () => { rerender(flow({ onPreview, profileImportActive: true })); return arrived; }) }));
    await userEvent.click(place().getByRole('button', { name: /^studio/ }));
    await waitFor(() => expect(screen.queryByText('Getting “studio”')).toBeNull());
    expect(onPreview).not.toHaveBeenCalled();
    rerender(flow({ onPreview }));
    await waitFor(() => expect(onPreview).toHaveBeenCalledTimes(1));
  });

  it('goes back to the places when it does not come', async () => {
    const onPreview = vi.fn();
    renderWithProviders(flow({ onPreview, onGetCloudSave: vi.fn().mockResolvedValue(null) }));
    await userEvent.click(place().getByRole('button', { name: /^tablet/ }));
    await waitFor(() => expect(place().getByRole('button', { name: /^tablet/ })).toBeVisible());
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('says of a save that it goes, and does not open or delete it once more', async () => {
    renderWithProviders(flow({ onDeleteCloudSave: vi.fn(), deletingCloudSaves: ['b-1'] }));
    const [goes, stays] = place().getAllByRole('listitem');
    expect(within(goes).getByRole('status')).toHaveTextContent('Deleting');
    expect(within(goes).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['About studio']);
    expect(within(stays).getByRole('button', { name: /^tablet/ })).toBeEnabled();
    await userEvent.click(within(goes).getByRole('button', { name: 'About studio' }));
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Delete it' })).toBeNull();
  });

  it('deletes no save while one comes, also after the person went back to the places', async () => {
    let arrive = (_: DiscoveredProfile | null) => {};
    renderWithProviders(flow({ onDeleteCloudSave: vi.fn(), onGetCloudSave: vi.fn(() => new Promise<DiscoveredProfile | null>((resolve) => { arrive = resolve; })) }));
    await userEvent.click(place().getByRole('button', { name: /^studio/ }));
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await userEvent.click(place().getAllByRole('button', { name: /^About / })[0]);
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Delete it' })).toBeNull();
    await act(async () => arrive(arrived));
    expect(await screen.findByRole('button', { name: 'Delete it' })).toBeVisible();
  });

  it('opens and deletes no save while another run works, and still says what one is', async () => {
    const onDeleteCloudSave = vi.fn();
    const { rerender } = renderWithProviders(flow({ isRunning: true, onDeleteCloudSave }));
    expect(place().getAllByRole('listitem')).toHaveLength(2);
    const buttons = place().getAllByRole('button');
    for (const button of buttons) expect(button).toHaveAccessibleName(/^About /);
    await userEvent.click(buttons[0]);
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Delete it' })).toBeNull();
    rerender(flow({ isRunning: false, onDeleteCloudSave }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete it' }));
    expect(onDeleteCloudSave).toHaveBeenCalledTimes(1);
  });
});
