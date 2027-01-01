/** The list of saves beside an engine that takes long over a save file, and after a new save. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { capabilitiesOf } from './test/fake-setup-engine';
import { installSetup, removeSetup } from './test/setup-app';
import { settled } from './test/save-page';
import type { Computer } from './test/save-engine/stand-in';
import { renderWithProviders, screen, waitFor } from './test/test-utils';
import { forgetSaveFileAnswers } from './file-discovery';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const COMPUTER: Computer = {
  system: 'linux', flatpak: [['org.example.Mail', 'Example Mail'], ['org.example.Editor', 'Example Editor']],
  apt: ['example-editor', 'example-tool'], menu: [], fails: [], settings: { 'example-editor': 'there' },
};
const REFUSAL = 'The stand-in engine does not take this file.';

/** The app on a computer with these files, and each native command and engine command in its order. */
function start(files: string[], answerAboutSaves: Promise<void> | undefined, recoveryKeys: string[] = []) {
  const order: string[] = [];
  const kept = [...files];
  installSetup({ apps: [] }, {
    computer: COMPUTER, capabilities: capabilitiesOf({ features: { captureNames: true, profileArchives: true } }), files: kept,
    recorded: ((command: string) => command === 'profile' ? { data: { valid: false, errors: [{ code: 'X', message: REFUSAL }] }, events: [], error: undefined } : undefined) as never,
    pause: (command) => {
      order.push(`engine ${command}`);
      return command === 'profile' ? answerAboutSaves : undefined;
    },
  });
  const core = (window as unknown as { __TAURI__: { core: { invoke: (command: string, args?: never) => Promise<unknown> } } }).__TAURI__.core;
  const real = core.invoke;
  core.invoke = (async (command: string, args?: { path?: string; destPath?: string }) => {
    order.push(command);
    if (command === 'cleanup_capture_cache') return recoveryKeys;
    if (command === 'check_file_exists') return kept.includes(String(args?.path));
    if (command === 'copy_file' && args?.destPath) kept.push(args.destPath);
    return real(command, args as never);
  }) as never;
  return { order, kept };
}
const here = () => document.querySelector('section[aria-label="This computer"]')?.textContent ?? '';

describe('App: the list of saves', () => {
  afterEach(() => { vi.restoreAllMocks(); removeSetup(); localStorage.clear(); forgetSaveFileAnswers(); });

  it('has every row while the engine still reads a save, and then says what the engine said', async () => {
    let answer!: () => void;
    const { order } = start(['/test/profiles/fresh-pc.jsonc', '/test/profiles/work.endstate'], new Promise<void>((resolve) => { answer = resolve; }));
    renderWithProviders(<App />);
    await userEvent.click(await screen.findByTestId('intent-setup'));
    await waitFor(() => expect(order).toContain('engine profile'));

    expect(await screen.findByTestId('profile-card-fresh-pc')).toBeInTheDocument();
    expect(await screen.findByTestId('profile-card-work.endstate')).toBeInTheDocument();
    expect(here()).not.toContain('No saves here yet');
    expect(here()).not.toContain(REFUSAL);

    answer();
    await waitFor(() => expect(here()).toContain(REFUSAL));
  });

  it('empties the folder of captures before anything that the start waits for', async () => {
    const { order } = start(['/test/profiles/work.endstate'], new Promise<void>(() => {}));
    renderWithProviders(<App />);
    await waitFor(() => expect(order).toContain('remove_old_staged_saves'));
    expect(order.filter((one) => one === 'cleanup_capture_cache')).toHaveLength(1);
    expect(order.indexOf('cleanup_capture_cache')).toBeLessThan(order.indexOf('list_manifest_files'));
  });

  it('leads back to a recovery key that is still in a file, and never says that its account works (home, key-not-read)', async () => {
    start([], undefined, ['/cache/recovery-1.txt']);
    renderWithProviders(<App />);
    expect(await screen.findByText('Your recovery key is still in a file on this computer')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'See it' }));
    // The file of the pretend computer is empty.
    expect(await screen.findByText('Your recovery key is lost')).toBeVisible();
    expect(screen.getByText('An account can need this key if its password is lost')).toBeVisible();
    expect(screen.queryByText(/account works/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Go on' }));
    // The file is still there, and so is the line.
    await waitFor(() => expect(screen.queryByText('Your recovery key is lost')).toBeNull());
    expect(screen.getByText('Your recovery key is still in a file on this computer')).toBeVisible();
  });

  it('has the new save after a save', async () => {
    const { order, kept } = start([], undefined);
    renderWithProviders(<App />);
    await userEvent.click(await screen.findByTestId('intent-save'));
    await settled();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByTestId('save-receipt', undefined, { timeout: 15_000 });

    expect(kept).toHaveLength(1);
    await waitFor(() => expect(order.slice(order.lastIndexOf('copy_file'))).toContain('list_manifest_files'));
  }, 30_000);
});
