import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';

const PUSH_ONLY = "github.event_name == 'push'";
const RELEASE_TAG = '${{ needs.release-please.outputs.tag_name || github.event.inputs.tag_name }}';

async function loadWorkflow(name) {
  return parse(await readFile(`.github/workflows/${name}.yml`, 'utf8'));
}

/** Workflows that build no release and hold no secret. Every other workflow and every shared action follows the release rules. */
const OUTSIDE_THE_RELEASE = ['ci.yml', 'verify-engine-pin.yml'];

/** Jobs that commit to a branch with the release App's token, so their checkout keeps it. Neither builds an installer. */
const JOBS_THAT_PUSH = ['release-please.yml/release-please', 'engine-drift-check.yml/check-drift'];

/** Every job of the release workflows and every shared action, as `{ where, workflow, job, steps }`. */
async function releaseJobs() {
  const files = (await readdir('.github/workflows')).filter((name) => !OUTSIDE_THE_RELEASE.includes(name));
  const jobs = [];
  for (const file of files) {
    const workflow = parse(await readFile(`.github/workflows/${file}`, 'utf8'));
    for (const [name, job] of Object.entries(workflow.jobs)) {
      jobs.push({ where: `${file}/${name}`, workflow, job, steps: job.steps ?? [] });
    }
  }
  for (const name of await readdir('.github/actions')) {
    const action = parse(await readFile(`.github/actions/${name}/action.yml`, 'utf8'));
    jobs.push({ where: name, workflow: {}, job: {}, steps: action.runs.steps });
  }
  return jobs;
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
    .flatMap((candidate) => candidate.steps ?? []) // a job that calls a reusable workflow has no steps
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
  assert.equal(namedStep(workflow.jobs.publish, 'Publish verified release').env.TAG, RELEASE_TAG);
});

test('the Linux build runs under the same condition as the Windows build, after it, and publishes nothing', async () => {
  const { jobs } = await loadWorkflow('release-please');
  const linux = await loadWorkflow('release-linux');

  // After the Windows build: tauri-action rewrites latest.json from the copy on the release, so two builds at once would lose entries.
  assert.deepEqual(jobs['build-linux'].needs, ['release-please', 'build']);
  assert.equal(jobs['build-linux'].if, jobs.build.if);
  assert.equal(jobs['build-linux'].uses, './.github/workflows/release-linux.yml');
  assert.equal(jobs['build-linux'].with.tag_name, RELEASE_TAG);

  // Only the publish job edits a release to non-draft, and it waits for every platform.
  assert.deepEqual(jobs.publish.needs, ['release-please', 'build', 'build-linux']);
  const publishers = Object.entries({ ...jobs, ...linux.jobs }).filter(([, job]) => (
    (job.steps ?? []).some((step) => /--draft=false/.test(step.run ?? ''))
  ));
  assert.deepEqual(publishers.map(([name]) => name), ['publish']);

  const build = linux.jobs.build;
  const upload = build.steps.find((step) => step.uses?.startsWith('tauri-apps/tauri-action@'));
  assert.equal(upload.with.releaseDraft, true);
  assert.equal(upload.with.tagName, '${{ inputs.tag_name }}');
  // No AppImage: it packs system libraries, and their licences ask for more than the release brings.
  assert.equal(upload.with.args, '--bundles deb,rpm');
  assert.equal(linux.jobs.lifecycle.needs, 'build');

  // The package audit runs after the upload, so the signed packages are the ones audited.
  const stepNames = build.steps.map((step) => step.name ?? step.uses);
  assert.ok(stepNames.indexOf('./.github/actions/audit-linux-packages') > stepNames.indexOf(upload.name));
});

