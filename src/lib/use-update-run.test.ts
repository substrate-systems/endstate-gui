import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateScene } from '@/e2e/mock-updates';
import { runEndstateStreaming } from '@/e2e/mock-engine';
import type { AppSettings } from '../settings';
import { stepsOf } from '@/test/contract-samples';
import type { OfferedUpdate } from './manage-answer';
import { invoke } from './tauri-bridge';
import { parseStreamingEvent, type StreamingEvent } from './streaming-events';
import { saveOf, whyNotSaved } from './run-save';
import { parseInstallUpdates, type RunApp } from './update-answer';
import { follow, leftIn, resultsOf, useUpdateRun, type RunProgress } from './use-update-run';

vi.mock('./tauri-bridge', async (original) => {
  const bridge = await original<typeof import('./tauri-bridge')>();
  return { ...bridge, invoke: vi.fn(bridge.invoke) };
});

const offer = (ref: string): OfferedUpdate => ({
  source: 'winget', ref, name: ref, version: '1.0', available: '2.0',
  // The engine knows more about the app than this app does.
  sent: { source: 'winget', ref, version: '1.0', available: '2.0', listed: { id: 'example', version: '1.0' } },
} as OfferedUpdate);
const CHOSEN = ['Example.Paint', 'Example.Notes', 'Example.Chat'].map(offer);

const globals = window as any;
const files = () => globals.__ENDSTATE_E2E_FILES__ as Record<string, string>;
let sent: Array<{ args: string[]; rows: unknown }>;

function begin(scene: UpdateScene, { slow = false } = {}) {
  globals.__ENDSTATE_E2E_MANAGE__ = 'usual';
  globals.__ENDSTATE_E2E_UPDATES__ = scene;
  globals.__ENDSTATE_E2E_STEPS__ = slow;
  hook = renderHook(() => useUpdateRun({} as AppSettings)).result;
  return hook;
}
let hook: { current: ReturnType<typeof useUpdateRun> };
const step = () => act(async () => { globals.__endstate_e2e_step(); await new Promise((resolve) => setTimeout(resolve, 0)); });

/** The fake engine, which answers as its scene says. */
function usualEngine() {
  globals.__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: (settings: AppSettings, command: string, args: string[], ...rest: [any, any]) => {
      sent.push({ args, rows: JSON.parse(files()[args[args.indexOf('--from') + 1]]).updates });
      return runEndstateStreaming(settings, command, args, ...rest);
    },
  };
}

beforeEach(() => {
  sent = [];
  globals.__ENDSTATE_E2E_FILES__ = {};
  usualEngine();
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const key of Object.keys(globals)) if (key.startsWith('__ENDSTATE_') || key.startsWith('__endstate_')) delete globals[key];
});

const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));
type Hook = ReturnType<typeof begin>;
const prepared = (run: Hook, chosen = CHOSEN) => act(() => run.current.prepare(chosen));
/** Begins to update. `end` waits for the end of it. */
async function started(run: Hook): Promise<{ end: () => Promise<void> }> {
  let whole: Promise<void>;
  await act(async () => { whole = run.current.start(); await nextTurn(); });
  return { end: () => act(() => whole) };
}
/** Replaces the engine. `events` go out one after the other before the answer. */
function engine(answer: (args: string[], send: (event: object) => void) => Promise<object | null>) {
  const about = { version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z' };
  globals.__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: async (_settings: AppSettings, command: string, args: string[], _onOutput: unknown, options: any) => {
      sent.push({ args, rows: JSON.parse(files()[args[args.indexOf('--from') + 1]]).updates });
      const envelope = await answer(args, (event) => options.onNdjsonEvent({ ...about, ...event }));
      return { envelope: envelope && { command, ...envelope }, exitCode: envelope ? 0 : 1 };
    },
  };
}
const answerOf = (rows: Array<Record<string, unknown>>, more = {}) => ({ success: true, data: { dryRun: false, stopped: false, permission: { asks: [] }, apps: rows, ...more } });
const rowOf = (ref: string, more = {}) => ({ source: 'winget', ref, name: ref, version: '1.0', available: '2.0', ...more });
const itemOf = (ref: string, status: string, more = {}) => ({ event: 'item', id: ref, driver: 'winget', status, reason: null, ...more });
const results = (run: Hook) => {
  expect(run.current.run?.phase).toBe('ended');
  return (run.current.run as any).results as RunApp[];
};
const saved = (run: Hook) => saveOf(results(run));
const alsoChanged = (run: Hook) => (run.current.run as any).alsoChanged.map((app: any) => app.name);
const became = (run: Hook) => results(run).map((app) => [app.ref.split('.')[1], app.status, app.reason]);

