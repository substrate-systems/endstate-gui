import { describe, expect, it } from 'vitest';
import type { AppEvent } from '@/lib/apply-utils';
import type { ConfigResolution } from '@/types';
import { cameBack, cameBackText, hasPlainEnd, sameTogether } from './came-back';

const file = (name: string, restoreStatus: AppEvent['restoreStatus'], rest: Partial<AppEvent> = {}) => ({ name, file: name, kind: 'restore', restoreStatus, module: 'apps.notes', ...rest }) as AppEvent;
const set = (rest: Partial<ConfigResolution> = {}) => ({ captureId: 'notes', moduleId: 'apps.mail', configSetId: 'main', resolution: 'direct', status: 'restored', reason: null, label: 'Compatible', message: '', ...rest }) as ConfigResolution;
const list = (events: AppEvent[], sets: ConfigResolution[] = [], { isTry = false, isLossTold = false } = {}) =>
  cameBack({ events, sets, names: new Map([['apps.notes', 'Notes'], ['apps.mail', 'Mail']]), isTry, isLossTold }).map(({ name, says }) => [name, ...says]);

it('names each app with what became of its files and settings', () => {
  expect(list([file('a.conf', 'restored'), file('b.conf', 'restored'), file('c.conf', 'skipped_up_to_date')], [set()])).toEqual([
    ['Mail', 'The settings came back'],
    ['Notes', '“a.conf” and “b.conf” came back', '“c.conf” was already here'],
  ]);
  expect(list([], [set({ reason: 'already_up_to_date', status: 'skipped' })])).toEqual([['Mail', 'The settings were already here']]);
});

it('says of a try what would come', () => {
  expect(list([file('a.conf', 'restored'), file('c.conf', 'skipped_up_to_date')], [set({ status: 'planned' })], { isTry: true })).toEqual([
    ['Mail', 'The settings would come back'],
    ['Notes', '“a.conf” would come back', '“c.conf” is already here'],
  ]);
});

it('says that what was here is replaced, once for each app', () => {
  expect(list([file('a.conf', 'restored', { replaced: true }), file('b.conf', 'restored', { replaced: true })])).toEqual([['Notes', '“a.conf” and “b.conf” came back', 'What was here is replaced']]);
  // The line of a saved version has it too, and one of the setup itself.
  expect(list([file('a.conf', 'restored', { module: 'apps.mail', configSet: 'main', replaced: true })], [set()])).toEqual([['Mail', 'The settings came back', 'What was here is replaced']]);
  expect(list([file('Paint · a.conf', 'restored', { module: undefined, file: 'a.conf', replaced: true })], [], { isTry: true })).toEqual([['Paint', '“a.conf” would come back', 'What is here would be replaced']]);
});

it('says a loss in one place only', () => {
  const events = [file('a.conf', 'restored'), file('b.conf', 'failed')];
  expect(list(events)).toEqual([['Notes', '“a.conf” came back', '“b.conf” did not come back']]);
  expect(list(events, [], { isLossTold: true })).toEqual([['Notes', '“a.conf” came back']]);
  expect(list([file('b.conf', 'failed')], [], { isLossTold: true })).toEqual([]);
});

it('does not say that all settings of an app came when another set of it did not', () => {
  const lost = set({ configSetId: 'other', status: 'rolled_back', reason: 'commit_failed' });
  expect(list([], [set(), lost], { isLossTold: true })).toEqual([['Mail', 'A part of the settings came back']]);
  expect(list([], [set({ reason: 'already_up_to_date', status: 'skipped' }), lost], { isLossTold: true })).toEqual([['Mail', 'A part of the settings was already here']]);
  // Those of another saved version stay in the save, as they should.
  expect(list([], [set(), set({ captureId: 'older', status: 'skipped', reason: 'other_version_chosen' })])).toEqual([['Mail', 'The settings came back']]);
});

it('has the name of an app that only the row of the file knows, and counts what has no name', () => {
  expect(list([file('a.conf', 'restored', { module: undefined, name: 'Paint · a.conf' })])).toEqual([['Paint', '“a.conf” came back']]);
  expect(list([file('Notes', 'restored', { file: undefined })])).toEqual([['Notes', 'One of its settings came back']]);
});

it('gives the files of the setup itself a name of their own', () => {
  expect(list([file('demo.conf', 'restored', { module: undefined })])).toEqual([['Files this setup writes itself', '“demo.conf” came back']]);
});

it('does not say the files of a saved version again beside its line', () => {
  expect(list([file('a.conf', 'restored', { module: 'apps.mail', configSet: 'main' })], [set()])).toEqual([['Mail', 'The settings came back']]);
});

