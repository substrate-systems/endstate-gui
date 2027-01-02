import { describe, expect, it } from 'vitest';
import type { CaptureWarning } from '@/types';
import { answerOf, app, known, lost, module, written } from '@/test/save-answer';
import { RECORDED } from '@/test/save-engine/recorded';
import type { SavedTo } from './save-known';
import type { SaveAnswer } from './save-model';

const rowOf = (save: ReturnType<typeof known>, name: string) => save.rows.find((row) => row.name === name)!;
/** Settings that two apps use. */
const shared = answerOf([app('Notes', { moduleIds: ['apps.suite'] }), app('Mail', { moduleIds: ['apps.suite'] })], [module('Suite')]);
const names = (some: Array<{ name: string }>) => some.map((entry) => entry.name);

describe('before the save', () => {
  const look = answerOf(
    [app('Notes'), app('Paint'), app('Mail', { settingIdsByModule: { 'apps.mail': ['mail.sort'] } })],
    [module('Notes'), module('Mail', lost('not_found')), module('Taskbar', { id: 'windows-settings.taskbar' }), module('Studio')],
  );

  it('counts what Save would write', () => {
    expect(known(look).counts).toEqual({ apps: 3, withSettings: 2, settingsOnly: 1, windows: 1, desktop: 0, other: 0, leftOut: 0 });
    expect(known(look, 'Notes', 'Settings of Mail', 'Taskbar').counts).toEqual({ apps: 2, withSettings: 0, settingsOnly: 1, windows: 0, desktop: 0, other: 0, leftOut: 2 });
  });

  it.each<[SaveAnswer, string | null]>([
    [answerOf([app('Notes'), app('Mail')], [], { sourceInventoryCounts: { apt: 3 } }), '2 apps'],
    [answerOf([app('Notes')]), '1 app'],
    [answerOf([], [], { sourceInventoryCounts: { apt: 12 } }), '12 apt packages'],
    [answerOf([], [module('Studio'), module('Taskbar', { id: 'windows-settings.taskbar' })]), '1 group of settings and 1 Windows setting'],
    [answerOf([], [module('Studio', lost('not_readable'))]), null],
    [answerOf([], [], { sourceInventoryCounts: { apt: 0 } }), null],
  ])('says in a few words what Save writes', (answer, contents) => {
    expect(known(answer).contents).toBe(contents);
  });

  it.each<[string, SaveAnswer, string[], string, string]>([
    ['apps and tools', answerOf([app('Notes')]), [], '1 app', '1 app and 2 tools'],
    ['tools alone', answerOf([]), [], '2 tools', '2 tools'],
    ['tools, with every app left out', answerOf([app('Notes')]), ['Notes'], '2 tools', '2 tools'],
  ])('joins the count of %s without a gap', (_says, answer, off, contents, inBox) => {
    const additions = ['example-a', 'example-b'].map((name) => ({ kind: 'npm', name }));
    expect(known({ ...answer, additions } as SaveAnswer, ...off)).toMatchObject({ contents, inBox });
  });

  it('has one switch for settings that two apps share', () => {
    const save = (...names: string[]) => known(shared, ...names);
    expect(rowOf(save('Notes'), 'Notes')).toMatchObject({ state: 'out', note: 'Left out', word: 'Saved with Mail' });
    expect(rowOf(save('Notes'), 'Mail')).toMatchObject({ state: 'in', settings: 'in' });
    for (const off of [save('Settings of Notes'), save('Settings of Mail')]) {
      expect([rowOf(off, 'Notes').note, rowOf(off, 'Mail').word, off.counts.withSettings]).toEqual(['Without its settings', 'You left them out, 2 files and folders', 0]);
    }
  });

  it('says on each card with whom it shares the switch', () => {
    const words = (look: SaveAnswer) => known(look).rows.map((row) => row.shared);
    const has = (name: string, ...modules: string[]) => app(name, { moduleIds: modules });
    expect(words(shared)).toEqual(['Shared with Notes: the switch counts for both', 'Shared with Mail: the switch counts for both']);
    expect(words(answerOf([has('Notes', 'apps.suite'), has('Mail', 'apps.suite', 'apps.mail'), has('Paint', 'apps.suite'), has('Clock')], [module('Suite'), module('Mail')])))
      .toEqual([null, 'Some are shared with Notes and Paint: the switch counts for all of them', 'Shared with Mail and Paint: the switch counts for all of them', 'Shared with Notes and Mail: the switch counts for all of them']);
    // Nothing of them is on this computer.
    expect(words(answerOf([has('Notes', 'apps.suite'), has('Mail', 'apps.suite')], [module('Suite', lost('not_found'))]))).toEqual([null, null]);
  });
});