describe('a run of updates', () => {
  it('gives back the rows as the engine sent them, first for the preview and then for the run', async () => {
    const run = begin('work');
    await prepared(run);
    expect(run.current.run).toMatchObject({ phase: 'listed', plan: { apps: [{ status: 'to_update' }, {}, {}] } });
    expect(sent).toHaveLength(1);
    expect(sent[0].args).toContain('--dry-run');
    expect(sent[0].rows).toEqual(CHOSEN.map((row) => row.sent));

    await act(() => run.current.start());
    expect(sent[1].args).not.toContain('--dry-run');
    expect(sent[1].rows).toEqual(CHOSEN.map((row) => row.sent));
    expect(run.current.run).toMatchObject({ phase: 'ended' });
    expect(saved(run)).toBe('saved');
    expect(became(run)).toEqual([['Paint', 'updated', undefined], ['Notes', 'updated', undefined], ['Chat', 'updated', undefined]]);
    expect(files()).toEqual({});
  });

  it('updates only the apps that the preview wanted to update', async () => {
    const run = begin('trouble');
    await prepared(run);
    expect((run.current.run as any).plan.apps.map((app: RunApp) => app.status)).toEqual(['skipped', 'to_update', 'to_update']);
    await act(() => run.current.start());
    expect(sent[1].rows).toEqual(CHOSEN.slice(1).map((row) => row.sent));
  });

  it('asks again only for the app that got a no, and keeps the other results', async () => {
    const run = begin('questions');
    await prepared(run);
    await act(() => run.current.start());
    expect(results(run).map((app) => app.status)).toEqual(['skipped', 'updated', 'updated']);
    await act(() => run.current.repeat(results(run).map((app) => app.key)));
    expect(sent[2].rows).toEqual([CHOSEN[0].sent]);
    expect(became(run)).toEqual([['Paint', 'updated', undefined], ['Notes', 'updated', undefined], ['Chat', 'updated', undefined]]);
  });

  it('starts nothing twice, and a run stays when the person leaves', async () => {
    const run = begin('work', { slow: true });
    await prepared(run);
    let whole: Promise<void>;
    await act(async () => {
      whole = run.current.start();
      void run.current.start();
      void run.current.prepare(CHOSEN);
      await nextTurn();
      run.current.close();
    });
    expect(run.current.run?.phase).toBe('running');
    expect(sent).toHaveLength(2);
    for (const _ of CHOSEN) await step();
    await act(() => whole);
    expect(run.current.run?.phase).toBe('ended');
    act(() => run.current.close());
    expect(run.current.run).toBeNull();
    // Nothing is left to start or to repeat.
    await act(async () => { await run.current.start(); await run.current.repeat([]); });
    expect(sent).toHaveLength(2);
  });

  it('has started nothing when another installer still runs', async () => {
    const run = begin('installer_running');
    await prepared(run);
    expect(run.current.run).toMatchObject({ phase: 'failed', problem: { installer: { source: 'winget', name: 'Example Paint', since: '2025-01-01T13:00:00Z' } } });
  });

  it('says that nothing was updated when the file for the run cannot be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const run = begin('work');
    await prepared(run);
    delete globals.__ENDSTATE_E2E_FILES__;
    await act(() => run.current.start());
    expect(run.current.run?.phase).toBe('failed');
    expect(sent).toHaveLength(1);
  });

  it('does not start when the file cannot be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const run = begin('work');
    delete globals.__ENDSTATE_E2E_FILES__;
    await prepared(run);
    expect(run.current.run?.phase).toBe('failed');
    expect(sent).toHaveLength(0);
  });
});

