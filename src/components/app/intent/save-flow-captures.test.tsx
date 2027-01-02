/** The page and the files behind it: what a page offers with a capture works, because the capture is there. */
import { beforeEach, expect, it, vi } from 'vitest';

const disk = vi.hoisted(() => new Set<string>());
vi.mock('../../../lib/tauri-bridge', async (original) => ({
  ...(await original<object>()),
  invoke: async (command: string, { path }: { path: string }) => { if (command === 'delete_file_silent') disk.delete(path); },
}));
import { makeCapture, readCapture } from '../../../lib/captures';
import { answerOf, app, module } from '../../../test/save-answer';
import { capture, closeCard, openApp, openSave, rested, saveButton, saveNow } from '../../../test/save-flow';
import { fireEvent, screen, waitFor } from '../../../test/test-utils';
import type { CaptureResult, SaveFlowProps } from './save-flow';

const PASSWORD = 'seven quiet lamps, invented';
let count = 0;
beforeEach(() => disk.clear());

/** A computer whose engine writes an entry for each capture, and where each reader fails without it. */
const open = async ({ failWrites = 0, failUploads = 0, ...more }: Partial<SaveFlowProps> & { failWrites?: number; failUploads?: number } = {}) => {
  const look = (out: readonly string[] = [], withoutKept: readonly string[] = []): CaptureResult => capture({
    ...answerOf(
      ['Notes', 'Mail'].filter((name) => !out.some((id) => id.includes(name))).map((name) => app(name)),
      [module('Notes', { filesCaptured: 4, keptOnly: [{ message: 'Endstate keeps these files and never sets them.', saved: withoutKept.length === 0 }] }), module('Mail')].filter(({ id }) => !out.includes(id)),
    ),
    privateContent: [],
  });
  const engine = (out?: readonly string[], withoutKept?: readonly string[]) => makeCapture(async (at) => {
    const outputPath = `/cache/capture_${++count}.endstate`;
    at(outputPath);
    disk.add(outputPath);
    return { ...look(out, withoutKept), outputPath };
  });
  const reads = (path: string | undefined) => { if (!disk.has(path!)) throw new Error(`No such file: ${path}`); };
  const uploaded: string[] = [];
  const written: string[] = [];
  const view = await openSave({
    hostedBackupSupported: true, hostedBackupSignedIn: true, hostedBackupSubscriptionStatus: 'active', onOpenHostedBackup: vi.fn(),
    onStartCapture: vi.fn(() => engine()),
    onCaptureWithout: vi.fn(engine),
    onSaveToFile: vi.fn(({ outputPath }, { fileName, password }) => readCapture(outputPath, async () => {
      reads(outputPath);
      if (failWrites-- > 0) throw new Error('The disk is full');
      written.push(outputPath!);
      return { saved: true, path: `/home/example/${fileName}`, onThisDisk: true, ...(password !== undefined && { locked: true }) };
    })),
    onPushToHostedBackup: vi.fn((path) => readCapture(path, async () => {
      reads(path);
      if (failUploads-- > 0) throw new Error('Offline');
      uploaded.push(path);
      return true;
    })),
    ...more,
  });
  rested();
  return { ...view, uploaded, written };
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const copy = () => press('Copy to Endstate Cloud');
const withoutKept = () => { fireEvent.click(openApp('Notes').getByRole('switch', { name: 'Keep a copy of files that a setup does not bring back' })); closeCard(); };
const withoutApp = () => { fireEvent.click(openApp('Notes').getAllByRole('switch')[0]); closeCard(); };
/** What the page let go is gone by now. */
const settled = () => new Promise((resolve) => { setTimeout(resolve, 20); });

it.each([['the first look', () => {}, 1], ['a look without the files that a save only keeps', withoutKept, 2]])('a saved page can copy its capture online, as often as the person asks: %s', async (_, change, captures) => {
  const { uploaded, props } = await open({ failUploads: 1 });
  change();
  await saveNow();
  await settled();
  copy();
  expect(await screen.findByText(/The copy to Endstate Cloud failed\. Offline/)).toBeVisible();
  copy();
  await waitFor(() => expect(uploaded).toHaveLength(1));
  await settled();
  copy();
  await waitFor(() => expect(uploaded).toHaveLength(2));
  expect(screen.queryByText(/No such file/)).toBeNull();
  expect(disk.size).toBe(captures);
  const before = [...disk];
  press('Done');
  expect(props.onBack).toHaveBeenCalled();
  await waitFor(() => expect(before.filter((path) => disk.has(path))).toEqual([]));
});

it.each([['the first look', () => {}], ['without the kept files', withoutKept], ['without an app', withoutApp]])('a failed file can be tried again, and another one written after it: %s', async (_, change) => {
  const { written } = await open({ failWrites: 2 });
  change();
  fireEvent.click(saveButton());
  for (let left = 2; left > 0; left--) {
    const again = await screen.findByRole('button', { name: 'Try again' });
    await settled();
    rested();
    fireEvent.click(again);
    await waitFor(() => expect(again).not.toBeInTheDocument());
  }
  await screen.findByRole('heading', { name: /^Saved/ });
  await settled();
  press('Back');
  rested();
  await saveNow();
  expect(written).toHaveLength(2);
});

it('a page after another choice has its own capture, and the one before it stays no longer than its page', async () => {
  const { uploaded, written } = await open();
  withoutKept();
  await saveNow();
  press('Back');
  withoutKept();
  await saveNow();
  await settled();
  copy();
  await waitFor(() => expect(uploaded).toEqual([written[1]]));
  expect(written[1]).not.toBe(written[0]);
  await waitFor(() => expect([...disk]).toEqual([written[1]]));
});

it('the page for a password keeps the capture that it made without a login, also after a failed lock', async () => {
  const login = (outputPath: string | undefined, found: boolean) => ({ privateContent: found ? [{ moduleId: 'apps.mail', displayName: 'Mail', reason: 'login_found' as const }] : [], outputPath });
  const made = (found: boolean, leave: readonly string[] = []) => makeCapture(async (at) => {
    const outputPath = `/cache/capture_${++count}.endstate`;
    at(outputPath);
    disk.add(outputPath);
    return capture({ ...answerOf([app('Notes'), app('Mail')], [module('Notes'), module('Mail')].filter(({ id }) => !leave.includes(id))), ...login(outputPath, found) });
  });
  const { written } = await open({ canLock: true, failWrites: 1, onStartCapture: vi.fn(() => made(true)), onCaptureWithout: vi.fn((ids) => made(false, ids)) });
  fireEvent.click(saveButton());
  fireEvent.click(await screen.findByRole('button', { name: /^Leave/ }));
  await waitFor(() => expect(disk.size).toBe(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Leave/ })).toBeNull());
  await settled();
  for (const label of ['Password', 'Type it again']) fireEvent.change(screen.getByLabelText(label), { target: { value: PASSWORD } });
  press('Lock and save');
  const again = await screen.findByRole('button', { name: 'Try again' });
  await settled();
  fireEvent.click(again);
  await screen.findByRole('heading', { name: /^Saved and locked/ });
  expect(written).toEqual([`/cache/capture_${count}.endstate`]);
  expect(disk.size).toBe(2);
});
