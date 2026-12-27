import { describe, expect, it, vi } from 'vitest';
import { choose, fakeLook, lookAgain } from '@/test/fake-look';
import type { FakeSetup } from '@/test/fake-setup-engine';
import type { ApplyAction, RunScope } from '@/types';
import { EngineEnvelopeError } from './engine-envelope-error';
import type { SetupChoices } from './setup-choices';
import { FILE_CHANGED, covers, lookAt, lookBeforeRun, problemOf, saysOther, setupScreen, type Look, type SetupFile } from './setup-look';
import { scopeArgs } from './setup-scope';

const app = (id: string, rest: Partial<ApplyAction> = {}): ApplyAction => ({ id, name: `Name of ${id}`, ref: `Example.${id}`, driver: 'winget', status: 'to_install', ...rest });
const own = { type: 'copy', target: '/etc/demo', source: './demo' };
const setup: FakeSetup = {
  apps: [app('notes'), app('player'), app('far', { ref: 'example-feed/far', otherSource: 'example-feed' })],
  modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'] }, { id: 'desktop.clock', name: 'Clock', entries: [{ type: 'registry-set', target: 'HKCU\\Demo\\Clock', data: '1' }] }],
  own: [own],
};

describe('covers', () => {
  const all: RunScope = { onlyAppIds: ['notes', 'player'], everyApp: true, selectedModules: [] };
  const part: RunScope = { onlyAppIds: ['player', 'notes'], everyApp: false, selectedModules: ['b', 'a'] };

  it('is true for the lists that the look had, in any order, and for no others', () => {
    expect(covers({ scope: part }, { ...part, onlyAppIds: ['notes', 'player'], selectedModules: ['a', 'b'] })).toBe(true);
    for (const other of [{ ...part, selectedModules: ['a'] }, { ...part, onlyAppIds: ['notes'] }, { ...part, onlyAppIds: undefined }]) expect(covers({ scope: part }, other)).toBe(false);
  });

  it('is true for a run of every app without settings after a look at the whole setup', () => {
    expect(covers({}, all)).toBe(true);
    for (const other of [part, { ...all, everyApp: false }, { ...all, selectedModules: ['a'] }]) expect(covers({}, other)).toBe(false);
  });
});

