/**
 * The apps of a setup, each in one group, from the answer of the engine and the choices of the person. What a box
 * stands for and what a run does is decided in `lib/setup-look`. Here it only gets its place and its words.
 */

import type { ApplyAction, DestinationChoice, DestinationChoices, MappingFacts } from '@/types';
import { administratorStep, isSystemPackageReason, needsAdministrator, waitsForAdministrator } from '@/lib/administrator-step';
import { formatAppIdentity } from '@/lib/app-identity';
import { isPart } from '@/lib/app-part';
import { iconOf } from '@/lib/known-apps';
import { descriptionOf, lookOf, type AppLook } from '@/lib/app-look';
import { entriesOf, entriesOfApp, modulesOf, networkPlaceOf, sourcesOf, waitsForYes, THIS_APP_TEXT } from '@/lib/join-apps';
import { isPlainSet } from '@/lib/plain-files';
import { additionId, isExtension } from '@/lib/additions';
import { appModuleKey } from '@/lib/settings-kind';
import { waitsForSetup, type AppBox } from '@/lib/setup-choices';
import type { SettingsLine, SetupAnswer, SetupScreen } from '@/lib/setup-look';
import { cannotSeeWhether, engineNote, programIdentity, programNames, NEEDS_SETUP, skippedReason } from '@/lib/setup-reasons';
import { appDifference, type AppLine } from '@/lib/setup-rows';
import { asLine, briefNames, oneLine, plainName, quotedName, withQuotedTexts } from '@/lib/setup-text';
import { NO_REASON } from '@/lib/engine-sentence';
import { LEAVE_OUT, type SetupChoice, type SetupGroup, type SetupLine, type SetupOption, type SetupRow, TAKE_BACK } from './rows';
import { ownEntry } from '@/lib/own-entry';
import { sourceName } from '@/lib/source-names';

/** One app, with what a press on it changes. */
export interface AppRow extends SetupRow {
  /** What the engine says of it. */
  action: ApplyAction;
  box?: AppBox;
  /** What the engine calls the app of the file. A choice belongs to it. */
  sourceId?: string;
  also?: AppRow[];
  /** The extensions of this editor, as `--install-added` calls them. */
  extensions?: string[];
  /** It comes in place of another app and has the icon of that one, because Endstate knows none of its own. */
  hasOldIcon?: boolean;
}

/**
 * From the start of a run an app that comes in place of another one has its own icon. Before that it has the one of the app
 * that was saved, so that a person finds it.
 */
export function asComes<Row extends AppRow>(row: Row): Row {
  if (!row.replacement) return row;
  const own = row.choice?.options.find(({ id }) => id === row.choice?.chosen)?.icon ?? iconOf({ refs: entriesOf(row.action).map(({ ref }) => ref), name: row.name });
  return own ? { ...row, icon: own } : { ...row, hasOldIcon: true };
}

const ALLOW_PART = 'allow-part';
const ALLOW_LICENCE = 'allow-licence';
const OTHER = 'other:';

const isAllowed = (saved: DestinationChoice | undefined, what: 'allowLossy' | 'allowUnfree'): boolean =>
  !!saved && what in saved && (saved as Record<string, unknown>)[what] === true;

/** What the engine gets for an option. Null takes the saved choice away. */
export function matchOf(option: string, saved: DestinationChoice | undefined): DestinationChoice | null {
  if (option === LEAVE_OUT) return { skip: true };
  if (option === ALLOW_PART) return isAllowed(saved, 'allowUnfree') ? { allowLossy: true, allowUnfree: true } : { allowLossy: true };
  if (option === ALLOW_LICENCE) return isAllowed(saved, 'allowLossy') ? { allowUnfree: true, allowLossy: true } : { allowUnfree: true };
  return option.startsWith(OTHER) ? { alternative: option.slice(OTHER.length) } : null;
}

const factsOf = (facts: MappingFacts | undefined): Partial<SetupOption> => ({
  what: oneLine(facts?.what) || undefined, lose: oneLine(facts?.lose) || undefined, need: oneLine(facts?.need) || undefined,
  todo: oneLine(facts?.do) || undefined, risk: oneLine(facts?.risk) || undefined,
});

/** The question of the engine for an app whose name is all that fits. It has no field for that. */
const BY_NAME = /^Is this the app that you had\? */;

/** A part of the app, or the app from another place, has the picture that the app itself has. */
const withPicture = (choice: SetupChoice, icon: string | undefined): SetupChoice => (!icon ? choice : {
  ...choice, options: choice.options.map((option) => (!option.icon && (option.same || option.part || option.licence) ? { ...option, icon } : option)),
});

