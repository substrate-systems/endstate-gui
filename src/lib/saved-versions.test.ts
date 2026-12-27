import { describe, expect, it } from 'vitest';
import { choose, fakeLook } from '@/test/fake-look';
import { folderOf, versionOf, type FakeSetup, type FakeVersions } from '@/test/fake-setup-engine';
import { saysOther, setupScreen, type Look } from './setup-look';
import type { ConfigResolution } from '@/types';
import { NO_CHOICES, type SetupChoices } from './setup-choices';
import { pickVersion } from './setup-settings';
import { runScope, scopeArgs } from './setup-scope';

const NOTES = 'apps.notes';
const setupOf = (saved: string[], here: string[], more: Partial<FakeVersions> = {}): FakeSetup => ({
  apps: [{ id: 'notes', ref: 'Example.Notes', name: 'Notes', driver: 'winget', status: 'to_install' }],
  modules: [{ id: NOTES, name: 'Notes', owners: ['notes'], versions: { saved, here, ...more } }],
});
const on = (look: Look, from: SetupChoices = NO_CHOICES) => choose(look, { restores: true, from });
/** The look that the app shows for these choices. */
const seen = (setup: FakeSetup, choices: SetupChoices): Look => fakeLook(setup, runScope(fakeLook(setup).answer, choices));
const rowOf = (look: Look, choices: SetupChoices) => setupScreen(look, choices).settings.find(({ id }) => id === NOTES)!;
const asks = (look: Look, choices: SetupChoices) => (rowOf(look, choices).asked ?? []).map(({ ask, options, chosen }) => [ask, options.map(({ label }) => label), options.find(({ id }) => id === chosen)?.label]);

/** Opens the settings of this setup, and picks options by their label, one after the other. */
function person(setup: FakeSetup) {
  let choices = on(fakeLook(setup));
  let look = seen(setup, choices);
  return {
    get row() { return rowOf(look, choices); },
    get asks() { return asks(look, choices); },
    get args() { return scopeArgs(runScope(look.answer, choices), 'apply').filter((word, at, all) => word === '--restore-target' || all[at - 1] === '--restore-target'); },
    get look() { return look; },
    get choices() { return choices; },
    pick(at: number, label?: string) {
      const question = rowOf(look, choices).asked![at];
      choices = pickVersion(choices, rowOf(look, choices), question, question.options.find((option) => option.label === label)?.id);
      look = seen(setup, choices);
    },
  };
}
const target = (saved: string, folder: string) => ['--restore-target', `${versionOf(NOTES, saved)}=${folderOf(NOTES, folder)}`];

