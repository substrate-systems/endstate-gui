import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import LIST from '@/test/engine-codes.json';
import READ from '@/test/engine-codes-read.json';
// @ts-expect-error -- A script for Node, without types.
import { engineCodes, engineList, engineSentences, engineSource } from '../../scripts/engine-codes.mjs';
import { SAYS_ONLY_THE_CODE } from './engine-sentence';
import { knowsWarning, warningWords } from './engine-warnings';
import { appSource, wordedCodes } from '@/test/worded-codes';
import { knowsHomeManagerReason } from './home-manager-item';
import { ownEntry } from './own-entry';
import { REASONS, unreadBy } from './save-model';
import { fitAdvice, fitText, knownReason, reasonText } from './setup-reasons';
import { asLine } from './setup-text';
import { knowsUpdateReason } from './update-words';

/** What no person can read: a code, an option, or a word of the engine's own. */
const INTERNAL = /[a-z]+_[a-z]+|(?:^|\s)--?[a-z]|\b(?:manifest|config set|payload|generation|instance|catalog(?!ue)|journal|staged|module|schema|backend|handler|this command|run (?:revert|apply|restore))\b/i;

/** An invented source with each form that the script has to read. */
const LAMP = `package lamp

const ReasonHot = "lamp_hot"
const WarningHot = lamp.ReasonHot

func (l *lamps) all(reason string) (string, string) {
	l.items = append(l.items, Item{Reason: "lamp_green", Message: "The lamp is green."})
	warnings = append(warnings, Warning{Code: WarningHot, Message: "The lamp is still hot."})
	l.warnLamp("lamp_blue", l.name, fmt.Sprintf("The lamp of %s is blue.", name))
	l.warn("lamp_silent", l.name, message)
	if reason == lamp.ReasonHot {
		message = "The lamp is hot."
	}
	code := "lamp_dark"
	message := "The lamp is dark."
	switch {
	case note.Reason == "lamp_old":
		w.Code = note.Reason
		w.Message = oldMessage(name, "is old")
	case note.Reason == "lamp_again":
		w.Code = "lamp_new"
		w.Message = "The lamp is new."
	}
	switch reason {
	case "lamp_gone":
		return "The lamp of " + name + " is gone."
	case "lamp_again":
		return "The lamp is cold again.", nil
	}
	return "lamp_cold", "The lamp is cold."
}

func (l *lamp) explain() (string, string) {
	switch l.Reason {
	case lamp.ReasonHot:
		by := "Somebody"
		if l.remote {
			by = "Another room"
		}
		return by + " made the lamp hot."
	}
	return "lamp_silent", explainSilence(l.name)
}
`;

/** An invented screen with each form in which the app has words for a code. */
const LAMP_WORDS = `
const GONE = 'The lamp is gone.';
const MAP = new Map(Object.entries({ lamp_map: 'The lamp is on a map', lamp_nothing: '', lamp_state: 'on', ...[] }));
const WORDS: Record<string, string> = { lamp_entry: 'The lamp is cold', 'lamp_quoted': "It's cold here", lamp_constant: GONE };
const MORE = { lamp_function: (name: string) => \`\${name} is cold\`, lamp_nested: { word: 'The lamp is cold', is: 'missing' } };
const PAIRS = new Map([['lamp_pair', 'The lamp is cold']]);
const LISTED = new Set(['lamp_listed']);
const textOf = (reason: string) => {
  if (reason === 'lamp_if') return 'The lamp is cold';
  switch (reason) { case 'lamp_case': return 'The lamp is cold'; case 'lamp_silent': return null; }
  if (reason === 'lamp_unsaid') return '-';
  return LISTED.has(reason) ? 'The lamp is cold' : reason === 'lamp_is' ? 'The lamp is cold' : reason;
};
const Lamp = ({ reason }: { reason: string }) => <p>{reason === 'lamp_and' && 'The lamp is cold'}{reason === 'lamp_shown' && <b>The lamp is cold</b>}</p>;
`;

const SENTENCES: Record<string, readonly string[]> = LIST.codes;
const CODES = Object.keys(SENTENCES);

/** The codes for which this app has words of its own, in one place or another. For every other code the sentence of the engine stands. */
const WORDED = wordedCodes(appSource());
const hasWords = (code: string): boolean => WORDED.has(code);
/** What the parts of the app answer that can be asked. */
const saysSo = (code: string): boolean => knownReason(code) !== undefined || knowsWarning(code) || !!ownEntry(REASONS, code) || unreadBy({ code }) !== null || knowsUpdateReason(code) || knowsHomeManagerReason(code);