test('a release builds the commit it was cut from and passes each reusable workflow only the secrets it declares', async () => {
  const { jobs } = await loadWorkflow('release-please');
  const linux = await loadWorkflow('release-linux');
  const rehearsal = await loadWorkflow('release-rehearsal');

  // `main` moves on after a release is cut, so a build from `main` can differ between the two platforms; the run's own commit cannot.
  const windowsCheckout = jobs.build.steps.find((step) => step.uses?.startsWith('actions/checkout@') && !step.with?.repository);
  assert.equal(windowsCheckout.with.ref, '${{ github.sha }}');
  assert.equal(jobs['build-linux'].with.ref, '${{ github.sha }}');

  const declared = Object.keys(linux.on.workflow_call.secrets).sort();
  for (const caller of [jobs['build-linux'], rehearsal.jobs.linux]) {
    assert.notEqual(caller.secrets, 'inherit');
    assert.deepEqual(Object.keys(caller.secrets).sort(), declared);
  }
});

test('release workflows run other people\'s actions only at a fixed commit', async () => {
  const moving = (await releaseJobs()).flatMap(({ where, job, steps }) => (
    [job, ...steps]
      .map((entry) => entry.uses)
      .filter((uses) => uses && !uses.startsWith('./') && !/@[0-9a-f]{40}$/.test(uses))
      .map((uses) => `${where}: ${uses}`)
  ));
  assert.deepEqual(moving, []);

  for (const file of OUTSIDE_THE_RELEASE) {
    const text = await readFile(`.github/workflows/${file}`, 'utf8');
    assert.doesNotMatch(text, /secrets\.(?!GITHUB_TOKEN\b)/, `${file} holds a secret, so it has to follow the release rules`);
  }
});

test('a checkout leaves no token in the working copy', async () => {
  const kept = (await releaseJobs())
    .filter(({ where }) => !JOBS_THAT_PUSH.includes(where))
    .flatMap(({ where, steps }) => steps
      .filter((step) => step.uses?.startsWith('actions/checkout@') && step.with?.['persist-credentials'] !== false)
      .map(() => where));
  assert.deepEqual(kept, []);
});

test('no workflow holds a separate token for the public engine repository', async () => {
  for (const { where, workflow, job, steps } of await releaseJobs()) {
    assert.doesNotMatch(JSON.stringify([workflow, job, steps]), /ENGINE_REPO_TOKEN|engine-repo-token/, where);
  }
});

test('only the step that signs holds the signing key', async () => {
  for (const { where, workflow, job, steps } of await releaseJobs()) {
    assert.doesNotMatch(JSON.stringify([workflow.env, job.env]), /TAURI_SIGNING/, where);
    for (const step of steps.filter((candidate) => JSON.stringify(candidate).includes('TAURI_SIGNING'))) {
      const holds = `${where}: ${step.name ?? step.uses}`;
      assert.match(step.run ?? '', /node scripts\/sign-installers\.mjs/, holds);
      assert.doesNotMatch(step.run, /tauri build|npm ci/, holds);
    }
  }
});

test('a release builds with the pull-request command and no secret, then signs, then uploads', async () => {
  const check = (await loadWorkflow('bundle-check')).jobs;
  const platforms = [
    { release: (await loadWorkflow('release-please')).jobs.build, tested: check['tauri-bundle'], bundles: 'msi,nsis' },
    { release: (await loadWorkflow('release-linux')).jobs.build, tested: check['tauri-bundle-linux'], bundles: 'deb,rpm', onlyTested: 'appimage,' },
  ];
  for (const { release, tested, bundles, onlyTested = '' } of platforms) {
    const only = (steps, matches) => {
      const found = steps.filter(matches);
      assert.equal(found.length, 1, `${bundles}: expected one matching step`);
      return found[0];
    };
    const buildsApp = (step) => /tauri build/.test(step.run ?? '');
    const build = only(release.steps, buildsApp);
    const sign = only(release.steps, (step) => /sign-installers/.test(step.run ?? ''));
    const upload = only(release.steps, (step) => step.uses?.startsWith('tauri-apps/tauri-action@'));

    assert.equal(build.run, only(tested.steps, buildsApp).run.replace(`--bundles ${onlyTested}`, '--bundles '));
    assert.ok(build.run.includes(`--bundles ${bundles} `));
    assert.doesNotMatch(JSON.stringify(build), /secrets\.|github\.token/);

    assert.equal(sign.run, `node scripts/sign-installers.mjs --bundles ${bundles}`);
    assert.equal(sign.shell, 'bash'); // PowerShell, the default on Windows, would split the list at its comma
    assert.deepEqual(sign.env, {
      TAURI_SIGNING_PRIVATE_KEY: '${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}',
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: '${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}',
    });

    // The action runs this command where it would run a build, then uploads what it finds.
    assert.equal(upload.with.tauriScript, 'node scripts/sign-installers.mjs --check');
    assert.equal(upload.with.args, `--bundles ${bundles}`);
    assert.deepEqual(Object.keys(upload.env), ['GITHUB_TOKEN']);

    const order = [build, sign, upload].map((step) => release.steps.indexOf(step));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
  }
});