describe('the settings of an app', () => {
  const of = (more: Parameters<typeof module>[1], extra: Parameters<typeof app>[1] = {}) => {
    const save = known(answerOf([app('Notes', extra)], [module('Notes', more)]));
    const { settings, word, note } = rowOf(save, 'Notes');
    return { settings, word, note, missing: names(save.missing), stays: names(save.stays) };
  };

  it.each([
    ['not_readable', 'They are there, but could not be read'],
    ['required_file_missing', 'A file that they need is missing'],
    ['unsafe_location', 'Endstate does not read them where they are, for example because they are a link'],
    ['too_large', 'One of their files is too large for Endstate'],
    ['version_not_supported', 'Endstate does not know this version of the app'],
    ['not_supported', "Endstate can't save this kind yet"],
    ['two_copies', 'Several copies of the app are here, and Endstate could not tell which one uses them'],
    ['build_not_supported', 'Endstate does not know this build of the app, or the way it starts'],
    ['failed', 'Something went wrong with them'],
    ['something_new', 'Not saved. Endstate gave no reason.'],
  ])('are missing for the reason %s, in plain words', (reason, word) => {
    expect(of(lost(reason))).toEqual({ settings: 'missing', word, note: 'Settings missing', missing: ['Notes'], stays: [] });
    expect(of({ reason })).toEqual({ settings: 'part', word: `Saved in part. ${word.replace(/\.$/, '')}.`, note: 'With some settings', missing: ['Notes'], stays: [] });
  });

  it('are missing when the engine says "error" and no reason, and its own words are for the details alone', () => {
    const look = answerOf([app('Notes')], [module('Notes', { ...lost('failed'), reason: undefined })], { configsCaptureErrors: ['open a.db:\n  busy', 'open a.db: busy'] });
    const save = written(look, look);
    expect(save.missing).toEqual([expect.objectContaining({ name: 'Notes', why: 'Something went wrong with them', broke: true })]);
    expect([save.problems, save.notes, save.whole]).toEqual([['open a.db: busy'], [], true]);
    // Not one row says it.
    const other = written(look, answerOf([app('Notes')], [module('Notes')], { configsCaptureErrors: ['x'] }));
    expect([other.missing, other.notes, other.whole]).toEqual([[], [{ text: 'Endstate had a problem with some settings' }], false]);
  });

  it('are named for each app of which the real engine says "error"', () => {
    const failed = RECORDED.flatMap(({ answer }) => (answer?.configModules ?? []).filter(({ status }) => status === 'error').map((one) => ({ answer: answer as unknown as SaveAnswer, id: one.id })));
    expect(failed.length).toBeGreaterThan(0);
    for (const { answer, id } of failed) {
      const save = known(answer);
      const its = save.rows.filter((row) => row.modules.includes(id));
      expect(its.length).toBeGreaterThan(0);
      for (const row of its) expect(save.missing).toContainEqual(expect.objectContaining({ key: row.key, why: expect.stringContaining('They are there, but could not be read') }));
    }
  });

  it.each([
    ['not_found', 'None found on this computer', []],
    ['no_restore', 'Endstate could not put them back', ['Notes']],
    ['account_bound', 'They belong to your account', ['Notes']],
    ['withheld', 'Left out, because they can hold private data', ['Notes']],
  ])('are no failure for the reason %s', (reason, word, stays) => {
    expect(of(lost(reason))).toEqual({ settings: 'none', word, note: '', missing: [], stays });
  });

  it('are in the save when another module saved the same place', () => {
    expect(of(lost('duplicate_settings'))).toEqual({ settings: 'in', word: 'Saved with another app', note: 'With settings', missing: [], stays: [] });
  });

  it('name every reason when there is more than one', () => {
    const more = (id: string, reason: string) => module(id, lost(reason));
    const of = (...modules: ReturnType<typeof module>[]) => known(answerOf([app('Notes', { moduleIds: modules.map((one) => one.id) })], modules));
    const word = (...modules: ReturnType<typeof module>[]) => rowOf(of(...modules), 'Notes').word;
    expect(word(more('One', 'not_readable'), more('Two', 'account_bound'), more('Three', 'not_readable'))).toBe('They are there, but could not be read. They belong to your account.');
    expect(word(module('Notes'), more('One', 'failed'), more('Two', 'too_large'))).toBe('Saved in part. Something went wrong with them. One of their files is too large for Endstate.');
    const save = of(module('Notes'), more('One', 'account_bound'));
    expect(rowOf(save, 'Notes').word).toBe('Saved. A part stays here: They belong to your account.');
    expect([names(save.stays), save.missing]).toEqual([['Notes'], []]);
  });

  it('that are left out and cannot be read now stay left out, and can come back', () => {
    const save = known(answerOf([app('Notes')], [module('Notes', lost('not_readable'))]), 'Settings of Notes');
    expect(rowOf(save, 'Notes')).toMatchObject({ settings: 'out', word: 'You left them out', settingsLeavable: true });
    expect(save.missing).toEqual([]);
  });

  it('are in part when a preference is saved and the files are not', () => {
    expect(of(lost('not_readable'), { settingIdsByModule: { 'apps.notes': ['a'] } })).toMatchObject({ settings: 'part', word: 'Saved in part. They are there, but could not be read.', missing: ['Notes'] });
  });

  it('are saved when a preference is saved and there were no files', () => {
    expect(of(lost('not_found'), { settingIdsByModule: { 'apps.notes': ['a'] } })).toMatchObject({ settings: 'in', word: 'Saved', missing: [] });
  });

  it('are saved with a preference when the answer says nothing of files', () => {
    const save = known(answerOf([app('Draw', { moduleIds: ['apps.draw'], settingIdsByModule: { 'apps.draw': ['a', 'b'] } })]));
    expect(rowOf(save, 'Draw')).toMatchObject({ settings: 'in', word: 'Saved', amount: '2 preferences', note: 'With settings', settingsLeavable: true });
    expect(save.counts.withSettings).toBe(1);
  });

  it('are not known when the answer names them and says nothing of them', () => {
    const save = written(answerOf([app('Notes', { moduleIds: ['apps.notes'] })]), answerOf([app('Notes', { moduleIds: ['apps.notes'] })]));
    expect(rowOf(save, 'Notes')).toMatchObject({ settings: 'none', word: 'Not known' });
    expect(save).toMatchObject({ whole: false, title: 'Saved, but not everything is known', unsure: [{ text: 'Not known if settings of Notes are in the file' }] });
    expect(rowOf(known(answerOf([app('Notes')])), 'Notes').word).toBe('Not in this save');
  });

  it('can be for the person to put back', () => {
    expect(of({ paths: ['a', 'b'], byHand: ['a', 'b'] }).word).toBe('Saved. You put them back by hand.');
    expect(of({ paths: ['a', 'b'], byHand: ['a'] }).word).toBe('Saved. You put a part back by hand.');
    expect(of({ paths: ['a'], byHand: ['a'] }, { settingIdsByModule: { 'apps.notes': ['x'] } }).word).toBe('Saved. You put a part back by hand.');
  });
});

