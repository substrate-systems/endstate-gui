import { describe, expect, it } from 'vitest';
import { choose, fakeLook, lookAgain } from '@/test/fake-look';
import type { FakeModule, FakeSetup } from '@/test/fake-setup-engine';
import { setupScreen } from '@/lib/setup-look';
import { NO_CHOICES, type SetupChoices, waitsForSetup } from '@/lib/setup-choices';
import { entriesOf, waitsForYes } from '@/lib/join-apps';
import type { ApplyAction, CommandWarning, DestinationChoices } from '@/types';
import { appRows, matchOf, setupIn } from './app-rows';
import { askingRows, countRows, LEAVE_OUT, placeOf, TAKE_BACK } from './rows';

type Mapping = NonNullable<ApplyAction['mapping']>;
const app = (id: string, more: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', name: id[0].toUpperCase() + id.slice(1), status: 'to_install', ...more });
const elsewhere = (id: string, mapping: Partial<Mapping>, more: Partial<ApplyAction> = {}): ApplyAction => {
  const reason = mapping.reason ?? 'unsupported_on_linux';
  return app(id, { ref: null, driver: 'catalog', status: 'skipped', reason, mapping: { sourceId: `winget:Example.${id}`, class: 'unsupported', reason, ...mapping }, ...more });
};
const suggestion = (id: string, more: object = {}) => ({ id, name: `The ${id}`, note: `All about ${id}.`, ...more });

const rowsOf = (setup: FakeSetup, choices: SetupChoices = NO_CHOICES, matches: DestinationChoices | undefined = {}, look = fakeLook(setup)) => {
  const screen = setupScreen(look, choices);
  return appRows({ screen, setup: setupIn(screen.backendSetup), answer: look.answer, matches, system: 'Linux', restores: choices.restores });
};
const one = (row: ApplyAction, matches?: DestinationChoices, warnings?: CommandWarning[]) => rowsOf({ apps: [row], warnings }, NO_CHOICES, matches ?? {})[0];

describe('the group of an app', () => {
  const setupWarning = (code: string): CommandWarning[] => [{ code, message: 'Nix is not here yet.' }];
  it.each<[string, ApplyAction, string, CommandWarning[]?]>([
    ['comes in this run', app('notes'), 'ready'],
    ['is here', app('notes', { status: 'present' }), 'here'],
    ['has another source', app('notes', { otherSource: 'https://packages.example/notes' }), 'look'],
    ['has its place on a network', app('notes', { status: 'skipped', reason: 'network_path_not_checked', driver: 'manual', ref: null, manual: { verifyPath: '\\\\server\\tools\\notes.exe' } }), 'look'],
    ['waits for the one-time setup', app('notes', { driver: 'nix', status: 'skipped', reason: 'backend_unavailable' }), 'ready', setupWarning('backend_setup_required')],
    ['waits for a setup that only the person can do', app('notes', { driver: 'nix', status: 'skipped', reason: 'backend_unavailable' }), 'setup', setupWarning('backend_setup_manual')],
    ['has replacements', elsewhere('notes', { outcome: 'stand_in', suggestions: [suggestion('desk')] }), 'replace'],
    ['runs only in part', elsewhere('notes', { outcome: 'partial', class: 'lossy', reason: 'consent_required' }), 'replace'],
    ['is not open source', elsewhere('notes', { reason: 'unfree_consent_required', requiresUnfree: true, class: 'exact' }), 'licence'],
    ['comes from its maker', elsewhere('notes', { outcome: 'elsewhere' }), 'self'],
    ['comes from its maker, and has replacements', elsewhere('notes', { outcome: 'elsewhere', suggestions: [suggestion('desk')] }), 'self'],
    ['is left to the person', app('notes', { status: 'skipped', reason: 'manual_required', driver: 'manual', ref: null }), 'self'],
    ['needs an approval that Endstate cannot give', elsewhere('notes', { reason: 'native_preview_required', outcome: 'same_app' }), 'self'],
    ['is not needed here', elsewhere('notes', { outcome: 'not_needed' }), 'behind'],
    ['has nothing like it here', elsewhere('notes', { outcome: 'no_match' }), 'behind'],
    ['has only a note', elsewhere('notes', { note: 'It is a part of the desktop.' }), 'behind'],
    ['comes with another app that nobody names', elsewhere('notes', { reason: 'duplicate_package' }), 'behind'],
    ['could not be looked at', app('notes', { status: 'failed', reason: 'install_failed', message: 'The package manager is busy.' }), 'unchecked'],
    ['was looked at by nobody', elsewhere('notes', { outcome: 'unknown' }), 'unknown'],
    ['has a reason that this app does not know', elsewhere('notes', { reason: 'a_later_reason' }), 'unknown'],
    ['has an outcome that this app does not know', elsewhere('notes', { reason: 'a_later_reason', outcome: 'a_later_outcome' }), 'unknown'],
  ])('that %s', (_, row, group, warnings) => {
    expect(one(row, {}, warnings).group).toBe(group);
  });

  it('says why the replacement that the person chose cannot come, and keeps the question open', () => {
    const native = { ref: 'desk', package: 'desk', distribution: 'fedora', architecture: 'x86_64', status: 'missing', transport: 'dnf5' };
    const row = elsewhere('notes', { reason: 'native_missing', outcome: 'stand_in', alternative: 'desk', native, suggestions: [suggestion('desk'), suggestion('box')] });
    expect(one(row, { 'winget:Example.notes': { alternative: 'desk' } })).toMatchObject({
      group: 'unknown', home: 'replace', note: 'No matching package in the configured repositories.', choice: { chosen: 'other:desk', options: [{}, {}] },
    });
  });

  it('shows the picture of a replacement, and that of the app itself for a part of it', () => {
    const [own, other] = ['data:image/png;base64,iVBORw0KGgo=', 'data:image/png;base64,iVBORw0KGgoA'];
    const row = one({ ...elsewhere('notes', { reason: 'consent_required', suggestions: [suggestion('desk', { icon: other }), suggestion('shelf')] }), icon: own } as ApplyAction);
    expect(row.choice?.options.map(({ id, icon }) => [id, icon])).toEqual([[expect.any(String), own], [expect.stringContaining('desk'), other], [expect.stringContaining('shelf'), undefined]]);
  });

  it('says once that an app waits for the one-time setup, and keeps what else is said of it', () => {
    const waits = app('notes', { driver: 'nix', status: 'skipped', reason: 'backend_unavailable' });
    const [row] = rowsOf({ apps: [waits, app('desk')], warnings: setupWarning('backend_setup_required') });
    expect(row.word).toBe('Needs the one-time setup first');
    expect(row.note).toBeUndefined();
    // Without that word the reason stays on the row.
    expect(one({ ...waits, thisApp: true } as ApplyAction, {}, setupWarning('backend_setup_required')).note).toContain('Needs the one-time setup');
  });

  it('is "left out" after the person took the tick away, and "ready" after a yes to an unusual source', () => {
    const setup = { apps: [app('notes'), app('paint', { otherSource: 'https://packages.example/paint' })] };
    const choices = choose(fakeLook(setup), { tick: ['paint'], untick: ['notes'] });
    expect(rowsOf(setup, choices)).toMatchObject([{ group: 'out', home: 'ready', ticked: false }, { group: 'ready', home: 'look', ticked: true }]);
  });

  it('is never "ready" for a yes to a place on a network, because no run installs that app', () => {
    const setup = { apps: [app('disk', { status: 'skipped', reason: 'network_path_not_checked', driver: 'manual', ref: null, manual: { verifyPath: '//server/disk' } })] };
    expect(rowsOf(setup)).toMatchObject([{ group: 'look', ticked: false, looksFor: true }]);
    expect(rowsOf(setup, choose(fakeLook(setup), { tick: ['disk'] }))).toMatchObject([{ group: 'self', home: 'look', ticked: true, looksFor: true }]);
  });

  it('says once that nobody could look at an app, with the words of the package manager in the details, and lets the person leave it out', () => {
    const setup = { apps: [app('notes', { status: 'failed', reason: 'install_failed', message: 'The package manager is busy.' }), app('mail', { status: 'failed' })] };
    expect(rowsOf(setup)).toMatchObject([{ group: 'unchecked', ticked: true, word: undefined, lines: expect.arrayContaining([{ label: 'Message', text: 'The package manager is busy.' }]) }, { group: 'unchecked', word: undefined }]);
    expect(rowsOf({ apps: [app('notes', { status: 'failed', reason: 'file_conflict' })] })[0].word).toBe('Another app already provides one of its files');
    expect(rowsOf(setup, choose(fakeLook(setup), { untick: ['notes'] }))[0]).toMatchObject({ group: 'out', ticked: false });
  });

  it('never asks for what this engine takes no choice for', () => {
    const [row] = appRows({ ...((look) => ({ screen: setupScreen(look, NO_CHOICES), answer: look.answer }))(fakeLook({ apps: [elsewhere('notes', { suggestions: [suggestion('desk')] })] })), setup: 'none', system: 'Linux', restores: false });
    expect(row).toMatchObject({ choice: undefined, group: 'behind' });
  });
});

describe('what a person can choose', () => {
  it('is each option with what the engine says of it, and none is chosen', () => {
    const facts = { what: 'Image editor', lose: 'Your brushes.', need: 'A graphics card.', do: 'Import them.', risk: 'Old files can look different.' };
    const row = one(elsewhere('paint', { outcome: 'stand_in', suggestions: [suggestion('desk', { facts, installed: true }), suggestion('box')] }));
    expect(row.choice).toEqual({
      title: 'It doesn’t run on Linux by itself', chosen: null,
      options: [
        { id: 'other:desk', name: 'The desk', note: 'All about desk.', what: 'Image editor', lose: 'Your brushes.', need: 'A graphics card.', todo: 'Import them.', risk: 'Old files can look different.', here: true },
        { id: 'other:box', name: 'The box', note: 'All about box.' },
      ],
    });
    expect(row.ticked).toBeUndefined();
  });

  it('says that an offer is the same app, also under another name, and never that the app does not run here', () => {
    const titleOf = (...suggestions: ReturnType<typeof suggestion>[]) => one(elsewhere('paint', { reason: 'no_package_identity', outcome: 'same_app', suggestions })).choice?.title;
    expect(titleOf(suggestion('paint', { name: 'Paint', sameApp: true }))).toBe('It’s the same app');
    expect(titleOf(suggestion('paint-tools', { sameApp: true }))).toBe('It’s the same app');
    // One of the options is another app.
    expect(titleOf(suggestion('paint', { sameApp: true }), suggestion('desk'))).toBe('It doesn’t run on Linux by itself');
  });

  it('asks whether it is the app when only its name fits, with the reason of the engine', () => {
    const why = 'The save has an app with this name, but does not show that it is this one: another app can have the same name. Endstate installs it only when you choose it.';
    const note = `Is this the app that you had? ${why}`;
    const paint = suggestion('paint', { sameApp: true, note, facts: { what: 'Image editor' } });
    const row = one(elsewhere('paint', { reason: 'no_package_identity', outcome: 'same_app', note, suggestions: [paint] }));
    expect(row.choice).toMatchObject({ title: 'Is this the app that you had?', options: [{ doubt: why, byName: true, what: 'Image editor' }] });
    expect(row.choice!.options[0].note).toBeUndefined();
    expect(one(elsewhere('paint', { reason: 'no_package_identity', outcome: 'same_app', suggestions: [paint, suggestion('desk')] })).choice?.title).toBe('Is one of these the app that you had?');
  });

  it('gives the reason of the engine for an app of which the save has only the settings', () => {
    const note = 'The save does not show that this app was installed: settings stay when somebody removes an app. Endstate installs it only when you choose it.';
    const row = one(elsewhere('paint', { reason: 'no_package_identity', outcome: 'same_app', note, suggestions: [suggestion('paint', { sameApp: true, note })] }));
    expect(row.choice).toMatchObject({ title: 'It’s the same app', options: [{ doubt: note }] });
    expect(row.choice!.options[0].byName).toBeUndefined();
  });

  it('says that only a part runs, with the whole note', () => {
    const row = one(elsewhere('zip', { outcome: 'partial', reason: 'consent_required', note: 'Only the commands.', facts: { lose: 'The window.' } }));
    expect(row.choice).toMatchObject({ title: 'Only part of it runs on Linux', options: [{ part: true, name: 'Zip', lose: 'The window.', note: 'Only the commands.' }] });
  });

  it('stands after the choice, and the app keeps its place in the list', () => {
    const matches = { 'winget:Example.paint': { alternative: 'desk' } };
    const row = one(app('paint', { mapping: { sourceId: 'winget:Example.paint', class: 'alternative', outcome: 'stand_in', suggestions: [suggestion('desk')] } }), matches);
    expect(row).toMatchObject({ group: 'ready', home: 'replace', choice: { chosen: 'other:desk' }, ticked: undefined });
    expect(placeOf(row)).toBe('replace');
  });

  it('has a way back to the app itself, which no option names while another choice stands', () => {
    const matches = (choice: object) => ({ 'winget:Example.paint': choice }) as DestinationChoices;
    const instead = app('paint', { mapping: { sourceId: 'winget:Example.paint', class: 'lossy', suggestions: [suggestion('desk')] } });
    expect(one(instead, matches({ alternative: 'desk' })).choice).toMatchObject({ canTakeBack: true, options: [{ id: 'other:desk' }] });
    expect(one(elsewhere('paint', { reason: 'excluded_by_profile', suggestions: [suggestion('desk')] }), matches({ skip: true })).choice).toMatchObject({ canTakeBack: true, chosen: LEAVE_OUT });
    expect(matchOf(TAKE_BACK, { alternative: 'desk' })).toBeNull();
    // With the app itself among the options, picking it is the way back.
    expect(one(instead, matches({ allowLossy: true })).choice).not.toHaveProperty('canTakeBack');
    expect(one(elsewhere('paint', { suggestions: [suggestion('desk')] })).choice).not.toHaveProperty('canTakeBack');
  });

  it('asks again when the saved choice is not there any more', () => {
    const row = one(elsewhere('paint', { reason: 'alternative_not_available', suggestions: [suggestion('box')] }), { 'winget:Example.paint': { alternative: 'desk' } });
    expect(row).toMatchObject({ group: 'replace', choice: { chosen: null, title: 'What you chose before is not there any more' } });
  });

  it('can be taken back for an app that was left out', () => {
    const row = one(elsewhere('paint', { reason: 'excluded_by_profile' }), { 'winget:Example.paint': { skip: true } });
    expect(row).toMatchObject({ group: 'out', choice: { chosen: LEAVE_OUT } });
    expect(matchOf(row.choice!.options[0].id, { skip: true })).toBeNull();
  });

  it('keeps the yes to a part and the yes to a licence beside each other', () => {
    const licence = one(elsewhere('zip', { reason: 'unfree_consent_required', requiresUnfree: true }), { 'winget:Example.zip': { allowLossy: true } });
    expect(licence.group).toBe('licence');
    expect(matchOf(licence.choice!.options[0].id, { allowLossy: true })).toEqual({ allowUnfree: true, allowLossy: true });
    const part = one(elsewhere('zip', { reason: 'consent_required' }));
    expect(matchOf(part.choice!.options[0].id, { allowUnfree: true })).toEqual({ allowLossy: true, allowUnfree: true });
    expect(matchOf('other:desk', undefined)).toEqual({ alternative: 'desk' });
    expect(matchOf(LEAVE_OUT, undefined)).toEqual({ skip: true });
  });
});

describe('two apps with one package', () => {
  const carried = (more: Partial<Mapping> = {}) => elsewhere('sketch', { reason: 'duplicate_package', carriedBy: 'paint', class: 'lossy', suggestions: [suggestion('paint'), suggestion('desk')], ...more });
  const setup: FakeSetup = { apps: [carried(), app('paint')], modules: [{ id: 'apps.sketch', name: 'Sketch', owners: ['sketch'] }] };

  it('are one app with one tick, named by both', () => {
    const rows = rowsOf(setup);
    expect(rows).toMatchObject([{ key: 'paint', name: 'Paint', group: 'ready', ticked: true, also: [{ key: 'sketch', name: 'Sketch' }] }]);
    expect(rows[0].lines).toContainEqual({ label: 'Comes with it', text: '“Sketch”' });
    expect(rows[0].note).toBeUndefined();
    // The settings of both belong to the one app.
    expect(rows[0].settings).toBe('Can come along');
  });

  it('come together or not at all', () => {
    const scope = (choices: SetupChoices) => setupScreen(fakeLook(setup), choices).scope.onlyAppIds;
    expect(scope(NO_CHOICES)?.sort()).toEqual(['paint', 'sketch']);
    const without = choose(fakeLook(setup), { untick: ['paint'] });
    expect(scope(without)).toEqual([]);
    expect(rowsOf(setup, without)).toMatchObject([{ group: 'out', ticked: false }]);
  });

  it('keep the choice that the person made for the second one, so that they can take it back', () => {
    const [row] = rowsOf(setup, NO_CHOICES, { 'winget:Example.sketch': { alternative: 'paint' } });
    expect(row.also).toMatchObject([{ name: 'Sketch', sourceId: 'winget:Example.sketch', choice: { chosen: 'other:paint', canTakeBack: true } }]);
    // It stands among the answered questions. Without a choice of the person nothing is asked.
    expect(askingRows([row]).map(({ key }) => key)).toEqual(['sketch']);
    expect(askingRows(rowsOf(setup))).toEqual([]);
  });
});

describe('what stands beside an app', () => {
  it('is its package, version and source in full, and the source is marked', () => {
    const row = one(app('notes', { ref: 'https://packages.example/a/very/long/address/of/a/package', driver: 'nix', otherSource: 'https://packages.example', version: '4.2' }));
    expect(row.lines).toEqual([
      { label: 'Package', text: 'https://packages.example/a/very/long/address/of/a/package' }, { label: 'Source', text: 'https://packages.example', notable: true },
    ]);
    expect(one(app('notes', { ref: 'Notes', version: '4.2' })).lines).toEqual([{ label: 'Version', text: '4.2' }]);
  });

  it('is the place on a network', () => {
    const row = one(app('notes', { status: 'skipped', reason: 'network_path_not_checked', driver: 'manual', ref: null, manual: { verifyPath: '\\\\server\\tools\\notes.exe' } }));
    expect(row.lines).toEqual([{ label: 'The run looks at this place on a network', text: '\\\\server\\tools\\notes.exe', notable: true }]);
  });

  it('is what the person does, and the page when it is a safe address', () => {
    const manual = (launch: string) => one(app('scan', { status: 'skipped', reason: 'manual_required', driver: 'manual', ref: null, manual: { verifyPath: 'C:\\scan.exe', instructions: 'Run the installer.', launch } }));
    expect(manual('https://scan.example/get')).toMatchObject({ note: expect.stringContaining('Run the installer.'), link: 'https://scan.example/get' });
    expect(manual('file:///C:/scan.exe').link).toBeUndefined();
  });

  it('is what the package manager of the system would do', () => {
    const native = { ref: 'dnf:notes', package: 'notes', distribution: 'fedora', release: '45', architecture: 'x86_64', status: 'planned', transport: 'dnf', simulation: 'complete', simulationGroup: 'dnf:notes', replaces: ['old-notes'], effects: [{ action: 'install', packageId: 'notes-lib' }], restarts: ['desktop'] };
    expect(one(app('notes', { driver: 'dnf', mapping: { class: 'exact', native } })).lines).toEqual(expect.arrayContaining([
      { label: 'System package', text: 'notes · fedora · 45 · x86_64' }, { label: 'Installer', text: 'dnf' }, { label: 'Conflicts with', text: 'old-notes' },
      { label: 'Changes', text: 'install notes-lib' }, { label: 'Restart needed', text: 'desktop' },
    ]));
  });

  it('is the app that has the box, for a row that shares it', () => {
    const rows = rowsOf({ apps: [app('notes'), app('notes', { ref: 'Example.Other', name: 'Other notes' })] });
    expect(rows.map(({ key, ticked, note }) => [key, ticked, note])).toEqual([['notes', true, undefined], ['notes 2', undefined, 'Goes with “Notes”']]);
  });

  it('is what happens to its settings', () => {
    const setup: FakeSetup = { apps: [app('notes', { id: 'notes' }), app('mail')], modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'] }, { id: 'apps.mail', name: 'Mail', owners: ['mail'], fails: 'incompatible_version' }] };
    expect(rowsOf(setup).map(({ settings }) => settings)).toEqual(['Can come along', 'The engine says incompatible_version.']);
    expect(rowsOf(setup, choose(fakeLook(setup), { restores: true }))[0].settings).toBe('Come along in this run');
  });

  it('says that a part of its settings stays, when one of its two modules does not come', () => {
    const setup: FakeSetup = { apps: [app('notes', { id: 'notes' })], modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'] }, { id: 'apps.notes-sync', name: 'Notes Sync', owners: ['notes'], fails: 'incompatible_version' }] };
    expect(rowsOf(setup, choose(fakeLook(setup), { restores: true }))[0].settings).toBe('Some of them come along, and the others stay in the save');
  });

  it.each<[string, Partial<FakeModule>, string]>([
    ['is open', { open: true }, 'Close the app first. Then they come along.'],
    // Closing it helps nobody when the computer does not say what runs.
    ['cannot be seen', { fails: 'process_observation_failed' }, 'Endstate could not check whether the app is open. Restart the computer and leave the app closed, then try again.'],
  ])('is what a person has to do first for its settings, when the app %s', (_, more, says) => {
    const setup: FakeSetup = { apps: [app('notes', { id: 'notes' })], modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'], ...more }] };
    const choices = choose(fakeLook(setup), { restores: true });
    expect(rowsOf(setup, choices, {}, lookAgain(fakeLook(setup), choices, setup))[0].settings).toBe(says);
  });

  it.each<[string, FakeModule['versions'], string]>([
    ['nothing waits', { saved: ['5.1'], here: ['5.1'] }, 'Come along in this run'],
    ['all of them wait for the first start', { saved: ['5.1'], here: [] }, 'Start the app once, then set up again'],
    ['a part of them waits for it', { saved: ['5.1', '4.2'], here: ['4.2'], installed: '6.0.3' }, 'Some of them come along. For the others, start the app once, then set up again.'],
  ])('is what a person has to do first for its settings, when %s', (_, versions, says) => {
    const setup: FakeSetup = { apps: [app('notes', { id: 'notes' })], modules: [{ id: 'apps.notes', name: 'Notes', owners: ['notes'], versions }] };
    const choices = choose(fakeLook(setup), { restores: true });
    expect(rowsOf(setup, choices, {}, lookAgain(fakeLook(setup), choices, setup))[0].settings).toBe(says);
  });
});

describe('any setup', () => {
  // A small generator with a seed, so that a failure comes back.
  const random = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const make = (seed: number): { setup: FakeSetup; choices: SetupChoices } => {
    const next = random(seed);
    const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)];
    const kinds: Array<(id: string) => ApplyAction> = [
      (id) => app(id), (id) => app(id, { status: 'present' }), (id) => app(id, { otherSource: 'https://packages.example' }),
      (id) => app(id, { status: 'present', otherSource: 'https://packages.example' }), (id) => app(id, { source: 'msstore' }),
      (id) => app(id, { status: 'skipped', reason: 'network_path_not_checked', driver: 'manual', ref: null, manual: { verifyPath: '//server/x' } }),
      (id) => app(id, { status: 'skipped', reason: 'backend_unavailable', driver: 'nix' }), (id) => app(id, { status: 'failed', reason: 'install_failed' }),
      (id) => elsewhere(id, { outcome: pick(['stand_in', 'partial', 'elsewhere', 'not_needed', 'no_match', 'unknown', 'later']), suggestions: pick([undefined, [suggestion('desk')]]) }),
      (id) => elsewhere(id, { reason: pick(['consent_required', 'unfree_consent_required', 'excluded_by_profile', 'duplicate_package', 'later']), requiresUnfree: pick([true, false]) }),
      (id) => app(id, { ref: null, standsFor: 'apps.mail', status: 'skipped', reason: 'no_package_identity' }),
    ];
    const apps = Array.from({ length: Math.floor(next() * 9) }, (_, index) => pick(kinds)(`app${next() < 0.15 ? 0 : index}`));
    const setup = { apps, warnings: next() < 0.3 ? [{ code: 'backend_setup_required', message: 'Nix is not here yet.' }] : [] };
    const boxes = setupScreen(fakeLook(setup), NO_CHOICES).boxes;
    const ids = (chance: number) => boxes.filter(() => next() < chance).map((box) => [...box.ids][0]);
    return { setup, choices: choose(fakeLook(setup), { tick: ids(0.4), untick: ids(0.2) }) };
  };

  it('has each app once, and counts as ready exactly what the run installs', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const { setup, choices } = make(seed);
      const look = fakeLook(setup);
      const screen = setupScreen(look, choices);
      const rows = appRows({ screen, setup: setupIn(screen.backendSetup), answer: look.answer, matches: {}, system: 'Linux', restores: false });
      const lines = screen.blocks.flat().filter(({ row }) => !row.standsFor);
      expect(rows, `seed ${seed}`).toHaveLength(lines.length);
      expect(new Set(rows.map(({ key }) => key)).size, `seed ${seed}`).toBe(rows.length);
      expect(Object.values(countRows(rows)).reduce((sum, count) => sum + count, 0), `seed ${seed}`).toBe(rows.length);
      rows.forEach((row, index) => {
        const { row: action, box, notes } = lines[index];
        const comes = !!box?.ticked && entriesOf(action).some((entry) => entry.status === 'to_install' || entry.reason === 'not_checked' || (entry.reason === 'backend_unavailable' && setup.warnings!.length > 0)) && action.status !== 'present';
        expect([row.key, row.group === 'ready'], `seed ${seed}`).toEqual([row.key, comes]);
        // What the look could not find out is no result, and the person can still leave it out.
        if (action.status === 'failed' && box?.ticked && !comes) expect([row.key, row.group, row.ticked], `seed ${seed}`).toEqual([row.key, 'unchecked', lines[index].showsBox || undefined]);
        // An app that the run could still install comes, or has a tick that says so. The person can take it away.
        const canCome = entriesOf(action).some((entry) => ['to_install', 'failed'].includes(entry.status) || waitsForYes(entry) || waitsForSetup(entry));
        if (box?.ticked && lines[index].showsBox && canCome && !row.choice) expect([row.key, row.group === 'ready' || row.ticked === true], `seed ${seed}`).toEqual([row.key, true]);
        if (row.ticked !== undefined) expect([row.key, row.ticked], `seed ${seed}`).toEqual([row.key, box!.ticked]);
        // What waits for a yes never looks like an app that comes, stays behind or was left out.
        if (box && !box.ticked && action.status !== 'present' && entriesOf(action).some(waitsForYes)) expect(row.group, `seed ${seed} ${row.key}`).toBe('look');
        // Every fact that the shared functions put beside an app is on the row.
        const said = [...row.lines.map(({ label, text }) => `${label}: ${text}`), ...(row.note?.split('\n') ?? []), row.word, row.word?.replace(/ first$/, '')];
        for (const text of notes) if (!/^(Goes with)/.test(text) && !row.choice) expect(said, `seed ${seed}`).toContain(text);
      });
    }
  });
});