describe('the screen of a look', () => {
  it('has the same rows for every choice, because every answer has them', () => {
    const whole = fakeLook(setup);
    const choices = choose(whole, { untick: ['notes'], tick: ['far'], restores: true, own: true });
    const [before, after] = [whole, lookAgain(whole, choices, setup)].map((look) => setupScreen(look, choices));
    expect(before.boxes.map(({ ids, ticked }) => [...ids, ticked])).toEqual([['notes', false], ['player', true], ['far', true]]);
    expect(after.boxes.map(({ ids, ticked, rows }) => [...ids, ticked, rows[0].status])).toEqual([['notes', false, 'to_install'], ['player', true, 'to_install'], ['far', true, 'to_install']]);
    expect(after.settings.map(({ id, ticked, why }) => [id, ticked, why])).toEqual([['apps.notes', false, 'Its app is not ticked.'], ['desktop.clock', false, undefined]]);
    expect(after.own).toEqual({ rows: [{ place: '/etc/demo', notes: [] }], count: '1 file', waitFor: [], networkPaths: [], ticked: true });
    expect(after.scope).toEqual({ onlyAppIds: ['player', 'far'], everyApp: false, selectedModules: [], ownWord: '_manifest' });
  });

  it('says of each own row whether the run has it, when the look had the lists of the run', () => {
    const mixed: FakeSetup = { ...setup, own: [own, { type: 'home-manager', source: './home' }] };
    const whole = fakeLook(mixed);
    const choices = choose(whole, { restores: true, own: true });
    const { answer, scope } = lookAgain(whole, choices, mixed);
    const some = { ...answer, restoreEntries: answer.restoreEntries!.map((row) => ({ ...row, selected: row.type === 'copy' })) };
    const notesOf = (look: Parameters<typeof setupScreen>[0], chosen = choices) => setupScreen(look, chosen).own!.rows.map(({ notes }) => notes[0]);
    expect(notesOf({ answer: some, scope })).toEqual(['Not in this run', undefined]);
    // Nobody asked for these rows yet, so nothing is said of a run.
    expect(notesOf({ answer: some })).toEqual(['Setting this part up runs program code that this setup names', undefined]);
    expect(notesOf({ answer: some, scope }, choose(whole, { restores: true, own: false }))[0]).toBe('Setting this part up runs program code that this setup names');
  });

  it('says which part of ticked settings comes, when their app is here and not in the run', () => {
    const file = { type: 'copy', source: 'configs/notes', target: '/home/user/.notes' };
    const notesFor = (module: Partial<NonNullable<FakeSetup['modules']>[number]>, untick = ['notes']) => {
      const tested: FakeSetup = { apps: [app('notes', { status: 'present' }), app('player')], modules: [{ id: 'apps.notes', owners: ['notes'], ...module }] };
      const choices = choose(fakeLook(tested), { untick, restores: true });
      const [{ ticked, note, partly }] = setupScreen(lookAgain(fakeLook(tested), choices, tested), choices).settings;
      return [ticked, note, partly];
    };
    const reason = 'because the app is not in this run';
    // Nothing of it is in the run, so nothing comes.
    expect(notesFor({ settings: [{ id: 'theme' }] })).toEqual([true, 'Not in this run', undefined]);
    expect(notesFor({})).toEqual([true, 'Not in this run', undefined]);
    // The files come without the app, and the rest does not.
    expect(notesFor({ settings: [{ id: 'theme' }], entries: [file] })).toEqual([true, undefined, `Its files come along. Its app preferences do not, ${reason}`]);
    expect(notesFor({ settings: [{ id: 'theme' }], entries: [file] }, [])).toEqual([true, undefined, undefined]);
    expect(notesFor({ entries: [file] })).toEqual([true, undefined, undefined]);
  });

  it('says so also right after a tick, before the engine looked again', () => {
    const file = { type: 'copy', source: 'configs/notes', target: '/home/user/.notes' };
    const tested: FakeSetup = { apps: [app('notes', { status: 'present' }), app('player')], modules: [{ id: 'apps.notes', owners: ['notes'], settings: [{ id: 'theme' }], entries: [file] }, { id: 'apps.radio', owners: ['notes'] }, { id: 'apps.folder', owners: ['notes'], folder: true }] };
    const notesAt = (look: Look, choices: SetupChoices) => ['notes', 'radio', 'folder'].map((id) => setupScreen(look, choices).settings.find((row) => row.id === `apps.${id}`)!).map(({ note, partly }) => note ?? !!partly);
    const whole = fakeLook(tested);
    const out = choose(whole, { untick: ['notes'], restores: true });
    // Only the engine knows that a folder shows the app too. Until it says so, nothing is promised.
    expect(notesAt(whole, out)).toEqual([true, 'Not in this run', 'Not in this run']);
    const looked = lookAgain(whole, out, tested);
    expect(notesAt(looked, out)).toEqual([true, 'Not in this run', false]);
    // Another tick changes the lists, and nothing about these settings.
    expect(notesAt(looked, choose(looked, { from: out, untick: ['player'], restores: true }))).toEqual([true, 'Not in this run', false]);
    expect(notesAt(looked, choose(looked, { from: out, tick: ['notes'], restores: true }))).toEqual([false, false, false]);
  });

  it('promises a full undo only when Undo brings back what the run has', () => {
    const FULL = 'Settings are backed up first, and Undo brings them back.';
    const home: FakeSetup = { ...setup, modules: [{ id: 'apps.notes', owners: ['notes'], home: true }], own: [{ type: 'home-manager', source: './home' }] };
    const whole = fakeLook(home);
    expect(setupScreen(whole, choose(whole, {})).undo).toEqual({ sentence: FULL, rows: [] });
    const withNotes = choose(whole, { restores: true });
    expect(setupScreen(whole, withNotes).undo.sentence).toBe(FULL);
    // Only the answer for these lists says that the files of Notes come with Home Manager.
    expect(setupScreen(lookAgain(whole, withNotes, home), withNotes).undo).toMatchObject({ sentence: expect.stringContaining('Undo does not bring back'), rows: [{ place: 'Home Manager' }] });
    // The own row says it, so no other list repeats it.
    const withOwn = choose(whole, { restores: true, own: true, untick: ['notes'] });
    expect(setupScreen(whole, withOwn).undo).toMatchObject({ sentence: expect.stringContaining('Undo does not bring back'), rows: [] });
  });

  it('shows what the engine warns of, and is quiet about what the person left out', () => {
    const codesOf = (tested: FakeSetup, person: Parameters<typeof choose>[1]) => {
      const whole = fakeLook(tested);
      const choices = choose(whole, person);
      return setupScreen(lookAgain(whole, choices, tested), choices).warnings.map(({ code, moduleId }) => [code, moduleId]);
    };
    const warned = { ...setup, warnings: ['restore_entries_unattributed', 'a_later_code', 'backend_setup_required'].map((code) => ({ code, message: code })) };
    expect(codesOf(warned, { restores: true })).toEqual([['a_later_code', undefined]]);
    expect(codesOf({ ...warned, own: [] }, { restores: true })).toEqual([['restore_entries_unattributed', undefined], ['a_later_code', undefined]]);
    // The engine leaves out what has a ticked box: the person has to know.
    const whole = fakeLook(setup);
    const choices = choose(whole, { restores: true, own: true, settings: { 'desktop.clock': true } });
    const { answer, scope } = lookAgain(whole, choices, setup);
    const warnings = [{ code: 'only_settings_left_out', message: 'Clock stays out.', moduleId: 'desktop.clock' }, { code: 'only_settings_left_out', message: 'Files stay out.' },
      { code: 'only_settings_left_out', message: 'Radio stays out.', moduleId: 'desktop.radio' }];
    expect(setupScreen({ answer: { ...answer, warnings }, scope }, choices).warnings).toEqual(warnings);
    expect(setupScreen({ answer: { ...answer, warnings } }, choose(whole, { restores: true })).warnings).toEqual([warnings[2]]);
    // `plan` said it, and the look with these lists says it again.
    const secrets = { code: 'home_manager_secrets_not_placed', message: 'The secrets do not come.' };
    expect(setupScreen({ answer: { ...answer, cannotCome: [secrets], warnings: [secrets] }, scope }, choices).warnings).toEqual([secrets]);
  });

  it('says of settings that no version of the app here is known for once, at their own row', () => {
    const tested: FakeSetup = { ...setup, own: [{ type: 'config-set', source: './configs/old', claimedModule: 'apps.old', captureId: 'c', configSetId: 's' }] };
    const { answer } = fakeLook(tested);
    const left = { code: 'only_settings_left_out', message: 'The saved settings of apps.old stay out.', moduleId: 'apps.old' };
    for (const person of [{ restores: true }, { restores: false }]) {
      const screen = setupScreen({ answer: { ...answer, warnings: [left] } }, choose({ answer }, person));
      expect(screen.warnings).toEqual([]);
      expect(screen.settings.filter(({ id }) => id === 'apps.old')).toEqual([expect.objectContaining({ ticked: false, displayName: 'Unknown settings', why: 'This version of Endstate does not know them. The setup calls them “apps.old”.' })]);
    }
  });

  it('always shows which settings a run leaves alone because they would do harm', () => {
    const whole = fakeLook(setup);
    const ofApp = (moduleId: string) => ({ code: 'restore_entries_not_selected', message: `This run does not restore these settings of ${moduleId}.`, moduleId });
    const warnings = [...['apps.notes', 'desktop.clock', 'apps.unknown'].map(ofApp), { code: 'restore_entries_not_selected', message: 'This run does not restore the files of the setup.' }];
    expect(whole.answer.restoreEntries?.length).toBeGreaterThan(0);
    for (const person of [{ restores: true }, { restores: true, own: true }, { restores: true, settings: { 'desktop.clock': true } }, { restores: true, untick: ['notes'] }]) {
      const choices = choose(whole, person);
      const { answer, scope } = lookAgain(whole, choices, setup);
      for (const look of [{ answer: { ...answer, warnings }, scope }, { answer: { ...answer, warnings } }]) {
        const shown = setupScreen(look, choices);
        expect(shown.warnings.slice(0, 3)).toEqual(warnings.slice(0, 3));
        expect(warnings.slice(0, 3).map(shown.isNews)).toEqual([true, true, true]);
      }
    }
    // The files of the setup stand there with an empty box, and that says it.
    expect(setupScreen({ answer: { ...whole.answer, warnings } }, choose(whole, { restores: true })).isNews(warnings[3])).toBe(false);
  });
});

