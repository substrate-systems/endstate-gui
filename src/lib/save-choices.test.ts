import { describe, expect, it } from 'vitest';
import type { CapturedApp } from '@/types';
import { answerOf, app, firstLook, leaving, lost, module } from '@/test/save-answer';
import { accept, compare, forget, groupOf, keptOf, nextLook, recognise, tableOf, type LeftOut, type Seen } from './save-choices';
import { linesOf } from '@/components/app/save/save-lines';
import { isSure, namesOf, whatIsKnown } from './save-known';
import { labelsOf, readAnswer, type SaveAnswer } from './save-model';

// `save-model.generated.test.tsx` walks through random computers. These are the rules one by one.

const place = (flatpak: string) => ({ sources: [{ id: 'flatpak-applications', state: flatpak }, { id: 'debian-explicit', state: 'succeeded' }] });
const notes = app('Notes');
const mail = app('Mail', { source: 'flatpak' });
const here = answerOf([notes, mail], [module('Notes'), module('Mail')], { discovery: place('succeeded') });
const gone = (more: Partial<SaveAnswer> = {}): SaveAnswer => ({ ...answerOf([notes], [module('Notes')], { discovery: place('succeeded') }), ...more });

describe('the same app', () => {
  /** The key of each app in the last of these looks. */
  const keys = (...looks: CapturedApp[][]) => {
    let known: ReturnType<typeof recognise>['known'] = [];
    let last: string[] = [];
    for (const apps of looks) { const found = recognise(known, readAnswer(answerOf(apps))); known = found.known; last = found.look.rows.map((row) => row.key); }
    return last;
  };
  const both = app('Draw', { excludeId: 'flatpak:org.example.Draw', names: ['flatpak:org.example.Draw', 'apt:draw'] });
  const flatpak = app('Draw', { excludeId: 'flatpak:org.example.Draw', names: ['flatpak:org.example.Draw'] });
  const apt = app('Draw', { excludeId: 'apt:draw', names: ['apt:draw'] });
  const sample = app('Draw', { excludeId: 'flatpak:org.sample.Draw', names: ['flatpak:org.sample.Draw', 'other:draw'] });

  it.each<[string, CapturedApp[][], string[]]>([
    ['has the same id, whatever its name', [[flatpak], [{ ...flatpak, name: 'Sketch' }]], ['app:flatpak:org.example.Draw']],
    ['shares a name with exactly one app that is not here', [[both], [apt]], ['app:flatpak:org.example.Draw']],
    ['keeps that over more looks', [[both], [apt], [both]], ['app:flatpak:org.example.Draw']],
    ['is not found by a name that two apps had', [[both], [apt], [flatpak, { ...sample, names: ['apt:draw'] }], [app('Draw', { excludeId: 'nix:draw', names: ['apt:draw'] })]], ['app:nix:draw']],
    ['is not found by a name when it was an app of its own', [[flatpak, apt], [both]], ['app:flatpak:org.example.Draw']],
    ['is no other app by a name when its id was a row before', [
      [both, app('Sketch', { excludeId: 'nix:sketch', names: ['nix:sketch', 'other:draw'] })], [apt], [apt, { ...flatpak, names: ['other:draw'] }],
    ], ['app:flatpak:org.example.Draw', 'app:flatpak:org.example.Draw+']],
    ['is not found when two apps of the look have its names', [[both], [{ ...flatpak, excludeId: 'nix:draw' }, apt]], ['app:nix:draw', 'app:apt:draw']],
    ['is not the package that has its label now', [[{ ...flatpak, names: ['flatpak:org.example.Draw', 'other:draw'] }, { ...sample, names: ['flatpak:org.sample.Draw'] }], [sample]], ['app:flatpak:org.sample.Draw']],
    ['is in either source of Winget', [[app('Draw')], [app('Draw', { source: 'msstore' })]], ['app:winget:Example.Draw']],
  ])('%s', (_, looks, expected) => expect(keys(...looks)).toEqual(expected));
});

describe('a left-out app that is a part of a saved one', () => {
  const part = app('Font', { excludeId: 'uninstall_list:Font_is1', names: ['uninstall_list:Font_is1'] });
  const without = answerOf([app('Notes'), app('Mail')], [], { warnings: [{ code: 'capture_source_unavailable', message: 'x', driver: 'uninstall_list' }] });
  const inside = answerOf([app('Notes', { names: ['winget:Example.Notes', 'uninstall_list:Font_is1'] }), app('Mail')]);
  const first = answerOf([app('Notes'), app('Mail'), part]);
  const textsOf = (seen: Seen, leftOut: LeftOut) => { const table = tableOf(seen, leftOut); return linesOf(whatIsKnown(table), table, { onLookAgain() {}, onForget() {}, onAccept() {}, onChoose() {} }).map((line) => [line.text, line.press?.label]).filter(([text]) => !text!.includes('could')); };

  it.each([['at the next look', [inside]], ['after it was away', [without, inside]]])('is said in a line %s', (_, looks) => {
    let [seen, leftOut] = [firstLook(first), leaving(first, 'Font')];
    for (const look of looks) ({ seen, leftOut } = nextLook(seen, leftOut, look, isSure));
    // The look changes no choice, so the saved app stays in the save, and the file has the part.
    expect(tableOf(seen, leftOut).ids).toEqual([]);
    expect(textsOf(seen, leftOut)).toEqual([['Font is in the save now, as a part of Notes. Before, you left it out.', 'Leave both out']]);
    expect(textsOf(seen, new Set([...leftOut, 'app:winget:Example.Notes']))).toEqual([]);
  });

  it('needs no line when the other one is left out too', () => {
    const { seen, leftOut } = nextLook(firstLook(first), leaving(first, 'Font', 'Notes'), inside, isSure);
    expect(textsOf(seen, leftOut)).toEqual([]);
  });

  it('stops a file that has it, when the look did not', () => {
    const { seen, leftOut } = nextLook(firstLook(first), leaving(first, 'Font'), without, isSure);
    expect(compare(tableOf(seen, leftOut), seen, inside).back.map((thing) => thing.row.name)).toEqual(['Font']);
    expect(compare(tableOf(seen, leftOut), seen, without).back).toEqual([]);
  });
});

