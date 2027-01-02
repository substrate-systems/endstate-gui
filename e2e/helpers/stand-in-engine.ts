import type { Page } from '@playwright/test';
import type { DestinationChoice } from '../../src/types';
import type { Answer } from '../../src/test/fake-setup-engine';
import { engineAnswer, type Invented } from '../../src/test/stand-in-engine';
import { installEngineMocks } from './mock-engine';

export type Choices = Record<string, DestinationChoice>;
export interface Asked { command: string; args: string[]; /** What the person chose for this setup so far. */ choices: Choices }

/**
 * The app in a browser with the one stand-in engine of the tests, which decides by itself what each command does.
 * `invented` gives the computer and the setup of the moment, so a test can change them between two commands. `also`
 * answers a command that the engine has no answer for. Gives each command with its arguments. `__holdAt` in the page
 * is the name of an app at which a run waits until `__goOn` is called.
 */
export async function installStandInEngine(
  page: Page, invented: (asked: Asked) => Invented,
  { settings = {}, also }: { settings?: Record<string, unknown>; also?: (asked: Asked) => Answer['data'] | Promise<Answer['data']> } = {},
): Promise<string[][]> {
  const calls: string[][] = [];
  let choices: Choices = {};
  let captures = 0;
  await installEngineMocks(page, { settings: { engineMode: 'bundled', dryRunEnabled: false, ...settings } });
  await page.exposeFunction('__choose', (apps?: Choices) => { choices = apps ?? choices; return choices; });
  await page.exposeFunction('__answer', async (command: string, args: string[]): Promise<Answer> => {
    calls.push([command, ...args]);
    if (command === 'capture') captures += 1;
    const data = await also?.({ command, args, choices });
    return data ? { data, events: [], error: null } : engineAnswer({ savesTo: `C:\\cache\\capture-${captures}.endstate`, ...invented({ command, args, choices }) }, command, args);
  });
  await page.addInitScript(() => {
    const w = window as any;
    const envelopeOf = ({ data, error }: any) => ({ success: !error, ...(data ? { data } : {}), ...(error ? { error } : {}) });
    // The app checks each field of this answer.
    const inspected = (said: any) => ({ schemaVersion: '1.0', cliVersion: 'mock-1.0.0', command: 'profile', runId: 'r', timestampUtc: '2026-01-01T00:00:00Z', error: null, ...envelopeOf(said) });
    window.addEventListener('DOMContentLoaded', () => {
      const invoke = w.__TAURI__.core.invoke;
      w.__TAURI__.core.invoke = async (command: string, args: any) => {
        if (command !== 'setup_destination_choices') return invoke(command, args);
        const apps = await w.__choose(args.apps);
        return { apps, path: Object.keys(apps).length ? '/private/choices.json' : null };
      };
    });
    w.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateOnce: async (_settings: unknown, command: string, args: string[] = []) => {
        const said = await w.__answer(command, args);
        const envelope = command === 'profile' && args[0] === 'inspect' ? inspected(said) : envelopeOf(said);
        return { success: !said.error, exitCode: said.error ? 1 : 0, stdout: JSON.stringify(envelope), stderr: '', envelope };
      },
      runEndstateStreaming: async (_settings: unknown, command: string, args: string[] = [], _onEvent: unknown, options: any) => {
        const said = await w.__answer(command, args);
        const isRun = command === 'apply' && !args.includes('--dry-run');
        for (const event of said.events) {
          if (isRun && w.__holdAt && event.name === w.__holdAt) {
            options?.onNdjsonEvent?.({ version: 1, runId: 'r', timestamp: '2026-01-01T00:00:00Z', ...event, status: 'installing', reason: null });
            await new Promise<void>((go) => { w.__goOn = go; });
          }
          options?.onNdjsonEvent?.({ version: 1, runId: 'r', timestamp: '2026-01-01T00:00:00Z', ...event });
        }
        return { exitCode: said.error ? 1 : 0, stdout: '', stderr: '', envelope: envelopeOf(said), ndjsonEvents: said.events };
      },
    };
  });
  return calls;
}
