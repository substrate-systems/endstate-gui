import { describe, expect, it } from 'vitest';
import { choose, fakeLook } from '@/test/fake-look';
import type { AdditionRow, ApplyAction } from '@/types';
import { additionsUndone, additionsView, afterRun, afterSecond, allCame, countAdditions, groupsOf, listsOf, nameOrCount, needsLine, stayedOff, switchAdditions, tickAdditions } from './additions';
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

describe('the words for one and for more', () => {
  const needs = (id: string, app?: string) => ({ ...row(id), needs: app });
  it('name the one', () => {
    expect(nameOrCount([row('uv:example-b', { version: '1.2.0' })])).toBe('example-b 1.2.0');
    expect(nameOrCount([row('uv:example-b'), row('npm:example-a')])).toBe('2 tools');
  });

  it.each([
    [[], undefined],
    [[needs('vscode:example.one', 'Example Editor')], 'example.one needs Example Editor'],
    [[needs('vscode:example.one', 'Example Editor'), needs('vscode:example.two', 'Example Editor')], '2 extensions need Example Editor'],
    [[needs('vscode:example.one', 'Example Editor'), needs('npm:example-a', 'Node.js')], '2 extensions and tools need Example Editor and Node.js'],
    [[needs('vscode:example.one', 'Example Editor'), needs('npm:example-a', 'an app')], '2 extensions and tools need an app that this setup does not install'],
    [[needs('vscode:example.one', 'Example Editor'), needs('npm:example-a', 'Node.js'), needs('uv:example-b', 'uv')], '3 extensions and tools need apps that this setup does not install'],
  ])('name the app that is left out (%#)', (rows, says) => expect(needsLine(rows)).toBe(says));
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
    const view = additionsView(rows, undefined, (id) => id !== 'editor', () => 'Example Editor');
    expect(ids(view.offered)).toEqual(['npm:example-a']);
    expect(ids(view.needs)).toEqual(['vscode:example.one']);
    expect(stayedOff(view.needs)[0].says).toBe('It needs Example Editor, and this setup does not install that.');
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

describe('a tool whose name goes to a public shop', () => {
  const asks = { reason: 'shop_not_asked' };
  const rows = [row('vscode:example.one'), row('npm:example-a', asks), row('uv:example-b', asks)];

  it('has no tick at first, and the switch never sets it', () => {
    const start = additionsView(rows, undefined, everyApp);
    expect(ids(start.chosen)).toEqual(['vscode:example.one']);
    expect(start.offered).toHaveLength(3);
    const none = tickAdditions(start, undefined, ['vscode:example.one'], false);
    const again = switchAdditions(additionsView(rows, none, everyApp), none, true);
    expect(ids(additionsView(rows, again, everyApp).chosen)).toEqual(['vscode:example.one']);
  });

  it('comes once the person takes it, alone or with all others', () => {
    const only = rows.slice(1);
    const start = additionsView(only, undefined, everyApp);
    expect(start).toMatchObject({ on: false, canSwitch: false, chosen: [] });
    const one = tickAdditions(start, undefined, ['uv:example-b'], true);
    expect(ids(additionsView(only, one, everyApp).chosen)).toEqual(['uv:example-b']);
    const all = tickAdditions(start, undefined, ['npm:example-a', 'uv:example-b'], true);
    expect(additionsView(only, all, everyApp)).toMatchObject({ on: true, canSwitch: true });
    expect(additionsView(only, all, everyApp).chosen).toHaveLength(2);
    // Turned off and on again, the person's own ticks are there.
    const off = switchAdditions(additionsView(only, all, everyApp), all, false);
    expect(additionsView(only, switchAdditions(additionsView(only, off, everyApp), off, true), everyApp).chosen).toHaveLength(2);
  });

  it('says after the run why it did not come', () => {
    const groups = groupsOf([row('npm:example-a', { status: 'by_hand', reason: 'not_confirmed' }), row('uv:example-b', { status: 'by_hand', reason: 'shop_no_answer' })]);
    expect(groups.map(({ key }) => key)).toEqual(['not-confirmed', 'no-answer']);
    expect(groups[0].says).toContain('does not have it in the saved version');
    expect(groups[1].says).toContain('did not answer');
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

  it('does not say that nothing came when the list could be read before the run only', () => {
    const [before] = groupsOf([row('npm:example-a', { status: 'by_hand', reason: 'list_unreadable' })]);
    expect(before.says).toContain('it added nothing');
    const [after] = groupsOf([row('npm:example-a', { status: 'failed', reason: 'list_unreadable' })]);
    expect(after.says).toContain('can’t tell whether it came');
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

  it('names what was asked for and is not in the answer, also when the engine gave no answer about any', () => {
    const looked = [row('npm:example-a', { reason: 'shop_not_asked' }), row('npm:example-b')];
    for (const ran of [[], undefined]) {
      const after = afterRun(looked, ran, { asked: ['npm:example-a'] })!;
      expect(groupsOf(after).map(({ rows, says }) => [ids(rows), says])).toEqual([[['npm:example-a'], 'Endstate did not say whether it came. Set up again to find out.']]);
      expect(stayedOff(after).map(({ rows }) => ids(rows))).toEqual([['npm:example-b']]);
    }
  });

  it('has the reason of each that stayed off: its app, or no tick', () => {
    const looked = [row('npm:example-a', { afterApp: 'node' }), row('npm:example-b')];
    const ran = looked.map((one): AdditionRow => ({ ...one, status: 'not_asked' }));
    const off = stayedOff(afterRun(looked, ran, { needs: [{ ...looked[0], needs: 'Node.js' }] })!);
    expect(off.map(({ rows, says }) => [ids(rows), says])).toEqual([
      [['npm:example-a'], 'It needs Node.js, and this setup does not install that.'], [['npm:example-b'], 'You did not choose it. To install it, set up again and choose it.'],
    ]);
  });

  it('does not say that an app is not here when only the look before the run missed it', () => {
    const waits = row('vscode:example.one', { status: 'waiting_for_app' });
    const [ofLook] = groupsOf(afterRun([waits], [{ ...waits, status: 'not_asked' }])!);
    expect(ofLook.says).toBe('Endstate did not find Visual Studio Code before this setup. Once it is here, set up again and it comes too.');
    const [ofRun] = groupsOf(afterRun([row('vscode:example.one')], [waits], { asked: ['vscode:example.one'] })!);
    expect(ofRun.says).toContain('Visual Studio Code is not here yet');
  });

  it('has all only when each one that was asked for is here', () => {
    const asked = ['npm:example-a'];
    for (const status of ['by_hand', 'not_in_shop', 'waiting_for_app', 'refused', 'failed', 'not_said']) expect(allCame([row('npm:example-a', { status })], asked)).toBe(false);
    for (const status of ['installed', 'present']) expect(allCame([row('npm:example-a', { status }), row('npm:example-b', { status: 'by_hand' })], asked)).toBe(true);
  });

  it('keeps what came first when the second run finds it here', () => {
    const first = [row('npm:example-a', { status: 'installed' }), row('vscode:example.one', { status: 'waiting_for_app' })];
    const second = [row('npm:example-a', { status: 'present' }), row('vscode:example.one', { status: 'installed' })];
    expect(afterSecond(first, second)?.map(({ status }) => status)).toEqual(['installed', 'installed']);
  });
});

it('has words for a status that it does not know', () => {
  expect(groupsOf([row('npm:example-a', { status: 'later_status' })])).toHaveLength(1);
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
  expect(additionsUndone([{ kind: 'npm', name: 'example-c', status: 'failed', reason: 'list_unreadable' }]).others[0].says).toBe('Endstate could not find out whether it is gone');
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

  it('has no name of a tool that the person did not take, in the run and in a look', () => {
    const made = look();
    const asking = { ...made, answer: { ...made.answer, additions: [row('vscode:example.one', { afterApp: 'editor' }), row('npm:example-a', { reason: 'shop_not_asked' }), row('uv:example-c', { reason: 'shop_not_asked' })] } };
    const choices = choose(asking, {});
    expect(additionArgs(runScope(asking.answer, choices))).toEqual(['--install-added', 'vscode:example.one']);
    const taken = runScope(asking.answer, { ...choices, additions: { ticks: { 'uv:example-c': true } } });
    expect(additionArgs(taken)).toEqual(['--install-added', 'vscode:example.one,uv:example-c']);
    for (const command of ['apply', 'verify'] as const) expect(scopeArgs(taken, command).join(' ')).not.toContain('example-');
  });

  it('asks for an app or settings beside them, because the engine takes no empty list', () => {
    const screen = setupScreen(look(), choose(look(), { untick: ['editor', 'notes'] }));
    expect(screen.obstacle).toContain('only together with an app');
  });
});
