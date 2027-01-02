/**
 * What the person ticked in a setup. A tick belongs to what the row said, not to an id: when the setup names something
 * else, the choice falls back to its first state. Nothing but the person changes a tick.
 */
import type { ApplyAction } from '@/types';
import type { AdditionChoices } from './additions';
import { entriesOf, networkPlaceOf, waitsForYes } from './join-apps';
import { ownEntries } from './restore-entries';
import type { VersionChoice } from './saved-versions';
import type { SetupAnswer } from './setup-look';

/** Why the run installs nothing for an entry, whatever else is in the run. */
const FINAL_REASONS = new Set([
  'excluded_by_profile', 'consent_required', 'unfree_consent_required', 'alternative_not_available', 'no_package_identity', 'manual_required',
]);
const staysOut = ({ status, reason }: ApplyAction): boolean =>
  status === 'skipped' && !!reason && (FINAL_REASONS.has(reason) || reason.startsWith('unsupported_on_'));

const isDuplicate = ({ status, reason }: ApplyAction): boolean => status === 'skipped' && reason === 'duplicate_package';

/** The program comes when the person agrees to the one-time setup of its package manager. */
export const waitsForSetup = ({ reason }: ApplyAction): boolean => reason === 'backend_unavailable';

/**
 * The row has a box. A tick on an app that the plan skips would promise an install that never happens, except when the
 * run can still get it. An app that is here already keeps its box, because the check after the run looks at it. This
 * running app has nothing to choose, and nor has a row that the engine made for settings.
 */
export function hasBox(row: ApplyAction): boolean {
  if (row.thisApp) return false;
  return entriesOf(row).some((entry) => !entry.standsFor
    && (entry.status !== 'skipped' || ((waitsForYes(entry) || waitsForSetup(entry)) && !staysOut(entry) && !isDuplicate(entry))));
}

/** What the row says that a run gets. The version here of an app that is installed is no part of that. */
const keyOf = (entry: ApplyAction): string => JSON.stringify([
  entry.id, entry.ref ?? '', entry.driver ?? '', entry.source ?? '', entry.otherSource ?? '',
  entry.status === 'present' ? '' : entry.version ?? '', networkPlaceOf(entry) ?? '',
]);

/** One box of the app list. An id stands for every app of the setup that has exactly this id, so rows that share an id share a box. */
export interface AppBox {
  rows: ApplyAction[];
  /** The ids of every entry in these rows. */
  ids: ReadonlySet<string>;
  /** A box starts ticked, except when an entry in it waits for a yes. */
  startsTicked: boolean;
}

export function appBoxes(answer: Pick<SetupAnswer, 'actions'> | null): AppBox[] {
  const byId = new Map<string, AppBox>();
  for (const row of answer?.actions ?? []) {
    if (row.thisApp || row.standsFor) continue;
    const ids = entriesOf(row).map((entry) => entry.id);
    // A row that joins several entries can share an id with more than one box, which makes them one.
    const shared = [...new Set(ids.flatMap((id) => byId.get(id) ?? []))];
    const rows = [...shared.flatMap((other) => other.rows), row];
    const box: AppBox = {
      rows, ids: new Set([...shared.flatMap((other) => [...other.ids]), ...ids]), startsTicked: !rows.flatMap(entriesOf).some(waitsForYes),
    };
    for (const id of box.ids) byId.set(id, box);
  }
  return [...new Set(byId.values())].filter((box) => box.rows.some(hasBox));
}

/** A tick or its removal, and what the screen said then. */
interface Choice {
  ticked: boolean;
  shown: readonly string[];
}

export interface SetupChoices {
  /** By app id. */
  apps: ReadonlyMap<string, Choice>;
  /** What the setup writes and checks itself. */
  own?: Choice;
  /** By module key: only what the person changed, so settings that go and come back are as the person left them. */
  settings: Readonly<Record<string, boolean>>;
  /** By module key: which saved version goes where, when the person chose. */
  versions?: Readonly<Record<string, VersionChoice>>;
  /** The extensions and tools that a person added. Absent until the person changes something. */
  additions?: AdditionChoices;
  /** The person wants settings back. */
  restores: boolean;
}

export const NO_CHOICES: SetupChoices = { apps: new Map(), settings: {}, restores: false };

const keysOf = (box: AppBox): string[] => box.rows.flatMap(entriesOf).map(keyOf);

/** What the setup writes and checks itself, as one text. That a run brings a row is no part of what the row says. */
const ownKey = (answer: SetupAnswer | null): string =>
  JSON.stringify([ownEntries(answer?.restoreEntries).map((row) => ({ ...row, selected: undefined })), answer?.networkPaths ?? []]);

/** A yes to other words than those on screen is no yes. A no stays: it can only leave an app out. */
export function isTicked(box: AppBox, { apps }: Pick<SetupChoices, 'apps'>): boolean {
  const choices = [...box.ids].map((id) => apps.get(id));
  if (choices.some((choice) => choice && !choice.ticked)) return false;
  if (box.startsTicked) return true;
  const seen = new Set(choices.flatMap((choice) => choice?.shown ?? []));
  return choices.every(Boolean) && keysOf(box).every((key) => seen.has(key));
}

export const isOwnTicked = (answer: SetupAnswer | null, { own }: SetupChoices): boolean => !!own?.ticked && own.shown[0] === ownKey(answer);

export function tickBoxes(choices: SetupChoices, boxes: readonly AppBox[], ticked: boolean): SetupChoices {
  const apps = new Map(choices.apps);
  for (const box of boxes) for (const id of box.ids) apps.set(id, { ticked, shown: keysOf(box) });
  return { ...choices, apps };
}

export const tickOwn = (choices: SetupChoices, answer: SetupAnswer | null, ticked: boolean): SetupChoices =>
  ({ ...choices, own: { ticked, shown: [ownKey(answer)] } });

/** The choices after the person chose another match for these apps: they start again. */
export const forgetApps = (choices: SetupChoices, ids: ReadonlySet<string>): SetupChoices =>
  ({ ...choices, apps: new Map([...choices.apps].filter(([id]) => !ids.has(id))) });

/** The person ticked something, and the box is empty now, because the setup names something else there. */
export function lostTicks(answer: SetupAnswer | null, choices: SetupChoices): boolean {
  return (!!choices.own?.ticked && !isOwnTicked(answer, choices))
    || appBoxes(answer).some((box) => !isTicked(box, choices) && [...box.ids].every((id) => choices.apps.get(id)?.ticked));
}
