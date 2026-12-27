import type { CaptureConfigModule, CapturedApp, EndstateCaptureData } from '@/types';
import { compare, nextLook, NOTHING_SEEN, put, putSettings, tableOf, type LeftOut, type Seen } from '@/lib/save-choices';
import { isSure, whatIsKnown, type KnownSave, type SavedTo } from '@/lib/save-known';
import { readAnswer, type SaveAnswer } from '@/lib/save-model';

/** Parts of an answer of `capture`, on an invented computer. */
export const app = (name: string, more: Partial<CapturedApp> = {}): CapturedApp => {
  const { id = `Example.${name}`, source = 'winget' } = more;
  return { id, name, source, manifestId: `example-${name.toLowerCase()}`, excludeId: `${source}:${id}`, names: [`${source}:${id}`], ...more };
};

export const module = (name: string, more: Partial<CaptureConfigModule> = {}): CaptureConfigModule => ({
  id: `apps.${name.toLowerCase()}`, appId: name.toLowerCase(), displayName: name, status: 'captured', filesCaptured: 2, ...more,
});

export const lost = (reason?: string): Partial<CaptureConfigModule> => ({ status: reason === 'not_found' ? 'skipped' : 'error', reason, filesCaptured: 0 });

/** A whole answer. A module belongs to the app of its name, when the app does not say something else. */
export function answerOf(apps: readonly CapturedApp[], modules: readonly CaptureConfigModule[] = [], more: Partial<EndstateCaptureData> = {}): SaveAnswer & Pick<EndstateCaptureData, 'configModules' | 'appsIncluded'> {
  const appsIncluded = apps.map((one) => ({ moduleIds: modules.filter((module) => module.displayName === one.name).map((module) => module.id), ...one }));
  const named = new Set(appsIncluded.flatMap((one) => one.moduleIds));
  return {
    appsIncluded, configModules: [...modules],
    modulesWithoutApp: modules.filter((module) => !named.has(module.id)).map(({ id, displayName }) => ({ id, displayName })),
    ...more,
  };
}

/** The choice of a person who leaves these out: rows by name, and "Settings of Mail" for the settings of an app. */
export function leaving(answer: SaveAnswer, ...names: string[]): LeftOut {
  const { rows } = readAnswer(answer);
  return names.reduce<LeftOut>((out, name) => {
    const row = rows.find((one) => one.name === name);
    return row ? put(out, row.key, false) : putSettings(out, rows.find((one) => `Settings of ${one.name}` === name)!, false);
  }, new Set());
}

export const firstLook = (answer: SaveAnswer): Seen => nextLook(NOTHING_SEEN, new Set(), answer, isSure).seen;
/** What the screen knows before the save, when these are left out. */
export const known = (look: SaveAnswer, ...out: string[]): KnownSave => whatIsKnown(tableOf(firstLook(look), leaving(look, ...out)));
/** What it knows after the save that wrote `file`. */
export function written(look: SaveAnswer, file: SaveAnswer, out: readonly string[] = [], to?: SavedTo): KnownSave {
  const seen = firstLook(look);
  return whatIsKnown(compare(tableOf(seen, leaving(look, ...out)), seen, file).table, to);
}
