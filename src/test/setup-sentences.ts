/**
 * Every sentence and count of the setup screens, and when it is true (`sentences.ts` says how to read it). The generated walks of `App.setup-generated.test.tsx` hold the screens to it. The notice of the one-time setup of a
 * package manager, the undo pages, and what the engine says itself are not here.
 */

import { readerOf, type Reading, type Said, type Words } from './sentences';

/** Where an app stands when the person ticks and chooses nothing. */
export type Home = 'ready' | 'here' | 'unchecked' | 'look' | 'replace' | 'licence' | 'setup' | 'self' | 'behind' | 'unknown';
/** How it ended for an app that the run was to install. */
export type End = 'installed' | 'restart' | 'failed' | 'here-after-failure' | 'no' | 'denied' | 'unsaid';
export type State = Home | 'absent' | 'out' | 'installed' | 'restart' | 'flawed' | 'failed' | 'noyes' | 'unclear';

/** What is true of one app: on this computer, in what the person ticked and chose, and in how its run ended. */
export interface ModelApp {
  name: string;
  /** Apps that lead to the same package, so they come with this one or not at all. */
  also: string[];
  home: Home;
  /** The person took it away, or gave it. Absent while there is nothing to tick. */
  ticked?: boolean;
  /** The answer to its question. */
  answer?: 'taken' | 'left';
  /** The engine names other apps for it, also after a no. */
  offers: boolean;
  /** The answer shows a replacement. Its original name is optional. */
  replacement?: { original?: string };
  /** The answer says that some parts or features do not come. */
  less?: boolean;
  /** Nobody could look at it, so nobody knows whether it can come. */
  unseen: boolean;
  /** No run installs it. A run can look at its place on a network. */
  network: boolean;
  /** That place has it. */
  found: boolean;
  /** Its package manager must be set up once, and a run does that after a yes. */
  oneTime?: boolean;
  /** What the run would make of it. */
  end: End;
  /** What the engine said of it so far, while a run works. */
  now?: 'busy' | 'ended' | 'here';
}

export interface ModelSet {
  name: string;
  /** Of an app, or of the computer. */
  kind: 'app' | 'desktop';
  ticked: boolean;
  /** What this run brings of it, when it is ticked. 'some': its files, and the rest once the run installs an app that nobody could look at. */
  comes: 'all' | 'some' | 'part' | 'none';
  /** The engine can bring it back, at the latest when its app is ticked. */
  works: boolean;
  /** Its app is open, so the engine leaves its settings as they are. */
  open: boolean;
  /** Other ticked settings write to the same place, so the engine brings neither. */
  clashes: boolean;
  /** A run brings it also without the one-time setup of a package manager. */
  withoutSetup: boolean;
  /** The engine wrote nothing of it, and its answer says so. Without it, plain files can be there. */
  passed: boolean;
  /** The run was to bring it, and it or a part of it is not there. */
  lost: boolean;
  /** Another part of it is there, or has a reason of its own for staying out. */
  lostPart?: boolean;
  /** What does not come without its app was to come, and the app is not on this computer after the run. */
  missesApp?: boolean;
  /** The run tried and failed to install its app. */
  installFailed?: boolean;
  /** It has plain files, and the engine does not compare those with the version of the app here. */
  unchecked?: boolean;
  /** How the plain files of it end, by name. Each of them ends alone. */
  files?: readonly PlainFile[];
  /** Some of it is no file: the list after the run has a row for each of these. */
  hasRows?: boolean;
  /** The engine names an app of it, and that app has a box without a tick. */
  noTick?: boolean;
}

/** A plain file of the setup, and what a run makes of it. */
export interface PlainFile { name: string; end: 'restored' | 'skipped_up_to_date' | 'skipped_missing_source' | 'failed'; /** The app that only the setup names for it. */ calls?: string }

export interface World {
  when: 'before' | 'during' | 'after' | 'broken';
  from: string;
  system: string;
  windows: boolean;
  apps: ModelApp[];
  sets: ModelSet[];
  /** The person wants the settings. */
  restores: boolean;
  /** The files that the setup writes itself, and whether the person wants them. */
  own: readonly PlainFile[];
  ownTicked: boolean;
  /** After a yes to the one-time setup: whether that worked. */
  setUp?: boolean;
  /** The person said yes to the one-time setup, before a run. */
  saidYes?: boolean;
  /** The engine ended with a word that says nothing of how it went. */
  unclear: boolean;
  /** The engine says how each part of the run ended, and that an error stopped it. */
  stopped: boolean;
}

/** What a sentence says, with the words that it leaves open. */

export type Place = keyof typeof PLACES;
export const PLACES = {
  heading: 'Title',
  line: 'Line below the title',
  differences: 'App differences below the title',
  count: 'Counts below the apps',
  group: 'Title of a group in the list',
  app: 'Below an app, on its card and for a screen reader',
  tick: 'Tick of an app',
  settings: 'Settings, in their box or line',
  own: 'Files of the setup, in their box or line',
  button: 'Buttons',
  left: 'Left for you',
  way: 'Above the buttons after a run',
} as const;

export interface Sentence extends Words<Place> {
  holds: (world: World, said: Said, app?: ModelApp) => boolean;
  /** The screen may not leave it out while this holds. */
  must?: (world: World) => boolean;
}

/** The state of an app before a run. */
export function stateBefore({ home, ticked, answer, network, unseen }: ModelApp): State {
  if (home === 'here' || home === 'behind' || home === 'unknown') return home;
  if (home === 'replace' || home === 'licence') {
    if (answer === undefined) return home;
    return answer === 'left' || ticked === false ? 'out' : unseen ? 'unchecked' : 'ready';
  }
  if (home === 'look') return !ticked ? 'look' : network ? 'self' : unseen ? 'unchecked' : 'ready';
  return ticked === false ? 'out' : home;
}
const ENDS: Record<End, State> = { installed: 'installed', restart: 'restart', failed: 'failed', 'here-after-failure': 'flawed', no: 'noyes', denied: 'noyes', unsaid: 'unclear' };
/** The run gets it. */
export const isAsked = (app: ModelApp): boolean => ['ready', 'unchecked'].includes(stateBefore(app));
const isLookedFor = (app: ModelApp): boolean => app.network && stateBefore(app) === 'self';
/** The state of an app after a run. */
export function stateAfter(app: ModelApp): State {
  if (isAsked(app)) return ENDS[app.end];
  const before = stateBefore(app);
  return isLookedFor(app) && app.found ? 'here' : before === 'behind' || before === 'unknown' ? 'absent' : before;
}
export function stateOf(world: World, app: ModelApp): State {
  if (world.when === 'after') return stateAfter(app);
  return app.oneTime && isAsked(app) && isUndecided(world) ? 'setup' : stateBefore(app);
}

const inState = (world: World, ...states: State[]): ModelApp[] => world.apps.filter((app) => states.includes(stateOf(world, app)));
const count = (world: World, ...states: State[]): number => inState(world, ...states).length;
const isBefore = ({ when }: World): boolean => when === 'before';
const isAfter = ({ when }: World): boolean => when === 'after';
const isDuring = ({ when }: World): boolean => when === 'during';
/** The run ended with an error, and the engine did not say how each part of it went. */
const isBroken = ({ when }: World): boolean => when === 'broken';
const askedCount = (world: World): number => world.apps.filter(isAsked).length;
/** What did not end well. Several kinds of it have one count together, and the line names each. */
const MISSED: readonly State[] = ['failed', 'noyes', 'unclear', 'flawed'];
const missedKinds = (world: World): number => MISSED.filter((state) => count(world, state) > 0).length;
const hasMissed = (state: State) => (w: World, { n }: Said): boolean => isAfter(w) && n > 0 && n === count(w, state) && count(w, 'replace', 'licence') === 0;

const countDifferences = (world: World, field: 'replacement' | 'less'): number =>
  world.apps.filter(app => app[field]).length;

/** What the run can bring of the ticked settings, and what of it comes without a yes to the one-time setup. */
const bringable = ({ sets, restores }: World): ModelSet[] => (restores ? sets.filter(({ ticked, comes }) => ticked && comes !== 'none') : []);
const coming = (world: World): ModelSet[] => (asksNow(world) ? bringable(world).filter(({ withoutSetup }) => withoutSetup) : bringable(world));
/** The settings that the box is about. Those that wait for the one-time setup have a sentence of their own. */
const setsOf = (world: World): ModelSet[] => {
  const others = asksNow(world) ? world.sets.filter(({ withoutSetup }) => withoutSetup) : world.sets;
  return others.length > 0 ? others : world.sets;
};
const usable = (world: World): ModelSet[] => setsOf(world).filter(({ works }) => works);
const ownComes = ({ own, ownTicked }: World): boolean => own.length > 0 && ownTicked;
const isIdle = ({ ticked, comes, open, clashes }: ModelSet): boolean => ticked && comes === 'none' && !open && !clashes;
/** The run has something to do without the one-time setup. */
const doesOther = (world: World): boolean => world.apps.some((app) => isLookedFor(app) || (isAsked(app) && !app.oneTime)) || ownComes(world) || bringable(world).some(({ withoutSetup }) => withoutSetup);
/** The person did not say yes to it yet, so what needs it stands apart. */
const isUndecided = (world: World): boolean => isBefore(world) && !world.saidYes && doesOther(world);
/** The page asks for that yes, because a ticked app needs it. */
const asksNow = (world: World): boolean => isUndecided(world) && world.apps.some((app) => app.oneTime && isAsked(app));