/** What a person can choose for an app, and the question that it answers. */
interface Question { group: 'replace' | 'licence' | 'self' | 'out'; choice: SetupChoice }

function questionOf(row: ApplyAction, name: string, saved: DestinationChoice | undefined, system: string, note: string | null): Question | undefined {
  const { mapping } = row;
  if (!mapping?.sourceId) return undefined;
  const code = mapping.reason ?? row.reason;
  // The save has no package for it, so an offer of the app itself comes with the reason to ask.
  const doubts = ({ sameApp, note: why }: { sameApp?: boolean; note?: string }) => code === 'no_package_identity' && !!sameApp && !!oneLine(why);
  const options: SetupOption[] = (mapping.suggestions ?? []).map((other) => ({
    id: `${OTHER}${other.id}`, name: oneLine(other.name) || other.id,
    icon: lookOf(other).icon ?? iconOf({ refs: other.install?.ref ? [other.install.ref] : [], name: oneLine(other.name) }),
    ...(doubts(other) ? { doubt: oneLine(oneLine(other.note).replace(BY_NAME, '')), ...(BY_NAME.test(oneLine(other.note)) ? { byName: true } : {}) } : { note: oneLine(other.note) || undefined }),
    ...factsOf(other.facts), ...(other.sameApp ? { same: true } : {}), ...(other.installed ? { here: true } : needsAdministrator(other.install) ? { administrator: true } : {}),
  }));
  const isLeftOut = !!saved && 'skip' in saved;
  const taken = saved && 'alternative' in saved ? `${OTHER}${saved.alternative}` : null;
  const hasPart = code === 'consent_required' || isAllowed(saved, 'allowLossy');
  if (hasPart) options.unshift({ id: ALLOW_PART, name, part: true, note: note ?? undefined, ...factsOf(mapping.facts) });

  if (code === 'unfree_consent_required' || (mapping.requiresUnfree && isAllowed(saved, 'allowUnfree'))) {
    const licence: SetupOption = { id: ALLOW_LICENCE, name, licence: true, note: note ?? undefined };
    return { group: 'licence', choice: { title: 'Not open source', options: [licence], chosen: isAllowed(saved, 'allowUnfree') ? ALLOW_LICENCE : null } };
  }
  if (code === 'excluded_by_profile' && options.length === 0) {
    return { group: 'out', choice: { title: 'You turned it off', options: [{ id: TAKE_BACK, name }], chosen: LEAVE_OUT } };
  }
  const asks = hasPart || isLeftOut || !!taken || (row.status === 'skipped' && options.length > 0);
  if (!asks || options.length === 0) return undefined;
  const chosen = isLeftOut ? LEAVE_OUT : taken && options.some(({ id }) => id === taken) ? taken : isAllowed(saved, 'allowLossy') ? ALLOW_PART : null;
  const title = code === 'alternative_not_available' ? 'What you chose before is not there any more'
    : hasPart ? `Only part of it runs on ${system}`
      : options.some(({ byName }) => byName) ? (options.length === 1 ? 'Is this the app that you had?' : 'Is one of these the app that you had?')
        : options.every(({ same }) => same) ? 'It’s the same app' : `It doesn’t run on ${system} by itself`;
  // While another choice stands, the engine does not say what the app itself would do here.
  const canTakeBack = chosen !== null && !hasPart;
  return { group: mapping.outcome === 'elsewhere' && chosen === null ? 'self' : 'replace', choice: { title, options, chosen, ...(canTakeBack ? { canTakeBack } : {}) } };
}

const NOT_FOR_HERE = new Set(['not_needed', 'no_match']);

/** The engine plans an app that the person gets themselves as `to_install` too. No run installs it. */
const comesAlone = ({ driver, reason, status }: ApplyAction): boolean => status === 'to_install' && driver !== 'manual' && reason !== 'manual_required';

/** Whether an app cannot come before the one-time setup of its package manager. */
export const needsSetup = ({ action }: Pick<AppRow, 'action'>): boolean => {
  const entries = entriesOf(action);
  return entries.some(waitsForSetup) && !entries.some((entry) => comesAlone(entry) || entry.reason === 'not_checked');
};

