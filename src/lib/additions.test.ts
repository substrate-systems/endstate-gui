import { describe, expect, it } from 'vitest';
import { choose, fakeLook } from '@/test/fake-look';
import type { AdditionRow, ApplyAction } from '@/types';
import { additionsUndone, additionsView, afterRun, afterSecond, countAdditions, groupsOf, listsOf, switchAdditions, tickAdditions } from './additions';
import { setupScreen } from './setup-look';
import { additionArgs, runScope, scopeArgs } from './setup-scope';

const row = (id: string, rest: Partial<AdditionRow> = {}): AdditionRow => {
  const [kind, name] = id.split(':');
  return { kind, name, status: 'can_install', shop: kind, ...rest };
};
const everyApp = () => true;
const ids = (rows: ReadonlyArray<{ kind: string; name: string }>) => rows.map(({ kind, name }) => `${kind}:${name}`);

describe('countAdditions', () => {
  it('has the word of the kind, and both words for a mix', () => {
    expect(countAdditions([row('vscode:example.one')])).toBe('1 extension');
    expect(countAdditions([row('npm:example-a'), row('cargo:example-b')])).toBe('2 tools');
    expect(countAdditions([row('vscode:example.one'), row('npm:example-a')])).toBe('2 extensions and tools');
  });
});

describe('additionsView', () => {
  const rows = [row('vscode:example.one', { afterApp: 'editor' }), row('npm:example-a'), row('npm:example-b', { status: 'by_hand', reason: 'other_source' }), row('uv:example-c', { status: 'present' })];

  it('ticks what the engine can install, and nothing else', () => {
    const view = additionsView(rows, undefined, everyApp);
    expect(ids(view.chosen)).toEqual(['vscode:example.one', 'npm:example-a']);
    expect(view.on).toBe(true);
    expect(ids(view.present)).toEqual(['uv:example-c']);
    expect(view.rest.map(({ key }) => key)).toEqual(['from-elsewhere']);
  });

  it('has no extension of an editor that stays out', () => {
    expect(ids(additionsView(rows, undefined, (id) => id !== 'editor').offered)).toEqual(['npm:example-a']);
  });

  it('keeps the ticks while the switch is off, and sets all of them again when none is left', () => {
    const start = additionsView(rows, undefined, everyApp);
    const without = tickAdditions(start, undefined, ['npm:example-a'], false);
    const off = switchAdditions(additionsView(rows, without, everyApp), without, false);
    expect(additionsView(rows, off, everyApp)).toMatchObject({ on: false, chosen: [] });
    const on = switchAdditions(additionsView(rows, off, everyApp), off, true);
    expect(ids(additionsView(rows, on, everyApp).chosen)).toEqual(['vscode:example.one']);

    const none = tickAdditions(start, undefined, ['npm:example-a', 'vscode:example.one'], false);
    const noneView = additionsView(rows, none, everyApp);
    expect(noneView.on).toBe(false);
    expect(additionsView(rows, switchAdditions(noneView, none, true), everyApp).chosen).toHaveLength(2);
  });

  it('takes the first tick while the switch is off as a yes to that one alone', () => {
    const off = switchAdditions(additionsView(rows, undefined, everyApp), undefined, false);
    const one = tickAdditions(additionsView(rows, off, everyApp), off, ['npm:example-a'], true);
    expect(ids(additionsView(rows, one, everyApp).chosen)).toEqual(['npm:example-a']);
  });
});

