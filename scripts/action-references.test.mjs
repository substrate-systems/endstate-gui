import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { parse } from 'yaml';

async function filesUnder(directory, pattern) {
  try {
    const names = await readdir(directory, { recursive: true });
    return names.filter((name) => pattern.test(name)).map((name) => `${directory}/${name}`);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

test('workflows and composite actions name every action by a full commit', async () => {
  const workflows = await filesUnder('.github/workflows', /^[^/\\]+\.ya?ml$/);
  const actions = await filesUnder('.github/actions', /(^|[/\\])action\.ya?ml$/);
  assert.ok(workflows.length > 0);

  const unpinned = [];
  for (const file of [...workflows, ...actions]) {
    const { jobs = {}, runs } = parse(await readFile(file, 'utf8'));
    const users = [...Object.values(jobs).flatMap((job) => [job, ...(job.steps ?? [])]), ...(runs?.steps ?? [])];
    for (const { uses } of users) {
      if (uses && !uses.startsWith('./') && !/@[0-9a-f]{40}$/.test(uses)) unpinned.push(`${file}: ${uses}`);
    }
  }
  assert.deepEqual(unpinned, []);
});
