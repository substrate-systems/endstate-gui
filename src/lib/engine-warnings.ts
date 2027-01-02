/**
 * What a warning of the engine says to a person, for each code of its contract. The engine writes its sentences for a
 * terminal too, so a code has words of this app, unless its sentence has names that stand in no field, or the engine uses
 * the code for more than one cause. For a code that this version does not know, the sentence of the engine stands.
 */
import type { CommandWarning } from '@/types';
import { causeSaid, engineSentence, notSetUp } from './engine-sentence';
import { moduleName } from './module-names';
import { ownEntry } from './own-entry';
import { knownReason, nextStep } from './setup-reasons';
import { countsIn, oneLine, plainSentences, quotedName, withoutCode, withoutCounts } from './setup-text';
import { sourceName } from './source-names';

/** The names of the settings or of the app that a warning is about, as the lists on the screen have them. */
export type NameOf = (warning: CommandWarning) => string | undefined;
type Words = string | ((warning: CommandWarning, name: string | undefined) => string);

/** The sentences of the engine without those for a terminal. They name files or settings that no field has. */
const said = (otherwise: string, lead?: string): Words => ({ message }) => [lead, plainSentences(message) || (lead ? undefined : otherwise)].filter(Boolean).join(' ');
/**
 * The sentences of the engine about settings that no app is known for. The screen counts those as the files that the
 * setup writes itself, a folder as one and without those that wait, so the number of the engine does not stand here.
 */
const ofNoApp = (otherwise: string): Words => ({ message, moduleId }) => {
  const text = plainSentences(message);
  // With a module it is about settings of that app, with the reason for each.
  return text && !moduleId ? withoutCounts(text, countsIn(text)[0] === 1
    ? 'A setting of this setup does not come along, because Endstate does not know which app it belongs to.'
    : 'Some settings of this setup do not come along, because Endstate does not know which app they belong to.') : text || otherwise;
};
/** The engine uses the code for more than one cause, so its sentence stands. `otherwise`: it named none. */
const causeOr = (otherwise: string): Words => ({ code, message }) => causeSaid(code, message) ?? otherwise;
const settingsOf = (name: string | undefined): string => (name ? `settings of ${name}` : 'settings');
/**
 * The sentence of the engine ends with a list of names after `mark`, and says so in its contract. The names are of the
 * save, so each stands in quotation marks. A name with a comma becomes two, and no part of it stands without them.
 */
const withList = (words: string, mark = ': '): Words => ({ message }) => {
  const text = withoutCode(message);
  const at = text.indexOf(mark);
  const names = at < 0 ? [] : text.slice(at + mark.length).replace(/\.$/, '').split(', ').map((name) => quotedName(name)).filter(Boolean);
  return names.length === 0 ? `${words}.` : `${words}: ${names.join(', ')}`;
};
/**
 * The sentences of `config_not_carried` that hold no text of the setup, each as a whole. The others name apps and files
 * as the setup calls them, without quotation marks, so on a setup they would read as words of Endstate.
 */
const OF_THE_OLD_COMPUTER = /^The setup's own checks and Home Manager configuration are for the old computer and do not come to this system\.$/;
const NAMES_NOTHING = [
  /^Entries of the setup that are [A-Za-z ,]+: \d+\.$/,
];
/** The rest names apps, as the setup calls them. */
const FILES_THAT_STAY = /^Endstate cannot bring the settings files of .+ to (Linux|macOS|Windows), so they stay in the save\.$/;
/** The list of the settings has these apps, each with its reason. */
export const saysWhatStays = ({ code, message }: CommandWarning): boolean => code === 'config_not_carried' && FILES_THAT_STAY.test(oneLine(message));
/** Parts of a setup that most people never made, so a note about them alone waits behind a button. */
export const isOfTheOldComputer = ({ code, message }: CommandWarning): boolean => code === 'config_not_carried' && OF_THE_OLD_COMPUTER.test(oneLine(message));
/** A place of a setup in quotation marks. A long one keeps its end, because the name of the file is there. */
const quotedPlace = (place = ''): string => {
  const characters = [...place];
  return quotedName(characters.length > PLACE_LENGTH ? `…${characters.slice(1 - PLACE_LENGTH).join('')}` : place);
};
const PLACE_LENGTH = 80;
/** The setup wrote the places in this sentence of the engine, so each stands in quotation marks. A place with a comma becomes two. */
const outsideFiles = (message: string): string => {
  const named = /outside its folder: (.*)\. What (?:it holds|they hold) counts as a part of the setup\.$/.exec(oneLine(message))?.[1] ?? '';
  const places = named.split(', ').map(quotedPlace).filter(Boolean);
  if (places.length === 0) return 'This setup brings in files from outside its own folder.';
  return places.length === 1
    ? `This setup also uses a file from outside its folder: ${places[0]}. What it holds counts as a part of the setup.`
    : `This setup also uses files from outside its folder: ${places.join(', ')}. What they hold counts as a part of the setup.`;
};
const fileNameOf = (path = ''): string => quotedName(path.split(/[\\/]/).filter(Boolean).pop());
/** The name of the file that a warning about a place is about. Empty without a place, and for a key of the registry, which says nothing to a person. */
export const heldFile = ({ target = '' }: CommandWarning): string => (/^HK/i.test(target) ? '' : fileNameOf(target));
const ofFile = said('A setting changed after the restore, so it stays as it is.') as (warning: CommandWarning, name: string | undefined) => string;
const NO_CATALOGUE = 'Endstate could not open its own list of apps, so it does not know the settings of every app.';

