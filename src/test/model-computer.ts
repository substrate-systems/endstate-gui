/**
 * A computer for the test of the table in `true-sentences`: its apps, its save, and what the engine did and said.
 *
 * It knows what is true, and it answers in the shapes of the engine's contract. It uses nothing of the code that
 * writes the sentences, so a fault there cannot hide here.
 */

export interface ModelApp {
  ref: string;
  name: string;
  /** Whether the engine finds the app on the computer. */
  here: boolean;
  /** The version that the engine sees. */
  version: string;
  /** The version of a second row for the same app. */
  second?: string;
  /** The newest version that its source has. */
  newest: string;
  /** The engine cannot read the newest version, so nobody can start the update. */
  unreadable?: boolean;
  /** The save keeps the app on its version. */
  held?: boolean;
  /** No package manager has the app. */
  manual?: boolean;
  /** The version in the save that the look compares with, and in the newest save. */
  base?: string;
  saved?: string;
  /** The newest save has settings of the app. */
  settings?: boolean;
  /** The person left the app out of the save. */
  leftOut?: boolean;
  /** Why an automatic save does not take the change of the app. */
  asks?: 'undone' | 'may_be_left_out';
  /** The engine knows an update of the app that needs a restart, from any run and from before Endstate was opened. */
  waits?: boolean;
}

/**
 * `refused`: a window asked for a yes and got none. `closed`: the installer was closed or stopped, or nobody
 * can tell that from a missing yes. `there`: the engine did
 * not call the app updated, and its new version is there all the same. `unclear`: nobody told the app what became of it.
 */
export type End = 'updated' | 'restart' | 'refused' | 'closed' | 'failed' | 'not_started' | 'present' | 'there' | 'unclear';

/** One app in the preview or in the results. The results are a record, so nothing changes it after the run. */
export interface ModelRow {
  app: ModelApp;
  /** In the preview: what the engine will do. */
  plan: 'to_update' | 'skipped' | 'present';
  end?: End;
  /** The word of the engine for why, and whether it says that the update failed. */
  why?: string;
  failed?: boolean;
  /** What the events said, before the answer comes. */
  event?: 'updating' | 'ended';
  canRetry?: boolean;
  /** The version when the engine began, the one that it brought, and the one that it saw at the end of the run. */
  before: string;
  brought?: string;
  seen?: string;
  /** Whether the save had the version of the app at the end of the run, and whether there was a save. */
  kept?: boolean;
  noSave?: boolean;
  /** The version that the save of a repeat took in, after the run before it could not. */
  savedLater?: string;
  /** Whether the engine told the app what the save has of this app. */
  told?: boolean;
  /** Why the save of the run failed: a word of the engine, or an empty one. */
  notSaved?: string;
  /** The engine gave no answer, so only its events told of the app. */
  onlyEvent?: boolean;
  /** The app waited for a restart already, so the engine did not start its update. */
  mustRestart?: boolean;
}

export interface ModelRun {
  stage: 'preview' | 'running' | 'results' | 'nothing';
  /** The apps of the list on the screen. */
  rows: ModelRow[];
  /** The apps that the engine works on now, or did last. */
  now: ModelRow[];
  /** The other apps whose new version went into the save with the run. */
  also?: Array<{ app: ModelApp; from?: string; to: string }>;
  asks: boolean[];
  /** The apps of the windows that ask, one for each window. */
  askedFor?: string[];
  stopped?: boolean;
}

export interface World {
  apps: ModelApp[];
  save: 'none' | 'compared' | 'older' | 'other_computer';
  /** The engine keeps the saves of this computer. */
  keeps: boolean;
  /** "Keep it up to date" is on: each look puts what changed into the newest save. `fails`: it cannot write it. */
  auto?: 'on' | 'fails';
  /** New entries in the uninstall list that nobody could name. */
  newEntries?: number;
  /** What the source says to a look for updates. */
  source: 'answers' | 'fails' | 'no_answer';
  /** The look for updates goes on. */
  looking: boolean;
  /** The engine cannot tell when the computer started, so nobody knows whether the restarts are over. */
  noStartTime?: boolean;
  /** An update that was cut off, until the next one starts. `hidden`: the person hid the line about it. */
  cutOff?: { app: ModelApp; since: string; hidden?: boolean };
  /** What the last look said to the start screen about restarts. An update that begins takes it away. */
  door?: { restarts: number; unsure: boolean };
  /** How many apps the person picked, and for how many of them there is an update to start. */
  picked?: number;
  pickedOffers?: number;
  /** The apps of the last update that got no yes. */
  noYes?: ModelApp[];
  /** The number of the last look that gave one. An update that begins takes it away. */
  counted?: number;
  run?: ModelRun;
}
const SAVED_AT = '2021-05-04T09:00:00Z';
export const compared = (world: World) => world.save !== 'none';
/** A save that a run can put new versions into. */
export const ownSave = (world: World) => world.save === 'compared' || world.save === 'older';
export const sameComputer = (world: World) => world.save === 'compared';