describe('a module without files', () => {
  const both = answerOf([app('Notes', { moduleIds: ['apps.suite'], settingIdsByModule: { 'apps.suite': ['font'] } }), app('Mail', { moduleIds: ['apps.suite'] })]);

  /** The engine finds no files, and has a line for them or none. Then it could not read the preference. */
  describe.each([['with a line for its files', [module('Suite', lost('not_found'))]], ['without a line', []]])('%s', (_, line) => {
    const unread = { warnings: [{ code: 'setting_unreadable', message: 'x', moduleId: 'apps.suite' }] };
    const notes = app('Notes', { moduleIds: ['apps.suite'] });
    const cannot = answerOf([notes, app('Mail')], line, unread);
    const can = answerOf([{ ...notes, settingIdsByModule: { 'apps.suite': ['font'] } }, app('Mail')], line);
    const asTwo = answerOf([app('Notes 1', { names: ['winget:Example.Notes'] }), app('Notes 2', { names: ['winget:Example.Notes'] }), app('Mail')]);

    it('loses a preference that could not be read, at a look and at the save', () => {
      const { seen, leftOut } = nextLook(firstLook(cannot), new Set(), asTwo, isSure);
      const table = tableOf(seen, leftOut);
      expect(table.lost.map(({ row, module: id, isGone }) => [row.name, id, isGone])).toEqual([['Notes', 'apps.suite', false]]);
      expect(whatIsKnown(compare(tableOf(firstLook(cannot), new Set()), firstLook(cannot), asTwo).table)).toMatchObject({ whole: false, gone: [{ name: 'Settings of Notes', why: 'Endstate found this before, and does not find it now' }] });
    });

    it('loses nothing when it can be read again', () => {
      const { seen, leftOut } = nextLook(firstLook(cannot), new Set(), can, isSure);
      expect(tableOf(seen, leftOut).lost).toEqual([]);
      expect(whatIsKnown(compare(tableOf(firstLook(cannot), new Set()), firstLook(cannot), can).table)).toMatchObject({ whole: true, gone: [] });
      const again = nextLook(seen, leftOut, cannot, isSure);
      expect(tableOf(again.seen, again.leftOut).lost).toEqual([]);
    });
  });

  it('has no files to lose, when its only preference is gone or was left out', () => {
    for (const out of [[], ['Notes']]) {
      const { seen, leftOut } = nextLook(firstLook(both), leaving(both, ...out), answerOf([app('Mail')]), isSure);
      expect(tableOf(seen, leftOut).lost.map((thing) => [thing.row.name, thing.module])).toEqual(out.length > 0 ? [] : [['Notes', undefined], ['Notes', 'apps.suite']]);
    }
  });
});

describe('the table', () => {
  const suite = answerOf(
    [{ ...notes, moduleIds: ['apps.suite'], settingIdsByModule: { 'apps.suite': ['font'] } }, { ...mail, moduleIds: ['apps.suite'], settingIdsByModule: { 'apps.suite': ['sort'] }, keepsSettingIds: { 'apps.suite': ['font'] } }, app('Paint')],
    [module('Suite'), module('Paint', lost('not_readable'))],
  );
  const table = (look: SaveAnswer, ...out: string[]) => {
    const { pieces, ids } = tableOf(firstLook(look), leaving(look, ...out));
    return { ids, pieces: Object.fromEntries(pieces.map((piece) => [piece.key, `${piece.wanted ? 'wanted' : 'left out'}, ${piece.held}, ${piece.by.length}`])) };
  };
  const APPS = { 'app:winget:Example.Notes': 'wanted, yes, 1', 'app:flatpak:Example.Mail': 'wanted, yes, 1', 'app:winget:Example.Paint': 'wanted, yes, 1' };

  it('says of each piece whether it is wanted, whether the save has it, and which rows bring it', () => {
    expect(table(suite)).toEqual({ ids: [], pieces: { ...APPS, 'files:apps.suite': 'wanted, yes, 2', 'files:apps.paint': 'wanted, no, 1', 'preference:apps.suite/font': 'wanted, yes, 2', 'preference:apps.suite/sort': 'wanted, yes, 1' } });
  });

  it('keeps the preference that another app keeps, and lets go of the other with its app', () => {
    expect(table(suite, 'Notes').pieces).toMatchObject({ 'app:winget:Example.Notes': 'left out, no, 1', 'files:apps.suite': 'wanted, yes, 2', 'preference:apps.suite/font': 'wanted, yes, 2' });
    expect(table(suite, 'Mail').pieces).toMatchObject({ 'preference:apps.suite/font': 'wanted, yes, 2', 'preference:apps.suite/sort': 'left out, no, 1' });
    // A group has one choice, whatever app brings it.
    expect(table(suite, 'Settings of Mail').pieces).toMatchObject({ 'files:apps.suite': 'left out, no, 2', 'preference:apps.suite/font': 'left out, no, 2', 'preference:apps.suite/sort': 'left out, no, 1' });
  });

  it('sends each left-out app, and each module that is not in the save', () => {
    expect(table(suite, 'Notes', 'Paint').ids).toEqual(['winget:Example.Notes', 'winget:Example.Paint', 'apps.paint']);
    expect(table(suite, 'Settings of Notes').ids).toEqual(['apps.suite']);
    expect(table(suite, 'Notes', 'Mail').ids).toEqual(['winget:Example.Notes', 'flatpak:Example.Mail', 'apps.suite']);
  });

  it('does not know whether settings stay that were saved with one that goes', () => {
    const shared = answerOf([notes, mail], [module('Notes'), module('Mail', lost('duplicate_settings'))]);
    expect(table(shared).pieces['files:apps.mail']).toBe('wanted, yes, 1');
    expect(table(shared, 'Notes').pieces['files:apps.mail']).toBe('wanted, unknown, 1');
  });
});

