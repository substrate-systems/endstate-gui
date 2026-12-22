import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { installEngineMocks, TEST_PROFILE_FILE } from './mock-engine';

/** What a real engine answered to a profile in `src/test/engine-answers/`; `scripts/record-engine-answers.mjs` records it. */
export type Recording = 'windows-settings' | 'windows-settings-by-version' | 'windows-no-settings' | 'linux-source-list' | 'linux-settings' | 'linux-settings-by-version';

const recorded = (file: string) => readFileSync(fileURLToPath(new URL(`../../src/test/engine-answers/${file}`, import.meta.url)), 'utf8');
const capabilities = () => JSON.parse(recorded('capabilities.json'));

/**
 * Installs an engine that gives the recorded answers of a real one. A dry run gets them word for word. A real run
 * installs what the recording would install, and brings back what it would bring back, within `--only` and `--restore-filter`.
 * `beforeSetup`: the computer has no nix until a run sets it up.
 */
export async function installRecordedEngine(page: Page, name: Recording = 'windows-settings', { beforeSetup = false } = {}): Promise<void> {
  await installEngineMocks(page, { settings: { engineMode: 'bundled', dryRunEnabled: false } });
  await page.addInitScript(({ answers, beforeSetup, capabilities, manifest, metadata, profileFile }) => {
    const w = window as any;
    const calls: string[][] = [];
    w.__setupCalls = calls;
    window.addEventListener('DOMContentLoaded', () => {
      const metadataFile = profileFile.replace(/[^\\/]+$/, 'metadata.json');
      w.__test_fileContents.set(profileFile, manifest);
      w.__test_fileContents.set(metadataFile, metadata);
      const original = w.__TAURI__.core.invoke;
      w.__TAURI__.core.invoke = (command: string, args: any) => {
        if (command === 'check_file_exists' && args.path === metadataFile) return true;
        return command === 'setup_destination_choices' ? { apps: args.apps ?? {}, path: null } : original(command, args);
      };
    });
    const envelope = (data: unknown) => ({ success: true, exitCode: 0, envelope: { success: true, data, error: null }, ndjsonEvents: [] });
    w.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateOnce: async (_settings: unknown, command: string, args: string[]) => {
        calls.push([command, ...args]);
        if (command === 'capabilities') return envelope(capabilities);
        return envelope(command === 'report' ? { hasState: false } : command === 'plan' && args.includes('--target') ? answers.plan.data : {});
      },
      runEndstateStreaming: async (_settings: unknown, command: string, args: string[], onEvent: any, options?: any) => {
        calls.push([command, ...args]);
        if (command !== 'apply') return envelope(command === 'report' ? { hasState: false } : {});
        const emit = w.__E2E_MOCK_KIT__.emitter(onEvent, options);
        const restore = args.includes('--enable-restore');
        const computer = beforeSetup && !args.includes('--bootstrap-backends') ? answers.beforeSetup : answers;
        const { data, events } = structuredClone(restore ? computer.restore : computer.apply);
        if (args.includes('--dry-run')) {
          for (const event of events) await emit(event);
          return envelope(data);
        }
        const list = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1].split(',') : null);
        const [only, filter] = [list('--only'), list('--restore-filter')];
        const actions = data.actions.filter((action: any) => !only || only.includes(action.id));
        for (const action of actions) {
          if (action.status === 'to_install') Object.assign(action, { status: 'installed', reason: '', message: '' });
          await emit({ event: 'item', id: action.status === 'skipped' ? action.id : action.ref, driver: action.driver, name: action.name, status: action.status, reason: action.reason || null });
        }
        const owners = (moduleId: string) => answers.plan.data.modules?.find((item: any) => item.moduleId === moduleId)?.appIds ?? [];
        const inRun = (moduleId: string) => (!only || only.includes(moduleId) || owners(moduleId).some((id: string) => only.includes(id))) && (!filter || filter.includes(moduleId));
        for (const item of data.configResolutions ?? []) {
          if (!restore) continue;
          if (!inRun(item.moduleId)) Object.assign(item, { status: 'skipped', reason: 'restore_filtered', message: 'This config set was excluded by the restore filter.' });
          else if (item.status === 'planned') item.status = 'restored';
        }
        for (const event of events) if (event.event === 'restore-item' && inRun(event.module)) await emit(event);
        for (const item of data.settings ?? []) if (item.status === 'planned' && inRun(item.moduleId)) item.status = 'applied';
        return envelope({ ...data, dryRun: false, actions, outcome: 'complete', stateRunId: `setup-${calls.length}` });
      },
    };
  }, { answers: JSON.parse(recorded(`${name}/answers.json`)), beforeSetup, capabilities: capabilities(), manifest: recorded(`${name}/manifest.jsonc`), metadata: recorded(`${name}/metadata.json`), profileFile: TEST_PROFILE_FILE });
}
