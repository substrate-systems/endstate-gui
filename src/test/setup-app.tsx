/** The whole app with an engine for an invented computer and setup, for the tests of what the app asks the engine for. */
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import { vi } from 'vitest';
import { whileComputerChanges } from '../lib/computer-state';
import { parseStreamingEvent } from '../lib/streaming-events';
import type { AppSettings } from '../settings';
import type { RunResult, StreamEvent, StreamingOptions } from '../streaming-runner';
import type { EndstateCapabilitiesData } from '../types';
import { capabilitiesOf, listOf, type FakeSetup } from './fake-setup-engine';
import type { Computer } from './save-engine/stand-in';
import { engineAnswer } from './stand-in-engine';
import { renderWithProviders, screen, within } from './test-utils';
import { isTickOf, pageStands, SETTINGS_SWITCH } from './setup-flow';

export const PROFILE = '/test/profiles/fresh-pc.jsonc';

const START = {
  setup: { apps: [] } as FakeSetup,
  /** What Save finds. Without one, a look for apps finds none. */
  computer: undefined as Computer | undefined,
  capabilities: capabilitiesOf() as EndstateCapabilitiesData,
  /** The text of the setup file. Without it the file has the ids of the rows. */
  file: undefined as string | undefined,
  /** Changes an answer, for one that has another shape or another content. */
  alter: undefined as ((command: string, args: string[], data: Record<string, unknown> | undefined) => unknown) | undefined,
  /** Answers a command instead of the invented engine, for the recorded answers of a real one. */
  recorded: undefined as ((command: string, args: string[]) => ReturnType<typeof engineAnswer> | undefined) | undefined,
  /** Changes the events of a command. */
  alterEvents: undefined as ((command: string, args: string[], events: Array<Record<string, unknown>>) => Array<Record<string, unknown>>) | undefined,
  /** The error of a command that the engine would do. */
  fail: undefined as ((command: string, args: string[]) => { code: string; message: string } | null) | undefined,
  /** The files in the folder of the saves. */
  files: [PROFILE],
  /** Where the saved choices of this setup are. */
  choicesPath: null as string | null,
  /** A run waits for this, for a look at the screen during the run. */
  hold: undefined as Promise<void> | undefined,
  /** What the engine tells after `hold`. */
  later: [] as Array<Record<string, unknown>>,
  /** The engine takes its time for a command, for a look at what the person can do meanwhile. */
  pause: undefined as ((command: string, args: string[]) => Promise<void> | undefined) | undefined,
  /** Happens before the engine answers, for a setup file that changes meanwhile. */
  before: undefined as ((command: string, args: string[]) => void) | undefined,
};

/** What the engine knows, and what the app did: each command with its arguments, what each save left out, and the choices that it saved. */
export const engine = { ...START, runs: [] as string[][], captures: [] as string[][], saved: [] as Array<Record<string, unknown>> };

// nosemgrep: ep-word-set-hint-js -- commands of the engine in a test
const LISTED = new Set(['plan', 'apply', 'verify']);

function answer(command: string, args: string[]) {
  if (LISTED.has(command)) {
    engine.runs.push([command, ...args]);
    engine.before?.(command, args);
  }
  if (command === 'capture') engine.captures.push(listOf(args, '--exclude') ?? []);
  const { computer, setup, capabilities } = engine;
  const { data, events, error: refusal } = engine.recorded?.(command, args) ?? engineAnswer({ computer, setup, capabilities, savesTo: `/test/capture-cache/capture-${engine.captures.length}.endstate` }, command, args);
  const error = refusal ?? engine.fail?.(command, args) ?? null;
  const envelope = {
    schemaVersion: '1.0', cliVersion: 'test', command, runId: `test-${command}`, timestampUtc: '2026-07-19T00:00:00Z',
    success: !error, data: engine.alter ? engine.alter(command, args, data) : data, error,
  };
  return { events: engine.alterEvents?.(command, args, events) ?? events, result: { success: true as const, envelope, stdout: '', stderr: '', exitCode: error ? 1 : 0 } };
}

/** For `vi.mock('./lib/engine-exec')`. */
export async function mockEngineExec() {
  const actual = await vi.importActual<typeof import('../lib/engine-exec')>('../lib/engine-exec');
  // As the real one, it tells the app which command changes the computer.
  return { ...actual, runEndstateOnce: vi.fn((_settings: AppSettings, command: string, args: string[] = []) => whileComputerChanges(command, args, async () => {
    await engine.pause?.(command, args);
    return answer(command, args).result;
  })) };
}

export async function stream<T>(
  _settings: AppSettings, command: string, args: string[], _onEvent: (event: StreamEvent) => void, options?: StreamingOptions,
): Promise<RunResult<T>> {
  const { events, result } = answer(command, args);
  const tell = (event: Record<string, unknown>) => {
    const parsed = parseStreamingEvent(JSON.stringify({ version: 1, runId: 'setup-run', timestamp: '2026-07-19T00:00:00Z', ...event }));
    if (parsed) options?.onNdjsonEvent?.(parsed);
  };
  events.forEach(tell);
  if (!args.includes('--dry-run')) {
    await engine.hold;
    engine.later.splice(0).forEach(tell);
  }
  await engine.pause?.(command, args);
  return { ...result, ndjsonEvents: [] } as unknown as RunResult<T>;
}

