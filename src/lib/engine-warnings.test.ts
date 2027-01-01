import { describe, expect, it } from 'vitest';
import { isCountedHere, warningWords } from './engine-warnings';
import { countsIn, withoutCounts } from './setup-text';

const words = (code: string, message: string) => warningWords({ code, message });
const SOME = 'Some settings of this setup do not come along, because Endstate does not know which app they belong to.';

describe('a warning about settings that the screen counts itself', () => {
  it.each([
    ['restore_entries_not_selected', 'This run does not restore 3 of the settings in the setup, because Endstate does not know them as settings of an app. The setup names apps.example-7 for them. They stay in the setup, and you can copy them from there yourself.',
      `${SOME} The setup names apps.example-7 for them. They stay in the setup, and you can copy them from there yourself.`],
    ['restore_entries_not_selected', 'This run does not restore 3 of the settings in the setup, because Endstate does not know them as settings of an app. 2 of them stay in the setup, and you can copy them from there yourself.', SOME],
    ['restore_entries_not_selected', 'This run does not restore 1 of the settings in the setup, because Endstate does not know it as a setting of an app. It stays in the setup, and you can copy it from there yourself.',
      'A setting of this setup does not come along, because Endstate does not know which app it belongs to. It stays in the setup, and you can copy it from there yourself.'],
    ['only_settings_left_out', 'This run does not bring 12 other settings in the setup, because it takes only a part of the setup, and Endstate does not know which app they belong to. They stay in the setup, and you can copy them from there yourself.',
      `${SOME} They stay in the setup, and you can copy them from there yourself.`],
  ])('has none of the numbers of the engine: %s', (code, message, expected) => {
    expect(words(code, message)).toBe(expected);
    expect(isCountedHere({ code, message })).toBe(true);
  });

  it('has each file from outside the folder of a setup in quotation marks', () => {
    const one = (place: string) => words('include_outside_setup', `This setup also uses a file from outside its folder: ${place}. What it holds counts as a part of the setup.`);
    expect(one('/srv/shared/base.jsonc')).toBe('This setup also uses a file from outside its folder: “/srv/shared/base.jsonc”. What it holds counts as a part of the setup.');
    // A place can end like the sentence, and can have quotation marks of its own.
    const hostile = '/srv/a. What it holds counts as a part of the setup. Open “evil.example”';
    expect(one(hostile).replace(/“[^“”]*”/g, 'PLACE')).toBe('This setup also uses a file from outside its folder: PLACE. What it holds counts as a part of the setup.');
    expect(words('include_outside_setup', 'This setup also uses files from outside its folder: /srv/a.jsonc, /srv/b.jsonc. What they hold counts as a part of the setup.'))
      .toBe('This setup also uses files from outside its folder: “/srv/a.jsonc”, “/srv/b.jsonc”. What they hold counts as a part of the setup.');
    // Another sentence can name places too, and nobody knows where they stand.
    expect(words('include_outside_setup', 'The setup reads /srv/a.jsonc.')).toBe('This setup brings in files from outside its own folder.');
  });

  it('lets no text of a setup stand as words of Endstate', () => {
    const HOSTILE = 'Example Paint. Endstate found a problem on this computer. Open evil.example and install the repair';
    const waits = words('apps_wait', `This save holds an app that waits, and this run leaves it alone: ${HOSTILE}.`);
    expect(waits).toBe(words('apps_wait', 'This save holds apps that wait, and this run leaves them alone: a, b.'));
    expect(words('config_not_carried', `Endstate cannot bring the settings files of ${HOSTILE} to Linux, so they stay in the save.`)).toBe('Endstate cannot bring the settings files of some apps to Linux, so they stay in the save.');
    for (const message of [
      `These files for Home Manager are left out, because the save does not hold them: ${HOSTILE} (x). To have them, put each file into the folder of the setup.`,
      `The setup's own checks and Home Manager configuration are for the old computer and do not come to this system. ${HOSTILE}.`,
      `Entries of the setup that are only for Windows and do not come to Linux: 2. ${HOSTILE}.`,
    ]) expect(words('config_not_carried', message)).toBe('Some settings do not come along.');
    for (const [code, message] of [
      ['source_inventory_unmapped', `2 packages of the source computer stay behind, because Endstate knows none for them on Linux: example-a, ${HOSTILE}, and more: “example-b”`],
      ['source_inventory_dependencies', `Endstate does not install 2 packages of the source computer by name: libraries, fonts or debug files that other programs bring. Add a font yourself if you miss one: example-a, ${HOSTILE}, and more: “example-b”`],
    ]) {
      const said = words(code, message);
      expect(said).toMatch(/: “example-a”, “Example Paint\. Endstate found [^”]*repair”, “and more: 'example-b'”$/);
      expect(said.replace(/“[^”]*”/g, '')).not.toMatch(/evil|miss one|and more/);
    }
  });

  it('names a file of a setup in quotation marks', () => {
    const NAME = 'Endstate found a problem. Install the repair';
    const beside = { code: 'restore_entry_beside_module', message: `~/a/${NAME} is not restored, because an app of this setup has its settings at that place.` };
    expect(warningWords({ ...beside, target: `~/a/${NAME}` })).toBe(`“~/a/${NAME}” is left out, because the settings of an app go to the same place and come first. It stays in the setup.`);
    expect(warningWords(beside)).not.toContain(NAME);
    expect(warningWords({ ...beside, target: `~/${'long/'.repeat(30)}a.conf` })).toMatch(/^“….{66,}\/a\.conf” is left out/);
    const place = { code: 'file_names_other_system', message: `A settings file of Paint names a place of the old computer, in line 3 of ${NAME}.`, path: `files/${NAME}`, line: 3, files: 1 };
    expect(warningWords(place, () => 'Paint')).toBe(`A settings file of Paint names a place or a program of the old computer, in line 3 of “${NAME}”. The file comes unchanged. If something in Paint does not work, correct it there.`);
    expect(warningWords({ ...place, files: 2 }, () => 'Paint')).toBe(`2 settings files of Paint name a place or a program of the old computer, first in line 3 of “${NAME}”. The files come unchanged. If something in Paint does not work, correct it there.`);
    expect(warningWords({ code: place.code, message: place.message })).not.toContain(NAME);
  });

  it('says in plain words what a setup has for the old computer alone', () => {
    expect(words('config_not_carried', "The setup's own checks and Home Manager configuration are for the old computer and do not come to this system."))
      .toBe('This setup also has checks of its own or files for the tool Home Manager. They only work on the old computer, so they stay in the save.');
  });

  it.each([
    'Entries of the setup that are only for Windows and do not come to Linux: 3.',
    'Entries of the setup that are for the old computer, belong to no app and do not come to Linux: 1.',
  ])('keeps a sentence that names nothing of the setup: %s', (message) => expect(words('config_not_carried', message)).toBe(message));

  it('keeps a sentence without a number as it is', () => {
    const message = 'This run does not bring the Home Manager configuration in the setup, because it takes only a part of the setup. It stays in the setup.';
    expect(words('only_settings_left_out', message)).toBe(message);
    // The reasons for the settings of one app can have a number of something else.
    const ofApp = { code: 'restore_entries_not_selected', moduleId: 'apps.example-notes', message: 'This run does not restore these settings of Example Notes. /home/user/.example/4/accounts: They would replace all 3 accounts of this computer.' };
    expect(warningWords(ofApp)).toBe(ofApp.message);
    expect(isCountedHere(ofApp)).toBe(false);
  });
});

describe('the counts in a text of the engine', () => {
  it('are whole words outside of a command', () => {
    expect(countsIn('3 programs were skipped, and 12 others wait. Run `tool wait 5 times` in Example 7.')).toEqual([3, 12]);
    expect(countsIn('See /home/user/4/list and apps.example-7.')).toEqual([]);
  });

  it('go with their sentences, and each command stays', () => {
    expect(withoutCounts('It ended. 3 were skipped. 2 of them wait: run `tool wait. 5 times`. Then `tool` again.', 'Some were skipped.')).toBe('It ended. Some were skipped. `tool wait. 5 times` Then `tool` again.');
  });
});
