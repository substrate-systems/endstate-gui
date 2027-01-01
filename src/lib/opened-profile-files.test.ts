import { describe, expect, it, vi } from 'vitest';
import {
  createOpenedFilesHandler,
  savesElsewhereFromArgv,
  selectProfilePathsFromArgv,
  unsupportedFileNamesFromArgv,
} from './opened-profile-files';
import { createProfileImportCoordinator } from './native-profile-drop';

function dependencies(overrides: { isRunning?: () => boolean } = {}) {
  return {
    isRunning: overrides.isRunning ?? (() => false),
    coordinator: createProfileImportCoordinator(),
    openSetup: vi.fn(),
    importPaths: vi.fn().mockResolvedValue(undefined),
    onBlocked: vi.fn(),
    onUnsupportedFiles: vi.fn(),
    onSavesElsewhere: vi.fn(),
  };
}

describe('selectProfilePathsFromArgv', () => {
  it('selects a capture bundle handed over by the file association', () => {
    expect(selectProfilePathsFromArgv(['C:\\Downloads\\work.endstate'])).toEqual([
      'C:\\Downloads\\work.endstate',
    ]);
  });

  it('selects a bare manifest, matching every other import surface', () => {
    expect(selectProfilePathsFromArgv(['C:\\Downloads\\work.jsonc'])).toEqual([
      'C:\\Downloads\\work.jsonc',
    ]);
  });

  it('still accepts the legacy .zip bundle name', () => {
    expect(selectProfilePathsFromArgv(['C:\\Downloads\\work.zip'])).toEqual([
      'C:\\Downloads\\work.zip',
    ]);
  });

  it('takes no address for a file, also when it ends like a save', () => {
    expect(selectProfilePathsFromArgv(['endstate://open/work.endstate', 'endstate:work.endstate', 'smb://server/work.endstate'])).toEqual([]);
  });

  it('matches the extension case-insensitively', () => {
    expect(selectProfilePathsFromArgv(['C:\\Downloads\\WORK.ENDSTATE'])).toEqual([
      'C:\\Downloads\\WORK.ENDSTATE',
    ]);
  });

  it('ignores the updater relaunch flag', () => {
    expect(selectProfilePathsFromArgv(['--updated'])).toEqual([]);
  });

  it('ignores an option whose value happens to end in a profile extension', () => {
    expect(selectProfilePathsFromArgv(['--config=C:\\dev\\settings.json'])).toEqual([]);
  });

  it('ignores an empty argv', () => {
    expect(selectProfilePathsFromArgv([])).toEqual([]);
  });

  it('ignores a path that names no profile', () => {
    expect(selectProfilePathsFromArgv(['C:\\Downloads\\notes.txt'])).toEqual([]);
  });

  it('ignores our own executable path, should argv[0] ever reach it', () => {
    // Rust strips argv[0] before handing arguments over. This is the second
    // line of defence: an .exe is not a profile, so it cannot be imported even
    // if that strip were wrong.
    expect(
      selectProfilePathsFromArgv([
        'C:\\Program Files\\Endstate\\endstate.exe',
        'C:\\Downloads\\work.endstate',
      ]),
    ).toEqual(['C:\\Downloads\\work.endstate']);
  });

  it('keeps only the profile operands when flags and files are mixed', () => {
    expect(
      selectProfilePathsFromArgv([
        '--updated',
        'C:\\Downloads\\work.endstate',
        'C:\\Downloads\\readme.md',
      ]),
    ).toEqual(['C:\\Downloads\\work.endstate']);
  });
});

describe('unsupportedFileNamesFromArgv', () => {
  it('names a file that is not a profile, on either path style', () => {
    expect(unsupportedFileNamesFromArgv(['/home/user/notes.txt', 'C:\\Downloads\\readme.md'])).toEqual([
      'notes.txt',
      'readme.md',
    ]);
  });

  it('skips options and a profile, which are not unsupported files', () => {
    expect(unsupportedFileNamesFromArgv(['--updated', '/home/user/work.endstate'])).toEqual([]);
  });

  it('skips a deep link, whose token must not reach a message', () => {
    expect(unsupportedFileNamesFromArgv(['endstate://claim?token=abc123', 'endstate:claim?token=abc123', 'endstate:x.endstate'])).toEqual([]);
  });

  it('names a save on another computer, which has an address and no path', () => {
    expect(savesElsewhereFromArgv(['smb://server/my%20work.endstate', 'endstate:x.endstate', 'C:\\work.endstate'])).toEqual(['my work.endstate']);
  });
});

