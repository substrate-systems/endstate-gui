import { describe, expect, it } from 'vitest';
import { screen, within } from '@/test/test-utils';
import { alertText, backToTiles, button, card, flip, forgetWaiting, lineButtons, lines, lookAgain, pressLine, receipt, save, tiles } from '@/test/save-page';
import type { Answer, Computer, Listed } from '@/test/save-engine/stand-in';
import { openOn, standIn, type Engine } from '@/test/save-engine/walk';

// What becomes of each thing of the last look: it is here with the same choice, or a line says what became of it.

const NONE = Object.fromEntries(['editor', 'suite', 'notes', 'paint', 'tool', 'studio', 'templates'].map((id) => [`example-${id}`, 'none' as const]));
const flatpak = (...names: string[]): Listed[] => names.map((name) => [`org.example.${name}`, `Example ${name}`]);
const linux = (names: string[], there: string[] = [], more: Partial<Computer> = {}): Computer => ({
  system: 'linux', flatpak: flatpak(...names), apt: [], fails: [], settings: { ...NONE, ...Object.fromEntries(there.map((id) => [`example-${id}`, 'there' as const])) }, ...more,
});
const STUDIO = { apt: ['example-studio'] };
/** A look with nothing unread has no button for it, so the person comes to it through a refused save. */
const next = async () => { if (!button('Look again')) { expect(await save()).toBe(false); expect(alertText()).toMatch(/have changed|here again/); } await lookAgain(); };
/** The button of a line, also of one behind the button with the notes. */
const press = (name: string) => expect(pressLine(new RegExp(`^${name}$`))).toBeDefined();

describe('a wanted thing that is gone at the next look', () => {
  const all = linux(['Mail', 'Notes', 'Suite', 'Paint'], ['notes']);
  const LOST = 'Endstate found Example Notes and its settings before';

  it('save-gone: is named on the board and on the receipt, until the person says that it is right', async () => {
    const walk = await openOn(all, standIn);
    flip('Example Paint');
    walk.change(linux(['Mail', 'Suite']));
    await next();
    expect(lines()).toEqual([`${LOST}. They are no longer on this computer.`, 'You left out Example Paint. It is no longer on this computer.']);
    expect(await save()).toBe(true);
    const before = { 'Example Notes and its settings': 'Endstate found this before, and does not find it now' };
    expect(receipt()).toMatchObject({ title: 'Saved, but not everything', hasTick: false, gone: before, leftOut: [], unknown: [] });

    await backToTiles();
    press('That’s right');
    expect(lines()).toEqual(['You left out Example Paint. It is no longer on this computer.']);
    expect(await save()).toBe(true);
    expect(receipt()).toMatchObject({ title: 'Saved', hasTick: true, gone: {} });
  });

  it('is named again after each look until it is back', async () => {
    const walk = await openOn(linux(['Mail', 'Notes'], ['notes'], { fails: ['apt'] }), standIn);
    walk.change(linux(['Mail'], [], { fails: ['apt'] }));
    await next();
    await next();
    expect(lines()).toContain(`${LOST}, and does not find them now`);
    walk.change(linux(['Mail', 'Notes'], ['notes'], { fails: ['apt'] }));
    await next();
    expect(lines().join()).not.toContain('Example Notes');
    expect(tiles().get('Example Notes')).toMatchObject({ isIn: true, bringsSettings: true });
  });

  it('is named when only its settings are gone', async () => {
    const walk = await openOn(all, standIn);
    flip('Example Paint');
    walk.change(linux(['Mail', 'Notes', 'Suite']));
    await next();
    expect(lines()[0]).toBe('Endstate found settings of Example Notes before. They are no longer on this computer.');
    expect(await save()).toBe(true);
    expect(receipt()).toMatchObject({ hasTick: false, gone: { 'Settings of Example Notes': expect.any(String) } });
  });

  it('is named when nothing at all is left', async () => {
    const walk = await openOn(linux(['Notes', 'Mail'], [], { fails: ['apt'] }), (computer, exclude) => (computer.flatpak!.length > 0 ? standIn(computer, exclude) : { appsIncluded: [], modulesWithoutApp: [] }));
    walk.change(linux([]));
    await next();
    expect(lines()).toEqual(['Endstate found Example Notes and Example Mail before, and does not find them now']);
  });

  it('stands below the title with the first names and a new look, and with all names behind the notes', async () => {
    const names = ['Mail', 'Notes', 'Paint', 'Radio', 'Suite'];
    const walk = await openOn(linux([...names, 'Tool'], [], { fails: ['apt'] }), standIn);
    walk.change(linux(['Tool'], [], { fails: ['apt'] }));
    await next();
    const [lead] = screen.getAllByRole('note');
    expect(lead).toHaveTextContent('Endstate found Example Mail, Example Notes and 3 more before, and does not find them now');
    expect(within(lead).getByRole('button', { name: 'Look again' })).toBeVisible();
    const all = 'Endstate found Example Mail, Example Notes, Example Paint, Example Radio and Example Suite before, and does not find them now';
    expect(lineButtons()).toMatchObject({ [all]: 'That’s right' });
    press('That’s right');
    expect(lines().join()).not.toContain('Example Mail');
  });

  it('is what the person takes back while it is not here', async () => {
    const walk = await openOn(linux(['Notes', 'Suite'], ['notes'], STUDIO), standIn);
    card('Example Notes', 'settings');
    flip('Example Notes');
    walk.change(linux(['Notes'], ['notes'], { ...STUDIO, fails: ['flatpak'] }));
    await next();
    expect(tiles().get('Settings of Example Notes')).toMatchObject({ isIn: false });
    expect(forgetWaiting()).toBe(true);
    // The person switched the settings off by themselves, so they come back with their own switch.
    expect(tiles().get('Settings of Example Notes')).toMatchObject({ isIn: false });
    flip('Settings of Example Notes');
    expect(lines()).toContain('Endstate found Example Notes and Example Suite before, and does not find them now');
    walk.change(linux(['Notes', 'Suite'], ['notes'], STUDIO));
    await next();
    expect(tiles().get('Example Notes')).toMatchObject({ isIn: true, bringsSettings: true });
    expect(lines()).toEqual([]);
  });
});

