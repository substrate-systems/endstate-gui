/**
 * The saves that the fake engine keeps, in the shapes of the engine's contract: `saves list`, `saves refresh`,
 * `saves undo`, `saves keep`, and the switch of `schedule set`. A test chooses with `window.__ENDSTATE_E2E_SAVES__` what is
 * true at the start. Without a choice the engine does not have the command.
 */

import { INSTALLER_RUNNING } from './mock-updates';

export const SAVE_SCENES = [
  /** The switch is off, so what changed waits. */
  'off',
  /** The switch is on. The look saves what changed. */
  'on',
  /** Nobody saved with this version yet. */
  'first',
  /** Saves by itself, by an update, by an answer and by hand, and one that was undone. */
  'history',
  'weekly', 'not_registered',
  /** The daily run is the one of another account, or the system did not answer in time. */
  'other_account', 'not_known',
  'damaged', 'write_failed', 'installer_running',
  /** A restore would refuse the file of the person. */
  'refused',
] as const;
export type SaveScene = (typeof SAVE_SCENES)[number];

type Row = Record<string, unknown>;

export function saveScene(): SaveScene | undefined {
  const scene = typeof window === 'undefined' ? undefined : (window as any).__ENDSTATE_E2E_SAVES__;
  return SAVE_SCENES.includes(scene) ? scene : undefined;
}

interface Kept {
  switchedOn: boolean;
  history: Row[];
  /** The changes that the person accepted, so the scan no longer has them. */
  accepted: Set<unknown>;
  undone: Set<unknown>;
  /** A save by hand began a new list in place of the damaged one. */
  startedOver: boolean;
}

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const fileOf = (id: unknown) => `C:/saves/${id}.zip`;
const entry = (kind: string, id: string, madeAt: string, more: Row = {}): Row => ({
  id, kind, madeAt, apps: 40, changes: [], current: false, canUndo: false, canGoBack: false,
  places: [{ place: 'this_computer', at: madeAt, file: fileOf(id) }], ...more,
});
const change = (name: string, kind: string, from?: string, to?: string): Row => ({ source: 'winget', ref: `Example.${name.replace(/ /g, '')}`, name, change: kind, from, to });

function start(scene: SaveScene): Kept {
  const saved = (id: string, at: string, more: Row): Row => entry('by_hand', id, at, { places: [{ place: 'this_computer', at, file: fileOf(id) }, { place: 'file', at, file: `D:/Setups/${id}.endstate` }], ...more });
  const byHand = [saved('by-hand-2', '2025-01-01T09:00:00Z', { basedOn: 'by-hand-1' }), saved('by-hand-1', '2024-11-10T18:20:00Z', { apps: 36 })];
  const history = scene === 'first' ? [] : scene !== 'history' ? byHand : [
    entry('update', 'update-1', ago(1), { basedOn: 'answer-1', changes: [change('Cedar Notes', 'moved', '4.1', '4.2'), change('Harbour Chat', 'moved', '2.0', '2.1')] }),
    entry('automatic', 'automatic-1', ago(2), { basedOn: 'answer-1', undoneAt: ago(1.5), changes: [change('Iris Recorder', 'new', undefined, '1.4')] }),
    entry('answer', 'answer-1', ago(3), {
      basedOn: 'by-hand-2', changes: [change('Willow Mail', 'new', undefined, '3.0')], answers: [change('Willow Mail', 'new', undefined, '3.0')],
    }),
    ...byHand,
  ];
  return { switchedOn: ['on', 'weekly', 'not_registered', 'other_account', 'not_known', 'write_failed', 'installer_running', 'history'].includes(scene), history, accepted: new Set(), undone: new Set(), startedOver: false };
}

const state = (): Kept => ((window as any).__endstate_e2e_saves ??= start(saveScene()!));

/** The app of a change that a save has or can have. An app that stays on its version is not one. */
const canBeSaved = (app: Row) => app.change === 'new' || app.change === 'moved';
const toChange = (app: Row): Row => ({ source: app.source, ref: app.ref, name: app.name, change: app.change, from: (app.saved as Row | undefined)?.version, to: app.version });

