/** The rows of the app list. The engine's answer has them, and its events only say what happened to each. */
import type { ApplyAction } from '@/types';
import { formatAppIdentity } from './app-identity';
import { isAppEvent } from './app-event-kind';
import { reconcileLiveActivity, type AppEvent } from './apply-utils';
import {
  entriesOf, joinAppEvents, namesakeSources, networkPlaceOf, otherSourcesOf, packagesOf, rowsOfEvents, sourcesOf, unusualManagersOf, versionsOf,
} from './join-apps';
import { placeText } from './restore-entries';
import { hasBox, waitsForSetup, type AppBox } from './setup-choices';
import type { SetupAnswer } from './setup-look';
import { programIdentity, skippedReason } from './setup-reasons';
import type { SettingsRow } from './setup-settings';
import { appModuleKey } from './settings-kind';
import { labelled, plainName } from './setup-text';
import { splitPackageIdentity } from './source-inventory';

export interface SetupRows {
  /** Every row in the order of the list. `kind` says what a row is. */
  events: AppEvent[];
  /** What the answer says of a row. A row that is no app has nothing here. */
  actionOf: ReadonlyMap<AppEvent, ApplyAction>;
}

interface RowContext {
  configModuleMap?: Record<string, string>;
  dryRun?: boolean;
}

/** The mapped action has the replacement's name. Inspection names the app that was saved. */
function savedName(row: ApplyAction, savedApps: SetupAnswer['savedApps']): string | undefined {
  const candidates = savedApps?.filter(({ manifestAppId }) => manifestAppId === row.id) ?? [];
  const ref = splitPackageIdentity(row.mapping?.sourceId)?.name.toLowerCase();
  const byRef = ref ? candidates.filter(({ packageRefs }) => packageRefs.some((name) => name.toLowerCase() === ref)) : [];
  const names = new Set((byRef.length ? byRef : candidates).map(({ displayName }) => plainName(displayName)).filter(Boolean));
  return names.size === 1 ? [...names][0] : undefined;
}

/** What came differently, in the same words for the screen and for comparing two looks. */
export function appDifference(row: ApplyAction, savedApps?: SetupAnswer['savedApps'], live = false) {
  const { mapping, status } = row;
  const isHere = status === 'present' || status === 'installed' || (live && row.addedOnFailure);
  // An app that waits for the one-time setup comes in the same run.
  const willCome = !live && (status === 'to_install' || waitsForSetup(row));
  if (!mapping || row.selected === false || !(isHere || willCome)) return {};
  const { outcome, alternative, facts, suggestions, note } = mapping;
  const chosen = alternative ? suggestions?.find(({ id }) => id === alternative) : undefined;
  // The chosen suggestion has its own facts. The row can still have facts about the old app.
  const loss = (alternative ? chosen?.facts : facts)?.lose?.trim();
  return {
    ...(outcome === 'stand_in' && alternative && { replacement: { original: savedName(row, savedApps) } }),
    ...(outcome === 'partial' || loss ? { less: {
      text: status === 'present' ? 'comes without something the original had' : live ? 'came without something the original had' : 'would come without something the original had',
      reason: loss || note?.trim() || undefined,
    } } : {}),
  };
}

/** An older engine streams the settings that it copies as items, under this start of an id. */
const OLD_COPY = 'copy:';

/** Joins the events to the answer. An app without an event has a row all the same, after the app before it. */
export function setupRows(
  events: readonly AppEvent[], actions: readonly ApplyAction[] | undefined, { configModuleMap, dryRun = false }: RowContext = {},
): SetupRows {
  const rows = [...actions ?? []];
  const found = rowsOfEvents([...events], rows);
  const lastOf = new Map([...found].map(([event, row]) => [row, event]));
  const added = new Map<AppEvent | undefined, AppEvent[]>();
  let previous: AppEvent | undefined;
  for (const row of rows) {
    if (lastOf.has(row)) {
      previous = lastOf.get(row);
      continue;
    }
    const [event] = joinAppEvents(reconcileLiveActivity([], entriesOf(row), dryRun), [row], configModuleMap);
    found.set(event, row);
    added.set(previous, [...(added.get(previous) ?? []), event]);
  }
  const list = events.filter((event) => !isAppEvent(event) || found.has(event) || !event.app.startsWith(OLD_COPY))
    .flatMap((event) => [event, ...(added.get(event) ?? [])]);
  // Apps before the first one with an event.
  list.splice(Math.max(0, list.findIndex(isAppEvent)), 0, ...(added.get(undefined) ?? []));

  const actionOf = new Map<AppEvent, ApplyAction>();
  const shown = list.map((event): AppEvent => {
    const row = found.get(event);
    const own: AppEvent = row?.standsFor ? { ...event, kind: 'settings-only' } : event;
    if (row) actionOf.set(own, row);
    return own;
  });
  return { events: shown, actionOf };
}