describe('the answer that wrote the file', () => {
  const after = (look: SaveAnswer, file: SaveAnswer, ...out: string[]) => {
    const seen = firstLook(look);
    const { table } = compare(tableOf(seen, leaving(look, ...out)), seen, file);
    return Object.fromEntries(table.pieces.map((piece) => [piece.key, `${piece.wanted ? 'wanted' : 'left out'}, ${piece.held}, ${piece.files}`]));
  };

  it('is compared piece by piece, also with what only the file has', () => {
    const file = answerOf([notes, app('Draw')], [module('Notes', { filesCaptured: 1 }), module('Draw')]);
    expect(after(here, file)).toEqual({
      'app:winget:Example.Notes': 'wanted, yes, 0', 'files:apps.notes': 'wanted, yes, 1',
      'app:flatpak:Example.Mail': 'left out, no, 0', 'files:apps.mail': 'left out, no, 0',
      'app:winget:Example.Draw': 'wanted, yes, 0', 'files:apps.draw': 'wanted, yes, 2',
    });
  });

  it('has a left-out thing that the engine saved', () => {
    expect(after(here, here, 'Mail')).toMatchObject({ 'app:flatpak:Example.Mail': 'left out, yes, 0', 'files:apps.mail': 'left out, yes, 2' });
  });

  it('proves that a preference left, or does not tell', () => {
    const look = answerOf([{ ...notes, moduleIds: ['apps.suite'], settingIdsByModule: { 'apps.suite': ['font'] } }, { ...mail, moduleIds: ['apps.suite'] }], [module('Suite')]);
    const file = answerOf([{ ...mail, moduleIds: ['apps.suite'] }], [module('Suite')]);
    expect(after(look, file, 'Notes')['preference:apps.suite/font']).toBe('left out, unknown, 0');
    expect(after(look, { ...file, warnings: [{ code: 'excluded_preferences_left_out', moduleId: 'apps.suite', message: 'x' }] }, 'Notes')['preference:apps.suite/font']).toBe('left out, no, 0');
  });
});

// ── Over more looks ──────────────────────────────────────────────────────

/** The looks of one person, who leaves something out of the first. */
function looks(first: SaveAnswer, out: LeftOut, ...then: SaveAnswer[]): { seen: Seen; leftOut: LeftOut } {
  return then.reduce((kept, look) => nextLook(kept.seen, kept.leftOut, look, isSure), { seen: firstLook(first), leftOut: out });
}
const said = ({ seen, leftOut }: ReturnType<typeof looks>) => {
  const { ids, rows, away, waiting, gone } = tableOf(seen, leftOut);
  const labels = labelsOf([...rows, ...away]);
  return { ids, waiting: namesOf(waiting, labels), gone: namesOf(gone, labels) };
};
const after = (...of: Parameters<typeof looks>) => said(looks(...of));
const NONE = { ids: [], waiting: [], gone: [] };
const MAIL = ['flatpak:Example.Mail', 'apps.mail'];

describe('files that a save only keeps', () => {
  const says = (saved: boolean) => ({ keptOnly: [{ message: saved ? 'The save keeps them for you.' : 'You left them out.', saved }] });
  const look = answerOf([notes, mail], [module('Notes', { filesCaptured: 5, ...says(true) }), module('Mail')]);
  const seen = firstLook(look);
  const without = (...out: string[]) => tableOf(seen, new Set([...leaving(look, ...out), keptOf('apps.notes'), keptOf('apps.mail')]));
  const file = (files: number) => answerOf([notes, mail], [files > 0 ? module('Notes', { filesCaptured: files, ...says(false) }) : module('Notes', lost('not_found')), module('Mail')]);
  const after = (table: ReturnType<typeof without>, answer: SaveAnswer) => whatIsKnown(compare(table, seen, answer).table);

  it('are named only for settings that are in the save and have such files', () => {
    expect(without()).toMatchObject({ ids: [], withoutKept: ['apps.notes'] });
    expect(tableOf(seen, leaving(look)).withoutKept).toEqual([]);
    expect(without('Notes').withoutKept).toEqual([]);
    expect(without('Settings of Notes').withoutKept).toEqual([]);
  });

  // The engine counts entries, and a folder is one of them with and without these files.
  it('are no loss when the person left them out, and another file is', () => {
    const table = after(without(), file(5));
    expect(table).toMatchObject({ whole: true, gone: [], missing: [] });
    expect(table.rows.find(({ name }) => name === 'Notes')).toMatchObject({ settings: 'in', amount: '5 files and folders', remarks: ['You left them out.'] });
    for (const files of [4, 0]) expect(after(without(), file(files)).whole).toBe(false);
  });

  it('have one note on the card, and it follows the switch', () => {
    const row = (table: ReturnType<typeof without>) => whatIsKnown(table).rows.find(({ name }) => name === 'Notes');
    expect(row(tableOf(seen, leaving(look)))).toMatchObject({ remarks: [], kept: { on: true, note: 'The save keeps them for you.' } });
    expect(row(without())).toMatchObject({ remarks: [], kept: { on: false, note: expect.stringMatching(/^A daily upload to your backup/) } });
    expect(row(without('Settings of Notes'))!.kept).toBeNull();
  });

  it('are not among the notes of the receipt when they are in the file', () => {
    const table = after(tableOf(seen, leaving(look)), look);
    expect(table.rows.find(({ name }) => name === 'Notes')!.remarks).toEqual([]);
  });
});