describe('what the person said last', () => {
  it('stops after the app that is updated now', async () => {
    const run = begin('work', { slow: true });
    await prepared(run);
    const { end } = await started(run);
    expect((run.current.run as any).progress.stop).toBeUndefined();
    await act(() => run.current.stop());
    expect((run.current.run as any).progress.stop).toBe('told');
    await step();
    await end();
    expect(became(run)).toEqual([['Paint', 'updated', undefined], ['Notes', 'not_started', 'stopped'], ['Chat', 'not_started', 'stopped']]);
    expect(files()).toEqual({});
  });

  it('starts no app when the person stops before the engine knows of the run', async () => {
    const run = begin('work');
    await prepared(run);
    await act(async () => {
      const whole = run.current.start();
      await run.current.stop();
      await whole;
    });
    expect(sent).toHaveLength(1);
    expect(results(run).map((app) => [app.status, app.canRetry])).toEqual([['not_started', true], ['not_started', true], ['not_started', true]]);
    expect(files()).toEqual({});
  });

  it('tells the engine again about a stop that did not reach it, and says so meanwhile', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const run = begin('work', { slow: true });
    await prepared(run);
    const { end } = await started(run);
    const written = files();
    let refuse = true;
    globals.__ENDSTATE_E2E_FILES__ = new Proxy(written, {
      set: (target, path: string, value) => { if (refuse && /stop/.test(path)) throw new Error('The disk is full.'); target[path] = value; return true; },
    });
    await act(async () => { void run.current.stop(); await nextTurn(); });
    expect((run.current.run as any).progress.stop).toBe('not_told');
    await step();
    // The engine does not know it yet, so it goes on with the next app.
    expect((run.current.run as any).progress).toMatchObject({ stop: 'not_told', current: expect.stringContaining('Notes') });
    refuse = false;
    await vi.waitFor(() => expect((run.current.run as any).progress.stop).toBe('told'), { timeout: 5000 });
    await step();
    await end();
    expect(became(run).map(([, status]) => status)).toEqual(['updated', 'updated', 'not_started']);
    expect(written).toEqual({});
  });

  it('keeps a no when the engine ends without an answer, and repeats nothing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const run = begin('work');
    await prepared(run);
    engine(async (_args, send) => {
      send(itemOf('Example.Paint', 'updating'));
      send(itemOf('Example.Paint', 'skipped', { reason: 'cancelled_by_user', message: 'Windows did not get your yes.' }));
      send(itemOf('Example.Notes', 'updating'));
      return null;
    });
    await act(() => run.current.start());
    expect(run.current.run).toMatchObject({ phase: 'ended', problem: { message: 'The engine gave no answer.' } });
    expect(results(run).map(({ status, reason, message, canRetry }) => [status, reason, message, canRetry])).toEqual([
      ['skipped', 'cancelled_by_user', 'Windows did not get your yes.', false],
      ['unknown', undefined, undefined, false], ['unknown', undefined, undefined, false],
    ]);
    await act(() => run.current.repeat(results(run).map((app) => app.key)));
    expect(sent).toHaveLength(2);
  });

  it('opens no preview that comes after the person left', async () => {
    const run = begin('work');
    let answer: () => void;
    const held = new Promise<void>((resolve) => { answer = resolve; });
    engine(async () => { await held; return { success: true, data: { dryRun: true, permission: { asks: [] }, apps: [] } }; });
    let whole: Promise<void>;
    await act(async () => { whole = run.current.prepare(CHOSEN); await nextTurn(); });
    expect(run.current.run?.phase).toBe('preparing');
    act(() => run.current.close());
    await act(async () => { answer(); await whole; });
    expect(run.current.run).toBeNull();
  });

  it('shows the preview of the last press, also when an earlier one still runs', async () => {
    const run = begin('work');
    const answers: Array<() => void> = [];
    engine(async (args) => {
      const { updates } = JSON.parse(files()[args[args.indexOf('--from') + 1]]);
      await new Promise<void>((resolve) => { answers.push(resolve); });
      return { success: true, data: { dryRun: true, permission: { asks: [] }, apps: updates.map((row: any) => ({ ...row, status: 'to_update' })) } };
    });
    const press = (chosen: OfferedUpdate[]) => act(async () => { void run.current.prepare(chosen); await nextTurn(); });
    await press(CHOSEN);
    act(() => run.current.close());
    await press(CHOSEN.slice(0, 1));
    expect(run.current.run).toMatchObject({ phase: 'preparing', chosen: [{ ref: 'Example.Paint' }] });
    await act(async () => { answers[1](); await nextTurn(); });
    expect(run.current.run).toMatchObject({ phase: 'listed', plan: { apps: [{ ref: 'Example.Paint' }] } });
    await act(async () => { answers[0](); await nextTurn(); });
    expect((run.current.run as any).plan.apps).toHaveLength(1);
  });

  it('leaves no file behind when the stop comes after the end', async () => {
    const run = begin('work', { slow: true });
    await prepared(run, CHOSEN.slice(0, 1));
    const { end } = await started(run);
    let write = () => {};
    vi.mocked(invoke).mockImplementationOnce(async (_command, args: any) => {
      await new Promise<void>((resolve) => { write = resolve; });
      files()[args.path] = args.content;
    });
    let stopped: Promise<void>;
    await act(async () => { stopped = run.current.stop(); await nextTurn(); });
    await step();
    await end();
    await act(async () => { write(); await stopped; });
    expect(became(run)).toEqual([['Paint', 'updated', undefined]]);
    expect(files()).toEqual({});
  });
});

