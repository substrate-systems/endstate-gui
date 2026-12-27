import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import type { Recorded } from '../../src/test/save-engine/recorded';
import { installEngineMocks, TEST_PROFILE_FILE } from './mock-engine';

/** What a real engine answered to a profile in `src/test/engine-answers/`; `scripts/record-engine-answers.mjs` records it. */
export type Recording = 'windows-settings' | 'windows-settings-older' | 'windows-settings-by-version' | 'windows-no-settings' | 'linux-source-list' | 'linux-settings' | 'linux-settings-by-version';

const recorded = (file: string) => readFileSync(fileURLToPath(new URL(`../../src/test/engine-answers/${file}`, import.meta.url)), 'utf8');
/** What the real engine wrote for one invented computer: the whole of it, and each time without something. */
const captures = () => {
  const all = (JSON.parse(recorded('capture.json')) as Recorded[]).filter(({ answer }) => answer);
  const first = all.find(({ computer, exclude }) => computer.system === 'windows' && exclude.length === 0)!;
  return all.filter(({ computer }) => JSON.stringify(computer) === JSON.stringify(first.computer)).map(({ exclude, answer }) => [[...exclude].sort().join(), answer] as const);
};

/**
 * Installs an engine that gives the recorded answers of a real one, within `--only` and `--restore-filter`. A real run
 * installs what the recording would install, and brings back what it would bring back. `capture` gives a recorded save, and refuses one that was not recorded.
 * `beforeSetup`: the computer has no nix until a run sets it up. `__refusesRuns`: the engine refuses each run.
 */