/** The run gets it, also when nobody asked its source yet. */
const isGot = (entry: ApplyAction): boolean => comesAlone(entry) || entry.reason === 'not_checked';
/** No run installs it. It only looks at its place on a network. */
const isOnlyLookedFor = (row: ApplyAction): boolean => {
  const entries = entriesOf(row);
  return entries.some((entry) => networkPlaceOf(entry) !== undefined) && !entries.some((entry) => isGot(entry) || waitsForSetup(entry));
};

/** An app whose package manager is not set up here. An older engine does not say that a setup can change that. */
const BEHIND_SETUP: Record<AppRowsInput['setup'], SetupGroup> = { asked: 'ready', waits: 'setup', none: 'self' };

/** Where an app stands that nobody answered a question for. */
function groupOf(row: ApplyAction, box: AppBox | undefined, question: Question | undefined, setup: AppRowsInput['setup']): SetupGroup {
  const { mapping, status } = row;
  const code = mapping?.reason ?? row.reason;
  if (row.thisApp || status === 'present' || status === 'installed') return 'here';
  const entries = entriesOf(row);
  // One package of an app can fail while the run still gets another one.
  if (entries.some(isGot)) return box && !box.startsTicked ? 'look' : 'ready';
  if (box && entries.some(waitsForYes)) return 'look';
  if (entries.some(waitsForSetup)) return BEHIND_SETUP[setup];
  if (status === 'failed') return 'unchecked';
  if (code === 'excluded_by_profile') return 'out';
  // The question is answered, and what the person chose does not come with the run.
  if (question && !isSystemPackageReason(code)) return question.group;
  if (row.driver === 'manual' || mapping?.outcome === 'elsewhere' || code === 'manual_required' || waitsForAdministrator(row)) return 'self';
  if (code === 'duplicate_package' || (mapping?.outcome && NOT_FOR_HERE.has(mapping.outcome))) return 'behind';
  // A code that this app does not know, and an outcome that is absent, say as little as `unknown`. The note says it.
  return code?.startsWith('unsupported_on_') && mapping?.outcome !== 'unknown' ? 'behind' : 'unknown';
}

/** Where an app from an unusual place stands once the person ticked it. */
function afterYes(row: ApplyAction, setup: AppRowsInput['setup']): SetupGroup {
  const entries = entriesOf(row);
  if (isOnlyLookedFor(row)) return 'self';
  if (!entries.some(isGot) && entries.some(waitsForSetup)) return BEHIND_SETUP[setup];
  return row.status === 'failed' && !entries.some(isGot) ? 'unchecked' : 'ready';
}

/** The label is what stands before the first colon. The engine and `appBlocks` write these lines, one fact each. */
function lineOf(text: string, notable: boolean): SetupLine {
  const at = text.indexOf(': ');
  return { label: text.slice(0, at), text: text.slice(at + 2), ...(notable ? { notable } : {}) };
}

/** What the package manager of this system says that it would do for an app. */
function systemLines({ mapping }: ApplyAction, actions: readonly ApplyAction[]): SetupLine[] {
  const native = mapping?.native;
  if (!native) return [];
  const group = native.simulationGroup;
  const lead = actions.map((action) => action.mapping?.native).find((other) => other && other.ref === group)?.package;
  const line = (label: string, ...texts: Array<string | false | undefined>) => texts.filter(Boolean).map((text) => ({ label, text: text as string }));
  return [
    ...line('System package', [native.package, native.distribution, native.release, native.architecture].filter(Boolean).join(' · ')),
    ...line('Installer', native.transport),
    ...line('Conflicts with', ...native.replaces ?? []),
    ...line('Checked', native.simulation && (native.simulation === 'complete' ? 'These are the changes that the system expects' : 'The system could not name every change')),
    ...line('Together', group && (group === native.ref ? 'Its changes hold those of all system packages here' : `${lead || group} has the changes of all system packages here`)),
    ...line('Changes', ...(native.effects ?? []).map(({ action, packageId }) => `${action} ${packageId}`)),
    ...line('Restart needed', ...native.restarts ?? []),
  ];
}

type Settings = SettingsLine;

/** The engine writes no settings of an app that is open, because the app would write over them. */
const OPEN: ReadonlySet<string | null | undefined> = new Set(['app_running', 'process_observation_failed']);
/** The app of these settings has to be closed first, or a part of them stays as it is. */
export const waitsForClose = ({ ticked, note, captures, preferences }: Settings): boolean =>
  ticked && !note && [...captures, ...preferences].some(({ selected, reason }) => selected !== false && OPEN.has(reason));

/** The engine could not see whether the app is open, so to close it is no help. */
export const isUnseen = (row: Settings): boolean => waitsForClose(row) && ![...row.captures, ...row.preferences].some(({ selected, reason }) => selected !== false && reason === 'app_running');

