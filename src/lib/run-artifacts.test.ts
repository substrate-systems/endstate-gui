import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadRunSummaries, runCountLabel, runKindLabel, RunSummaryKeeper, writeDiagnostics, writeLog, writeSummary, type RunBundle, type RunSummary } from './run-artifacts';

vi.mock('./tauri-bridge', () => ({
  invoke: vi.fn(),
  isTauriRuntime: vi.fn(() => true),
  isEngineAvailable: vi.fn(() => true),
}));

import { invoke, isEngineAvailable, isTauriRuntime } from './tauri-bridge';
const mockInvoke = vi.mocked(invoke);
const mockIsEngineAvailable = vi.mocked(isEngineAvailable);
const mockIsTauriRuntime = vi.mocked(isTauriRuntime);

const DIR = '/profiles';

function summary(n: number) {
  const runId = `2026-01-01T00-${String(n).padStart(2, '0')}-00_r${n}`;
  return {
    runId,
    command: 'apply',
    mode: 'apply',
    timestamp: `2026-01-01T00:${String(n).padStart(2, '0')}:00.000Z`,
    outcome: 'success',
  };
}

/** The host's `list_saved_runs` reply for `count` saved runs: newest first, at most `limit` listed. */
function hostListsRuns(count: number, limit: number, listed: number = count) {
  mockInvoke.mockImplementation(async (cmd: string) => {
    if (cmd !== 'list_saved_runs') throw new Error(`the host has no command ${cmd}`);
    const newest = Array.from({ length: Math.min(listed, limit) }, (_, i) => summary(count - i));
    return { runs: newest.map((entry) => ({ runId: entry.runId, summary: entry })), total: count };
  });
}

