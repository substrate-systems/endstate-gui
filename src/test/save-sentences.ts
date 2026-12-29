/**
 * What the lines and the cards of the Save screen say of settings and of the look before, and when it is true
 * (`sentences.ts` says how to read it). The judge of the walks (`save-engine/history.ts`) reads the screen with it, and
 * says for each kind whether it is true. The receipt, and what the engine says itself, are not here.
 */

import { readerOf, type Said, type Words } from './sentences';

export const SAVE_PLACES = { line: 'Line below the title, or behind the button with the notes', card: 'On the card of an app' } as const;

export interface SaveSentence extends Words<keyof typeof SAVE_PLACES> {
  /** What the judge asks about it. `lost`: a loss. `away`: left out, and not in the look. `out` and `in`: a look took it out of the file, or put it in. `inside`: a left-out app is a part of a saved one. `shared`: one switch for more apps. `with`: another app keeps the settings in the file. */
  kind: 'lost' | 'away' | 'out' | 'in' | 'inside' | 'shared' | 'with' | 'without';
  /** The look proves that it is gone. */
  isGone?: boolean;
  /** A left-out app is here as another. */
  isBack?: boolean;
  hasSettings?: boolean;
  /** Not all of the settings. */
  isSome?: boolean;
}

export const SAVE_SENTENCES: readonly SaveSentence[] = [
  { says: 'Endstate found {names} before, and does not find {it|them} now', where: 'line', kind: 'lost', when: 'It was in the save, and this look does not have it. The button is “That’s right”' },
  { says: 'Endstate found {names} before. {It is|They are} no longer on this computer.', where: 'line', kind: 'lost', isGone: true, when: 'The same, and the look proves it for each thing in the line' },
  { says: 'You left out {names}. Endstate can’t say if {it is|they are} still on this computer. If {it comes|they come} back, {it stays|they stay} left out.', where: 'line', kind: 'away', when: 'This look does not have it, and a list could not be read. The button is “Save it if it comes back”' },
  { says: 'You left out {names}. {It is|They are} no longer on this computer.', where: 'line', kind: 'away', isGone: true, when: 'This look does not have it, and proves that it is gone. A look never proves that a preference is gone' },
  { says: '{names} {is|are} left out', where: 'line', kind: 'out', when: 'Its settings are here, and only an app that the person left out has them. The button is “Save it”' },
  { says: '{names} is back and stays left out', where: 'line', kind: 'out', isBack: true, when: 'A left-out app is here as another. The button is “Save it”' },
  { says: '{from} is back as {names}. They stay left out.', where: 'line', kind: 'out', isBack: true, when: 'A left-out app is here as more than one other. The button is “Save them”' },
  { says: ', so {its|their} settings are not in the file any more', where: 'line', kind: 'out', hasSettings: true, when: 'After one of these three: the settings left the file with this look' },
  { says: ', so some of {its|their} settings are not in the file any more', where: 'line', kind: 'out', hasSettings: true, isSome: true, when: 'The same, and other settings of it are in the file' },
  { says: 'Settings of {names} are in the save now. Before, they were left out with {from}.', where: 'line', kind: 'in', when: 'The person left out only the app, and the settings are here without it. The button is “Leave them out”, and there is none when its switch also counts for settings that were in the save' },
  { says: 'Some settings of {names} are in the save now. Before, they were left out with {from}.', where: 'line', kind: 'in', isSome: true, when: 'The same for a part of them' },
  { says: '{from} is in the save now, as a part of {names}. Before, you left it out.', where: 'line', kind: 'inside', when: 'The person left out only this app, and a saved app that was there before has it as a part now. The button is “Leave both out”' },
  { says: 'Shared with {names}: the switch counts for {both|all of them}', where: 'card', kind: 'shared', when: 'Below the switch for settings: these apps have the same settings' },
  { says: 'Some are shared with {names}: the switch counts for {both|all of them}', where: 'card', kind: 'shared', isSome: true, when: 'The same, and the app also has settings of its own' },
  { says: 'Saved with {names}', where: 'card', kind: 'with', when: 'The app is left out, and these apps in the save have its settings. Also on a saved app, when only these bring what is saved of the group' },
  { says: 'A part is saved with {names}', where: 'card', kind: 'with', isSome: true, when: 'The same for a part of them' },
  { says: 'Left out with {names}', where: 'card', kind: 'without', when: 'The app is in the save, and only these apps bring what is on this computer of its settings. The person left them out' },
];

export type SaidOfSave = Pick<SaveSentence, 'kind' | 'isGone' | 'isBack' | 'hasSettings' | 'isSome'> & Pick<Said, 'names' | 'from'>;

/** The sentences that a walk read. */
export const readOfSave = new Set<SaveSentence>();
const reader = readerOf(SAVE_SENTENCES);

/** What a line or a card says. Undefined when it is in no row of the table. */
export function readSave(where: SaveSentence['where'], text: string): SaidOfSave | undefined {
  // The words about the settings follow on the words about the app.
  const readings = reader(where, text, /^/);
  if (!readings?.length) return undefined;
  readings.forEach(({ sentence }) => readOfSave.add(sentence));
  const { says: _says, where: _where, when: _when, ...first } = readings[0].sentence;
  const { hasSettings, isSome } = readings[readings.length - 1].sentence;
  return { ...first, hasSettings, isSome, names: readings[0].said.names, from: readings[0].said.from };
}
