/**
 * The browser tests and the walks see only the stand-in engine. Here it gets the fates of the apps in the engine's own
 * samples, and must give the same answer, the same events and the same screen as the engine did.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, userEvent, waitFor } from '@/test/test-utils';
import { contractSteps, stepsOf, type SampleStep } from '@/test/contract-samples';
import { manageCommand } from '@/e2e/mock-manage';
import { installUpdates, type Fate, type OwnRun } from '@/e2e/mock-updates';
import type { AppSettings } from '@/settings';
import { ManageScreen } from './manage-screen';

const globals = window as any;
type Row = Record<string, any>;

beforeEach(() => {
  globals.__ENDSTATE_E2E_UPDATES__ = 'work';
  globals.__ENDSTATE_E2E_FILES__ = {};
});
afterEach(() => {
  for (const key of Object.keys(globals)) if (key.startsWith('__ENDSTATE_') || key.startsWith('__endstate_')) delete globals[key];
});

const isPreview = ({ args }: SampleStep) => args.includes('--dry-run');
const steps = stepsOf('install-updates').filter((step) => step.answer.success);
const runs = steps.filter((step) => !isPreview(step));

const fatesOf = ({ answer }: SampleStep): Record<string, Fate> => Object.fromEntries((answer.data.apps as Row[]).map((app) => [app.ref, {
  status: app.status, reason: app.reason, sees: app.installedVersion, rebootRequired: app.rebootRequired,
  open: app.open ?? null, permission: app.permission,
}]));

/** What the engine's answer says about the apps and the save, for the stand-in. */
const fromSample = (step: SampleStep, preview?: SampleStep): OwnRun => ({
  fates: fatesOf(step),
  plan: isPreview(step) ? fatesOf(step) : preview && fatesOf(preview),
  save: step.answer.data.save?.status === 'no_save' ? 'none' : step.answer.data.save?.reason,
  lacks: (step.answer.data.apps as Row[]).filter((app) => app.inSave === false && step.answer.data.save.status !== 'failed').map((app) => app.ref),
  others: step.answer.data.alsoChanged,
});

/** The rows of `scan` for the apps of a sample. */
const appsOf = ({ answer }: SampleStep): Row[] => (answer.data.apps as Row[]).map(({ source, ref, name, version }) => (
  { source, ref, name, version, installed: true, change: 'same', saved: { version } }));

async function standIn(step: SampleStep, args = step.args) {
  const events: unknown[] = [];
  globals.__ENDSTATE_E2E_FILES__ = { ...globals.__ENDSTATE_E2E_FILES__, 'rows.json': JSON.stringify(step.from), stop: '' };
  if (!step.answer.data.stopped) delete globals.__ENDSTATE_E2E_FILES__.stop;
  const answer = await installUpdates(args, appsOf(step), (event) => events.push(event));
  return { data: answer!.data as Row, events };
}

/** Without what differs in each run. */
const plain = (value: unknown) => JSON.parse(JSON.stringify(value, (key, part) => (['runId', 'timestamp', 'since'].includes(key) || (key === 'id' && /^\d|^example$/.test(String(part))) ? undefined : part)));

describe('the stand-in engine against the samples of the engine', () => {
  // A run that a person stopped halfway has its first app only before the stop.
  const whole = steps.filter((step) => !step.answer.data.stopped);

  it.each(whole)('gives the answer of $name', async (step) => {
    globals.__ENDSTATE_E2E_RUN__ = fromSample(step);
    if (step.events.some((event: any) => event.for === 'installer')) globals.__ENDSTATE_E2E_UPDATES__ = 'long_installer';
    const { data, events } = await standIn(step);
    expect(plain(data)).toEqual(plain(step.answer.data));
    expect(plain(events)).toEqual(plain(step.events));
  });
});

