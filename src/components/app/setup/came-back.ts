/** What came of the settings of a run, app by app, in the words of the other lists of the result. */
import type { ConfigResolution } from '@/types';
import type { AppEvent } from '@/lib/apply-utils';
import { isPlainSet, listOfFiles } from '@/lib/plain-files';
import { STAYS_SAVED } from '@/lib/saved-versions';
import { appModuleKey } from '@/lib/settings-kind';
import { isLost, OWN_FILES, shownNames, type NewsLine } from './run-rows';

const DOT = ' · ';

const FILE_WORDS: Partial<Record<NonNullable<AppEvent['restoreStatus']>, [after: string, inTry: string]>> = {
  restored: ['came back', 'would come back'],
  skipped_up_to_date: ['already here', 'already here'],
  failed: ['did not come back', 'would not come back'],
  skipped_missing_source: ['not in the save', 'not in the save'],
};
const isAre = (count: number): string => (count === 1 ? 'is' : 'are');
const upper = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** Plain files, or settings that go into the folder of their own version, that are there now or were there before. Nothing else is to say of them. */
export const hasPlainEnd = (set: ConfigResolution, isTry: boolean): boolean => {
  const { resolution, status, reason, cameInPart } = set;
  return (resolution === 'direct' || isPlainSet(set)) && !cameInPart && (status === 'restored' || reason === 'already_up_to_date' || (isTry && status === 'planned' && !reason));
};

const REPLACED = 'What was here is replaced';
const WOULD_REPLACE = 'What is here would be replaced';

type CameBack = NonNullable<NewsLine['list']>[number] & {
  /** What its line is about. `absent`: the save has nothing of it. `other`: a part did not come. */
  end: 'absent' | 'here' | 'came' | 'other';
};

/** The later one counts when the parts of an app ended in different ways. What the save never had is no news beside what came. */
const ENDS: readonly CameBack['end'][] = ['absent', 'here', 'came', 'other'];

/**
 * The files and settings that came back, and those that were here before. `isLossTold`: another line says what did not
 * come back, so it stands there and not here.
 */
export function cameBack({ events, sets, names, isTry, isLossTold }: {
  events: readonly AppEvent[];
  sets: readonly ConfigResolution[];
  names: ReadonlyMap<string, string>;
  isTry: boolean;
  isLossTold: boolean;
}): CameBack[] {
  const lines = new Map<string, { name: string; says: Set<string>; end: CameBack['end'] }>();
  const say = (key: string, name: string, text: string, end: CameBack['end']) => {
    const line = lines.get(key) ?? { name, says: new Set(), end };
    line.says.add(text);
    if (ENDS.indexOf(end) > ENDS.indexOf(line.end)) line.end = end;
    lines.set(key, line);
  };
  const nameOf = (module: string, other?: string) => names.get(module) ?? other ?? appModuleKey(module);

  const versioned = new Set(sets.filter((set) => !isPlainSet(set)).map(({ moduleId, configSetId }) => JSON.stringify([appModuleKey(moduleId), configSetId])));
  const short = new Set(sets.filter((set) => isLost(set, isTry) && !STAYS_SAVED.has(set.reason)).map(({ moduleId }) => appModuleKey(moduleId)));
  const withFiles = new Set(events.filter(({ configSet, module }) => module && (!configSet || isPlainSet({ configSetId: configSet }))).map(({ module }) => appModuleKey(module!)));
  for (const set of sets) {
    // Each plain file says below how it ended.
    if (!hasPlainEnd(set, isTry) || (isPlainSet(set) && withFiles.has(appModuleKey(set.moduleId)))) continue;
    // Another set of the same app did not come, so these are not all of its settings.
    const isPart = short.has(appModuleKey(set.moduleId));
    const isHere = set.reason === 'already_up_to_date';
    const verb = isHere ? `${isPart ? 'was' : 'were'} already here` : `${isTry ? 'would come' : 'came'} back`;
    say(appModuleKey(set.moduleId), nameOf(set.moduleId), `${isPart ? 'A part of the settings' : 'The settings'} ${verb}`, isHere ? 'here' : 'came');
  }

  const files = new Map<string, { of: string; name: string; status: NonNullable<AppEvent['restoreStatus']>; files: string[] }>();
  const replaced = new Set<string>();
  for (const { restoreStatus: status, module, configSet, file = '', name = '', replaced: isReplaced } of events) {
    // The name of a row is "app · file". One that belongs to no app has only the name of the file.
    const app = name.endsWith(DOT + file) ? name.slice(0, -(DOT + file).length) : undefined;
    const of = module ? appModuleKey(module) : app ?? '';
    if (isReplaced) replaced.add(of);
    // A set that the engine made of one saved version has its own line.
    if (!status || !FILE_WORDS[status] || (status === 'failed' && isLossTold) || (module && configSet && versioned.has(JSON.stringify([appModuleKey(module), configSet])))) continue;
    const key = JSON.stringify([of, status]);
    const row = files.get(key) ?? { of, name: module ? nameOf(module, app) : app ?? OWN_FILES, status, files: [] };
    row.files.push(file);
    files.set(key, row);
  }
  for (const { of, name, status, files: its } of files.values()) {
    const [after, inTry] = FILE_WORDS[status]!;
    const verb = status === 'skipped_up_to_date' ? (isTry ? `${isAre(its.length)} ` : its.length === 1 ? 'was ' : 'were ') : status === 'skipped_missing_source' ? `${isAre(its.length)} ` : '';
    say(of, name, `${upper(listOfFiles(its))} ${verb}${isTry ? inTry : after}`, ({ restored: 'came', skipped_up_to_date: 'here', skipped_missing_source: 'absent' } as const)[status as string] ?? 'other');
  }
  // A line that stands elsewhere, such as a loss, has none of these.
  for (const of of replaced) lines.get(of)?.says.add(isTry ? WOULD_REPLACE : REPLACED);
  return [...lines.values()].map((line) => ({ ...line, says: [...line.says] }));
}

/** All of it in one line. Undefined when a part of it did not come, or the save has none of it. */
export function cameBackText(list: readonly CameBack[], isTry: boolean): string | undefined {
  if (list.every(({ end }) => end === 'absent') || list.some(({ end }) => end === 'other')) return undefined;
  const came = list.filter(({ end }) => end === 'came').map(({ name }) => name);
  if (came.length === 0) return `The settings ${isTry ? 'are' : 'were'} already here`;
  return `Settings ${isTry ? 'would come' : 'came'} back: ${shownNames(came)}`;
}

/** Apps of which the list says the same single thing stand together, so a long list of good news stays short. */
export function sameTogether(list: readonly CameBack[]): NonNullable<NewsLine['list']> {
  const groups = new Map<string, { names: string[]; says: string[] }>();
  for (const { name, says } of list) {
    // A sentence about files is about those of one app.
    const key = says.every((text) => /^(The settings|A part of the settings|What) /.test(text)) ? says.join(' ') : JSON.stringify([name, ...says]);
    const group = groups.get(key) ?? { names: [], says };
    group.names.push(name);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ names, says }) => ({ name: names.join(', '), says }));
}
