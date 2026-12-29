/** What a person has to look at in an app before they use the settings that came, one row for each sentence of the engine. */
import type { CommandWarning } from '@/types';
import { entriesOf } from '@/lib/join-apps';
import { appModuleKey } from '@/lib/settings-kind';
import { asLine, plainName } from '@/lib/setup-text';
import type { AppRow } from './app-rows';

/** The settings can do harm on another computer, for example folder pairs of a sync with another drive letter. */
export const NEEDS_A_LOOK = 'settings_need_a_look';
export const needsALook = ({ code }: Pick<CommandWarning, 'code'>): boolean => code === NEEDS_A_LOOK;

export interface LookFirst {
  key: string;
  /** Its settings, as the engine names them. */
  module: string;
  name: string;
  /** The row of its app, when the setup has it. */
  app?: AppRow;
  says: string;
}

interface Known {
  rows: readonly AppRow[];
  moduleNames: ReadonlyMap<string, string>;
  /** The settings of this setup, with the apps that they belong to. */
  settings?: ReadonlyArray<{ id: string; owners?: readonly string[] }>;
}

export function lookFirst(warnings: readonly CommandWarning[] | undefined, { rows, moduleNames, settings = [] }: Known): LookFirst[] {
  const seen = new Set<string>();
  return (warnings ?? []).filter(needsALook).flatMap(({ moduleId = '', message }): LookFirst[] => {
    const key = `look ${moduleId} ${message}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const isIts = (id: string | undefined) => !!id && !!moduleId && appModuleKey(id) === appModuleKey(moduleId);
    const owners = settings.find(({ id }) => isIts(id))?.owners ?? [];
    const app = rows.find(({ action }) => entriesOf(action).some(({ id, mapping }) => owners.includes(id) || isIts(mapping?.moduleId)));
    const name = app?.name ?? [...moduleNames].find(([id]) => isIts(id))?.[1];
    return [{ key, module: moduleId, name: plainName(name, moduleId.replace(/^apps\./, '')) || 'One of the apps', app, says: asLine(message) }];
  });
}