describe('settings without an app', () => {
  it('are named when they could not be saved, also those of the system', () => {
    const save = known(answerOf([app('Notes')], [module('Studio', lost('not_readable')), module('Taskbar', { id: 'windows-settings.taskbar', ...lost('not_readable') }), module('Gone', lost('required_file_missing')), module('Clock face', { id: 'desktop.clock', ...lost('required_file_missing') }), module('Never', lost('not_found'))]));
    expect(names(save.missing)).toEqual(['Clock face', 'Settings of Studio', 'Taskbar']);
    expect(save.missingWords).toBe('with something missing');
    expect(save.counts).toMatchObject({ settingsOnly: 0, windows: 0 });
    expect(rowOf(save, 'Taskbar')).toMatchObject({ state: 'lost', note: 'Not saved', leavable: false });
    expect(names(save.rows)).not.toContain('Settings of Gone');
  });

  it('can come back when they were left out, also when they cannot be read now', () => {
    const save = known(answerOf([app('Notes')], [module('Notes', lost('not_readable')), module('Taskbar', { id: 'windows-settings.taskbar', ...lost('not_readable') })]), 'Taskbar', 'Settings of Notes');
    expect(rowOf(save, 'Taskbar')).toMatchObject({ state: 'out', leavable: true });
    expect(rowOf(save, 'Notes')).toMatchObject({ settings: 'out', settingsLeavable: true });
  });

  it('are named with the codes of the discovery', () => {
    const save = known({
      ...answerOf([]), modulesWithoutApp: [{ id: 'apps.shell', displayName: 'Shell' }],
      discovery: { warnings: [{ code: 'settings_linux_variant_missing', itemId: 'shell' }, { code: 'settings_content_unsupported', itemId: 'poems' }, { code: 'settings_new_code', itemId: 'other' }] },
    });
    expect(save.missing.map((loss) => [loss.name, loss.why])).toEqual([
      ['Settings of other', 'Not saved. Endstate gave no reason.'], ['Settings of poems', "They hold something that Endstate can't save yet"], ['Settings of Shell', "Endstate can't save them on Linux yet"],
    ]);
  });
});

