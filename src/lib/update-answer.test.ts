import { describe, expect, it } from 'vitest';
import { AnswerShapeError } from './answer-shape';
import { contractSteps, stepsOf } from '@/test/contract-samples';
import { parseStreamingEvent } from './streaming-events';
import { mayRepeat, outcomeOf, parseInstallUpdates, type RunApp } from './update-answer';

const runs = stepsOf('install-updates').filter((step) => step.answer.success);

describe('the examples of the engine', () => {
  it('has some', () => expect(runs.length).toBeGreaterThan(10));

  it.each(runs)('reads the answer of $name', ({ args, from, answer }) => {
    const read = parseInstallUpdates(answer.data, args.includes('--dry-run'));
    expect(read.apps.map((app) => [app.source, app.ref, app.name, app.status, app.canRetry]))
      .toEqual(answer.data.apps.map((app: any) => [app.source, app.ref, app.name, app.status, app.canRetry]));
    for (const app of read.apps) expect(from!.updates.some((row) => row.source === app.source && row.ref === app.ref)).toBe(true);
    // Only the preview says how often the system will ask.
    expect(read.asks.map((ask) => ask.certain)).toEqual(args.includes('--dry-run') ? answer.data.permission.asks.map((ask: any) => ask.certain) : []);
    expect(read.save).toEqual(answer.data.save && { status: answer.data.save.status, reason: answer.data.save.reason });
    expect(read.apps.map((app) => [app.inSave, app.open, app.rebootRequired, app.installedVersion]))
      .toEqual(answer.data.apps.map((app: any) => [app.inSave, app.open, app.rebootRequired === true, app.installedVersion]));
    expect(read.alsoChanged.map(({ key: _, ...app }) => app)).toEqual(answer.data.alsoChanged ?? []);
  });

  it.each(contractSteps.filter((step) => step.events.length > 0))('reads every event of $name', ({ events }) => {
    for (const event of events) expect(parseStreamingEvent(JSON.stringify(event))).toEqual(event);
  });
});

const answer = (): any => ({
  dryRun: true, stopped: false,
  permission: { asks: [{ number: 1, certain: true, apps: [{ source: 'winget', ref: 'Example.Paint' }] }] },
  apps: [
    { source: 'winget', ref: 'Example.Paint', name: 'Example Paint', version: '3.1', available: '3.2', status: 'to_update', permission: 'needed', ask: 1, canRetry: false },
    { source: 'winget', ref: 'Example.Notes', name: 'Example Notes', status: 'skipped', reason: 'app_open', message: 'The app is open.', canRetry: true },
  ],
});

describe('parseInstallUpdates', () => {
  it('leaves out the old version that the installer wrote into a name', () => {
    const data = answer();
    data.apps[0].name = 'Example Paint release 3.1 (64-bit)';
    expect(parseInstallUpdates(data, true).apps.map(({ name }) => name)).toEqual(['Example Paint', 'Example Notes']);
  });

  it.each<[string, (data: any) => void]>([
    ['it is about a real run', (data) => { data.dryRun = false; }],
    ['it does not say which kind of run it is about', (data) => { delete data.dryRun; }],
    ['it has no apps', (data) => { delete data.apps; }],
    ['nobody knows how often the system asks', (data) => { delete data.permission; }],
    ['the questions are no list', (data) => { data.permission.asks = 1; }],
  ])('refuses a preview when %s', (_, change) => {
    const data = answer();
    expect(() => parseInstallUpdates(data, true)).not.toThrow();
    change(data);
    expect(() => parseInstallUpdates(data, true)).toThrow(AnswerShapeError);
  });

  it('gives the results of a run also when a field is missing', () => {
    // The apps are already updated. An error here would hide what became of them.
    const { permission: _, ...data } = answer();
    data.dryRun = false;
    data.apps[0] = { source: 'winget', ref: 'Example.Paint', status: 'updated', available: 7 };
    data.apps.push('odd');
    const read = parseInstallUpdates(data, false);
    expect(read.apps[0]).toMatchObject({ name: 'Example.Paint', status: 'updated', available: undefined, canRetry: false, rebootRequired: false });
    expect(read.save).toBeUndefined();
  });

  it('keeps a status and a reason that it does not know', () => {
    const data = answer();
    data.apps[1] = { ...data.apps[1], status: 'postponed', reason: 'on_battery' };
    expect(parseInstallUpdates(data, true).apps[1]).toMatchObject({ status: 'postponed', reason: 'on_battery' });
  });

  it('reads that an app needs a check, only when the engine says it', () => {
    const data = answer();
    data.dryRun = false;
    data.apps = [true, false, undefined, 'yes'].map((checkApp, i) => ({ ...data.apps[1], ref: `a${i}`, status: 'skipped', reason: 'cancelled_by_user', checkApp }));
    expect(parseInstallUpdates(data, false).apps.map(outcomeOf)).toEqual(['failed', 'refused', 'refused', 'refused']);
  });

  it('reads that a new version was there, only when the engine says it', () => {
    const data = answer();
    data.dryRun = false;
    data.apps = [true, false, undefined, 'yes'].map((newVersionPresent, i) => ({ ...data.apps[1], ref: `a${i}`, version: '1.0', installedVersion: '2.0', newVersionPresent }));
    expect(parseInstallUpdates(data, false).apps.map((app) => app.newVersionPresent)).toEqual([true, false, false, false]);
  });

  it('keeps the message of the engine on one line', () => {
    const data = answer();
    data.apps[1].message = 'The app\n is open.';
    expect(parseInstallUpdates(data, true).apps[1].message).toBe('The app is open.');
  });
});