export function installSetup(setup: FakeSetup, rest: Partial<typeof START> = {}): void {
  Object.assign(engine, START, { setup }, rest, { runs: [], captures: [], saved: [] });
  const invoke = vi.fn(async (command: string, args?: { apps?: Record<string, unknown>; paths?: string[] }) => {
    if (command === 'get_default_profiles_directory') return '/test/profiles';
    if (command === 'get_capture_cache_directory') return '/test/capture-cache';
    if (command === 'list_manifest_files') return engine.files;
    // The folder of the saves is a link to a folder on another disk.
    if (command === 'real_paths') return args?.paths?.map((path) => path.replace(/^\/test\/profiles\//, '/disk/setups/'));
    if (command === 'validate_profile') return { valid: true, errors: [], summary: { name: 'profile', version: 1, appCount: 1 } };
    if (command === 'check_file_exists') return true;
    if (command === 'discover_sync_folders') return [];
    if (command === 'read_text_file') return engine.file ?? JSON.stringify({ apps: engine.setup.apps.map(({ id }) => ({ id })) });
    if (command === 'setup_destination_choices') {
      if (args?.apps) engine.saved.push(args.apps);
      // What was saved before is there when the app reads it again.
      return { apps: args?.apps ?? engine.saved[engine.saved.length - 1] ?? {}, path: engine.choicesPath };
    }
    return null;
  });
  Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
  Object.defineProperty(window, '__TAURI__', { configurable: true, value: { core: { invoke }, event: { listen: vi.fn(async () => vi.fn()) } } });
  window.__ENDSTATE_MOCK_ENGINE__ = { runEndstateStreaming: stream };
}

export function removeSetup(): void {
  for (const name of ['__TAURI_INTERNALS__', '__TAURI__', '__ENDSTATE_MOCK_ENGINE__']) Reflect.deleteProperty(window, name);
}

/** Endstate has looked, and the person can choose. */
export const looked = async () => { await screen.findByText('The setup is ready to look at'); await pageStands(); };

/** Opens the setup, and waits for what it would do, unless that look is to fail. */
export async function openSetup(App: ComponentType, { looks = true } = {}) {
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByTestId('intent-setup'));
  await user.click(await screen.findByRole('button', { name: /^fresh-pc/ }));
  if (looks) await looked();
  return user;
}

export type User = Awaited<ReturnType<typeof openSetup>>;

export async function switchSettingsOn(user: User) {
  await user.click(await screen.findByRole('switch', { name: SETTINGS_SWITCH }));
  await looked();
}

/** Every app on its own row, with its facts and its tick. */
export async function showList(user: User) {
  const list = screen.queryByRole('button', { name: 'List' });
  if (list?.getAttribute('aria-pressed') === 'false') await user.click(list);
}
/** Ticks an app, or takes its tick away. */
export async function tick(user: User, ...names: string[]) {
  await showList(user);
  for (const name of names) await user.click(screen.getByRole('checkbox', { name: isTickOf(name) }));
}
const stateOf = (box: HTMLElement | null) => (!box ? 'none' : box.getAttribute('aria-checked') === 'true' ? 'on' : 'off');
/** The tick of each app: 'on', 'off', or 'none' where the person has nothing to choose. */
export async function ticks(user: User, ...names: string[]) {
  await showList(user);
  return names.map((name) => stateOf(screen.queryByRole('checkbox', { name: isTickOf(name) })));
}

type InDialog<T> = (dialog: HTMLElement) => T | Promise<T>;
async function inPart<T>(user: User, name: RegExp, act: InDialog<T>): Promise<T> {
  await user.click(screen.getByRole('button', { name }));
  const result = await act(await screen.findByRole('dialog'));
  await user.keyboard('{Escape}');
  return result;
}
/** Opens the settings of the setup, does something there, and closes them. The notice of the one-time setup has a list of its own. */
export const inSettings = <T,>(user: User, act: InDialog<T>) => inPart(user, /^See the settings: |^See them: (?!This setup |Your password|Chocolatey |\d+ notes |.* a setup that happens once |.* stays? in (?:the save|it)$)/, act);
/** The same with the files that the setup writes itself. */
// nosemgrep: ep-word-search-js -- names of this app's own buttons in a test, not free text
export const inOwn = <T,>(user: User, act: InDialog<T>) => inPart(user, /^See (?:them|the files|the places): This setup (writes|checks) /, act);
const settingsBox = (dialog: HTMLElement, name: string) => within(dialog).queryByRole('checkbox', { name: new RegExp(`^${name}`) });
export const tickSettings = (user: User, name: string) => inSettings(user, (dialog) => user.click(settingsBox(dialog, name)!));
export const settingsTicks = (user: User, ...names: string[]) => inSettings(user, (dialog) => names.map((name) => stateOf(settingsBox(dialog, name))));
/** The switch for the files that the setup writes itself. */
export const ownSwitch = () => screen.getByRole('switch', { name: 'Write the files of the setup' });

export const startButton = () => screen.getByTestId('setup-flow-apply');
/** The run ended, and its result is on screen. */
export const finished = () => screen.findByRole('group', { name: 'The result' });

export { listOf };

export const isLook = (run: readonly string[]): boolean => run[0] === 'apply' && run.includes('--dry-run');
export const isRun = (run: readonly string[]): boolean => run[0] === 'apply' && !run.includes('--dry-run');
