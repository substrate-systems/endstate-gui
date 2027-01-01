/** Undo after the app was closed: the run that a setup saved gives the undo its name and its run id. */
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderWithProviders, screen, waitFor } from './test/test-utils';
import { capabilitiesOf } from './test/fake-setup-engine';
import { NEW_RUN, UndoEngine } from './test/undo-engine';
import { leaving } from './test/undo-page';
import { isAtWork } from './lib/computer-state';

const host = vi.hoisted(() => ({ os: 'linux', keepsHistory: false, calls: [] as string[][], undo: undefined as unknown }));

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
        commands: { capture: {}, report: {}, ...(host.keepsHistory && { scan: { supported: true }, saves: { supported: true } }), ...commands, revert: { supported: true, flags: ['--dry-run'] } },
        features, platform: { os: host.os },
      };
      return { success: true, envelope: envelope(command, data), stdout: '', stderr: '', exitCode: 0 };
    }),
  };
});

import App from './App';

const COG = `data:image/png;base64,${btoa('the picture of Cog')}`;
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
  host.keepsHistory = false;
  host.undo = new UndoEngine([{ id: NEW_RUN, apps: ['org.example.Cog'], files: ['/home/example/.cogrc'] }]);
  vi.useFakeTimers({ now: new Date('2026-12-21T08:01:00Z'), toFake: ['Date'] });
  Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
  Object.defineProperty(window, '__TAURI__', { configurable: true, value: { core: { invoke }, event: { listen: vi.fn(async () => vi.fn()) } } });
  window.__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: async (_settings, command, args) => {
      if (command === 'saves') {
        const envelope = { schemaVersion: '1.0', cliVersion: 'test', command, runId: 'saves', timestampUtc: '2026-12-21T08:00:00Z', success: true, error: null, data: { history: [], unanswered: [], settings: 'none' } as never };
        return { exitCode: 0, stdout: '', stderr: '', ndjsonEvents: [], envelope };
      }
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
  expect(screen.getByText('“fresh-pc”, 1m ago')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Undo this setup' }));
  expect(await screen.findByText('1 setting')).toBeInTheDocument();
  expect(host.calls.filter((call) => !call.includes('--dry-run'))).toEqual([
    ['generations'], ['rollback', '--run-id', NEW_RUN, '--enable-restore', '--confirm'], ['revert'],
  ]);
});

it.each([['linux', 'Undo this setup'], ['windows', 'Undo the settings']])('undo: is at work from its first part to its last on %s, so that no restart of Endstate fits between them', async (os, button) => {
  host.os = os;
  await applySetup();
  const user = await undoChanges();
  expect(isAtWork()).toBe(false);
  const undo = host.undo as UndoEngine;
  const revert = undo.revert.bind(undo);
  const atWork: [boolean, boolean][] = [];
  undo.revert = (dryRun) => { atWork.push([dryRun, isAtWork()]); return revert(dryRun); };
  await user.click(await screen.findByRole('button', { name: button }));
  await waitFor(() => expect(atWork).toHaveLength(2));
  // The engine looks once more before it takes the settings back.
  expect(atWork).toEqual([[true, true], [false, true]]);
  await waitFor(() => expect(isAtWork()).toBe(false));
});

it('undoes only settings on Windows, and names the setup there too', async () => {
  host.os = 'windows';
  await applySetup();
  const user = await undoChanges();
  expect(await screen.findByText('1 setting will be restored to how it was before your last setup (“fresh-pc”, 1m ago)')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Undo the settings' }));
  // On Windows no undo removes the program, so the screen says how to.
  const titles = await screen.findAllByText('The settings are back');
  expect(titles.some((title) => title.closest('[data-type="success"]'))).toBe(true);
  expect(screen.getByText('This undo does not cover apps or app preferences. To remove an app, use Windows Settings.')).toBeInTheDocument();
  await waitFor(() => expect(host.calls).toEqual([['revert', '--dry-run'], ['revert', '--dry-run'], ['revert']]));
});

/** The app after a restart, with its history open. */
async function openHistory() {
  host.keepsHistory = true;
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByRole('button', { name: 'History' }));
  return user;
}