describe('the app list of a look', () => {
  /** Each block: the ids with their notes, and `*` on the row with the box. */
  const listOf = (apps: ApplyAction[], rest: Partial<FakeSetup> = {}, change: Partial<SetupFile> = {}) => {
    const look = fakeLook({ apps, ...rest });
    return setupScreen({ answer: { ...look.answer, ...change } }, choose(look, {})).blocks
      .map((block) => block.map(({ row, showsBox, notes }) => [`${row.id}${showsBox ? '*' : ''}`, ...notes]));
  };

  it('says the source of each app that the usual package manager of this computer does not bring', () => {
    const apps = [app('notes'), app('player', { driver: 'chocolatey', ref: 'player' }), app('far', { ref: 'example-feed/far', otherSource: 'example-feed' })];
    expect(listOf(apps)).toEqual([[['notes*', 'Package: Example.notes']], [['player*', 'Package: player', 'Source: Chocolatey']], [['far*', 'Package: example-feed/far', 'Source: example-feed']]]);
    expect(listOf([{ ...apps[1], name: 'player' }])).toEqual([[['player*', 'Source: Chocolatey']]]);
    const nix = [app('tool', { driver: 'nix', ref: 'tool', name: 'tool' }), app('other', { driver: 'brew', ref: 'other', name: 'other' })];
    expect(listOf(nix, {}, { runningOnUnix: true })).toEqual([[['tool*']], [['other*', 'Source: Homebrew']]]);
  });

  it('says the version that the setup asks for, also of an app that failed', () => {
    expect(listOf([app('one', { version: '2.1' }), app('two', { version: '3', status: 'failed' })])).toEqual([[['one*', 'Package: Example.one', 'Version: 2.1']], [['two*', 'Package: Example.two', 'Version: 3']]]);
  });

  it('puts the rows that share a box together, and no box on the settings of an app that is not here', () => {
    const apps = [
      app('notes', { status: 'skipped', reason: 'unsupported_on_linux' }), app('player'), app('notes', { ref: 'example-feed/notes', otherSource: 'example-feed' }),
      { id: 'radio', ref: '', driver: 'manual', status: 'present', standsFor: 'apps.radio' },
    ];
    const list = listOf(apps, { modules: [{ id: 'apps.radio', fails: 'migration_path_missing' }] });
    expect(list.map((block) => block.map(([id]) => id))).toEqual([['notes*', 'notes'], ['player*'], ['radio']]);
    expect(list[0][1]).toContain('Goes with the app above');
    // The settings cannot come back, and their row says why.
    expect(list[2][0]).toHaveLength(2);
  });
});

