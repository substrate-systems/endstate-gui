import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DiscoveredProfile } from '../../../file-discovery';
import { renderWithProviders } from '../../../test/test-utils';
import { looks } from '../../../test/fake-look';
import { aboutSave, openSetup } from '../../../test/setup-flow';
import { SetupFlow, type SetupFlowProps } from './setup-flow';

const importedProfile: DiscoveredProfile = {
  name: 'captured-bundle',
  path: 'C:\\profiles\\captured-bundle\\manifest.jsonc',
};

const existingProfile: DiscoveredProfile = {
  name: 'existing-profile',
  path: 'C:\\profiles\\existing-profile.jsonc',
};

const laterImportedProfile: DiscoveredProfile = {
  name: 'later-bundle',
  path: 'C:\\profiles\\later-bundle\\manifest.jsonc',
};

const previewResult = {
  installed: 0,
  alreadyPresent: 0,
  appEvents: [],
  actions: [],
};

function makeProps(overrides: Partial<SetupFlowProps> = {}): SetupFlowProps {
  return {
    profiles: [existingProfile, importedProfile],
    recentlyImportedProfile: importedProfile,
    onRecentlyImportedConsumed: vi.fn(),
    onBack: vi.fn(),
    onOpenProfilesFolder: vi.fn(),
    onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
    onFileDrop: vi.fn(),
    onUnsupportedFiles: vi.fn(),
    onDeleteProfile: vi.fn(),
    isRunning: false,
    setupProgress: null,
    liveAppEvents: [],
    onApply: vi.fn(),
    ...overrides,
    onPreview: looks(overrides.onPreview ?? vi.fn().mockResolvedValue(previewResult)),
  };
}

function setupFlow(props: SetupFlowProps) {
  return <SetupFlow {...props} />;
}

const card = (name: string) => within(screen.getByTestId(`profile-card-${name}`));

describe('SetupFlow: a save that was just opened', () => {
  it('stands first and says so, and Endstate looks only once the person opens it', async () => {
    const onPreview = vi.fn().mockResolvedValue(previewResult);
    const onRecentlyImportedConsumed = vi.fn();
    const props = makeProps({ onPreview, onRecentlyImportedConsumed });
    const { rerender } = renderWithProviders(setupFlow(props));

    expect(card('captured-bundle').getByText('Just opened')).toBeVisible();
    expect(card('existing-profile').queryByText('Just opened')).toBeNull();
    expect(screen.getAllByTestId(/^profile-card-/)[0]).toBe(screen.getByTestId('profile-card-captured-bundle'));
    expect(onPreview).not.toHaveBeenCalled();

    await openSetup('captured-bundle');
    await waitFor(() => expect(onPreview).toHaveBeenCalledTimes(1));
    expect(onPreview).toHaveBeenCalledWith(importedProfile, {});
    expect(onRecentlyImportedConsumed).toHaveBeenCalledTimes(1);

    rerender(setupFlow({ ...props, recentlyImportedProfile: null }));
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    expect(screen.getByTestId('profile-card-captured-bundle')).toBeVisible();
    expect(screen.queryByText('Just opened')).toBeNull();
  });

  it('gives its place to the one that was opened after it, without a look at either', () => {
    const onPreview = vi.fn().mockResolvedValue(previewResult);
    const props = makeProps({ onPreview });
    const { rerender } = renderWithProviders(setupFlow(props));
    rerender(setupFlow({ ...props, profiles: [existingProfile, importedProfile, laterImportedProfile], recentlyImportedProfile: laterImportedProfile }));

    expect(card('captured-bundle').queryByText('Just opened')).toBeNull();
    expect(card('later-bundle').getByText('Just opened')).toBeVisible();
    expect(screen.getAllByTestId(/^profile-card-/)[0]).toBe(screen.getByTestId('profile-card-later-bundle'));
    expect(onPreview).not.toHaveBeenCalled();
  });

  it.each([
    ['after it was deleted', { profiles: [existingProfile] }],
    ['after the screen started again', { resetKey: 1 }],
  ])('is no news any more %s, and nothing looks', (_when, next) => {
    const onPreview = vi.fn().mockResolvedValue(previewResult);
    const props = makeProps({ onPreview, resetKey: 0 });
    const { rerender } = renderWithProviders(setupFlow(props));
    rerender(setupFlow({ ...props, recentlyImportedProfile: null, ...next }));
    expect(screen.queryByText('Just opened')).toBeNull();
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('asks for its deletion with the path and the name that the person reads', async () => {
    const onDeleteProfile = vi.fn();
    renderWithProviders(setupFlow(makeProps({ onDeleteProfile })));
    await aboutSave('captured-bundle', 'Delete it');
    expect(onDeleteProfile).toHaveBeenCalledWith(importedProfile.path, importedProfile.name);
  });

  it('is still there when the look at it fails, and no import failed', async () => {
    const previewError = new Error('Engine rejected capture provenance');
    const onPreview = vi.fn().mockRejectedValue(previewError);
    const onRecentlyImportedConsumed = vi.fn();
    const props = makeProps({ onPreview, onRecentlyImportedConsumed });
    const { rerender } = renderWithProviders(setupFlow(props));
    await openSetup('captured-bundle');

    expect(await screen.findByText(previewError.message)).toBeVisible();
    expect(screen.queryByText(/import failed/i)).toBeNull();
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onRecentlyImportedConsumed).toHaveBeenCalledTimes(1);

    rerender(setupFlow({ ...props, recentlyImportedProfile: null }));
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    expect(screen.getByTestId('profile-card-captured-bundle')).toBeVisible();
    expect(screen.queryByText('Just opened')).toBeNull();
  });
});

describe('SetupFlow: the saves on this computer', () => {
  it('keeps saying why there are none when the folder could not be read', () => {
    // The read failure used to show only as a toast; once it faded the list
    // claimed that there are no saves in a folder it never read.
    renderWithProviders(setupFlow(makeProps({
      profiles: [],
      recentlyImportedProfile: null,
      profilesReadError: "Couldn’t read the folder with your saves: Access is denied.",
    })));
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn’t read the folder with your saves: Access is denied.");
    expect(screen.queryByText('No saves here yet')).toBeNull();
  });

  it('takes a folder which does not exist yet for an empty one, not for one that it cannot read', () => {
    renderWithProviders(setupFlow(makeProps({
      profiles: [],
      recentlyImportedProfile: null,
      profilesFolderMissing: true,
    })));
    expect(screen.getByText('Nothing here yet')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('tells which save the person left, also when the page goes', async () => {
    const onSaveLeft = vi.fn();
    const { rerender, unmount } = renderWithProviders(setupFlow(makeProps({ onSaveLeft, saveToOpen: importedProfile })));
    await waitFor(() => expect(screen.queryByTestId('profile-card-existing-profile')).toBeNull());
    expect(onSaveLeft).not.toHaveBeenCalled();
    rerender(setupFlow(makeProps({ onSaveLeft, resetKey: 1 })));
    await waitFor(() => expect(onSaveLeft.mock.calls).toEqual([[importedProfile.path]]));
    await openSetup('existing-profile');
    unmount();
    expect(onSaveLeft.mock.calls).toEqual([[importedProfile.path], [existingProfile.path]]);
  });
});
