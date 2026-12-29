import { createHash } from 'node:crypto';
import { act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capabilitiesOf } from './test/fake-setup-engine';
import { counts, openSettings } from './test/setup-flow';
import { renderWithProviders, screen, waitFor, within } from './test/test-utils';
import type { RunResult, StreamEvent, StreamingOptions } from './streaming-runner';
import type { AppSettings } from './settings';

const nativeWindow = vi.hoisted(() => ({
  listener: null as ((event: { payload: { type: string; paths?: string[] } }) => void) | null,
  unlisten: vi.fn(),
  onDragDropEvent: vi.fn(async (
    listener: (event: { payload: { type: string; paths?: string[] } }) => void,
  ) => {
    nativeWindow.listener = listener;
    return nativeWindow.unlisten;
  }),
}));

const nativeSaveDialog = vi.hoisted(() => vi.fn());

vi.mock('@tauri-apps/plugin-dialog', () => ({
  save: nativeSaveDialog,
}));

vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({
    onDragDropEvent: nativeWindow.onDragDropEvent,
  }),
}));

vi.mock('./lib/engine-exec', async () => {
  const actual = await vi.importActual<typeof import('./lib/engine-exec')>('./lib/engine-exec');
  return {
    ...actual,
    runEndstateOnce: vi.fn(async (_settings, command: string, args: string[] = []) => command === 'profile' && saveFileRefusal ? {
      success: false,
      error: { kind: 'command_failed', message: saveFileRefusal.message },
      envelope: { schemaVersion: '1.0', cliVersion: 'test', command, runId: 'test-profile', timestampUtc: '2026-07-19T00:00:00Z', success: false, data: null, error: saveFileRefusal },
      exitCode: 1,
    } : ({
      success: true,
      envelope: {
        schemaVersion: '1.0',
        cliVersion: 'test',
        command,
        runId: `test-${command}`,
        timestampUtc: '2026-07-19T00:00:00Z',
        success: true,
        data: command === 'capabilities'
          ? {
              commands: { capture: {}, report: {}, ...capabilitiesOf().commands },
              features: { ...capabilitiesOf().features, ...capabilitiesFeatures },
            }
          : command === 'plan' ? { manifest: { hash: 'hash-of-the-setup' } }
          : command === 'profile' && args[0] === 'validate' ? { valid: true, errors: [] } : {},
        error: null,
      },
      stdout: '',
      stderr: '',
      exitCode: 0,
    })),
  };
});

import App from './App';
import { runEndstateOnce } from './lib/engine-exec';

let discoveredProfilePaths: string[];
let nativeImportCompletion: Promise<string> | null;
let profileManifestText: string;
let capabilitiesFeatures: Record<string, unknown>;
let deleteRefusal: string | null;
/** What the folder of the saves says in place of its list once a save file has its name there. */
let listRefusalOnceKept: string | null;
let listRefusal: string | null;
/** What the engine answers to every question about a save file, when it refuses. */
let saveFileRefusal: { code: string; message: string; remediation?: string } | null;
let choiceWrites: Array<{ profileKey: string; apps: unknown }>;

async function runSuccessfulPreview<T>(): Promise<RunResult<T>> {
  return {
    exitCode: 0,
    envelope: {
      schemaVersion: '1.0',
      cliVersion: 'test',
      command: 'apply',
      runId: 'native-drop-preview',
      timestampUtc: '2026-07-19T00:00:00Z',
      success: true,
      data: {
        counts: { installed: 1, alreadyInstalled: 0, failed: 0, skippedFiltered: 0 },
        items: [],
        actions: [],
      } as T,
      error: null,
    },
    stdout: '',
    stderr: '',
    ndjsonEvents: [],
  };
}