describe('all of it in one line', () => {
  const names = new Map(['notes', 'mail', 'paint'].map((id) => [`apps.${id}`, `${id.charAt(0).toUpperCase()}${id.slice(1)}`]));
  const text = (events: AppEvent[], sets: ConfigResolution[] = [], isTry = false) => cameBackText(cameBack({ events, sets, names, isTry, isLossTold: false }), isTry);

  it('has the names of what came', () => {
    expect(text([file('a.conf', 'restored')])).toBe('Settings came back: Notes');
    expect(text([file('a.conf', 'restored')], [set()])).toBe('Settings came back: Mail and Notes');
    expect(text([file('a.conf', 'restored')], [set(), set({ moduleId: 'apps.paint' })])).toBe('Settings came back: Mail and 2 others');
    expect(text([], [set({ status: 'planned' })], true)).toBe('Settings would come back: Mail');
  });

  it('does not say that settings came which were here before', () => {
    const here = set({ reason: 'already_up_to_date', status: 'skipped' });
    expect(text([file('a.conf', 'restored')], [here])).toBe('Settings came back: Notes');
    expect(text([file('a.conf', 'skipped_up_to_date')], [here])).toBe('The settings were already here');
    expect(text([file('a.conf', 'skipped_up_to_date')], [], true)).toBe('The settings are already here');
  });

  it('has the names of apps with plain files too, and those of files that were here before say so', () => {
    const plain = (rest: Partial<ConfigResolution> = {}) => set({ moduleId: 'apps.notes', configSetId: 'legacy', resolution: 'legacy_unverified', label: 'Compatibility unknown', ...rest });
    expect(hasPlainEnd(plain(), false)).toBe(true);
    expect(text([file('a.conf', 'restored', { configSet: 'legacy' })], [plain(), set()])).toBe('Settings came back: Mail and Notes');
    // The files say what came of them, and nothing says it again.
    expect(list([file('a.conf', 'restored', { configSet: 'legacy' }), file('b.conf', 'skipped_up_to_date', { configSet: 'legacy' })], [plain()])).toEqual([['Notes', '“a.conf” came back', '“b.conf” was already here']]);
    expect(text([], [plain()])).toBe('Settings came back: Notes');
    expect(text([file('a.conf', 'skipped_up_to_date', { configSet: 'legacy' })], [plain({ status: 'skipped', reason: 'already_up_to_date' })])).toBe('The settings were already here');
    expect(text([file('a.conf', 'restored', { configSet: 'legacy' })], [plain({ status: 'planned' })], true)).toBe('Settings would come back: Notes');
    // Other settings that nobody compared have a card of their own.
    expect(hasPlainEnd(plain({ configSetId: 'main' }), false)).toBe(false);
    expect(hasPlainEnd(plain({ status: 'failed', cameInPart: true }), false)).toBe(false);
  });

  it('leaves out what the save never had, which stands in the list', () => {
    const [came, missing, here] = [file('a.conf', 'restored'), file('b.conf', 'skipped_missing_source'), file('c.conf', 'skipped_up_to_date')];
    expect(text([came, missing])).toBe('Settings came back: Notes');
    expect(text([missing, came])).toBe('Settings came back: Notes');
    expect(text([missing, here])).toBe('The settings were already here');
    expect(text([came, { ...missing, module: 'apps.paint' } as AppEvent])).toBe('Settings came back: Notes');
    expect(list([came, missing])).toEqual([['Notes', '“a.conf” came back', '“b.conf” is not in the save']]);
  });

  it('is no line when a part did not come, when the save has nothing of it, or when there is nothing', () => {
    expect(text([file('a.conf', 'restored'), file('b.conf', 'failed')])).toBeUndefined();
    expect(text([file('b.conf', 'skipped_missing_source')])).toBeUndefined();
    expect(text([file('b.conf', 'failed')])).toBeUndefined();
    expect(text([])).toBeUndefined();
  });

  it('has the apps with the same one sentence together in its list', () => {
    const all = cameBack({ events: [file('a.conf', 'restored')], sets: [set(), set({ moduleId: 'apps.paint' })], names, isTry: false, isLossTold: false });
    expect(sameTogether(all)).toEqual([{ name: 'Mail, Paint', says: ['The settings came back'] }, { name: 'Notes', says: ['“a.conf” came back'] }]);
  });
});

it('knows an end that needs no more words', () => {
  expect(hasPlainEnd(set(), false)).toBe(true);
  expect(hasPlainEnd(set({ resolution: 'migrate' }), false)).toBe(false);
  expect(hasPlainEnd(set({ status: 'failed' }), false)).toBe(false);
  expect(hasPlainEnd(set({ status: 'planned' }), false)).toBe(false);
});