describe('a left-out app', () => {
  it('stays left out when it is back as two', async () => {
    const windows = (more: Partial<Computer>): Computer => ({ system: 'windows', winget: [['Example.Suite', 'Example Suite']], choco: [], fails: [], settings: { ...NONE, 'example-notes': 'there' }, ...more });
    const one = windows({ winget: [['Example.Suite', 'Example Suite'], ['Example.Notes', 'Example Notes', 'Notes_is1']], list: [['Notes_is1', 'Example Notes'], ['Mail_is1', 'Example Mail']] });
    let isFirst = true;
    // The package manager says that both entries are of its package.
    const engine: Engine = (computer, exclude) => {
      const answer: Answer = standIn(computer, exclude);
      if (isFirst) answer.appsIncluded = answer.appsIncluded.map((app) => (app.excludeId === 'winget:Example.Notes' ? { ...app, names: [...app.names!, 'uninstall_list:Notes2'] } : app));
      isFirst = false;
      return answer;
    };
    const walk = await openOn(one, engine);
    flip('Example Notes');
    walk.change({ ...one, winget: [['Example.Suite', 'Example Suite']], list: [['Notes_is1', 'Example Notes'], ['Notes2', 'Example Notes'], ['Mail_is1', 'Example Mail']] });
    await next();
    const both = ['Example Notes (Notes_is1)', 'Example Notes (Notes2)'];
    for (const name of both) expect(tiles().get(name)).toMatchObject({ isIn: false });
    expect(lines()).toContain('Example Notes is back as Example Notes (Notes_is1) and Example Notes (Notes2). They stay left out.');
    expect(lines().join()).not.toContain('If it comes back');
    expect(await save()).toBe(true);
    expect(receipt().leftOut).toEqual(both);
    expect(walk.file()!.appsIncluded.map((app) => app.name)).toEqual(['Example Suite', 'Example Mail']);
  });
});

