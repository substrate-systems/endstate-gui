import type { ApplyAction } from '@/types';
import { plainName, quotedName } from './setup-text';

/**
 * The name of settings from the ID of their module alone: "apps.demo-console" is "Demo Console". The setup can give an
 * app any name, and a tick writes the files of the module, so no text of the setup may stand beside that tick.
 */
export const moduleName = (moduleId: string): string => moduleId
  .slice(moduleId.indexOf('.') + 1)
  .replace(/[-_.]+/g, ' ')
  .trim()
  .replace(/(^| )\p{Ll}/gu, (letter) => letter.toUpperCase());

const lettersOf = (name: string): string => name.replace(/[-_. ]+/g, '').toLowerCase();
/** `moduleName`, written as an app of the run writes it: "apps.officesuite" is "OfficeSuite". Only a name with the same letters counts, so no other words get beside the tick. One without a capital is often the ID itself. */
export function spelledName(moduleId: string, apps: ReadonlyArray<{ name?: string }>): string {
  const name = moduleName(moduleId);
  return apps.map((app) => plainName(app.name)).find((other) => other && other !== other.toLowerCase() && lettersOf(other) === lettersOf(name)) ?? name;
}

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
