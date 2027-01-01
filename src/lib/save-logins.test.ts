import { describe, expect, it } from 'vitest';
import { answerOf, app, known, lost, module, written } from '../test/save-answer';
import { loginsIn } from './save-logins';

const NAMES = ['Notes', 'Mail', 'Music', 'Chess'];
const look = answerOf(NAMES.map((name) => app(name)), NAMES.map((name) => module(name)));
const row = (reason: string, name: string) => ({ reason, displayName: name, moduleId: `apps.${name.toLowerCase()}` });
const namesOf = (of: ReturnType<typeof loginsIn>) => ({ found: of.found.map(({ name }) => name), possible: of.possible, others: of.others });

describe('logins in the settings of a save', () => {
  it('says each app once, in the group that fits', () => {
    const list = [row('can_hold_login', 'Notes'), row('login_found', 'Notes'), row('login_found', 'Notes'), row('can_hold_login', 'Music'), row('can_hold_login', 'Mail')];
    expect(namesOf(loginsIn(known(look), list))).toEqual({ found: ['Notes'], possible: ['Mail', 'Music'], others: 1 });
  });

  it('never says "none found" of an engine that did not look', () => {
    for (const list of [undefined, null, 'x']) expect(namesOf(loginsIn(known(look), list))).toEqual({ found: [], possible: ['Chess', 'Mail', 'Music', 'Notes'], others: 0 });
  });

  it('does not count an app without settings as one that was looked through', () => {
    const some = answerOf([app('Notes'), app('Mail'), app('Chess')], [module('Notes'), module('Mail', lost('not_readable'))]);
    expect(loginsIn(known(some), []).others).toBe(1);
  });

  it('leaves out what the person left out, and names it when the file has it all the same', () => {
    const list = [row('login_found', 'Notes'), row('can_hold_login', 'Mail')];
    expect(namesOf(loginsIn(known(look, 'Settings of Notes', 'Mail'), list))).toEqual({ found: [], possible: [], others: 2 });
    expect(loginsIn(written(look, look, ['Settings of Notes']), list, true).found).toHaveLength(1);
  });

  it('names what no row has, by the words of the engine', () => {
    expect(namesOf(loginsIn(known(look), [{ reason: 'login_found', displayName: 'Shell' }, { reason: 'can_hold_login', moduleId: 'apps.other' }, 1, null]))).toEqual({ found: ['Shell'], possible: ['apps.other'], others: 4 });
  });

  it('takes the notes of the engine: what it could not look through, and what is there from before', () => {
    const noted = answerOf([app('Notes'), app('Mail')], [module('Notes'), module('Mail')], { warnings: [
      { code: 'earlier_settings_unchecked', message: 'x', moduleId: 'apps.notes' }, { code: 'earlier_settings_kept', message: 'y', moduleId: 'apps.mail' },
    ] });
    const { found, unchecked, earlier } = loginsIn(written(noted, noted), [], true);
    expect([found, unchecked.map(({ name }) => name), earlier.map(({ name }) => name)]).toEqual([[], ['Notes'], ['Mail']]);
  });
});