describe('the answer that wrote the file', () => {
  const mail = app('Mail', { settingIdsByModule: { 'apps.mail': ['sort', 'colour'] } });
  const taskbar = module('Taskbar', { id: 'windows-settings.taskbar' });
  const look = answerOf([app('Notes'), mail, app('Paint')], [module('Notes'), module('Mail'), module('Paint'), taskbar, module('Studio')], { sourceInventoryCounts: { apt: 5 } });
  /** The file without the packages is no loss of them. */
  const file = (...of: Parameters<typeof answerOf>) => ({ sourceInventoryCounts: { apt: 5 }, ...answerOf(...of) });
  const WAS = 'They were there when Endstate looked for your apps';

  it('is the whole look when nothing was left out', () => {
    expect(written(look, look)).toMatchObject({ title: 'Saved', whole: true, gone: [], missing: [], leftOut: [], stillIn: [], contents: '3 apps', besides: ['3 with settings', '5 apt packages', '1 system setting', '1 settings only'] });
  });

  it('says that files are gone, also when a preference beside them could not be read', () => {
    const now = file([app('Notes'), mail, app('Paint')], [module('Notes', lost('not_found')), module('Mail'), module('Paint'), taskbar, module('Studio')], { warnings: [{ code: 'setting_unreadable', message: 'The place of a value is locked.', moduleId: 'apps.notes' }] });
    expect(written(look, now)).toMatchObject({ whole: false, gone: [{ name: 'Some settings of Notes', why: `${WAS}. The place of a value is locked.` }] });
    // Files that are there and cannot be read are not gone.
    const unread = file([app('Notes'), mail, app('Paint')], [module('Notes', lost('not_readable')), module('Mail'), module('Paint'), taskbar, module('Studio')]);
    expect(written(look, unread)).toMatchObject({ gone: [{ name: 'Settings of Notes', why: 'They are there, but could not be read' }] });
  });

  it('names what the person left out, with the settings', () => {
    const save = written(look, file([app('Mail'), app('Paint')], [module('Paint'), module('Studio')]), ['Notes', 'Settings of Mail', 'Taskbar']);
    expect(save).toMatchObject({ title: 'Saved', gone: [], leftOut: ['Settings of Mail', 'Notes', 'Taskbar'], contents: '2 apps' });
  });

  it('says which settings of a left-out app are saved with another one', () => {
    const both = answerOf([app('Notes', { moduleIds: ['apps.suite', 'apps.notes'] }), app('Paint', { moduleIds: ['apps.suite'] })], [module('Suite'), module('Notes')]);
    expect(rowOf(known(both, 'Notes'), 'Notes')).toMatchObject({ settings: 'out', note: 'Left out', word: 'A part is saved with Paint' });
    expect(written(both, answerOf([app('Paint', { moduleIds: ['apps.suite'] })], [module('Suite')]), ['Notes'])).toMatchObject({ title: 'Saved', whole: true, gone: [], leftOut: ['Notes'], stillIn: [] });
  });

  it('names an app that was kept and is gone, before it says "Saved" in full', () => {
    const save = written(look, file([app('Paint')], [module('Paint'), module('Studio')]), ['Notes']);
    expect(save.title).toBe('Saved, but not everything');
    expect(names(save.gone)).toEqual(['Mail and its settings', 'Taskbar']);
    expect(rowOf(save, 'Mail')).toMatchObject({ state: 'gone', note: 'Not in the file' });
    expect(save.contents).toBe('1 app');
  });

  it('compares the counts of the packages, and says only that', () => {
    const save = (apt: number) => { const { title, gone, unsure, whole } = written(look, { ...look, sourceInventoryCounts: { apt } }); return { title, gone, whole, unsure: unsure.map((note) => note.text) }; };
    expect(save(3)).toEqual({ title: 'Saved, but not everything is known', gone: [], whole: false, unsure: ['The first look had 5 apt packages, and the file has 3'] });
    expect(save(6)).toEqual({ title: 'Saved', gone: [], whole: true, unsure: [] });
  });

  it('says that preferences went with a left-out app, and calls that no loss', () => {
    const both = answerOf([app('Notes', { moduleIds: ['apps.suite'], settingIdsByModule: { 'apps.suite': ['font'] } }), app('Mail', { moduleIds: ['apps.suite'] })], [module('Suite')]);
    const then = { ...answerOf([app('Mail', { moduleIds: ['apps.suite'] })], [module('Suite')]), warnings: [{ code: 'excluded_preferences_left_out', message: 'x', moduleId: 'apps.suite' }] };
    expect(written(both, then, ['Notes'])).toMatchObject({ gone: [], notes: [{ text: 'Preferences of Notes are not in the file, because they belong to an app that you left out' }] });
  });

  it('names settings that were kept and are gone, with the reason of the second answer', () => {
    const save = written(look, file([app('Mail', { settingIdsByModule: { 'apps.mail': ['sort'] } }), app('Paint')], [module('Mail'), module('Paint', lost('not_readable')), taskbar]), ['Notes']);
    expect(save.gone.map((loss) => [loss.name, loss.why])).toEqual([['Settings of Paint', 'They are there, but could not be read'], ['Settings of Studio', WAS], ['Some settings of Mail', WAS]]);
    expect(save.missing).toEqual([]);
    expect(save.counts.withSettings).toBe(1);
  });

  it('names a group that could not be read beside another group of the app that is gone', () => {
    const suite = answerOf([app('Notes', { moduleIds: ['apps.notes', 'apps.templates'] })], [module('Notes'), module('Templates', lost('not_readable'))]);
    const save = written(suite, answerOf([app('Notes', { moduleIds: ['apps.notes', 'apps.templates'] })], [module('Notes', lost('not_found')), module('Templates', lost('not_readable'))]));
    expect(names(save.gone)).toEqual(['Settings of Notes']);
    expect(save.missing).toMatchObject([{ name: 'Notes', why: 'They are there, but could not be read' }]);
  });

  it('names settings with fewer files than in the look', () => {
    expect(written(look, { ...look, configModules: [module('Notes', { filesCaptured: 1 }), ...look.configModules!.slice(1)] })).toMatchObject({ whole: false, gone: [{ name: 'Some settings of Notes', why: WAS }] });
  });

  it('keeps a loss that the second answer does not speak of', () => {
    const before = answerOf([app('Notes'), app('Paint')], [module('Notes', lost('not_readable')), module('Studio', lost('not_readable'))]);
    expect(names(written(before, answerOf([app('Notes')]), ['Paint']).missing)).toEqual(['Notes', 'Settings of Studio']);
  });

  it('says what the engine saved although it was left out', () => {
    expect(written(look, look, ['Notes']).stillIn).toMatchObject([{ name: 'Notes', why: 'You left it out, and the engine saved it' }]);
    expect(written(look, look, ['Settings of Mail'])).toMatchObject({ whole: false, stillIn: [{ name: 'Settings of Mail', why: 'You left them out, and the engine saved them' }] });
    const save = written(shared, { ...shared, appsIncluded: shared.appsIncluded!.slice(1), warnings: [{ code: 'excluded_settings_kept', message: 'x', moduleId: 'apps.suite' }] }, ['Notes']);
    // The person left out only the app.
    expect(save).toMatchObject({ whole: true, leftOut: ['Notes'], stillIn: [], notes: [{ text: 'The settings of Notes are in the file, because an app in it uses them too' }] });
  });

  it('says of left-out settings when another app saves the same place', () => {
    const same = answerOf([app('Notes'), app('Mail')], [module('Notes'), module('Mail', lost('duplicate_settings'))]);
    expect(rowOf(known(same, 'Settings of Mail'), 'Mail')).toMatchObject({ settings: 'out', note: 'Settings saved with another app', word: 'Saved with another app' });
    expect(written(same, same, ['Settings of Mail'])).toMatchObject({ whole: false, stillIn: [{ name: 'Settings of Mail', why: 'Saved with another app' }] });
  });

  it('names with left-out settings only the apps that keep them in the save', () => {
    const three = answerOf(['Notes', 'Mail', 'Paint'].map((name) => app(name, { moduleIds: ['apps.suite'] })), [module('Suite')]);
    expect(rowOf(known(three, 'Notes', 'Mail'), 'Notes').word).toBe('Saved with Paint');
    const font = answerOf([app('Notes', { moduleIds: ['apps.suite'], settingIdsByModule: { 'apps.suite': ['font'] } }), app('Mail', { moduleIds: ['apps.suite'] }), app('Paint', { moduleIds: ['apps.suite'], keepsSettingIds: { 'apps.suite': ['font'] } })], [module('Suite', { filesCaptured: 0, ...lost('not_found') })]);
    expect(rowOf(known(font, 'Notes'), 'Notes').word).toBe('Saved with Paint');
  });

  it('says that the settings of an app are saved when another app brings their only preference', () => {
    const suite = answerOf([app('Notes', { moduleIds: ['apps.suite'], settingIdsByModule: { 'apps.suite': ['font'] } }), app('Mail', { moduleIds: ['apps.suite'] })], [module('Suite', lost('not_found'))]);
    expect(rowOf(known(suite), 'Mail')).toMatchObject({ settings: 'in', word: 'Saved with Notes' });
    expect(rowOf(known(suite, 'Notes'), 'Mail')).toMatchObject({ settings: 'none', word: 'Left out with Notes' });
    expect(rowOf(written(suite, answerOf([app('Mail', { moduleIds: ['apps.suite'] })], [module('Suite', lost('not_found'))]), ['Notes']), 'Mail')).toMatchObject({ settings: 'none', word: 'Left out with Notes' });
    // Nothing of them is on this computer.
    expect(rowOf(known(answerOf([app('Mail', { moduleIds: ['apps.suite'] })], [module('Suite', lost('not_found'))])), 'Mail').word).toBe('None found on this computer');
  });

  it('counts an app that came in between, and one that now has the other source of its manager', () => {
    const now = { ...look, appsIncluded: [app('Notes', { source: 'msstore', moduleIds: ['apps.notes'] }), ...look.appsIncluded!.slice(1), app('Draw', { moduleIds: [] })] };
    expect(written(look, now)).toMatchObject({ title: 'Saved', gone: [], contents: '4 apps' });
  });

  it('does not take another package for a left-out one of its name, and says which is which', () => {
    const twins = answerOf([app('Notes', { source: 'flatpak' }), app('Notes', { id: 'notes', source: 'nix' })]);
    const save = written(twins, answerOf([]), ['Notes']);
    expect([save.leftOut, names(save.gone)]).toEqual([['Notes from Flatpak'], ['Notes from Nix']]);
  });
});

