import { describe, expect, it } from 'vitest';
import type { ApplyAction, RunScope } from '@/types';
import type { SetupAnswer } from '@/lib/setup-look';
import type { SettingsRow } from '@/lib/setup-settings';
import type { ApplyResult } from '../intent/setup-flow';
import type { AppRow } from './app-rows';
import { afterBoth, offerNow, partOf, scopeOf } from './second-try';

const app = (id: string, more: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `org.example.${id}`, driver: 'flatpak', status: 'to_install', ...more });
const rowOf = (action: ApplyAction) => ({ key: action.id, action }) as unknown as AppRow;
const settingsOf = (id: string, owner: string) => ({ id, owners: [owner], captures: [{ captureId: `${id}-1` }] }) as unknown as SettingsRow;
const answer = (...actions: ApplyAction[]) => ({ actions }) as SetupAnswer;
const SCOPE = { onlyAppIds: ['reader', 'player', 'apps.reader', 'apps.player'], everyApp: false, selectedModules: ['apps.reader', 'apps.player'], restoreTargets: [{ captureId: 'apps.reader-1', targetInstanceId: 'a' }, { captureId: 'apps.player-1', targetInstanceId: 'b' }] } as RunScope;
const SETTINGS = [settingsOf('apps.reader', 'reader'), settingsOf('apps.player', 'player')];

describe('the part of a run that is tried again', () => {
  it('has the app, its settings and their version, and nothing else', () => {
    const part = partOf([rowOf(app('player'))], [], SCOPE, SETTINGS);
    expect(scopeOf(part, SCOPE, answer(app('reader'), app('player')), SETTINGS)).toEqual({ onlyAppIds: ['player', 'apps.player'], everyApp: false, selectedModules: ['apps.player'], restoreTargets: [{ captureId: 'apps.player-1', targetInstanceId: 'b' }] });
  });

  it('names the app of settings alone, because the engine finds them through it', () => {
    expect(scopeOf(partOf([], ['apps.reader'], SCOPE, SETTINGS), SCOPE, answer(app('reader')), SETTINGS)).toMatchObject({ onlyAppIds: ['reader', 'apps.reader'], selectedModules: ['apps.reader'] });
  });

  it('is no part when the run took no list', () => {
    expect(scopeOf(partOf([rowOf(app('player'))], [], SCOPE, SETTINGS), { ...SCOPE, onlyAppIds: undefined } as RunScope, answer(app('player')), SETTINGS)).toBeNull();
  });
});

describe('what the look before a second try finds', () => {
  const part = { ids: new Set(['player']), modules: [] };
  it.each([
    ['the same package', app('player'), 'install'],
    ['the app, already here', app('player', { status: 'present' } as Partial<ApplyAction>), 'here'],
    ['another package', app('player', { ref: 'org.other.player' }), 'other'],
    ['another source', app('player', { otherSource: 'https://packages.example' }), 'other'],
    ['no answer for it any more', app('viewer'), 'other'],
  ])('%s', (_says, now, offer) => {
    expect(offerNow(part, answer(app('player')), answer(now))).toBe(offer);
  });

  it('nothing new for an app that the person was to install', () => {
    const waits = app('player', { status: 'skipped', reason: 'native_preview_required' });
    expect(offerNow(part, answer(waits), answer(waits))).toBe('same');
  });
});

describe('two runs as one result', () => {
  const event = (id: string, status: string) => ({ app: id, ref: `org.example.${id}`, status }) as unknown as ApplyResult['appEvents'][number];
  const first = {
    success: false, outcome: 'partial', stateRunId: 'run-1', appEvents: [event('reader', 'installed'), event('player', 'failed')],
    actions: [app('reader', { status: 'installed' } as Partial<ApplyAction>), app('player', { status: 'failed' } as Partial<ApplyAction>)],
  } as unknown as ApplyResult;
  const part = { ids: new Set(['player']), modules: [] };

  it('takes the later answer for what ran again, and calls the whole done', () => {
    const both = afterBoth(first, { success: true, outcome: 'complete', stateRunId: 'run-2', appEvents: [event('player', 'installed')], actions: [app('player', { status: 'installed' } as Partial<ApplyAction>)] } as unknown as ApplyResult, part);
    expect(both.actions?.map(({ id, status }) => `${id} ${status}`)).toEqual(['reader installed', 'player installed']);
    expect(both).toMatchObject({ success: true, outcome: 'complete', stateRunId: 'run-2' });
  });

  it('stays unfinished when the app failed again', () => {
    const both = afterBoth(first, { success: false, outcome: 'partial', stateRunId: 'run-2', appEvents: [event('player', 'failed')], actions: [app('player', { status: 'failed' } as Partial<ApplyAction>)] } as unknown as ApplyResult, part);
    expect(both).toMatchObject({ success: false, outcome: 'partial' });
  });

  it('stays unfinished while a tool that the person took is not here', () => {
    const second = { success: true, outcome: 'complete', stateRunId: 'run-2', appEvents: [event('player', 'installed')], actions: [app('player', { status: 'installed' } as Partial<ApplyAction>)] } as unknown as ApplyResult;
    const tool = (name: string) => ({ kind: 'npm', name, status: 'by_hand', reason: 'not_confirmed' });
    const outcomeWith = (additions: unknown[]) => afterBoth({ ...first, additions, scope: { ...SCOPE, additions: ['npm:example-a'] } } as unknown as ApplyResult, second, part).outcome;
    expect(outcomeWith([tool('example-a')])).toBe('partial');
    // Nobody asked for the other one.
    expect(outcomeWith([{ ...tool('example-a'), status: 'installed' }, tool('example-b')])).toBe('complete');
  });
});