/** The person has to do something first, or a part of them stays as it is. */
const waits = (row: Settings): boolean => waitsForClose(row) || !!row.needsVersion || !!row.needsStart;

/**
 * A tick can stand on settings that no run brings: their app is not in it or is open, or something else writes to their
 * place. When the engine has a word for the plain files, they come as it says.
 */
export const comesAlong = (row: Settings): boolean =>
  row.ticked && !row.note && !row.clashes && (!waits(row) || (row.entries > 0 && !row.captures.some(isPlainSet)) || [...row.captures, ...row.preferences].some(({ selected, status }) => selected !== false && status === 'planned'));

/** Something of them comes, and the rest waits for the person. No line and no button counts these with settings that simply come. */
export const comesInPart = (row: Settings): boolean => comesAlong(row) && waits(row);

/** What happens to the settings of an app in this run. */
function settingsWord(row: ApplyAction, answer: AppRowsInput['answer'], settings: SetupScreen['settings'], restores: boolean): string | undefined {
  const keys = new Set(entriesOf(row).flatMap((entry) => [entry.id, ...modulesOf(entry, answer).map(appModuleKey)]));
  const own = settings.filter(({ id, preferences }) => keys.has(appModuleKey(id)) || preferences.some(({ appId }) => keys.has(appId)));
  if (own.length === 0) return undefined;
  const coming = own.filter(comesAlong);
  const open = own.filter(waitsForClose);
  const isHidden = open.length > 0 && open.every(isUnseen);
  if (coming.length > 0 && restores) {
    if (isHidden) return `Some of them come along. ${CANNOT_SEE}`;
    const first = open.length > 0 ? 'close the app first' : own.some(({ needsStart }) => needsStart) ? 'start the app once, then set up again' : own.some(({ needsVersion }) => needsVersion) && 'choose a version first';
    return first ? `Some of them come along. For the others, ${first}.`
      : asLine(coming.find(({ partly }) => partly)?.partly ?? (own.some(({ stays, works }) => stays || !works) ? 'Some of them come along, and the others stay in the save' : 'Come along in this run'));
  }
  if (restores && open.length > 0) return isHidden ? CANNOT_SEE : CLOSE_FIRST;
  if (restores && own.some(({ needsStart }) => needsStart)) return START_FIRST;
  if (restores && own.some(({ needsVersion }) => needsVersion)) return CHOOSE_FIRST;
  if (restores && own.some(({ clashes }) => clashes)) return settings.filter(({ clashes }) => clashes).length > 1 ? CLASHES : CLASHES_WITH_SETUP;
  const reason = own.every(({ works }) => !works) && own[0].why;
  return reason || 'Can come along';
}

const CANNOT_SEE = cannotSeeWhether('the app');
const CLOSE_FIRST = 'Close the app first. Then they come along.';
const START_FIRST = 'Start the app once, then set up again';
const CHOOSE_FIRST = 'Choose a version first. Then they come along.';
const CLASHES = 'Other settings here write to the same place. Leave one of them out.';
export const CLASHES_WITH_SETUP = 'They stay as they are, because this setup writes to the same place itself';

export interface AppRowsInput {
  screen: Pick<SetupScreen, 'blocks' | 'settings'>;
  /** What the one-time setup of a package manager does: this run asks for it, or it waits for the person. */
  setup: 'none' | 'asked' | 'waits';
  answer: Pick<SetupAnswer, 'actions' | 'additions' | 'configModuleMap' | 'packageModuleMap' | 'savedApps'>;
  /** The saved choices, by source. Absent when this engine takes none, so there is nothing to choose. */
  matches?: DestinationChoices;
  /** What the save itself knows of an app, by its packages or its name. */
  looks?: (refs: ReadonlyArray<string | null | undefined>, name: string) => AppLook | undefined;
  /** The name of the system here. */
  system: string;
  restores: boolean;
  /** The actions came from a live run. */
  live?: boolean;
}

/** The groups of the apps that a package manager has. */
// nosemgrep: ep-word-set-hint-js -- groups of this screen, not free text
const FROM_A_SOURCE: ReadonlySet<SetupGroup> = new Set(['ready', 'look', 'here', 'unchecked', 'setup']);

/** What the one-time setup means for a run that changes nothing, or that can ask for it. */
export const setupIn = ({ state }: SetupScreen['backendSetup'], canAsk = true): AppRowsInput['setup'] =>
  (state === 'none' ? 'none' : state === 'can-set-up' && canAsk ? 'asked' : 'waits');

