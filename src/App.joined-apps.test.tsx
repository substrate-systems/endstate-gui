/** One row and one count per app, from the preview to the check after the run. The engine sends one action per entry. */
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, screen, waitFor, within } from './test/test-utils';
import type { RunResult, StreamEvent, StreamingOptions } from './streaming-runner';
import type { AppSettings } from './settings';
import type { ApplyAction } from './types';

const host = vi.hoisted(() => ({
  os: 'linux',
  verify: {} as Record<string, unknown>,
}));

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));

vi.mock('./lib/engine-exec', async () => {
  const actual = await vi.importActual<typeof import('./lib/engine-exec')>('./lib/engine-exec');
  return {
    ...actual,
    runEndstateOnce: vi.fn(async (_settings, command: string) => ({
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
              commands: {
                capture: {}, report: {},
                apply: { supported: true, flags: ['--only', '--choices'] },
                verify: { supported: true, flags: ['--only', '--choices'] },
              },
              features: {},
              platform: { os: host.os },
            }
          : command === 'verify' ? host.verify : {},
        error: null,
      },
      stdout: '',
      stderr: '',
      exitCode: 0,
    })),
  };
});

import App from './App';

const PROFILE = '/test/profiles/fresh-pc.jsonc';
let runs: string[][];
let savedChoices: Array<Record<string, unknown>>;
let plan: (dryRun: boolean) => { actions: ApplyAction[]; outcome: string; configModuleMap?: Record<string, string> };
let holdApply: Promise<void> | undefined;

async function engine<T>(
  _settings: AppSettings,
  _command: string,
  args: string[],
  _onEvent: (event: StreamEvent) => void,
  options?: StreamingOptions,
): Promise<RunResult<T>> {
  runs.push(args);
  const dryRun = args.includes('--dry-run');
  const { actions, outcome, configModuleMap } = plan(dryRun);
  const base = { version: 1 as const, runId: 'setup-run', timestamp: '2026-07-19T00:00:00Z' };
  options?.onNdjsonEvent?.({ ...base, event: 'phase', phase: dryRun ? 'plan' : 'apply' });
  for (const action of actions) {
    options?.onNdjsonEvent?.({
      ...base, event: 'item', id: action.status === 'skipped' ? action.id : action.ref ?? action.id,
      driver: action.driver!, status: action.status as 'skipped', reason: (action.reason ?? null) as null, name: action.name,
    });
  }
  if (!dryRun) await holdApply;
  return {
    exitCode: 0,
    envelope: {
      schemaVersion: '1.0',
      cliVersion: 'test',
      command: 'apply',
      runId: 'setup-run',
      timestampUtc: '2026-07-19T00:00:00Z',
      success: true,
      data: {
        dryRun,
        outcome,
        summary: { total: actions.length, success: 1, skipped: 1, failed: 0 },
        actions,
        configModuleMap,
        ...(dryRun ? {} : { stateRunId: 'setup-run' }),
      } as T,
      error: null,
    },
    stdout: '',
    stderr: '',
    ndjsonEvents: [],
  };
}

const skippedOnLinux = (id: string, name: string, moduleId: string, sourceId: string, reason: string): ApplyAction => ({
  id, ref: null, driver: 'catalog', name, status: 'skipped', reason,
  mapping: { sourceId, class: 'unsupported', reason, moduleId },
});

function linuxPlan(dryRun: boolean, sprocketReason: string) {
  const sprocket = (id: string, ref: string) => skippedOnLinux(id, 'Sprocket', 'apps.sprocket', `winget:${ref}`, sprocketReason);
  const actions: ApplyAction[] = [
    {
      id: 'cog-cog', ref: 'org.example.Cog', driver: 'flatpak', name: 'Cog', status: dryRun ? 'to_install' : 'installed',
      mapping: { sourceId: 'winget:Cog.Cog', class: 'exact', moduleId: 'apps.cog' },
    },
    skippedOnLinux('cog', 'Cog', 'apps.cog', 'chocolatey:cog', 'duplicate_package'),
    sprocket('sprocket', 'Sprocket.Suite'),
    sprocket('sprocket-store', '9ZZSPROCKET01'),
    skippedOnLinux('substratesystems-endstate', 'Endstate', 'apps.endstate', 'winget:SubstrateSystems.Endstate', 'unsupported_on_linux'),
  ];
  return { actions, outcome: 'partial' };
}