export async function installRecordedEngine(page: Page, name: Recording = 'windows-settings', { beforeSetup = false } = {}): Promise<void> {
  await installEngineMocks(page, { settings: { engineMode: 'bundled', dryRunEnabled: false } });
  await page.addInitScript(({ answers, captures, beforeSetup, capabilities, manifest, metadata, profileFile }) => {
    const w = window as any;
    const calls: string[][] = [];
    w.__setupCalls = calls;
    let choices = {};
    window.addEventListener('DOMContentLoaded', () => {
      const metadataFile = profileFile.replace(/[^\\/]+$/, 'metadata.json');
      w.__test_fileContents.set(profileFile, manifest);
      w.__test_fileContents.set(metadataFile, metadata);
      const original = w.__TAURI__.core.invoke;
      w.__TAURI__.core.invoke = (command: string, args: any) => {
        if (command === 'check_file_exists' && args.path === metadataFile) return true;
        if (command === 'read_file_base64' && args.path.startsWith('C:\\cache\\')) return btoa('a save');
        if (command !== 'setup_destination_choices') return original(command, args);
        choices = args.apps ?? choices;
        return { apps: choices, path: Object.keys(choices).length ? '/mock/choices.json' : null };
      };
    });
    const envelope = (data: unknown) => ({ success: true, exitCode: 0, envelope: { success: true, data, error: null }, ndjsonEvents: [] });
    const inspection = (manifestPath: string) => {
      const answer = envelope({ ...answers.inspect, profile: { ...answers.inspect.profile, manifestPath } });
      return { ...answer, envelope: { ...answer.envelope, schemaVersion: '1.0', cliVersion: '0.0.0', command: 'profile', runId: 'profile-1', timestampUtc: '2026-03-14T09:00:00Z' } };
    };
    w.__ENDSTATE_MOCK_ENGINE__ = w.__E2E_MOCK_KIT__.engine({
      runEndstateOnce: async (_settings: unknown, command: string, args: string[]) => {
        calls.push([command, ...args]);
        if (command === 'capabilities') return envelope(capabilities);
        if (command === 'profile' && args[0] === 'inspect') return inspection(args[1]);
        if (command === 'plan') return envelope({ ...answers.plan });
        return envelope(command === 'report' ? { hasState: false } : {});
      },
      runEndstateStreaming: async (_settings: unknown, command: string, args: string[], onEvent: any, options?: any) => {
        calls.push([command, ...args]);
        if (command === 'capture') {
          const exclude = args.includes('--exclude') ? args[args.indexOf('--exclude') + 1].split(',').sort().join() : '';
          const saved = captures.find(([left]: readonly [string, unknown]) => left === exclude)?.[1];
          if (!saved) throw new Error(`No recorded save without ${exclude}`);
          return envelope({ ...saved, outputPath: `C:\\cache\\capture-${calls.length}.endstate`, outputFormat: 'zip' });
        }
        if (command !== 'apply') return envelope(command === 'report' ? { hasState: false } : {});
        const emit = w.__E2E_MOCK_KIT__.emitter(onEvent, options);
        const restore = args.includes('--enable-restore');
        const list = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1].split(',') : null);
        const [only, filter] = [list('--only'), list('--restore-filter')];
        const isDryRun = args.includes('--dry-run');
        if (w.__refusesRuns && !isDryRun) return { ...envelope({}), success: false, exitCode: 1, envelope: { success: false, data: {}, error: { code: 'MANIFEST_VALIDATION_ERROR', message: 'The engine refuses this run.' } } };
        const computer = args.includes('--choices') ? answers.skipped : beforeSetup && !args.includes('--bootstrap-backends') ? answers.beforeSetup : answers;
        const { data, events } = structuredClone(restore ? computer.restore : computer.apply);
        const rows = data.actions;
        const isNamed = (id: string) => !only || only.includes(id);
        const inRun = (moduleId: string) => !filter || filter.includes(moduleId);
        // The settings of a list are those that it names, and those of its apps.
        const comes = (moduleId: string) => isNamed(moduleId) || rows.some((row: any) => only?.includes(row.id) && (row.mapping?.moduleId === moduleId || `apps.${row.id}` === moduleId));
        if (args.includes('--show-left-out')) {
          // What the look leaves out it says as in the look without lists, and the rest as in a dry run that has it.
          const look = structuredClone(computer.look.data);
          const isChosen = (moduleId: string) => restore && inRun(moduleId) && comes(moduleId);
          const sets = (all?: any[], chosen: any[] = []) => all?.map((item) => ({
            ...(isChosen(item.moduleId) && chosen.find((one) => one.moduleId === item.moduleId && (one.captureId ?? one.id) === (item.captureId ?? item.id)) || item), selected: isChosen(item.moduleId),
          }));
          const restoreEntries = look.restoreEntries?.map((row: any) => ({ ...row, selected: row.module ? isChosen(row.module) : restore && (filter ? filter.includes('_manifest') : !only) }));
          for (const event of events) if (event.event !== 'item' || rows.some((row: any) => isNamed(row.id) && (row.id === event.id || row.ref === event.id))) await emit(event);
          return envelope({
            ...look, actions: look.actions.map((row: any) => ({ ...row, selected: isNamed(row.id) })), restoreEntries,
            configResolutions: sets(look.configResolutions, computer.restore.data.configResolutions), settings: sets(look.settings, computer.restore.data.settings),
          });
        }
        data.actions = rows.filter((row: any) => isNamed(row.id));
        data.configResolutions = data.configResolutions?.filter((item: any) => comes(item.moduleId));
        data.settings = data.settings?.filter((item: any) => comes(item.moduleId));
        for (const item of data.configResolutions ?? []) {
          if (restore && !inRun(item.moduleId)) Object.assign(item, { status: 'skipped', reason: 'restore_filtered', message: 'This config set was excluded by the restore filter.' });
        }
        const isTold = (event: any) => (event.event === 'restore-item' ? comes(event.module) && inRun(event.module)
          : event.event !== 'item' || rows.every((row: any) => row.id !== event.id && row.ref !== event.id) || data.actions.some((row: any) => row.id === event.id || row.ref === event.id));
        for (const action of data.actions) {
          if (action.driver === 'manual') action.status = 'skipped';
          if (action.status === 'to_install') Object.assign(action, { status: 'installed', reason: '', message: '' });
          await emit({ event: 'item', id: action.status === 'skipped' ? action.id : action.ref, driver: action.driver, name: action.name, status: action.status, reason: action.reason || null });
        }
        for (const item of data.configResolutions ?? []) if (restore && item.status === 'planned') item.status = 'restored';
        for (const event of events) if (event.event === 'restore-item' && isTold(event)) await emit(event);
        for (const item of data.settings ?? []) if (item.status === 'planned' && inRun(item.moduleId)) item.status = 'applied';
        return envelope({ ...data, dryRun: false, outcome: 'complete', stateRunId: `setup-${calls.length}` });
      },
    });
  }, { captures: captures(), answers: JSON.parse(recorded(`${name}/answers.json`)), beforeSetup, capabilities: JSON.parse(recorded('capabilities.json')), manifest: recorded(`${name}/manifest.jsonc`), metadata: recorded(`${name}/metadata.json`), profileFile: TEST_PROFILE_FILE });
}