/** Whether the last save is of this computer and has settings of the app. */
export const hasSavedSettings = (world: World, app: ModelApp) => sameComputer(world) && !!app.settings;

/** The versions of all rows of an app. */
export const versionsOf = (app: ModelApp): string[] => (app.second === undefined ? [app.version] : [app.version, app.second]);

type Change = 'same' | 'new' | 'moved' | 'gone' | 'left_out' | 'not_checked';

/** What became of each row of an app since the save to compare with. */
export function changesOf(world: World, app: ModelApp): Change[] {
  if (!compared(world)) return [];
  if (!app.here) return app.base === undefined && !app.leftOut ? (app.waits ? ['not_checked'] : []) : app.leftOut ? (app.waits ? ['not_checked'] : []) : ['gone'];
  return versionsOf(app).map((version) => {
    if (!sameComputer(world)) return 'not_checked';
    if (app.leftOut) return 'left_out';
    return app.base === undefined ? 'new' : app.base === version ? 'same' : 'moved';
  });
}

const isIn = (world: World, app: ModelApp, ...changes: Change[]) => changesOf(world, app).some((change) => changes.includes(change));
export const isSame = (world: World, app: ModelApp) => isIn(world, app, 'same');
export const isChanged = (world: World, app: ModelApp) => isIn(world, app, 'new', 'moved', 'gone');
export const isGone = (world: World, app: ModelApp) => isIn(world, app, 'gone');
export const isNotCompared = (world: World, app: ModelApp) => isIn(world, app, 'not_checked');

/** The versions of an app that differ from the save to compare with, and that are in the newest save or not. */
export const changedRows = (world: World, app: ModelApp, inNewest: boolean): string[] =>
  versionsOf(app).filter((version, i) => ['new', 'moved'].includes(changesOf(world, app)[i]) && (app.saved === version) === inNewest);

/** Whether an answer of the engine has the app at all. A known restart keeps an app in the list. */
export const isListed = (world: World, app: ModelApp) => app.here || isGone(world, app) || !!app.waits;

/** Whether the source has another version than the one on the computer. */
const hasOffer = (world: World, app: ModelApp) => world.source === 'answers' && !world.looking && app.here && !app.manual && app.newest !== app.version;
/** The app waits for a restart, or it waits when the restart is not over. Nobody updates an app that waits. */
export const isDue = (world: World, app: ModelApp) => !!app.waits && !world.noStartTime;
export const mayBeDue = (world: World, app: ModelApp) => !!app.waits && !!world.noStartTime;
/** The source has a version that a person could take if the app did not wait. */
export const isNewer = (world: World, app: ModelApp) => hasOffer(world, app) && !app.held && !app.unreadable;
export const isOffered = (world: World, app: ModelApp) => isNewer(world, app) && !isDue(world, app);
export const isStuck = (world: World, app: ModelApp) => hasOffer(world, app) && !app.held && !!app.unreadable && !isDue(world, app);
export const isHeld = (world: World, app: ModelApp) => hasOffer(world, app) && !!app.held && !isDue(world, app);
/** Nobody can look for updates of an app that is not here and not gone: it may only be away until the restart. */
export const isUnasked = (world: World, app: ModelApp) => !world.looking && !app.manual && !isDue(world, app)
  && (app.here ? world.source !== 'answers' : !!app.waits && !isGone(world, app));

const ordered = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

function comparison(world: World, app: ModelApp, version: string, change: Change) {
  if (change === 'not_checked') return { change, reason: world.save === 'older' ? 'older_save' : 'other_computer' };
  return {
    change,
    ...(change !== 'new' && change !== 'left_out' && { saved: { version: app.base, ...(app.held && { held: true }) } }),
    ...(change === 'moved' && { direction: ordered(version, app.base!) > 0 ? 'newer' : 'older' }),
    ...((change === 'new' || change === 'moved') && world.keeps && { inNewestSave: app.saved === version }),
  };
}