describe('settings that two apps share', () => {
  const list = [['Radio_is1', 'Example Radio']] as const;
  const windows = (more: Partial<Computer>, there: string[] = []): Computer => ({
    system: 'windows', winget: [], choco: [['example-paint', 'Example Paint']], list, fails: [], settings: { ...NONE, ...Object.fromEntries(there.map((id) => [`example-${id}`, 'there' as const])) }, ...more,
  });
  const app = (name: string): Listed => [`Example.${name}`, `Example ${name}`];
  /** The list of installed programs cannot be read, so the board has the button "Look again". */
  const unread = { list: [] };
  const editors = { ...unread, winget: [app('Suite'), app('Editor')], choco: [['example-editor', 'Example Editor'] as const] };
  const twoNotes = windows({ ...unread, winget: [app('Suite'), app('Notes')], choco: [['example-notes', 'Example Notes']] }, ['notes']);

  it('are named when they are gone with their saved app, and the other app is left out', async () => {
    const all = windows({ winget: [app('Suite'), app('Calendar'), app('Mail')] }, ['suite']);
    const walk = await openOn(all, standIn);
    flip('Example Calendar');
    flip('Example Paint');
    walk.change(windows({ winget: [app('Calendar'), app('Mail')], choco: [['example-notes', 'Example Notes']] }));
    await next();
    expect(lines()).toEqual(['Endstate found Example Suite and its settings before, and does not find them now', 'You left out Example Paint. It is no longer on this computer.']);
    expect(await save()).toBe(true);
    expect(receipt()).toMatchObject({ hasTick: false, leftOut: ['Example Calendar'], gone: { 'Example Suite and its settings': expect.any(String) } });
  });

  it('are out with the left-out app when only that one has them now', async () => {
    const walk = await openOn(windows(editors, ['editor']), standIn);
    flip('Example Editor from Winget');
    walk.change(windows({ ...editors, fails: ['chocolatey'] }, ['editor']));
    await next();
    expect(lines()).toContain('Example Editor from Winget is left out, so its settings are not in the file any more');
    expect(lines()).toContain('Endstate found Example Editor from Chocolatey before, and does not find it now');
    expect(tiles().get('Example Editor from Winget')).toMatchObject({ isIn: false });
    press('Save it');
    expect(tiles().get('Example Editor from Winget')).toMatchObject({ isIn: true, bringsSettings: true });
    expect(lines().join()).not.toContain('is left out');
  });

  it('stay off over every look, whatever app has them', async () => {
    const walk = await openOn(twoNotes, standIn);
    card('Example Notes from Winget', 'settings');
    expect(card('Example Notes from Chocolatey')).toMatchObject({ settings: false });
    walk.change({ ...twoNotes, fails: ['chocolatey'] });
    await next();
    expect(card('Example Notes from Winget')).toMatchObject({ settings: false });
    walk.change(twoNotes);
    await next();
    for (const name of ['Example Notes from Winget', 'Example Notes from Chocolatey']) expect(card(name)).toMatchObject({ settings: false });
    flip('Example Notes from Chocolatey');
    expect(await save()).toBe(true);
    expect(walk.file()!.configModules!.some((module) => module.id === 'apps.example-notes')).toBe(false);
  });

  it('are off with a new app when the person switched them off before', async () => {
    const suite = windows({ winget: [app('Suite')] }, ['suite']);
    const walk = await openOn(suite, standIn);
    card('Example Suite', 'settings');
    flip('Example Paint');
    walk.change({ ...suite, winget: [app('Suite'), app('Calendar')], choco: [['example-notes', 'Example Notes']] });
    await next();
    expect(card('Example Calendar')).toMatchObject({ app: true, settings: false });
  });

  it('are in the save with a line when a saved app has them now, and not only the left-out one', async () => {
    const calendar = windows({ winget: [app('Notes'), app('Calendar')] }, ['suite']);
    const walk = await openOn(calendar, standIn);
    flip('Example Calendar');
    flip('Example Paint');
    walk.change({ ...calendar, winget: [app('Notes'), app('Calendar'), app('Suite')], choco: [['example-notes', 'Example Notes']] });
    await next();
    expect(lines()).toContain('Settings of Example Suite are in the save now. Before, they were left out with Example Calendar.');
    press('Leave them out');
    expect(card('Example Suite')).toMatchObject({ app: true, settings: false });
    expect(lines().join()).not.toContain('in the save now');
  });
});