describe('the question which saved version comes', () => {
  it('is not there without a choice', () => {
    const cases: Array<[string[], string[], Partial<FakeVersions>?]> = [
      [['5.1'], ['5.1']], [['5.1'], ['6.0']],
      // Each saved version has its own folder, so the other folders are no question.
      [['5.1', '4.2'], ['5.1', '4.2']], [['5.1'], ['5.1', '4.2']], [['5.1'], ['5.1', '4.2'], { installed: '5.1.3' }],
    ];
    for (const [saved, here, more] of cases) {
      const { asks, args, row } = person(setupOf(saved, here, more));
      expect([asks, args, row.needsVersion, row.needsStart], `${saved} on ${here}`).toEqual([[], [], undefined, undefined]);
    }
  });

  it('shows what the engine takes, sends nothing until the person chooses, and then exactly that', () => {
    const one = person(setupOf(['5.1', '4.2'], ['5.1']));
    const question = 'Which saved version comes back?';
    expect(one.asks).toEqual([[question, ['Version 5.1', 'Version 4.2'], 'Version 5.1']]);
    expect(one.args).toEqual([]);
    one.pick(0, 'Version 4.2');
    expect(one.args).toEqual(target('4.2', '5.1'));
    // The engine offers less with a choice in the run, and the question stays.
    expect(one.asks).toEqual([[question, ['Version 5.1', 'Version 4.2'], 'Version 4.2']]);
    expect(one.row.versionNote).toBe('The settings of version 4.2 go into the folder of version 5.1. Some options may not carry over');
    one.pick(0, 'Version 5.1');
    expect(one.args).toEqual(target('5.1', '5.1'));
  });

  it('waits when several folders can take one saved version, and the person can take the choice back', () => {
    const one = person(setupOf(['5.1'], ['7.0', '6.0']));
    const question = 'Which version here gets these settings?';
    expect(one.asks).toEqual([[question, ['Version 7.0', 'Version 6.0'], undefined]]);
    expect(one.row.needsVersion).toBe(true);
    one.pick(0, 'Version 6.0');
    expect(one.args).toEqual(target('5.1', '6.0'));
    expect(one.asks[0][2]).toBe('Version 6.0');
    expect(one.row.needsVersion).toBeUndefined();
    one.pick(0);
    expect([one.args, one.choices.versions]).toEqual([[], {}]);
  });

  it('says that the app has to start once when it has no folder yet, and asks nothing', () => {
    const { row, asks } = person(setupOf(['5.1', '4.2'], []));
    expect([row.needsStart, row.needsVersion, asks, row.versionNote]).toEqual([true, undefined, [], 'Its settings can come back only after a start of the app. Start it once, then set up again']);
  });

  it('writes nothing into the folder of an older version when the installed one has none, and leaves that to the person', () => {
    const one = person(setupOf(['5.1'], ['4.2'], { installed: '6.0.3' }));
    expect([one.row.needsStart, one.row.needsVersion, one.args]).toEqual([true, undefined, []]);
    expect(one.row.versionNote).toBe('Version 6.0.3 is installed and has no folder for its settings yet. Start it once, then set up again');
    expect(one.asks).toEqual([['Which version here gets these settings?', ['Version 4.2'], undefined]]);
    one.pick(0, 'Version 4.2');
    expect(one.args).toEqual(target('5.1', '4.2'));
    expect([one.row.needsStart, one.asks[0][2]]).toEqual([undefined, 'Version 4.2']);
    expect(one.row.versionNote).toBe('The settings of version 5.1 go into the folder of version 4.2. Some options may not carry over. '
      + 'Version 6.0.3 is installed and has no folder for its settings yet. Start it once, then set up again');
  });

  it('names a folder that gets nothing, and offers it when a saved version fits', () => {
    const one = person(setupOf(['5.1'], ['5.1', '6.0']));
    expect([one.row.versionNote, one.row.needsVersion]).toEqual(['The folder of version 6.0 here gets nothing', undefined]);
    expect(one.asks).toEqual([['Which version here gets these settings?', ['Version 6.0', 'Version 5.1'], 'Version 5.1']]);
    const none = person(setupOf(['5.1'], ['5.1', '6.0'], { takes: [] }));
    expect([none.row.versionNote, none.asks]).toEqual(['The folder of version 6.0 here gets nothing, because no saved version can go there', []]);
  });

  it('is about the version when the save has two copies of one, and not about a clash with something else', () => {
    const one = person(setupOf(['5.1', '5.1#2'], ['5.1']));
    expect(one.asks).toEqual([['Which saved version comes back?', ['Version 5.1 (1 of 2)', 'Version 5.1 (2 of 2)'], undefined]]);
    expect([one.row.needsVersion, one.row.clashes]).toEqual([true, undefined]);
    one.pick(0, 'Version 5.1 (1 of 2)');
    expect([one.args, one.row.needsVersion]).toEqual([target('5.1#2', '5.1'), undefined]);
  });

  it('asks where one saved version goes when it fits only a folder that the app does not use, and never says that the save has several', () => {
    const one = person(setupOf(['5.1'], ['6.0', '4.2'], { installed: '6.0', takes: ['4.2'] }));
    expect(one.asks).toEqual([['Which version here gets these settings?', ['Version 4.2'], undefined]]);
    expect([one.row.needsVersion, one.row.why]).toEqual([true, undefined]);
  });

  it('comes from the fields of the engine alone, whatever its sentences are', () => {
    const cases: Array<[string[], string[], Partial<FakeVersions>?]> = [
      [['5.1', '4.2'], ['5.1']], [['5.1'], ['7.0', '6.0']], [['5.1'], []], [['5.1'], ['4.2'], { installed: '6.0.3' }], [['5.1'], ['5.1', '6.0']], [['5.1'], ['6.0']], [['5.1', '5.1#2'], ['5.1']],
    ];
    const TRAP = 'The save has several versions. Repeat the command with --restore-target a=b.';
    for (const [saved, here, more] of cases) {
      const setup = setupOf(saved, here, more);
      const look = seen(setup, on(fakeLook(setup)));
      const change = (own: Partial<ConfigResolution>): Look => ({ ...look, answer: { ...look.answer, configResolutions: look.answer.configResolutions!.map((row) => ({ ...row, ...own })) } });
      const says = (of: Look) => { const { asked, needsVersion, needsStart, versionNote, clashes, note, why } = rowOf(of, on(look)); return { asked, needsVersion, needsStart, versionNote, clashes, note, why }; };
      expect(says(change({ message: TRAP, remediation: TRAP, label: TRAP })), `${saved} on ${here}`).toEqual(says(look));
      // An engine without the fields says none of it.
      const bare = says(change({ folderVersion: undefined, installedVersion: undefined, installedWithoutFolder: undefined, savedVersions: undefined, unfilledFolders: undefined, folderChoices: undefined, message: TRAP, remediation: TRAP }));
      expect(bare.versionNote ?? '', `${saved} on ${here}`).not.toMatch(/version \d|several|folder/i);
    }
  });

  it('drops a choice whose folder is gone, and asks again', () => {
    const one = person(setupOf(['5.1'], ['7.0', '6.0']));
    one.pick(0, 'Version 6.0');
    const now = setupOf(['5.1'], ['7.0', '5.5']);
    const look = seen(now, one.choices);
    expect(scopeArgs(runScope(look.answer, one.choices), 'apply')).not.toContain('--restore-target');
    expect(asks(look, one.choices)).toEqual([['Which version here gets these settings?', ['Version 7.0', 'Version 5.5'], undefined]]);
    expect(saysOther(one.look, look, one.choices)).toBe(true);
  });

  it('leaves the choice out when the settings have no tick', () => {
    const one = person(setupOf(['5.1', '4.2'], ['5.1']));
    one.pick(0, 'Version 4.2');
    const without = { ...one.choices, settings: { ...one.choices.settings, notes: false, [NOTES]: false } };
    expect(scopeArgs(runScope(one.look.answer, without), 'apply')).not.toContain('--restore-target');
  });
});
