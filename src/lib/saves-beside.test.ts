import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readableBeside } from './saves-beside';

const invoke = vi.fn();
const LOCKED = '/saves/desk (locked).endstate';
let there: string[] = [];
let locked: string[] = [];
beforeEach(() => {
  there = [LOCKED]; locked = [LOCKED];
  invoke.mockReset().mockImplementation(async (command: string, args: { path: string; paths: string[] }) => (command === 'check_file_exists' ? there.includes(args.path) : args.paths.filter((path) => locked.includes(path))));
  Object.defineProperty(window, '__TAURI_INTERNALS__', { configurable: true, value: {} });
  Object.defineProperty(window, '__TAURI__', { configurable: true, value: { core: { invoke } } });
});
afterEach(() => { for (const name of ['__TAURI_INTERNALS__', '__TAURI__']) Reflect.deleteProperty(window, name); });
const file = (path: string, modified = 0) => ({ name: path, path, modified });

it('names the newest save without a password in the same folder, and counts the others', async () => {
  there.push('/saves/old.endstate', '/saves/new.endstate', '/other/newest.endstate', '/saves/second (locked).endstate', '/saves/list.jsonc');
  locked.push('/saves/second (locked).endstate');
  expect(await readableBeside(LOCKED, [file('/saves/old.endstate', 1), file('/saves/new.endstate', 2), file('/other/newest.endstate', 9), file('/saves/second (locked).endstate', 8), file('/saves/list.jsonc', 7), file(LOCKED, 10)]))
    .toEqual({ name: 'new', path: '/saves/new.endstate', more: 1 });
});

it('knows the file with the same name in a folder that is not listed', async () => {
  there.push('/saves/desk.endstate');
  expect(await readableBeside(LOCKED, [])).toEqual({ name: 'desk', path: '/saves/desk.endstate', more: 0 });
});

it('says nothing when there is none, when it is gone, and when nobody can tell', async () => {
  expect(await readableBeside(LOCKED, [file('/saves/gone.endstate')])).toBeUndefined();
  there.push('/saves/desk.endstate');
  locked = [];
  expect(await readableBeside(LOCKED, [])).toBeUndefined();
  invoke.mockRejectedValue(new Error('no answer'));
  expect(await readableBeside(LOCKED, [])).toBeUndefined();
});