it('keeps the choice for settings while the engine does not name them', async () => {
  // Paint has only preferences, and those are named with an app that keeps them.
  const paint = linux(['Paint', 'Suite'], ['paint', 'suite'], { ...STUDIO, fails: ['apt'] });
  const walk = await openOn(paint, standIn);
  card('Example Paint', 'settings');
  walk.change({ ...paint, fails: ['flatpak'] });
  await next();
  walk.change({ ...paint, flatpak: flatpak('Suite') });
  await next();
  walk.change(paint);
  await next();
  expect(card('Example Paint')).toMatchObject({ settings: false });
  expect(card('Example Suite')).toMatchObject({ settings: true });
});

it('keeps the choice for each group of settings when their app is found', async () => {
  const all = linux(['Suite', 'Mail'], ['suite', 'templates'], { apt: ['example-mail'] });
  const walk = await openOn({ ...all, fails: ['flatpak'] }, standIn);
  flip('Settings of Example Suite');
  walk.change(all);
  await next();
  expect(tiles().get('Example Suite')).toMatchObject({ isIn: true, note: 'with some settings' });
  expect(card('Example Suite')).toMatchObject({ settings: 'some', amount: 'Some of them, 1 file or folder' });
  expect(await save()).toBe(true);
  expect(walk.sent[walk.sent.length - 1]).toEqual(['apps.example-suite']);
  expect(receipt()).toMatchObject({ leftOut: ['Some settings of Example Suite'], gone: {}, missing: {}, hasTick: true });

  // The first press brings the rest, the next one leaves all of them out.
  await backToTiles();
  card('Example Suite', 'settings');
  expect(card('Example Suite')).toMatchObject({ settings: true, amount: '3 files and folders, 1 preference' });
  card('Example Suite', 'settings');
  expect(card('Example Suite')).toMatchObject({ settings: false });
});