/** The apps of `scan` as they stand to the last save that the person made or accepted. */
export function sinceTheSave(apps: Row[]): Row[] {
  if (!saveScene()) return apps;
  const { accepted } = state();
  const { newest, unanswered } = listed() as { newest?: Row; unanswered: Row[] };
  return apps.map((app) => {
    if (accepted.has(app.ref)) return { ...app, change: 'same', direction: undefined };
    return newest && canBeSaved(app) ? { ...app, inNewestSave: unanswered.some((one) => one.ref === app.ref) } : app;
  });
}

function listed(): Row {
  const { history } = state();
  const kept = history.filter((save) => !save.undoneAt);
  const [newest] = kept;
  const rows = history.map((save) => ({
    ...save, current: save === newest,
    canUndo: save === newest && save.kind !== 'by_hand',
    canGoBack: save !== newest && save.kind === 'by_hand',
  }));
  if (!newest) return { unanswered: [], settings: 'by_hand', history: rows };
  const answered = kept.findIndex((save) => save.kind === 'by_hand' || save.kind === 'answer');
  return {
    newest: { id: newest.id, file: fileOf(newest.id), madeAt: newest.madeAt },
    compareWith: { file: fileOf(kept[answered].id), answeredAt: kept[answered].madeAt },
    unanswered: kept.slice(0, answered).filter((save) => save.kind === 'automatic').flatMap((save) => save.changes as Row[]),
    settings: 'by_hand', history: rows,
  };
}

const NOT_WRITTEN = { code: 'MANIFEST_WRITE_FAILED', message: 'Endstate could not write its copies of the saves.', detail: { reason: 'write_failed', error: 'the entry "notes/theme.ini" is outside the save' },
  remediation: 'Nothing has changed. A restore would refuse the new save as a whole. Save this computer again.' };

const REFUSED = {
  code: 'MANIFEST_VALIDATION_ERROR', message: 'A restore would refuse the file as a whole, so it was not kept: the entry "example" has no place.',
  remediation: 'Save this computer again, and keep that file.',
};

