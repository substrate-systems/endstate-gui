/**
 * Run Artifacts - Persist run bundles for report trustworthiness
 * 
 * Each command run (capture, preview, apply, check/verify) creates a bundle:
 * - <profilesDirectory>/Runs/<runId>/
 *   - summary.json (validated with Zod)
 *   - diagnostics.txt
 *   - engine.log (stdout+stderr, truncated if huge)
 *   - events.jsonl (ndjson events if streaming enabled)
 */

import { z } from 'zod';
import { withoutIcons } from './png-icon';
import { invoke, isEngineAvailable, isTauriRuntime } from './tauri-bridge';
import { joinLocalPath } from './local-path';

/** Maximum log size before truncation (100KB) */
const MAX_LOG_SIZE = 100 * 1024;

/** Zod schema for run summary */
export const RunSummarySchema = z.object({
  runId: z.string(),
  /** The engine's id of the run, which its undo commands name. */
  stateRunId: z.string().optional(),
  command: z.enum(['capture', 'apply', 'verify']),
  mode: z.enum(['capture', 'preview', 'apply', 'verify']),
  timestamp: z.string(),
  profileName: z.string().optional(),
  profilePath: z.string().optional(),
  /** The file with the password that the save came from. */
  lockedPath: z.string().optional().catch(undefined),
  outcome: z.enum(['success', 'partial', 'failed', 'unknown']),
  counts: z.object({
    captured: z.number().optional(),
    installed: z.number().optional(),
    alreadyPresent: z.number().optional(),
    skipped: z.number().optional(),
    failed: z.number().optional(),
    missing: z.number().optional(),
    present: z.number().optional(),
  }).optional(),
  durationMs: z.number().optional(),
  // Artifact paths from GUI's run bundle (source of truth for Reports)
  artifactPaths: z.object({
    logFile: z.string().optional(),
    eventsFile: z.string().optional(),
    stateFile: z.string().optional(),
  }).optional(),
  // For the history of the setups. A run of an older Endstate has none of these, and a damaged one does not hide its run.
  /** The run was a try, which changes nothing. */
  dryRun: z.boolean().optional().catch(undefined),
  /** Nobody saw its end: an error, the end of Endstate or of the computer stopped it. */
  unfinished: z.boolean().optional().catch(undefined),
  /** The apps that it installed. */
  apps: z.array(z.object({ name: z.string(), ref: z.string().optional(), source: z.string().optional() })).optional().catch(undefined),
  /** It brought settings, and the apps that they belong to. */
  restored: z.boolean().optional().catch(undefined),
  settingsOf: z.array(z.string()).optional().catch(undefined),
  /** The extensions and tools that it added. */
  additions: z.array(z.object({ kind: z.string(), name: z.string() })).optional().catch(undefined),
  /** The places of the settings that it looked at, by the name of their app. */
  settingPlaces: z.array(z.object({ app: z.string(), paths: z.array(z.string()) })).optional().catch(undefined),
  /** The places where it wrote nothing, because the save has nothing for them or they held it already. */
  unwritten: z.array(z.string()).optional().catch(undefined),
  /** It had settings of Home Manager. */
  homeManager: z.boolean().optional().catch(undefined),
  /** What of it went back since. */
  undone: z.enum(['all', 'apps', 'settings']).optional().catch(undefined),
  /** It did not go back whole: a part of it stayed, or all of it. */
  undoneAs: z.enum(['partly', 'nothing']).optional().catch(undefined),
  /** The apps with a setting that the undo left as it is. */
  undoneLeft: z.array(z.string()).optional().catch(undefined),
});

export type RunSummary = z.infer<typeof RunSummarySchema>;

/** Run bundle paths */
export interface RunBundle {
  runId: string;
  directory: string;
  summaryPath: string;
  diagnosticsPath: string;
  logPath: string;
  eventsPath: string;
}