async function runPreviewWithSynthesizedSettingsRow<T>(
  _settings: AppSettings,
  _command: string,
  _args: string[],
  _onEvent: (event: StreamEvent) => void,
  options?: StreamingOptions,
): Promise<RunResult<T>> {
  const eventBase = {
    version: 1,
    runId: 'provenance-preview',
    timestamp: '2026-07-29T00:00:00Z',
  };
  options?.onNdjsonEvent?.({
    ...eventBase,
    event: 'item',
    id: 'manual-demo',
    driver: 'manual',
    status: 'present',
    reason: 'already_installed',
    name: 'Manual demo app',
  });
  options?.onNdjsonEvent?.({
    ...eventBase,
    event: 'item',
    id: 'settings-only',
    driver: 'manual',
    status: 'present',
    reason: 'already_installed',
    name: 'Settings-only module',
  });

  return {
    exitCode: 0,
    envelope: {
      schemaVersion: '1.0',
      cliVersion: 'test',
      command: 'apply',
      runId: 'provenance-preview',
      timestampUtc: '2026-07-29T00:00:00Z',
      success: true,
      data: {
        actions: [
          { id: 'manual-demo', name: 'Manual demo app', ref: null, driver: 'manual', status: 'present', selected: true },
          { id: 'settings-only', name: 'Settings-only module', ref: null, driver: 'manual', status: 'present', standsFor: 'apps.settings-only', selected: true },
        ],
        restoreModulesAvailable: [
          { id: 'apps.settings-only', displayName: 'Settings-only module', entryCount: 1 },
        ],
        restoreEntries: [{ type: 'copy', module: 'apps.settings-only', source: './configs/settings-only/settings.json', target: 'C:\\test\\settings.json', selected: true }],
      } as T,
      error: null,
    },
    stdout: '',
    stderr: '',
    ndjsonEvents: [],
  };
}

type User = ReturnType<typeof userEvent.setup>;
const SAVE_COPY = 'C:\\test\\profiles\\.endstate-import-1-0.endstate';
const STORED_SAVE = 'C:\\test\\profiles\\capture_1.endstate';
const A2 = 'Endstate does not look for commands in the settings of a save. Use a save only from someone you trust.';
/** The native commands of an import that the app has called, in their order. */
const importCommands = () => vi.mocked((window as unknown as { __TAURI__: { core: { invoke: (command: string) => unknown } } }).__TAURI__.core.invoke).mock.calls
  .map(([command]) => command).filter((command) => /^(stage_save|keep_staged|discard_staged|import_|extract_zip|create_directory$|ensure_dir$)/.test(command));
/** What the app has asked the engine about a save file. */
const saveFileQuestions = () => vi.mocked(runEndstateOnce).mock.calls.filter(([, command]) => command === 'profile').map(([, , args]) => args);
async function dropSaveFile(path = 'C:\\Downloads\\capture.endstate') {
  renderWithProviders(<App />);
  await screen.findByTestId('intent-save');
  await waitFor(() => expect(nativeWindow.onDragDropEvent).toHaveBeenCalledTimes(1));
  act(() => {
    nativeWindow.listener?.({ payload: { type: 'drop', paths: [path] } });
  });
}

const openSave = async (user: User) => user.click(within(await screen.findByTestId('profile-card-existing-profile')).getAllByRole('button')[0]);
/** What else a person can do with a save is behind "About this save", when it is open. */
async function askToDelete(user: User) {
  await openSave(user);
  await user.click(await screen.findByRole('button', { name: 'About this save' }));
  // What the look asked for is not what the deletion does.
  choiceWrites = [];
  await user.click(await screen.findByRole('button', { name: 'Delete it' }));
}

