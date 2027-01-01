/** The app hands the whole answer of the engine to Save: the page is the one of the answer, whatever the answer says. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { capabilitiesOf } from './test/fake-setup-engine';
import { engine, installSetup, removeSetup } from './test/setup-app';
import { card, flip, lines, offers, receipt, settled, tiles } from './test/save-page';
import { openOn } from './test/save-engine/walk';
import { standIn, type Answer, type Computer } from './test/save-engine/stand-in';
import { cleanup, renderWithProviders, screen, waitFor, within } from './test/test-utils';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());
const faults = vi.hoisted(() => ({ receipt: false }));
vi.mock('./components/app/save/save-receipt', async (load) => {
  const real = await load<typeof import('./components/app/save/save-receipt')>();
  return { ...real, SaveReceipt: (props: Parameters<typeof real.SaveReceipt>[0]) => {
    if (faults.receipt) throw new Error('a fault after the save');
    return real.SaveReceipt(props);
  } };
});

import App from './App';

/** Something of every part of an answer: a list that fails, settings without an app, packages in a count, an app without a place, a preference of two apps. */
const COMPUTER: Computer = {
  system: 'linux',
  flatpak: [['org.example.Mail', 'Example Mail'], ['org.example.Editor', 'Example Editor'], ['com.example.studio', 'Example Studio']],
  apt: ['example-editor', 'example-studio', 'example-tool'], menu: ['Example Clock'], fails: ['flatpak'],
  settings: { 'example-editor': 'there', 'example-suite': 'unreadable', 'example-notes': 'there', 'example-paint': 'there', 'example-tool': 'there', 'example-studio': 'there', 'example-templates': 'none' },
};
const WHOLE: Computer = { ...COMPUTER, menu: [], fails: [] };

const board = () => ({ offers: offers(), tiles: [...tiles().values()], lines: lines(), cards: [...tiles().keys()].map((name) => card(name).text) });

async function openApp(computer: Computer, { features = { captureNames: true }, without }: { features?: Record<string, unknown>; without?: keyof Answer } = {}) {
  installSetup({ apps: [] }, {
    computer, capabilities: capabilitiesOf({ features }),
    alter: (command, _args, data) => {
      if (command !== 'capture' || !without) return data;
      const { [without]: _left, ...rest } = data!;
      return rest;
    },
  });
  cleanup();
  renderWithProviders(<App />);
  await userEvent.click(await screen.findByTestId('intent-save'));
  return engine.captures;
}

describe('App: Save', () => {
  afterEach(() => {
    faults.receipt = false;
    vi.restoreAllMocks();
    removeSetup();
    localStorage.clear();
  });

  it.each([['with something of each part', COMPUTER], ['that could be read in full', WHOLE]])('shows the page of the whole answer, for a computer %s', async (_, computer) => {
    await openOn(computer, standIn);
    const expected = board();
    await openApp(computer);
    await settled();
    expect(board()).toEqual(expected);
  });

  it('says that it waits for another run of Endstate, and not that the capture starts', async () => {
    let end = () => {};
    const ends = new Promise<void>((resolve) => { end = resolve; });
    installSetup({ apps: [] }, {
      computer: WHOLE, capabilities: capabilitiesOf({ features: { captureNames: true } }),
      alterEvents: (command, _args, events) => (command === 'capture' ? [{ event: 'phase', phase: 'capture' }, { event: 'waiting', for: 'package-managers' }] : events),
      pause: (command) => (command === 'capture' ? ends : undefined),
    });
    renderWithProviders(<App />);
    await userEvent.click(await screen.findByTestId('intent-save'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Waiting for another run of Endstate' })).toBeVisible();
    try {
      // Manage waits for the same run, and is not on the screen.
      expect(within(screen.getByTestId('save-flow')).getByText('This screen goes on by itself when it is finished')).toBeVisible();
      for (const line of screen.getAllByText('This screen goes on by itself when it is finished')) if (!screen.getByTestId('save-flow').contains(line)) expect(line).not.toBeVisible();
      expect(document.querySelector('[data-look-card]')).toHaveAttribute('data-look-card', 'waits');
    } finally {
      // Otherwise the look stays at work for the tests after this one.
      end();
    }
    await settled();
  });

  it('says on that page what only one part of the answer says', async () => {
    await openApp(COMPUTER);
    await settled();
    expect(tiles().has('Settings of Example Suite')).toBe(true);
    expect(lines().join()).toContain("Endstate couldn't read Flatpak");
    expect(lines().join()).toContain('Example Clock');
  });

  it('sends what is left out, and shows the answer that wrote the file', async () => {
    const sent = await openApp(WHOLE);
    await settled();
    flip('Example Editor');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Replace it' }));
    await screen.findByTestId('save-receipt', undefined, { timeout: 15_000 });
    expect(sent).toEqual([[], ['flatpak:org.example.Editor', 'apps.example-editor']]);
    expect(receipt()).toMatchObject({ leftOut: ['Example Editor'], gone: {}, missing: {}, stillIn: {} });
  }, 20_000);

  it('says where the file is when the page breaks after it was written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await openApp(WHOLE);
    await settled();
    faults.receipt = true;
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Replace it' }));
    expect(await screen.findByRole('heading', { name: 'This screen stopped working' }, { timeout: 15_000 })).toBeVisible();
    await waitFor(() => expect(screen.getByTestId('screen-stopped')).toHaveTextContent(/Your save is written: \S*[\\/].+\.\w+ Endstate changes nothing on this computer now\./));
    expect(screen.getByTestId('screen-stopped')).not.toHaveTextContent(/look for the file|did not finish|change to your saves/);
  }, 20_000);

  it('says which part an engine does not send, and offers no save', async () => {
    await openApp(WHOLE, { without: 'modulesWithoutApp' });
    expect(await screen.findByText(/modulesWithoutApp/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it.each([
    ['bundled', 'The engine of Endstate is too old for this screen. Update Endstate.'],
    ['path', /^The engine that you chose in Settings is too old for this screen/],
  ])('does not look with a %s engine that is too old, and says what to update', async (engineMode, text) => {
    localStorage.setItem('tauri:endstate-gui-settings', JSON.stringify({ engineMode }));
    const sent = await openApp(WHOLE, { features: {} });
    expect(await screen.findByText(text)).toBeVisible();
    expect(sent).toEqual([]);
  });
});