/** Generate a unique run ID */
export function generateRunId(): string {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${timestamp}_${suffix}`;
}

/** Get the Runs directory path */
export function getRunsDirectory(profilesDirectory: string): string {
  return joinLocalPath(profilesDirectory, 'Runs');
}

/** The summary file inside a run folder. The host reads it by this name, so the layout lives here. */
const RUN_SUMMARY_FILE = 'summary.json';

function runBundlePaths(runsDirectory: string, runId: string): RunBundle {
  const directory = joinLocalPath(runsDirectory, runId);
  return {
    runId,
    directory,
    summaryPath: joinLocalPath(directory, RUN_SUMMARY_FILE),
    diagnosticsPath: joinLocalPath(directory, 'diagnostics.txt'),
    logPath: joinLocalPath(directory, 'engine.log'),
    eventsPath: joinLocalPath(directory, 'events.jsonl'),
  };
}

/** Create a run bundle directory and return paths */
export async function createRunBundle(
  profilesDirectory: string,
  runId: string
): Promise<RunBundle | null> {
  if (!isTauriRuntime()) {
    console.debug('[run-artifacts] Skipping bundle creation in web mode');
    return null;
  }

  const bundle = runBundlePaths(getRunsDirectory(profilesDirectory), runId);

  try {
    await invoke('ensure_dir', { path: bundle.directory });
    return bundle;
  } catch (err) {
    console.error('[run-artifacts] Failed to create bundle directory:', err);
    return null;
  }
}

/** Write the summary.json file */
export async function writeSummary(
  bundle: RunBundle,
  summary: RunSummary
): Promise<boolean> {
  if (!isTauriRuntime()) return false;

  // Validate with Zod before writing
  const validation = RunSummarySchema.safeParse(summary);
  if (!validation.success) {
    console.error('[run-artifacts] Invalid summary:', validation.error);
    return false;
  }

  const content = JSON.stringify(validation.data, null, 2);
  // The power can fail while a setup runs, and a half file would hide its run.
  const write = () => invoke('write_text_file', { path: bundle.summaryPath, content, inOneStep: true });
  try {
    await write().catch(async () => {
      // Another program can have the file open for a moment. Without this write, a good setup would stand as one without an end.
      await new Promise((resolve) => { setTimeout(resolve, 500); });
      await write();
    });
    return true;
  } catch (err) {
    console.error('[run-artifacts] Failed to write summary:', err);
    return false;
  }
}

/** Write the diagnostics.txt file */
export async function writeDiagnostics(
  bundle: RunBundle,
  diagnostics: string
): Promise<boolean> {
  if (!isTauriRuntime()) return false;

  try {
    await invoke('write_text_file', { path: bundle.diagnosticsPath, content: withoutIcons(diagnostics) });
    return true;
  } catch (err) {
    console.error('[run-artifacts] Failed to write diagnostics:', err);
    return false;
  }
}

/** Log buffer for accumulating engine output */
export class RunLogBuffer {
  private buffer: string[] = [];
  private totalSize = 0;
  private truncated = false;

  append(text: string): void {
    if (this.truncated) return;
    
    this.buffer.push(text);
    this.totalSize += text.length;
    
    if (this.totalSize > MAX_LOG_SIZE) {
      this.truncated = true;
    }
  }

  getContent(): string {
    let content = this.buffer.join('');
    if (this.truncated) {
      content = content.slice(0, MAX_LOG_SIZE) + '\n\n(truncated - log exceeded 100KB)';
    }
    return content;
  }

  isTruncated(): boolean {
    return this.truncated;
  }
}

/** Write the engine.log file */
export async function writeLog(
  bundle: RunBundle,
  logContent: string
): Promise<boolean> {
  if (!isTauriRuntime()) return false;

  try {
    // Truncate if too large
    let content = withoutIcons(logContent);
    if (content.length > MAX_LOG_SIZE) {
      content = content.slice(0, MAX_LOG_SIZE) + '\n\n(truncated - log exceeded 100KB)';
    }
    await invoke('write_text_file', { path: bundle.logPath, content });
    return true;
  } catch (err) {
    console.error('[run-artifacts] Failed to write log:', err);
    return false;
  }
}

/** How many saved runs one read lists: the host opens one summary file per run. */
const RECENT_RUNS_LIMIT = 50;

/** Keeps the file of a run up to date while it runs: one write at a time, and the newest state is the one that counts. */
export class RunSummaryKeeper {
  private next: (() => RunSummary) | null = null;
  private writing: Promise<void> | null = null;

  constructor(private readonly bundle: RunBundle) {}

  note(summary: () => RunSummary): void {
    this.next = summary;
    this.writing ??= this.write();
  }

  /** Nothing overwrites the file after this. */
  async end(): Promise<void> {
    this.next = null;
    await this.writing;
  }

  private async write(): Promise<void> {
    while (this.next) {
      const summary = this.next;
      this.next = null;
      await writeSummary(this.bundle, summary());
    }
    this.writing = null;
  }
}

export interface SavedRuns {
  /** The newest saved runs that could be read, newest first. */
  runs: Array<{ bundle: RunBundle; summary: RunSummary }>;
  /** Run folders saved on disk, including any beyond the limit or without a readable summary. */
  total: number;
}

/** What the host's `list_saved_runs` command returns. */
interface SavedRunsReply {
  runs: Array<{ runId: string; summary: unknown }>;
  total: number;
}

/**
 * Read the newest saved runs through the host's `list_saved_runs` command. A Runs folder that
 * cannot be read throws, so the caller can show that instead of "no runs".
 */
export async function loadRunSummaries(
  profilesDirectory: string,
  limit: number = RECENT_RUNS_LIMIT
): Promise<SavedRuns> {
  // Reading is the one saved-run step the dev bridge can do too; writing a run folder stays desktop-only.
  if (!isEngineAvailable()) return { runs: [], total: 0 };

  const runsDir = getRunsDirectory(profilesDirectory);
  const reply = await invoke<SavedRunsReply>('list_saved_runs', {
    runsDirectory: runsDir,
    summaryFile: RUN_SUMMARY_FILE,
    limit,
  });

  const runs: SavedRuns['runs'] = [];
  for (const { runId, summary } of reply.runs) {
    const parsed = RunSummarySchema.safeParse(summary);
    if (parsed.success) runs.push({ bundle: runBundlePaths(runsDir, runId), summary: parsed.data });
    else console.warn('[run-artifacts] Invalid summary file:', runId);
  }
  runs.sort((a, b) => new Date(b.summary.timestamp).getTime() - new Date(a.summary.timestamp).getTime());

  return { runs, total: reply.total };
}

/** The kinds that save a run folder. Checks and undos save none, so a count names its kinds. */
const SAVED_RUN_KINDS = 'captures, previews and setups';

/** What a run list says it holds: all of the saved runs of those kinds, or a part of them. */
export function runCountLabel(shown: number, total: number): string {
  if (shown < total) return `Showing ${shown} of ${total} ${SAVED_RUN_KINDS}`;
  return `${SAVED_RUN_KINDS.charAt(0).toUpperCase()}${SAVED_RUN_KINDS.slice(1)} · ${total} ${total === 1 ? 'run' : 'runs'}`;
}

/** A saved run's kind in the words of the capture and setup screens ("apply" is the engine's word). */
export function runKindLabel(mode: RunSummary['mode']): string {
  switch (mode) {
    case 'capture': return 'Capture';
    case 'preview': return 'Preview';
    case 'apply': return 'Setup';
    case 'verify': return 'Check';
  }
}

/** Generate diagnostics text for a run */
export function generateDiagnosticsText(params: {
  command: string;
  mode: string;
  profileName?: string;
  profilePath?: string;
  outputPath?: string;
  counts?: Record<string, number>;
  apps?: string[];
}): string {
  const lines: string[] = [
    '=== Run Diagnostics ===',
    `Command: ${params.command}`,
    `Mode: ${params.mode}`,
    `Timestamp: ${new Date().toISOString()}`,
  ];

  if (params.profileName) {
    lines.push(`Profile: ${params.profileName}`);
  }
  if (params.profilePath) {
    lines.push(`Profile path: ${params.profilePath}`);
  }
  if (params.outputPath) {
    lines.push(`Output path: ${params.outputPath}`);
  }

  if (params.counts) {
    lines.push('', '--- Counts ---');
    for (const [key, value] of Object.entries(params.counts)) {
      if (value !== undefined) {
        lines.push(`${key}: ${value}`);
      }
    }
  }

  if (params.apps && params.apps.length > 0) {
    lines.push('', '--- Apps ---');
    for (const app of params.apps.slice(0, 100)) {
      lines.push(`  - ${app}`);
    }
    if (params.apps.length > 100) {
      lines.push(`  ... and ${params.apps.length - 100} more`);
    }
  }

  return lines.join('\n');
}