test('the Fedora container that installs the rpm is pinned by digest', async () => {
  const { jobs } = await loadWorkflow('linux-package-lifecycle');
  assert.match(jobs.rpm.container, /@sha256:[0-9a-f]{64}$/);
});

test('the publish job verifies every platform before it publishes', async () => {
  const { jobs } = await loadWorkflow('release-please');
  const steps = jobs.publish.steps.map((step) => step.name ?? step.uses);
  const verify = namedStep(jobs.publish, 'Verify installers + latest.json uploaded');

  assert.ok(steps.indexOf('Verify installers + latest.json uploaded') < steps.indexOf('Publish verified release'));
  assert.ok(verify.run.includes('--platform windows') && verify.run.includes('--platform linux'));
});

test('the rehearsal builds through the release workflow and never publishes', async () => {
  const workflow = await loadWorkflow('release-rehearsal');

  assert.deepEqual(Object.keys(workflow.on), ['workflow_dispatch']);
  assert.equal(workflow.jobs.linux.uses, './.github/workflows/release-linux.yml');
  assert.equal(workflow.jobs.cleanup.if.includes('always()'), true);
  const everyStep = Object.values(workflow.jobs).flatMap((job) => job.steps ?? []).map((step) => step.run ?? '');
  assert.equal(everyStep.some((run) => /--draft=false|--latest(?!=false)/.test(run)), false, 'a rehearsal step publishes');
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
  const { jobs } = await loadWorkflow('release-please');
  const linux = (await loadWorkflow('release-linux')).jobs.build;
  const upload = jobs.build.steps.find((step) => step.uses?.startsWith('tauri-apps/tauri-action@'));
  const publish = namedStep(jobs.publish, 'Publish verified release');
  const backstop = namedStep(jobs['hold-on-failure'], 'On failure, keep the release draft and out of Latest');

  assert.equal(upload.with.releaseDraft, true);
  assert.deepEqual(jobs['hold-on-failure'].needs, ['release-please', 'build', 'build-linux', 'publish']);
  assert.ok(jobs['hold-on-failure'].if.startsWith('${{ (failure() || cancelled()) &&'));

  // Each platform's pre-build hold and the failure backstop leave the target a draft and out of Latest.
  const holds = [
    namedStep(jobs.build, 'Hold release as draft until installers are verified'),
    namedStep(linux, 'Hold release as draft until packages are verified'),
    backstop,
  ];
  for (const holdingStep of holds) {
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
  // The installed-package check needs the Linux packages that tauri-bundle-linux uploads.
  assert.deepEqual(jobs['linux-package-lifecycle'].needs, ['classify-bundle', 'tauri-bundle-linux']);
  assert.equal(jobs['linux-package-lifecycle'].if, "needs.classify-bundle.outputs.required == 'true'");
  // The update check builds its own throwaway versions; the journey drives the packages that tauri-bundle-linux uploads.
  assert.equal(jobs['linux-update-build'].needs, 'classify-bundle');
  assert.deepEqual(jobs['linux-update'].needs, ['classify-bundle', 'linux-update-build']);
  assert.deepEqual(jobs['linux-journey'].needs, ['classify-bundle', 'tauri-bundle-linux']);
  for (const installedJob of ['linux-update-build', 'linux-update', 'linux-journey']) {
    assert.equal(jobs[installedJob].if, "needs.classify-bundle.outputs.required == 'true'", installedJob);
  }
  assert.deepEqual(jobs['bundle-gate'].needs, ['classify-bundle', 'tauri-bundle', 'tauri-bundle-linux', 'linux-package-lifecycle', 'linux-update', 'linux-journey']);
  assert.equal(jobs['bundle-gate'].if, '${{ always() }}');
  // The second half of a move opens the save that the first half made, and the rpm of this build.
  assert.deepEqual(jobs['move-save-windows'].needs, ['classify-bundle', 'tauri-bundle']);
  assert.deepEqual(jobs['move-set-up-fedora'].needs, ['classify-bundle', 'tauri-bundle-linux', 'move-save-windows']);
});

// The in-app update check builds two throwaway versions that accept plain http from a local endpoint.
// A shipped app that did the same would take an update from anyone on the network path.
test('only the throwaway update-check build allows plain http updates', async () => {
  for (const file of ['src-tauri/tauri.conf.json', 'src-tauri/tauri.linux.conf.json']) {
    const updater = JSON.parse(await readFile(file, 'utf8')).plugins?.updater;
    assert.equal(updater?.dangerousInsecureTransportProtocol, undefined, file);
    assert.ok((updater?.endpoints ?? []).every((url) => url.startsWith('https://')), file);
  }
  for (const name of ['release-please', 'release-linux', 'release-rehearsal', 'linux-package-lifecycle']) {
    const text = await readFile(`.github/workflows/${name}.yml`, 'utf8');
    assert.ok(!text.includes('dangerousInsecureTransportProtocol'), `${name} must not build with the throwaway updater override`);
  }
});

test('the bundle gate passes only the results the classification calls for', async () => {
  const { jobs } = await loadWorkflow('bundle-check');
  const gate = namedStep(jobs['bundle-gate'], 'Enforce classified bundle result');
  // Each job's result, which is `success` for a required bundle and `skipped` for one that policy skips.
  const run = async (classify, required, results = {}) => {
    const expected = required === 'true' ? 'success' : 'skipped';
    const { windows = expected, linux = expected, install = expected, update = expected, journey = expected } = results;
    return (await runStepScript(gate, {
      env: {
        CLASSIFY_RESULT: classify,
        BUNDLE_REQUIRED: required,
        WINDOWS_BUNDLE_RESULT: windows,
        LINUX_BUNDLE_RESULT: linux,
        LINUX_INSTALL_RESULT: install,
        LINUX_UPDATE_RESULT: update,
        LINUX_JOURNEY_RESULT: journey,
      },
    })).status;
  };

  assert.equal(await run('success', 'true'), 0);
  assert.equal(await run('success', 'false'), 0);
  assert.equal(await run('success', 'true', { linux: 'failure' }), 1, 'a required Linux bundle must pass');
  assert.equal(await run('success', 'true', { install: 'failure' }), 1, 'the installed Linux packages must pass');
  assert.equal(await run('success', 'true', { install: 'skipped' }), 1, 'the installed-package check must not be skipped');
  assert.equal(await run('success', 'true', { update: 'failure' }), 1, 'the in-app update check must pass');
  assert.equal(await run('success', 'true', { update: 'skipped' }), 1, 'the in-app update check must not be skipped');
  assert.equal(await run('success', 'true', { journey: 'failure' }), 1, 'the installed-package journey must pass');
  assert.equal(await run('success', 'true', { journey: 'skipped' }), 1, 'the installed-package journey must not be skipped');
  assert.equal(await run('success', 'true', { windows: 'skipped' }), 1, 'a required Windows bundle must not be skipped');
  assert.equal(await run('success', 'false', { linux: 'success' }), 1, 'a bundle that policy skips must not run');
  assert.equal(await run('failure', 'false'), 1, 'a failed classification must not pass');
  assert.equal(await run('success', ''), 1, 'an unreadable classification must not pass');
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

test('the WinGet workflows pin every action to a commit', async () => {
  for (const name of ['winget', 'winget-watch']) {
    const { jobs } = await loadWorkflow(name);
    const actions = Object.values(jobs).flatMap((job) => job.steps.flatMap((step) => step.uses ?? []));
    assert.ok(actions.length > 0);
    for (const action of actions) assert.match(action, /@[0-9a-f]{40}$/);
  }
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
