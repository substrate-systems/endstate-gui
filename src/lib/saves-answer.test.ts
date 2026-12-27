import { describe, expect, it } from 'vitest';
import { stepsOf } from '@/test/contract-samples';
import { AnswerShapeError } from './answer-shape';
import { parseKept, parseRefresh, parseSavesList, parseUndo } from './saves-answer';

const answered = (command: string) => stepsOf(command).filter((step) => step.answer.success);
const sample = (command: string, name: string) => stepsOf(command).find((step) => step.name === name)!.answer.data;

describe('the examples of the engine', () => {
  it.each(answered('saves list'))('$name: reads the list', ({ answer: { data } }) => {
    const list = parseSavesList(data);
    expect(list.history.map((save) => save.id)).toEqual(data.history.map((save: any) => save.id));
    expect(list.newest?.id).toBe(data.newest?.id);
    expect(list.compareWith?.file).toBe(data.compareWith?.file);
    expect(list.unanswered.map((change) => change.name)).toEqual(data.unanswered.map((change: any) => change.name));
    expect(list.history.filter((save) => save.current)).toHaveLength(data.newest ? 1 : 0);
  });

  it.each(answered('saves refresh'))('$name: reads the save', ({ answer: { data } }) => {
    const { status, save, notSaved } = parseRefresh(data);
    expect(status).toBe(data.status);
    expect(!!save).toBe(status === 'saved');
    expect(notSaved.map((change) => change.reason)).toEqual(data.notSaved.map((change: any) => change.reason));
  });

  it.each(answered('saves undo'))('$name: reads what an undo changes', ({ args, answer: { data } }) => {
    const undo = parseUndo(data, args.includes('--dry-run'));
    expect(undo.changes.map(({ name, change }) => [name, change])).toEqual(data.changes.map((change: any) => [change.name, change.change]));
    expect(undo.settings).toEqual(data.settings.map((one: any) => one.name));
    expect(() => parseUndo(data, !args.includes('--dry-run'))).toThrow(AnswerShapeError);
  });

  it('reads whether a file is the newest save now', () => {
    expect(parseKept({ kept: { id: 'a', newest: true } })).toEqual({ saved: true, newest: true, notRead: undefined, waiting: [], startedOver: false });
    const waits = { source: 'winget', ref: 'Example.Paint', name: 'Example Paint', change: 'may_be_left_out', reason: 'may_be_left_out', key: 'paint', publisher: 'Example Software', title: 'Paint 3' };
    expect(parseKept({ kept: { id: 'a', notSaved: [waits] } }).waiting).toMatchObject([{ name: 'Example Paint', change: 'may_be_left_out', mayBe: 'Paint 3', madeBy: 'Example Software' }]);
    expect(parseKept({ kept: { id: 'a', newest: false } })).toMatchObject({ saved: true, newest: false });
  });

  it('reads the entries that only the file of the person has', () => {
    const kept = parseKept({ kept: { status: 'saved', notChecked: { sources: [], apps: [], settings: [], notKept: [{ source: 'arp', ref: 'x', name: 'Example Chat' }] } } });
    expect(kept?.notRead?.notKept).toEqual(['Example Chat']);
  });

  it('has the history with who made each save, and what can be undone', () => {
    const { history } = parseSavesList(sample('saves list', 'a-history-with-six-saves, step 1'));
    expect(history.map(({ kind, canUndo, canGoBack, undoneAt }) => [kind, canUndo, canGoBack, !!undoneAt])).toEqual([
      ['automatic', true, false, false], ['update', false, false, false], ['automatic', false, false, true],
      ['answer', false, false, false], ['by_hand', false, true, false], ['by_hand', false, true, false],
    ]);
    expect(history[3].answers).toMatchObject([{ name: 'Example Studio', change: 'new', to: '5.2' }]);
  });

  it('says what a save by hand could not read, and whether an earlier save has it', () => {
    expect(parseKept(sample('saves', 'a-save-by-hand-while-a-source-fails, step 2'))).toMatchObject({
      saved: true, newest: true, startedOver: false, notRead: { sources: [{ source: 'chocolatey' }], apps: 1, settings: [{ savedBefore: true }] },
    });
    expect(parseKept(sample('saves', 'a-file-kept-later, step 2'))).toMatchObject({ saved: true, newest: false, notRead: undefined });
    expect(parseKept(sample('saves', 'a-damaged-list-of-saves, step 3'))).toMatchObject({ saved: true, startedOver: true, notRead: undefined });
  });
});

describe('an answer outside the contract', () => {
  it.each<[string, () => unknown]>([
    ['a list without its history', () => parseSavesList({ unanswered: [], settings: 'by_hand' })],
    ['a save without its file', () => parseSavesList({ history: [], newest: { id: 'a' }, compareWith: { file: 'a.zip' } })],
    ['a state to compare with that has no file', () => parseSavesList({ history: [], compareWith: {} })],
    ['a refresh without a status', () => parseRefresh({ notSaved: [] })],
    ['a preview of an undo without its changes', () => parseUndo({ dryRun: true, settings: [] }, true)],
    ['a preview of an undo without its settings', () => parseUndo({ dryRun: true, changes: [] }, true)],
    ['no answer', () => parseSavesList(null)],
  ])('refuses %s', (_name, read) => expect(read).toThrow(AnswerShapeError));

  it('offers no undo that the engine did not allow', () => {
    const { history } = parseSavesList({ history: [{ id: 'a', kind: 'automatic' }, { kind: 'automatic', canUndo: true, canGoBack: true }, { id: 'c', canUndo: 'true' }] });
    expect(history.map(({ canUndo, canGoBack }) => canUndo || canGoBack)).toEqual([false, false, false]);
  });

  it('knows nothing about a kept save when the engine says nothing', () => {
    expect(() => parseKept({ outputPath: 'a.zip' })).toThrow('kept');
    expect(() => parseKept(null)).toThrow('data');
    expect(() => parseKept({ kept: {} })).toThrow('kept.id');
    expect(parseKept({ kept: { status: 'failed', reason: 'write_failed' } })).toMatchObject({ saved: false });
  });
});
