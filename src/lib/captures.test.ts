import { beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('./tauri-bridge', () => ({ invoke }));
import { holdCaptures, makeCapture, readCapture } from './captures';

let number = 0;
/** A capture whose file the engine names in its own way. */
const made = async () => {
  const path = `/cache/capture_${++number}.endstate`;
  await makeCapture(async (at) => { at(path); return { outputPath: `/cache/./capture_${number}.endstate` }; });
  return { path, said: `/cache/./capture_${number}.endstate` };
};
const gone = () => invoke.mock.calls.map(([, { path }]) => path as string);

beforeEach(async () => {
  invoke.mockReset().mockResolvedValue(undefined);
  await holdCaptures([]);
  invoke.mockClear();
});

describe('a capture', () => {
  it('stays while the page holds it, by either name, and goes after that', async () => {
    const [first, second] = [await made(), await made()];
    await holdCaptures([first.said, second.path, undefined]);
    expect(gone()).toEqual([]);
    await holdCaptures([second.path]);
    expect(gone()).toEqual([first.path]);
    await holdCaptures([]);
    expect(gone()).toEqual([first.path, second.path]);
  });

  it('stays after a run that read it, until the page says that it does not hold it', async () => {
    const { path, said } = await made();
    await readCapture(said, async () => undefined);
    await holdCaptures([path]);
    await readCapture(said, async () => undefined);
    expect(gone()).toEqual([]);
    await holdCaptures([]);
    expect(gone()).toEqual([path]);
  });

  it('goes only when the last run that reads it has ended, also after a failure', async () => {
    const { path, said } = await made();
    let end: (error?: Error) => void = () => {};
    const upload = readCapture(said, () => new Promise<void>((resolve, reject) => { end = (error) => (error ? reject(error) : resolve()); }));
    await readCapture(path, async () => undefined);
    await holdCaptures([]);
    expect(gone()).toEqual([]);
    end(new Error('offline'));
    await expect(upload).rejects.toThrow('offline');
    expect(gone()).toEqual([path]);
  });

  it('is not taken from the engine that writes it', async () => {
    let end = () => {};
    const run = makeCapture(async (at) => { at('/cache/capture_new.endstate'); await new Promise<void>((resolve) => { end = resolve; }); return {}; });
    await holdCaptures([]);
    expect(gone()).toEqual([]);
    end();
    await run;
    await holdCaptures([]);
    expect(gone()).toEqual(['/cache/capture_new.endstate']);
  });

  it('leaves nothing when it fails', async () => {
    await expect(makeCapture(async (at) => { at('/cache/capture_failed.endstate'); throw new Error('no'); })).rejects.toThrow('no');
    expect(gone()).toEqual(['/cache/capture_failed.endstate']);
  });

  it('that the system does not give up now is asked again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { path } = await made();
    invoke.mockRejectedValueOnce('busy');
    await holdCaptures([]);
    await holdCaptures([]);
    expect(gone()).toEqual([path, path]);
  });

  it('is the only file that goes: a save of the person is only read', async () => {
    await readCapture('/home/example/desk.endstate', async () => undefined);
    await readCapture(undefined, async () => undefined);
    await holdCaptures([]);
    expect(gone()).toEqual([]);
  });
});