describe('a word of a later engine for the end of an app', () => {
  it('reaches the run, moves it on, and is no result that this app knows', async () => {
    const run = begin('work');
    await prepared(run);
    let read: Array<StreamingEvent | null> = [];
    globals.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: async (_settings: AppSettings, command: string, _args: string[], _onOutput: unknown, options: any) => {
        const about = { version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z' };
        read = [itemOf('Example.Paint', 'updating'), itemOf('Example.Paint', 'put_in_line')].map((event) => parseStreamingEvent(JSON.stringify({ ...about, ...event }), options));
        for (const event of read) if (event) options.onNdjsonEvent(event);
        return { envelope: { command, success: true, data: { dryRun: false, apps: [rowOf('Example.Paint', { status: 'put_in_line' })] } } };
      },
    };
    await act(() => run.current.start());
    expect(read).toHaveLength(2);
    expect(read).not.toContain(null);
    expect(became(run)[0]).toEqual(['Paint', 'put_in_line', undefined]);
  });

  it('is an end in the count and in the line', () => {
    const app = { key: JSON.stringify(['winget', 'Example.Paint']), source: 'winget', ref: 'Example.Paint', name: 'Paint' } as RunApp;
    const about = { version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z' };
    const go = (...events: object[]) => events.reduce((progress: RunProgress, event) => follow(progress, { ...about, ...event } as StreamingEvent), { apps: [app, { ...app, key: 'b', ref: 'b' }], said: {} });
    const after = go(itemOf('Example.Paint', 'updating'), itemOf('Example.Paint', 'put_in_line'));
    expect(leftIn(after)).toBe(1);
    expect(after).toMatchObject({ current: undefined, unsure: true });
    // The next word that this app knows says again where the run is.
    expect(follow(after, { ...about, ...itemOf('Example.Paint', 'updated') } as StreamingEvent).unsure).toBeUndefined();
    expect(follow(after, { ...about, event: 'waiting', for: 'permission', items: [{ id: 'Example.Paint', driver: 'winget' }] } as unknown as StreamingEvent).unsure).toBeUndefined();
  });
});

describe('a run without its whole answer', () => {
  /** A preview of all three apps, and then this engine. */
  async function after(answer: Parameters<typeof engine>[0]) {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const run = begin('work');
    await prepared(run);
    engine(answer);
    await act(() => run.current.start());
    return run;
  }

  it('knows only what the events said', async () => {
    const run = await after(async (_args, send) => { send(itemOf('Example.Paint', 'updated')); send(itemOf('Example.Notes', 'to_update')); return null; });
    expect(run.current.run).toMatchObject({ phase: 'ended', problem: { message: 'The engine gave no answer.' } });
    expect(results(run).map((app) => [app.status, app.onlyEvent, app.canRetry])).toEqual([['updated', true, false], ['unknown', true, false], ['unknown', true, false]]);
  });

  it('knows nothing without an event', async () => {
    expect(became(await after(async () => null)).map(([, status]) => status)).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it('does not take the answer of a preview for the answer of a run', async () => {
    const run = await after(async () => ({ success: true, data: { dryRun: true, permission: { asks: [] }, apps: CHOSEN.map((row) => rowOf(row.ref, { status: 'updated' })) } }));
    expect(run.current.run).toMatchObject({ problem: { message: 'Endstate cannot read the answer of its engine.' } });
    expect(became(run).map(([, status]) => status)).toEqual(['unknown', 'unknown', 'unknown']);
  });

  it('knows that something began when the engine says no after the first app', async () => {
    const run = await after(async (_args, send) => { send(itemOf('Example.Paint', 'updated')); return { success: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } }; });
    expect(run.current.run).toMatchObject({ phase: 'ended', problem: { message: 'Something went wrong.' } });
    expect(became(run).map(([, status]) => status)).toEqual(['updated', 'unknown', 'unknown']);
  });

  it('has started nothing when the engine says no at once', async () => {
    const run = await after(async () => ({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } }));
    expect(run.current.run).toMatchObject({ phase: 'failed', problem: { message: 'Something went wrong.' } });
  });

  it('takes an app that the answer leaves out from the events', async () => {
    const run = await after(async (_args, send) => {
      send(itemOf('Example.Notes', 'failed', { reason: 'disk_full' }));
      return answerOf([rowOf('Example.Paint', { status: 'updated', installedVersion: '2.0' })]);
    });
    expect(became(run)).toEqual([['Paint', 'updated', undefined], ['Notes', 'failed', 'disk_full'], ['Chat', 'unknown', undefined]]);
  });

  it('loses no app when the answer has none', async () => {
    const run = await after(async (_args, send) => { for (const { ref } of CHOSEN) send(itemOf(ref, 'updated')); return { success: true, data: { dryRun: false, apps: null } }; });
    expect(results(run).map((app) => [app.status, app.onlyEvent])).toEqual([['updated', true], ['updated', true], ['updated', true]]);
  });
});

describe('a repeat', () => {
  const failed = (ref: string, canRetry: boolean) => rowOf(ref, { status: 'failed', reason: canRetry ? 'unreachable' : 'update_by_hand', canRetry });
  const newIn = (ref: string, save?: string) => rowOf(ref, { status: 'updated', installedVersion: '2.0', ...(save && save !== 'no_save' && { inSave: save === 'saved' }) });

  async function repeated(save: string | undefined, again: Parameters<typeof engine>[0]) {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const run = begin('work');
    usualEngine();
    await prepared(run);
    engine(async () => answerOf([newIn('Example.Paint', save), failed('Example.Notes', true), failed('Example.Chat', false)], save && { save: { status: save, ...(save === 'failed' && { reason: 'write_failed' }) }, alsoChanged: [{ source: 'winget', ref: 'Example.Mail', name: 'Mail', from: '1', to: '2' }] }));
    await act(() => run.current.start());
    engine(again);
    await act(() => run.current.repeat(results(run).map((app) => app.key)));
    return run;
  }

  it('sends only the apps that can be repeated', async () => {
    await repeated('saved', async () => answerOf([newIn('Example.Notes')]));
    expect(sent[2].rows).toEqual([CHOSEN[1].sent]);
  });

  it('keeps the earlier results and the save when the engine refuses it', async () => {
    const run = await repeated('no_save', async () => ({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } }));
    expect(became(run)).toEqual([['Paint', 'updated', undefined], ['Notes', 'failed', 'unreachable'], ['Chat', 'failed', 'update_by_hand']]);
    expect(run.current.run).toMatchObject({ problem: { message: 'Something went wrong.' } });
    expect(saved(run)).toBe('no_save');
  });

  it('knows no longer about an app whose repeat gave no answer', async () => {
    expect(became(await repeated('saved', async () => null)).map(([, status]) => status)).toEqual(['updated', 'unknown', 'failed']);
  });

  it('says nothing about the save of a repeat that gave no answer, whatever became of the first one', async () => {
    const run = await repeated('failed', async (_args, send) => { send(itemOf('Example.Notes', 'updated')); return null; });
    const [paint, notes] = results(run);
    expect(paint).toMatchObject({ inSave: false, save: { status: 'failed' } });
    expect([notes.status, notes.inSave, notes.save, notes.savedLater, notes.installedVersion]).toEqual(['updated', undefined, undefined, undefined, undefined]);
    expect([saveOf(results(run)), whyNotSaved(results(run))]).toEqual(['in_part', undefined]);
  });

  it('says of a repeat that began nothing only that, whatever became of the first run', async () => {
    const run = begin('work');
    usualEngine();
    await prepared(run);
    engine(async () => answerOf([rowOf('Example.Paint', { status: 'failed', reason: 'update_failed', installedVersion: '2.0', newVersionPresent: true, canRetry: true, inSave: false })], { save: { status: 'failed' } }));
    await act(() => run.current.start());
    await act(async () => {
      const whole = run.current.repeat([results(run)[0].key]);
      await run.current.stop();
      await whole;
    });
    const [{ key, source, ref, name, version, available, newest, ...said }] = results(run);
    expect(said).toEqual({ status: 'not_started', reason: 'stopped', rebootRequired: false, canRetry: true });
  });

  it('never repeats an app without an answer, whatever the preview said of it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const run = begin('work');
    engine(async (args) => (args.includes('--dry-run')
      ? { success: true, data: { dryRun: true, permission: { asks: [] }, apps: CHOSEN.map(({ ref }) => rowOf(ref, { status: 'to_update', canRetry: true })) } } : null));
    await prepared(run);
    await act(() => run.current.start());
    expect(results(run).map((app) => [app.status, app.canRetry])).toEqual([['unknown', false], ['unknown', false], ['unknown', false]]);
    await act(() => run.current.repeat(results(run).map((app) => app.key)));
    expect(sent).toHaveLength(2);
  });

  it('does not forget what became of the first save, also when the person leaves meanwhile', async () => {
    const updated = (save: string, more = {}) => async () => answerOf([newIn('Example.Notes', save)], { save: { status: save }, ...more });
    const after = async (first: string, again: Parameters<typeof engine>[0]) => {
      const run = await repeated(first, async (...call) => {
        hook.current.close();
        return again(...call);
      });
      // The apps that changed along with the first run stay in its record.
      expect(alsoChanged(run)[0]).toBe('Mail');
      return saved(run);
    };
    expect(await after('failed', async () => answerOf([failed('Example.Notes', true)], { save: { status: 'nothing_to_save' } }))).toBe('failed');
    // The repeat gave no answer.
    expect(await after('failed', async () => null)).toBe('in_part');
    expect(await after('failed', updated('saved'))).toBe('in_part');
    expect(await after('saved', updated('failed'))).toBe('in_part');
    expect(await after('saved', updated('saved'))).toBe('saved');
    // The engine names the app of the first run, because its version is in the save only now.
    const paint = { source: 'winget', ref: 'Example.Paint', name: 'Paint', from: '1.0', to: '2.0' };
    expect(await after('failed', updated('saved', { alsoChanged: [paint] }))).toBe('saved');
    expect(alsoChanged(hook)).toEqual(['Mail']);
    expect(await after('failed', updated('saved', { alsoChanged: [{ ...paint, to: '3.0' }] }))).toBe('saved');
    expect(alsoChanged(hook)).toEqual(['Mail']);
  });
});

