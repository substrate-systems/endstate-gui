/**
 * What becomes of a save on a computer with another system: `plan --target` in a few words per app.
 */

import type { AppSettings } from '@/settings';
import type { DestinationMapping, EndstateEnvelope, PortableSettingResult } from '@/types';
import type { HostOs } from './host-os';
import { runEndstateOnce } from './engine-exec';
import { sourceInventoryTotal, splitPackageIdentity, type SourceInventoryCounts } from './source-inventory';
import { ownEntry } from './own-entry';

export interface TargetPlan {
  /** Only an engine that followed `--target` sends it. */
  target?: string;
  actions?: Array<{
    id: string;
    driver?: string;
    currentStatus?: string;
    plannedAction?: string;
    reason?: string;
    mapping?: Partial<DestinationMapping> & { outcome?: string };
  }>;
  settings?: PortableSettingResult[];
  modules?: Array<{ moduleId: string; displayName: string; appIds?: string[]; files: string }>;
  /** Packages of the distribution, as `manager:name`: those that nothing explains there, and those that only served another package. */
  unmapped?: string[];
  dependencies?: string[];
}

export type Elsewhere = 'installs' | 'choose' | 'stays' | 'unknown';

export interface OtherSystem {
  target: HostOs;
  name: string;
  /** By the app's id in the file. */
  apps: ReadonlyMap<string, { is: Elsewhere; word: string }>;
  /** `along` is null when the engine does not say. */
  settings: ReadonlyMap<string, { word: string; along: boolean | null }>;
  /** By the identity `manager:name` that the save has it from. */
  sources: ReadonlyArray<{ identity: string; is: Elsewhere }>;
}

export const SYSTEM_NAMES: Record<HostOs, string> = { windows: 'Windows', linux: 'Linux', darwin: 'macOS' };

export function otherSystemsOf(host: HostOs | null): HostOs[] {
  return host === null ? [] : (['windows', 'linux'] as const).filter((system) => system !== host);
}

const NOT_KNOWN = { is: 'unknown', word: 'Not known' } as const;
const ASKS_FIRST = new Set(['consent_required', 'unfree_consent_required', 'native_preview_required']);

function wordFor(row: NonNullable<TargetPlan['actions']>[number]): { is: Elsewhere; word: string } {
  const { mapping, reason } = row;
  if (row.driver === 'manual') return { is: 'choose', word: 'You install it yourself' };
  if (row.plannedAction === 'install') return { is: 'installs', word: 'Installs by itself' };
  if (reason === 'duplicate_package') return { is: 'installs', word: 'Comes with another app' };
  if (mapping?.outcome === 'elsewhere') return { is: 'choose', word: 'You get it from its maker' };
  if (reason && ASKS_FIRST.has(reason)) return { is: 'choose', word: 'Asks you first' };
  if (mapping?.suggestions?.length) return { is: 'choose', word: mapping.suggestions.every(({ sameApp }) => sameApp) ? 'Asks you first' : 'Needs a replacement' };
  if (mapping?.outcome === 'not_needed') return { is: 'stays', word: 'Not needed there' };
  // Only the catalogue's own look says this. A reason `unsupported_on_…` is about the package, not about the app.
  if (mapping?.outcome === 'no_match') return { is: 'stays', word: 'Has no version there' };
  return NOT_KNOWN;
}

/** Null when the engine did not follow `--target`: its answer is then about this computer. */
export function readOtherSystem(plan: TargetPlan): OtherSystem | null {
  if (plan.target !== 'windows' && plan.target !== 'linux' && plan.target !== 'darwin') return null;
  const arriving = new Map<string, number>();
  for (const setting of plan.settings ?? []) {
    if (setting.status === 'drift') arriving.set(setting.appId, (arriving.get(setting.appId) ?? 0) + 1);
  }
  const settings = new Map<string, { word: string; along: boolean | null }>([...arriving].map(([id, count]) => [id, { word: `${count} ${count === 1 ? 'comes' : 'come'} along`, along: true }]));
  for (const module of plan.modules ?? []) {
    for (const id of module.appIds ?? []) {
      if (module.files === 'restored') settings.set(id, { word: 'Come along', along: true });
      else if (!settings.has(id)) {
        settings.set(id, module.files === 'by_hand' ? { word: 'In the file, to copy by hand', along: false }
          : module.files === 'stays' ? { word: 'Stay in the file', along: false } : { word: 'Not known', along: null });
      }
    }
  }
  const rows = plan.actions ?? [];
  return {
    target: plan.target,
    name: SYSTEM_NAMES[plan.target],
    apps: new Map(rows.map((row) => [row.id, wordFor(row)])),
    settings,
    sources: [
      ...rows.flatMap((row) => (row.mapping?.sourceId ? [{ identity: row.mapping.sourceId, is: wordFor(row).is }] : [])),
      ...(plan.dependencies ?? []).map((identity) => ({ identity, is: 'stays' as const })),
      ...(plan.unmapped ?? []).map((identity) => ({ identity, is: 'unknown' as const })),
    ],
  };
}

export const isElsewhere = (system: OtherSystem, id: string | undefined): Elsewhere => (id && system.apps.get(id)?.is) || 'unknown';

/** What becomes there of the packages of the distribution, which have no tile. One that the engine does not speak of is not known. */
export function packagesElsewhere(packages: SourceInventoryCounts, system: OtherSystem): Record<Elsewhere, number> {
  const counts = { installs: 0, choose: 0, stays: 0, unknown: 0 };
  for (const { identity, is } of system.sources) if (ownEntry(packages, splitPackageIdentity(identity)?.manager) !== undefined) counts[is] += 1;
  return { ...counts, unknown: Math.max(counts.unknown, sourceInventoryTotal(packages) - counts.installs - counts.choose - counts.stays) };
}

export function countsElsewhere(ids: ReadonlyArray<string | undefined>, system: OtherSystem): Record<Elsewhere, number> {
  const counts = { installs: 0, choose: 0, stays: 0, unknown: 0 };
  for (const id of ids) counts[isElsewhere(system, id)] += 1;
  return counts;
}

/** Whether the settings of an app come back there by themselves. Null when that is not known. */
export const settingsComeAlong = (system: OtherSystem, id: string | undefined): boolean | null => (id ? system.settings.get(id)?.along ?? null : null);

export function elsewhereFact(system: OtherSystem, id: string | undefined): { app: string; settings: string | null } {
  return {
    app: ((id && system.apps.get(id)) || NOT_KNOWN).word,
    settings: (id && system.settings.get(id)?.word) || null,
  };
}

/** Asks the engine about a saved file. It reads the file and the catalogue, and changes nothing. */
export async function askOtherSystem(settings: AppSettings, file: string, target: HostOs): Promise<OtherSystem | null> {
  const result = await runEndstateOnce<EndstateEnvelope<TargetPlan>>(settings, 'plan', ['--manifest', file, '--target', target]);
  return result.envelope?.success && result.envelope.data ? readOtherSystem(result.envelope.data) : null;
}