describe('createOpenedFilesHandler', () => {
  it('opens the Set up flow and imports the opened bundle', async () => {
    const deps = dependencies();

    createOpenedFilesHandler(deps)(['C:\\Downloads\\work.endstate']);

    expect(deps.openSetup).toHaveBeenCalledTimes(1);
    expect(deps.importPaths).toHaveBeenCalledWith(['C:\\Downloads\\work.endstate']);
    expect(deps.onBlocked).not.toHaveBeenCalled();
  });

  it('opens a save with a password that has the name of another file', async () => {
    const deps = { ...dependencies(), lockedAmong: vi.fn(async () => ['/mail/photo.jpg']) };
    createOpenedFilesHandler(deps)(['--updated', 'endstate://claim?token=x', '/mail/photo.jpg']);
    await vi.waitFor(() => expect(deps.importPaths).toHaveBeenCalledWith(['/mail/photo.jpg']));
    expect(deps.lockedAmong).toHaveBeenCalledWith(['/mail/photo.jpg']);
    expect(deps.onUnsupportedFiles).not.toHaveBeenCalled();
  });

  it('does nothing at all for argv that names no profile', () => {
    const deps = dependencies();

    createOpenedFilesHandler(deps)(['--updated']);

    expect(deps.openSetup).not.toHaveBeenCalled();
    expect(deps.importPaths).not.toHaveBeenCalled();
    // Critically: no error toast either. A stray flag is not a failed import.
    expect(deps.onBlocked).not.toHaveBeenCalled();
  });

  it('tolerates a missing payload from the warm-start event', () => {
    const deps = dependencies();

    createOpenedFilesHandler(deps)(undefined);

    expect(deps.importPaths).not.toHaveBeenCalled();
    expect(deps.onBlocked).not.toHaveBeenCalled();
  });

  it('refuses and explains while a run is in progress', () => {
    const deps = dependencies({ isRunning: () => true });

    createOpenedFilesHandler(deps)(['C:\\Downloads\\work.endstate']);

    expect(deps.importPaths).not.toHaveBeenCalled();
    expect(deps.openSetup).not.toHaveBeenCalled();
    expect(deps.onBlocked).toHaveBeenCalledTimes(1);
  });

  it('refuses a second bundle while the first import still holds the lease', () => {
    const deps = dependencies();
    let finishFirst!: () => void;
    deps.importPaths.mockReturnValueOnce(
      new Promise<void>(resolve => {
        finishFirst = resolve;
      }),
    );
    const handleOpenedFiles = createOpenedFilesHandler(deps);

    handleOpenedFiles(['C:\\Downloads\\first.endstate']);
    handleOpenedFiles(['C:\\Downloads\\second.endstate']);

    expect(deps.importPaths).toHaveBeenCalledTimes(1);
    expect(deps.onBlocked).toHaveBeenCalledTimes(1);

    finishFirst();
  });

  it('releases the lease when the import fails, so the next open still works', async () => {
    const deps = dependencies();
    deps.importPaths.mockRejectedValueOnce(new Error('unreadable bundle'));
    const handleOpenedFiles = createOpenedFilesHandler(deps);

    handleOpenedFiles(['C:\\Downloads\\broken.endstate']);
    await Promise.resolve();
    await Promise.resolve();

    handleOpenedFiles(['C:\\Downloads\\good.endstate']);

    expect(deps.importPaths).toHaveBeenNthCalledWith(2, ['C:\\Downloads\\good.endstate']);
  });

  it('tells the person when the opened file is not a profile', () => {
    const deps = dependencies();

    createOpenedFilesHandler(deps)(['/home/user/notes.txt']);

    expect(deps.onUnsupportedFiles).toHaveBeenCalledWith(['notes.txt']);
    expect(deps.openSetup).not.toHaveBeenCalled();
    expect(deps.importPaths).not.toHaveBeenCalled();
  });

  it('imports the profile and reports the other file when both are opened', () => {
    const deps = dependencies();

    createOpenedFilesHandler(deps)(['/home/user/work.endstate', '/home/user/notes.txt']);

    expect(deps.importPaths).toHaveBeenCalledWith(['/home/user/work.endstate']);
    expect(deps.onUnsupportedFiles).toHaveBeenCalledWith(['notes.txt']);
  });
});
