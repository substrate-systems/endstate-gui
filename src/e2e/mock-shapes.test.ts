import { beforeEach, expect, it } from 'vitest';
import { stepsOf } from '../test/contract-samples';
import { manageCommand } from './mock-manage';
import { SAVE_SCENES } from './mock-saves';
import { UPDATE_SCENES } from './mock-updates';

/**
 * The browser tests see only the fake engine. A field that it invents, or that has another kind of value than in the
 * samples of the engine's contract, would hide a fault of the screen. Of these commands the samples hold every field.
 */
const kindOf = (value: unknown) => (Array.isArray(value) ? 'list' : value === null ? 'nothing' : typeof value);
function fieldsOf(value: unknown, path = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((one) => fieldsOf(one, `${path}[]`));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, one]) => [`${path}.${key}: ${kindOf(one)}`, ...fieldsOf(one, `${path}.${key}`)]);
}

const w = window as unknown as Record<string, unknown>;
beforeEach(() => {
  for (const key of Object.keys(w)) if (/^__endstate_e2e/i.test(key)) delete w[key];
  w.__ENDSTATE_E2E_MANAGE__ = 'few';
});

const samplesOf = (command: string) => stepsOf(command).flatMap(({ answer }) => fieldsOf(answer.data));
/** An undo names a whole entry of the list, and the samples undo only some kinds of save. */
const ENTRIES = samplesOf('saves list').flatMap((field) => (field.startsWith('.history[].') ? [field.replace('.history[]', '.undone')] : []));

/** In the text of the contract, and in no sample of it yet. */
const DOCUMENTED = ['.apps[].inNewestSave: boolean'];

/** The fields that the answer has and that no sample of its command has. */
async function invented(command: string, args: string[]): Promise<string[]> {
  const said = await manageCommand(command, args);
  const samples = samplesOf([command, ...args.slice(0, 1).filter((arg) => !arg.startsWith('-'))].join(' '));
  expect(samples.length).toBeGreaterThan(0);
  const sampled = new Set([...samples, ...(args[0] === 'undo' ? ENTRIES : []), ...(command === 'scan' ? DOCUMENTED : [])]);
  return fieldsOf(JSON.parse(JSON.stringify(said?.data ?? null))).filter((field) => !sampled.has(field));
}

it.each(UPDATE_SCENES)('install-updates invents no field (%s)', async (scene) => {
  w.__ENDSTATE_E2E_UPDATES__ = scene;
  const { data } = (await manageCommand('updates', []))!;
  w.__ENDSTATE_E2E_FILES__ = { 'list.json': JSON.stringify(data) };
  expect(await invented('install-updates', ['--from', 'list.json'])).toEqual([]);
});

it.each(SAVE_SCENES)('saves and its switch invent no field (%s)', async (scene) => {
  w.__ENDSTATE_E2E_SAVES__ = scene;
  const ask = async (command: string, ...args: string[]) => expect(await invented(command, args)).toEqual([]);
  await ask('saves', 'list');
  await ask('saves', 'refresh', '--from', 'list.json');
  await ask('saves', 'refresh', '--by-hand', '--from', 'list.json');
  const newest = async () => ((await manageCommand('saves', ['list']))!.data as { newest?: { id: string } } | null)?.newest?.id ?? 'none';
  await ask('saves', 'undo', '--id', await newest(), '--dry-run');
  await ask('saves', 'undo', '--id', await newest());
  await ask('saves', 'keep', '--from', 'mine.endstate');
  await ask('saves', 'list');
  await ask('schedule', 'set', '--save-changes', 'on');
});
