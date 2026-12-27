import { Page } from '@playwright/test';
import { brokenRules } from '../../src/test/answer-rules';
import { installTauriMock } from './tauri-mock';

/**
 * Page-level mock engine for setup-flow specs.
 *
 * Specs replace the app's engine with `window.__ENDSTATE_MOCK_ENGINE__`. Every
 * such mock answers the startup `capabilities` and `report` calls the same way
 * and streams NDJSON the same way, so that plumbing lives here:
 *
 * - `installMockEngine` covers the common case: a fixed list of apps streamed
 *   as `item` events, then an apply envelope summarising them.
 * - `installEngineMocks` installs the Tauri mock and the browser-side kit only,
 *   for specs that script their own engine (restore runs, for example). Those
 *   specs read the kit as `window.__E2E_MOCK_KIT__` inside their init script.
 *
 * Init scripts run in the browser, so everything passed in must be serializable.
 */

export const TEST_PROFILE_FILE = 'C:\\test\\profiles\\test-profile.jsonc';

const DEFAULT_CAPABILITIES = ['capture', 'apply', 'verify', 'report'];

/** Browser-side helpers, exposed as `window.__E2E_MOCK_KIT__`. */
export interface MockEngineKit {
  /** Response for the startup `capabilities`/`report` calls, or null for any other command. */
  startup(command: string, capabilities?: string[]): unknown | null;
  /**
   * The engine that Set up needs, around a scripted one: its capabilities have the flags of a look, `plan` knows the
   * file, and a look has every row of the setup and says of each that the run has it. The files that the list of modules
   * counts get their rows. An answer that no engine gives (`answer-rules.ts`) makes the spec fail.
   * Without one-shot calls of its own it answers `capabilities` and `plan`, and takes every save file that it is asked about.
   */
  engine<T extends { runEndstateStreaming: (...args: any[]) => Promise<any>; runEndstateOnce?: (...args: any[]) => Promise<any> }>(scripted: T): T;
  /** Streams one NDJSON event to the app, then waits `delayMs` when it is above 0. */
  emitter(onEvent: Function | undefined, options: any, delayMs?: number): (evt: unknown) => Promise<void>;
  /** A completed run with this envelope `data`. */
  result(data: unknown, outcome?: { exitCode: number; success: boolean }): unknown;
}