describe('what a run can do', () => {
  const screenOf = (tested: FakeSetup, person: Parameters<typeof choose>[1] = {}) => {
    const look = fakeLook(tested);
    return setupScreen(look, choose(look, person));
  };

  it('is nothing at all with an id that a list cannot carry, and the screen says so', () => {
    const unclear = { ...setup, apps: [...setup.apps, app('one,two')] };
    expect(screenOf(setup).obstacle).toBeUndefined();
    expect(screenOf(unclear, { untick: ['notes'] }).obstacle).toEqual(expect.any(String));
  });

  it('is nothing with the files of the setup alone, because the engine takes no empty list, and the screen says what to do', () => {
    const alone: FakeSetup = { apps: [app('notes')], own: [{ type: 'copy', source: './demo.conf', target: '/home/user/demo.conf' }] };
    const says = 'Endstate can write the files of a setup only together with an app or with settings. Tick one of them too.';
    expect(screenOf(alone, { untick: ['notes'], restores: true, own: true }).obstacle).toBe(says);
    expect(screenOf(alone, { restores: true, own: true }).obstacle).toBeUndefined();
    expect(screenOf(alone, { untick: ['notes'], restores: true, own: false }).obstacle).toBeUndefined();
    expect(screenOf({ ...alone, apps: [] }, { restores: true, own: true }).obstacle).toBeUndefined();
  });

  it('has the engine\'s word on the settings in it, and on those that cannot come', () => {
    const modules = [...setup.modules!, { id: 'apps.player', owners: ['player'], fails: 'settings_strategy_unavailable' }];
    const captures = (person: Parameters<typeof choose>[1]) => screenOf({ ...setup, modules }, person).resolutions.map(({ moduleId }) => moduleId);
    expect(captures({})).toEqual([]);
    expect(captures({ restores: true })).toEqual(['apps.notes', 'apps.player']);
    expect(captures({ restores: true, untick: ['notes'] })).toEqual(['apps.player']);
  });

  it('keeps the choice of a playback device on offer, because without it these settings cannot come', () => {
    const look = fakeLook({ ...setup, modules: [{ id: 'apps.player', owners: ['player'], settings: [{ id: 'output' }], fails: 'choose_playback_device' }, { id: 'apps.notes', owners: ['notes'], settings: [{ id: 'font' }] }] });
    look.answer.settings![0].playbackDevices = ['hw:1'];
    const shown = (person: Parameters<typeof choose>[1]) => setupScreen(look, choose(look, person)).preferences.map(({ moduleId }) => moduleId);
    expect(shown({})).toEqual(['apps.player']);
    expect(shown({ restores: true })).toEqual(['apps.player', 'apps.notes']);
  });
});