describe('what became of an app', () => {
  const app = (more: Partial<RunApp>): RunApp =>
    ({ key: 'a', source: 'winget', ref: 'a', name: 'a', status: 'updated', version: '1.0', available: '2.0', installedVersion: '2.0', newest: false, canRetry: false, rebootRequired: false, ...more });

  it.each<[Partial<RunApp>, string]>([
    [{}, 'updated'],
    [{ rebootRequired: true }, 'restart'],
    [{ rebootRequired: true, installedVersion: '1.0' }, 'restart'],
    // The app is there with its newest version, and waits for nothing that this run did.
    [{ status: 'present', rebootRequired: true }, 'present'],
    [{ installedVersion: '1.0', newest: true }, 'updated'],
    [{ onlyEvent: true, installedVersion: undefined }, 'updated'],
    [{ onlyEvent: true, installedVersion: undefined, rebootRequired: true }, 'restart'],
    [{ status: 'skipped', reason: 'cancelled_by_user' }, 'refused'],
    [{ status: 'skipped' }, 'failed'],
    // Nobody asked for a yes, or the person gave it.
    [{ status: 'skipped', reason: 'installer_closed' }, 'failed'],
    [{ status: 'failed', reason: 'update_failed', installedVersion: '1.0' }, 'failed'],
    // One version can have two texts, and only the engine knows it.
    [{ status: 'failed', reason: 'update_failed', installedVersion: '1.0.0' }, 'failed'],
    [{ status: 'failed', reason: 'update_failed', newVersionPresent: true }, 'unknown'],
    [{ status: 'failed', reason: 'installer_busy', newVersionPresent: true }, 'unknown'],
    [{ status: 'skipped', reason: 'cancelled_by_user', newVersionPresent: true }, 'unknown'],
    [{ status: 'not_started', reason: 'stopped', newVersionPresent: true }, 'unknown'],
    [{ status: 'failed', reason: 'update_failed', installedVersion: undefined, onlyEvent: true }, 'failed'],
    [{ status: 'failed', reason: 'unreachable', onlyEvent: true }, 'failed'],
    [{ status: 'not_started' }, 'not_started'],
    [{ status: 'put_in_line' }, 'unknown'],
  ])('%j is %s', (more, outcome) => expect(outcomeOf(app(more))).toBe(outcome));

  it('is repeated when the engine allows it, and not before a restart', () => {
    expect(mayRepeat(app({ canRetry: true }))).toBe(true);
    expect(mayRepeat(app({ canRetry: false }))).toBe(false);
    expect(mayRepeat(app({ canRetry: true, status: 'failed', reason: 'reboot_required' }))).toBe(false);
  });
});

describe('the events that say what a run waits for', () => {
  const event = { version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z', event: 'waiting', for: 'permission', ask: 1, items: [{ id: 'Example.Paint', driver: 'winget' }] };

  it.each([{ items: undefined }, { items: [{ id: 'Example.Paint' }] }])('refuses a question without its app: %o', (change) => {
    expect(parseStreamingEvent(JSON.stringify(event))).toEqual(event);
    expect(parseStreamingEvent(JSON.stringify({ ...event, ...change }))).toBeNull();
  });
});