describe('an app with two entries in the list of installed programs', () => {
  const entries = (name: string): Listed[] => [[`${name}_is1`, `Example ${name} 2`], [`${name}2_is1`, `Example ${name} 3`]];
  const packaged = (name: string): Listed => [`Example.${name}`, `Example ${name}`, `${name}_is1`, `${name}2_is1`];
  const windows = (name: string, isThere: boolean, more: Partial<Computer> = {}): Computer => ({
    system: 'windows', winget: [['Example.Mail', 'Example Mail'], ['Example.Tool', 'Example Tool'], ...(isThere ? [packaged(name)] : [])], choco: [['example-paint', 'Example Paint']],
    list: entries(name), fails: [], settings: NONE, ...more,
  });
  const NOTES = ['Example Notes 2', 'Example Notes 3'];
  /** The list of Chocolatey cannot be read, so the board has the button "Look again". */
  const unread = { fails: ['chocolatey' as const] };

  it.each([['both stay', 2], ['one stays', 1]])('names its preference when the package goes before the save and %s', async (_, stay) => {
    const there = { settings: { ...NONE, 'example-suite': 'there' as const } };
    const walk = await openOn(windows('Suite', true, there), standIn);
    flip('Example Tool');
    walk.change({ ...windows('Suite', false, there), list: entries('Suite').slice(0, stay) });
    expect(await save()).toBe(true);
    expect(receipt()).toMatchObject({ title: 'Saved, but not everything', hasTick: false, gone: { 'Some settings of Example Suite': 'They were there when Endstate looked for your apps' } });
  });

  it.each([['without settings', 'none'], ['with settings', 'there']] as const)('is saved again after the person saved its two parts, %s', async (_, settings) => {
    const more = { ...unread, settings: { ...NONE, 'example-notes': settings } };
    const walk = await openOn(windows('Notes', true, more), standIn);
    flip('Example Notes');
    walk.change(windows('Notes', false, more));
    await next();
    expect(lines().join()).toContain('Example Notes is back as Example Notes 2 and Example Notes 3. They stay left out.');
    press('Save them');
    walk.change(windows('Notes', true, more));
    await next();
    expect(tiles().get('Example Notes')).toMatchObject({ isIn: true });
    expect(lines().join()).not.toContain('left out');
    expect(await save()).toBe(true);
    expect(walk.sent[walk.sent.length - 1]).toEqual([]);
  });

  it('is left out again when the person saved only one of its two parts, and a line says it', async () => {
    const walk = await openOn(windows('Notes', true, unread), standIn);
    flip('Example Notes');
    walk.change(windows('Notes', false, unread));
    await next();
    flip(NOTES[0]);
    walk.change(windows('Notes', true, unread));
    await next();
    expect(tiles().get('Example Notes')).toMatchObject({ isIn: false });
    expect(lines()).toContain('Example Notes is back and stays left out');
    press('Save it');
    walk.change(windows('Notes', false, unread));
    await next();
    for (const name of NOTES) expect(tiles().get(name)).toMatchObject({ isIn: true });
  });

  it('says that it stays left out when it comes back with only the part that was saved', async () => {
    const walk = await openOn(windows('Notes', true, unread), standIn);
    flip('Example Notes');
    walk.change(windows('Notes', false, unread));
    await next();
    flip(NOTES[0]);
    const one = windows('Notes', false, unread);
    walk.change({ ...one, winget: [...one.winget!, ['Example.Notes', 'Example Notes', 'Notes_is1']], list: entries('Notes').slice(0, 1) });
    await next();
    expect(tiles().get('Example Notes')).toMatchObject({ isIn: false });
    expect(lines()).toContain('Example Notes is back and stays left out');
  });

  it('keeps more parts left out that only a later look shows', async () => {
    const two = windows('Notes', false, unread);
    const more: Listed[] = [['Notes3_is1', 'Example Notes 4'], ['Notes4_is1', 'Example Notes 5']];
    const [ref, name, ...ids] = packaged('Notes');
    const walk = await openOn({ ...two, winget: [...two.winget!, [ref, name, ...ids, ...more.map(([id]) => id)]], list: [...two.list!, ...more] }, standIn);
    flip('Example Notes');
    walk.change(two);
    await next();
    walk.change({ ...two, list: [...two.list!, ...more] });
    await next();
    for (const one of [...NOTES, ...more.map(([, words]) => words)]) expect(tiles().get(one)).toMatchObject({ isIn: false });
    expect(lines().join()).toContain('Example Notes is back as Example Notes 4 and Example Notes 5. They stay left out.');
  });

  it('says that settings are gone when an earlier line only said that it is not known', async () => {
    const [there, away] = ['there', 'preferences'].map((value) => ({ ...unread, settings: { ...NONE, 'example-suite': value, 'example-templates': value } as Computer['settings'] }));
    const walk = await openOn(windows('Suite', true, there), standIn);
    card('Example Suite', 'settings');
    walk.change({ ...windows('Suite', false, away), list: entries('Suite').slice(0, 1) });
    await next();
    expect(lines().join()).toContain('Endstate can’t say if they are still on this computer');
    walk.change(windows('Suite', true, away));
    await next();
    expect(lines().join()).toMatch(/You left out settings of Example Suite.*no longer on this computer/);
  });
});