describe('saysOther', () => {
  const whole = fakeLook(setup);
  const choices = choose(whole, { restores: true, own: true, settings: { 'desktop.clock': true } });
  const next = lookAgain(whole, choices, setup);
  const isOther = (now: FakeSetup, chosen = choices) => saysOther(whole, lookAgain(whole, chosen, now), chosen);
  const [notes, player, far] = setup.apps;

  it('is false when the engine only says that it will do what was asked', () => {
    expect(isOther(setup)).toBe(false);
    expect(isOther({ ...setup, apps: [...setup.apps, app('gone', { status: 'skipped', reason: 'unsupported_on_linux' })] })).toBe(false);
  });

  it('is false for what the person left out', () => {
    expect(isOther({ ...setup, apps: [notes, player, { ...far, ref: 'example-feed/further' }] })).toBe(false);
    expect(isOther({ ...setup, own: [{ ...own, target: '/etc/other' }] }, choose(whole, { restores: true }))).toBe(false);
  });

  it.each([
    ['one app less', { apps: [player, far] }], ['one app more', { apps: [...setup.apps, app('chat')] }],
    ['another package', { apps: [{ ...notes, ref: 'Example.other' }, player, far] }], ['another name', { apps: [{ ...notes, name: 'Other' }, player, far] }],
    ['a version', { apps: [{ ...notes, version: '2' }, player, far] }], ['another package manager', { apps: [{ ...notes, driver: 'chocolatey' }, player, far] }],
    ['an app that is here now', { apps: [{ ...notes, status: 'present' }, player, far] }],
    ['an app that cannot come', { apps: [{ ...notes, status: 'skipped', reason: 'unsupported_on_linux' }, player, far] }],
    ['a source that asks for a yes', { apps: [{ ...notes, otherSource: 'example-feed' }, player, far] }],
    ['settings that cannot come', { modules: [{ ...setup.modules![0], fails: 'migration_path_missing' }, setup.modules![1]] }],
    ['settings that are gone', { modules: setup.modules!.slice(0, 1) }], ['another place for the own files', { own: [{ ...own, target: '/etc/other' }] }],
    ['a place on a network', { networkPaths: ['//server/demo'] }], ['a warning', { warnings: [{ code: 'package_advisory', message: 'Look at this.' }] }],
    ['a one-time setup', { warnings: [{ code: 'backend_setup_required', message: 'Setup is needed.' }] }],
  ] as Array<[string, Partial<FakeSetup>]>)('is true for %s', (_, change) => {
    const changed = { ...setup, ...change };
    // The facts of a file come with the whole look at it.
    expect(saysOther(whole, { ...fakeLook(changed, undefined), scope: next.scope }, choices)).toBe(true);
  });
});

