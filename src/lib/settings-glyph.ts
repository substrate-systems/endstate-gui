import { FolderOpen, Folder, Keyboard, Monitor, Moon, Mouse, PanelBottom, Settings2, Shield, type LucideIcon } from 'lucide-react';
import { settingsKind } from './settings-kind';

/** The last word of the id says what the settings are about, as the catalog of the engine names it. */
const ABOUT: ReadonlyArray<readonly [RegExp, LucideIcon]> = [
  [/^explorer-launch/, FolderOpen], [/^(explorer|file)/, Folder], [/^key/, Keyboard], [/^mouse/, Mouse], [/^(privacy|ads)/, Shield],
  [/^(taskbar|panel|dock)/, PanelBottom], [/^(personalization|light|dark|theme)/, Moon],
];

/** The picture for settings of the system, which have no icon of an app. Undefined for an app. */
export function settingsGlyph(module: string | undefined): LucideIcon | undefined {
  if (!module) return undefined;
  const kind = settingsKind(module);
  if (kind === 'app') return undefined;
  const topic = module.slice(module.indexOf('.') + 1).toLowerCase();
  return ABOUT.find(([is]) => is.test(topic))?.[1] ?? (kind === 'desktop' ? Monitor : Settings2);
}