describe('places that could not be read', () => {
  it('are named from the sources of the discovery, once each', () => {
    const save = known({
      ...answerOf([app('Notes')]), warnings: [{ code: 'capture_source_unavailable', message: 'x', driver: 'flatpak' }],
      discovery: { sources: [{ id: 'flatpak-applications', state: 'failed' }, { id: 'debian-explicit', state: 'failed' }, { id: 'arch-explicit', state: 'not_available' }, { id: 'nix-user-profile', state: 'succeeded' }, { id: 'new-place', state: 'failed' }], warnings: [{ code: 'source_failed', source: 'flatpak-applications' }] },
    });
    expect(save.unreadWords).toBe("Endstate couldn't read Flatpak, apt and one of the places with apps");
    expect(save.notes).toEqual([]);
  });

  it('are named from the warnings on Windows, and keep "Saved" from being said in full', () => {
    const look = answerOf([app('Notes')], [], { warnings: [{ code: 'store_source_unavailable', message: 'x' }, { code: 'winget_source_unavailable', message: 'x' }] });
    expect(written(look, look)).toMatchObject({ unreadWords: "Endstate couldn't read Microsoft Store and Winget", title: 'Saved, but not everything' });
  });

  it('are those of the answer that wrote the file', () => {
    const look = (state: string) => answerOf([app('Notes')], [], { discovery: { sources: [{ id: 'flatpak-applications', state }] } });
    expect(written(look('succeeded'), look('failed')).unreadWords).toBe("Endstate couldn't read Flatpak");
    expect(written(look('failed'), look('succeeded')).unreadWords).toBeNull();
  });

  it('names each unread app and says once why settings are missing on the receipt', () => {
    const before = answerOf([app('Notes'), app('Paint', { id: 'Paint', source: 'flatpak' })], [module('Notes')]);
    const unreadApp: CaptureWarning = { code: 'capture_app_unreadable', driver: 'flatpak', ref: 'Paint', message: 'Could not read Paint.' };
    const file = answerOf([app('Notes')], [module('Notes')], { warnings: [
      { code: 'winget_source_unavailable', driver: 'winget', source: 'winget', message: 'Winget did not answer.' },
      unreadApp, unreadApp,
      { code: 'settings_not_saved', moduleId: 'apps.notes', message: 'Some settings of Notes could not be saved.' },
      { code: 'settings_path_unsafe', moduleId: 'apps.notes', message: 'A settings file is too large.' },
    ] });
    const save = written(before, file);
    expect(save).toMatchObject({ title: 'Saved, but not everything', whole: false });
    expect(save.unreadWords).toBe("Endstate couldn't read Winget");
    expect(save.notes.map(({ text }) => text)).toEqual(['Endstate could not read “Paint”, so it is not in the save']);
    expect(save.gone).toEqual([]);
    expect(save.missing).toMatchObject([{ name: 'Notes', why: 'Saved in part. They are a link, not an ordinary file, or too large for Endstate.' }]);
    expect(written(before, before).unreadWords).toBeNull();
  });
});