function windowsPlan(dryRun: boolean) {
  const install = dryRun ? 'to_install' : 'installed';
  const winget = (id: string, ref: string, name: string, status: string): ApplyAction =>
    ({ id, ref, driver: 'winget', source: 'winget', name, status });
  const actions: ApplyAction[] = [
    winget('sprocket', 'Sprocket.Suite', 'Sprocket', install),
    { ...winget('sprocket-store', '9ZZSPROCKET01', 'Sprocket (Preview)', install), source: 'msstore' },
    winget('lathe', 'Vendor.Lathe', 'Lathe', install),
    winget('substratesystems-endstate', 'SubstrateSystems.Endstate', 'Endstate', 'present'),
  ];
  const configModuleMap = { 'Sprocket.Suite': 'apps.sprocket', '9ZZSPROCKET01': 'apps.sprocket', 'SubstrateSystems.Endstate': 'apps.endstate' };
  return { actions, outcome: dryRun ? 'preview' : 'complete', configModuleMap };
}

async function openPreview() {
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByTestId('intent-setup'));
  await user.click(await screen.findByTestId('profile-card-fresh-pc'));
  await screen.findByText('Preview complete');
  return user;
}

/** The rows of the run's list that name an app. */
const rowsNaming = (name: string) => screen.getAllByText((_, element) =>
  element?.tagName === 'SPAN' && element.className.includes('min-w-0') && (element.textContent ?? '').startsWith(name));