describe('a choice over a new look', () => {
  it('says that a wanted app is gone only while the last look proves it', () => {
    const entry = app('Draw', { excludeId: 'uninstall_list:Draw_is1', names: ['uninstall_list:Draw_is1'], id: undefined });
    const packages = [app('Draw'), app('Draw', { excludeId: 'chocolatey:draw', source: 'chocolatey', names: ['chocolatey:draw'] })];
    const lostAfter = (...then: SaveAnswer[]) => { const { seen, leftOut } = looks(answerOf([notes, entry]), new Set(), ...then); return tableOf(seen, leftOut).lost.map(({ isGone }) => isGone); };
    expect(lostAfter(answerOf([notes]))).toEqual([true]);
    // The engine does not name an entry when two packages have its name.
    expect(lostAfter(answerOf([notes]), answerOf([notes, ...packages]))).toEqual([false]);
    expect(lostAfter(answerOf([notes]), answerOf([notes, ...packages]), answerOf([notes]))).toEqual([true, true, true]);
  });

  it('stays, and the screen says once what the answer proves to be gone', () => {
    const answer = (...names: string[]) => answerOf(names.map((name) => app(name)), names.map((name) => module(name)));
    const first = answer('Notes', 'Mail', 'Paint', 'Draw');
    expect(after(first, leaving(first, 'Notes', 'Mail', 'Settings of Paint', 'Settings of Draw'), answer('Notes', 'Paint'))).toEqual({ ids: ['winget:Example.Notes', 'apps.notes', 'apps.paint'], waiting: ['Settings of Draw'], gone: ['Mail'] });
    // The engine says nothing of settings that it finds only with their app. Its word that they are not there is the proof.
    const without = answer('Notes', 'Paint', 'Draw');
    expect(after(first, leaving(first, 'Settings of Draw'), { ...without, configModules: without.configModules!.map((one) => (one.id === 'apps.draw' ? { ...one, ...lost('not_found') } : one)) })).toMatchObject({ waiting: [], gone: ['Settings of Draw'] });
  });

  it.each<[string, SaveAnswer]>([
    ['fails', gone({ discovery: place('failed') })],
    ['is not available any more', gone({ discovery: place('not_available') })],
    ['is not in the answer', gone({ discovery: { sources: [] } })],
    ['works, and a catalogue could not be read', gone({ discovery: { ...place('succeeded'), warnings: [{ code: 'package_catalog_unavailable' }] } })],
    ['works, and the engine reports something new', gone({ discovery: { ...place('succeeded'), warnings: [{ code: 'a_code_of_tomorrow', message: 'x' }] } })],
    ['works, and the engine saw the app and could not place it', gone({ discovery: { ...place('succeeded'), unresolved: [{ id: 'desktop:mail', displayName: 'Mail' }] } })],
    ['works, and the engine saw a menu entry of its package', gone({ discovery: { ...place('succeeded'), unresolved: [{ id: 'desktop:letters', displayName: 'Letters', package: 'flatpak:Example.Mail', inSave: false }] } })],
  ])('waits while its source %s, sends nothing, and leaves the app out when it is back', (_, now) => {
    const out = leaving(here, 'Mail');
    expect(after(here, out, now, now)).toEqual({ ...NONE, waiting: ['Mail'] });
    expect(after(here, out, now, now, here)).toEqual({ ...NONE, ids: MAIL });
    expect(after(here, out, now, now, gone())).toEqual({ ...NONE, gone: ['Mail'] });
    expect(after(here, out, now, now, gone(), gone())).toEqual(NONE);
    expect(after(here, out, now, now, gone(), here)).toEqual({ ...NONE, ids: MAIL });
    expect(after(here, out, now, now, gone(), gone(), here)).toEqual({ ...NONE, ids: MAIL });
  });

  it('stays for what an app was before, when both are here', () => {
    const draw = app('Draw', { names: ['winget:Example.Draw', 'other:draw'] });
    const other = app('Draw', { source: 'chocolatey', names: ['chocolatey:Example.Draw', 'other:draw'] });
    const from = answerOf([notes, draw]);
    const { seen, leftOut } = looks(from, leaving(from, 'Draw'), answerOf([notes, other]), answerOf([notes, other, draw]));
    const table = tableOf(seen, leftOut);
    expect(table.rows.filter((row) => row.name === 'Draw').map((row) => row.on)).toEqual([false, false]);
    expect(table.turned).toHaveLength(1);
  });
  it('is no loss in the file when an app is there as what it was before', () => {
    const suite = app('Draw', { names: ['winget:Example.Draw', 'uninstall_list:Draw_is1'] });
    const entry = app('Draw 2', { excludeId: 'uninstall_list:Draw_is1', names: ['uninstall_list:Draw_is1'], id: undefined });
    // The entry was an app of its own once, so it is not the same app as the package.
    const { seen, leftOut } = looks(answerOf([notes, entry, app('Draw')]), new Set(), answerOf([notes, suite]));
    const kept = accept(seen, leftOut);
    expect(compare(tableOf(kept, leftOut), kept, answerOf([notes, entry])).table.rows.map((row) => row.name)).toEqual(['Notes', 'Draw 2']);
    const without = nextLook(kept, leftOut, answerOf([notes]), isSure);
    expect(tableOf(without.seen, leftOut).lost).toHaveLength(1);
    expect(compare(tableOf(without.seen, leftOut), without.seen, answerOf([notes, entry])).table.lost).toEqual([]);
  });
  it('is no loss when an app is a part of another one now', () => {
    const entry = app('Draw 2', { excludeId: 'uninstall_list:Draw_is1', names: ['uninstall_list:Draw_is1'], id: undefined });
    const both = app('Draw', { names: ['winget:Example.Draw', 'uninstall_list:Draw_is1'] });
    const from = answerOf([notes, entry, app('Draw')]);
    const { seen, leftOut } = looks(from, new Set(), answerOf([notes, both]));
    expect(tableOf(seen, leftOut).lost).toEqual([]);
    const saved = compare(tableOf(firstLook(from), new Set()), firstLook(from), answerOf([notes, both])).table;
    expect([saved.lost, saved.rows.map((row) => row.name)]).toEqual([[], ['Notes', 'Draw']]);
    // While the other one is left out, it is not in the file. The person puts both back with one press.
    const out = looks(from, leaving(from, 'Draw'), answerOf([notes, both]));
    expect(tableOf(out.seen, out.leftOut).lost).toHaveLength(1);
    expect(tableOf(out.seen, new Set()).lost).toEqual([]);
  });
  it('is forgotten only for what the line names', () => {
    const { seen, leftOut } = looks(here, leaving(here, 'Mail', 'Settings of Mail'), gone({ discovery: place('failed') }));
    const wanted = forget(tableOf(seen, leftOut));
    // The line names the app. Its settings were switched off on their own, and stay so.
    expect([...wanted]).toEqual([groupOf('apps.mail')]);
  });
  it('is not taken back for settings that a tile names, when another loss is right', () => {
    const files = (filesCaptured: number) => answerOf([notes], [module('Notes', { filesCaptured })]);
    const unread = answerOf([notes], [module('Notes', lost('not_readable'))]);
    const { seen, leftOut } = looks(answerOf([notes, mail], [module('Notes', { filesCaptured: 3 })]), new Set(), unread);
    const next = nextLook(accept(seen, leftOut), leftOut, files(1), isSure);
    expect(tableOf(next.seen, next.leftOut).lost).toMatchObject([{ module: 'apps.notes', isPart: true }]);
  });
  it('is what the person says is right: the rest of these settings is still expected', () => {
    const files = (filesCaptured: number) => answerOf([notes], [module('Notes', { filesCaptured })]);
    const { seen, leftOut } = looks(files(5), new Set(), files(3));
    const right = accept(seen, leftOut);
    expect(tableOf(right, leftOut).lost).toEqual([]);
    const less = (count: number) => { const next = nextLook(right, leftOut, files(count), isSure); return tableOf(next.seen, next.leftOut).lost; };
    expect(less(3)).toEqual([]);
    expect(less(1)).toMatchObject([{ module: 'apps.notes', isPart: true }]);
  });
  it('is taken back for settings that wait alone', () => {
    const { seen, leftOut } = looks(here, leaving(here, 'Settings of Mail'), gone({ discovery: place('failed') }));
    expect([...forget(tableOf(seen, leftOut))]).toEqual([]);
  });
  it('does not say that an entry is gone when two packages have its name', () => {
    const entry = app('Clock', { excludeId: 'uninstall_list:Clock_is1', names: ['uninstall_list:Clock_is1'], id: undefined });
    const from = answerOf([notes, entry]);
    // The engine cannot tell which of them the entry belongs to, so it does not name the entry.
    expect(after(from, leaving(from, 'Clock'), answerOf([notes, app('Clock', { excludeId: 'winget:Example.Clock', names: ['winget:Example.Clock'] }), app('Clock', { source: 'chocolatey' })]))).toMatchObject({ waiting: [expect.stringMatching(/^Clock/)], gone: [] });
    expect(after(from, leaving(from, 'Clock'), answerOf([notes]))).toEqual({ ...NONE, gone: ['Clock'] });
  });

  it('waits for no app of a package manager that is not on this computer any more', () => {
    const from = answerOf([notes, app('Clock', { source: 'chocolatey' })]);
    expect(after(from, leaving(from, 'Clock'), { ...answerOf([notes]), warnings: [{ code: 'optional_driver_unavailable', message: 'x', driver: 'chocolatey' }] })).toEqual({ ...NONE, gone: ['Clock'] });
  });

  it('is for the package, and not for another app that has its name now', () => {
    const now = answerOf([notes, app('Mail', { source: 'nix', id: 'mail' })], [module('Notes'), module('Mail')], { discovery: place('failed') });
    expect(after(here, leaving(here, 'Mail'), now)).toEqual({ ids: [], waiting: ['Mail from Flatpak'], gone: [] });
  });
});