/** Where an app comes from, when that is not what this computer uses anyway, or when another row has the same name. */
function sourceNotes(row: ApplyAction, rows: readonly ApplyAction[], runningOnUnix: boolean): string[] {
  const tells = otherSourcesOf(row).length > 0 || unusualManagersOf(row, runningOnUnix).length > 0;
  return (tells ? sourcesOf(row) : namesakeSources(row, rows)).map((source) => labelled('Source', source));
}

const versionNotes = (row: ApplyAction): string[] => versionsOf(row).map((version) => labelled('Version', version));

/** One row of the app list. */
export interface AppLine {
  /** Its status, for the word and the colour in front of the name. */
  event: AppEvent;
  row: ApplyAction;
  name: string;
  /** What stands below the name, one line each. */
  notes: string[];
  /** What decides that the row is in the run. */
  box?: AppBox & { ticked: boolean };
  /** The box stands on this row. */
  showsBox: boolean;
}

/** Rows that share a box are one block, the row with the box first. Every other row is a block of its own. */
export function appBlocks(
  answer: SetupAnswer, boxes: ReadonlyArray<AppBox & { ticked: boolean }>, settings: readonly SettingsRow[], needsSetup: boolean,
): AppLine[][] {
  const { events, actionOf } = setupRows([], answer.actions, { configModuleMap: answer.configModuleMap, dryRun: true });
  const boxOf = new Map(boxes.flatMap((box) => box.rows.map((row) => [row, box] as const)));
  const notesOf = (row: ApplyAction, name: string, box?: AppBox): string[] => {
    // An id stands for more than one app of this box, so only the sources tell what a tick gets.
    const isShared = !!box && box.rows.flatMap(entriesOf).length > box.ids.size;
    return [
      ...packagesOf(row, name).map((ref) => labelled('Package', ref)),
      ...(isShared ? sourcesOf(row).map((source) => labelled('Source', source)) : sourceNotes(row, answer.actions ?? [], answer.runningOnUnix)),
      ...versionNotes(row),
      ...(row.status === 'skipped' ? skippedReason(row, answer.actions, needsSetup) : []),
      ...entriesOf(row).flatMap((entry) => networkPlaceOf(entry) ?? []).map((place) => `The run looks at this place on a network: ${placeText(place)}`),
    ];
  };
  const blocks = new Map<AppBox | AppEvent, AppLine[]>();
  for (const event of events) {
    const row = actionOf.get(event)!;
    const name = (row.mapping && programIdentity(row).name) || event.name || formatAppIdentity(event.app);
    const box = boxOf.get(row);
    const setting = row.standsFor && settings.find(({ id }) => appModuleKey(id) === appModuleKey(row.standsFor!));
    const line: AppLine = {
      event, row, name, ...(box ? { box } : {}), showsBox: !!box && hasBox(row),
      notes: row.standsFor ? (setting && !setting.works ? [setting.why!] : []) : notesOf(row, name, box),
    };
    blocks.set(box ?? event, [...(blocks.get(box ?? event) ?? []), line]);
  }
  return [...blocks.values()].map((block) => {
    const [first, ...others] = [...block.filter(({ showsBox }) => showsBox), ...block.filter(({ showsBox }) => !showsBox)];
    return [first, ...others.map((line) => ({ ...line, showsBox: false, notes: [...line.notes, 'Goes with the app above'] }))];
  });
}
