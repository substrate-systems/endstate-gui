import { useState } from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StorageLocation } from './storage-location';
import { invoke, browseStorageFolder, getProfilesDirectory } from '@/lib/tauri-bridge';
import { unsupportedSyncFolders, type StorageDestination } from '@/lib/storage-destination';
import { HostOsContext } from '@/lib/host-os';

vi.mock('@/lib/tauri-bridge', () => ({ invoke: vi.fn(), browseStorageFolder: vi.fn(), getProfilesDirectory: vi.fn() }));
const DISCOVERED = [
  { provider: 'onedrive', status: 'detected', locations: [
    { id: 'one', provider: 'onedrive', label: 'OneDrive personal', path: 'C:\\OneDrive' },
    { id: 'two', provider: 'onedrive', label: 'OneDrive business', path: 'D:\\Work' },
  ] },
  { provider: 'google-drive', status: 'error', locations: [], message: 'Cannot read Google Drive account data' },
  { provider: 'dropbox', status: 'not-detected', locations: [] },
];
/** The host makes the typed folder and answers null, or answers the one plain line that refuses it. */
const hostSays = (problem: string | null, discovery: unknown = DISCOVERED) =>
  vi.mocked(invoke).mockImplementation(async (command: string) => (command === 'prepare_storage_folder' ? problem : discovery) as never);
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getProfilesDirectory).mockResolvedValue('C:\\OneDrive\\Documents\\Endstate\\Setups');
  hostSays(null);
});
describe('Storage location', () => {
  it('keeps the default null and labels OneDrive Known Folder Move truthfully', async () => {
    const onChange = vi.fn();
    render(<StorageLocation destination={null} onChange={onChange} />);
    expect(await screen.findByText('Synced with OneDrive')).toBeVisible();
    expect(screen.getByRole('radio', { name: /Documents \(default\)/ })).toHaveAttribute('aria-checked', 'true');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/aren't encrypted by Endstate/)).toBeVisible();
  });
  it('lists both accounts and selects the Endstate folder without invoking backup', async () => {
    const onChange = vi.fn();
    render(<StorageLocation destination={null} onChange={onChange} />);
    fireEvent.click(await screen.findByRole('radio', { name: /OneDrive business/ }));
    expect(onChange).toHaveBeenCalledWith({ kind: 'folder', path: 'D:\\Work\\Endstate' });
    expect(screen.getByText(/Cannot read Google Drive account data/)).toBeVisible();
    expect(screen.getByText(/Dropbox: Not detected/)).toBeVisible();
    expect(vi.mocked(invoke).mock.calls.map(([cmd]) => cmd)).toEqual(['discover_sync_folders']);
  });
  it('retains exact custom text and allows browsing and switching back to default', async () => {
    const onChange = vi.fn();
    vi.mocked(browseStorageFolder).mockResolvedValue('E:\\My setups');
    render(<StorageLocation destination={{ kind: 'folder', path: 'Z:\\Unavailable' }} onChange={onChange} />);
    expect(screen.getByRole('textbox', { name: 'Custom storage folder' })).toHaveValue('Z:\\Unavailable');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'D:\\Exact path ' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(screen.getByRole('textbox'));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ kind: 'folder', path: 'D:\\Exact path ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ kind: 'folder', path: 'E:\\My setups' }));
    fireEvent.click(screen.getByRole('radio', { name: /Documents \(default\)/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
  describe('the Custom folder radio', () => {
    // On Linux and macOS discovery is unsupported, so the group is the default folder and the custom folder.
    const onUnix = async () => {
      hostSays(null, unsupportedSyncFolders());
      render(<StorageLocation destination={null} onChange={vi.fn()} />);
      await screen.findAllByText(/Automatic discovery is available on Windows/);
      return { custom: screen.getByRole('radio', { name: 'Custom folder' }), box: screen.getByRole('textbox', { name: 'Custom storage folder' }) };
    };
    it('keeps focus on the radio when an arrow key moves onto it', async () => {
      const { custom, box } = await onUnix();
      const user = userEvent.setup();
      screen.getByRole('radio', { name: /Default folder|Documents \(default\)/ }).focus();
      await user.keyboard('{ArrowDown}');
      expect(custom).toHaveFocus();
      expect(box).not.toHaveFocus();
    });
    it('moves focus into the text box when a click chooses it', async () => {
      const { custom, box } = await onUnix();
      await userEvent.setup().click(custom);
      expect(box).toHaveFocus();
    });
  });
  it('commits typed paths only on Enter or blur, and never clears to the default', async () => {
    const onChange = vi.fn();
    render(<StorageLocation destination={{ kind: 'folder', path: 'D:\\Old' }} onChange={onChange} />);
    const box = screen.getByRole('textbox', { name: 'Custom storage folder' });
    for (const partial of ['D', 'D:', 'D:\\', 'D:\\Sync']) fireEvent.change(box, { target: { value: partial } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'folder', path: 'D:\\Sync' });
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.blur(box);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(box).toHaveValue('D:\\Old');
    expect(screen.getByRole('radio', { name: /Documents \(default\)/ })).toHaveAttribute('aria-checked', 'false');
  });
  it('keeps unsupported providers visible and reports picker failures', async () => {
    hostSays(null, unsupportedSyncFolders());
    vi.mocked(browseStorageFolder).mockRejectedValue(new Error('Picker unavailable'));
    render(<StorageLocation destination={null} onChange={vi.fn()} />);
    expect(await screen.findAllByText(/Automatic discovery is available on Windows/)).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Picker unavailable');
  });
  describe('a typed folder is checked by the host', () => {
    const REFUSAL = "That isn't a full folder path. Enter one that starts with /, like /home/you/Setups.";
    const typeInto = (value: string) => {
      const box = screen.getByRole('textbox', { name: 'Custom storage folder' });
      fireEvent.change(box, { target: { value } });
      fireEvent.blur(box);
      return box;
    };
    it.each(['Documents', '~/Documents', 'file:///tmp/x', 'C:\\Users\\x\\Documents\\Endstate'])(
      'shows the host refusal for %s and does not keep it', async value => {
        const onChange = vi.fn();
        hostSays(REFUSAL);
        render(<StorageLocation destination={null} onChange={onChange} />);
        const box = typeInto(value);
        expect(await screen.findByRole('alert')).toHaveTextContent(REFUSAL);
        expect(vi.mocked(invoke)).toHaveBeenCalledWith('prepare_storage_folder', { path: value });
        expect(onChange).not.toHaveBeenCalled();
        hostSays(null);
        fireEvent.change(box, { target: { value: '/srv/setups' } });
        expect(screen.queryByRole('alert')).toBeNull();
      });
    it('keeps the Default folder selected after the host refuses a typed folder', async () => {
      hostSays('That path is a file, not a folder. Enter a folder instead.');
      render(<StorageLocation destination={null} onChange={vi.fn()} />);
      typeInto('/home/x/setup.endstate');
      expect(await screen.findByRole('alert')).toHaveTextContent('That path is a file, not a folder.');
      expect(screen.getByRole('radio', { name: /Default folder|Documents \(default\)/ })).toHaveAttribute('aria-checked', 'true');
      expect(screen.getByRole('radio', { name: 'Custom folder' })).toHaveAttribute('aria-checked', 'false');
    });
    it('selects Custom folder only once the host has kept the folder', async () => {
      const Harness = () => {
        const [destination, setDestination] = useState<StorageDestination | null>(null);
        return <StorageLocation destination={destination} onChange={setDestination} />;
      };
      render(<Harness />);
      typeInto('/home/x/Setups');
      await waitFor(() => expect(screen.getByRole('radio', { name: 'Custom folder' })).toHaveAttribute('aria-checked', 'true'));
      expect(screen.getByRole('radio', { name: /Documents \(default\)/ })).toHaveAttribute('aria-checked', 'false');
    });
    it('checks a folder picked with Browse the way it checks a typed one', async () => {
      const onChange = vi.fn();
      hostSays(REFUSAL);
      vi.mocked(browseStorageFolder).mockResolvedValue('/home/x/setup.app');
      render(<StorageLocation destination={null} onChange={onChange} />);
      fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(REFUSAL);
      expect(vi.mocked(invoke)).toHaveBeenCalledWith('prepare_storage_folder', { path: '/home/x/setup.app' });
      expect(onChange).not.toHaveBeenCalled();
    });
    describe('after a refused typed path, the field never shows a path that is not the folder in use unless an alert says why', () => {
      const IN_USE = '/home/x/Setups';
      const REFUSED = '/etc/endstate';
      const refusedTypedPath = async () => {
        hostSays(null);
        render(<StorageLocation destination={{ kind: 'folder', path: IN_USE }} onChange={vi.fn()} />);
        const box = screen.getByRole('textbox', { name: 'Custom storage folder' });
        hostSays('Endstate cannot save setups in that folder. Choose another.');
        fireEvent.change(box, { target: { value: REFUSED } });
        fireEvent.blur(box);
        await screen.findByRole('alert');
        return box as HTMLInputElement;
      };
      it('keeps the alert when the picker is cancelled', async () => {
        const box = await refusedTypedPath();
        vi.mocked(browseStorageFolder).mockResolvedValue(null);
        fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
        await waitFor(() => expect(browseStorageFolder).toHaveBeenCalled());
        await waitFor(() => expect(box.value === IN_USE || screen.queryByRole('alert') !== null).toBe(true));
        expect(screen.getByRole('radio', { name: 'Custom folder' })).toHaveAttribute('aria-checked', 'true');
      });
      it('shows the folder in use when the picker picks it', async () => {
        const box = await refusedTypedPath();
        hostSays(null);
        vi.mocked(browseStorageFolder).mockResolvedValue(IN_USE);
        fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
        await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
        expect(box.value).toBe(IN_USE);
      });
      it('shows the picked folder beside the refusal of that folder', async () => {
        const box = await refusedTypedPath();
        vi.mocked(browseStorageFolder).mockResolvedValue('/proc/endstate');
        fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
        await waitFor(() => expect(box.value).toBe('/proc/endstate'));
        expect(screen.getByRole('alert')).toHaveTextContent('Endstate cannot save setups');
      });
    });
    it('keeps a folder the host accepts, exactly as typed', async () => {
      const onChange = vi.fn();
      render(<StorageLocation destination={null} onChange={onChange} />);
      typeInto('/home/x/Setups');
      await waitFor(() => expect(onChange).toHaveBeenCalledWith({ kind: 'folder', path: '/home/x/Setups' }));
      expect(screen.queryByRole('alert')).toBeNull();
    });
    it('keeps nothing and says so when the host cannot be asked', async () => {
      const onChange = vi.fn();
      vi.mocked(invoke).mockImplementation(async (command: string) => {
        if (command === 'prepare_storage_folder') throw new Error('Endstate is not reachable');
        return DISCOVERED as never;
      });
      render(<StorageLocation destination={null} onChange={onChange} />);
      typeInto('/home/x/Setups');
      expect(await screen.findByRole('alert')).toHaveTextContent('Endstate is not reachable');
      expect(onChange).not.toHaveBeenCalled();
    });
    it('names the default folder and the missing sync discovery in terms of this OS', async () => {
      vi.mocked(getProfilesDirectory).mockResolvedValue('/home/x/.local/share/endstate/profiles');
      hostSays(null, unsupportedSyncFolders().map(p => ({ ...p, message: "Sync folders aren't detected automatically on Linux. Choose a custom folder." })));
      render(<HostOsContext.Provider value="linux">
        <StorageLocation destination={null} onChange={vi.fn()} />
      </HostOsContext.Provider>);
      expect(await screen.findByText("Sync folders aren't detected automatically on Linux. Choose a custom folder.")).toBeVisible();
      expect(screen.getByRole('radio', { name: /Default folder/ })).toHaveAttribute('aria-checked', 'true');
      expect(screen.queryByText(/Documents/)).toBeNull();
      expect(screen.queryByText(/OneDrive:/)).toBeNull();
    });
  });
});