/** "the settings of 2 apps and 1 desktop setting". */
export function settingsPhrase(sets: readonly ModelSet[]): string {
  const apps = sets.filter(({ kind }) => kind === 'app').length;
  const other = sets.length - apps;
  return [apps > 0 && `the settings of ${apps} ${apps === 1 ? 'app' : 'apps'}`, other > 0 && `${other} desktop ${other === 1 ? 'setting' : 'settings'}`].filter(Boolean).join(' and ');
}
const about = (sets: (world: World) => ModelSet[]) => (world: World, { settings }: Said): boolean => sets(world).length > 0 && settings === settingsPhrase(sets(world));
const listed = (names: string[]): string => (names.length > 2 ? `${names[0]} and ${names.length - 1} others` : names.join(' and '));

/** No box, or no answer, brings the app into the run. */
export const hasNoTick = ({ ticked, answer }: ModelApp): boolean => ticked === false || answer === 'left';
/**
 * Ticked settings that a run left out, all of them or a part. After a no to the one-time setup its notice says that
 * everything that needs it was left out.
 */
export const leftOut = (world: World, comes: 'none' | 'part'): ModelSet[] =>
  (isAfter(world) && world.restores ? world.sets.filter((set) => (comes === 'none' ? isIdle(set) : set.ticked && set.comes === 'part') && !(set.passed && !set.withoutSetup)) : []);
/** How many settings a list names: "Editor and 2 others" are 3. */
export const countNamed = (names: readonly string[]): number => names.reduce((sum, name) => sum + (Number(/^(\d+) others$/.exec(name)?.[1]) || 1), 0);
const areLeft = (fits: (set: ModelSet) => boolean, comes: 'none' | 'part' = 'none') => (world: World, { names }: Said): boolean => {
  const left = leftOut(world, comes).filter(fits);
  return countNamed(names) <= left.length && names.every((name) => /^\d+ others$/.test(name) || left.some((set) => set.name.replace(/ settings$/, '') === name));
};

const isWithoutApp = ({ passed, missesApp, open, clashes }: ModelSet): boolean => (passed || !!missesApp) && !open && !clashes;
/** Ticked settings of the run that are not there after it. */
export const lostIn = (world: World): ModelSet[] => (isAfter(world) ? world.sets.filter(({ lost }) => lost) : []);
const areLost = (fits: (set: ModelSet) => boolean = () => true) => (world: World, { names }: Said): boolean => {
  const lost = lostIn(world).filter(fits);
  return countNamed(names) <= lost.length && names.every((name) => /^\d+ others$/.test(name) || lost.some((set) => set.name === name));
};
/** The plain files that the run was about. It writes them without any app. */
const filesOf = (world: World): PlainFile[] => (isAfter(world)
  ? [...world.sets.filter(({ ticked }) => world.restores && ticked).flatMap(({ files = [] }) => files), ...(ownComes(world) ? world.own : [])] : []);
/** "“a.ini” and 2 more". */
const quoted = (files: readonly PlainFile[]): string => {
  const [first, second] = files.map(({ name }) => `“${name}”`);
  return files.length > 2 ? `${first} and ${files.length - 1} more` : [first, second].filter(Boolean).join(' and ');
};
const failedIn = (files: readonly PlainFile[] = []): PlainFile[] => files.filter(({ end }) => end === 'failed');
const isAbsent = ({ end }: PlainFile): boolean => end === 'skipped_missing_source';
/**
 * The files that the setup writes itself and that did not come: those for an app that it names, and the others. One of the
 * others stands alone, so it is lost also when the save does not have it and the setup can go without it.
 */
const ownLost = (world: World, isForApp: boolean): PlainFile[] =>
  (isAfter(world) && ownComes(world) ? world.own.filter((file) => !!file.calls === isForApp && (file.end === 'failed' || (!isForApp && isAbsent(file)))) : []);
/** Some files did not take their place, and only the words of the engine say why. */
const someUnwritten = (world: World): boolean => [...lostIn(world).map(({ files }) => failedIn(files)), failedIn([...ownLost(world, true), ...ownLost(world, false)])].some((group) => group.length > 0);
const isThere = ({ end }: PlainFile): boolean => end === 'restored' || end === 'skipped_up_to_date';
/** The run brought these, or a part of them, and nothing is missing. `all`: also those that were here before. */
const backIn = (world: World, all = false): ModelSet[] => (isAfter(world) && world.restores && !notAllBack(world)
  ? world.sets.filter(({ ticked, comes, files }) => ticked && comes !== 'none' && (!files || files.some((file) => (all ? isThere(file) : file.end === 'restored')))) : []);
/** One line has the names, unless something came that no such list has. */
const hasNames = (world: World): boolean => backIn(world, true).length > 0 && !ownComes(world) && !world.sets.some(({ ticked, hasRows }) => ticked && hasRows);
const forApp = (isPart: boolean) => (world: World): PlainFile[] => ownLost(world, true).filter(({ calls }) => world.own.some((file) => file.calls === calls && isThere(file)) === isPart);
/** Those that failed, app by app. */
const forAppGroups = (world: World): PlainFile[][] => [...new Set(ownLost(world, true).map(({ calls }) => calls))].map((calls) => ownLost(world, true).filter((file) => file.calls === calls));
/** The run wrote settings, and the box of the setup's own files had no tick. */
const ownLeft = (world: World): boolean => isAfter(world) && world.restores && world.sets.some(({ ticked }) => ticked) && world.own.length > 0 && !world.ownTicked;

/** The person ticked settings or the files of the setup, and they or a part of them are not there after the run. */
const notAllBack = (world: World): boolean => lostIn(world).length + leftOut(world, 'none').length + leftOut(world, 'part').length + ownLost(world, true).length + ownLost(world, false).length > 0;

/** The names of all of that: of the settings, of the apps that the setup names for its own files, and of the files that stand alone. */
const allLost = (world: World): string[] => [...new Set([
  ...[...lostIn(world), ...leftOut(world, 'none'), ...leftOut(world, 'part')].map(({ name }) => name.replace(/ settings$/, '')),
  ...ownLost(world, true).map(({ calls }) => `files for the app that the setup calls “${calls}”`), ...ownLost(world, false).map(({ name }) => `“${name}”`),
])];

/** What did not end as the person asked. */
const isTrouble = (world: World): boolean => world.unclear || world.stopped || count(world, 'failed', 'noyes', 'unclear', 'restart', 'flawed') > 0 || notAllBack(world);
/** What did not come although the person did not leave it out, and nothing here can bring it. */
const notCome = (world: World): number => count(world, 'absent');
const leftFor = (world: World): ModelApp[] => inState(world, 'failed', 'noyes', 'unclear', 'restart', 'flawed', 'unchecked', 'look', 'replace', 'licence', 'setup', 'self');
/** Something of the run changed this computer, or can have. */
const changed = (world: World): number => count(world, 'installed', 'restart', 'flawed', 'unclear');
const wantsSettings = (world: World): boolean => coming(world).length > 0 || ownComes(world);
/** The run may have written some of them, so there is something to put back. */
const wroteSettings = (world: World): boolean => coming(world).some(({ passed }) => !passed) || ownComes(world);
const changedNothing = (world: World): boolean => isAfter(world) && !world.unclear && changed(world) === 0 && !wroteSettings(world);

const STATES: Array<[State, string, string, string]> = [
  ['ready', 'ready', 'Ready', 'A run installs it'],
  ['here', 'already here', 'Already here', 'This computer had it before the run, or it is at its place on a network'],
  ['unchecked', 'not checked', 'Not checked', 'The look at it failed, and a run tries it all the same'],
  ['look', 'to look at first', 'To look at first', 'It comes from an unusual source or has a place on a network, and the person did not tick it'],
  ['replace', '{needs|need} a replacement', 'Need a replacement', 'It can come only as another app, from another source or in part, and the person did not answer yet'],
  ['licence', '{licence|licences} to accept', 'Licences to accept', 'It waits for a yes to its licence'],
  ['setup', '{needs|need} the one-time setup', 'Need the one-time setup', 'Its package manager must be set up once on this computer. A run does that after a yes, or the person does it in a terminal'],
  ['self', 'to get yourself', 'Get these yourself', 'No run installs it, and it stays in the setup'],
  ['behind', '{stays|stay} behind', 'Stay behind', 'Nothing here can bring it. After a run it is also one that was not known yet, and that the person did not leave out'],
  ['unknown', 'not known yet', 'Not known yet', 'The engine does not say whether it can come here'],
  ['out', 'turned off', 'Turned off', 'The person left it out'],
  ['installed', 'installed', 'Installed', 'The run installed it, and nothing is left to do'],
  ['restart', '{needs|need} a restart', 'Need a restart', 'It is installed, and it needs a restart of the computer'],
  ['flawed', 'installed with a problem', 'Installed with a problem', 'Its installer reported a problem, and the engine found the app here afterwards'],
  ['failed', 'didn’t install', 'Didn’t install', 'The run was to install it, and the engine says that this failed'],
  ['noyes', 'did not get your yes', 'Did not get your yes', 'The run was to install it, and its installer got a no or no answer'],
  ['unclear', 'without an answer', 'Without an answer', 'The run was to install it, and the engine says nothing of how that ended'],
];

