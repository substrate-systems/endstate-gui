/** The list of saves beside an engine that takes long over a save file, and after a new save. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { capabilitiesOf } from './test/fake-setup-engine';
import { installSetup, removeSetup } from './test/setup-app';
import { settled } from './test/save-page';
import type { Computer } from './test/save-engine/stand-in';
import { act, fireEvent, renderWithProviders, screen, waitFor } from './test/test-utils';
import { KEY_WORDS } from './test/recovery-key';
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

const WORDS = KEY_WORDS.join(' ');
const KEY_LINE = 'Your recovery key is still in a file on this computer';
/** What the files of the sign-ups hold. An error is the answer of the computer, and a file without one is gone. */
const keyTexts = new Map<string, string | Error>();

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
    if (command === 'read_text_file' && args?.path?.startsWith('/cache/')) {
      const text = keyTexts.get(args.path) ?? new Error('File does not exist');
      if (text instanceof Error) throw text;
      return text;
    }
    if (command === 'check_file_exists') return kept.includes(String(args?.path));
    if (command === 'copy_file' && args?.destPath) kept.push(args.destPath);
    return real(command, args as never);
  }) as never;
  return { order, kept };
}
const here = () => document.querySelector('section[aria-label="This computer"]')?.textContent ?? '';

describe('App: the list of saves', () => {
  afterEach(() => { vi.restoreAllMocks(); removeSetup(); localStorage.clear(); forgetSaveFileAnswers(); keyTexts.clear(); });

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
    keyTexts.set('/cache/recovery-1.txt', WORDS);
    start([], undefined, ['/cache/recovery-1.txt']);
    renderWithProviders(<App />);
    expect(await screen.findByText(KEY_LINE)).toBeVisible();
    // The window had the focus all the time, so the page that opens is the first to see it.
    keyTexts.set('/cache/recovery-1.txt', '');
    await userEvent.click(screen.getByRole('button', { name: 'See it' }));
    expect(await screen.findByText('Your recovery key is lost')).toBeVisible();
    expect(screen.getByText('An account can need this key if its password is lost')).toBeVisible();
    expect(screen.queryByText(/account works/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Go on' }));
    // Nothing can be read in that file, so no line says that a key is in it.
    await waitFor(() => expect(screen.queryByText('Your recovery key is lost')).toBeNull());
    expect(screen.queryByText('Your recovery key is still in a file on this computer')).toBeNull();
  });

  it.each<[string, string | Error]>([
    ['deletes', new Error('File does not exist')], ['empties', ''], ['puts something else into', new Error('File is not text')],
  ])('has no line for a key whose file the person %s, when the window gets the focus again (home)', async (_, now) => {
    keyTexts.set('/cache/recovery-1.txt', WORDS).set('/cache/recovery-2.txt', WORDS);
    start([], undefined, ['/cache/recovery-1.txt', '/cache/recovery-2.txt']);
    renderWithProviders(<App />);
    expect(await screen.findByText('2 recovery keys are still in files on this computer')).toBeVisible();
    keyTexts.set('/cache/recovery-1.txt', now);
    fireEvent.focus(window);
    expect(await screen.findByText(KEY_LINE)).toBeVisible();
    keyTexts.set('/cache/recovery-2.txt', now);
    fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByText(KEY_LINE)).toBeNull());
    // Back from the bin: the line is true again.
    keyTexts.set('/cache/recovery-2.txt', WORDS);
    fireEvent.focus(window);
    expect(await screen.findByText(KEY_LINE)).toBeVisible();
  });

  it('looks at the file of a key again when the start page opens, and keeps the line for one that is only shut (home)', async () => {
    keyTexts.set('/cache/recovery-1.txt', new Error('Failed to read file: in use'));
    start([], undefined, ['/cache/recovery-1.txt']);
    const user = userEvent.setup();
    renderWithProviders(<App />);
    expect(await screen.findByText(KEY_LINE)).toBeVisible();
    fireEvent.focus(window);
    await act(async () => {});
    expect(screen.getByText(KEY_LINE)).toBeVisible();

    await user.click(screen.getByTestId('intent-setup'));
    await screen.findByRole('heading', { name: 'Set up from what?' });
    keyTexts.delete('/cache/recovery-1.txt');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByTestId('intent-setup');
    await act(async () => {});
    expect(screen.queryByText(KEY_LINE)).toBeNull();
  });

  it('has no line after the person deletes the file that Endstate could not delete (home, key)', async () => {
    keyTexts.set('/cache/recovery-1.txt', WORDS);
    start([], undefined, ['/cache/recovery-1.txt']);
    const { core } = (window as unknown as { __TAURI__: { core: { invoke: (command: string, args?: never) => Promise<unknown> } } }).__TAURI__;
    const before = core.invoke;
    core.invoke = (async (command: string, args?: never) => {
      if (command === 'delete_file_silent') throw new Error('in use');
      return before(command, args);
    }) as never;
    vi.mocked((await import('@tauri-apps/plugin-dialog')).save).mockResolvedValue('/keys/copy.txt');
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await user.click(await screen.findByRole('button', { name: 'See it' }));
    await user.click(await screen.findByRole('button', { name: 'Save to file' }));
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'I have kept my recovery key' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'I have kept my recovery key' }));
    expect(await screen.findByText(KEY_LINE)).toBeVisible();

    keyTexts.delete('/cache/recovery-1.txt');
    fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByText(KEY_LINE)).toBeNull());
  });

  it('names the account of each leftover key, and deletes only the file whose key was kept (home, key)', async () => {
    const { order } = start([], undefined, ['/cache/recovery-1-aaa.txt', '/cache/recovery-2-bbb.txt']);
    const { core } = (window as unknown as { __TAURI__: { core: { invoke: (command: string, args?: never) => Promise<unknown> } } }).__TAURI__;
    const before = core.invoke;
    const deleted: string[] = [];
    core.invoke = (async (command: string, args?: { path?: string }) => {
      const path = String(args?.path);
      if (command === 'read_text_file' && deleted.includes(path)) throw new Error('File does not exist');
      if (command === 'read_text_file' && path.startsWith('/cache/')) {
        return `# Made on 2026-03-0${path.includes('aaa') ? '1' : '2'} 10:00 for ${path.includes('aaa') ? 'first' : 'second'}@example.com\n\n${WORDS}\n`;
      }
      if (command === 'delete_file_silent') { deleted.push(path); return undefined; }
      if (command === 'write_text_file') return undefined;
      return before(command, args as never);
    }) as never;
    const asked = vi.mocked((await import('@tauri-apps/plugin-dialog')).save).mockResolvedValue('/keys/copy.txt');
    asked.mockClear();
    const user = userEvent.setup();

    renderWithProviders(<App />);
    expect(await screen.findByText('2 recovery keys are still in files on this computer')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'See it' }));
    expect(await screen.findByText('For first@example.com, made on 1 March 2026')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save to file' }));
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'I have kept my recovery key' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'I have kept my recovery key' }));

    expect(await screen.findByText('Your recovery key is still in a file on this computer')).toBeVisible();
    expect(deleted).toEqual(['/cache/recovery-1-aaa.txt']);
    await user.click(screen.getByRole('button', { name: 'See it' }));
    expect(await screen.findByText('For second@example.com, made on 2 March 2026')).toBeVisible();
    expect(screen.getByRole('button', { name: 'I have kept my recovery key' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Save to file' }));
    await waitFor(() => expect(asked.mock.calls.map(([options]) => options?.defaultPath)).toEqual([
      'endstate-recovery-key-first@example.com-2026-03-01-aaa.txt', 'endstate-recovery-key-second@example.com-2026-03-02-bbb.txt',
    ]));
    expect(order).not.toContain('delete_file_silent');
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