describe('a choice for settings', () => {
  const out = leaving(here, 'Settings of Mail');
  const now = (more: Parameters<typeof module>[1]) => ({ ...here, configModules: [module('Notes'), module('Mail', more)] });

  it.each(['not_readable', 'failed', 'a_reason_of_tomorrow'])('stays when they come back as %s', (reason) => {
    expect(after(here, out, now(lost(reason)))).toEqual({ ...NONE, ids: ['apps.mail'] });
  });

  it('waits with its app, and comes back beside the choice for it', () => {
    expect(after(here, out, gone({ discovery: place('failed') }))).toEqual({ ...NONE, waiting: ['Settings of Mail'] });
    const both = new Set([...leaving(here, 'Mail'), ...out]);
    expect(looks(here, both, gone({ discovery: place('failed') }), here).leftOut).toEqual(both);
  });

  it('is for the settings, whether they stand alone or an app has them', () => {
    const alone = answerOf([notes], [module('Notes'), module('Mail')], { discovery: place('failed') });
    expect(after(here, out, alone).ids).toEqual(['apps.mail']);
    expect(after(here, out, alone, here)).toEqual({ ...NONE, ids: ['apps.mail'] });
  });

  it('holds for settings of the system too', () => {
    const taskbar = (more: object = {}) => answerOf([notes], [module('Taskbar', { id: 'windows-settings.taskbar', ...more })]);
    const from = taskbar();
    const system = leaving(from, 'Taskbar');
    expect(after(from, system, taskbar(lost('not_readable')))).toEqual({ ...NONE, ids: ['windows-settings.taskbar'] });
    expect(after(from, system, { ...answerOf([notes]), warnings: [{ code: 'module_catalog_unavailable', message: 'x' }] })).toEqual({ ...NONE, waiting: ['Taskbar'] });
    expect(after(from, system, answerOf([notes]))).toEqual({ ...NONE, waiting: ['Taskbar'] });
    expect(after(from, system, taskbar(lost('not_found')))).toEqual({ ...NONE, gone: ['Taskbar'] });
  });
});

