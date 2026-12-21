import { describe, it, expect, vi, beforeEach } from 'vitest';
import { deleteProfileFiles } from './profile-metadata';

vi.mock('./tauri-bridge', () => ({
  invoke: vi.fn(),
}));

describe('Profile Metadata - deleteProfileFiles', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hands the native delete both the profile and the setups folder that bounds it, so a bundle folder goes with its manifest', async () => {
    const { invoke } = await import('./tauri-bridge');
    const mockInvoke = invoke as ReturnType<typeof vi.fn>;
    mockInvoke.mockResolvedValue(null);

    await deleteProfileFiles('/home/test/Setups/editor/manifest.jsonc', '/home/test/Setups');

    expect(mockInvoke).toHaveBeenCalledTimes(1);
    expect(mockInvoke).toHaveBeenCalledWith('delete_profile', {
      path: '/home/test/Setups/editor/manifest.jsonc',
      profilesDir: '/home/test/Setups',
    });
  });

  it('lets a refused delete reach the caller', async () => {
    const { invoke } = await import('./tauri-bridge');
    (invoke as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('This setup is not in the setups folder'));
    await expect(deleteProfileFiles('/elsewhere/a.jsonc', '/home/test/Setups')).rejects.toThrow('not in the setups folder');
  });
});

describe('Profile Metadata - profilePathTaken', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('treats a sidecar left without its manifest as a taken name', async () => {
    const { invoke } = await import('./tauri-bridge');
    const { profilePathTaken } = await import('./profile-metadata');
    (invoke as ReturnType<typeof vi.fn>).mockImplementation(async (_cmd: string, args: { path: string }) =>
      args.path === 'C:\profiles\My_setup.meta.json');

    expect(await profilePathTaken('C:\profiles\My_setup.jsonc')).toBe(true);
    expect(await profilePathTaken('C:\profiles\Other.jsonc')).toBe(false);
  });
});