/** Exposes the kit. `installEngineMocks` does it too, with the Tauri mock. */
export function installKit(page: Page, defaultCapabilities: string[] = DEFAULT_CAPABILITIES): Promise<void> {
  return page.addInitScript(({ defaultCapabilities, rules }) => {
    const brokenRules = new Function(`return (${rules})`)() as (answer: unknown, about: { isLook: boolean }) => string[];
    const kit: MockEngineKit = {
      startup(command: string, capabilities?: string[]) {
        if (command === 'capabilities') {
          return { exitCode: 0, envelope: { success: true, data: { commands: capabilities ?? defaultCapabilities, features: { captureNames: true } } }, ndjsonEvents: [] };
        }
        if (command === 'report') {
          return { exitCode: 0, envelope: { success: true, data: { hasState: false } }, ndjsonEvents: [] };
        }
        return null;
      },
      engine(scripted) {
        const answer = (command: string, data: unknown) => {
          const envelope = { schemaVersion: '1.0', cliVersion: 'mock-1.0.0', command, runId: 'mock-run', timestampUtc: '2025-01-01T00:00:00.000Z', success: true, data, error: null };
          return { success: true, envelope, stdout: JSON.stringify(envelope), stderr: '', exitCode: 0 };
        };
        const once = async (_settings: unknown, command: string, args: string[] = []) => {
          if (command === 'plan') return answer(command, {});
          if (command === 'profile' && args[0] === 'validate') return answer(command, { valid: true, errors: [] });
          if (command === 'profile' && args[0] === 'inspect' && /\.(endstate|zip)$/i.test(args[1] ?? '')) return answer(command, {});
          if (command === 'capabilities') return answer(command, { supportedSchemaVersions: { min: '1.0', max: '1.0' }, commands: { capture: {}, verify: {}, report: {}, revert: { flags: ['--dry-run'] } } });
          return { success: false, error: { kind: 'engine_unavailable_web', message: `The mock engine does not answer ${command}.`, command } };
        };
        const lists = ['--choices', '--only', '--restore-filter', '--show-left-out'];
        return {
          ...scripted,
          runEndstateOnce: async (settings: unknown, command: string, args: string[] = []) => {
            const result = await (scripted.runEndstateOnce ?? once)(settings, command, args) as any;
            const data = result.envelope?.data;
            if (command === 'plan' && data) data.manifest = { hash: 'mock-hash' };
            if (command === 'capabilities' && data) {
              const flagsOf = (name: string) => data.commands?.[name]?.flags ?? [];
              data.commands = {
                ...(Array.isArray(data.commands) ? {} : data.commands),
                plan: { supported: true, flags: [...lists, ...flagsOf('plan')] },
                apply: { supported: true, flags: [...lists, '--dry-run', '--enable-restore', '--expect-manifest-hash', ...flagsOf('apply')] },
              };
              data.features = { restoreFilter: { manifestEntries: '_manifest' }, captureNames: true, profileArchives: true, ...data.features };
            }
            return result;
          },
          runEndstateStreaming: async (settings: unknown, command: string, args: string[] = [], ...rest: unknown[]) => {
            const result = await scripted.runEndstateStreaming(settings, command, args, ...rest);
            const data = result?.envelope?.data;
            if (command !== 'apply' || !args.includes('--show-left-out') || !data) return result;
            const restores = args.includes('--enable-restore');
            const say = (rows: any[] = [], selected = restores) => rows.map((row) => ({ selected, ...row }));
            const given: any[] = data.restoreEntries ?? [];
            const files = (data.restoreModulesAvailable ?? []).filter(({ id }: any) => !given.some((row) => (row.module ?? row.claimedModule) === id))
              .flatMap(({ id, entryCount }: any) => Array.from({ length: entryCount }, (_, at) => (
                { type: 'copy', module: id, source: `./configs/${id}/${at}.json`, target: `C:\\test\\settings\\${id}\\${at}.json` })));
            const answered = {
              ...data, actions: say(data.actions, true), settings: data.settings && say(data.settings),
              restoreEntries: say([...given, ...files]), configResolutions: data.configResolutions && say(data.configResolutions),
            };
            const broken = brokenRules(answered, { isLook: true });
            if (broken.length > 0) throw new Error(`No engine gives this answer: ${broken.join('; ')}`);
            return { ...result, envelope: { ...result.envelope, data: answered } };
          },
        };
      },
      emitter(onEvent: Function | undefined, options: any, delayMs = 0) {
        return async (evt: unknown) => {
          options?.onNdjsonEvent?.(evt);
          onEvent?.({ type: 'stdout', data: JSON.stringify(evt) + '\n' });
          if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        };
      },
      result(data: unknown, outcome = { exitCode: 0, success: true }) {
        return { exitCode: outcome.exitCode, envelope: { success: outcome.success, data }, ndjsonEvents: [] };
      },
    };
    (window as any).__E2E_MOCK_KIT__ = kit;
  }, { defaultCapabilities, rules: String(brokenRules) });
}

/**
 * Installs the Tauri mock with the test profile, the mock-engine kit, and
 * optionally replaces the stored GUI settings (before the app reads them).
 */
export async function installEngineMocks(page: Page, opts: { settings?: Record<string, unknown> } = {}): Promise<void> {
  await installTauriMock(page, { initialProfileFiles: [TEST_PROFILE_FILE] });
  await installKit(page);
  if (opts.settings) {
    await page.addInitScript((settings) => {
      localStorage.setItem('test:endstate-gui-settings', JSON.stringify(settings));
    }, opts.settings);
  }
}

export interface MockApp {
  id: string;
  name: string;
  /** Streamed on every run. Ignored when `installs` is set. */
  status?: string;
  reason?: string;
  /** Extra `message` on the streamed event only (the envelope action keeps ''). */
  message?: string;
  /** An app to install: `to_install`/`would_install` in a preview, `installed` on a real apply. */
  installs?: boolean;
}