it('undo: takes a setup back from the history, comes back to it, and says there that it went back', async () => {
  host.os = 'linux';
  await applySetup();
  const user = await openHistory();
  expect(await screen.findByRole('heading', { level: 2, name: 'Set up from fresh-pc' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Undo this setup' }));
  expect(await screen.findByRole('heading', { name: 'Undo the setup from fresh-pc?' })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Set up from fresh-pc' })).toBeVisible();
  expect(host.calls.filter((call) => call.includes('--confirm'))).toEqual([]);

  await user.click(screen.getByRole('button', { name: 'Undo this setup' }));
  await user.click(await screen.findByRole('button', { name: 'Undo this setup' }));
  await screen.findByRole('heading', { name: 'The apps are back to how they were' });
  expect(host.calls.filter((call) => call.includes('--confirm') || call.join() === 'revert')).toEqual([['rollback', '--run-id', NEW_RUN, '--enable-restore', '--confirm'], ['revert']]);
  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(await screen.findByRole('region', { name: /^Set up from fresh-pc, .*, 1 app\. Undone$/ })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Undo this setup' })).toBeNull();
});

it('undo: gives each app the name that the setup kept, also after a restart', async () => {
  host.os = 'linux';
  host.undo = new UndoEngine([{ id: NEW_RUN, apps: ['org.example.cog'] }]);
  files.set('/test/profiles/Runs/one/summary.json', JSON.stringify({
    runId: 'one', stateRunId: NEW_RUN, command: 'apply', mode: 'apply', dryRun: false, timestamp: '2026-12-21T08:00:00Z', profileName: 'my-desk.endstate', outcome: 'success',
    apps: [{ name: 'The Cog', ref: 'org.example.cog', source: 'flatpak' }], restored: false, settingsOf: [],
  }));
  const user = await openHistory();
  await user.click(await screen.findByRole('button', { name: 'Undo this setup' }));
  await screen.findByRole('button', { name: 'Undo this setup' });
  expect(leaving()).toEqual(['The Cog']);
  // The save goes without the ending of its file, as in the history.
  expect(screen.getByRole('heading', { name: 'Undo the setup from my-desk?' })).toBeVisible();
});

it('undo-windows: takes back the settings alone from the history', async () => {
  host.os = 'windows';
  files.set('/test/profiles/Runs/one/summary.json', JSON.stringify({
    runId: 'one', stateRunId: NEW_RUN, command: 'apply', mode: 'apply', dryRun: false, timestamp: '2026-12-21T08:00:00Z', profileName: 'desk', outcome: 'success',
    apps: [{ name: 'Cog' }], restored: true, settingsOf: ['Cog'],
  }));
  const user = await openHistory();
  await user.click(await screen.findByRole('button', { name: 'Undo the settings' }));
  expect(await screen.findByRole('heading', { name: 'Undo the settings from desk?' })).toBeVisible();
  expect(screen.getByText('The apps stay, and you can remove them in the Windows settings')).toBeVisible();
  expect(leaving()).toEqual(['Cog']);
  await user.click(screen.getByRole('button', { name: 'Undo the settings' }));
  await screen.findByRole('heading', { name: 'The settings are back' });
  expect(screen.queryByRole('button', { name: 'See it in History' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(await screen.findByRole('region', { name: /^Set up from desk, .*\. Settings undone$/ })).toBeVisible();
  expect(host.calls.some(([command]) => command !== 'revert')).toBe(false);
});

/** Runs the setup until an error stops it. `told`: what the engine said of the app before. `second`: the setup has the app from a second source too. */
async function applyUntilError(told: 'installed' | 'failed', hasAnswer: boolean, second = false, endsWith?: 'the computer') {
  const usual = window.__ENDSTATE_MOCK_ENGINE__!.runEndstateStreaming!;
  let goesOff = () => {};
  window.__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: (async (settings: never, command: string, args: string[], onEvent: never, options: any) => {
      if (command !== 'apply' || args.includes('--dry-run')) {
        const answer: any = await usual(settings, command as never, args, onEvent, options);
        if (endsWith && command === 'apply') answer.envelope.data.actions[0].icon = COG;
        if (second && command === 'apply') {
          const row = { ...answer.envelope.data.actions[0], ref: 'Cog.Cog', driver: 'winget', source: 'winget' };
          Object.assign(answer.envelope.data, {
            actions: [row, { ...row, id: 'cog-store', ref: '9ZZCOG01', source: 'msstore', name: 'Cog (Preview)' }],
            summary: { total: 2, success: 2, skipped: 0, failed: 0 }, configModuleMap: { 'Cog.Cog': 'apps.cog', '9ZZCOG01': 'apps.cog' },
          });
        }
        return answer;
      }
      const event = { version: 1, runId: NEW_RUN, timestamp: '2026-12-21T08:00:00Z' };
      const item = { ...event, event: 'item', id: 'org.example.Cog', driver: 'nix', name: 'Cog', reason: null };
      options.onNdjsonEvent({ ...event, event: 'phase', phase: 'apply' });
      options.onNdjsonEvent({ ...item, status: 'installing' });
      for (const more of second ? [{ id: 'Cog.Cog', driver: 'winget' }, { id: '9ZZCOG01', driver: 'winget', name: 'Cog (Preview)' }] : [{}]) options.onNdjsonEvent({ ...item, ...more, status: told });
      if (endsWith) await new Promise<void>((resolve) => { goesOff = resolve; });
      options.onNdjsonEvent({ ...event, event: 'phase', phase: 'verify' });
      if (told === 'installed') options.onNdjsonEvent({ ...item, status: 'present' });
      const error = { code: 'INTERNAL_ERROR', message: 'The disk is full.' };
      return { exitCode: 1, stdout: '', stderr: '', ndjsonEvents: [], envelope: hasAnswer ? { schemaVersion: '1.0', cliVersion: 'test', command, runId: 'apply-command', timestampUtc: '2026-12-21T08:00:00Z', success: false, error, data: null } : undefined };
    }) as never,
  };
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByTestId('intent-setup'));
  await user.click(await screen.findByRole('button', { name: /^fresh-pc/ }));
  await user.click(await screen.findByRole('button', { name: 'Install 1 app' }));
  await (hasAnswer ? screen.findByText(/The disk is full/) : waitFor(() => expect([...files.values()].join()).toContain('"mode": "apply"')));
  // The disk keeps what stood there when the computer went off.
  const onDisk = new Map(files);
  cleanup();
  if (!endsWith) return;
  expect(onDisk.size).toBeGreaterThan(0);
  goesOff();
  await waitFor(() => expect(isAtWork()).toBe(false));
  await act(async () => {});
  files = onDisk;
}

it.each([true, false])('undo: has a setup in the history that an error stopped after it installed an app, with an answer: %s', async (hasAnswer) => {
  host.os = 'linux';
  await applyUntilError('installed', hasAnswer);
  const user = await openHistory();
  expect(await screen.findByRole('region', { name: /^Set up from fresh-pc, .*, 1 app, not finished$/ })).toBeVisible();
  expect(screen.getByText('Installed from Nix')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Undo this setup' }));
  expect(await screen.findByRole('button', { name: 'Undo this setup' })).toBeVisible();
});

it.each([['linux', 'Undo this setup'], ['windows', null]])('undo: has a setup in the history that ended with the computer, after the app that it installed, on %s', async (os, button) => {
  host.os = os;
  await applyUntilError('installed', false, false, 'the computer');
  const user = userEvent.setup();
  host.keepsHistory = true;
  renderWithProviders(<App />);
  // The start page says it, and leads to it.
  expect(await screen.findByText('The setup from fresh-pc did not finish')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'See it' }));
  expect(await screen.findByRole('region', { name: /^Set up from fresh-pc, .*, 1 app, not finished$/ })).toBeVisible();
  expect(screen.getByText('Installed from Nix')).toBeVisible();
  expect(document.querySelector(`[data-testid=history-screen] img[src="${COG}"]`)).not.toBeNull();
  if (!button) {
    // The person had left the settings off, so nothing waits on another page either.
    expect(screen.getByText('There is no undo for this. Open the save again to bring the rest. What is here is left alone')).toBeVisible();
    // Who looked at it is not told again, also not after another start. The history keeps it.
    await user.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByTestId('intent-setup');
    expect(screen.queryByText(/did not finish/)).toBeNull();
    cleanup();
    await openHistory();
    expect(await screen.findByRole('region', { name: /^Set up from fresh-pc, .*, 1 app, not finished$/ })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Open this save again' }));
    expect(await screen.findByRole('button', { name: 'Install 1 app' })).toBeVisible();
    return;
  }
  await user.click(screen.getByRole('button', { name: 'Undo this setup' }));
  await user.click(await screen.findByRole('button', { name: button }));
  await screen.findByRole('heading', { name: 'The apps are back to how they were' });
  await user.click(screen.getByRole('button', { name: 'Done' }));
  expect(await screen.findByRole('region', { name: /^Set up from fresh-pc, .*, 1 app\. Undone$/ })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Back' }));
  await screen.findByTestId('intent-setup');
  expect(screen.queryByText(/did not finish/)).toBeNull();
});

it('undo: does not say of a setup that came to its end that it did not finish', async () => {
  host.os = 'linux';
  await applySetup();
  await openHistory();
  expect(await screen.findByRole('region', { name: /^Set up from fresh-pc, .*, 1 app$/ })).toBeVisible();
});

it('undo: counts an app with two packages once in a setup that an error stopped', async () => {
  host.os = 'windows';
  await applyUntilError('installed', true, true);
  await openHistory();
  expect(await screen.findByRole('region', { name: /^Set up from fresh-pc, .*, 1 app, not finished$/ })).toBeVisible();
  expect(screen.getAllByText(/^Installed from /)).toHaveLength(1);
});

it('undo: does not list a setup that an error stopped before it did anything, and does not say that nothing changed', async () => {
  host.os = 'linux';
  await applyUntilError('failed', true);
  await openHistory();
  expect(await screen.findByRole('heading', { level: 1, name: 'Nothing has changed yet' })).toBeVisible();
});
