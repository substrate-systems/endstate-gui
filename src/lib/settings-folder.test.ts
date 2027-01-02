import { describe, expect, it, vi } from 'vitest';
import { findSettings, privateFacts, saveStays, staysAfterRun, staysBefore, writeSettings, type ExtractSettings, type ExtractSettingsData, type SettingsProgram } from './settings-folder';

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
const row = (id: string, rest: object = {}) => ({ id, works: true, preferences: [], ...rest });
const NAMES = new Map([['apps.win-only', 'Win Only']]);

describe('saveStays', () => {
  it('names each app once, also one that the engine knows only in its newer answer', () => {
    const facts = staysBefore([stays('apps.win-only', 'No place here.'), stays('apps.win-only', 'No place here.'), stays(undefined, 'Not for this system.')], [row('win-only'), row('apps.mail'), row('apps.lost', { works: false, why: 'Not saved.' })]);
    expect(saveStays(facts, NAMES)).toMatchObject({ list: [{ name: 'Lost', says: ['Not saved.'] }, { name: 'Win Only', says: ['No place here.'] }, {}], own: 1, later: [] });
    const found = data({
      programs: [program('Win Only'), program('Home thing', { moduleId: '', values: 1 }), program('Mail', { reasons: [{ reason: 'target_not_detected', message: 'Mail is not here.' }] })],
      notWritten: [{ moduleId: 'apps.keys', displayName: 'Keys', path: 'configs/keys/a', reason: 'can_hold_password', message: 'It can hold a password.' }],
    });
    const view = saveStays(facts, NAMES, found);
    expect(view.list.map(({ name }) => name)).toEqual(['Home thing', 'Keys', 'Lost', 'Win Only']);
    expect(view.list[0].says[0]).toBe('2 files and 1 single setting');
    // The setup can still bring these, so they do not stay.
    expect(view.later).toEqual(['Mail']);
  });

  it('after a run has what the person left out, and the newer word of the run', () => {
    const facts = staysAfterRun([stays('apps.a', 'Old.'), stays('apps.win-only', 'No place here.')], [row('apps.a'), row('apps.b'), row('apps.c')], ['a', 'c'], [stays('apps.a', 'New.')]);
    expect(saveStays(facts, NAMES).list).toEqual([{ name: 'A', says: ['New.'] }, { name: 'B', says: [expect.stringContaining('left them out')] }, { name: 'Win Only', says: ['No place here.'] }]);
  });
});

it('never calls a file safe of which the engine knows nothing, or says a word that is new', () => {
  const facts = privateFacts(data({ programs: [program('A', { login: 'login_found' }), program('B', { login: 'can_hold_login' }), program('C'), program('D', { login: 'later_word' })], notWritten: [{ moduleId: '', displayName: 'E', path: 'x', reason: 'can_hold_password', message: '' }] }));
  expect(facts).toEqual({ found: ['A'], possible: ['B'], unknown: ['C', 'D'], passwords: 1 });
});
