import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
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
 * GH_ANSWER and GH_STATUS in `env` set what that function prints and returns.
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
    const result = spawnSync('bash', ['-c', `gh() { echo "$*" >> "$GH_LOG"; printf '%s' "\${GH_ANSWER:-}"; return "\${GH_STATUS:-0}"; }\n${step.run}`], {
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
  assert.equal(tokenStep.uses.split('@')[0], 'actions/create-github-app-token');
  assert.equal(releaseStep.if, PUSH_ONLY);
  assert.equal(releaseStep.uses.split('@')[0], 'googleapis/release-please-action');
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

test('the WinGet version comes from the typed input or, without one, from the release tag', async () => {
  const { jobs } = await loadWorkflow('winget');
  const derive = namedStep(jobs.publish, 'Derive version from tag or input');
  const run = async (typed) => (await runStepScript({ run: `${derive.run}\ncat version.out` }, {
    env: { INPUT_VERSION: typed, GITHUB_REF_NAME: 'gui-v3.2.1', GITHUB_OUTPUT: 'version.out' },
  })).output;

  assert.equal(derive.env.INPUT_VERSION, '${{ inputs.version }}');
  assert.equal(await run(''), 'value=3.2.1\n');
  assert.equal(await run('3.1.0'), 'value=3.1.0\n');
  assert.equal(await run('$(echo 9)"; echo 9'), 'value=$(echo 9)"; echo 9\n', 'the input is text, not shell');
});

test('a job of its own syncs the winget-pkgs fork, and the daily watch syncs it too', async () => {
  const winget = await loadWorkflow('winget');
  const watch = await loadWorkflow('winget-watch');
  const uses = (value) => JSON.stringify(value).split('WINGET_FORK_SYNC_TOKEN').length - 1;

  assert.deepEqual(winget.permissions, { contents: 'read' });
  assert.ok(!JSON.stringify(winget.jobs.publish).includes('WINGET_FORK_SYNC_TOKEN'), 'the publish job must not name the sync token');

  for (const [workflow, job] of [[winget, winget.jobs['sync-fork']], [watch, watch.jobs['winget-token']]]) {
    const sync = namedStep(job, 'Sync the winget-pkgs fork');
    assert.deepEqual(sync.env, {
      FORK_OWNER: '${{ steps.token.outputs.fork_owner }}',
      GH_TOKEN: '${{ secrets.WINGET_FORK_SYNC_TOKEN }}',
    });
    assert.equal(uses(workflow), uses(sync), 'nothing else in the workflow names the sync token');
    assert.equal(sync.if, undefined);
    assert.ok(!sync['continue-on-error'] && !job['continue-on-error'], 'a refused sync must turn the run red');
    assert.ok(job.steps.findIndex((step) => step.id === 'token') < job.steps.indexOf(sync));

    const actions = job.steps.filter((step) => step.uses);
    assert.deepEqual(actions.map((step) => step.uses.split('@')[0]), ['actions/checkout'], 'the job runs no other action');
    assert.ok(actions[0].with['sparse-checkout'].split('\n').includes(sync.run.replace('bash ', '')));
  }
});

test('only the two fork sync jobs use the environment that holds the sync token', async () => {
  const users = [];
  for (const file of (await readdir('.github/workflows')).sort()) {
    const { jobs } = await loadWorkflow(file.replace(/\.yml$/, ''));
    for (const [id, job] of Object.entries(jobs)) {
      if (JSON.stringify(job).includes('winget-fork-sync')) users.push(`${file} ${id}`);
    }
  }
  assert.deepEqual(users, ['winget-watch.yml winget-token', 'winget.yml sync-fork']);

  for (const [name, id] of [['winget', 'sync-fork'], ['winget-watch', 'winget-token']]) {
    const { jobs } = await loadWorkflow(name);
    assert.deepEqual(jobs[id].environment, { name: 'winget-fork-sync', deployment: false });
  }
  assert.equal((await loadWorkflow('winget')).jobs.publish.environment, undefined);
});

test('the WinGet publish runs after a refused fork sync but not after a failed token check', async () => {
  const { 'sync-fork': sync, publish } = (await loadWorkflow('winget')).jobs;

  assert.equal(publish.needs, 'sync-fork');
  assert.equal(publish.if, "${{ !cancelled() && needs.sync-fork.outputs.token_check == 'success' }}");
  assert.deepEqual(sync.outputs, {
    fork_owner: '${{ steps.token.outputs.fork_owner }}',
    token_check: '${{ steps.token.outcome }}',
  });
  assert.equal(namedStep(publish, 'Publish to WinGet').with['fork-user'], '${{ needs.sync-fork.outputs.fork_owner }}');
});

test('every workflow names its actions by a full commit', async () => {
  const files = (await readdir('.github/workflows')).filter((file) => /\.ya?ml$/.test(file));
  assert.ok(files.length > 0);
  const unpinned = [];
  for (const file of files) {
    const { jobs } = parse(await readFile(`.github/workflows/${file}`, 'utf8'));
    const references = Object.values(jobs).flatMap((job) => [job, ...(job.steps ?? [])]).flatMap(({ uses }) => uses ?? []);
    for (const reference of references) {
      if (!reference.startsWith('./') && !/@[0-9a-f]{40}$/.test(reference)) unpinned.push(`${file}: ${reference}`);
    }
  }
  assert.deepEqual(unpinned, []);
});

test('the fork sync skips only an absent secret and names the secret that GitHub refuses', async () => {
  // Git can check the script out with CRLF on Windows, where bash would not read it.
  const run = (await readFile('scripts/sync-winget-fork.sh', 'utf8')).replaceAll('\r\n', '\n');
  const sync = (env) => runStepScript({ run }, { env: { FORK_OWNER: 'example', GH_TOKEN: 'placeholder', ...env } });

  const absent = await sync({ GH_TOKEN: '' });
  assert.equal(absent.status, 0);
  assert.deepEqual(absent.calls, []);
  assert.match(absent.output, /^The WINGET_FORK_SYNC_TOKEN secret is not set[^\n]*\n$/);

  const ownerless = await sync({ FORK_OWNER: '' });
  assert.notEqual(ownerless.status, 0);
  assert.deepEqual(ownerless.calls, []);

  const synced = await sync({ GH_ANSWER: 'Successfully fetched' });
  assert.equal(synced.status, 0);
  assert.deepEqual(synced.calls, ['api --method POST repos/example/winget-pkgs/merge-upstream -f branch=master --jq .message']);
  assert.equal(synced.output, 'example/winget-pkgs: Successfully fetched\n');

  for (const code of [401, 403, 404, 422]) {
    const refused = await sync({ GH_ANSWER: `{"status":"${code}"}\ngh: Refused (HTTP ${code})`, GH_STATUS: '1' });
    assert.equal(refused.status, 1);
    const advice = code === 403 ? 'If this is not a rate limit, renew' : 'Renew';
    assert.equal(
      refused.output,
      '::error::GitHub refused WINGET_FORK_SYNC_TOKEN for the sync of example/winget-pkgs. '
        + `${advice} that token on the example account and replace the secret in the winget-fork-sync environment. `
        + `GitHub's answer: {"status":"${code}"}%0Agh: Refused (HTTP ${code})\n`,
    );
  }

  const unavailable = await sync({ GH_ANSWER: 'gh: Bad gateway (HTTP 502)', GH_STATUS: '1' });
  assert.equal(unavailable.status, 1);
  assert.match(unavailable.output, /^::error::[^\n]*Bad gateway \(HTTP 502\)\n$/);
  assert.doesNotMatch(unavailable.output, /renew/i, 'an outage is not a fault of the token');
});
