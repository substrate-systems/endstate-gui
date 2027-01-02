import { describe, expect, it, vi } from 'vitest';
import { countedStays, findSettings, notHere, privateFacts, saveStays, stayingAfter, writeSettings, type ExtractSettings, type ExtractSettingsData, type SettingsProgram } from './settings-folder';

const program = (name: string, rest: Partial<SettingsProgram> = {}): SettingsProgram => ({
  moduleId: `apps.${name.toLowerCase().replace(/ /g, '-')}`, displayName: name, files: 2, values: 0, login: 'nothing_known',
  reasons: [{ reason: 'no_place_on_this_system', message: `${name} has no place for them here.` }], ...rest,
});
const data = (rest: Partial<ExtractSettingsData> = {}): ExtractSettingsData => ({ folder: '/home/user/Settings from desk', programs: [], restorable: [], notWritten: [], warnings: [], ...rest });
const ok = (answer: ExtractSettingsData | object) => ({ success: true as const, envelope: { success: true, data: answer }, stdout: '', stderr: '', exitCode: 0 });
const refused = (code: string, message: string) => ({ success: false as const, error: { kind: 'engine_error', message }, envelope: { success: false, error: { code, message } }, stdout: '', stderr: '', exitCode: 1 });
const engine = (...answers: object[]) => vi.fn(async () => answers.shift()) as unknown as ExtractSettings & ReturnType<typeof vi.fn>;
const OUT = '/home/user/Settings from desk';

describe('findSettings', () => {
  it('only looks', async () => {
    const extract = engine(ok(data({ programs: [program('Note Stack')] })));
    expect(await findSettings(extract, OUT, [])).toMatchObject({ also: [], data: { programs: [{ displayName: 'Note Stack' }] } });
    expect(extract.mock.calls).toEqual([[OUT, [], true]]);
  });

  it('leaves out a name of which the save has nothing, and keeps the others', async () => {
    const extract = engine(
      refused('MANIFEST_VALIDATION_ERROR', 'The save has no settings of: apps.gone'),
      ok(data({ restorable: [{ moduleId: 'apps.mail', displayName: 'Mail' }, { moduleId: 'apps.other', displayName: 'Other' }] })),
      ok(data({ programs: [program('Mail')] })),
    );
    expect(await findSettings(extract, OUT, ['mail', 'apps.gone'])).toMatchObject({ also: ['apps.mail'], data: { programs: [{ displayName: 'Mail' }] } });
    expect(extract.mock.calls.map(([, also]) => also)).toEqual([['mail', 'apps.gone'], [], ['apps.mail']]);
  });

  it('asks once when the save itself is refused', async () => {
    const extract = engine(refused('SAVE_LOCKED', 'This save has a password.'));
    expect((await findSettings(extract, OUT, ['apps.mail'])).failed).toBeTruthy();
    expect(extract).toHaveBeenCalledTimes(1);
  });

  it.each([[{}], [{ ...data(), programs: [{ moduleId: 'apps.a' }] }], [{ ...data(), notWritten: null }]])('refuses an answer that it cannot read: %j', async (answer) => {
    expect((await findSettings(engine(ok(answer)), OUT, [])).failed).toBe('Endstate gave no answer that the app can read.');
  });
});

it('writes with the same names, and says why it could not', async () => {
  const extract = engine(ok(data()), refused('SAVE_OUTPUT_EXISTS', '--out has content'), refused('MANIFEST_VALIDATION_ERROR', '--out is in the save'), refused('MANIFEST_WRITE_FAILED', 'The disk is full.'));
  expect(await writeSettings(extract, OUT, ['apps.mail'])).toEqual({ data: data() });
  expect(extract.mock.calls[0]).toEqual([OUT, ['apps.mail'], false]);
  for (const why of ['Something with the name', `can’t make the folder ${OUT}`, 'The disk is full']) expect((await writeSettings(extract, OUT, [])).failed).toContain(why);
});

const stays = (moduleId: string | undefined, message: string) => ({ moduleId, path: './configs/x', reason: 'no_place_on_this_system', message });
const NAMES = new Map([['apps.win-only', 'Win Only']]);
const AWAY = [{ id: 'apps.mail', why: 'The app could not be installed.' }];

describe('saveStays', () => {
  const facts = { staying: [stays('apps.win-only', 'No place here.'), stays('apps.win-only', 'No place here.'), stays(undefined, 'Not for this system.')], notHere: AWAY };

  it('has the answer of the engine and nothing else, each app once', () => {
    const view = saveStays(facts, NAMES, data({
      programs: [
        program('Win Only'), program('Home thing', { moduleId: '', values: 1 }),
        program('Mail', { reasons: [{ reason: 'waits_for_program', message: 'It comes after the installation.' }, { reason: 'restored', message: 'Endstate also restores this here.' }] }), program('Keys'),
      ],
      restorable: [{ moduleId: 'apps.later', displayName: 'Later' }],
      notWritten: [{ moduleId: 'apps.keys', displayName: 'Keys', path: 'configs/keys/a', reason: 'can_hold_password', message: 'It can hold a password.' }],
    }));
    expect(view.list.map(({ name }) => name)).toEqual(['Keys', 'Mail', 'Win Only', 'Home thing']);
    expect(view.list[0].says).toEqual(['2 files', 'Keys has no place for them here.', 'It can hold a password.']);
    expect(view.list[1].says).toEqual(['2 files', 'The app could not be installed.']);
    expect(countedStays(view)).toEqual({ what: 'settings of 3 apps and a part of this setup', isOne: false });
  });

  it('has what is known before that answer', () => {
    expect(saveStays(facts, NAMES)).toMatchObject({ list: [{ name: 'Mail', says: [AWAY[0].why] }, { name: 'Win Only', says: ['No place here.'] }, {}], own: 1 });
    expect(saveStays({ staying: [{ ...stays('apps.example-7z', 'No.'), displayName: 'Example-7z File Manager' }], notHere: [] }, new Map()).list[0].name).toBe('Example-7z File Manager');
  });
});