/** `apps` are the rows of `scan`. `waits` holds an answer back when a test wants to look at the screen meanwhile. */
export async function saves(args: string[], apps: Row[], waits: () => Promise<void>): Promise<{ data?: Row; error?: Row }> {
  const scene = saveScene()!;
  const kept = state();
  if (args[0] === 'keep') {
    await waits();
    if (scene === 'installer_running') return { error: INSTALLER_RUNNING };
    if (scene === 'write_failed') return { error: NOT_WRITTEN };
    if (scene === 'refused') return { error: REFUSED };
    kept.startedOver = scene === 'damaged';
    if (kept.startedOver) kept.history = [];
    const at = new Date().toISOString();
    const save = entry('by_hand', `by-hand-${kept.history.length + 1}`, at);
    (save.places as Row[]).push({ place: 'file', at, file: args[args.indexOf('--from') + 1] });
    kept.history.unshift(save);
    // A save by hand answers every change.
    for (const app of apps.filter(canBeSaved)) kept.accepted.add(app.ref);
    kept.undone.clear();
    return { data: { kept: { status: 'saved', id: save.id, newest: true, ...(kept.startedOver && { startedOver: true }) } } };
  }
  if (scene === 'damaged' && !kept.startedOver) {
    return { error: { code: 'MANIFEST_PARSE_ERROR', message: 'The list of saves on this computer is damaged.', remediation: 'Save this computer again. The older saves are not deleted.' } };
  }
  if (args[0] === 'list') return { data: listed() };

  const dryRun = args.includes('--dry-run');
  const byHand = args.includes('--by-hand');
  if (byHand || (args[0] === 'undo' && !dryRun)) await waits();
  if (scene === 'installer_running') return { error: INSTALLER_RUNNING };

  if (args[0] === 'refresh') {
    const at = new Date().toISOString();
    const answer = (status: string, more: Row = {}) => ({ data: { at, localOnly: false, status, notSaved, sources: [{ source: 'winget', status: 'succeeded' }], ...more } });
    const { unanswered, newest } = listed() as { unanswered: Row[]; newest?: Row };
    const changes = apps.filter((app) => canBeSaved(app) && !kept.accepted.has(app.ref));
    const isSaved = (app: Row) => unanswered.some((one) => one.ref === app.ref);
    const waiting = changes.filter((app) => !isSaved(app));
    const toSave = byHand ? waiting : waiting.filter((app) => !kept.undone.has(app.ref));
    const notSaved = [
      ...apps.filter((app) => app.change === 'gone').map((app) => ({ ...toChange(app), reason: 'gone', since: at })),
      ...waiting.filter((app) => !toSave.includes(app)).map((app) => ({ ...toChange(app), reason: 'undone', since: at })),
    ];
    if (!newest) return answer('no_save');
    if (!byHand && !kept.switchedOn) return answer('switched_off');
    if (scene === 'write_failed') return { error: NOT_WRITTEN };
    if (toSave.length === 0 && !(byHand && unanswered.length > 0)) return answer('unchanged');
    const kind = byHand ? 'answer' : 'automatic';
    const save = entry(kind, `${kind}-${kept.history.length + 1}`, at, {
      basedOn: newest.id, changes: toSave.map(toChange), ...(byHand && { answers: [...unanswered, ...toSave.map(toChange)] }),
    });
    kept.history.unshift(save);
    if (byHand) for (const app of changes) kept.accepted.add(app.ref);
    return answer('saved', { save: { ...save, current: true, canUndo: true } });
  }

  const [newest] = kept.history.filter((save) => !save.undoneAt);
  if (args[args.indexOf('--id') + 1] !== newest?.id) return { error: { code: 'SAVE_NOT_NEWEST', message: 'There is a newer save. Look at the list again.' } };
  const to = args.includes('--to') ? kept.history.find((save) => save.id === args[args.indexOf('--to') + 1]) : kept.history.find((save) => save.id === newest.basedOn);
  if (!to) return { error: { code: 'SAVE_NOT_KEPT', message: 'Endstate cannot go back to this save.', remediation: 'Run \'endstate saves list\' and choose a save with "canGoBack": true.' } };
  const left = kept.history.slice(0, kept.history.indexOf(to)).filter((save) => !save.undoneAt);
  // Going back takes each change out of the save: a new app leaves it, and another version becomes the one from before.
  const changes = left.flatMap((save) => save.changes as Row[]).map((one) => (one.change === 'new' ? { ...one, change: 'gone', from: one.to, to: undefined } : { ...one, from: one.to, to: one.from }));
  const settings = args.includes('--to') ? [{ module: 'example-notes', name: 'Example Notes' }] : [];
  if (!dryRun) {
    if (scene === 'write_failed') return { error: NOT_WRITTEN };
    for (const save of left) {
      save.undoneAt = new Date().toISOString();
      for (const one of [...(save.changes as Row[]), ...((save.answers as Row[] | undefined) ?? [])]) {
        kept.accepted.delete(one.ref);
        if (!args.includes('--to')) kept.undone.add(one.ref);
      }
    }
  }
  return { data: { dryRun, undone: newest, newest: { id: to.id, file: fileOf(to.id), madeAt: to.madeAt }, changes, settings } };
}

/** What `schedule status` and `schedule set` add. */
export function scheduleOfSaves(args: string[]): Row {
  const scene = saveScene();
  if (!scene) return {};
  const kept = state();
  if (args[0] === 'set') kept.switchedOn = args[args.indexOf('--save-changes') + 1] === 'on';
  if (!kept.switchedOn) return { ...(scene !== 'first' && { saveChanges: false }), daily: { registered: false } };
  return {
    saveChanges: true,
    daily: scene === 'not_registered'
      ? { registered: false, reason: 'NO_USER_SESSION', remedy: 'Sign in to a desktop session and turn this on again.' }
      : scene === 'other_account' ? { registered: false, reason: 'OTHER_ACCOUNT', remedy: 'Endstate can save by itself for one account of a computer. Turn the daily run off in the other account first.' }
      : scene === 'not_known' ? { reason: 'NOT_KNOWN', remedy: 'Look again in a moment.' }
      : { registered: true, interval: scene === 'weekly' ? 'weekly' : 'daily' },
  };
}
