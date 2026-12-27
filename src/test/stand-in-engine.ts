/**
 * The one engine of the tests. It answers every command of the screens for invented things: `capture` for a computer
 * (`save-engine/stand-in.ts`), and `plan`, `apply` and `verify` for a setup (`fake-setup-engine.ts`). The tests of the
 * app and those in the browser both ask it, so Save and Set up never see two engines.
 */
import type { EndstateCapabilitiesData } from '../types';
import { answerOf, capabilitiesOf, listOf, type Answer, type FakeSetup } from './fake-setup-engine';
import { Refusal, standIn, type Computer } from './save-engine/stand-in';

export interface Invented {
  /** What Save finds. */
  computer?: Computer;
  /** What Set up opens. */
  setup?: FakeSetup;
  capabilities?: EndstateCapabilitiesData;
  /** Where a capture writes its file. */
  savesTo?: string;
}

function capture(computer: Computer, args: readonly string[], outputPath: string): Answer {
  try {
    return { data: { ...standIn(computer, listOf(args, '--exclude')), outputPath, outputFormat: 'zip' }, events: [], error: null };
  } catch (failure) {
    if (!(failure instanceof Refusal)) throw failure;
    return { events: [], error: { code: failure.code, message: failure.message } };
  }
}

export function engineAnswer({ computer, setup, capabilities, savesTo = '/test/capture-cache/capture.endstate' }: Invented, command: string, args: readonly string[]): Answer {
  if (command === 'capabilities') return { data: (capabilities ?? capabilitiesOf()) as unknown as Record<string, unknown>, events: [], error: null };
  if (command === 'capture' && computer) return capture(computer, args, savesTo);
  if (setup && ['plan', 'apply', 'verify'].includes(command)) return answerOf(setup, command, [...args]);
  return { data: command === 'report' ? { reports: [] } : {}, events: [], error: null };
}