it('asks for the settings of a run whose program the engine does not find, and not for those that the person left out', async () => {
  const waits = (name: string) => ({ moduleId: `apps.${name}`, displayName: name, waitsForProgram: true });
  const extract = vi.fn(async (_: string, also: readonly string[]) => ok(data({
    restorable: [...['tried', 'out'].filter((name) => !also.includes(`apps.${name}`)).map(waits), { ...waits('skipped'), leftOut: true }],
    programs: also.map(() => program('Tried', { reasons: [{ reason: 'waits_for_program', message: 'It comes later.' }] })),
  })));
  const found = await findSettings(extract as never, OUT, [], ['apps.tried', 'apps.skipped']);
  expect(found).toMatchObject({ also: ['apps.tried'] });
  expect(extract.mock.calls.map(([, also]) => also)).toEqual([[], ['apps.tried']]);
  expect(saveStays({ staying: [], notHere: [] }, new Map(), 'data' in found ? found.data : undefined).list[0].says).toEqual(['2 files', 'Endstate does not find this app on this computer.']);
});

it('takes the newer word of the run for what it was about', () => {
  const all = [stays('apps.a', 'Old.'), stays('apps.win-only', 'No place here.')];
  expect(stayingAfter(all, ['a', 'c'], [stays('apps.a', 'New.')]).map(({ message }) => message)).toEqual(['No place here.', 'New.']);
  expect(stayingAfter(all, ['a'])).toEqual(all);
});

it('knows an app that is not here by how its row ended, unless one of its apps is here or its settings came', () => {
  const settings = [{ id: 'apps.mail', owners: ['mail'] }, { id: 'apps.both', owners: ['mail', 'notes'] }, { id: 'apps.alone', owners: ['alone'] }, { id: 'apps.out', owners: ['out'] }, { id: 'windows-settings.mouse' }];
  const rows = [{ group: 'failed', ids: ['mail'] }, { group: 'installed', ids: ['notes'] }, { group: 'self', ids: ['alone'] }, { group: 'out', ids: ['out'] }];
  expect(notHere(settings, rows)).toEqual([{ id: 'apps.mail', why: 'The app could not be installed.' }, { id: 'apps.alone', why: 'You have to get this app yourself, and it is not here yet.' }]);
  expect(notHere(settings, rows, (id) => id === 'apps.mail').map(({ id }) => id)).toEqual(['apps.alone']);
});

it('has nothing that the person said no to, and says when the folder would get it', async () => {
  const no = { reason: 'excluded_by_profile', message: 'You chose to skip it.' };
  const found = await findSettings(engine(ok(data({ programs: [program('A'), program('B', { reasons: [no] }), program('C', { reasons: [no, { reason: 'no_place_on_this_system', message: 'No place.' }] })] }))), OUT, []);
  expect(found).toMatchObject({ hasLeftOut: true });
  expect('data' in found && found.data.programs.map(({ displayName }) => displayName)).toEqual(['A', 'C']);
});

it('has the settings of a Windows app whose counterpart the person said no to, with the reason that is not their choice', async () => {
  const reasons = [{ reason: 'no_place_on_this_system', message: 'This app is not on Linux.' }, { reason: 'excluded_by_profile', message: 'You chose to skip it.' }];
  const found = await findSettings(engine(ok(data({ programs: [program('Paint Box', { reasons })], restorable: [{ moduleId: 'apps.no', displayName: 'No', leftOut: true }] }))), OUT, []);
  expect('hasLeftOut' in found).toBe(false);
  const view = saveStays({ staying: [], notHere: [] }, new Map(), 'data' in found ? found.data : undefined);
  expect(view.list).toEqual([{ name: 'Paint Box', says: [expect.stringMatching(/file/), 'This app is not on Linux.'] }]);
  expect(countedStays(view).what).toBe('settings of 1 app');
});

it('never calls a file safe of which the engine knows nothing, or says a word that is new', () => {
  const facts = privateFacts(data({ programs: [program('A', { login: 'login_found' }), program('B', { login: 'can_hold_login' }), program('C'), program('D', { login: 'later_word' })], notWritten: [{ moduleId: '', displayName: 'E', path: 'x', reason: 'can_hold_password', message: '' }] }));
  expect(facts).toEqual({ found: ['A'], possible: ['B'], unknown: ['C', 'D'], passwords: 1 });
});
