/** "Save this computer" in Manage is the promise of a new save, whatever the Save page still holds from before. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { capabilitiesOf } from './test/fake-setup-engine';
import { engine, installSetup, removeSetup } from './test/setup-app';
import { settled } from './test/save-page';
import type { Computer } from './test/save-engine/stand-in';
import { renderWithProviders, screen, waitFor } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());
// The button alone: what Manage says beside it has tests of its own.
vi.mock('./components/app/manage', async () => {
  const { Button } = await import('./components/ui/button');
  return { ManageScreen: ({ open, onSave }: { open: boolean; onSave: () => void }) => (open ? <Button onClick={onSave}>Save this computer</Button> : null) };
});

import App from './App';

const COMPUTER: Computer = { system: 'linux', flatpak: [['org.example.Mail', 'Example Mail']], apt: [], menu: [], fails: [], settings: {} };

describe('App: a new save from Manage', () => {
  afterEach(() => { vi.restoreAllMocks(); removeSetup(); localStorage.clear(); });

  it('looks at the computer again, and shows no receipt of an earlier save', async () => {
    const files: string[] = [];
    const capabilities = capabilitiesOf({ features: { captureNames: true } });
    installSetup({ apps: [] }, { computer: COMPUTER, capabilities: { ...capabilities, commands: { ...capabilities.commands, scan: { supported: true, flags: [] } } } as never, files });
    const core = (window as unknown as { __TAURI__: { core: { invoke: (command: string, args?: never) => Promise<unknown> } } }).__TAURI__.core;
    const real = core.invoke;
    core.invoke = (async (command: string, args?: { path?: string; destPath?: string }) => {
      if (command === 'check_file_exists') return files.includes(String(args?.path));
      if (command === 'copy_file' && args?.destPath) files.push(args.destPath);
      return real(command, args as never);
    }) as never;
    renderWithProviders(<App />);
    await userEvent.click(await screen.findByTestId('intent-save'));
    await settled();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByTestId('save-receipt', undefined, { timeout: 15_000 });
    const looks = engine.captures.length;

    // The command list goes to Manage and leaves the receipt where it is.
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.click(await screen.findByRole('button', { name: /Go to Manage/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save this computer' }));
    expect(screen.queryByTestId('save-receipt')).toBeNull();
    await waitFor(() => expect(engine.captures.length).toBe(looks + 1), { timeout: 15_000 });
    expect(await screen.findByRole('button', { name: 'Save' }, { timeout: 15_000 })).toBeVisible();
  }, 45_000);
});