describe('loadRunSummaries', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it('asks the host once, by the name and shape the host defines', async () => {
    hostListsRuns(3, 5);
    await loadRunSummaries(DIR, 5);
    expect(mockInvoke.mock.calls).toEqual([
      ['list_saved_runs', { runsDirectory: '/profiles/Runs', summaryFile: 'summary.json', limit: 5 }],
    ]);
  });

  it('returns the newest runs first and the number of saved runs behind them', async () => {
    hostListsRuns(9, 5);
    const { runs, total } = await loadRunSummaries(DIR, 5);
    expect(total).toBe(9);
    expect(runs.map((run) => run.summary.runId.split('_')[1])).toEqual(['r9', 'r8', 'r7', 'r6', 'r5']);
    expect(runs[0].bundle.summaryPath).toBe('/profiles/Runs/2026-01-01T00-09-00_r9/summary.json');
  });

  it('counts a summary that does not match the schema without listing it', async () => {
    mockInvoke.mockResolvedValue({
      runs: [{ runId: '2026-01-01T00-02-00_r2', summary: { runId: 'x' } }, { runId: summary(1).runId, summary: summary(1) }],
      total: 2,
    });
    const { runs, total } = await loadRunSummaries(DIR, 5);
    expect([runs.length, total]).toEqual([1, 2]);
  });

  it('reads the saved runs through the dev bridge, which has an engine but is not the desktop runtime', async () => {
    mockIsTauriRuntime.mockReturnValueOnce(false);
    hostListsRuns(2, 5);
    const { total } = await loadRunSummaries(DIR, 5);
    expect(total).toBe(2);
  });

  it('lists nothing and asks no host in a plain web page', async () => {
    mockIsEngineAvailable.mockReturnValueOnce(false);
    mockIsTauriRuntime.mockReturnValueOnce(false);
    expect(await loadRunSummaries(DIR, 5)).toEqual({ runs: [], total: 0 });
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('refuses to report an unreadable Runs folder as no runs', async () => {
    mockInvoke.mockRejectedValue(new Error('Failed to read the saved runs: permission denied'));
    await expect(loadRunSummaries(DIR, 5)).rejects.toThrow('permission denied');
  });
});

describe('runCountLabel', () => {
  it('names the kinds of run it counts, since checks and undos save no run folder', () => {
    expect(runCountLabel(9, 9)).toBe('Captures, previews and setups · 9 runs');
    expect(runCountLabel(1, 1)).toBe('Captures, previews and setups · 1 run');
    expect(runCountLabel(50, 60)).toBe('Showing 50 of 60 captures, previews and setups');
  });
});

describe('runKindLabel', () => {
  it('words each saved kind as the setup and capture screens do', () => {
    expect(runKindLabel('capture')).toBe('Capture');
    expect(runKindLabel('preview')).toBe('Preview');
    expect(runKindLabel('apply')).toBe('Setup');
  });
});

describe('the files of a run', () => {
  const bundle = { runId: 'r', directory: '/runs/r', summaryPath: '/runs/r/summary.json', logPath: '/runs/r/engine.log', diagnosticsPath: '/runs/r/diagnostics.txt' } as RunBundle;
  const written = () => mockInvoke.mock.calls.map(([, args]) => (args as { content: string }).content);
  const answer = (apps: number) => JSON.stringify({ data: { appsIncluded: Array.from({ length: apps }, (_, i) => ({ id: `app-${i}`, icon: `data:image/png;base64,${'A'.repeat(20_000)}` })) } });

  beforeEach(() => {
    mockInvoke.mockReset();
    mockInvoke.mockResolvedValue(undefined);
    // A test above can leave a prepared answer behind.
    mockIsTauriRuntime.mockReset().mockReturnValue(true);
  });

  it('never hold an icon, and the log keeps what comes after the icons', async () => {
    await writeLog(bundle, `${answer(50)}\n=== STDERR ===\nthe last line`);
    await writeDiagnostics(bundle, answer(2));
    expect(written().join('')).not.toContain('base64');
    // The icons went before the log is cut to its largest size.
    expect(written()[0]).toContain('app-49');
    expect(written()[0]).toContain('the last line');
    expect(written()[0]).not.toContain('truncated');
  });
});

describe('the file of a run that goes on', () => {
  it('writes one state at a time, leaves out the ones that are old already, and nothing after the end', async () => {
    const written: number[] = [];
    const answers: Array<() => void> = [];
    mockInvoke.mockImplementation(async (_command, args) => {
      const { content, inOneStep } = args as { content: string; inOneStep?: boolean };
      expect(inOneStep).toBe(true);
      written.push(JSON.parse(content).counts.installed);
      await new Promise<void>((resolve) => answers.push(resolve));
    });
    const bundle = { summaryPath: '/profiles/Runs/a/summary.json' } as RunBundle;
    const came = (installed: number) => ({ ...summary(1), counts: { installed } }) as RunSummary;
    const keeper = new RunSummaryKeeper(bundle);
    for (const n of [1, 2, 3]) keeper.note(() => came(n));
    expect(written).toEqual([1]);
    answers.shift()!();
    await vi.waitFor(() => expect(written).toEqual([1, 3]));

    keeper.note(() => came(4));
    const end = keeper.end().then(() => void writeSummary(bundle, came(9)));
    answers.shift()!();
    await end;
    await vi.waitFor(() => expect(written).toEqual([1, 3, 9]));
  });

  it('goes on after a write that failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockInvoke.mockReset().mockRejectedValueOnce(new Error('The disk is full')).mockRejectedValueOnce(new Error('The disk is full')).mockResolvedValue(null);
    const keeper = new RunSummaryKeeper({ summaryPath: '/profiles/Runs/a/summary.json' } as RunBundle);
    keeper.note(() => summary(1) as RunSummary);
    await keeper.end();
    keeper.note(() => summary(2) as RunSummary);
    await keeper.end();
    expect(mockInvoke).toHaveBeenCalledTimes(3);
  });

  it('writes once more when another program has the file open for a moment', async () => {
    mockInvoke.mockReset().mockRejectedValueOnce(new Error('The file is in use')).mockResolvedValue(null);
    expect(await writeSummary({ summaryPath: '/profiles/Runs/a/summary.json' } as RunBundle, summary(1) as RunSummary)).toBe(true);
    expect(mockInvoke).toHaveBeenCalledTimes(2);
    expect(mockInvoke.mock.calls[1]).toEqual(mockInvoke.mock.calls[0]);
  });
});
