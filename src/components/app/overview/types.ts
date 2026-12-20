/** Result and counter shapes the run flows share. */

import type { AppEvent } from '@/lib/apply-utils';
import type { RestoreResult, CaptureConfigModule } from '@/types';

export type ActionType = 'capture' | 'setup' | 'check' | null;

export interface ActionResult {
  action: ActionType;
  status: 'success' | 'error';
  summary: string;
  details?: string[];
  appEvents?: AppEvent[];
  counts?: {
    installed?: number;
    skipped?: number;
    failed?: number;
    alreadyPresent?: number;
    toInstall?: number;
    missing?: number;
    total?: number;
    manifestTotal?: number; // Total apps in profile manifest (source of truth)
    configsCaptured?: number;
    configsSkipped?: number;
    configsErrored?: number;
    configsRestored?: number;
  };
  profile?: string;
  timestamp?: string;
  wasPreview?: boolean; // Track if this was a preview (for showing Apply button)
  /** Capture bundle format — 'zip' means config modules may be present */
  outputFormat?: 'jsonc' | 'zip';
  /** Config module IDs successfully captured */
  configsIncluded?: string[];
  /** Config module IDs skipped (no files found) */
  configsSkipped?: string[];
  /** Config module IDs with capture errors */
  configsCaptureErrors?: string[];
  /** Restore items from apply envelope (when --EnableRestore was active) */
  restoreItems?: RestoreResult[];
  /** Path to restore journal file for revert */
  restoreJournalFile?: string;
  /** Available config modules in the profile */
  restoreModulesAvailable?: import('@/types').RestoreModuleRef[];
  /** Structured config module metadata from capture envelope */
  configModules?: CaptureConfigModule[];
  /** Maps winget ID → config module name (from apply/preview envelope) */
  configModuleMap?: Record<string, string>;
}

export interface LiveCounters {
  installed: number;
  alreadyPresent: number;
  skipped: number;
  failed: number;
  configsRestored?: number;
  configsSkipped?: number;
  configsFailed?: number;
}