describe('App native profile drag ownership', () => {
  beforeEach(() => {
    nativeWindow.listener = null;
    nativeWindow.unlisten.mockReset();
    nativeWindow.onDragDropEvent.mockClear();
    discoveredProfilePaths = ['C:\\test\\profiles\\existing-profile.jsonc'];
    nativeImportCompletion = null;
    profileManifestText = JSON.stringify({ apps: [{ id: 'existing-profile' }] });
    capabilitiesFeatures = {};
    deleteRefusal = null;
    listRefusalOnceKept = null;
    listRefusal = null;
    saveFileRefusal = null;
    vi.mocked(runEndstateOnce).mockClear();
    choiceWrites = [];
    nativeSaveDialog.mockReset();
    nativeSaveDialog.mockResolvedValue(null);

    Object.defineProperty(window, '__TAURI_INTERNALS__', {
      configurable: true,
      value: {},
    });
    Object.defineProperty(window, '__TAURI__', {
      configurable: true,
      value: {
        core: {
          invoke: vi.fn(async (command: string, args?: { path?: string }) => {
            if (command === 'get_default_profiles_directory') return 'C:\\test\\profiles';
            if (command === 'get_capture_cache_directory') return 'C:\\test\\capture-cache';
            if (command === 'list_manifest_files') {
              if (listRefusal) throw new Error(listRefusal);
              return discoveredProfilePaths;
            }
            if (command === 'validate_profile') {
              return { valid: true, errors: [], summary: { name: 'profile', version: 1, appCount: 1 } };
            }
            if (command === 'check_file_exists') return !!args?.path && discoveredProfilePaths.includes(args.path);
            if (command === 'read_text_file') return profileManifestText;
            if (command === 'create_directory') return null;
            if (command === 'setup_destination_choices') {
              choiceWrites.push(args as unknown as { profileKey: string; apps: unknown });
              return { apps: {}, path: null };
            }
            if (command === 'delete_profile') {
              if (deleteRefusal) throw new Error(deleteRefusal);
              const path = args?.path;
              if (path) discoveredProfilePaths = discoveredProfilePaths.filter((candidate) => candidate !== path);
              return null;
            }
            if (command === 'stage_save_file') return SAVE_COPY;
            if (command === 'discard_staged_save') return null;
            if (command === 'keep_staged_save') {
              discoveredProfilePaths = [...discoveredProfilePaths, STORED_SAVE];
              listRefusal = listRefusalOnceKept;
              return STORED_SAVE;
            }
            if (command === 'import_profile') {
              const importedPath = nativeImportCompletion
                ? await nativeImportCompletion
                : 'C:\\test\\profiles\\dropped-profile.jsonc';
              discoveredProfilePaths = [...discoveredProfilePaths, importedPath];
              return importedPath;
            }
            return null;
          }),
        },
        event: {
          listen: vi.fn(async () => vi.fn()),
        },
      },
    });
    window.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: runSuccessfulPreview,
    };
  });

  afterEach(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    Reflect.deleteProperty(window, '__TAURI__');
    Reflect.deleteProperty(window, '__ENDSTATE_MOCK_ENGINE__');
  });

  it('shows supported Tauri v2 drag feedback on landing and cleans up its owner on unmount', async () => {
    const view = renderWithProviders(<App />);

    await screen.findByTestId('intent-save');
    await waitFor(() => expect(nativeWindow.onDragDropEvent).toHaveBeenCalledTimes(1));

    act(() => {
      nativeWindow.listener?.({
        payload: { type: 'enter', paths: ['C:\\Downloads\\capture.zip'] },
      });
    });
    expect(screen.getByTestId('native-profile-drop-feedback')).toHaveTextContent('Drop to open it');

    act(() => {
      nativeWindow.listener?.({ payload: { type: 'over' } });
    });
    expect(screen.getByTestId('native-profile-drop-feedback')).toHaveTextContent('Drop to open it');

    view.unmount();
    expect(nativeWindow.unlisten).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('native-profile-drop-feedback')).not.toBeInTheDocument();
  });

  it('returns an idle Setup preview to the visible profile list before importing a native drop', async () => {
    const user = userEvent.setup();
    let finishImport!: (path: string) => void;
    nativeImportCompletion = new Promise((resolve) => {
      finishImport = resolve;
    });
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    await openSave(user);
    await screen.findByRole('button', { name: 'Done' });
    expect(screen.queryByTestId('drop-zone')).not.toBeInTheDocument();

    act(() => { nativeWindow.listener?.({ payload: { type: 'enter', paths: ['C:\\Downloads\\dropped-profile.jsonc'] } }); });
    expect(screen.getByTestId('native-profile-drop-feedback')).toHaveTextContent('Drop to open it');
    act(() => {
      nativeWindow.listener?.({
        payload: { type: 'drop', paths: ['C:\\Downloads\\dropped-profile.jsonc'] },
      });
    });
    expect(screen.queryByTestId('native-profile-drop-feedback')).toBeNull();

    await screen.findByTestId('drop-zone');
    expect(screen.getByTestId('profile-import-progress')).toHaveTextContent('Opening the file');
    expect(screen.queryByTestId('setup-flow-back')).toBeNull();
    expect(screen.queryByTestId('profile-card-dropped-profile')).not.toBeInTheDocument();

    act(() => {
      finishImport('C:\\test\\profiles\\dropped-profile.jsonc');
    });

    const importedCard = await screen.findByTestId('profile-card-dropped-profile');
    expect(importedCard).toHaveTextContent('Just opened');
    expect(within(importedCard).getByRole('button', { name: /Just opened/ })).toBeEnabled();
    expect(screen.queryByTestId('profile-import-progress')).not.toBeInTheDocument();
    expect(screen.getByTestId('setup-flow-back')).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument();
  });

  it('keeps Setup profile choices separate from the saved capture profile', async () => {
    const user = userEvent.setup();
    localStorage.setItem('tauri:endstate-gui-settings', JSON.stringify({
      selectedProfileName: null,
      dryRunDefaultCorrected: true,
    }));
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    await openSave(user);
    await screen.findByRole('button', { name: 'Done' });

    const stored = JSON.parse(localStorage.getItem('tauri:endstate-gui-settings') ?? '{}');
    expect(stored.selectedProfileName).toBeNull();
  });

  it('separates engine-synthesized settings rows from authored manual apps', async () => {
    const user = userEvent.setup();
    profileManifestText = JSON.stringify({ apps: [{ id: 'manual-demo' }] });
    window.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: runPreviewWithSynthesizedSettingsRow,
    };
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    await openSave(user);
    await screen.findByRole('group', { name: 'In this setup' });

    expect(counts()).toEqual(['1 already here']);
    await openSettings();
    expect(within(screen.getByRole('list', { name: 'Settings in this setup' })).getAllByRole('listitem').map((row) => row.textContent))
      .toEqual(['Settings-only moduleThis save has only its settings, not the app']);
  });

  it('clears a deliberately deleted capture profile instead of switching profiles', async () => {
    const user = userEvent.setup();
    discoveredProfilePaths = [
      'C:\\test\\profiles\\existing-profile.jsonc',
      'C:\\test\\profiles\\other-profile.jsonc',
    ];
    localStorage.setItem('tauri:endstate-gui-settings', JSON.stringify({
      selectedProfileName: 'existing-profile',
      dryRunDefaultCorrected: true,
    }));
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    await screen.findByTestId('profile-card-existing-profile');
    await askToDelete(user);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(screen.queryByTestId('profile-card-existing-profile')).not.toBeInTheDocument());
    expect(screen.queryByTestId('profile-missing-modal')).not.toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem('tauri:endstate-gui-settings') ?? '{}');
    expect(stored.selectedProfileName).toBeNull();
  });

  it('tells the person when a setup cannot be deleted, and keeps what was not deleted', async () => {
    const user = userEvent.setup();
    deleteRefusal = 'Endstate has no permission to remove it. Check the folder\'s permissions and try again.';
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    await screen.findByTestId('profile-card-existing-profile');
    await askToDelete(user);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));

    expect(await screen.findByText(`Couldn't delete “existing-profile”: ${deleteRefusal}`)).toBeInTheDocument();
    // The save is still open, and in the list.
    await user.click(await screen.findByTestId('setup-flow-back'));
    expect(screen.getByTestId('profile-card-existing-profile')).toBeInTheDocument();
    expect(choiceWrites).toEqual([]);
  });

  it('removes the destination choices saved for a setup once it is deleted', async () => {
    const user = userEvent.setup();
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    await screen.findByTestId('profile-card-existing-profile');
    await askToDelete(user);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(screen.queryByTestId('profile-card-existing-profile')).not.toBeInTheDocument());
    const expectedKey = createHash('sha256').update('C:\\test\\profiles\\existing-profile.jsonc').digest('hex');
    expect(choiceWrites).toEqual([{ profileKey: expectedKey, apps: {} }]);
  });

  it('keeps a pending native import visible across every global navigation route', async () => {
    const user = userEvent.setup();
    let finishImport!: (path: string) => void;
    nativeImportCompletion = new Promise((resolve) => {
      finishImport = resolve;
    });
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    await openSave(user);
    await screen.findByRole('button', { name: 'Done' });

    act(() => {
      nativeWindow.listener?.({
        payload: { type: 'drop', paths: ['C:\\Downloads\\dropped-profile.jsonc'] },
      });
    });

    await screen.findByTestId('profile-import-progress');

    // The screen has no way out until the save is here. The keys and the commands stay closed too.
    expect(screen.queryByTitle('Settings')).toBeNull();
    expect(screen.queryByTestId('setup-flow-back')).toBeNull();

    fireEvent.keyDown(window, { key: ',', ctrlKey: true });
    expect(screen.getByTestId('profile-import-progress')).toBeVisible();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await user.click(await screen.findByRole('button', { name: /Go to Home/i }));
    expect(screen.getByTestId('profile-import-progress')).toBeVisible();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await user.click(await screen.findByRole('button', { name: /Undo changes/i }));
    expect(screen.getByTestId('profile-import-progress')).toBeVisible();

    act(() => {
      finishImport('C:\\test\\profiles\\dropped-profile.jsonc');
    });

    const importedCard = await screen.findByTestId('profile-card-dropped-profile');
    expect(importedCard).toHaveTextContent('Just opened');
    expect(within(importedCard).getByRole('button', { name: /Just opened/ })).toBeEnabled();
    expect(screen.queryByText('Undo the changes from a setup')).not.toBeInTheDocument();
  });

  it('adds a dropped save file through the engine, and says its stored name and what Endstate does not look for', async () => {
    capabilitiesFeatures = { profileArchives: true };
    await dropSaveFile();

    expect(await screen.findByText(`Endstate added “capture_1.endstate”. ${A2}`)).toBeInTheDocument();
    expect(importCommands().filter((command) => !/dir/.test(command))).toEqual(['stage_save_file', 'keep_staged_save']);
    expect(saveFileQuestions()[0]).toEqual(['inspect', SAVE_COPY]);
    // The list comes after the words: the file is added whatever the list then shows.
    await waitFor(() => expect(saveFileQuestions()).toContainEqual(['validate', STORED_SAVE]));
    expect(await screen.findByTestId('profile-card-capture_1.endstate')).toHaveTextContent('Just opened');
    expect(screen.queryByText(/is ready to open/)).not.toBeInTheDocument();
  });

  it('shows a save that lies in the folder of the saves already, and does not add it once more', async () => {
    capabilitiesFeatures = { profileArchives: true };
    discoveredProfilePaths = [...discoveredProfilePaths, STORED_SAVE];
    await dropSaveFile(STORED_SAVE);

    await waitFor(() => expect(screen.getByTestId('profile-card-capture_1.endstate')).toHaveTextContent('Just opened'));
    expect(importCommands().filter((command) => /save_file|save_bytes|staged/.test(command) && command !== 'remove_old_staged_saves')).toEqual([]);
    expect(screen.queryByText(/Endstate added/)).not.toBeInTheDocument();
  });

  it('says that it added a save file also when the folder cannot be listed after the file has its name', async () => {
    capabilitiesFeatures = { profileArchives: true };
    listRefusalOnceKept = 'The folder cannot be read';
    await dropSaveFile();

    expect(await screen.findByText(`Endstate added “capture_1.endstate”. ${A2}`)).toBeInTheDocument();
    const invoked = () => vi.mocked((window as unknown as { __TAURI__: { core: { invoke: (command: string) => unknown } } }).__TAURI__.core.invoke).mock.calls.map(([command]) => command);
    await waitFor(() => expect(invoked().slice(invoked().indexOf('keep_staged_save'))).toContain('list_manifest_files'));
    // What the list says is its own. Nothing takes back that the file was added.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(screen.queryByText(/can’t be opened/)).not.toBeInTheDocument();
    expect(importCommands().filter((command) => !/dir/.test(command))).toEqual(['stage_save_file', 'keep_staged_save']);
  });

  it('says that it added a plain setup file, without the sentence about a save', async () => {
    capabilitiesFeatures = { profileArchives: true };
    renderWithProviders(<App />);
    await screen.findByTestId('intent-save');
    await waitFor(() => expect(nativeWindow.onDragDropEvent).toHaveBeenCalledTimes(1));
    act(() => {
      nativeWindow.listener?.({ payload: { type: 'drop', paths: ['C:\\Downloads\\dropped-profile.jsonc'] } });
    });

    expect(await screen.findByText('Endstate added “dropped-profile.jsonc”')).toBeInTheDocument();
    expect(screen.queryByText(new RegExp(A2))).not.toBeInTheDocument();
    expect(saveFileQuestions()).toEqual([]);
  });

  it.each([
    ['bundled', {}, 'The engine of Endstate is too old for save files. Update Endstate.'],
    ['bundled', { profileArchives: false }, 'The engine of Endstate is too old for save files. Update Endstate.'],
    ['path', {}, 'The engine that you chose in Settings is too old for save files. Update it, or choose the bundled one in Settings.'],
  ])('writes nothing for a save file when the %s engine is too old for one (%j): %s', async (engineMode, features, sentence) => {
    localStorage.setItem('tauri:endstate-gui-settings', JSON.stringify({ engineMode, dryRunDefaultCorrected: true }));
    capabilitiesFeatures = features;
    await dropSaveFile();

    expect(await screen.findByText(sentence)).toBeInTheDocument();
    expect(importCommands()).toEqual([]);
    expect(saveFileQuestions()).toEqual([]);
    expect(screen.queryByText(/Endstate added/)).not.toBeInTheDocument();
  });

  it('removes the copy of a save file that the engine refuses, and says so in the words of the engine', async () => {
    capabilitiesFeatures = { profileArchives: true };
    saveFileRefusal = { code: 'MANIFEST_PARSE_ERROR', message: 'The stand-in engine does not take this file.', remediation: 'Give the stand-in engine another file.' };
    await dropSaveFile();

    // The words stay on the page until another file comes, and a screen reader hears them.
    const said = await screen.findByTestId('setup-file-refused');
    expect(said).toHaveAttribute('role', 'alert');
    expect(said).toHaveTextContent("“capture.endstate” can’t be opened: The stand-in engine does not take this file. Give the stand-in engine another file.");
    expect(importCommands().filter((command) => !/dir/.test(command))).toEqual(['stage_save_file', 'discard_staged_save']);
    expect(saveFileQuestions()).toEqual([['inspect', SAVE_COPY]]);
    expect(screen.queryByTestId('profile-card-capture_1.endstate')).not.toBeInTheDocument();

    saveFileRefusal = null;
    act(() => { nativeWindow.listener?.({ payload: { type: 'drop', paths: ['C:\\Downloads\\other.endstate'] } }); });
    expect(await screen.findByText(/Endstate added/)).toBeInTheDocument();
    expect(screen.queryByTestId('setup-file-refused')).not.toBeInTheDocument();
  });

  it('shows a save file in the folder with the message of the engine that refuses it, and lets the person delete only that file', async () => {
    const user = userEvent.setup();
    capabilitiesFeatures = { profileArchives: true };
    saveFileRefusal = { code: 'MANIFEST_PARSE_ERROR', message: 'The stand-in engine does not take this file.' };
    discoveredProfilePaths = ['C:\\test\\profiles\\existing-profile.jsonc', 'C:\\test\\profiles\\broken.endstate'];
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    const card = await screen.findByTestId('profile-card-broken.endstate');
    expect(card).toHaveTextContent('The stand-in engine does not take this file.');
    expect(saveFileQuestions()).toContainEqual(['validate', 'C:\\test\\profiles\\broken.endstate']);
    expect(screen.getByTestId('profile-card-existing-profile')).toBeInTheDocument();
  });

  it('tells two saves with one name in two folders apart', async () => {
    const user = userEvent.setup();
    const said = vi.spyOn(console, 'error');
    capabilitiesFeatures = { profileArchives: true };
    discoveredProfilePaths = ['C:\\test\\profiles\\work.endstate', 'C:\\test\\profiles\\sub\\work.endstate'];
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    expect(await screen.findAllByTestId('profile-card-work.endstate')).toHaveLength(2);
    expect(said.mock.calls.filter(([text]) => String(text).includes('same key'))).toEqual([]);
    said.mockRestore();
  });

  it('shows on a save file in the folder that the engine is too old for it, and asks the engine nothing about it', async () => {
    const user = userEvent.setup();
    discoveredProfilePaths = ['C:\\test\\profiles\\existing-profile.jsonc', 'C:\\test\\profiles\\work.zip'];
    renderWithProviders(<App />);

    await user.click(await screen.findByTestId('intent-setup'));
    expect(await screen.findByTestId('profile-card-work.zip')).toHaveTextContent('The engine of Endstate is too old for save files. Update Endstate.');
    expect(saveFileQuestions()).toEqual([]);
  });

  it('removes at its start the copies that an earlier import left behind', async () => {
    renderWithProviders(<App />);
    await screen.findByTestId('intent-save');
    const invoke = vi.mocked((window as unknown as { __TAURI__: { core: { invoke: (command: string, args?: unknown) => unknown } } }).__TAURI__.core.invoke);
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('remove_old_staged_saves', { profilesDir: 'C:\\test\\profiles' }));
  });
});