describe('a warning', () => {
  const save = (warning: Partial<CaptureWarning>, isDiscovery = false) => {
    const look = answerOf([app('Notes')], [], isDiscovery ? { discovery: { warnings: [{ ...warning, code: warning.code! }] } } : { warnings: [warning as CaptureWarning] });
    return written(look, look);
  };

  it.each([
    ['package_catalog_unavailable', 'its own list of apps'], ['home_manager_registry_unavailable', 'its own list of settings'], ['module_catalog_unavailable', 'its own list of settings'],
    ['settings_catalog_unavailable', 'its own list of settings'], ['ordinary_discovery_failed', 'the lists of apps on this computer'], ['desktop_settings_not_read', 'the settings of your desktop'],
    ['inventory_union_skipped', 'the list of installed programs'], ['host_check_unavailable', 'the list of installed packages'],
  ])('that a list could not be read (%s) is said, wherever it stands', (code, name) => {
    for (const isDiscovery of [false, true]) {
      expect(save({ code, message: 'x' }, isDiscovery)).toMatchObject({ unreadWords: `Endstate couldn't read ${name}`, notes: [], unsure: [], title: 'Saved, but not everything' });
    }
  });

  it('of a source that failed is said by its name, also of a package manager on Windows', () => {
    expect(save({ code: 'source_failed', driver: 'chocolatey', message: 'x' }).unreadWords).toBe("Endstate couldn't read Chocolatey");
    expect(save({ code: 'source_failed', message: 'x' }).unreadWords).toBe("Endstate couldn't read one of the places with apps");
  });

  it('that this version does not know says what the engine says, and "Saved" is then not said in full', () => {
    for (const isDiscovery of [false, true]) {
      expect(save({ code: 'a_code_of_tomorrow', message: 'Three apps have no name.' }, isDiscovery)).toMatchObject({ title: 'Saved, but not everything is known', unsure: [{ text: 'Not known if this save has everything. Three apps have no name.' }], unreadWords: null, notes: [] });
    }
  });

  it.each(['account_bound', 'withheld'])('about settings that stay by rule (%s) does not change the title, and the save has its tick', (reason) => {
    const look = answerOf([app('Notes')], [module('Notes', lost(reason))]);
    const save = written(look, look);
    expect(save.stays).toHaveLength(1);
    expect(save).toMatchObject({ title: 'Saved', whole: true, missing: [], gone: [] });
  });

  it('about settings is said at them, and is no note beside that', () => {
    for (const [code, words] of [
      ['settings_not_saved', 'Not all of them could be saved'], ['setting_unreadable', 'A preference could not be read'],
      ['setting_owner_unavailable', 'Endstate could not tell which copy of the app they belong to'], ['config_secret_scope_conflict', 'A part is left out, because it can hold private data'],
    ]) {
      const look = answerOf([app('Notes')], [module('Notes')], { warnings: [{ code, message: '', moduleId: 'apps.notes' }] });
      expect(written(look, look)).toMatchObject({ missing: [{ name: 'Notes', why: `Saved in part. ${words}.` }], notes: [], unsure: [], unreadWords: null });
    }
    // On Linux the module can have no row of its own.
    const alone: SaveAnswer = { appsIncluded: [app('Notes', { moduleIds: ['apps.notes'] })], configModules: [], modulesWithoutApp: [{ id: 'apps.shell', displayName: 'Shell' }], warnings: [{ code: 'settings_not_saved', message: 'x', moduleId: 'apps.notes' }, { code: 'settings_not_saved', message: 'x', moduleId: 'apps.shell' }] };
    expect(names(known(alone).missing)).toEqual(['Notes', 'Settings of Shell']);
  });

  it('that settings of an earlier save are gone takes the tick away', () => {
    expect(save({ code: 'historical_settings_omitted', message: 'The settings of an earlier Home Manager are not in the save.' })).toMatchObject({ title: 'Saved, but not everything', whole: false, notes: [{ text: expect.stringContaining('Home Manager') }] });
    expect(save({ code: 'earlier_settings_left_out', message: 'x', moduleId: 'apps.notes' })).toMatchObject({ title: 'Saved, but not everything', whole: false, unsure: [] });
    expect(save({ code: 'config_not_carried', message: 'The new save does not have the entry for ./a.conf.' })).toMatchObject({ title: 'Saved, but not everything', whole: false, unsure: [], notes: [{ text: 'The new save does not have the entry for ./a.conf' }] });
    for (const code of ['store_version_unpinned', 'earlier_settings_kept', 'earlier_settings_unchecked', 'earlier_settings_not_found', 'left_out_joined', 'uncertain_match', 'pinned_version_kept', 'pinned_version_dropped']) expect(save({ code, message: 'x' })).toMatchObject({ whole: true, unsure: [] });
  });

  it('about one thing in the save is a note, and the rest stays known', () => {
    expect(save({ code: 'store_version_unpinned', message: 'x' })).toMatchObject({ title: 'Saved', unsure: [], unreadWords: null, notes: [{ text: expect.stringContaining('latest available version') }] });
  });

  it('that a package manager is not on this computer is a note', () => {
    expect(save({ code: 'optional_driver_unavailable', message: 'x', driver: 'chocolatey' })).toMatchObject({ title: 'Saved', whole: true, unreadWords: null, unsure: [], notes: [{ text: 'Chocolatey is not on this computer' }] });
  });
});

