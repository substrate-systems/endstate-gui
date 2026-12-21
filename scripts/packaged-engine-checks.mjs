import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Helpers shared by the Windows installer audit and smoke and the Linux package audit.

// True when the calling module is the script that node was started with.
export function isMainModule(moduleUrl) {
  return Boolean(process.argv[1]) && moduleUrl === pathToFileURL(resolve(process.argv[1])).href;
}

// Reads `[--stage-root DIR] <package>...` from the command line of an audit script.
export function parseAuditArguments(argv, defaultStageRoot = 'src-tauri/engine') {
  const stageRootIndex = argv.indexOf('--stage-root');
  return {
    stageRoot: stageRootIndex >= 0 ? argv[stageRootIndex + 1] : defaultStageRoot,
    packages: argv.slice(2).filter((argument, index, all) => (
      argument !== '--stage-root' && all[index - 1] !== '--stage-root'
    )),
  };
}

// Prints the PASS or FAIL line of one audited package. A failure sets the exit code, so the caller loops without bookkeeping.
export function reportAuditResult({ artifact, errors, summary }) {
  if (errors.length === 0) {
    console.log(`PASS ${artifact}: ${summary}`);
  } else {
    console.error(`FAIL ${artifact}: ${errors.join('; ')}`);
    process.exitCode = 1;
  }
}

// `stage` names the step in the failure, so a tool that exits without a message still says where the audit stopped.
export function run(command, args, { stage, ...options } = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) {
    const ended = result.signal ? `${command} was stopped by ${result.signal}` : `${command} exited ${result.status}`;
    const detail = (result.error?.message || result.stderr || result.stdout || ended).trim();
    throw new Error(stage ? `${stage}: ${detail}` : detail);
  }
  return result;
}

// The read-only catalogue smoke of both packaged engines: a dry-run apply of one app, with its Windows package ref.
export async function runCatalogSmokeApply(executable, manifestPath, options) {
  await writeFile(manifestPath, JSON.stringify({
    version: 1,
    name: 'catalog-smoke',
    apps: [{ id: 'git', refs: { windows: 'Git.Git' } }],
    configModules: ['apps.git'],
  }));
  return run(executable, ['apply', '--manifest', manifestPath, '--dry-run', '--only', 'git', '--no-bootstrap', '--json'], options);
}

export function parseSuccessfulEnvelope(result, command) {
  let envelope;
  try {
    envelope = JSON.parse(result.stdout.trim());
  } catch (error) {
    throw new Error(`${command} did not return a JSON envelope: ${error.message}`);
  }
  if (envelope?.success !== true || envelope.command !== command || envelope.error !== null) {
    throw new Error(`${command} returned an unsuccessful envelope: ${result.stdout.trim()}`);
  }
  return envelope;
}

// A Unix engine that cannot read its catalogue still reports success: it warns and
// leaves every app unmapped. The mapping to `apps.git` is what proves the catalogue loaded.
export function validateCatalogMappingEnvelope(envelope) {
  if (!envelope || envelope.success !== true) {
    throw new Error(`packaged engine catalog smoke failed: ${envelope?.error?.message ?? 'unsuccessful envelope'}`);
  }
  const warnings = Array.isArray(envelope.data?.warnings) ? envelope.data.warnings : [];
  if (warnings.some(warning => warning?.code === 'module_catalog_unavailable')) {
    throw new Error('packaged engine could not load its module catalog');
  }
  const actions = Array.isArray(envelope.data?.actions) ? envelope.data.actions : [];
  if (!actions.some(action => action?.mapping?.moduleId === 'apps.git')) {
    throw new Error('packaged engine did not map git to the expected catalog module apps.git');
  }
}

// The engine refuses to register a schedule for an executable inside the AppImage mount, which is gone
// once the app closes. `reason` is the engine's documented machine-readable cause (capabilities handshake).
export const EPHEMERAL_EXECUTABLE_REASON = 'EPHEMERAL_EXECUTABLE';

// `insideAppImage` says whether the engine ran with APPDIR set to a tree that holds it.
export function validateScheduleRegistration(capabilities, { insideAppImage }) {
  const registration = capabilities?.data?.features?.schedule?.registration;
  if (!registration || typeof registration.supported !== 'boolean') {
    throw new Error('capabilities did not report the schedule registration state');
  }
  const refusedAsEphemeral = registration.supported === false && registration.reason === EPHEMERAL_EXECUTABLE_REASON;
  if (insideAppImage && !refusedAsEphemeral) {
    throw new Error('the engine would register a schedule that points into the temporary AppImage mount');
  }
  if (!insideAppImage && registration.reason === EPHEMERAL_EXECUTABLE_REASON) {
    throw new Error('the engine refuses to register a schedule from an installed package');
  }
}