/** An engine whose `scan` and `updates` have the apps of a sample. */
function engine(step: SampleStep, install: (args: string[], onEvent: (event: unknown) => void) => Promise<unknown>) {
  const sources = [...new Set((step.answer.data.apps as Row[]).map((app) => app.source))].map((source) => ({ source, status: 'succeeded' }));
  const answers: Record<string, () => unknown> = {
    scan: () => ({ checkedAt: '2031-05-04T08:00:00Z', sources, apps: appsOf(step), changes: { sameComputer: true, savedAt: '2031-05-04T07:00:00Z', counts: {} }, restartDue: [] }),
    updates: () => ({ checkedAt: '2031-05-04T08:00:00Z', sources, updates: step.from!.updates, notChecked: [], count: step.from!.updates.length }),
  };
  return async (_: AppSettings, command: string, args: string[], __: unknown, options: { onNdjsonEvent?: (event: unknown) => void } = {}) => {
    const data = command === 'install-updates' ? await install(args, (event) => options.onNdjsonEvent?.(event)) : answers[command]();
    const envelope = { success: true, data, error: null };
    return { exitCode: 0, stdout: JSON.stringify(envelope), stderr: '', envelope, ndjsonEvents: [] };
  };
}

const words = () => {
  const main = document.querySelector('h1')!.closest('[data-testid="manage-screen"]') ?? document.body;
  return Array.from(main.querySelectorAll('h1, h1 + p, h2, h3, li p, li[data-row], button')).map((one) => `${one.tagName} ${one.textContent}${one.hasAttribute('disabled') ? ' (off)' : ''}`);
};
const button = (start: RegExp) => Array.from(document.querySelectorAll('button')).find((one) => start.test(one.textContent!) && !one.disabled);
const press = async (start: RegExp) => {
  await waitFor(() => expect(button(start)).toBeDefined());
  await userEvent.click(button(start)!);
};

const open = (save: string) => renderWithProviders(<ManageScreen
  settings={{} as AppSettings} open atStart={false} canLookForUpdates canUpdate keepsSaves={false} save={save} saveMark="" dailyCheck={null} saveSwitch={null}
  onChecked={vi.fn()} onRunning={vi.fn()} onRestarts={vi.fn()} history={false} onHistory={vi.fn()} onSave={vi.fn()} onBack={vi.fn()}
/>);

/** Goes with an engine from the overview to the results, and keeps each word of the preview and the results. */
async function walk(run: ReturnType<typeof engine>, step: SampleStep) {
  globals.__ENDSTATE_MOCK_ENGINE__ = { runEndstateStreaming: run };
  const { unmount } = open(step.answer.data.save?.status === 'no_save' ? '' : 'C:/Example/save.zip');
  const said: Record<string, string[]> = {};
  await press(/^Update \d+ apps?$/);
  const isOver = () => !!document.querySelector('[data-testid="manage-screen"] input') && /updated$|did not update$|^Restart the computer|clear result|^Up to date already/.test(document.querySelector('h1')!.textContent!);
  await waitFor(() => expect(isOver() || /^(Update .*\?$|Nothing can be updated|Up to date already)/.test(document.querySelector('h1')!.textContent!)).toBe(true));
  if (!isOver()) {
    said.preview = words();
    if (button(/^Update \d+ apps?$/)) {
      await press(/^Update \d+ apps?$/);
      await waitFor(() => expect(isOver()).toBe(true));
    }
  }
  if (isOver()) {
    said.results = words();
    await press(/^List$/);
    said.list = words();
  }
  await act(async () => unmount());
  return said;
}