export interface MockEngineOptions {
  apps: MockApp[];
  /** Commands the engine reports. Defaults to capture, apply, verify, report. */
  capabilities?: string[];
  /** When false the mock ignores `--dry-run` and answers every run as a real apply. Default true. */
  readsDryRunFlag?: boolean;
  /** Which commands stream the apps. Default 'apply'; other commands return an empty success. */
  streamOn?: 'apply' | 'every-command';
  /** Pause after each streamed app. */
  itemDelayMs?: number;
  /** Pause after streaming, before the envelope, per run kind. */
  settleDelayMs?: { preview?: number; apply?: number };
  /** Exit code and envelope success of a real apply. When set, every envelope also carries `error: null`. */
  applyOutcome?: { exitCode: number; success: boolean };
  /** Name of a window counter (starting at 0) bumped on each `apply` call. */
  applyCallCounter?: string;
  /**
   * Holds a real apply until the test releases it: the mock sets
   * `window.__APPLY_STARTED__`, prints `[INSTALL] <id>` for each app it installs,
   * then waits for `window.__APPLY_RESOLVER__()` (or 10s) before streaming.
   */
  holdRealApply?: boolean;
}

/** Installs the Tauri mock, the test profile and a mock engine that streams `opts.apps`. */
export async function installMockEngine(page: Page, opts: MockEngineOptions): Promise<void> {
  await installEngineMocks(page);
  await page.addInitScript((opts) => {
    const w = window as any;
    const kit = w.__E2E_MOCK_KIT__;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    if (opts.applyCallCounter) w[opts.applyCallCounter] = 0;
    if (opts.holdRealApply) {
      w.__APPLY_STARTED__ = false;
      w.__APPLY_COMPLETE__ = false;
      w.__APPLY_RESOLVER__ = null;
    }

    w.__ENDSTATE_MOCK_ENGINE__ = kit.engine({
      runEndstateStreaming: async (_settings: any, command: string, args: string[], onEvent: Function, options?: any) => {
        const startup = kit.startup(command, opts.capabilities);
        if (startup) return startup;
        if (command !== 'apply' && opts.streamOn !== 'every-command') return kit.result({});
        if (command === 'apply' && opts.applyCallCounter) w[opts.applyCallCounter]++;

        const isDryRun = opts.readsDryRunFlag !== false && args.includes('--dry-run');

        if (!isDryRun && opts.holdRealApply) {
          w.__APPLY_STARTED__ = true;
          for (const app of opts.apps.filter((a) => a.installs)) {
            onEvent({ type: 'stdout', data: `[INSTALL] ${app.id}\n` });
          }
          await new Promise<void>((resolve) => {
            w.__APPLY_RESOLVER__ = resolve;
            setTimeout(() => {
              if (!w.__APPLY_COMPLETE__) {
                w.__APPLY_COMPLETE__ = true;
                resolve();
              }
            }, 10000);
          });
        }

        const items = opts.apps.map((app) => ({
          event: 'item',
          id: app.id,
          driver: 'winget',
          status: app.installs ? (isDryRun ? 'to_install' : 'installed') : app.status,
          reason: app.installs ? (isDryRun ? 'would_install' : 'installed') : app.reason,
          name: app.name,
          ...(app.message !== undefined ? { message: app.message } : {}),
        }));
        const emit = kit.emitter(onEvent, options, opts.itemDelayMs ?? 0);
        for (const item of items) await emit(item);

        const settleMs = isDryRun ? opts.settleDelayMs?.preview : opts.settleDelayMs?.apply;
        if (settleMs) await sleep(settleMs);

        const outcome = !isDryRun && opts.applyOutcome ? opts.applyOutcome : { exitCode: 0, success: true };
        return {
          exitCode: outcome.exitCode,
          envelope: {
            success: outcome.success,
            ...(opts.applyOutcome ? { error: null } : {}),
            data: {
              dryRun: isDryRun,
              summary: {
                total: items.length,
                success: isDryRun ? 0 : items.filter((i) => i.status === 'installed').length,
                skipped: items.filter((i) => i.status === 'present').length,
                failed: items.filter((i) => i.status === 'failed').length,
              },
              actions: items.map((i) => ({
                id: i.id, ref: i.id, driver: i.driver, name: i.name,
                status: i.status, reason: i.reason ?? '', message: '',
                version: '', manual: null,
              })),
            },
          },
          ndjsonEvents: items,
        };
      },
    });
  }, opts);
}
