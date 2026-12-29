// Stage the engine and its catalogue for Tauri and the standalone dev bridge.
// SKIP_ENGINE_BUILD=1 uses an existing binary.
// STRICT_ENGINE_BUILD=1 requires a complete staging run.
// ENDSTATE_ENGINE_DIR selects a local engine checkout's go-engine directory.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { engineTarget } = require('./engine-target.cjs');

const guiRoot = path.resolve(__dirname, '..');
const tauriRoot = path.join(guiRoot, 'src-tauri');
const strict = process.env.STRICT_ENGINE_BUILD === '1';

async function main() {
  const target = engineTarget();
  const { resolveEngineSourceRoot, restoreDescriptions, stageEngineResources, stageLicences } = await import('./engine-resources.mjs');
  const explicitEngineDir = process.env.ENDSTATE_ENGINE_DIR;
  const sourceRoot = resolveEngineSourceRoot({
    guiRoot,
    override: explicitEngineDir ? path.resolve(explicitEngineDir, '..') : undefined,
  });
  const engineDir = explicitEngineDir ? path.resolve(explicitEngineDir) : path.join(sourceRoot, 'go-engine');
  const resources = path.join(tauriRoot, 'engine');
  const sidecar = path.join(tauriRoot, 'binaries', target.sidecar);
  fs.mkdirSync(path.dirname(sidecar), { recursive: true });

  const skipBuild = process.env.SKIP_ENGINE_BUILD === '1';
  if (!skipBuild && (explicitEngineDir || !fs.existsSync(sidecar))) {
    // Embed the same version files that the CLI reads in an engine checkout.
    let version = '0.0.0-dev';
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(sourceRoot, '.release-please-manifest.json'), 'utf8'));
      version = manifest['.']?.trim() || version;
    } catch {
      // Allow checkouts without a release manifest, as the CLI does.
    }
    const schema = fs.readFileSync(path.join(sourceRoot, 'SCHEMA_VERSION'), 'utf8').trim();
    const configPackage = 'github.com/Artexis10/endstate/go-engine/internal/config';
    try {
      execFileSync('go', [
        'build', '-ldflags', `-X ${configPackage}.version=${version} -X ${configPackage}.schemaVersion=${schema}`,
        '-o', sidecar, './cmd/endstate/',
      ], {
        cwd: engineDir,
        env: { ...process.env, CGO_ENABLED: '0', GOOS: target.goos, GOARCH: target.goarch },
        stdio: 'inherit',
      });
    } catch (error) {
      if (strict) throw error;
      console.warn('Go build failed. Checking for an existing sidecar.');
    }
  }

  if (target.native && !fs.existsSync(sidecar)) {
    const existing = path.join(engineDir, target.executable);
    if (fs.existsSync(existing)) fs.copyFileSync(existing, sidecar);
  }
  if (!fs.statSync(sidecar, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Engine binary not found at ${sidecar}`);
  }
  if (target.goos !== 'windows') fs.chmodSync(sidecar, 0o755);
  await stageEngineResources({ sourceRoot, destinationRoot: resources });
  await restoreDescriptions({ destinationRoot: resources });
  await stageLicences({ sourceRoot, guiRoot });

  if (target.native) {
    const targetDir = path.resolve(guiRoot, process.env.CARGO_TARGET_DIR || path.join(tauriRoot, 'target'));
    for (const profile of ['debug', 'release']) {
      const destination = path.join(targetDir, profile);
      fs.mkdirSync(destination, { recursive: true });
      fs.copyFileSync(sidecar, path.join(destination, target.installed));
      // Cargo may keep Tauri's copied resources in its build directory.
      if (target.goos !== 'windows') {
        await stageEngineResources({ sourceRoot: resources, destinationRoot: path.join(destination, 'engine') });
      }
    }
  }

  let cliVersion = 'unknown';
  let schemaVersion = 'unknown';
  if (target.native) {
    try {
      const raw = execFileSync(sidecar, ['capabilities', '--json'], {
        env: { ...process.env, ENDSTATE_ROOT: resources },
        encoding: 'utf8',
        timeout: 10000,
        windowsHide: true,
      });
      const capabilities = JSON.parse(raw);
      cliVersion = capabilities.cliVersion || 'unknown';
      schemaVersion = capabilities.schemaVersion || 'unknown';
    } catch (error) {
      console.warn(`Could not read the staged engine version: ${error.message}`);
    }
  }

  const pinned = fs.readFileSync(path.join(guiRoot, 'ENGINE_VERSION'), 'utf8').trim();
  if (pinned && cliVersion !== 'unknown' && cliVersion !== pinned) {
    console.warn(`ENGINE_VERSION pins v${pinned}, but the staged engine is v${cliVersion}. Run npm run engine:refresh to use the pin.`);
  }
  const output = path.join(guiRoot, 'src/generated');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'engine-version.json'), JSON.stringify({ cliVersion, schemaVersion }, null, 2) + '\n');
  console.log(`Engine ready for ${target.sidecar} (v${cliVersion}, schema ${schemaVersion}).`);
}

main().catch(error => {
  console.error(`Engine staging failed: ${error.message}`);
  if (strict) process.exitCode = 1;
});