describe('a word that every object has', () => {
  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty'])('is an ID, a reason and a warning like any other: %s', (word) => {
    const look = answerOf([app('Notes', { id: word, moduleIds: [`apps.${word}`] })], [module('Notes', { id: `apps.${word}`, ...lost(word) })], { warnings: [{ code: word, message: 'Three apps have no name.' }] });
    for (const save of [known(look), written(look, look)]) {
      expect(names([...save.rows])).toEqual(['Notes']);
      expect(rowOf(save, 'Notes').word).toMatch(/^Not saved\. (?:Three apps have no name|Endstate gave no reason)\.$/);
      expect(save.unsure.map(({ text }) => text)).toEqual(['Not known if this save has everything. Three apps have no name.']);
    }
  });
});

describe('notes', () => {
  const textsOf = (warnings: Array<Partial<CaptureWarning>>, where: 'notes' | 'logins' = 'notes') => known(answerOf([app('Notes')], [module('Notes')], { warnings: warnings as CaptureWarning[] }))[where].map((note) => note.text);

  it('never name an option of the command line', () => {
    expect(textsOf([
      { code: 'excluded_settings_kept', message: 'Add the module id to --exclude.', moduleId: 'apps.notes' },
      { code: 'two_copies_installed', message: 'Paint is here from two sources. Run it again with --pin to keep it.' },
      { code: 'pinned_version_kept', message: 'Use --only next time' },
    ])).toEqual(['The settings of Notes are in the file, because an app in it uses them too', 'Paint is here from two sources', 'The save keeps its version of an app. This computer has another version of it, or has it from another source.']);
  });

  it('say what became of the settings of an earlier save, with the cause that only the engine knows', () => {
    const files = 'token.json, cache/history.db';
    const EARLIER = [
      { code: 'earlier_settings_left_out', message: `The new save does not have ${files}.`, moduleId: 'apps.notes' },
      { code: 'earlier_settings_kept', message: `It keeps ${files}. An update without --only leaves them out.`, moduleId: 'apps.example-mail' },
      { code: 'earlier_settings_unchecked', message: `Nobody checked ${files}.`, moduleId: 'apps.example-mail' },
      { code: 'earlier_settings_unchecked', message: `Nobody checked ${files}.` },
      { code: 'earlier_settings_not_found', message: 'This run got no settings.', moduleId: 'apps.notes' },
      { code: 'pinned_version_kept', message: 'The save keeps version 4.2.' },
    ];
    expect(textsOf(EARLIER)).toEqual([
      'The new save does not have token.json, cache/history.db',
      'Endstate found no settings of Notes on this computer, so the save keeps the earlier ones',
      'The save keeps version 4.2',
    ]);
    // These stand open on the receipt.
    expect(textsOf(EARLIER, 'logins')).toEqual([
      'The save still has earlier settings of Example Mail that Endstate does not save any more, for example because they can hold a login. Save this computer again to leave them out.',
      'Nobody checked token.json, cache/history.db. Look at them before you give the save to anyone.',
      'Nobody checked token.json, cache/history.db. Look at them before you give the save to anyone.',
    ]);
  });

  it('say that two names are one app, whatever the names look like, and never the option', () => {
    expect(textsOf([{ code: 'left_out_joined', message: 'These two are one app: Tool -beta, which the save has, and Tool, which you left out.', terminalHint: 'Add --exclude tool.' }]))
      .toEqual(['These two are one app: Tool -beta, which the save has, and Tool, which you left out. To leave it out, save this computer again without it.']);
  });

  describe('about an app that is like one that the person left out', () => {
    const look = answerOf([app('Notes'), app('Paint', { id: 'Paint, 100%', source: 'uninstall_list', excludeId: 'uninstall_list:Paint%2C 100%25', names: ['uninstall_list:Paint%2C 100%25'] }), app('Mail')], [module('Notes'), module('Paint'), module('Mail')]);
    const after = (apps: string[], ...warnings: CaptureWarning[]) => written(look, { ...answerOf(look.appsIncluded!.filter(({ name }) => apps.includes(name!)), apps.map((name) => module(name))), warnings }, ['Notes']);

    it('say of the same one that it left too, once and as the reason', () => {
      const same = { code: 'excluded_same_app_left_out', source: 'uninstall_list', ref: 'Paint, 100%', message: 'Paint left the save too, because it is the same app as Notes.', terminalHint: 'Leave out --exclude.' };
      const save = after(['Mail'], same);
      expect(save).toMatchObject({ title: 'Saved, but not everything', whole: false, unsure: [], notes: [] });
      expect(save.gone.map(({ name, why }) => [name, why])).toEqual([['Paint and its settings', 'It is the same app as one that you left out']]);
      // The warning names an app that the save has or that nobody saw, so it can only be a note.
      expect(after(['Paint', 'Mail'], same).notes.map(({ text }) => text)).toEqual(['Paint left the save too, because it is the same app as Notes']);
      expect(after(['Mail'], { ...same, ref: undefined }).gone[0].why).toBe('It was there when Endstate looked for your apps');
    });

    it('name the one that stays, and what to do about it', () => {
      const like = { code: 'uncertain_match', source: 'winget', ref: 'Example.Notes', message: 'Notes is left out. This has a similar name and stays in the save: Paint.', terminalHint: 'To leave it out too, add this to --exclude: x' };
      expect(after(['Paint', 'Mail'], like)).toMatchObject({ title: 'Saved', gone: [], unsure: [], notes: [{ text: `${like.message} If you do not want that one either, save this computer again without it.` }] });
      // An update has it without a choice of the person.
      expect(after(['Paint', 'Mail'], { ...like, ref: 'Example.Other', message: 'Other could be Paint, so it is not added.' }).notes[0].text).toBe('Other could be Paint, so it is not added');
    });
  });

  it('keep a hyphen that is no option', () => {
    expect(textsOf([{ code: 'two_copies_installed', message: 'A built-in app - the clock - was skipped.' }])).toEqual(['A built-in app - the clock - was skipped']);
  });

  it('say what the engine says about settings of the system, and on the card of every row', () => {
    const save = known(answerOf([app('Notes')], [module('Notes', { warnings: ['One file is large.'] }), module('Taskbar', { id: 'windows-settings.taskbar', warnings: ['One value was skipped.'] })]));
    expect(save.notes).toMatchObject([{ text: 'Taskbar: One value was skipped.' }]);
    expect(rowOf(save, 'Notes').remarks).toEqual(['One file is large.']);
    expect(rowOf(save, 'Taskbar').remarks).toEqual(['One value was skipped.']);
    const kept = known(answerOf([app('Notes')], [module('Notes', { keptOnly: [{ message: 'The save keeps these files for you alone.', saved: true }] })]));
    expect(rowOf(kept, 'Notes')).toMatchObject({ remarks: [], kept: { modules: ['apps.notes'], note: 'The save keeps these files for you alone.', on: true } });
  });

  it('leave out a value that nobody set, because nothing is lost', () => {
    const look = answerOf([app('Notes')], [module('Notes', { warnings: ['language (Notes) is not set on this PC, so restore leaves it unchanged.', 'One file is large.'] })]);
    expect(written(look, look).notes).toMatchObject([{ text: 'Notes: One file is large.' }]);
  });

  it('of an app that the engine saw and cannot place take the tick away', () => {
    const item = (id: string, more: object = {}) => ({ id: `desktop:${id}`, displayName: id, ...more });
    const look = (...unresolved: ReturnType<typeof item>[]) => { const answer = answerOf([app('Draw')], [], { discovery: { unresolved } }); return written(answer, answer); };
    expect(look(item('Clock')).unsure).toEqual([{ text: 'Not known if this app is in the file: Clock' }]);
    expect(look(item('Clock'), item('Tool')).unsure).toEqual([{ text: 'Not known if these apps are in the file: Clock, Tool' }]);
    // The engine names the package of all that it knows.
    expect(look(item('Part', { package: 'apt:part', inSave: false }))).toMatchObject({ whole: true, unsure: [] });
  });
});

describe('where it is', () => {
  const where = (to: SavedTo) => written(answerOf([app('Notes')]), answerOf([app('Notes')]), [], to).where;

  it('names the folder of each place, and says to copy it off unless it is elsewhere', () => {
    expect(where({ place: 'folder', path: 'C:\\Users\\example\\Documents\\Endstate\\a.endstate', onThisDisk: true })).toBe('In Documents, in the Endstate folder. Copy it off before you wipe this computer');
    expect(where({ place: 'elsewhere', path: 'E:\\Stick\\Old laptop\\a.endstate', onThisDisk: false })).toBe('In E: › Stick › Old laptop');
    expect(where({ place: 'folder', path: '/media/example/STICK/a.endstate', onThisDisk: false })).toBe('In STICK');
    // Where the app does not know it, a needless word costs less than a lost file.
    expect(where({ place: 'folder', path: 'C:\\Box\\a.endstate' })).toBe('In C: › Box. Copy it off before you wipe this computer');
    expect(where({ place: 'folder' })).toBe('Your browser chose the folder');
    expect(where({ place: 'cloud' })).toBe('Sign in to Endstate on any computer and it’s there');
  });
});