/** Why an automatic save does not take the change of an app. A run waits in the same way for an app that it did not update. */
export const waitsWith = (app: ModelApp): string | undefined => (app.held ? 'held' : app.asks);
/** Whether a look puts what changed into the newest save. */
export const savesByItself = (world: World) => world.keeps && world.save === 'compared' && world.auto === 'on';
/** Whether a person hears why the change of the app waits. */
export const saysWhy = (world: World, app: ModelApp, reason: string) => savesByItself(world) && waitsWith(app) === reason && changedRows(world, app, false).length > 0;
/** An app that stays on its version by the wish of the person is no change that waits for a save. */
export const isToSave = (world: World, app: ModelApp) => changedRows(world, app, false).length > 0 && !saysWhy(world, app, 'held');

/** The save that a look makes, when the person switched that on. */
function saveByItself(world: World) {
  if (world.auto === undefined) return { status: 'switched_off' };
  if (world.save !== 'compared') return { status: 'no_save' };
  if (world.auto === 'fails') return { error: { code: 'MANIFEST_WRITE_FAILED', message: 'The save cannot be written.' } };
  const rowOf = (app: ModelApp, more = {}) => ({ source: app.manual ? 'uninstall_list' : 'winget', ref: app.ref, name: app.name, change: app.base === undefined ? 'new' : 'moved', from: app.base, to: app.version, ...more });
  const some = world.apps.filter((app) => app.here && !app.leftOut);
  const waiting = some.filter((app) => waitsWith(app) && versionsOf(app).some((version) => version !== app.saved));
  const taken = some.filter((app) => !waitsWith(app) && app.version !== app.saved);
  const changes = taken.map((app) => rowOf(app));
  for (const app of taken) app.saved = app.version;
  const entries = Array.from({ length: world.newEntries ?? 0 }, (_, i) => ({ source: 'uninstall_list', ref: `ARP.New${i}`, name: 'Example Runtime', change: 'not_checked', reason: 'needs_full_look' }));
  return {
    status: taken.length > 0 ? 'saved' : 'unchanged',
    ...(taken.length > 0 && { save: { id: '3', kind: 'automatic', madeAt: new Date().toISOString(), changes, current: true, canUndo: true } }),
    notSaved: [...waiting.map((app) => rowOf(app, { reason: waitsWith(app) })), ...entries],
  };
}

const nameOf = (app: ModelApp) => ({ source: 'winget', ref: app.ref, name: app.name });