describe('what becomes of each thing of the last look', () => {
  const fates = (first: SaveAnswer, out: LeftOut, ...then: SaveAnswer[]) => {
    const { seen, leftOut } = looks(first, out, ...then);
    const { rows, lost: absent, turned, ids, waiting } = tableOf(seen, leftOut);
    const names = (all: readonly { excludeId: string }[] = []) => all.map((row) => row.excludeId).join(' ');
    return {
      ids, lost: absent.map(({ row, module, isPart }) => [row.name, module, isPart && 'part'].filter(Boolean).join(' ')),
      turned: turned.map((one) => [names(one.rows), one.isIn ? 'in' : 'out', one.modules.length > 0 && `${one.isSome ? 'some of ' : ''}${one.modules.join(' ')}`, one.from && `from ${names(one.from)}`].filter(Boolean).join(' ')),
      out: rows.filter((row) => !row.on).map((row) => row.excludeId), waiting: waiting.length,
    };
  };
  const NO_CHANGE = { ids: [], lost: [], turned: [], out: [], waiting: 0 };
  const draw = (id: string, ...names: string[]) => app('Draw', { excludeId: id, names: [id, ...names] });
  const two = answerOf([draw('winget:Draw', 'uninstall_list:a'), draw('chocolatey:draw', 'uninstall_list:b')]);
  const outOf = (first: SaveAnswer, ...ids: string[]) => new Set(readAnswer(first).rows.filter((row) => ids.includes(row.excludeId)).map((row) => row.key));

  it('leaves out one app that has the names of two, when one of them was left out', () => {
    const one = answerOf([draw('nix:draw', 'uninstall_list:a', 'uninstall_list:b')]);
    expect(fates(two, outOf(two, 'winget:Draw'), one)).toEqual({ ...NO_CHANGE, ids: ['nix:draw'], out: ['nix:draw'], turned: ['nix:draw out from winget:Draw'] });
    expect(fates(two, new Set(), one)).toEqual(NO_CHANGE);
  });

  it('has lost no app whose package is with another one now', () => {
    expect(fates(two, new Set(), answerOf([draw('winget:Draw', 'uninstall_list:a', 'chocolatey:draw')]))).toEqual(NO_CHANGE);
    expect(fates(two, new Set(), answerOf([draw('winget:Draw', 'uninstall_list:a', 'uninstall_list:b')]))).toEqual({ ...NO_CHANGE, lost: ['Draw'] });
  });

  it('counts a part of wanted settings that is not here, over more looks', () => {
    const with_ = (more: Parameters<typeof module>[1]) => ({ ...here, configModules: [module('Notes'), module('Mail', more)] });
    const five = with_({ filesCaptured: 5 });
    expect(fates(five, new Set(), with_({ filesCaptured: 3 }))).toEqual({ ...NO_CHANGE, lost: ['Mail apps.mail part'] });
    // Its tile says that they cannot be read. When some come back, the others are still lost.
    expect(fates(five, new Set(), with_(lost('not_readable')))).toEqual(NO_CHANGE);
    expect(fates(five, new Set(), with_(lost('not_readable')), with_({ filesCaptured: 3 }))).toEqual({ ...NO_CHANGE, lost: ['Mail apps.mail part'] });
    expect(fates(five, new Set(), with_({ filesCaptured: 3 }), five)).toEqual(NO_CHANGE);
    expect(fates(five, leaving(five, 'Settings of Mail'), with_({ filesCaptured: 3 }))).toEqual({ ...NO_CHANGE, ids: ['apps.mail'] });
  });

  describe('settings of which a look moves only a part', () => {
    const having = (name: string, ids: string[], keeps: string[] = [], more: Partial<CapturedApp> = {}) => app(name, { moduleIds: ['apps.suite'], settingIdsByModule: { 'apps.suite': ids }, keepsSettingIds: { 'apps.suite': keeps }, ...more });
    const lineOf = ({ seen, leftOut }: ReturnType<typeof looks>) => {
      const table = tableOf(seen, leftOut);
      const press = () => {};
      return linesOf(whatIsKnown(table), table, { onLookAgain: press, onForget: press, onAccept: press, onChoose: press }).map((line) => [line.text, line.press?.label]);
    };

    it('come in without a button when the rest of their group was in the save before', () => {
      const from = answerOf([having('Notes', ['font']), app('Mail', { moduleIds: ['apps.suite'] })], [module('Suite')]);
      const then = answerOf([having('Notes', ['font']), app('Mail', { moduleIds: ['apps.suite'] }), having('Draw', [], ['font'])], [module('Suite')]);
      expect(lineOf(looks(from, leaving(from, 'Notes'), then))).toEqual([['Some settings of Draw are in the save now. Before, they were left out with Notes.', undefined]]);
      const alone = answerOf([having('Notes', ['font']), app('Mail')], [module('Suite')]);
      expect(lineOf(looks(alone, leaving(alone, 'Notes'), answerOf([having('Notes', ['font']), app('Mail'), having('Draw', [], ['font'])], [module('Suite')]))))
        .toEqual([['Settings of Draw are in the save now. Before, they were left out with Notes.', 'Leave them out']]);
    });

    it('leave the file, and the line says that only some of them do', () => {
      const uses = (name: string, ...modules: string[]) => app(name, { moduleIds: modules });
      const modules = [module('Suite'), module('Templates')];
      const from = answerOf([uses('Notes', 'apps.suite', 'apps.templates'), uses('Mail', 'apps.suite')], modules);
      // The settings of one group are only with the left-out app now, and those of the other come in with a new one.
      const then = answerOf([uses('Notes', 'apps.suite', 'apps.templates'), uses('Draw', 'apps.templates')], modules);
      expect(lineOf(looks(from, leaving(from, 'Notes'), then)).map(([text]) => text)).toContain('Notes is left out, so some of its settings are not in the file any more');
    });

    it('name each app once, also when a look between could not read them', () => {
      const now = (more: Parameters<typeof module>[1], ...apps: CapturedApp[]) => answerOf([app('Notes', { moduleIds: ['apps.suite'], settingIdsByModule: more?.reason ? undefined : { 'apps.suite': ['font'] } }), app('Mail'), ...apps], [module('Suite', more)]);
      const from = now({});
      expect(lineOf(looks(from, leaving(from, 'Notes'), now(lost('not_readable')), now({}, having('Draw', [], ['font']))))).toContainEqual(['Settings of Draw are in the save now. Before, they were left out with Notes.', 'Leave them out']);
    });
  });

  it('gives an app and its settings one name, whatever looks they were in', () => {
    const none = { ...here, configModules: [module('Notes'), module('Mail', lost('not_found'))] };
    const away = gone({ discovery: place('failed') });
    const { seen, leftOut } = looks(none, leaving(none, 'Mail'), away);
    const [app] = seen.things.filter((thing) => thing.key.startsWith('app:flatpak'));
    const twice = { ...seen, things: [...seen.things, { ...app, key: 'files:apps.mail', kind: 'files' as const, module: 'apps.mail', rows: [{ ...app.rows[0] }] }] };
    const table = tableOf(twice, new Set([...leftOut, groupOf('apps.mail')]));
    expect(table.away.map((row) => row.name)).toEqual(['Mail']);
    expect(namesOf(table.waiting, labelsOf([...table.rows, ...table.away])).join()).not.toContain('flatpak:');
  });

  it('counts wanted settings that are not here for the person, also when the switch for the others is off', () => {
    const two = answerOf([{ ...mail, moduleIds: ['apps.mail', 'apps.rules'] }], [module('Mail'), module('Rules')]);
    const out = new Set([groupOf('apps.rules')]);
    const now = { ...two, configModules: [module('Rules'), module('Mail', lost('not_found'))] };
    expect(fates(two, out, now)).toEqual({ ...NO_CHANGE, ids: ['apps.rules'], lost: ['Mail apps.mail'] });
    // When nothing is here, the switch shows the last choice, and nothing is "some".
    const { seen, leftOut } = looks(two, out, { ...two, configModules: [module('Mail', lost('not_found')), module('Rules', lost('not_found'))] });
    expect(tableOf(seen, leftOut).rows[0]).toMatchObject({ on: true, settingsOn: true });
  });

  it('saves new settings of an app whose others are left out', () => {
    const more = answerOf([notes, { ...mail, moduleIds: ['apps.mail', 'apps.rules'] }], [module('Notes'), module('Mail'), module('Rules')]);
    expect(fates(here, leaving(here, 'Settings of Mail'), more)).toEqual({ ...NO_CHANGE, ids: ['apps.mail'] });
    expect(fates(here, new Set(), more)).toEqual(NO_CHANGE);
  });

  describe('with a preference that is with another app now', () => {
    const suite = (name: string, more: Partial<CapturedApp> = {}) => app(name, { moduleIds: ['apps.suite'], ...more });
    const has = { settingIdsByModule: { 'apps.suite': ['font'] } };
    const answer = (...apps: CapturedApp[]) => answerOf(apps, [module('Suite')]);

    it('says it when that one is left out', () => {
      const first = answer(suite('Notes', has), suite('Mail'), suite('Draw'));
      expect(fates(first, leaving(first, 'Draw'), answer(suite('Notes'), suite('Mail'), suite('Draw', has)))).toEqual({ ...NO_CHANGE, ids: ['winget:Example.Draw'], out: ['winget:Example.Draw'], turned: ['winget:Example.Draw out some of apps.suite'] });
    });

    it('says it when that one is saved, and the one before was left out', () => {
      const first = answer(suite('Notes', has), suite('Mail'));
      const out = leaving(first, 'Notes');
      expect(fates(first, out, answer(suite('Mail'), suite('Draw', has))).turned).toEqual(['winget:Example.Draw in some of apps.suite from winget:Example.Notes']);
      expect(fates(first, out, answer(suite('Mail', has))).turned).toEqual(['winget:Example.Mail in some of apps.suite from winget:Example.Notes']);
      expect(fates(first, out, answer(suite('Notes', has), suite('Mail', { keepsSettingIds: has.settingIdsByModule }))).turned).toHaveLength(1);
    });
  });

  it('leaves the settings that are not here with their app, and wants them with it', () => {
    const away = gone({ appsIncluded: [notes, { ...mail, moduleIds: [] }].map((one) => ({ moduleIds: ['apps.notes'], ...one })), discovery: place('failed') });
    const { seen, leftOut } = looks(here, leaving(here, 'Mail'), away);
    expect(tableOf(seen, leftOut)).toMatchObject({ waiting: [], lost: [] });
    expect(tableOf(seen, new Set())).toMatchObject({ waiting: [], lost: [{ module: 'apps.mail' }] });
    expect(fates(here, new Set(), away)).toEqual({ ...NO_CHANGE, lost: ['Mail apps.mail'] });
    const wanted = looks(here, new Set(), away);
    expect(tableOf(wanted.seen, leaving(here, 'Mail'))).toMatchObject({ waiting: [], lost: [] });
    // The person says that it is right.
    expect(tableOf(accept(wanted.seen, wanted.leftOut), wanted.leftOut)).toMatchObject({ waiting: [], lost: [] });
  });
});