const WORDS: Record<string, Words> = {
  // The apps of a setup.
  optional_driver_unavailable: ({ driver }) => notSetUp(sourceName(driver ?? '') || 'A package manager'),
  possible_duplicate: (_, name) => `${name ?? 'An app'} is there twice, from two package managers. If it is one app, leave one of them out.`,
  source_inventory_unmapped: withList('Endstate knows no counterpart here for some packages of the earlier computer, so they do not come'),
  source_inventory_dependencies: withList('Some packages of the earlier computer are libraries, fonts or other parts of programs. They come with the programs that need them, and you can add a font yourself', 'if you miss one: '),
  availability_check_failed: 'Endstate could not check beforehand which apps it can get, so it tries all of them.',
  source_unreadable: ({ source }) => `Endstate could not read ${source ? `the package source ${quotedName(source)}` : 'a package source'}, so its apps were not installed. It did not answer, or it holds nothing that Endstate can use. Check the connection to the internet and the address of the source, then try again.`,
  host_check_unavailable: 'Endstate could not ask this computer for all installed apps. An app that it did not hear of counts as not installed.',
  other_copy_installed: said('Another copy of an app is here already, so Endstate installs no second one.'),
  // The engine names the apps in its sentence alone, as the save calls them.
  apps_wait: 'At least one app of this setup waits, because it can be a program that was left out of the save. This run does not install it.',
  two_copies_installed: said('An app is here from two sources.'),
  module_catalog_unavailable: NO_CATALOGUE,
  app_facts_unreadable: 'Endstate could not read a part of its notes about apps. An app that was installed by hand can wait for your choice because of that.',
  package_catalog_unavailable: 'Endstate could not open its own list of apps, so it does not know which of them another computer can get.',
  include_outside_setup: ({ message }) => outsideFiles(message),
  network_path_not_checked: 'This setup checks places on your network. Endstate looks at them only in the run.',

  // The engine speaks of the choices file, which the person never sees.
  skip_name_unused: 'An app that you left out is not in this setup any more, so that choice changes nothing.',

  // The one-time setup of a package manager. Its notice has the whole sentence with the command to copy.
  backend_setup_required: 'Some apps need a one-time setup of this computer first.',
  backend_setup_manual: 'Some apps need a one-time setup of this computer first, which you run yourself.',
  backend_setup_cancelled: 'The one-time setup was cancelled, so the apps that need it were left out.',
  backend_setup_not_authorized: 'The one-time setup did not get the rights of an administrator, so the apps that need it were left out.',
  backend_setup_blocked: 'Something on this computer has to be put right before the one-time setup, so the apps that need it were left out.',
  backend_setup_failed: 'The one-time setup did not work, so the apps that need it were left out.',

  // The settings of a setup, and the files that it writes itself.
  restore_filter_unknown_module: 'This setup has settings that this version of Endstate does not know, so it did not check them.',
  restore_entries_not_selected: ofNoApp('Some settings of this setup do not come back here. They stay in the setup.'),
  // The engine begins its sentence with the place, as the setup writes it. The whole place tells two files with one name apart.
  restore_entry_beside_module: ({ target }) => `${quotedPlace(target) || 'A file of this setup'} is left out, because the settings of an app go to the same place and come first. It stays in the setup.`,
  // The engine names the file as the setup does, without quotation marks.
  file_names_other_system: ({ path, line, files = 1 }, name) => {
    const app = name ?? 'an app';
    const where = `${line ? `line ${line} of ` : ''}${fileNameOf(path) || 'a file'}`;
    return `${files > 1 ? `${files} settings files of ${app} name` : `A settings file of ${app} names`} a place or a program of the old computer${files > 1 ? ', first' : ','} in ${where}. ${files > 1 ? 'The files come' : 'The file comes'} unchanged. If something in ${name ?? 'the app'} does not work, correct it there.`;
  },
  restore_without_module: 'This setup writes some files itself.',
  restored_before_first_start: 'This setup writes files into the settings of an app that shows no sign of a start on this computer. Its first start can replace them. Start the app once, close it, then set up again.',
  restore_entries_unattributed: 'Endstate could not tell which apps the saved settings of this setup belong to, so none of them can come back.',
  only_settings_left_out: ofNoApp('Some settings do not come along, because no app in this run is known to use them. They stay in the setup.'),
  config_not_carried: ({ message }, name) => {
    const text = oneLine(message);
    const [, system] = FILES_THAT_STAY.exec(text) ?? [];
    if (OF_THE_OLD_COMPUTER.test(text)) return 'This setup also has checks of its own or files for the tool Home Manager. They only work on the old computer, so they stay in the save.';
    if (system) return `Endstate cannot bring the settings files of ${name ?? 'some apps'} to ${system}, so they stay in the save.`;
    return NAMES_NOTHING.some((whole) => whole.test(text)) ? text : `Some ${settingsOf(name)} do not come along.`;
  },
  home_manager_secrets_not_placed: 'This setup names secrets for Home Manager, such as passwords, and has nothing that would place them, so they do not come.',
  home_manager_collision_check_incomplete: 'Endstate checked only a part of the files of Home Manager now. The run checks all of them before it writes.',
  home_manager_not_evaluated: 'This setup brings its own Home Manager configuration. Endstate did not check it, because it can run programs and contact other computers. Read it before you set up.',
  app_running: (_, name) => `${name ?? 'An app'} is open, so its settings stay as they are. Close it, then try again.`,
  // With a module it is about preferences of an app, and the engine names them by their ids. Else it is about a file.
  setting_conflict: (warning, name) => (name ? `Some preferences of ${name} changed after the setup, so they stay as they are.` : ofFile(warning, name)),
  // The file, the cause and what to do about it stand in no field.
  setting_write_failed: said('Endstate could not put back all preferences of an app. Undo again to try once more.'),
  setting_target_changed: (_, name) => `Some preferences of ${name ?? 'an app'} have another place now, so they stay as they are.`,
  recovery_required: said('An interrupted restore has to be finished first.'),
  interrupted_restore_undone: said('', 'An earlier restore was interrupted, so Endstate first undoes what it can.'),
  restore_stopped_early: ({ message }) => [
    plainSentences(message).replace(/ \([\w.:-]+\)(?= stopped)/, '') || 'An earlier restore stopped before it finished.',
    // The engine names the same step for a terminal, unless there is nothing to finish.
    /\bsame manifest\b/.test(message) && 'To finish it, set up again with the same save.',
  ].filter(Boolean).join(' '),
  packages_kept: 'The apps of this run stay, because one of its preferences stays too. Uninstall them yourself if you do not need them any more.',

  // The programs of a run, for a terminal.
  profile_path_conflict: withList('Some commands belong to other programs that are here already, and a terminal finds those first'),
  profile_path_pending: 'The run also makes the commands of these apps ready for a terminal.',
  profile_path_unavailable: 'Endstate could not make the commands of these apps ready for a terminal.',
  user_bin_not_on_path: 'A terminal does not find the commands of these apps yet. Add the folder ~/.local/bin to your PATH.',

  // Extensions of editors and command-line tools.
  additions_unread: ({ message }, name) => (name ? `Endstate could not read all extensions or tools of ${name}.` : plainSentences(message) || 'Endstate could not read a list of extensions or tools.'),
  additions_gone: said('A folder in which an earlier save found extensions or tools is gone, so they are not in the save.'),
  additions_not_carried: 'You added some things that a save does not hold. It leaves out the extensions of other profiles of an editor, the tools of pnpm, Yarn and Bun, and what was added to a tool itself.',
  additions_refused: 'Some extensions or tools have a name that Endstate does not know how to read, so they are not in the save.',
  additions_limit: 'You have more extensions and tools than a save holds, so some are not in it.',
  additions_shop_asked: 'Endstate asked the public shops of npm and Python for some names of tools.',
  additions_are_programs: 'Extensions and tools come from their makers, and can do whatever you can do on this computer.',

  // A save.
  settings_catalog_unavailable: NO_CATALOGUE,
  winget_source_unavailable: 'Endstate could not read the apps of Winget.',
  store_source_unavailable: 'Endstate could not read the apps of the Microsoft Store.',
  capture_source_unavailable: ({ driver, source }) => `Endstate could not read the apps of ${sourceName(driver ?? source ?? '') || 'one of the places with apps'}.`,
  winget_details_unavailable: 'Winget named its apps without their details, so Endstate cannot say which of the installed programs belong to them. An app can be in the list twice.',
  inventory_union_skipped: 'Endstate left out the programs that no package manager has, because it could not tell them from the others.',
  ordinary_discovery_failed: 'Endstate could not read the lists of apps on this computer. The save has the apps that Endstate installed.',
  snap_command_evidence_unavailable: 'Some Snap apps say too little of themselves, so they are not in the save.',
  capture_app_unreadable: ({ ref }) => `Endstate could not read ${ref ? quotedName(ref) : 'one of the apps'}, so it is not in the save.`,
  capture_cask_unreadable: 'Homebrew could not read some of its apps. Nothing is missing from the save. Such an app can be in it twice, and another Mac can get another app of the same name.',
  settings_not_saved: (_, name) => `Not all ${settingsOf(name)} could be saved.`,
  config_secret_scope_conflict: (_, name) => `Some ${settingsOf(name)} are not in the save, because they can hold private data.`,
  desktop_settings_not_read: 'The settings of your desktop are not in the save. Open Endstate from that desktop to save them.',
  settings_path_unavailable: 'Endstate could not find the place of some settings, so they are not in the save.',
  settings_path_unreadable: 'Some settings are there, and Endstate could not read them.',
  settings_path_unsafe: 'Some settings are a link, not an ordinary file, or too large, so they are not in the save.',
  settings_content_unsupported: 'Some settings hold something that Endstate cannot save yet.',
  input_provenance_unavailable: causeOr('Endstate left out a package or a part of your Home Manager configuration, because it has no address that another computer can use, or one with a password in it.'),
  pin_not_supported: 'The save has no fixed versions, because the package managers here cannot install one.',
  store_version_unpinned: 'Apps of the Microsoft Store come back in their newest version, and not in the one of today.',
  home_manager_ownership_preserved: 'The save keeps your earlier Home Manager settings. Those that Endstate found beside them are not in it.',
  home_manager_provenance_unavailable: 'Endstate could not read your Home Manager configuration.',
  home_manager_registry_unavailable: 'Endstate could not open its own list of settings, so it cannot save those of installed apps.',
  historical_settings_omitted: causeOr('Settings that an earlier save recorded for Home Manager are not in the file.'),
  uncertain_match: said('An app looks like another one in the save, and nothing proves that they are the same.'),
  uncertain_match_left_out: said('An app here looks like one that you left out, so it is not in the save.'),
  excluded_same_app_left_out: said('An app left the save too, because it is the same as one that you left out.'),
  excluded_preferences_left_out: 'Some preferences are not in the file, because they belong to an app that you left out.',
  excluded_settings_kept: 'Settings of an app that you left out are in the file, because an app in it uses them too.',
  left_out_joined: said('An app that you left out is the same as one in the save, so it stays there.'),
  pinned_version_kept: said('The save keeps its version of an app. This computer has another version of it, or has it from another source.'),
  pinned_version_dropped: said('The save has no fixed version of an app any more. This computer has another version of it, or has it from another source.'),
  earlier_settings_left_out: causeOr('Some earlier settings are no longer in the save.'),
  earlier_settings_kept: 'The save still has earlier settings that Endstate does not save any more.',
  earlier_settings_unchecked: causeOr('The save has files that Endstate could not check for passwords and logins.'),
  earlier_settings_not_found: 'Endstate found no settings of an app on this computer, so the save keeps the earlier ones.',
};

/** Whether this version has words for a code. */
export const knowsWarning = (code: string): boolean => ownEntry(WORDS, code) !== undefined || knownReason(code) !== undefined;

/** Whether the screen counts what this warning counts. Then the number of the engine is not in the details either. */
export const isCountedHere = ({ code, moduleId }: CommandWarning): boolean => !moduleId && (code === 'restore_entries_not_selected' || code === 'only_settings_left_out');

/** What a person reads of a warning. Never a code, and never a sentence for a terminal. */
export function warningWords(warning: CommandWarning, nameOf: NameOf = () => undefined): string {
  const words = ownEntry(WORDS, warning.code);
  const name = nameOf(warning) ?? (warning.moduleId ? quotedName(moduleName(warning.moduleId)) : undefined);
  if (words !== undefined) return oneLine(typeof words === 'string' ? words : words(warning, name));
  // The engine warns with the reason of a row too: once for each app whose preferences have it.
  const cause = causeSaid(warning.code, warning.message);
  if (cause !== undefined) return cause;
  const reason = knownReason(warning.code);
  return reason === undefined ? engineSentence(warning.message) : [`Some settings${name ? ` of ${name}` : ''} stay as they are.`, reason, nextStep(warning.code)].filter(Boolean).join(' ');
}