/** An app keeps its place in the list, so that nothing moves under a tick or an answer. Only an app that the person left
 * out, and for which the engine has nothing else, goes to those that are left out. After a run each app stands where the run left it. */
const placeOf = (world: World, app: ModelApp): State => (!isBefore(world) ? stateOf(world, app) : app.oneTime && isUndecided(world) ? 'setup' : app.answer === 'left' && !app.offers ? 'out' : app.home);
const below = (world: World, ...states: State[]): ModelApp[] => world.apps.filter((app) => states.includes(placeOf(world, app)));
/** What nothing can bring has one name before and after a run. */
const same = (state: State): State[] => (state === 'behind' ? ['behind', 'absent'] : [state]);
const isShort = (world: World): boolean => STATES.filter(([state]) => count(world, ...same(state)) > 0).length > 5;

/** A tick or an answer can move an app out of these before a run, and it keeps its place below them. */
// nosemgrep: ep-word-set-hint-js -- states of a row in a test
const MOVES: ReadonlySet<State> = new Set(['ready', 'unchecked', 'look', 'replace', 'licence', 'setup', 'self']);

const one = (...states: State[]) => (world: World, _said: Said, app?: ModelApp): boolean => states.includes(stateOf(world, app!));
/** The words beside the state of an app. */
const word = (says: string, when: string, holds: (app: ModelApp, world: World) => boolean): Sentence => ({ says, where: 'app', when, holds: (world, _said, app) => holds(app!, world) });
const ended = (...ends: End[]) => (app: ModelApp, world: World): boolean => isAfter(world) && isAsked(app) && ends.includes(app.end);

const usableTogether = (w: World): boolean => usable(w).length > 0 && usable(w).length < setsOf(w).length;
/** Each fact about the settings before a run, with the settings that it is about. */
const FACTS = {
  open: (w: World) => (w.restores ? w.sets.filter(({ ticked, open }) => ticked && open) : []),
  clash: (w: World) => (w.restores ? w.sets.filter(({ clashes }) => clashes) : []),
  part: (w: World) => coming(w).filter(({ comes }) => comes === 'part'),
  idle: (w: World) => (w.restores ? w.sets.filter(isIdle) : []),
  off: (w: World) => (coming(w).length > 0 ? usable(w).filter(({ ticked }) => !ticked) : []),
  lost: (w: World) => (usableTogether(w) ? setsOf(w).filter(({ works }) => !works) : []),
  setup: (w: World) => (asksNow(w) ? bringable(w).filter(({ withoutSetup }) => !withoutSetup) : []),
};
const factsOf = (w: World): ModelSet[][] => Object.values(FACTS).map((fact) => fact(w)).filter((sets) => sets.length > 0);
const isFolded = (w: World): boolean => isBefore(w) && factsOf(w).length > 2;