describe('groupsOf', () => {
  it('has one group for each thing that a person has to know, and a failure first', () => {
    const groups = groupsOf([
      row('npm:example-a', { status: 'by_hand', reason: 'other_source' }), row('go:example.test/b', { status: 'by_hand', reason: 'unknown_source' }),
      row('cargo:example-c', { status: 'waiting_for_app', reason: 'no_tool' }), row('npm:example-d', { status: 'failed' }),
      row('npm:example-e', { status: 'not_asked' }), row('npm:example-f', { status: 'installed' }), row('npm:example-g', { status: 'present' }),
    ]);
    expect(groups.map(({ key, rows }) => [key, rows.length])).toEqual([['failed', 1], ['from-elsewhere', 2], ['waits:cargo', 1]]);
    expect(groups[0].warns).toBe(true);
    expect(groups[2].says).toContain('Cargo is not here yet');
  });

  it('has words for a reason that it does not know', () => {
    expect(groupsOf([row('npm:example-a', { status: 'by_hand', reason: 'later_reason' })])).toHaveLength(1);
  });
});

describe('after a run', () => {
  it('takes the reason of the look for what nobody could tick, and not for what the person left out', () => {
    const looked = [row('npm:example-a'), row('npm:example-b', { status: 'by_hand', reason: 'other_source' })];
    const ran = [row('npm:example-a', { status: 'not_asked' }), row('npm:example-b', { status: 'not_asked' })];
    expect(afterRun(looked, ran)?.map(({ status }) => status)).toEqual(['not_asked', 'by_hand']);
    expect(afterRun(looked, undefined)).toBeUndefined();
  });

  it('keeps what came first when the second run finds it here', () => {
    const first = [row('npm:example-a', { status: 'installed' }), row('vscode:example.one', { status: 'waiting_for_app' })];
    const second = [row('npm:example-a', { status: 'present' }), row('vscode:example.one', { status: 'installed' })];
    expect(afterSecond(first, second)?.map(({ status }) => status)).toEqual(['installed', 'installed']);
  });
});

it('lists the extensions below their editor, and all tools together', () => {
  const lists = listsOf([row('npm:example-b'), row('vscode:example.two'), row('cargo:example-a'), row('vscode:example.one')]);
  expect(lists.map(({ title, rows }) => [title, ids(rows)])).toEqual([
    ['Visual Studio Code: 2 extensions', ['vscode:example.one', 'vscode:example.two']], ['2 tools', ['cargo:example-a', 'npm:example-b']],
  ]);
});

it('says of an undo what stays, and why', () => {
  const undone = additionsUndone([
    { kind: 'npm', name: 'example-a', status: 'removed' }, { kind: 'npm', name: 'example-b', status: 'left', reason: 'another_version' }, { kind: 'vscode', name: 'example.one', status: 'failed' },
  ]);
  expect(ids(undone.removed)).toEqual(['npm:example-a']);
  expect(undone.others.map(({ row: { name }, warns }) => [name, warns])).toEqual([['example-b', false], ['example.one', true]]);
});

describe('the arguments of a run', () => {
  const app = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', status: 'to_install', ...rest });
  const look = () => {
    const made = fakeLook({ apps: [app('editor'), app('notes')] });
    return { ...made, answer: { ...made.answer, additions: [row('vscode:example.one', { afterApp: 'editor' }), row('npm:example-a'), row('npm:example-b', { status: 'by_hand', reason: 'other_source' })] } };
  };

  it('names each ticked one, and a look names none', () => {
    const scope = runScope(look().answer, choose(look(), {}));
    expect(additionArgs(scope)).toEqual(['--install-added', 'vscode:example.one,npm:example-a']);
    expect(scopeArgs(scope, 'apply').join(' ')).not.toContain('--install-added');
    expect(additionArgs({ ...scope, additions: undefined })).toEqual([]);
  });

  it('leaves out what has no tick, and the extensions of an editor that stays out', () => {
    const choices = choose(look(), { untick: ['editor'] });
    expect(runScope(look().answer, choices).additions).toEqual(['npm:example-a']);
    expect(runScope(look().answer, { ...choices, additions: { ticks: { 'npm:example-a': false } } }).additions).toBeUndefined();
  });

  it('asks for an app or settings beside them, because the engine takes no empty list', () => {
    const screen = setupScreen(look(), choose(look(), { untick: ['editor', 'notes'] }));
    expect(screen.obstacle).toContain('only together with an app');
  });
});