/** Every app of the setup once. A row that the engine made for settings is no app. */
export function appRows({ screen, setup, answer, matches, looks, system, restores, live }: AppRowsInput): AppRow[] {
  const programs = programNames(answer.actions);
  const seen = new Map<string, number>();

  /** The answer comes first, then the save, then what Endstate knows of the apps on this computer. */
  const lookOfRow = (row: ApplyAction, name: string): AppLook & Pick<SetupRow, 'part'> => {
    const refs = entriesOf(row).map(({ ref }) => ref);
    const said = lookOf(row);
    const saved = looks?.(refs, name);
    return {
      icon: said.icon ?? saved?.icon ?? iconOf({ refs, name }), maker: said.maker ?? saved?.maker, ...descriptionOf(said, saved),
      ...(said.part || saved?.part || isPart(undefined, name, ...refs) ? { part: true } : {}),
    };
  };

  const rowOf = ({ event, row, name, notes, box, showsBox }: AppLine, first: AppLine): AppRow => {
    const count = (seen.get(row.id) ?? 0) + 1;
    seen.set(row.id, count);
    const { mapping } = row;
    const saved = ownEntry(matches, mapping?.sourceId);
    const said = row.status === 'skipped' ? skippedReason(row, answer.actions, setup !== 'none') : [];
    const question = matches ? questionOf(row, name, saved, system, engineNote(row, programs)) : undefined;
    const home = groupOf(row, box, question, setup);
    const waits = entriesOf(row).some(waitsForYes);
    const isOff = !!box && !box.ticked;
    const group = home === 'look' ? (isOff ? 'look' : afterYes(row, setup)) : isOff && home !== 'here' ? 'out' : home;
    const place = question && question.choice.chosen !== null && question.group !== 'out' ? question.group : home;
    // What the question says already is no note as well.
    const isAsked = question?.group === 'replace' || question?.group === 'licence';
    // The word beside the name or the title of its group says it, so that one reason is no note as well.
    const isBehindSetup = !row.thisApp && setup !== 'none' && ['ready', 'setup'].includes(home) && needsSetup({ action: row });
    // The sentence of the engine is one of the lines.
    const message = withQuotedTexts(row.message, row, oneLine);
    const isTold = !!message && !!event.secondary?.endsWith(withQuotedTexts(row.message, row, (text) => asLine(oneLine(text))));
    const step = administratorStep(row);
    // The question does not say why the program that answers it stays out. Its own note stands with the choice.
    const why = !isAsked ? said : isSystemPackageReason(mapping?.reason ?? row.reason ?? undefined) ? said.slice(0, 1) : [];
    const note = [
      // The step says the reason itself, at the end, where its command follows.
      ...why.slice(step ? 1 : 0).filter((text) => (!isBehindSetup || text !== NEEDS_SETUP) && !(home === 'self' && text === NO_REASON && (mapping?.facts?.do || row.manual?.instructions))),
      ...(home === 'self' ? [oneLine(mapping?.facts?.do), plainName(row.manual?.instructions) && `The setup says: ${quotedName(row.manual?.instructions)}`] : []),
      ...(goesWith(first, row)),
      step?.text,
    ].filter(Boolean);
    // An app that is here has a tick only when that is not the usual one, and a replacement is left out where it was chosen.
    // Everything else that the run asks for shows its tick, also when it cannot come yet.
    const canTick = home === 'look' || (home === 'here' ? !!box && (isOff || !box.startsTicked) : isOff || !question);
    const also = (row.carried ?? []).map((carried) => carriedRow(carried, group));
    const look = lookOfRow(row, name);
    const itsIds = new Set(entriesOf(row).flatMap((entry) => [entry.id, ...modulesOf(entry, answer)]).map(appModuleKey));
    const extensions = (answer.additions ?? []).filter((one) => isExtension(one) && !!one.app && itsIds.has(appModuleKey(one.app)));
    const isHere = extensions.filter(({ status }) => status === 'present').length;
    return {
      key: count === 1 ? row.id : `${row.id} ${count}`,
      action: row, name, group, ...(place === group ? {} : { home: place }), box, sourceId: mapping?.sourceId, ...look,
      ...((group === 'ready' || group === 'here' || (live && row.addedOnFailure)) && appDifference(row, answer.savedApps, live)),
      what: oneLine(mapping?.facts?.what) || undefined,
      word: row.thisApp ? THIS_APP_TEXT.replace(/\.$/, '') : isBehindSetup && home === 'ready' ? 'Needs the one-time setup first'
        // The title of its group says that the look failed. Only a reason is news.
        : row.status === 'failed' && !/(^|· )Couldn't check this \w+$/.test(event.secondary ?? '') && !isTold ? event.secondary : undefined,
      lines: [
        ...(also.length > 0 ? [{ label: 'Comes with it', text: also.map(({ name: other }) => quotedName(other)).join(', ') }] : []),
        ...notes.filter((text) => !said.includes(text) && text.includes(': ')).map((text) => lineOf(text, waits && !/^(Package|Version): /.test(text))),
        ...systemLines(row, answer.actions ?? []),
        ...(extensions.length > 0 ? [{ label: 'Extensions', text: `${extensions.length} in this save${!live && isHere > 0 ? `, ${isHere === extensions.length ? 'all' : isHere} here already` : ''}` }] : []),
        // The words of the row are plain. What the package manager says itself stands with the other facts.
        ...(row.status === 'failed' && message ? [{ label: 'Message', text: message }] : []),
      ],
      settings: settingsWord(row, answer, screen.settings, restores),
      ticked: showsBox && canTick ? !isOff : undefined,
      choice: question && withPicture(question.choice, look.icon),
      note: note.length > 0 ? note.join('\n') : undefined,
      ...(step ? { command: step.command, checksAgain: true } : {}),
      link: pageOf(row.manual?.launch),
      ...(home === 'behind' && mapping?.outcome === 'not_needed' ? { needless: true } : {}),
      ...(home === 'behind' && mapping?.outcome === 'no_match' ? { unmade: true } : {}),
      ...(FROM_A_SOURCE.has(home) ? { source: sourcesOf(row).map(sourceName).join(' and ') || undefined } : {}),
      ...(isOnlyLookedFor(row) ? { looksFor: true } : {}),
      ...(also.length > 0 ? { also } : {}),
      ...(extensions.length > 0 ? { extensions: extensions.map(additionId) } : {}),
    };
  };
  /** An app that comes with another one. Only a choice that the person made for it is left to change. */
  const carriedRow = (row: ApplyAction, group: SetupGroup): AppRow => {
    const count = (seen.get(row.id) ?? 0) + 1;
    seen.set(row.id, count);
    const lead = entriesOfApp(row).find(({ mapping }) => ownEntry(matches, mapping?.sourceId)) ?? row;
    const name = programIdentity(row).name || formatAppIdentity(row.id);
    const saved = ownEntry(matches, lead.mapping?.sourceId);
    const question = matches && saved ? questionOf(lead, name, saved, system, null) : undefined;
    const choice = question && question.choice.chosen !== null && question.choice.chosen !== LEAVE_OUT ? question.choice : undefined;
    return { key: count === 1 ? row.id : `${row.id} ${count}`, action: row, name, group, home: 'replace', sourceId: lead.mapping?.sourceId, ...lookOfRow(row, name), lines: [], ...(choice ? { choice } : {}) };
  };
  const rows = screen.blocks.flatMap((block) => block.filter(({ row }) => !row.standsFor).map((line) => rowOf(line, block[0])));
  const names = briefNames(rows.map(({ name }) => name));
  return rows.map((row, at) => (names[at] === row.name ? row : { ...row, name: names[at], ...(row.choice ? { choice: { ...row.choice, options: row.choice.options.map((option) => (option.name === row.name ? { ...option, name: names[at] } : option)) } } : {}) }));
}

/** The address of a page as it opens. The button names its host, so both have to come from one reading of what the setup wrote. */
function pageOf(launch: string | undefined): string | undefined {
  if (!launch) return undefined;
  try {
    const page = new URL(launch);
    return page.protocol === 'https:' ? page.href : undefined;
  } catch {
    return undefined;
  }
}

/** Rows that share a box: the box stands on the first of them. */
const goesWith = (first: AppLine, row: ApplyAction): string[] => (first.row === row ? [] : [`Goes with ${quotedName(first.name)}`]);

/** The rows as they are once the engine knows these choices. Until it looked, only the choice itself is new. */
export const withPicks = (rows: AppRow[], picks: ReadonlyMap<string, string>): AppRow[] =>
  (picks.size === 0 ? rows : rows.map((row) => ({
    ...row,
    ...(row.choice && picks.has(row.key) ? { choice: { ...row.choice, chosen: picks.get(row.key)! } } : {}),
    ...(row.also ? { also: withPicks(row.also, picks) } : {}),
  })));