describe('the next run', () => {
  it('has the results of its own apps only', async () => {
    const run = begin('work');
    for (const ref of ['Example.Paint', 'Example.Notes']) {
      await prepared(run, [offer(ref)]);
      await act(() => run.current.start());
      expect(results(run).map((app) => app.ref)).toEqual([ref]);
      act(() => run.current.close());
      expect(run.current.run).toBeNull();
    }
  });
});

describe('a run without an answer', () => {
  it('keeps from the last event of an app that it needs a check', () => {
    const offered = parseInstallUpdates(answerOf([rowOf('Example.Paint', { status: 'updated' })]).data, false).apps;
    const last = { version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z', event: 'item', id: 'Example.Paint', driver: 'winget', status: 'skipped', reason: 'cancelled_by_user', checkApp: true } as unknown as StreamingEvent;
    expect(resultsOf(follow({ apps: offered, said: {} }, last))).toMatchObject([{ status: 'skipped', reason: 'cancelled_by_user', checkApp: true }]);
  });
});

describe('the place of a run in the examples of the engine', () => {
  const runs = stepsOf('install-updates').filter((sample) => sample.answer.success && !sample.args.includes('--dry-run') && sample.events.length > 0);
  const start = (sample: (typeof runs)[number]): RunProgress => ({ apps: parseInstallUpdates(sample.answer.data, false).apps, said: {} });

  it('has some', () => expect(runs.length).toBeGreaterThan(4));

  it.each(runs)('comes to the end of $name', (sample) => {
    let progress = start(sample);
    expect(leftIn(progress)).toBe(progress.apps.length);
    for (const event of sample.events as StreamingEvent[]) {
      const before = leftIn(progress);
      progress = follow(progress, event);
      expect(leftIn(progress)).toBeLessThanOrEqual(before);
    }
    expect(leftIn(progress)).toBe(0);
    expect(progress).toMatchObject({ current: undefined, mayAsk: undefined, installer: undefined });
    // What the events say about each app is what the answer says.
    const word = ({ status, reason, message, rebootRequired }: RunApp) => [status, reason, message, rebootRequired];
    expect(resultsOf(progress).map(word)).toEqual(progress.apps.map(word));
  });
});

describe('the question of the system', () => {
  const about = { version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z' } as const;
  const app = (ref: string, permission: string) => ({ key: '', source: 'winget', ref, name: ref, newest: false, status: 'to_update', permission, rebootRequired: false, canRetry: false });
  const progress = (): RunProgress => {
    const apps = [app('Example.Paint', 'needed'), app('Example.Notes', 'unknown')];
    return { apps: parseInstallUpdates({ dryRun: false, apps }, false).apps, said: {} };
  };
  const waiting = (ref: string): StreamingEvent => ({ ...about, event: 'waiting', for: 'permission', ask: 1, items: [{ id: ref, driver: 'winget' }] } as StreamingEvent);
  const item = (ref: string, status: string): StreamingEvent => ({ ...about, event: 'item', id: ref, driver: 'winget', status, reason: null } as StreamingEvent);

  it('stays until its app ends, because the window can open after the work began', () => {
    let now = follow(progress(), waiting('Example.Paint'));
    expect(now.mayAsk).toBe(true);
    now = follow(now, item('Example.Paint', 'updating'));
    expect(now.mayAsk).toBe(true);
    now = follow(now, item('Example.Paint', 'updated'));
    expect(now.mayAsk).toBeUndefined();
    expect(follow(now, waiting('Example.Notes')).mayAsk).toBe(true);
  });

  it('ends when the next app begins', () => {
    const now = follow(follow(progress(), waiting('Example.Paint')), item('Example.Notes', 'updating'));
    expect(now).toMatchObject({ mayAsk: undefined, current: now.apps[1].key });
  });

  it('changes nothing for an app that is not in the run', () => {
    const now = progress();
    expect(follow(now, waiting('Example.Other'))).toBe(now);
    expect(follow(now, item('Example.Other', 'updated'))).toBe(now);
  });
});
