import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StorageLocation } from './storage-location';
import { invoke, browseStorageFolder, getProfilesDirectory } from '@/lib/tauri-bridge';
import { unsupportedSyncFolders } from '@/lib/storage-destination';
import { HostOsContext, type HostOs } from '@/lib/host-os';

vi.mock('@/lib/tauri-bridge', () => ({ invoke: vi.fn(), browseStorageFolder: vi.fn(), getProfilesDirectory: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getProfilesDirectory).mockResolvedValue('C:\\OneDrive\\Documents\\Endstate\\Setups');
  vi.mocked(invoke).mockResolvedValue([
    { provider: 'onedrive', status: 'detected', locations: [
      { id: 'one', provider: 'onedrive', label: 'OneDrive personal', path: 'C:\\OneDrive' },
      { id: 'two', provider: 'onedrive', label: 'OneDrive business', path: 'D:\\Work' },
    ] },
    { provider: 'google-drive', status: 'error', locations: [], message: 'Cannot read Google Drive account data' },
    { provider: 'dropbox', status: 'not-detected', locations: [] },
  ]);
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
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'folder', path: 'D:\\Exact path ' });
    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith({ kind: 'folder', path: 'E:\\My setups' }));
    fireEvent.click(screen.getByRole('radio', { name: /Documents \(default\)/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
  it('commits typed paths only on Enter or blur, and never clears to the default', () => {
    const onChange = vi.fn();
    render(<StorageLocation destination={{ kind: 'folder', path: 'D:\\Old' }} onChange={onChange} />);
    const box = screen.getByRole('textbox', { name: 'Custom storage folder' });
    for (const partial of ['D', 'D:', 'D:\\', 'D:\\Sync']) fireEvent.change(box, { target: { value: partial } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'folder', path: 'D:\\Sync' });
    fireEvent.change(box, { target: { value: '' } });
    fireEvent.blur(box);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(box).toHaveValue('D:\\Old');
    expect(screen.getByRole('radio', { name: /Documents \(default\)/ })).toHaveAttribute('aria-checked', 'false');
  });
  it('keeps unsupported providers visible and reports picker failures', async () => {
    vi.mocked(invoke).mockResolvedValue(unsupportedSyncFolders());
    vi.mocked(browseStorageFolder).mockRejectedValue(new Error('Picker unavailable'));
    render(<StorageLocation destination={null} onChange={vi.fn()} />);
    expect(await screen.findAllByText(/Automatic discovery is available on Windows/)).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Picker unavailable');
  });
  describe('a folder that is not a full path on this computer', () => {
    const renderOn = (os: HostOs, onChange = vi.fn()) => {
      render(<HostOsContext.Provider value={os}>
        <StorageLocation destination={null} onChange={onChange} />
      </HostOsContext.Provider>);
      return { onChange, box: screen.getByRole('textbox', { name: 'Custom storage folder' }) };
    };
    it.each([
      ['linux', 'C:\\Users\\x\\Documents\\Endstate'],
      ['linux', '\\\\server\\share\\setups'],
      ['linux', '~/Documents'],
      ['linux', 'file:///tmp/x'],
      ['linux', 'Documents'],
      ['darwin', 'C:\\Users\\x'],
      ['windows', '/tmp/x'],
      ['windows', 'Documents'],
      ['windows', 'file:///C:/x'],
    ] as const)('refuses %s: %s and says what to enter', async (os, value) => {
      const { onChange, box } = renderOn(os);
      fireEvent.change(box, { target: { value } });
      fireEvent.blur(box);
      expect(onChange).not.toHaveBeenCalled();
      expect(await screen.findByRole('alert')).toHaveTextContent(/isn't a full folder path/);
      fireEvent.change(box, { target: { value: os === 'windows' ? 'D:\\Sync' : '/srv/setups' } });
      expect(screen.queryByRole('alert')).toBeNull();
    });
    it.each([
      ['linux', '/home/x/Setups'],
      ['darwin', '/Users/x/Setups'],
      ['windows', 'C:\\Users\\x\\Documents\\Endstate'],
      ['windows', 'C:/Users/x/Setups'],
      ['windows', '\\\\server\\share\\setups'],
    ] as const)('keeps %s: %s', (os, value) => {
      const { onChange, box } = renderOn(os);
      fireEvent.change(box, { target: { value } });
      fireEvent.blur(box);
      expect(onChange).toHaveBeenCalledWith({ kind: 'folder', path: value });
    });
    it('names the default folder and the missing sync discovery in terms of this OS', async () => {
      vi.mocked(getProfilesDirectory).mockResolvedValue('/home/x/.local/share/endstate/profiles');
      vi.mocked(invoke).mockResolvedValue(unsupportedSyncFolders().map(p => ({ ...p, message: "Sync folders aren't detected automatically on Linux. Choose a custom folder." })));
      renderOn('linux');
      expect(await screen.findByText("Sync folders aren't detected automatically on Linux. Choose a custom folder.")).toBeVisible();
      expect(screen.getByRole('radio', { name: /Default folder/ })).toHaveAttribute('aria-checked', 'true');
      expect(screen.queryByText(/Documents/)).toBeNull();
      expect(screen.queryByText(/OneDrive:/)).toBeNull();
    });
  });
});
