/** What a save holds of its settings and a run does not write on this computer. The engine has a sentence for each. */
import type { StayingItem } from '@/types';
import { engineSentence } from './engine-sentence';
import { moduleName } from './module-names';
import { placeText } from './restore-entries';
import { appModuleKey } from './settings-kind';
import { plainName } from './setup-text';

/** With these reasons nothing is left to do, so the engine still calls the run complete. */
const AS_IT_IS: ReadonlySet<string> = new Set(['no_place_on_this_system', 'not_saved', 'kept_only']);
/** The engine calls a run done in part because of this. */
export const isLeftToDo = ({ reason }: StayingItem): boolean => !AS_IT_IS.has(reason);

const reasonsOf = (items: readonly StayingItem[]): string[] => [...new Set(items.map(({ message }) => engineSentence(message)))];

/** Why settings of this module stay in the save, each reason once. Undefined when none of them stays. */
export function whyStays(staying: readonly StayingItem[] | undefined, id: string): string | undefined {
  return reasonsOf((staying ?? []).filter(({ moduleId }) => moduleId && appModuleKey(moduleId) === appModuleKey(id))).join(' ') || undefined;
}

/** The name that the engine gives. */
const nameIn = (staying: readonly StayingItem[], key: string): string | undefined => plainName(staying.find(({ moduleId, displayName }) => displayName && moduleId && appModuleKey(moduleId) === key)?.displayName) || undefined;

/** One line for each app, and one for each entry that the setup has of its own. */
export function staysList(staying: readonly StayingItem[], names: ReadonlyMap<string, string>): Array<{ moduleId?: string; name: string; says: string[] }> {
  const named = new Map([...names].map(([id, name]) => [appModuleKey(id), name]));
  const modules = new Map(staying.flatMap(({ moduleId }) => (moduleId ? [[appModuleKey(moduleId), moduleId] as const] : [])));
  return [
    ...[...modules].map(([key, id]) => ({ moduleId: id, name: nameIn(staying, key) ?? named.get(key) ?? moduleName(id), says: reasonsOf(staying.filter(({ moduleId }) => moduleId && appModuleKey(moduleId) === key)) })),
    ...ownStaying(staying).map((item) => ({ name: placeText(item.path), says: reasonsOf([item]) })),
  ];
}

/** The entries of the setup itself, which belong to no app. */
export const ownStaying = (staying: readonly StayingItem[] = []): StayingItem[] => staying.filter(({ moduleId }) => !moduleId);