describe('the looks for a screen', () => {
  /** Answers like the engine, and remembers the lists. */
  const engine = () => vi.fn((scope?: RunScope) => Promise.resolve(fakeLook(setup, scope).answer));
  const askedOf = (ask: ReturnType<typeof engine>) => ask.mock.calls.map(([scope]) => scope?.selectedModules);
  const whole = fakeLook(setup);

  it('are one without settings, and a second one with the lists of the settings', async () => {
    const [plain, withSettings] = [engine(), engine()];
    await expect(lookAt(choose(whole, {}), plain)).resolves.toEqual(whole);
    const choices = choose(whole, { restores: true });
    const look = await lookAt(choices, withSettings);
    expect([askedOf(plain), askedOf(withSettings)]).toEqual([[undefined], [undefined, ['apps.notes']]]);
    expect(covers(look, setupScreen(look, choices).scope)).toBe(true);
  });

  it('are none again for what a look has already', async () => {
    const ask = engine();
    const everyApp = choose(whole, { tick: ['far'] });
    await expect(lookAt(everyApp, ask, whole)).resolves.toBe(whole);
    const choices = choose(whole, { restores: true });
    await lookAt(choices, ask, await lookAt(choices, ask, whole));
    expect(askedOf(ask)).toEqual([['apps.notes']]);
  });

  it('stop at an answer that says the preview failed', async () => {
    const failed = { ...whole.answer, success: false };
    await expect(lookAt(choose(whole, { restores: true }), () => Promise.resolve(failed))).resolves.toEqual({ answer: failed });
    await expect(lookBeforeRun({ answer: failed }, choose(whole, { restores: true }), engine())).resolves.toMatchObject({ isReady: false });
  });
});

describe('problemOf', () => {
  it('says in the app\'s words that the file changed, and else what the engine says', () => {
    const error = (code: string) => new EngineEnvelopeError({ code, message: 'It stopped.', remediation: 'Look here.' });
    expect(problemOf(error('MANIFEST_CHANGED'), 'Preview failed')).toEqual({ message: FILE_CHANGED });
    expect(problemOf(error('INSTALL_FAILED'), 'Preview failed')).toEqual({ message: 'It stopped.', remediation: 'Look here.' });
    const command = new EngineEnvelopeError({ code: 'INSTALL_FAILED', message: 'It stopped.', remediation: "Run 'endstate apply --confirm' again." });
    expect(problemOf(command, 'Preview failed')).toEqual({ message: 'It stopped.', remediation: undefined });
    expect([problemOf(new Error('No answer.'), 'Preview failed'), problemOf('?', 'Preview failed')]).toEqual([{ message: 'No answer.' }, { message: 'Preview failed' }]);
  });
});

describe('the look before a run', () => {
  const whole = fakeLook(setup);

  it('is none when the screen has the answer for these lists', async () => {
    const ask = vi.fn();
    await expect(lookBeforeRun(whole, choose(whole, { tick: ['far'] }), ask)).resolves.toEqual({ look: whole, isReady: true });
    expect(ask).not.toHaveBeenCalled();
  });

  it('is one, and the run starts when it says nothing new', async () => {
    const choices = choose(whole, { untick: ['player'], restores: true });
    const ask = vi.fn((scope?: RunScope) => Promise.resolve(fakeLook(setup, scope).answer));
    const { look, isReady } = await lookBeforeRun(whole, choices, ask);
    expect([ask.mock.calls.map(([scope]) => scope), isReady]).toEqual([[{ onlyAppIds: ['notes', 'apps.notes'], everyApp: false, selectedModules: ['apps.notes'] }], true]);
    expect(covers(look, setupScreen(look, choices).scope)).toBe(true);
  });

  it('is one also when it says something new, and the second press then runs', async () => {
    const choices = choose(whole, { untick: ['player'] });
    const now: FakeSetup = { ...setup, apps: [{ ...setup.apps[0], status: 'present' }, ...setup.apps.slice(1)] };
    const ask = vi.fn((scope?: RunScope) => Promise.resolve(fakeLook(now, scope).answer));
    const first = await lookBeforeRun(whole, choices, ask);
    const second = await lookBeforeRun(first.look, choices, ask);
    expect([first.isReady, second.isReady, second.look === first.look, ask.mock.calls.length]).toEqual([false, true, true, 1]);
    expect(scopeArgs(setupScreen(second.look, choices).scope, 'apply')).toEqual(['--only', 'notes']);
  });
});
