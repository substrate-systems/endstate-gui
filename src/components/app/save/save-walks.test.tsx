import { fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { alertText, backToTiles, button, card, flip, lines, lookAgain, offers, receipt, save, tiles } from '@/test/save-page';
import type { Computer, Settings } from '@/test/save-engine/stand-in';
import { openOn } from '@/test/save-engine/walk';

// Each answer in these walks is one of the real engine, for the same computer and the same `--exclude`.

const NOTHING_THERE = Object.fromEntries(['editor', 'suite', 'notes', 'paint', 'tool', 'studio', 'templates'].map((id) => [`example-${id}`, 'none' as Settings]));
const on = (system: Computer['system'], more: Omit<Computer, 'system' | 'settings'>, settings: Record<string, Settings> = {}): Computer => ({ system, ...more, settings: { ...NOTHING_THERE, ...settings } });
const linux = (...rest: [Omit<Computer, 'system' | 'settings'>, Record<string, Settings>?]) => on('linux', ...rest);
const windows = (...rest: [Omit<Computer, 'system' | 'settings'>, Record<string, Settings>?]) => on('windows', ...rest);

const MAIL = ['org.example.Mail', 'Example Mail'] as const;
const SAMPLE_MAIL = ['org.sample.Mail', 'Example Mail'] as const;
const SUITE = ['org.example.Suite', 'Example Suite'] as const;
const EDITOR = ['org.example.Editor', 'Example Editor'] as const;
const STUDIO = ['com.example.studio', 'Example Studio'] as const;
const list = [['Radio_is1', 'Example Radio']] as const;
const wingetMail = ['Example.Mail', 'Example Mail'] as const;
const wingetEditor = ['Example.Editor', 'Example Editor'] as const;
const chocoEditor = ['example-editor', 'Example Editor'] as const;
const chocoPaint = ['example-paint', 'Example Paint'] as const;

const idsIn = (walk: { file: () => { appsIncluded: Array<{ excludeId?: string }> } | undefined }) => walk.file()!.appsIncluded.map((app) => app.excludeId);
const hasSettings = (walk: Awaited<ReturnType<typeof openOn>>, module: string) => {
  const { configModules = [], appsIncluded, modulesWithoutApp } = walk.file()!;
  return configModules.some((one) => one.id === module && one.filesCaptured > 0) || appsIncluded.some((app) => app.settingIdsByModule?.[module]) || modulesWithoutApp.some((one) => one.id === module && !!one.settingIds?.length);
};
const last = <T,>(all: readonly T[]) => all[all.length - 1];

describe('a choice stays with its app', () => {
  it('keeps the app that takes the name of a removed one', async () => {
    const walk = await openOn(linux({ flatpak: [MAIL, SAMPLE_MAIL, SUITE] }));
    expect([...tiles().keys()]).toEqual(['Example Mail (org.example.Mail)', 'Example Mail (org.sample.Mail)', 'Example Suite']);
    flip('Example Mail (org.example.Mail)');
    walk.change(linux({ flatpak: [SAMPLE_MAIL, SUITE] }));
    expect(await save()).toBe(false);
    expect(alertText()).toContain('The apps on this computer have changed');

    await lookAgain();
    expect(tiles().get('Example Mail (org.sample.Mail)')).toMatchObject({ isIn: true });
    expect(lines().join()).toContain('You left out Example Mail (org.example.Mail). It is no longer on this computer.');
    expect(await save()).toBe(true);
    expect(last(walk.sent)).toEqual([]);
    expect(idsIn(walk)).toContain('flatpak:org.sample.Mail');
    expect(receipt()).toMatchObject({ leftOut: [], gone: {}, missing: {}, stillIn: {} });
  });

  it('leaves an app out when its namesake is gone', async () => {
    const walk = await openOn(linux({ flatpak: [MAIL, SAMPLE_MAIL, SUITE], fails: ['apt'] }));
    flip('Example Mail (org.sample.Mail)');
    walk.change(linux({ flatpak: [SAMPLE_MAIL, SUITE] }));
    await lookAgain();
    expect(tiles().get('Example Mail (org.sample.Mail)')).toMatchObject({ isIn: false });
    expect(lines()).toEqual(['Endstate found Example Mail (org.example.Mail) before. It is no longer on this computer.']);
    expect(await save()).toBe(true);
    expect(idsIn(walk)).toEqual(['flatpak:org.example.Suite']);
    expect(receipt().leftOut).toEqual(['Example Mail (org.sample.Mail)']);
  });

  it.each([['Flatpak', 'flatpak'], ['apt', 'apt']] as const)('follows an app of two managers when the list of %s can be read again', async (_, fails) => {
    const both = { flatpak: [STUDIO, SUITE], apt: ['example-studio', 'example-tool'] };
    const walk = await openOn(linux({ ...both, fails: [fails] }, { 'example-studio': 'there' }));
    flip('example-studio');
    walk.change(linux(both, { 'example-studio': 'there' }));
    await lookAgain();
    expect(tiles().get('example-studio')).toMatchObject({ isIn: false });
    expect(await save()).toBe(true);
    expect(walk.file()!.appsIncluded.map((app) => app.name)).toEqual(['Example Suite']);
    expect(hasSettings(walk, 'apps.example-studio')).toBe(false);
  });

  it('never sends an app that the look does not show, and writes nothing when it is back', async () => {
    const all = { flatpak: [EDITOR], apt: ['example-studio'] };
    const there = { 'example-editor': 'there', 'example-studio': 'there' } as const;
    const walk = await openOn(linux({ ...all, fails: ['apt'] }, there));
    flip('Example Editor');
    walk.change(linux({ ...all, fails: ['flatpak'] }, there));
    await lookAgain();
    expect(lines().join()).toContain('You left out Example Editor. Endstate can’t say if it is still on this computer. If it comes back, it stays left out.');
    // Its settings stand on their own now, and the person left out only the app.
    expect(tiles().get('Settings of Example Editor')).toMatchObject({ isIn: true });
    expect(lines()).toContain('Settings of Example Editor are in the save now. Before, they were left out with Example Editor.');
    fireEvent.click(button('Leave them out')!);
    expect(tiles().get('Settings of Example Editor')).toMatchObject({ isIn: false });
    expect(await save()).toBe(true);
    expect(last(walk.sent)).toEqual(['apps.example-editor']);
    expect(hasSettings(walk, 'apps.example-editor')).toBe(false);

    const before = walk.file();
    walk.change(linux(all, there));
    await backToTiles();
    expect(await save()).toBe(false);
    expect(last(walk.sent)).toEqual(['apps.example-editor']);
    expect(alertText()).toContain('Example Editor is here again, and you left it out');
    expect(walk.file()).toBe(before);
  });
});

describe('what is left out is not in the file', () => {
  it('says on the card what is left out, and never that it is saved', async () => {
    await openOn(linux({ flatpak: [EDITOR, SUITE], apt: ['example-editor'] }, { 'example-editor': 'there' }));
    flip('Example Editor');
    const { facts, app } = card('Example Editor');
    expect(app).toBe(false);
    expect(Object.values(facts).join()).not.toMatch(/saved/i);
    expect(facts.Settings).toMatch(/^Left out/);
  });

  it('leaves out the settings of an app that a distribution package has too', async () => {
    const walk = await openOn(linux({ flatpak: [EDITOR, SUITE], apt: ['example-editor'] }, { 'example-editor': 'there' }));
    flip('Example Editor');
    expect(tiles().get('Example Editor')?.note).toBe('left out');
    expect(await save()).toBe(true);
    expect(hasSettings(walk, 'apps.example-editor')).toBe(false);
    expect(receipt()).toMatchObject({ leftOut: ['Example Editor'], stillIn: {}, gone: {}, missing: {} });
  });

  it('says that a preference leaves with the app that keeps it', async () => {
    const walk = await openOn(windows({ winget: [wingetEditor, wingetMail], choco: [chocoEditor], list }, { 'example-editor': 'there' }));
    flip('Example Editor from Winget');
    expect(tiles().get('Example Editor from Winget')?.note).toBe('left out');
    expect(card('Example Editor from Winget').facts.Settings).toBe('A part is saved with Example Editor from Chocolatey');
    expect(await save()).toBe(true);
    // The file of settings stays with the copy from Chocolatey. The two preferences do not.
    expect(hasSettings(walk, 'apps.example-editor')).toBe(true);
    expect(walk.file()!.appsIncluded.some((app) => app.settingIdsByModule)).toBe(false);
    expect(receipt()).toMatchObject({
      leftOut: ['Example Editor from Winget'], hasTick: true, stillIn: {},
      notes: ['The settings of Example Editor from Winget are in the file, because an app in it uses them too', 'Preferences of Example Editor from Winget are not in the file, because they belong to an app that you left out'],
    });
  });

  it('says that a preference stays with another app that keeps it', async () => {
    const walk = await openOn(windows({ winget: [['Example.Paint', 'Example Paint'], wingetMail], choco: [chocoPaint], list }, { 'example-paint': 'there' }));
    expect(tiles().get('Example Paint from Chocolatey')).toMatchObject({ bringsSettings: true });
    flip('Example Paint from Winget');
    expect(tiles().get('Example Paint from Winget')?.note).toBe('left out');
    expect(card('Example Paint from Winget').facts.Settings).toBe('Saved with Example Paint from Chocolatey');
    expect(await save()).toBe(true);
    expect(hasSettings(walk, 'apps.example-paint')).toBe(true);
    expect(receipt()).toMatchObject({ gone: {}, missing: {}, leftOut: ['Example Paint from Winget'] });
  });

  // The engine has no line for the files of such a module. Its warning tells what the file does not have.
  it('knows that the only preference left with its app, when Endstate knows the other copy by its name alone', async () => {
    const walk = await openOn(windows({ winget: [['Example.Browser', 'Example Browser'], wingetMail], choco: [['example-browser', 'Example Browser']], list }, { 'example-browser': 'there' }));
    // Each card has the one switch, also the card of the app that brings nothing itself.
    const its = { app: true, settings: true, facts: { Settings: 'Saved with Example Browser from Winget' }, shared: 'Shared with Example Browser from Winget: the switch counts for both' };
    expect(card('Example Browser from Chocolatey', 'settings')).toMatchObject(its);
    expect(card('Example Browser from Winget')).toMatchObject({ settings: false });
    expect(card('Example Browser from Chocolatey', 'settings')).toMatchObject({ settings: false });
    expect(card('Example Browser from Chocolatey')).toMatchObject(its);
    flip('Example Browser from Winget');
    // Now it switches nothing.
    expect(card('Example Browser from Chocolatey')).toMatchObject({ settings: undefined, facts: { Settings: 'Left out with Example Browser from Winget' } });
    expect(await save()).toBe(true);
    expect(last(walk.sent)).toEqual(['winget:Example.Browser']);
    expect(hasSettings(walk, 'apps.example-browser')).toBe(false);
    const said = receipt();
    expect(said).toMatchObject({ title: 'Saved', hasTick: true, leftOut: ['Example Browser from Winget'], gone: {}, missing: {}, stillIn: {} });
    expect(said.notes).toEqual(['Preferences of Example Browser from Winget are not in the file, because they belong to an app that you left out']);
  });
});

describe('settings that cannot be read at the look, and can at the save', () => {
  const at = (editor: Settings) => windows({ winget: [wingetEditor, wingetMail], choco: [chocoPaint], list }, { 'example-editor': editor });

  it('leaves them out with their app', async () => {
    const walk = await openOn(at('unreadable'));
    flip('Example Editor');
    walk.change(at('there'));
    expect(await save()).toBe(true);
    expect(hasSettings(walk, 'apps.example-editor')).toBe(false);
    expect(receipt()).toMatchObject({ leftOut: ['Example Editor'], gone: {}, missing: {}, stillIn: {} });
  });

  it('says that they are in the file when the person wants them', async () => {
    const walk = await openOn(at('unreadable'));
    expect(tiles().get('Example Editor')).toMatchObject({ isIn: true, bringsSettings: false });
    walk.change(at('there'));
    flip('Example Mail');
    expect(await save()).toBe(true);
    expect(hasSettings(walk, 'apps.example-editor')).toBe(true);
    expect(receipt()).toMatchObject({ leftOut: ['Example Mail'], gone: {}, missing: {}, hasTick: true });
  });
});

it('has nothing to offer when everything is left out', async () => {
  await openOn(linux({ flatpak: [EDITOR], apt: ['example-studio'] }, { 'example-editor': 'there', 'example-studio': 'there' }));
  for (const name of tiles().keys()) flip(name);
  expect(offers()).toBeNull();
  expect(button('Save')?.disabled).toBe(true);
});