describe('the screen with the samples of the engine', () => {
  // The run with the rows of the preview before it, when the sample has one.
  const pairs = runs.filter((step) => !step.args.includes('--only')).map((step) => {
    const before = contractSteps[contractSteps.indexOf(step) - 1];
    const same = before && isPreview(before) && before.name.split(',')[0] === step.name.split(',')[0] && before.answer.success;
    return { name: step.name, step, preview: same ? before : undefined };
  });

  it.each(pairs)('is the same as with the stand-in: $name', async ({ step, preview }) => {
    const own = async (args: string[], onEvent: (event: unknown) => void) => {
      globals.__ENDSTATE_E2E_RUN__ = fromSample(step, preview);
      // The rows of the sample, in its order, so that both engines answer the same question.
      globals.__ENDSTATE_E2E_FILES__[args[args.indexOf('--from') + 1]] = JSON.stringify(step.from);
      return (await installUpdates(args, appsOf(step), onEvent))!.data;
    };
    const engines = async (args: string[], onEvent: (event: unknown) => void) => {
      const sample = args.includes('--dry-run') ? preview : step;
      if (!sample) return own(args, onEvent);
      sample.events.forEach(onEvent);
      return sample.answer.data;
    };
    const real = await walk(engine(step, engines), step);
    globals.__endstate_e2e_saved = undefined;
    globals.__endstate_e2e_restarts = undefined;
    expect(await walk(engine(step, own), step)).toEqual(real);
    expect((real.results ?? real.preview).length).toBeGreaterThan(2);
  });
});

describe('the restarts and the update that was cut off, as the engine says them', () => {
  const scans = contractSteps.filter((step) => step.args[0] === 'scan' && step.answer.data.restartDue);
  const restartIn = (step: SampleStep) => (step.answer.data.restartDue as Row[])[0];

  /** The overview with the answer of a sample. The source has a newer version of each app. */
  async function overview(step: SampleStep) {
    const { scan } = { scan: { checkedAt: '2031-05-20T08:00:00Z', ...step.answer.data } };
    const rows = (scan.apps as Row[]).map(({ source, ref, name, version }) => ({ source, ref, name, version, available: '9.0' }));
    const answers: Record<string, unknown> = { scan, updates: { checkedAt: scan.checkedAt, sources: [{ source: 'winget', status: 'succeeded' }], updates: rows, notChecked: [], count: rows.length } };
    globals.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: async (_: AppSettings, command: string) => ({ exitCode: 0, stdout: '', stderr: '', envelope: { success: true, data: answers[command], error: null }, ndjsonEvents: [] }),
    };
    const { unmount } = open('');
    await waitFor(() => expect(document.querySelector('h1')!.textContent).not.toMatch(/^Checking/));
    const seen = {
      title: document.querySelector('h1')!.textContent,
      app: document.querySelector('[data-app]')!.getAttribute('aria-label'),
      cutOff: document.querySelector('h1 + p')!.textContent!.match(/^The update of .*$/)?.[0],
    };
    await act(async () => unmount());
    return seen;
  }

  it('has some', () => expect(scans.length).toBe(5));

  it.each(scans)('$name', async (step) => {
    const due = restartIn(step);
    const { name } = (step.answer.data.apps as Row[])[0];
    const interrupted = step.answer.data.interrupted;
    expect(await overview(step)).toEqual({
      title: due && !due.reason ? 'Restart the computer to finish 1 update' : '1 app can be updated',
      app: due && !due.reason ? `${name}, needs a restart` : due ? `${name}, can be updated, may need a restart` : `${name}, can be updated`,
      cutOff: interrupted && `The update of ${interrupted.name} was interrupted. Check that the app works Hide`,
    });
  });

  it.each([['restart_due', (step: SampleStep) => restartIn(step) && !restartIn(step).reason], ['restart_unsure', (step: SampleStep) => restartIn(step)?.reason], ['cut_off', (step: SampleStep) => step.answer.data.interrupted]] as const)(
    'the stand-in has the same fields in the scene %s', async (scene, isLike) => {
      const sample = scans.find(isLike)!.answer.data;
      globals.__ENDSTATE_E2E_MANAGE__ = scene;
      const { data } = (await manageCommand('scan', [], undefined)) as { data: Row };
      const fields = (answer: Row) => [answer.restartDue.map((row: Row) => [Object.keys(row).sort(), row.reason]), answer.interrupted && Object.keys(answer.interrupted).sort()];
      expect(fields(data)).toEqual(fields(sample));
    },
  );
});