describe('App: one row and one count per app', () => {
  beforeEach(() => {
    runs = [];
    savedChoices = [];
    holdApply = undefined;
    host.os = 'linux';
    plan = dryRun => linuxPlan(dryRun, savedChoices.length ? 'excluded_by_profile' : 'consent_required');
    Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
    Object.defineProperty(window, '__TAURI__', {
      configurable: true,
      value: {
        core: {
          invoke: vi.fn(async (command: string, args?: { apps?: Record<string, unknown> }) => {
            if (command === 'get_default_profiles_directory') return '/test/profiles';
            if (command === 'get_capture_cache_directory') return '/test/capture-cache';
            if (command === 'list_manifest_files') return [PROFILE];
            if (command === 'validate_profile') return { valid: true, errors: [], summary: { name: 'profile', version: 1, appCount: 5 } };
            if (command === 'check_file_exists') return true;
            if (command === 'read_text_file') {
              return JSON.stringify({ apps: ['cog-cog', 'cog', 'sprocket', 'sprocket-store', 'lathe', 'substratesystems-endstate'].map(id => ({ id })) });
            }
            if (command === 'setup_destination_choices') {
              if (args?.apps) savedChoices.push(args.apps);
              return { apps: args?.apps ?? {}, path: '/test/choices.json' };
            }
            return null;
          }),
        },
        event: { listen: vi.fn(async () => vi.fn()) },
      },
    });
    window.__ENDSTATE_MOCK_ENGINE__ = { runEndstateStreaming: engine };
  });

  afterEach(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
    Reflect.deleteProperty(window, '__TAURI__');
    Reflect.deleteProperty(window, '__ENDSTATE_MOCK_ENGINE__');
    localStorage.clear();
  });

  it('counts each app once on Linux, from the preview to the check', async () => {
    const user = await openPreview();

    expect(screen.getByRole('button', { name: '3 apps' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 to install' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 present' })).toBeInTheDocument();
    expect(screen.getByTestId('app-picker-count')).toHaveTextContent('1 of 1 selected');
    expect(rowsNaming('Cog')).toHaveLength(1);
    expect(rowsNaming('Cog')[0]).toHaveTextContent('winget, Chocolatey');
    expect(rowsNaming('Sprocket')).toHaveLength(1);
    expect(rowsNaming('Sprocket')[0]).toHaveTextContent('winget, Microsoft Store');

    // Endstate is here: it says so, and offers nothing.
    expect(rowsNaming('Endstate')).toHaveLength(1);
    expect(rowsNaming('Endstate')[0]).toHaveTextContent('You are using it now.');
    expect(screen.queryByRole('checkbox', { name: 'Include Endstate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Destination choice for Endstate' })).not.toBeInTheDocument();

    // One choice for the app is the choice for both of its entries.
    await user.click(screen.getByRole('combobox', { name: 'Destination choice for Sprocket' }));
    await user.click(await screen.findByRole('option', { name: 'Skip this app' }));
    await waitFor(() => expect(savedChoices).toEqual([{
      'winget:Sprocket.Suite': { skip: true },
      'winget:9ZZSPROCKET01': { skip: true },
    }]));
    await screen.findByText('Preview complete');

    let release = () => {};
    holdApply = new Promise(resolve => { release = resolve; });
    await user.click(screen.getByRole('button', { name: 'Apply changes' }));

    // The feed of the run has one line per app too.
    await screen.findByText('Applying setup...');
    await waitFor(() => expect(screen.getAllByText('Endstate')).toHaveLength(1));
    expect(screen.getAllByText('Cog')).toHaveLength(1);
    expect(screen.getAllByText('Sprocket')).toHaveLength(1);
    await act(async () => release());

    // The outcome is the engine's.
    await screen.findByText('Setup partially completed');
    expect(screen.getByRole('button', { name: '3 apps' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 installed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 present' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 skipped' })).toBeInTheDocument();
    expect(rowsNaming('Cog')).toHaveLength(1);
    expect(rowsNaming('Endstate')[0]).toHaveTextContent('You are using it now.');

    host.verify = {
      summary: { total: 5, pass: 1, fail: 0, skipped: 4 },
      results: [
        { type: 'app', id: 'cog-cog', name: 'Cog', status: 'pass' },
        { type: 'app', id: 'cog', name: 'Cog', status: 'skipped', reason: 'duplicate_package' },
        { type: 'app', id: 'sprocket', name: 'Sprocket', status: 'skipped', reason: 'excluded_by_profile' },
        { type: 'app', id: 'sprocket-store', name: 'Sprocket', status: 'skipped', reason: 'excluded_by_profile' },
        { type: 'app', id: 'substratesystems-endstate', name: 'Endstate', status: 'skipped', reason: 'unsupported_on_linux' },
      ],
    };
    await user.click(screen.getByRole('button', { name: 'Verify setup' }));
    await screen.findByText('Verification complete, 1 not checked');
    const actions = screen.getByRole('region', { name: 'Run actions' });
    // The engine ran no check of Endstate, so it is in neither the list nor the counts.
    expect(within(actions).getByText('1 of 2 checks passed')).toBeInTheDocument();
    expect(within(actions).getByText('1 app passed')).toBeInTheDocument();
    expect(within(actions).getAllByText(/^Sprocket/)).toHaveLength(1);
    expect(within(actions).queryByText(/^Endstate/)).not.toBeInTheDocument();
  });

  it('shows the engine\u2019s outcome with one row for each app when only covered entries were skipped', async () => {
    plan = dryRun => {
      const { actions, outcome } = linuxPlan(dryRun, 'consent_required');
      return { actions: actions.filter(action => action.name !== 'Sprocket'), outcome };
    };
    const user = await openPreview();
    await user.click(screen.getByRole('button', { name: 'Apply changes' }));

    await screen.findByText('Setup partially completed');
    expect(screen.getByRole('button', { name: '2 apps' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 installed' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '1 present' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /skipped$/ })).not.toBeInTheDocument();
    expect(rowsNaming('Cog')).toHaveLength(1);
    expect(rowsNaming('Endstate')).toHaveLength(1);
  });

  it('leaves out every entry of an unticked app, and leaves Windows as it is', async () => {
    host.os = 'windows';
    plan = windowsPlan;
    const user = await openPreview();

    expect(screen.getByRole('button', { name: '3 apps' })).toBeInTheDocument();
    expect(screen.getByTestId('app-picker-count')).toHaveTextContent('3 of 3 selected');
    expect(screen.getByRole('checkbox', { name: 'Include Endstate' })).toBeInTheDocument();
    expect(screen.queryByText('You are using it now.', { exact: false })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Include Sprocket' }));
    expect(screen.getByTestId('app-picker-count')).toHaveTextContent('2 of 3 selected');
    await user.click(screen.getByRole('button', { name: 'Apply changes' }));
    await screen.findByText('Setup complete');
    const applied = runs[runs.length - 1];
    expect(applied[applied.indexOf('--only') + 1]).toBe('lathe,substratesystems-endstate');
  });

  it('keeps both entries out after \u201cSelect none\u201d and one tick', async () => {
    host.os = 'windows';
    plan = windowsPlan;
    const user = await openPreview();

    await user.click(screen.getByTestId('app-picker-select-none'));
    await user.click(screen.getByRole('checkbox', { name: 'Include Lathe' }));
    await user.click(screen.getByRole('button', { name: 'Apply changes' }));
    await screen.findByText('Setup complete');
    const applied = runs[runs.length - 1];
    expect(applied[applied.indexOf('--only') + 1]).toBe('lathe');
  });
});
