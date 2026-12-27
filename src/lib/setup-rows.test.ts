import { describe, expect, it } from 'vitest';
import type { ApplyAction } from '@/types';
import { getActivityRowLabel, type AppEvent } from './apply-utils';
import { homeManagerRow } from './home-manager-item';
import { setupRows } from './setup-rows';

const action = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', name: `Name of ${id}`, status: 'to_install', ...rest });
const event = (app: string, rest: Partial<AppEvent> = {}): AppEvent => ({ app, action: 'To install', statusKey: 'to_install', timestamp: 0, driver: 'winget', ...rest });
const rowsOf = (events: AppEvent[], actions: ApplyAction[] | undefined) => setupRows(events, actions, { dryRun: true });

describe('setupRows', () => {
  it('has a row for each app of the answer, in its order, also without an event', () => {
    const actions = ['one', 'two', 'three', 'four'].map((id) => action(id));
    const { events, actionOf } = rowsOf([event('Example.two'), event('Example.four')], actions);
    expect(events.map((row) => actionOf.get(row)?.id)).toEqual(['one', 'two', 'three', 'four']);
    expect(events[0]).toMatchObject({ name: 'Name of one', statusKey: 'to_install' });
  });

  it('knows a row of the app by its kind, and an app by the answer', () => {
    const configuration = homeManagerRow({ status: 'would_configure' });
    const ids = ['copy:notes', '── APPLY ──', configuration.app];
    const actions = ids.map((id) => action(id));
    const { events, actionOf } = rowsOf([configuration, ...actions.map(({ ref }) => event(ref!))], actions);
    expect(events).toHaveLength(4);
    expect(actionOf.get(events[0])).toBeUndefined();
    expect(events.slice(1).map((row) => actionOf.get(row)?.id)).toEqual(ids);
  });

  it('hides a settings copy of an older engine, and no app that has such an id', () => {
    const copy = event('copy:notes', { driver: 'copy' });
    expect(rowsOf([event('Example.one'), copy], [action('one')]).events).toHaveLength(1);
    expect(rowsOf([event('Example.one'), copy], undefined).events).toHaveLength(1);
    expect(rowsOf([event('Example.one'), copy], [action('one'), action('copy:notes', { ref: null })]).events).toHaveLength(2);
  });

  it('says that nobody looked for an app that is left out', () => {
    const { events: [store] } = rowsOf([], [action('store', { status: 'unknown', reason: 'not_checked' } as never)]);
    expect(getActivityRowLabel(store, 'preview')).toMatchObject({ shortLabel: 'NOT CHECKED', color: 'muted' });
  });

  it('marks the rows that the engine made for settings', () => {
    const actions = [action('one'), action('gamma', { ref: '', driver: 'manual', standsFor: 'apps.gamma' })];
    expect(rowsOf([event('Example.one'), event('gamma', { driver: 'manual' })], actions).events.map((row) => row.kind)).toEqual([undefined, 'settings-only']);
  });
});
