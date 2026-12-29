import { FolderOpen, Folder, Keyboard, Monitor, Moon, Mouse, PanelBottom, Settings2, Shield, type LucideIcon } from 'lucide-react';
import { settingsKind } from './settings-kind';

/** By the id in the catalog of the engine. */
const PICTURES: ReadonlyMap<string, LucideIcon> = new Map([
  ['explorer', Folder], ['explorer-launch', FolderOpen], ['keyboard', Keyboard], ['mouse', Mouse], ['personalization', Moon], ['privacy', Shield],
  ['taskbar', PanelBottom], ['taskbar-extra', PanelBottom],
]);

/** The picture for settings of the system, which have no icon of an app. Undefined for an app. */
export function settingsGlyph(module: string | undefined): LucideIcon | undefined {
  if (!module) return undefined;
  const kind = settingsKind(module);
  if (kind === 'app') return undefined;
  return PICTURES.get(module.slice(module.indexOf('.') + 1)) ?? (kind === 'desktop' ? Monitor : Settings2);
}
