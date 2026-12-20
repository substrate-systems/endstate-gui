import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadRunSummaries, runCountLabel, runKindLabel } from './run-artifacts';

vi.mock('./tauri-bridge', () => ({
  invoke: vi.fn(),
  isTauriRuntime: vi.fn(() => true),
}));

import { invoke } from './tauri-bridge';
const mockInvoke = vi.mocked(invoke);

const DIR = '/profiles';

function folder(n: number): string {
  return `${DIR}/Runs/2026-01-01T00-${String(n).padStart(2, '0')}-00_r${n}`;
}

function summaryJson(folderPath: string): string {
  const runId = folderPath.split('/').pop() as string;
  const minute = runId.split('T00-')[1].slice(0, 2);
  return JSON.stringify({
    runId,
    command: 'apply',
    mode: 'apply',
    timestamp: `2026-01-01T00:${minute}:00.000Z`,
    outcome: 'success',
  });
}

/** A Runs folder holding `count` saved runs, listed in no particular order. */
function savedRuns(count: number) {
  const folders = Array.from({ length: count }, (_, i) => folder(i + 1)).reverse();
  folders.splice(1, 0, folders.pop() as string);
  mockInvoke.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
    const path = String(args?.path);
    if (cmd === 'check_file_exists') return true;
    if (cmd === 'read_dir') return folders;
    if (cmd === 'read_text_file') return summaryJson(path.replace(/\/summary\.json$/, ''));
    throw new Error(`unexpected ${cmd}`);
  });
}

describe('loadRunSummaries', () => {
  beforeEach(() => {
    mockInvoke.mockReset();
  });

  it('returns the newest runs first and the number of saved runs behind them', async () => {
    savedRuns(9);
    const { runs, total } = await loadRunSummaries(DIR, 5);
    expect(total).toBe(9);
    expect(runs.map((run) => run.summary.runId.split('_')[1])).toEqual(['r9', 'r8', 'r7', 'r6', 'r5']);
  });

  it('reads no more summaries than it shows', async () => {
    savedRuns(40);
    await loadRunSummaries(DIR, 10);
    const summaryReads = mockInvoke.mock.calls.filter(([cmd]) => cmd === 'read_text_file');
    expect(summaryReads).toHaveLength(10);
  });

  it('refuses to report an unreadable Runs folder as no runs', async () => {
    mockInvoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'check_file_exists') return true;
      throw new Error('permission denied');
    });
    await expect(loadRunSummaries(DIR, 5)).rejects.toThrow('permission denied');
  });

  it('reports a Runs folder that does not exist as none saved', async () => {
    mockInvoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'check_file_exists') return false;
      throw new Error(`unexpected ${cmd}`);
    });
    await expect(loadRunSummaries(DIR, 5)).resolves.toEqual({ runs: [], total: 0 });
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