export const SENTENCES: Sentence[] = [
  { says: '{n} {is|are} another app than before', where: 'differences', when: 'So many apps come in place of another app', holds: (w, { n }) => n > 0 && n === countDifferences(w, 'replacement'), must: (w) => (isBefore(w) || isAfter(w)) && countDifferences(w, 'replacement') > 0 },
  { says: '{n} {lacks|lack} something that the old one had', where: 'differences', when: 'So many apps come or came with a known loss', holds: (w, { n }) => n > 0 && n === countDifferences(w, 'less'), must: (w) => (isBefore(w) || isAfter(w)) && countDifferences(w, 'less') > 0 },
  { says: 'In place of “{name}”', where: 'app', when: 'The app replaces the named app in the save', holds: (_w, { name }, app) => app?.replacement?.original === name },
  { says: 'Replacement app', where: 'app', when: 'The app replaces an app whose saved name is unavailable', holds: (_w, _said, app) => !!app?.replacement && !app.replacement.original },
  { says: 'Would come without something the original had', where: 'app', when: 'The app has a known loss and is waiting to be installed', holds: (w, _said, app) => isBefore(w) && !!app?.less && stateOf(w, app) === 'ready' },
  { says: 'Came without something the original had', where: 'app', when: 'The app is here after an install and has a known loss', holds: (w, _said, app) => isAfter(w) && !!app?.less && ['installed', 'restart', 'flawed'].includes(stateOf(w, app)) },
  { says: 'Comes without something the original had', where: 'app', when: 'The app was already here and has a known loss', holds: (w, _said, app) => !!app?.less && stateOf(w, app) === 'here' },
  // Before a run.
  { says: '{n} {app is|apps are} ready to install', where: 'heading', when: 'A run installs so many apps. The line below the title names those that nobody could look at', holds: (w, { n }) => isBefore(w) && n === count(w, 'ready') },
  { says: '{settings} {is|are} ready', where: 'heading', when: 'A run installs no app that is known to be ready, and it brings these settings', holds: (w, said) => isBefore(w) && count(w, 'ready') === 0 && about(coming)(w, said) },
  { says: 'Some settings of {name} are ready', where: 'heading', when: 'The same, and the other settings of each of these apps wait for the person', holds: () => false },
  { says: 'The files of this setup are ready', where: 'heading', when: 'A run only writes the files of the setup', holds: (w) => isBefore(w) && count(w, 'ready') === 0 && coming(w).length === 0 && ownComes(w) },
  { says: '{n} {app|apps} could not be checked', where: 'heading', when: 'The look failed at so many apps, and nothing else is ready', holds: (w, { n }) => isBefore(w) && n === count(w, 'unchecked') && count(w, 'ready') === 0 && !wantsSettings(w) },
  { says: 'Every app is already here', where: 'heading', when: 'This computer has every app of the setup, and the run brings nothing else', holds: (w) => isBefore(w) && count(w, 'here') === w.apps.length && w.apps.length > 0 && !wantsSettings(w) },
  { says: 'Choose what to set up', where: 'heading', when: 'The person left out an app, and nothing that is ticked can start. That is also so for the files of the setup alone', holds: (w) => isBefore(w) && count(w, 'ready', 'unchecked') === 0 && count(w, 'out') > 0 && coming(w).length === 0, must: (w) => isBefore(w) && count(w, 'ready', 'unchecked') === 0 && count(w, 'out') > 0 && !wantsSettings(w) },
  { says: 'Nothing is ready to install yet', where: 'heading', when: 'A run would install no app and bring nothing else, the person left out none, and half of the apps or more are not here', holds: (w) => isBefore(w) && count(w, 'ready', 'unchecked', 'out') === 0 && count(w, 'here') * 2 <= w.apps.length && w.apps.length > 0 && !wantsSettings(w) },
  { says: 'Most apps are already here', where: 'heading', when: 'The same, and more than half of the apps are here', holds: (w) => isBefore(w) && count(w, 'ready', 'unchecked', 'out') === 0 && count(w, 'here') * 2 > w.apps.length && count(w, 'here') * 10 < w.apps.length * 9 && !wantsSettings(w) },
  { says: 'Almost every app is already here', where: 'heading', when: 'The same, and at least nine of ten apps are here', holds: (w) => isBefore(w) && count(w, 'ready', 'unchecked', 'out') === 0 && count(w, 'here') * 10 >= w.apps.length * 9 && count(w, 'here') < w.apps.length && !wantsSettings(w) },
  { says: 'This setup has no apps', where: 'heading', when: 'The setup names no app, and the run brings nothing', holds: (w) => isBefore(w) && w.apps.length === 0 && !wantsSettings(w) },
  { says: 'From {name}', where: 'line', when: 'The setup comes from this save', holds: (w, { name }) => isBefore(w) && name === w.from },
  { says: '{n} {brings its|bring their} settings', where: 'line', when: 'After this. The settings of so many apps come along', holds: (w, { n }) => isBefore(w) && n > 0 && n === coming(w).filter(({ kind }) => kind === 'app').length },
  { says: 'This computer has all {n} {app|apps} from {name}', where: 'line', when: 'Every app of the save is here, and the run brings nothing else', holds: (w, { n, name }) => isBefore(w) && n > 1 && n === w.apps.length && n === count(w, 'here') && name === w.from },
  { says: 'This computer has the app from {name}', where: 'line', when: 'The same, for a save of one app', holds: (w, { name }) => isBefore(w) && w.apps.length === 1 && count(w, 'here') === 1 && name === w.from },
  { says: '{n} apps could not be checked', where: 'line', when: 'Nobody could look at so many apps', holds: (w, { n }) => isBefore(w) && n > 2 && n === count(w, 'unchecked') },
  { says: '{names} could not be checked', where: 'line', when: 'The same, for one or two', holds: (w, { names }) => isBefore(w) && JSON.stringify([...names].sort()) === JSON.stringify(inState(w, 'unchecked').map(({ name }) => name).sort()) },
  { says: 'The setup tries {it|them} all the same', where: 'line', when: 'After this', holds: (w) => isBefore(w) && count(w, 'unchecked') > 0, must: (w) => isBefore(w) && count(w, 'unchecked') > 0 },
  { says: 'Click an app to open it', where: 'line', when: 'The list is open', holds: () => true },

  // While a run works.
  { says: 'Setting up this computer', where: 'heading', when: 'A run works. The line below it counts its apps', holds: isDuring, must: isDuring },
  { says: '{n} of {m} {app|apps}', where: 'line', when: 'Of the `{m}` apps of the run, the engine said of `{n}` how they ended', holds: (w, { n, m }) => isDuring(w) && m === w.apps.filter(isAsked).length && n === w.apps.filter((app) => isAsked(app) && (app.now === 'ended' || app.now === 'here')).length },
  { says: 'done', where: 'app', when: 'The engine said that the run installed it, or found it here', holds: (w, _said, app) => isDuring(w) && (app!.now === 'here' || (app!.now === 'ended' && ['installed', 'restart'].includes(app!.end))) },
  { says: 'failed', where: 'app', when: 'The engine said that its installer failed or got a no', holds: (w, _said, app) => isDuring(w) && app!.now === 'ended' && ['failed', 'no', 'here-after-failure'].includes(app!.end) },
  { says: 'not installed', where: 'app', when: 'The engine said that it passed the app', holds: (w, _said, app) => isDuring(w) && app!.now === 'ended' && app!.end === 'denied' },
  { says: 'waiting', where: 'app', when: 'The engine said nothing of it yet', holds: (w, _said, app) => isDuring(w) && !app!.now },
  { says: 'at work', where: 'app', when: 'The engine works on it now', holds: (w, _said, app) => isDuring(w) && app!.now === 'busy' },

  // After a run.
  { says: '{n} {app is|apps are} ready to use', where: 'heading', when: 'So many apps are here, and none of them waits for a restart', holds: (w, { n }) => isAfter(w) && !w.unclear && n === count(w, 'installed', 'here') && (count(w, 'installed', 'restart', 'unclear', 'flawed') > 0 || count(w, 'failed', 'noyes') === 0) },
  { says: 'No app was installed', where: 'heading', when: 'Every app of the run failed or got a no', holds: (w) => isAfter(w) && !w.unclear && count(w, 'installed', 'restart', 'unclear', 'flawed') === 0 && count(w, 'failed', 'noyes') > 0 },
  { says: '{n} {app needs|apps need} a restart', where: 'heading', when: 'No app is ready to use, and so many wait for a restart', holds: (w, { n }) => isAfter(w) && !w.unclear && n === count(w, 'restart') && count(w, 'installed', 'here', 'unclear') === 0 },
  { says: '{n} {app was|apps were} installed with a problem', where: 'heading', when: 'No app is ready to use or waits for a restart, and the installers of so many reported a problem', holds: (w, { n }) => isAfter(w) && !w.unclear && n === count(w, 'flawed') && count(w, 'installed', 'here', 'unclear', 'restart') === 0 },
  { says: 'Endstate did not say how this ended', where: 'heading', when: 'The engine does not say how the run ended, or how its only apps did', holds: (w) => isAfter(w) && (w.unclear || (count(w, 'unclear') > 0 && count(w, 'installed', 'here') === 0)), must: (w) => isAfter(w) && w.unclear },
  { says: 'The setup is finished', where: 'heading', when: 'The run was about no app, and none is here', holds: (w) => isAfter(w) && !w.unclear && !w.stopped && count(w, 'installed', 'here', 'restart', 'unclear', 'flawed', 'failed', 'noyes') === 0 },
  { says: 'The setup did not finish', where: 'heading', when: 'An error stopped the run, and the engine did not say how all of it ended', holds: (w) => isBroken(w) || (isAfter(w) && w.stopped && count(w, 'installed', 'restart', 'unclear', 'flawed', 'failed', 'noyes') === 0), must: isBroken },
  { says: 'The setup did all that you asked', where: 'line', when: 'Every app of the run and every ticked setting came, none waits for a restart, nothing is left for the person, and every other app is here or was left out', holds: (w) => isAfter(w) && !isTrouble(w) && leftFor(w).length === 0 && notCome(w) === 0 },
  { says: 'Some settings did not come back', where: 'line', when: 'A setting that the person ticked is not there after the run, and it does not only wait for a start of its app', holds: notAllBack },
  { says: '{n} {app|apps} did not come', where: 'line', when: 'There is no undo. So many apps are not here, the person did not leave them out, and nothing here can bring them', holds: (w, { n }) => isAfter(w) && n === notCome(w) },
  { says: 'Endstate did not say how some settings ended', where: 'line', when: 'The answer has another word than the ends of a run for all of the ticked settings that may be missing', holds: () => false },
  { says: 'Not all of it is done', where: 'line', when: 'An error stopped the run, or the engine calls it done in part and no app and no setting on the screen says why', holds: (w) => isAfter(w) && w.stopped, must: (w) => isAfter(w) && w.stopped && !notAllBack(w) },
  { says: 'A part of it may be done', where: 'line', when: 'The engine does not say how the run ended', holds: (w) => isAfter(w) && w.unclear, must: (w) => isAfter(w) && w.unclear },
  { says: '{n} didn’t install', where: 'line', when: 'So many apps failed, and none waits for a choice. Also after a run that stopped', holds: (w, said) => isBroken(w) || hasMissed('failed')(w, said) },
  { says: '{n} did not get your yes', where: 'line', when: 'The same, for apps whose installer got a no or no answer', holds: hasMissed('noyes') },
  { says: '{n} without an answer', where: 'line', when: 'The same, for apps of which the engine says nothing', holds: hasMissed('unclear') },
  { says: '{n} installed with a problem', where: 'line', when: 'The same, for apps whose installer reported a problem', holds: hasMissed('flawed') },
  { says: 'Restart the computer to finish {n} {app|apps}', where: 'line', when: 'So many apps are installed and need a restart', holds: (w, { n }) => isAfter(w) && n > 0 && n === count(w, 'restart'), must: (w) => isAfter(w) && count(w, 'restart') > 0 },
  { says: 'Choose Restart, not Shut down', where: 'line', when: 'After this, on Windows and when the line says nothing else', holds: (w) => isAfter(w) && w.windows && count(w, 'restart') > 0 },
  { says: '{n} {thing is|things are} left for you', where: 'line', when: 'So many rows below the apps are left for the person, and none of them went wrong', holds: (w, { n }) => isAfter(w) && n > 0 && missedKinds(w) === 0 },
  { says: '{n} {other is|others are} left for you', where: 'line', when: 'The run did all of its own part, and no choice waits. So many apps are to get yourself, need the one-time setup or were not looked at', holds: (w, { n }) => isAfter(w) && !isTrouble(w) && n === leftFor(w).length && count(w, 'replace', 'licence') === 0 },
  { says: '{n} {other needs|others need} the one-time setup first', where: 'line', when: 'The run did all of its own part, and so many apps wait for the one-time setup', holds: (w, { n }) => isAfter(w) && !isTrouble(w) && n > 0 && n === count(w, 'setup') },
  // After a run that stopped.
  { says: '{n} of {m} {app|apps} are here', where: 'line', when: 'The run stopped. Of its `{m}` apps, `{n}` are on this computer', holds: (w, { n, m }) => isBroken(w) && n > 1 && n < m && m === askedCount(w) },
  { says: '1 of {m} {app|apps} is here', where: 'line', when: 'The same, for one', holds: (w, { m }) => isBroken(w) && m > 1 && m === askedCount(w) },
  { says: 'All {n} {app|apps} are here', where: 'line', when: 'The run stopped after its last app', holds: (w, { n }) => isBroken(w) && n > 1 && n === askedCount(w) },
  { says: 'The app is here', where: 'line', when: 'The same, for a run of one app', holds: (w) => isBroken(w) && askedCount(w) === 1 },
  { says: 'The other {n} are waiting', where: 'line', when: 'After this. The run did not come to so many apps', holds: (w, { n }) => isBroken(w) && n > 1 && n < askedCount(w) },
  { says: 'The other one is waiting', where: 'line', when: 'The same, for one', holds: (w) => isBroken(w) && askedCount(w) > 1 },
  { says: 'The other one waits here until you choose', where: 'line', when: 'One app waits for a choice', holds: (w) => isAfter(w) && count(w, 'replace', 'licence') === 1 && count(w, 'setup') === 0 },
  { says: 'The other {n} wait here until you choose', where: 'line', when: 'So many apps wait for a choice', holds: (w, { n }) => isAfter(w) && n > 1 && n === count(w, 'replace', 'licence') && count(w, 'setup') === 0 },
  { says: '{n} {waits|wait} for your choice, and {m} for the one-time setup', where: 'line', when: 'So many apps wait for a choice, and `{m}` others for the one-time setup of their package manager', holds: (w, { n, m }) => isAfter(w) && n > 0 && n === count(w, 'replace', 'licence') && m > 0 && m === count(w, 'setup') },

  { says: '{n} to replace', where: 'count', when: 'The same as “need a replacement”, where more than five counts stand in one line', holds: (w, { n }) => isShort(w) && n > 1 && n === count(w, 'replace'), must: (w) => (isBefore(w) || isAfter(w)) && isShort(w) && count(w, 'replace') > 1 },
  { says: '{n} licences', where: 'count', when: 'The same as “licences to accept”, where more than five counts stand in one line', holds: (w, { n }) => isShort(w) && n > 1 && n === count(w, 'licence'), must: (w) => (isBefore(w) || isAfter(w)) && isShort(w) && count(w, 'licence') > 1 },

  { says: '{n} left for you', where: 'count', when: 'One count in place of several: so many apps failed, did not get a yes, are without an answer or have a problem', holds: (w, { n }) => isAfter(w) && missedKinds(w) > 1 && n === count(w, ...MISSED), must: (w) => isAfter(w) && missedKinds(w) > 1 },

  // The state of an app.
  ...STATES.flatMap(([state, words, title, when]): Sentence[] => [
    { says: `{n} ${words}`, where: 'count', when: `So many apps are in this state: ${when.charAt(0).toLowerCase()}${when.slice(1)}`, holds: (w, { n }) => n === count(w, ...same(state)), must: (w) => (isBefore(w) || isAfter(w)) && count(w, ...same(state)) > 0 && !(MISSED.includes(state) && missedKinds(w) > 1) && !(isShort(w) && ['replace', 'licence'].includes(state) && count(w, state) > 1) },
    { says: `${title}, {n}`, where: 'group', when: 'So many apps have their place here, and each is in this state', holds: (w, { n }) => n === below(w, ...same(state)).length && below(w, ...same(state)).every((app) => same(state).includes(stateOf(w, app))) },
    ...(!MOVES.has(state) ? [] : [{ says: `${title}, {n} of {m}`, where: 'group', when: 'Of `{m}` apps with their place here, `{n}` are still in this state after what the person ticked and answered', holds: (w, { n, m }) => n < m && m === below(w, state).length && n === below(w, state).filter((app) => stateOf(w, app) === state).length } satisfies Sentence]),
    { says: words.replace(/\{([^|]*)\|[^}]*\}/, '$1'), where: 'app', when, holds: one(...same(state)) },
  ]),
  { says: 'needs the one-time setup first', where: 'app', when: 'The run does that setup, and then installs the app', holds: (w, _said, app) => isBefore(w) && !!app!.oneTime && stateOf(w, app!) !== 'setup' },
  word('It could not be installed', 'The run was to install it, and the engine names no reason', ended('failed')),
  word('Its installer reported a problem, and the app is here all the same', 'Its installer failed, and the engine found the app here afterwards', ended('here-after-failure')),
  word('Endstate did not say how this ended', 'The run was to install it, and the engine says nothing of it', ended('unsaid')),
  word('It did not get your yes in Windows', 'On Windows: its installer got a no or no answer', (app, w) => w.windows && ended('no', 'denied')(app, w)),
  word('It did not get your yes', 'The same, elsewhere', (app, w) => !w.windows && ended('no', 'denied')(app, w)),
  word('Restart the computer to finish', 'It is installed, and needs a restart', ended('restart')),
  { says: 'Install {name}', where: 'tick', when: 'With the tick a run installs the app', holds: (w, _said, app) => isBefore(w) && !app!.network && !['setup', 'self', 'here', 'behind', 'unknown'].includes(app!.oneTime ? placeOf(w, app!) : app!.home) },
  { says: 'Look for {name}', where: 'tick', when: 'With the tick a run looks for the app at its place on a network, and installs nothing', holds: (w, _said, app) => isBefore(w) && app!.network },
  { says: 'Keep {name} in this setup', where: 'tick', when: 'No run installs the app. With the tick it stays in the setup', holds: (w, _said, app) => isBefore(w) && ['setup', 'self', 'here'].includes(app!.oneTime ? placeOf(w, app!) : app!.home) },

  // The settings, and the files of the setup.
  { says: 'Bring back {settings}', where: 'settings', when: 'What the switch is about: the settings that this run brings, or all that it can bring while it brings none', holds: (w, said) => about(coming(w).length > 0 ? coming : usable)(w, said) },
  { says: 'The ones from {day}', where: 'settings', when: 'The switch is off, and the save says when it was made', holds: (w) => isBefore(w) && !w.restores },
  { says: 'Off until you turn it on', where: 'settings', when: 'The switch is off', holds: (w) => isBefore(w) && !w.restores, must: (w) => isBefore(w) && !w.restores && usable(w).length > 0 },
  { says: 'From the save of {day}', where: 'settings', when: 'Settings come along, nothing below waits for the person, and the save says when it was made', holds: (w) => isBefore(w) && coming(w).length > 0 && factsOf(w).length === 0 },
  { says: '{settings} {waits|wait} for the one-time setup', where: 'settings', when: 'They are ticked, their app needs that setup, and the person did not say yes to it yet', holds: about(FACTS.setup), must: (w) => isBefore(w) && !isFolded(w) && FACTS.setup(w).length > 0 },
  { says: 'Some settings of {name} come along', where: 'settings', when: 'The run brings a part of these settings and no others, and the rest waits for the person: their app is open, was never started, or has several versions here', holds: () => false },
  { says: 'The settings of {name} wait for a start of {the app|these apps}', where: 'settings', when: 'These apps have no folder for their settings before their first start, and they are not counted with those that come along', holds: () => false },
  { says: 'Some settings of {name} wait for a start of {the app|these apps}', where: 'settings', when: 'The same, and other settings of the app come along', holds: () => false },
  { says: 'Start {it|them} once, then set up again', where: 'settings', when: 'After one of these two', holds: () => false },
  { says: 'Files for the app{|s} that the setup calls {name} wait for a start of {the app|these apps}', where: 'own', when: 'The setup writes files itself for an app that was never started here, and a run writes none of those before', holds: () => false },
  { says: 'The others come along now', where: 'settings', when: 'After this, when a part of them is all that the run brings', holds: () => false },
  { says: '{settings} can’t come along', where: 'settings', when: 'The engine cannot bring them back, or their app does not come here, could not be checked, or waits for an answer', holds: about((w) => setsOf(w).filter(({ works }) => !works)) },
  { says: 'No settings come along', where: 'settings', when: 'The person ticked settings, and the run brings none of them', holds: (w) => w.restores && coming(w).length === 0 && w.sets.some(({ ticked }) => ticked) },
  { says: 'No settings are chosen', where: 'settings', when: 'The settings are on, and the person ticked none', holds: (w) => w.restores && !w.sets.some(({ ticked }) => ticked) },
  { says: '{n} {other|others} can’t come along', where: 'settings', when: 'The settings of so many apps, and so many settings of the desktop, cannot come, while others can. “See the settings” below has the reason for each', holds: (w, { n }) => n > 0 && n === setsOf(w).filter(({ works }) => !works).length, must: (w) => isBefore(w) && !isFolded(w) && FACTS.lost(w).length > 0 },
  { says: 'Close {name} first, or {its|their} settings stay as they are', where: 'settings', when: 'These apps are open, and the engine writes no settings of an open app', holds: (w, { name }) => name === listed(w.sets.filter(({ ticked, open }) => ticked && open).map((set) => set.name).sort()), must: (w) => isBefore(w) && !isFolded(w) && FACTS.open(w).length > 0 },
  { says: 'Close {name} first, or some of {its|their} settings stay as they are', where: 'settings', when: 'The same, and the run writes the other settings of the app', holds: () => false },
  { says: 'Endstate could not check whether {name} {is|are} open', where: 'settings', when: 'The engine could not read which apps run, so closing one helps nobody', holds: () => false },
  { says: 'Restart the computer and leave {name} closed, then try again', where: 'settings', when: 'After this. With more than one app the name is “them”', holds: () => false },
  { says: '{name} write to the same place, so neither comes along. Leave one out.', where: 'settings', when: 'Both are ticked, and the engine writes neither', holds: (w, { name }) => name === listed(w.sets.filter(({ clashes }) => clashes).map((set) => set.name).sort()), must: (w) => isBefore(w) && !isFolded(w) && FACTS.clash(w).length > 0 },
  { says: '{name}: its files come along. Its app preferences do not, because the app is not in this run.', where: 'settings', when: 'The run writes the files of these settings, and its lists leave out their app', holds: (w, { name }) => w.sets.some((set) => set.name === name && set.ticked && set.comes === 'part'), must: (w) => isBefore(w) && !isFolded(w) && FACTS.part(w).length > 0 },
  { says: '{settings} {is|are} ticked, but not in this run', where: 'settings', when: 'Their tick stands, and the lists of the run leave them out with their app', holds: about((w) => w.sets.filter(isIdle)), must: (w) => isBefore(w) && !isFolded(w) && FACTS.idle(w).length > 0 },
  { says: '{settings} {stays|stay} off until you choose {it|them}', where: 'settings', when: 'They can come, and they or their apps are not ticked', holds: (w, said) => coming(w).length > 0 && about((world) => usable(world).filter(({ ticked }) => !ticked))(w, said) },
  { says: 'Something to know about {settings}. “See the settings” says what.', where: 'settings', when: 'More than two of the sentences above are true, so this one stands for them. The list has the reason of each', holds: (w, said) => isFolded(w) && about((world) => world.sets.filter((set) => factsOf(world).some((sets) => sets.includes(set))))(w, said), must: isFolded },
  { says: 'Yours are kept for undo', where: 'settings', when: 'Undo brings back everything that the run writes', holds: (w) => wantsSettings(w) && !coming(w).some(({ unchecked }) => unchecked) },
  { says: 'Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces, and Undo brings it back.', where: 'settings', when: 'The same, and some of them are plain files, which the engine does not compare with the version of the app', holds: (w) => coming(w).some(({ unchecked }) => unchecked), must: (w) => isBefore(w) && coming(w).some(({ unchecked }) => unchecked) },
  { says: 'Write the files of the setup', where: 'own', when: 'What the switch is about', holds: (w) => w.own.length > 0 },
  { says: 'Check the places of the setup', where: 'own', when: 'The same, when the setup writes no file itself and only looks at places on a network', holds: () => false },
  { says: 'This setup writes {n} {file|files} itself', where: 'own', when: 'So many files of the setup belong to no app', holds: (w, { n }) => n === w.own.length, must: (w) => isBefore(w) && w.own.length > 0 },
  { says: 'It stays out, because the settings of an app go to the same place and come first', where: 'own', when: 'The setup writes one file itself, and the engine leaves its place to an app of the run', holds: () => false },
  { says: 'One of them stays out, because the settings of an app go to the same place and come first', where: 'own', when: 'The same, for one of several files, when the engine does not say its place', holds: () => false },
  { says: '{name} stays out, because the settings of an app go to the same place and come first', where: 'own', when: 'The same, for one of several files. The note has its whole place', holds: () => false },
  { says: '{n} of them stay out, because the settings of an app go to the same place and come first', where: 'own', when: 'The same, for so many of them', holds: () => false },
  { says: 'You can choose this once the settings are on', where: 'own', when: 'The settings are off, and the engine writes these files only with settings', holds: (w) => !w.restores },
  { says: 'Yours are kept for undo', where: 'own', when: 'The files come without settings of apps, and Undo brings back what they replace', holds: (w) => ownComes(w) && coming(w).length === 0 },
  { says: '{n} {file|files} of this setup {was|were} left out', where: 'own', when: 'The run brought settings, and the person left the box of these files empty', holds: (w, { n }) => ownLeft(w) && n === w.own.length, must: ownLeft },
  { says: 'Some are for the app that the setup calls “{name}”', where: 'own', when: 'After this, when the setup names an app for a part of them', holds: (w, { name }) => ownLeft(w) && w.own.some(({ calls }) => !calls) && w.own.some(({ calls }) => calls === name) },
  { says: 'To get {it|them}, set up again and choose {it|them}', where: 'own', when: 'Last', holds: ownLeft },
  { says: 'Settings came back: {names}', where: 'settings', when: 'Every ticked setting is here now, and these are new. The list has each of them, with its files', holds: (w, { names }) => hasNames(w) && countNamed(names) === backIn(w).length && names.every((name) => /^\d+ others$/.test(name) || backIn(w).some((set) => set.name.replace(/ settings$/, '') === name)), must: (w) => hasNames(w) && !w.unclear && backIn(w).length > 0 },
  { says: 'The settings were already here', where: 'settings', when: 'The same, and all of them were here before', holds: (w) => hasNames(w) && backIn(w).length === 0 },
  { says: 'What happened to the settings', where: 'settings', when: 'Every ticked setting came, and some are no files, files that the setup writes itself, or files that the save does not have, so the list says more', holds: (w) => isAfter(w) && (wantsSettings(w) || ownComes(w)) && !notAllBack(w), must: (w) => isAfter(w) && !w.unclear && !notAllBack(w) && filesOf(w).length > 0 && !hasNames(w) },
  { says: 'What happened to the other settings', where: 'settings', when: 'A setting that the person ticked did not come back, and a line has it with its reason. The list has the others', holds: notAllBack },
  { says: '{n} {note|notes} about this setup', where: 'button', when: 'A quiet button of the result. Its list has what the engine has to say, and the sentence below', holds: (w) => isAfter(w) && !w.restores && usable(w).length > 0, must: (w) => isAfter(w) && !w.restores && usable(w).length > 0 },
  { says: 'The settings stayed off. To bring them back, set up again and turn on their switch.', where: 'settings', when: 'In that list: some settings could have come, and their switch was off', holds: (w) => isAfter(w) && !w.restores && usable(w).length > 0, must: (w) => isAfter(w) && !w.restores && usable(w).length > 0 },
  { says: '{n} more things to know', where: 'settings', when: 'The result has more than two of these lines, so this one stands for all after the first. Its list has each of them', holds: (w, { n }) => isAfter(w) && n > 1 },
  { says: 'Not everything came back: {names}', where: 'settings', when: 'There is more than a person reads at once, so one line has the names without those that have a row of their own, and a list the sentences of this table', holds: (w, { names }) => countNamed(names) <= allLost(w).length && names.every((name) => /^\d+ others$/.test(name) || allLost(w).includes(name)) },
  { says: 'The list says why, and what to do', where: 'settings', when: 'After this', holds: notAllBack },
  { says: 'Endstate did not say whether everything came back: {names}', where: 'settings', when: 'The same, when the answer has another word for each of them than the ends of a run', holds: () => false },
  { says: 'Settings of {names} did not come back, because you left {that app|those apps} out. To bring them back, set up again with {it|those apps}.', where: 'settings', when: 'They were ticked, and their app had no tick', holds: areLeft((set) => !!set.noTick) },
  { says: 'Settings of {names} did not come back, because {its app was|their apps were} not in this run', where: 'settings', when: 'They were ticked, the lists of the run left them out, and the engine names no app of them that has a box', holds: areLeft((set) => !set.noTick) },
  { says: 'To bring them back, set up again with every app', where: 'settings', when: 'After this, when an app had no tick', holds: (w) => leftOut(w, 'none').some((set) => !set.noTick) && w.apps.some(hasNoTick) },
  { says: 'Some settings of {names} did not come back, because {its app was|their apps were} not in this run', where: 'settings', when: 'The run wrote the files of these settings. The rest does not come without the app', holds: areLeft(() => true, 'part') },
  { says: 'Settings of {names} did not come back, because Endstate did not find {that app|those apps} here. Install {it|them}, start {it|them} once, then set up again.', where: 'settings', when: 'They were ticked, and their app is not on this computer after the run', holds: areLost((set) => isWithoutApp(set) && !set.lostPart) },
  { says: 'Some settings of {names} did not come back, because Endstate did not find {that app|those apps} here. Install {it|them}, start {it|them} once, then set up again.', where: 'settings', when: 'The same, and the run wrote their files', holds: areLost((set) => isWithoutApp(set) && !!set.lostPart) },
  { says: 'Settings of {names} did not come back, because Endstate did not find where they go. Set up again to try once more.', where: 'settings', when: 'Their app is here, and the engine did not find where the settings go', holds: areLost(({ passed }) => !passed) },
  { says: 'Settings of {names} did not come back, because {its app|their apps} could not be installed. Try installing {it|them} again.', where: 'settings', when: 'The app failed to install, and its settings need it', holds: areLost((set) => !!set.installFailed && !set.lostPart) },
  { says: 'Some settings of {names} did not come back, because {its app|their apps} could not be installed. Try installing {it|them} again.', where: 'settings', when: 'The same, and part of the settings came back without the app', holds: areLost((set) => !!set.installFailed && !!set.lostPart) },
  { says: 'Settings of {names} did not come back', where: 'settings', when: 'They were ticked, and nothing of them came. The reason comes next, and then what to do', holds: areLost(({ lostPart }) => !lostPart) },
  { says: 'Some settings of {names} did not come back', where: 'settings', when: 'The same, and another part of them came, or stayed out for a reason of its own', holds: areLost(({ lostPart }) => !!lostPart) },
  { says: 'Files for the app that the setup calls “{name}” did not come back', where: 'settings', when: 'The setup writes them itself, the person ticked that, and none of them came. The reason comes next, and then what to do', holds: (w, { name }) => forApp(false)(w).some(({ calls }) => calls === name), must: (w) => !w.unclear && forApp(false)(w).length > 0 },
  { says: 'Some files for the app that the setup calls “{name}” did not come back', where: 'settings', when: 'The same, and others of them came', holds: (w, { name }) => forApp(true)(w).some(({ calls }) => calls === name), must: (w) => !w.unclear && forApp(true)(w).length > 0 },
  { says: '{files} did not come back', where: 'settings', when: 'The setup writes these files itself, and names no app for them', holds: (w, { files }) => files === quoted(ownLost(w, false)), must: (w) => !w.unclear && ownLost(w, false).length > 0 },
  { says: 'Endstate could not write {files}', where: 'settings', when: 'In the smaller line below: these files of the app did not take their place. The others are there', holds: (w, { files }) => [...lostIn(w).map((set) => failedIn(set.files)), ...forAppGroups(w)].some((group) => group.length > 0 && quoted(group) === files) },
  { says: 'Endstate could not write {it|them}', where: 'settings', when: 'The same, for files that belong to no app', holds: (w) => failedIn(ownLost(w, false)).length > 0 },
  { says: 'Endstate could not write all their files', where: 'settings', when: 'The same, for more than one app. The list has the files of each', holds: (w) => lostIn(w).filter((set) => failedIn(set.files).length > 0).length > 1 },
  { says: 'The save does not have {files}', where: 'settings', when: 'In the smaller line below: the setup needs these files, and the save came without them', holds: () => false },
  { says: 'Use another save, or make a new one', where: 'settings', when: 'What to do about them', holds: () => false },
  { says: 'The save does not have {it|them}. Use another save, or make a new one.', where: 'settings', when: 'The same, for files that belong to no app, also when the setup can go without them', holds: (w) => ownLost(w, false).some(isAbsent) },
  { says: 'The save does not have these files. Use another save, or make a new one.', where: 'settings', when: 'The reason: the save has none of the files of these settings', holds: () => false },
  { says: 'Endstate did not say whether the settings of {names} came back. Look at them in the app.', where: 'settings', when: 'They were ticked, and the answer has another word for them than the ends of a run', holds: () => false },
  { says: 'Close the app, then try again', where: 'settings', when: 'The reason: the app was open', holds: (w) => lostIn(w).some(({ open }) => open) },
  { says: 'The settings of an app of this setup go to the same place, and they come first', where: 'settings', when: 'The reason for a file that the setup writes itself: the engine leaves the place to the app. The list has the sentence of the engine', holds: () => false },
  { says: 'Another part of this setup writes to the same place, and Endstate writes neither', where: 'settings', when: 'The same, and no app is in the way: something else that the setup writes itself goes there', holds: () => false },
  { says: 'Its settings can come back only after a start of the app. Start it once, then set up again.', where: 'settings', when: 'The reason: the app has no folder for them before its first start, writes over them then, or has a settings file that Endstate cannot read', holds: () => false },
  { says: 'Their settings can come back only after a start of these apps. Start them once, then set up again.', where: 'settings', when: 'The same, for more than one app', holds: () => false },
  { says: 'This version of Endstate cannot put these settings back here', where: 'settings', when: 'The reason: they need a way of writing that this system or this version does not have', holds: () => false },
  { says: 'Another part of this setup writes the same files. Set up again and leave one of them out.', where: 'settings', when: 'The reason: the engine writes neither of the two', holds: (w) => lostIn(w).some(({ clashes }) => clashes) },
  { says: 'Endstate could not write all the files', where: 'settings', when: 'The reason: the engine stopped at them', holds: (w) => lostIn(w).some(({ passed, open, clashes }) => !passed && !open && !clashes) },
  { says: 'Endstate could not apply or verify this setting', where: 'settings', when: 'The reason: an app preference did not take its value', holds: (w) => lostIn(w).some(({ passed, open, clashes }) => !passed && !open && !clashes) },
  { says: 'Endstate put back what was there before', where: 'settings', when: 'After the reason, when the engine undid what it had begun', holds: (w) => lostIn(w).length > 0 },
  { says: 'Endstate could not put back what was there before, so look at them in the app', where: 'settings', when: 'After the reason, when the engine could not undo it', holds: (w) => lostIn(w).length > 0 },
  { says: 'Set up again to try once more', where: 'settings', when: 'Last, when nothing else can be done', holds: (w) => lostIn(w).length > 0 || someUnwritten(w) },
  { says: 'If that does not help, use another save', where: 'settings', when: 'After this, for files. The list has what the engine says of each', holds: someUnwritten },

  { says: 'The list says why', where: 'settings', when: 'In the smaller line below: the engine has a sentence about these files, for example that a program has one open', holds: someUnwritten },

  // The buttons before a run.
  { says: 'Select all apps', where: 'button', when: 'Only the files of the setup are ticked, and the engine writes those only together with an app or with settings', holds: (w) => isBefore(w) && ownComes(w) && coming(w).length === 0 && count(w, 'ready', 'unchecked') === 0 && w.apps.some(hasNoTick) },
  { says: 'Install {n} {app|apps}', where: 'button', when: 'A press installs so many apps. An app that nobody could look at is one of them', holds: (w, { n }) => isBefore(w) && n === count(w, 'ready', 'unchecked'), must: (w) => isBefore(w) && count(w, 'ready', 'unchecked') > 0 },
  { says: 'Set it up', where: 'button', when: 'A ticked app needs the one-time setup of its package manager, and the run has something else to do. This is the yes, and the main button then does it', holds: asksNow, must: asksNow },
  { says: 'Leave that app out', where: 'button', when: 'The same. It takes the tick of the app away', holds: (w) => asksNow(w) && w.apps.filter((app) => app.oneTime && isAsked(app)).length === 1 },
  { says: 'Leave these apps out', where: 'button', when: 'The same, for more than one', holds: (w) => asksNow(w) && w.apps.filter((app) => app.oneTime && isAsked(app)).length > 1 },
  { says: 'Do the one-time setup', where: 'button', when: 'Only some settings need that setup, and the run has nothing else to do', holds: () => false },
  { says: 'See the settings', where: 'button', when: 'The settings have a box. It opens the list of them, each with its own tick', holds: (w) => isBefore(w) && w.sets.length > 0, must: (w) => isBefore(w) && usable(w).length > 0 },
  { says: 'See the files', where: 'button', when: 'The files that the setup writes itself have a box. It opens the list of them', holds: (w) => isBefore(w) && w.own.length > 0 },
  { says: 'See the places', where: 'button', when: 'The same, when the setup only looks at places on a network', holds: () => false },
  { says: 'Bring back the settings', where: 'button', when: 'A press installs no app, and brings settings', holds: (w) => isBefore(w) && count(w, 'ready', 'unchecked') === 0 && coming(w).length > 0 },
  { says: 'Bring back some settings', where: 'button', when: 'The same, when the run brings only a part of the settings of each app', holds: () => false },
  { says: 'Write the files', where: 'button', when: 'A press only writes the files of the setup', holds: (w) => isBefore(w) && count(w, 'ready', 'unchecked') === 0 && coming(w).length === 0 && ownComes(w) },
  { says: 'Look for {n} {app|apps}', where: 'button', when: 'A press only looks at the places of so many apps on a network', holds: (w, { n }) => isBefore(w) && count(w, 'ready', 'unchecked') === 0 && !wantsSettings(w) && n === w.apps.filter(isLookedFor).length },
  { says: 'Check again', where: 'button', when: 'The look failed at an app, or found one open whose settings are to come', holds: (w) => isBefore(w) && (count(w, 'unchecked') > 0 || (w.restores && w.sets.some(({ ticked, open }) => ticked && open))), must: (w) => isBefore(w) && count(w, 'unchecked') > 0 },
  { says: 'Choose {n} {replacement|replacements}', where: 'button', when: 'So many apps need a choice and have no answer', holds: (w, { n }) => !isDuring(w) && n === count(w, 'replace'), must: (w) => (isBefore(w) || isAfter(w)) && count(w, 'replace') > 0 && !(isBefore(w) && count(w, 'unchecked') > 0) },
  { says: 'Start the choices again', where: 'button', when: 'The person took or left something of a choice', holds: (w) => isBefore(w) && w.apps.some(({ answer }) => answer !== undefined) },
  { says: 'Let Endstate choose', where: 'button', when: 'More than one app needs a choice', holds: (w) => !isDuring(w) && count(w, 'replace') > 1 },
  { says: 'Go through {n} {licence|licences}', where: 'button', when: 'So many licences wait for a yes, and no app needs a choice', holds: (w, { n }) => !isDuring(w) && n === count(w, 'licence') && count(w, 'replace') === 0 },
  { says: 'Look at {n} {app|apps}', where: 'button', when: 'So many apps from an unusual place wait for a tick. Nothing is known to be ready, and no app needs an answer', holds: (w, { n }) => isBefore(w) && n === count(w, 'look') && count(w, 'ready', 'replace', 'licence') === 0 && !wantsSettings(w) && !w.apps.some(isLookedFor) },
  { says: 'Done', where: 'button', when: 'Nothing is left to do or to choose here, or a run ended', holds: (w) => isAfter(w) || (count(w, 'ready', 'unchecked', 'look', 'replace', 'licence') === 0 && !wantsSettings(w)), must: (w) => isAfter(w) && count(w, 'replace', 'licence') === 0 },

  // The buttons after a run.
  { says: 'Later', where: 'button', when: 'Apps wait for a choice, and the person can leave them for now', holds: (w) => isAfter(w) && count(w, 'replace', 'licence') > 0 },
  { says: 'Check it', where: 'button', when: 'The engine can check this run', holds: isAfter },
  { says: 'Undo this setup', where: 'button', when: 'The engine can take back what this run changed, or may have changed', holds: (w) => isAfter(w) && !w.windows && (w.unclear || changed(w) > 0 || wroteSettings(w)), must: (w) => isAfter(w) && !w.windows && (changed(w) > 0 || wroteSettings(w)) },
  { says: 'Undo the settings', where: 'button', when: 'The engine can put back the settings of this run, and no app', holds: (w) => isAfter(w) && w.windows && wroteSettings(w), must: (w) => isAfter(w) && w.windows && wroteSettings(w) },
  { says: 'Try again', where: 'left', when: 'Beside an app that failed, and beside settings that are not in and that another try can bring', holds: (w) => count(w, 'failed') > 0 || lostIn(w).length > 0 },
  { says: 'Ask again', where: 'left', when: 'Beside an app that got a no', holds: (w) => count(w, 'noyes') > 0 },
  { says: 'Check again', where: 'left', when: 'Beside an app that the person installs with the administrator password', holds: (w) => count(w, 'self') > 0 },
  { says: 'Put settings in', where: 'left', when: 'Beside an app that has to start once before its settings can go in', holds: () => false },
  // The rows of settings. The name of the row comes first here.
  { says: '{name}: It was open, so its settings did not come back. Close it first', where: 'left', when: 'The app was open, so the engine left its settings as they are', holds: (w, { name }) => lostIn(w).some((set) => set.name === name && set.open) },
  { says: '{name}: It was open, so some of its settings did not come back. Close it first', where: 'left', when: 'The same, and another part of them came', holds: (w, { name }) => lostIn(w).some((set) => set.name === name && set.open && !!set.lostPart) },
  { says: '{name}: Open it once and close it. Then put its settings in', where: 'left', when: 'The app has no place for its settings before its first start', holds: () => false },
  { says: '{name}: Open it once and close it. Then put some of its settings in', where: 'left', when: 'The same, and another part of them came', holds: () => false },
  { says: '{name}: Its settings are not in', where: 'left', when: 'They were ticked, and nothing of them came. The reason comes next', holds: (w, { name }) => [...lostIn(w), ...leftOut(w, 'none')].some((set) => set.name === name && !set.lostPart) },
  { says: '{name}: Some of its settings are not in', where: 'left', when: 'The same, and another part of them came', holds: (w, { name }) => [...lostIn(w).filter(({ lostPart }) => lostPart), ...leftOut(w, 'part')].some((set) => set.name === name) },
  { says: 'Close the app', where: 'left', when: 'The reason: the app was open', holds: (w) => lostIn(w).some(({ open }) => open) },
  { says: 'Endstate could not apply or verify this setting', where: 'left', when: 'The reason: an app preference did not take its value', holds: (w) => lostIn(w).some(({ passed, open, clashes }) => !passed && !open && !clashes) },
  { says: 'Endstate could not write all the files', where: 'left', when: 'The reason: the engine stopped at them', holds: (w) => lostIn(w).some(({ passed, open, clashes }) => !passed && !open && !clashes) },
  { says: 'Endstate put back what was there before', where: 'left', when: 'After the reason, when the engine undid what it had begun', holds: (w) => lostIn(w).length > 0 },
  { says: 'Endstate could not put back what was there before, so look at them in the app', where: 'left', when: 'After the reason, when the engine could not undo it', holds: (w) => lostIn(w).length > 0 },
  { says: 'Another part of this setup writes the same files', where: 'left', when: 'The reason: the engine writes neither of the two', holds: (w) => lostIn(w).some(({ clashes }) => clashes) },
  { says: 'Set up again and leave one of them out', where: 'left', when: 'After this. The same again cannot help, so the row has no button for it', holds: (w) => lostIn(w).some(({ clashes }) => clashes) },
  { says: '{name}: Keep this save: it has files of this app that a setup does not bring back', where: 'left', when: 'The save has files of one app that no setup puts back. For more apps a line says it, with their list', holds: () => false },
  { says: 'Settings of {n} {app|apps} stay in the save', where: 'settings', when: 'Before a run, with an engine that can write them into a folder: so many apps have settings that do not come to this computer. An app that could not be installed counts', holds: () => false },
  { says: 'Keep this save: settings of {n} {app|apps} stay in it', where: 'settings', when: 'The same, after a run. This line never stands behind “more things to know”', holds: () => false },
  { says: 'Some settings stay in the save', where: 'settings', when: 'Before the engine has given the list, or when it could not', holds: () => false },
  { says: 'Keep this save: some settings stay in it', where: 'settings', when: 'The same, after a run', holds: () => false },
  { says: 'Keep this save: some settings of {name} stay in it', where: 'settings', when: 'The same, for one app', holds: () => false },
  { says: 'Endstate could not check whether settings stay in the save', where: 'settings', when: 'Endstate could not ask which programs are here, and nothing else is known to stay', holds: () => false },
  { says: 'Keep this save: Endstate could not check whether settings stay in it', where: 'settings', when: 'The same, after a run', holds: () => false },
  { says: 'Show {n} more for you', where: 'button', when: 'So many more rows are left for the person', holds: (w, { n }) => isAfter(w) && n > 0 },

  // The buttons after a run that stopped.
  { says: 'Carry on with {n} {app|apps}', where: 'button', when: 'The run stopped. The same setup starts again, and so many of its apps are not here yet', holds: (w, { n }) => isBroken(w) && n <= askedCount(w) },
  { says: 'Carry on', where: 'button', when: 'The same, when all its apps are here', holds: isBroken },
  { says: 'See what happened', where: 'button', when: 'It opens the reason, what can be undone, and the steps', holds: isBroken, must: isBroken },
  { says: 'Undo changes', where: 'button', when: 'It leads to the page that looks at every setup', holds: isBroken },
  { says: 'Back to your choices', where: 'button', when: 'It looks at the computer again and shows the ticks', holds: isBroken, must: isBroken },
  { says: 'Go on without the settings', where: 'button', when: 'The same, with the settings turned off, and with them the files of the setup', holds: (w) => isBroken(w) && (w.restores || w.ownTicked) },
  { says: 'Choose another save', where: 'button', when: 'It leaves this setup', holds: isBroken, must: isBroken },

  // The way back.
  { says: 'The apps stay, and you can remove them in the Windows settings', where: 'way', when: 'On Windows: this run installed an app', holds: (w) => isAfter(w) && w.windows && changed(w) > 0, must: (w) => isAfter(w) && w.windows && changed(w) > 0 && (wroteSettings(w) || !w.unclear && count(w, 'unclear') === 0) },
  { says: 'Nothing was installed, so there is nothing to undo', where: 'way', when: 'This run changed nothing', holds: (w) => changedNothing(w) && w.setUp === undefined, must: (w) => changedNothing(w) && w.setUp === undefined },
  { says: 'No app was installed, so there is none to undo. The one-time setup stays on this computer.', where: 'way', when: 'The one-time setup worked, and this run changed nothing else', holds: (w) => changedNothing(w) && w.setUp === true, must: (w) => changedNothing(w) && w.setUp === true },
  { says: 'No app was installed, so there is none to undo', where: 'way', when: 'The one-time setup stopped, and this run changed nothing else', holds: (w) => changedNothing(w) && w.setUp === false, must: (w) => changedNothing(w) && w.setUp === false },
  { says: '“Undo changes”, on the page with your saves, shows what can go back', where: 'way', when: 'Not on Windows: the run has no name to undo it by, or nobody knows how it ended', holds: (w) => !w.windows && (w.when === 'broken' || w.unclear) },
  { says: '“Undo changes”, on the page with your saves, shows what can go back. Apps stay, and you can remove them in the Windows settings.', where: 'way', when: 'On Windows: nobody knows how a part of the run ended, and there is no undo here', holds: (w) => w.windows && (w.when === 'broken' || w.unclear || count(w, 'unclear') > 0) && (w.when === 'broken' || !wroteSettings(w)) },
  { says: 'A part of it may be done', where: 'way', when: 'Behind “See what happened”: the run ended with an error and without an answer', holds: ({ when }) => when === 'broken', must: ({ when }) => when === 'broken' },
  { says: '“Undo changes” shows what can go back', where: 'way', when: 'After this, when the page has that button', holds: isBroken },
  { says: '“Undo changes” shows what can go back. Apps stay, and you can remove them in the Windows settings.', where: 'way', when: 'The same, on Windows', holds: (w) => isBroken(w) && w.windows },
];

export interface Claim { where: Place; text: string; app?: ModelApp }
const reader = readerOf(SENTENCES);
/** Reads a text of the screen from its start to its end. Null: a part of it is in no sentence of the table. */
export const read = ({ where, text }: Claim, between: RegExp): Array<Reading<Sentence>> | null => reader(where, text, between);