/** The answer to a command, or undefined when the test gives it itself. */
export function answerOf(world: World, command: string, args: string[], sent: Array<{ ref: string }> | undefined): object | null | undefined {
  const now = new Date().toISOString();
  switch (command) {
    case 'scan': return {
      apps: world.apps.filter((app) => app.here || isGone(world, app)).flatMap((app) => versionsOf(app).slice(0, app.here ? 2 : 1).map((version, i) => ({
        source: app.manual ? 'uninstall_list' : 'winget', ref: app.ref, name: app.name, installed: app.here, ...(app.manual && { group: 'manual' }),
        ...(app.here && { version }),
        ...(args.includes('--manifest') && comparison(world, app, version, changesOf(world, app)[i])),
      }))),
      ...(args.includes('--manifest') && { changes: { savedAt: SAVED_AT, ...(world.save !== 'older' && { sameComputer: world.save === 'compared' }) } }),
      sources: [{ source: 'winget', status: 'succeeded' }],
      systemPackages: 0,
      restartDue: world.apps.filter((app) => app.waits).map((app) => ({ ...nameOf(app), since: SAVED_AT, ...(world.noStartTime && { reason: 'start_time_unknown' }) })),
      ...(world.cutOff && { interrupted: { ...nameOf(world.cutOff.app), since: world.cutOff.since } }),
    };
    case 'updates': {
      if (world.source === 'no_answer') return null;
      if (world.source === 'fails') return { checkedAt: now, count: 0, updates: [], notChecked: [], sources: [{ source: 'winget', status: 'failed', reason: 'timed_out' }] };
      const updates = world.apps.filter((app) => app.here && !app.manual && app.newest !== app.version).map((app) => ({
        source: 'winget', ref: app.ref, name: app.name, version: app.version,
        ...(app.unreadable ? { reason: 'new_version_unknown' } : { available: app.newest }), ...(app.held && { held: true }),
      }));
      return { checkedAt: now, count: updates.filter((row) => !('reason' in row) && !('held' in row)).length, updates, notChecked: [], sources: [{ source: 'winget', status: 'succeeded' }] };
    }
    case 'saves list': return world.save === 'none' ? { unanswered: [], history: [] } : {
      newest: { id: '2', file: 'C:/Example/newest.zip', madeAt: now },
      compareWith: { file: 'C:/Example/save.zip', answeredAt: SAVED_AT },
      unanswered: world.apps.filter((app) => app.saved !== undefined && app.saved !== app.base).map((app) => ({
        source: 'winget', ref: app.ref, name: app.name, change: app.base === undefined ? 'new' : 'moved', from: app.base, to: app.saved,
      })),
      history: [],
    };
    case 'profile inspect': {
      const saved = world.apps.filter((app) => app.saved !== undefined);
      const idOf = (app: ModelApp) => app.ref.toLowerCase();
      return {
        profile: { name: 'Example', capturedAt: SAVED_AT, manifestVersion: 1, manifestPath: args[1] },
        summary: { appCount: saved.length, settingsRowCount: saved.filter((app) => app.settings).length, verifiedSettingsAppCount: saved.filter((app) => app.settings).length, unidentifiedSettingsRowCount: 0 },
        apps: saved.map((app) => ({ id: idOf(app), manifestAppId: idOf(app), displayName: app.name, packageRefs: [app.ref], hasSettings: !!app.settings })),
        settingsApps: saved.filter((app) => app.settings).map((app) => ({
          id: idOf(app), displayName: app.name, associationStatus: 'included', ownerId: idOf(app), appId: idOf(app), appIncluded: true,
          packageRefs: [app.ref], moduleIds: [], candidateAppIds: [idOf(app)], capturedEntryCount: 1,
        })),
        warnings: [],
      };
    }
    case 'saves refresh': return saveByItself(world);
    case 'install-updates --dry-run': {
      const planOf = (ref: string) => world.run!.rows.find(({ app }) => app.ref === ref)!.plan;
      const due = sent!.filter(({ ref }) => planOf(ref) === 'to_update');
      world.run!.askedFor = world.run!.asks.map((_, i) => due[i % due.length].ref);
      return {
        dryRun: true,
        permission: { asks: world.run!.asks.map((certain, i) => ({ number: i + 1, certain, apps: [due[i % due.length]] })) },
        apps: sent!.map((row) => {
          const { app, plan } = world.run!.rows.find(({ app }) => app.ref === row.ref)!;
          // The engine cannot tell of each app whether it is open.
          const message = needsWord(world.run!) && row === due[0] ? `Endstate cannot tell whether ${app.name} is open. Save your work and close it first.` : undefined;
          return {
            ...row, status: plan, message, ...(plan === 'present' && { installedVersion: app.newest }),
            ...(plan === 'skipped' && (isDue(world, app) ? { status: 'failed', reason: 'reboot_required', canRetry: true, message: `${app.name} waits for a restart. Choose Restart in Windows; switching off and on is not enough.` } : { reason: 'app_open', canRetry: true, message: `${app.name} is open. Close it, then try again.` })),
          };
        }),
        ...(!ownSave(world) && { save: { status: 'no_save' } }),
      };
    }
    default: return undefined;
  }
}

/** The engine has a word about the first app, except in a run with one window, so that some runs have nothing to tell. */
const needsWord = ({ asks }: ModelRun) => asks.length !== 1;
/** Whether the person has to answer before the run: the system asks several times, an app stays, or the engine has a word. */
export const isAsked = (run: ModelRun): boolean => needsWord(run) || run.rows.some(({ plan }) => plan === 'skipped');

export interface Settled {
  row: ModelRow;
  /** The version that the engine installs. */
  version: string;
  end: End;
  /** With a restart: the version that the engine sees at the end, the new one or still the old one. */
  sees?: 'old' | 'new';
}

/** What an update does to the computer. It is true before the engine tells anybody. */
export function settle({ row, version, end, sees = 'new' }: Settled) {
  const { app } = row;
  if (end === 'updated' || end === 'there' || (end === 'restart' && sees === 'new')) app.version = version;
  row.brought = version;
  row.event = 'ended';
}

/**
 * What the engine does with the save at the end of a run: it takes the version of now of each app that the save has,
 * also of one that another program updated. It never adds an app, and one that waits for the person goes on waiting.
 * It names the other apps that it took.
 */
export function putIntoSave(world: World, updated: ModelApp[]): NonNullable<ModelRun['also']> {
  const also: NonNullable<ModelRun['also']> = [];
  for (const app of world.apps) {
    if (!app.here || (waitsWith(app) && !updated.includes(app))) continue;
    if (app.saved !== undefined && app.saved !== app.version) {
      if (!updated.includes(app)) also.push({ app, from: app.saved, to: app.version });
      app.saved = app.version;
    }
    if (app.base !== undefined) app.base = app.version;
  }
  return also;
}

/** A save of the whole computer by the person. */
export function saveAll(world: World): void {
  world.save = 'compared';
  for (const app of world.apps) {
    app.base = app.saved = app.here && !app.leftOut ? app.version : undefined;
    app.asks = undefined;
  }
}