describe('a thing that the look does not have', () => {
  const failed = gone({ discovery: place('failed') });
  const back = (now: SaveAnswer, file: SaveAnswer, ...names: string[]) => {
    const { seen, leftOut } = looks(here, leaving(here, ...names), now);
    const table = tableOf(seen, leftOut);
    return namesOf(compare(table, seen, file).back, labelsOf([...table.rows, ...table.away]));
  };

  it('is named when the file would hold it, and only then', () => {
    expect(back(failed, here, 'Mail')).toEqual(['Mail']);
    expect(back(gone(), here, 'Mail')).toEqual(['Mail']);
    expect(back(failed, here, 'Settings of Mail')).toEqual(['Settings of Mail']);
    expect(back(failed, { ...here, configModules: [module('Notes'), module('Mail', lost('not_found'))] }, 'Settings of Mail')).toEqual([]);
    expect(back(failed, failed, 'Mail')).toEqual([]);
  });

  it('is named when the file would hold it as two apps', () => {
    const both = app('Mail', { source: 'flatpak', names: ['flatpak:Example.Mail', 'apt:mail', 'apt:mail-tools'] });
    const now = answerOf([notes], [], { discovery: place('failed') });
    const { seen, leftOut } = looks(answerOf([notes, both]), leaving(answerOf([notes, both]), 'Mail'), now);
    const parts = ['mail', 'mail-tools'].map((name) => app('Mail', { source: 'apt', excludeId: `apt:${name}`, names: [`apt:${name}`] }));
    expect(compare(tableOf(seen, leftOut), seen, answerOf([notes, ...parts])).back.map((thing) => thing.row.name)).toEqual(['Mail']);
    expect(compare(tableOf(seen, leftOut), seen, now).back).toEqual([]);
  });

  it('is named when only its settings would be in the file', () => {
    expect(back(failed, answerOf([notes], [module('Notes'), module('Mail')]), 'Mail')).toEqual(['Settings of Mail']);
  });

  it('can be taken back, and every other choice stays', () => {
    const { seen, leftOut } = looks(here, leaving(here, 'Mail', 'Notes', 'Settings of Notes'), failed);
    const taken = forget(tableOf(seen, leftOut));
    expect(tableOf(seen, taken)).toMatchObject({ waiting: [], lost: [{ row: { name: 'Mail' } }, { module: 'apps.mail' }] });
    expect(said(nextLook(seen, taken, here, isSure))).toEqual({ ...NONE, ids: ['winget:Example.Notes', 'apps.notes'] });
  });

  it('is taken back with each group that the line names, also one that an earlier line called gone', () => {
    const suite = { ...mail, moduleIds: ['apps.mail', 'apps.signature'] };
    const first = answerOf([notes, suite], [module('Notes'), module('Mail'), module('Signature')], { discovery: place('succeeded') });
    const later = gone({ discovery: place('failed'), configModules: [module('Notes'), module('Mail', lost('not_found'))] });
    const once = looks(first, new Set([groupOf('apps.mail'), groupOf('apps.signature')]), later);
    const { seen, leftOut } = nextLook(once.seen, once.leftOut, later, isSure);
    const table = tableOf(seen, leftOut);
    expect(namesOf(table.waiting, labelsOf(table.away))).toEqual(['Settings of Mail']);
    expect([...forget(table)]).toEqual([]);
  });

  it('says of its settings that they are in the save now, when only the app was left out', () => {
    const { seen, leftOut } = looks(here, leaving(here, 'Mail'), answerOf([notes], [module('Notes'), module('Mail')], { discovery: place('failed') }));
    const table = tableOf(seen, leftOut);
    expect(table).toMatchObject({ ids: [], turned: [{ isIn: true, isPart: false, rows: [{ kind: 'settings-only' }], from: [{ name: 'Mail' }], modules: ['apps.mail'] }] });
    expect(tableOf(seen, new Set([...leftOut, groupOf('apps.mail')]))).toMatchObject({ ids: ['apps.mail'], turned: [] });
    // They cannot be read yet, so they are not in the save and the line comes later.
    const unread = answerOf([notes], [module('Notes'), module('Mail', lost('not_readable'))], { discovery: place('failed') });
    const kept = looks(here, leaving(here, 'Mail'), unread);
    expect(tableOf(kept.seen, kept.leftOut).turned).toEqual([]);
    const later = nextLook(kept.seen, kept.leftOut, answerOf([notes], [module('Notes'), module('Mail')], { discovery: place('failed') }), isSure);
    expect(tableOf(later.seen, later.leftOut).turned).toHaveLength(1);
  });
});

it('takes a look at many apps in little time', () => {
  const many = Array.from({ length: 420 }, (_, index) => app(`App ${index}`, { id: `Example.App${index}`, moduleIds: [`apps.app-${index}`], settingIdsByModule: { [`apps.app-${index}`]: ['font', 'theme'] } }));
  const answer = answerOf(many, many.map((_, index) => module(`App ${index}`, { id: `apps.app-${index}` })));
  const { seen } = looks(answer, new Set());
  const start = performance.now();
  nextLook(seen, new Set(), answer, isSure);
  // Far above what it takes, so that only a loop inside a loop fails it.
  expect(performance.now() - start).toBeLessThan(500);
});
