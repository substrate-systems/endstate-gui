import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';

const PUSH_ONLY = "github.event_name == 'push'";
const RELEASE_TAG = '${{ needs.release-please.outputs.tag_name || github.event.inputs.tag_name }}';

async function loadWorkflow(name) {
  return parse(await readFile(`.github/workflows/${name}.yml`, 'utf8'));
}

function namedStep(job, name) {
  const found = job.steps.find((step) => step.name === name);
  assert.ok(found, `missing named step: ${name}`);
  return found;
}

/**
 * Runs a workflow step's shell script with `gh` replaced by a function that records its arguments.
 * A function needs no executable file, so a temporary folder mounted noexec still works.
 * HOME and the XDG folders point into the same throwaway folder, so a real CLI that slips past the
 * function writes its state there and never into the repository; the folder is removed afterwards.
 */
async function runStepScript(step, { env = {}, packageVersion = '0.0.0' } = {}) {
  const directory = await mkdtemp(join(resolve(tmpdir()), 'workflow-step-'));
  try {
    const ghLog = join(directory, 'gh.log');
    await writeFile(join(directory, 'package.json'), JSON.stringify({ version: packageVersion }));
    await writeFile(ghLog, '');
    const result = spawnSync('bash', ['-c', `gh() { echo "$*" >> "$GH_LOG"; }\n${step.run}`], {
      cwd: directory,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        HOME: directory,
        XDG_CONFIG_HOME: join(directory, '.config'),
        XDG_STATE_HOME: join(directory, '.local', 'state'),
        GH_LOG: ghLog,
        GITHUB_STEP_SUMMARY: join(directory, 'summary.md'),
        GITHUB_REPOSITORY: 'example/repository',
        ...env,
      },
    });
    const calls = (await readFile(ghLog, 'utf8')).split('\n').filter(Boolean);
    return { status: result.status, output: result.stdout + result.stderr, calls };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('release-please creates tagged draft releases for pre-publish verification', async () => {
  const config = JSON.parse(await readFile('release-please-config.json', 'utf8'));

  assert.equal(config.draft, true);
  assert.equal(config['force-tag-creation'], true);
});

test('release workflow runs release automation only for pushes', async () => {
  const workflow = await loadWorkflow('release-please');
  const job = workflow.jobs['release-please'];
  const tokenStep = namedStep(job, 'Mint GitHub App installation token');
  const releaseStep = namedStep(job, 'Run release-please');
  const releaseActions = Object.values(workflow.jobs)
    .flatMap((candidate) => candidate.steps)
    .filter((step) => step.uses?.startsWith('googleapis/release-please-action@'));

  assert.equal(releaseActions.length, 1, 'release-please must have one combined invocation');
  assert.equal(tokenStep.if, PUSH_ONLY);
  assert.equal(tokenStep.uses, 'actions/create-github-app-token@v1');
  assert.equal(releaseStep.if, PUSH_ONLY);
  assert.equal(releaseStep.uses, 'googleapis/release-please-action@v4');
  assert.equal(releaseStep.id, 'release');

  assert.equal(job.outputs.release_created, '${{ steps.release.outputs.release_created }}');
  assert.equal(job.outputs.tag_name, '${{ steps.release.outputs.tag_name }}');
  assert.equal(
    workflow.jobs.build.if,
    "${{ needs.release-please.outputs.release_created == 'true' || github.event_name == 'workflow_dispatch' }}",
  );
  assert.equal(workflow.jobs.build.needs, 'release-please');
  assert.equal(namedStep(workflow.jobs.build, 'Publish verified release').env.TAG, RELEASE_TAG);
});

test('release-please keeps the Rust lockfile package version synchronized', async () => {
  const config = JSON.parse(await readFile('release-please-config.json', 'utf8'));
  const cargoLockUpdater = config['extra-files'].find(
    (entry) => typeof entry === 'object' && entry.path === 'src-tauri/Cargo.lock',
  );

  assert.deepEqual(cargoLockUpdater, {
    type: 'toml',
    path: 'src-tauri/Cargo.lock',
    jsonpath: "$.package[?(@.name.value == 'endstate-gui')].version",
  });
});

test('release workflow publishes only the current package tag as Latest', async () => {
  const build = (await loadWorkflow('release-please')).jobs.build;
  const upload = build.steps.find((step) => step.uses?.startsWith('tauri-apps/tauri-action@'));
  const hold = namedStep(build, 'Hold release as draft until installers are verified');
  const publish = namedStep(build, 'Publish verified release');
  const backstop = namedStep(build, 'On failure, keep the release draft and out of Latest');

  assert.equal(upload.with.releaseDraft, true);
  assert.equal(backstop.if, '${{ failure() || cancelled() }}');

  // The pre-build hold and the failure backstop both leave the target a draft and out of Latest.
  for (const holdingStep of [hold, backstop]) {
    const { status, calls } = await runStepScript(holdingStep, { env: { TAG: 'gui-v1.0.0' } });
    assert.equal(status, 0);
    assert.deepEqual(calls, ['release edit gui-v1.0.0 --repo example/repository --draft=true --prerelease=false --latest=false']);
  }

  const current = await runStepScript(publish, { env: { TAG: 'gui-v3.2.1' }, packageVersion: '3.2.1' });
  assert.equal(current.status, 0);
  assert.deepEqual(current.calls, ['release edit gui-v3.2.1 --repo example/repository --draft=false --prerelease=false --latest']);

  const historical = await runStepScript(publish, { env: { TAG: 'gui-v3.0.0' }, packageVersion: '3.2.1' });
  assert.equal(historical.status, 0);
  assert.deepEqual(historical.calls, ['release edit gui-v3.0.0 --repo example/repository --draft=false --prerelease=false --latest=false']);
});

test('pull-request CI runs reproducible Rust and production web checks', async () => {
  const workflow = await loadWorkflow('ci');
  const commands = Object.values(workflow.jobs).flatMap((job) => job.steps.map((step) => step.run ?? ''));

  assert.equal(workflow.concurrency['cancel-in-progress'], true);
  for (const command of [
    'cargo test --locked --manifest-path src-tauri/Cargo.toml -p endstate-engine-core',
    'npx tsc --noEmit',
    'npx vite build',
    'npm run test:ci-policy',
  ]) {
    assert.ok(commands.some((run) => run.includes(command)), `no CI step runs: ${command}`);
  }
});

test('bundle workflow always reports a gate and builds Windows and Linux only when classified', async () => {
  const { jobs, concurrency } = await loadWorkflow('bundle-check');
  const classify = jobs['classify-bundle'];

  assert.equal(concurrency['cancel-in-progress'], true);
  assert.equal(classify.outputs.required, '${{ steps.policy.outputs.required }}');
  assert.equal(classify.steps.find((step) => step.id === 'policy').run.includes('node scripts/ci-bundle-policy.mjs'), true);
  const collect = namedStep(classify, 'Collect pull-request paths').run;
  assert.ok(collect.includes('.changed_files') && collect.includes('previous_filename'), 'renames and truncated lists must be handled');

  for (const bundleJob of ['tauri-bundle', 'tauri-bundle-linux']) {
    assert.equal(jobs[bundleJob].needs, 'classify-bundle');
    assert.equal(jobs[bundleJob].if, "needs.classify-bundle.outputs.required == 'true'");
  }
  assert.deepEqual(jobs['bundle-gate'].needs, ['classify-bundle', 'tauri-bundle', 'tauri-bundle-linux']);
  assert.equal(jobs['bundle-gate'].if, '${{ always() }}');
});

test('the bundle gate passes only the results the classification calls for', async () => {
  const { jobs } = await loadWorkflow('bundle-check');
  const gate = namedStep(jobs['bundle-gate'], 'Enforce classified bundle result');
  const run = async (classify, required, windows, linux) => (await runStepScript(gate, {
    env: { CLASSIFY_RESULT: classify, BUNDLE_REQUIRED: required, WINDOWS_BUNDLE_RESULT: windows, LINUX_BUNDLE_RESULT: linux },
  })).status;

  assert.equal(await run('success', 'true', 'success', 'success'), 0);
  assert.equal(await run('success', 'false', 'skipped', 'skipped'), 0);
  assert.equal(await run('success', 'true', 'success', 'failure'), 1, 'a required Linux bundle must pass');
  assert.equal(await run('success', 'true', 'skipped', 'success'), 1, 'a required Windows bundle must not be skipped');
  assert.equal(await run('success', 'false', 'skipped', 'success'), 1, 'a bundle that policy skips must not run');
  assert.equal(await run('failure', 'false', 'skipped', 'skipped'), 1, 'a failed classification must not pass');
  assert.equal(await run('success', '', 'skipped', 'skipped'), 1, 'an unreadable classification must not pass');
});
