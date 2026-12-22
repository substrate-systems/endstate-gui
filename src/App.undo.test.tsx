/** Undo after the app was closed: the run that a setup saved gives the undo its name and its run id. */
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, renderWithProviders, screen, waitFor } from './test/test-utils';
import { NEW_RUN, UndoEngine } from './test/undo-engine';

const host = vi.hoisted(() => ({ os: 'linux', calls: [] as string[][], undo: undefined as unknown }));

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => {
  const actual = await vi.importActual<typeof import('./lib/engine-exec')>('./lib/engine-exec');
  const envelope = (command: string, data: unknown) => ({
    schemaVersion: '1.0', cliVersion: 'test', command, runId: `test-${command}`, timestampUtc: '2026-12-22T00:00:00Z', success: true, data, error: null,
  });
  return {
    ...actual,
    runEndstateOnce: vi.fn(async (_settings, command: string, args: string[] = []) => {
      const undo = host.undo as UndoEngine;
      if (['revert', 'rollback', 'generations'].includes(command)) host.calls.push([command, ...args]);
      if (command === 'revert') return undo.revert(args.includes('--dry-run'));
      if (command === 'rollback') return undo.rollback(args[args.indexOf('--run-id') + 1], args.includes('--dry-run'));
      if (command === 'generations') return undo.generations();
      const data = command !== 'capabilities' ? {} : {
        commands: { capture: {}, report: {}, apply: { supported: true, flags: ['--only'] }, revert: { supported: true, flags: ['--dry-run'] } },
        features: {}, platform: { os: host.os },
      };
      return { success: true, envelope: envelope(command, data), stdout: '', stderr: '', exitCode: 0 };
    }),
  };
});

import App from './App';

const PROFILE = '/test/profiles/fresh-pc.jsonc';
let files: Map<string, string>;

/** The host keeps the files that the app writes, so a second start of the app finds them. */
async function invoke(command: string, args: Record<string, string> = {}) {
  if (command === 'get_default_profiles_directory') return '/test/profiles';
  if (command === 'get_capture_cache_directory') return '/test/capture-cache';
  if (command === 'list_manifest_files') return [PROFILE];
  if (command === 'validate_profile') return { valid: true, errors: [], summary: { name: 'profile', version: 1, appCount: 1 } };
  if (command === 'check_file_exists') return true;
  if (command === 'read_text_file') return JSON.stringify({ apps: [{ id: 'cog' }] });
  if (command === 'write_text_file') files.set(args.path, args.content);
  if (command === 'list_saved_runs') {
    const runs = [...files].filter(([path]) => path.startsWith(args.runsDirectory) && path.endsWith(args.summaryFile))
      .map(([path, content]) => ({ runId: path.split('/').slice(-2)[0], summary: JSON.parse(content) }));
    return { runs, total: runs.length };
  }
  return null;
}

async function applySetup() {
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByTestId('intent-setup'));
  await user.click(await screen.findByTestId('profile-card-fresh-pc'));
  await screen.findByText('Preview complete');
  await user.click(screen.getByRole('button', { name: 'Apply changes' }));
  await screen.findByText('Setup complete');
  return user;
}

/** The app is closed after the setup and starts again. */
async function undoChanges() {
  cleanup();
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByTestId('intent-setup'));
  await user.click(await screen.findByRole('button', { name: 'Undo changes' }));
  return user;
}

beforeEach(() => {
  files = new Map();
  host.calls = [];
  host.undo = new UndoEngine([{ id: NEW_RUN, apps: ['org.example.Cog'], files: ['/home/example/.cogrc'] }]);
  vi.useFakeTimers({ now: new Date('2026-12-21T08:01:00Z'), toFake: ['Date'] });
  Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
  Object.defineProperty(window, '__TAURI__', { configurable: true, value: { core: { invoke }, event: { listen: vi.fn(async () => vi.fn()) } } });
  window.__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: async (_settings, _command, args) => {
      const dryRun = args.includes('--dry-run');
      return {
        exitCode: 0, stdout: '', stderr: '', ndjsonEvents: [],
        envelope: {
          schemaVersion: '1.0', cliVersion: 'test', command: 'apply', runId: 'apply-command', timestampUtc: '2026-12-21T08:00:00Z', success: true, error: null,
          data: {
            dryRun, outcome: dryRun ? 'preview' : 'complete', summary: { total: 1, success: 1, skipped: 0, failed: 0 },
            actions: [{ id: 'cog', ref: 'org.example.Cog', driver: 'nix', name: 'Cog', status: dryRun ? 'to_install' : 'installed' }],
            ...(dryRun ? {} : { stateRunId: NEW_RUN }),
          } as never,
        },
      };
    },
  };
});

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
  Reflect.deleteProperty(window, '__TAURI__');
  Reflect.deleteProperty(window, '__ENDSTATE_MOCK_ENGINE__');
  localStorage.clear();
});

it('names the last setup after a restart and undoes both of its parts by its run id', async () => {
  host.os = 'linux';
  await applySetup();
  const user = await undoChanges();
  expect(await screen.findByText('Undo your last setup (fresh-pc, 1m ago)')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Confirm undo' }));
  expect(await screen.findByText('1 setting was put back.')).toBeInTheDocument();
  expect(host.calls.filter((call) => !call.includes('--dry-run'))).toEqual([
    ['generations'], ['rollback', '--run-id', NEW_RUN, '--enable-restore', '--confirm'], ['revert'],
  ]);
});

it('undoes only settings on Windows, and names the setup there too', async () => {
  host.os = 'windows';
  await applySetup();
  const user = await undoChanges();
  expect(await screen.findByText('1 setting will be restored to how it was before your last setup (fresh-pc, 1m ago)')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  // The app was closed since the setup, and on Windows this undo does not remove the program.
  expect((await screen.findAllByText('Partly undone')).length).toBeGreaterThan(0);
  expect(screen.queryByText('Undone')).toBeNull();
  await waitFor(() => expect(host.calls).toEqual([['revert', '--dry-run'], ['revert', '--dry-run'], ['revert']]));
});

it('says on Windows, where this undo removes no program, that the settings are back and how to remove the apps', async () => {
  host.os = 'windows';
  const user = await applySetup();
  await user.click(screen.getByTestId('setup-flow-back'));
  await user.click(await screen.findByRole('button', { name: 'Undo changes' }));
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  expect(await screen.findByText('The apps of this setup stay installed. To remove them, use Windows Settings.')).toBeInTheDocument();
  const titles = await screen.findAllByText('Settings undone');
  expect(titles.some((title) => title.closest('[data-type="success"]'))).toBe(true);
  expect(screen.queryByText('Partly undone')).toBeNull();
});
