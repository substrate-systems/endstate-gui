/** Undo after the app was closed: the run that a setup saved gives the undo its name and its run id. */
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, renderWithProviders, screen, waitFor } from './test/test-utils';
import { capabilitiesOf } from './test/fake-setup-engine';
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
      const { commands, features } = capabilitiesOf();
      const data = command === 'plan' ? { manifest: { hash: 'hash-of-the-setup' } } : command !== 'capabilities' ? {} : {
        commands: { capture: {}, report: {}, ...commands, revert: { supported: true, flags: ['--dry-run'] } },
        features, platform: { os: host.os },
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
  await user.click(await screen.findByRole('button', { name: /^fresh-pc/ }));
  await user.click(await screen.findByRole('button', { name: 'Install 1 app' }));
  await screen.findByRole('heading', { name: '1 app is ready to use' });
  cleanup();
}

async function undoChanges() {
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
            actions: [{ id: 'cog', ref: 'org.example.Cog', driver: 'nix', name: 'Cog', selected: true, status: dryRun ? 'to_install' : 'installed' }],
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
  expect(await screen.findByRole('heading', { name: 'Undo your last setup?' })).toBeVisible();
  expect(screen.getByText('“fresh-pc”, 1m ago. 1 app leaves this computer.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Undo 1 app' }));
  expect(await screen.findByText('1 setting was put back')).toBeInTheDocument();
  expect(host.calls.filter((call) => !call.includes('--dry-run'))).toEqual([
    ['generations'], ['rollback', '--run-id', NEW_RUN, '--enable-restore', '--confirm'], ['revert'],
  ]);
});

it('undoes only settings on Windows, and names the setup there too', async () => {
  host.os = 'windows';
  await applySetup();
  const user = await undoChanges();
  expect(await screen.findByText('1 setting will be restored to how it was before your last setup (“fresh-pc”, 1m ago)')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Undo 1 setting' }));
  // On Windows no undo removes the program, so the screen says how to.
  const titles = await screen.findAllByText('The settings are back');
  expect(titles.some((title) => title.closest('[data-type="success"]'))).toBe(true);
  expect(screen.getByText('This undo does not cover apps or app preferences. To remove an app, use Windows Settings.')).toBeInTheDocument();
  await waitFor(() => expect(host.calls).toEqual([['revert', '--dry-run'], ['revert', '--dry-run'], ['revert']]));
});