/** `src/test/engine-sentences.test.tsx` holds each place of the app to these words or to the sentence of the engine. */
describe('the codes of the engine', () => {
  it.each(CODES.filter(knowsWarning))('the words of the warning %s are for a person', (code) => {
    for (const message of ['', code, `${code}: Use --only apps.notes.`]) {
      const words = warningWords({ code, message });
      expect(words).not.toBe('');
      expect(words).not.toMatch(INTERNAL);
      expect(asLine(words), 'a line of the screens').toMatch(/^[A-Z~“]/);
    }
  });

  it.each([
    ['profile_path_conflict', 'Existing commands take precedence: example-a, example-b', 'Some commands belong to other programs that are here already, and a terminal finds those first: “example-a”, “example-b”'],
    ['source_inventory_unmapped', '2 packages of the source computer stay behind, because Endstate knows none for them on this computer: example-a, example-b', 'Endstate knows no counterpart here for some packages of the earlier computer, so they do not come: “example-a”, “example-b”'],
  ])('the words of %s keep the names that only the sentence of the engine has', (code, message, words) => expect(warningWords({ code, message })).toBe(words));

  it.each(CODES.filter((code) => knownReason(code) !== undefined))('the words of the reason %s are for a person', (code) => {
    expect(knownReason(code)).toBeTruthy();
    expect([knownReason(code), fitAdvice({ reason: code, message: undefined, remediation: 'Update the module catalog.' })].join(' ')).not.toMatch(INTERNAL);
  });
  it.each(CODES.filter((code) => ownEntry(REASONS, code)))('the words of the reason %s of a save are for a person', (code) => expect(REASONS[code].word).not.toMatch(INTERNAL));

  it('leaves the sentence of the engine for a code of a newer one, with its advice, and without IDs and places', () => {
    const message = 'a_newer_code: Settings of apps.notes stay in /var/lib/endstate/tool/keep.ini, because the lamp is warm. Use --only next time.';
    const said = 'Settings of “Notes” stay in keep.ini, because the lamp is warm.';
    expect(warningWords({ code: 'a_newer_code', message })).toBe(said);
    expect(reasonText('a_newer_code', message)).toBe(said);
    expect(fitText({ resolution: 'unknown', reason: 'a_newer_code', message })).toBe(said);
    expect(fitAdvice({ reason: 'a_newer_code', message, remediation: 'Wait until it is cold.' })).toBe('Wait until it is cold.');
  });

  it('says that there is no reason when the engine sent none with such a code', () => {
    for (const message of [undefined, '', ' ', 'a_newer_code']) {
      expect(reasonText('a_newer_code', message)).toBe('Endstate gave no reason.');
      expect(warningWords({ code: 'a_newer_code', message: message ?? '' })).toBe('Endstate gave no reason.');
    }
  });

  it('names the cause of a code that has several, and has words of its own only when the engine names none', () => {
    const full = 'colours.ini is too large to be set up, so nothing was changed.';
    expect(reasonText('staging_validation_failed', full)).toBe(full);
    for (const general of [undefined, '', 'The staged settings failed validation before target changes began.']) expect(reasonText('staging_validation_failed', general)).toBe(knownReason('staging_validation_failed'));
    for (const code of ['filtered', 'not_restored']) expect([knownReason(code), knowsWarning(code)], code).toEqual([undefined, false]);
  });

  it('are found wherever the source of the app has words for them', () => {
    const found = wordedCodes({ 'lamp.tsx': LAMP_WORDS });
    expect([...found.keys()].filter((code) => code.startsWith('lamp_')).sort()).toEqual(['lamp_and', 'lamp_case', 'lamp_constant', 'lamp_entry', 'lamp_function', 'lamp_if', 'lamp_is', 'lamp_listed', 'lamp_map', 'lamp_nested', 'lamp_nothing', 'lamp_pair', 'lamp_quoted', 'lamp_shown']);
    expect(found.get('lamp_map')).toEqual(['lamp.tsx:3']);
    // The source is searched in the same way, so it has every code that a part of the app says it knows.
    expect(CODES.filter((code) => saysSo(code) && !hasWords(code))).toEqual([]);
  });

  it('have words that somebody held beside each sentence of the engine', () => {
    const sentences = Object.fromEntries(CODES.filter(hasWords).map((code) => [code, SENTENCES[code]]));
    expect(sentences, 'Read each new sentence beside the words of this app, and change the words when they are not true for it. Then run: node scripts/engine-codes.mjs --read CODE. A list that is new for another engine needs this too: see RELEASE.md').toEqual(READ);
  });

  it('are named in the document when the list has no sentence for them', () => {
    const text = readFileSync('docs/ux-engine-contract.md', 'utf8').split('<!-- codes without a sentence -->')[1];
    expect([...text.matchAll(/`([a-z_]+)`/g)].map(([, code]) => code).sort()).toEqual(CODES.filter((code) => hasWords(code) && SENTENCES[code].length === 0));
  });

  it('are read with their sentence from each form in which the engine writes them', () => {
    const tree = mkdtempSync(join(tmpdir(), 'engine-'));
    try {
      mkdirSync(join(tree, 'go-engine', 'internal'), { recursive: true });
      writeFileSync(join(tree, 'go-engine', 'internal', 'lamp.go'), LAMP);
      expect(engineSentences(tree)).toEqual({
        lamp_again: ['The lamp is cold again.'], lamp_blue: ['The lamp of %s is blue.'], lamp_cold: ['The lamp is cold.'], lamp_dark: ['The lamp is dark.'], lamp_gone: ['= "The lamp of " + name + " is gone."'],
        lamp_green: ['The lamp is green.'], lamp_hot: ['= by + " made the lamp hot."', 'The lamp is hot.', 'The lamp is still hot.'], lamp_new: ['The lamp is new.'], lamp_old: ['= oldMessage(name, "is old")'], lamp_silent: ['= explainSilence(l.name)'],
      });
    } finally { rmSync(tree, { recursive: true }); }
  });

  it.each([
    // The words, and what each cause of the code has in common with them.
    ['source_unreadable', 'Endstate could not read a package source, so its apps were not installed. It did not answer, or it holds nothing that Endstate can use. Check the connection to the internet and the address of the source, then try again.'],
    ['settings_path_unsafe', 'Some settings are a link, not an ordinary file, or too large, so they are not in the save.'],
    ['pinned_version_kept', 'The save keeps its version of an app. This computer has another version of it, or has it from another source.'],
    ['pinned_version_dropped', 'The save has no fixed version of an app any more. This computer has another version of it, or has it from another source.'],
    ['uncertain_match', 'An app looks like another one in the save, and nothing proves that they are the same.'],
  ])('the words of the warning %s are true for each of its causes', (code, words) => expect(warningWords({ code, message: '' })).toBe(words));
  it.each([
    ['other_version_chosen', 'The save has several versions of them, and these were not chosen.'],
    ['process_observation_failed', 'Endstate could not check whether the app is open. Restart the computer and leave the app closed, then try again.'],
  ])('the words of the reason %s are true for each of its causes', (code, words) => expect(knownReason(code)).toBe(words));
  it.each([
    ['unsafe_location', 'Endstate does not read them where they are, for example because they are a link'],
    ['settings_path_unsafe', 'They are a link, not an ordinary file, or too large for Endstate'],
  ])('the words of the reason %s of a save are true for each of its causes', (code, words) => expect(REASONS[code].word).toBe(words));

  it('names what is in the way of a package, and what to do, as the engine does', () => {
    for (const [code, message] of [['file_conflict', 'Not installed: Lamp already provides one of its files. Keep only one of the two.'], ['build_failed', 'Not installed: its package could not be downloaded or built. Check the internet connection, then try again.']]) expect(reasonText(code, message)).toBe(message);
  });

  it('come from an engine that is not older than the one that this app ships with', () => {
    const [list, ships] = [LIST.engine, readFileSync('ENGINE_VERSION', 'utf8').trim()].map((version) => version.split('.').map(Number));
    const newer = list.map((part, at) => part - ships[at]).find((difference) => difference !== 0) ?? 0;
    expect(newer, `Run: node scripts/engine-codes.mjs ENGINE_TREE --write, with the engine of version ${ships.join('.')}. RELEASE.md has every step`).toBeGreaterThanOrEqual(0);
  });

  it.each([
    ['Missing at /opt/example-tool/tool', 'Missing at /opt/example-tool/tool'],
    ['Missing at \\\\server\\share\\tool.exe', 'Missing at \\\\server\\share\\tool.exe'],
    ['Missing at C:\\Program Files\\Tool\\tool.exe', 'Missing at C:\\Program Files\\Tool\\tool.exe'],
    ['There is no room below /home', 'There is no room below /home'],
    ['/nix/store: no space left', '/nix/store: no space left'],
    ['The file ends in </b>', 'The file ends in </b>'],
    ['Could not read /tmp/endstate-1/stage/keep.ini', 'Could not read keep.ini'],
  ])('keeps the place that a person needs: %s', (message, says) => expect(reasonText('missing', message)).toBe(says));

  it('does not tell a person that nothing is at a place when the engine names none', () => {
    for (const message of ['Missing - not installed', 'Missing after apply', 'The native package is not installed.']) expect(reasonText('missing', message)).toBe('Not installed on this computer yet.');
  });

  it('says what a computer without Chocolatey needs, and nothing of the command that ran', () => {
    const says = 'Chocolatey is not set up on this computer. Its apps need that first.';
    for (const cause of ['; dry-run will not install package backends', '; read-only commands will not install package backends', '; backend setup consent is required', ' and backend setup was declined']) {
      const message = `Chocolatey is unavailable${cause}`;
      expect(asLine(reasonText('filtered', message)!)).toBe(says);
      expect(warningWords({ code: 'optional_driver_unavailable', message, driver: 'chocolatey' })).toBe(says);
    }
  });

  // The engine is in a repository of its own.
  const tree = process.env.ENGINE_TREE;
  it.skipIf(!tree)('are the list that the tests have', () => {
    expect(engineCodes(tree!)).toEqual(CODES);
    expect(engineList(tree!)).toEqual(LIST);
    const source = engineSource(tree!);
    expect(SAYS_ONLY_THE_CODE.filter((sentence) => !source.includes(sentence))).toEqual([]);
  });
});
