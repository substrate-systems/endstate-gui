import type { ApplyAction } from '@/types';
import { plainName, quotedName } from './setup-text';

/** The display name of each module a run's actions name, by module id. A module without a name is left out. */
export function moduleNamesFromActions(actions: ReadonlyArray<Pick<ApplyAction, 'name' | 'mapping'>> | undefined): Map<string, string> {
  const names = new Map<string, string>();
  for (const action of actions ?? []) {
    const moduleId = action.mapping?.moduleId;
    const name = plainName(action.name);
    if (moduleId && name && !names.has(moduleId)) names.set(moduleId, name);
  }
  return names;
}

/**
 * Engine text with each known module id replaced by the app's name in quotation marks. The engine writes warnings
 * such as "Settings of apps.example-editor have no restore entries"; people know the app, not the
 * module. The ids come from the run's own actions, matched whole and longest first, so an id
 * that starts another id never cuts it short. An id the run names no app for stays as written.
 */
export function nameModulesInText(text: string, names: ReadonlyMap<string, string>): string {
  if (names.size === 0) return text;
  const ids = [...names.keys()].sort((a, b) => b.length - a.length);
  return text.replace(wholeIds(ids), (_match, lead: string, id: string) => `${lead}${quotedName(names.get(id)) || id}`);
}

/** Engine text names this module by its id. */
export const namesModule = (text: string, moduleId: string): boolean => wholeIds([moduleId]).test(text);

/** Finds these ids in engine text, each whole. */
function wholeIds(ids: readonly string[]): RegExp {
  const escaped = ids.map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // A literal alternation of exact ids, not a pattern that guesses what an id looks like.
  // The leading boundary is a group, not a lookbehind, which older macOS webviews cannot parse.
  return new RegExp(`(^|[^\\w.-])(${escaped.join('|')})(?![\\w-]|\\.\\w)`, 'g');
}
