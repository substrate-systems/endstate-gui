/** The arguments that the app gives the engine for the one-time setup, from the setup screen. */
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen } from './test/test-utils';
import type { RunResult, StreamEvent, StreamingOptions } from './streaming-runner';
import type { AppSettings } from './settings';
import type { CommandWarning } from './types';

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
        data: command === 'capabilities' ? { commands: ['capture', 'apply', 'verify', 'report'], features: {} } : {},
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
let previewWarnings: CommandWarning[];
let runs: string[][];

async function engine<T>(
  _settings: AppSettings,
  _command: string,
  args: string[],
  _onEvent: (event: StreamEvent) => void,
  _options?: StreamingOptions,
): Promise<RunResult<T>> {
  runs.push(args);
  const dryRun = args.includes('--dry-run');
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
        outcome: dryRun ? 'preview' : 'complete',
        summary: { total: 2, success: 1, skipped: 1, failed: 0 },
        // One program installs either way, one waits for the setup.
        actions: [
          { id: 'browser', ref: 'org.example.Browser', driver: 'flatpak', status: dryRun ? 'to_install' : 'installed' },
          { id: 'editor', ref: 'nixpkgs#editor', driver: 'nix', status: 'skipped', reason: 'backend_unavailable' },
        ],
        ...(dryRun ? { warnings: previewWarnings } : {}),
      } as T,
      error: null,
    },
    stdout: '',
    stderr: '',
    ndjsonEvents: [],
  };
}

async function previewThenPress(name: string): Promise<string[]> {
  const user = userEvent.setup();
  renderWithProviders(<App />);
  await user.click(await screen.findByTestId('intent-setup'));
  await user.click(await screen.findByTestId('profile-card-fresh-pc'));
  await screen.findByText('Preview complete');
  expect(runs.flat()).not.toContain('--bootstrap-backends');
  expect(runs.flat()).not.toContain('--no-bootstrap');
  await user.click(screen.getByRole('button', { name }));
  await screen.findByText('Setup complete');
  return runs[runs.length - 1];
}

describe('App one-time setup arguments', () => {
  const required = { code: 'backend_setup_required', message: '1 program needs a setup that happens once on this computer and needs the administrator password.', driver: 'nix' };

  beforeEach(() => {
    runs = [];
    previewWarnings = [required];
    Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
    Object.defineProperty(window, '__TAURI__', {
      configurable: true,
      value: {
        core: {
          invoke: vi.fn(async (command: string) => {
            if (command === 'get_default_profiles_directory') return '/test/profiles';
            if (command === 'get_capture_cache_directory') return '/test/capture-cache';
            if (command === 'list_manifest_files') return [PROFILE];
            if (command === 'validate_profile') return { valid: true, errors: [], summary: { name: 'profile', version: 1, appCount: 2 } };
            if (command === 'check_file_exists') return true;
            if (command === 'read_text_file') return JSON.stringify({ apps: [{ id: 'browser' }, { id: 'editor' }] });
            if (command === 'setup_destination_choices') return { apps: {}, path: null };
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
  });

  it('adds consent to the apply after a yes', async () => {
    const args = await previewThenPress('Set up and apply');
    expect(args).toContain('--bootstrap-backends');
    expect(args).not.toContain('--no-bootstrap');
  });

  it('adds the refusal to the apply after a no', async () => {
    const args = await previewThenPress('Apply without setup');
    expect(args).toContain('--no-bootstrap');
    expect(args).not.toContain('--bootstrap-backends');
  });

  it('gives an engine without these warnings the arguments it had before', async () => {
    previewWarnings = [];
    const args = await previewThenPress('Apply changes');
    expect(args).toEqual(['--profile', PROFILE]);
  });

  it('adds no answer to a dry run', async () => {
    localStorage.setItem('tauri:endstate-gui-settings', JSON.stringify({ dryRunEnabled: true, dryRunDefaultCorrected: true }));
    const user = userEvent.setup();
    renderWithProviders(<App />);
    await user.click(await screen.findByTestId('intent-setup'));
    await user.click(await screen.findByTestId('profile-card-fresh-pc'));
    await screen.findByText('Preview complete');
    await user.click(screen.getByRole('button', { name: 'Apply changes' }));
    await screen.findByText('Preview complete — nothing was installed');
    expect(runs[runs.length - 1]).toEqual(['--profile', PROFILE, '--dry-run']);
  });
});
