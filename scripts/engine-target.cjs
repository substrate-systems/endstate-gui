const { execFileSync } = require('node:child_process');

// Pure description of the engine for one Rust target triple.
// `executable` is what the engine release and a Go build call the binary.
// `installed` is the name the sidecar has beside the app, and it must match
// src-tauri/engine-core/src/engine.rs and the externalBin entry in
// src-tauri/tauri.conf.json (tauri.linux.conf.json on Linux).
function describeEngineTarget(target) {
  const [arch, , goos] = target.split('-');
  const goarch = { x86_64: 'amd64', aarch64: 'arm64' }[arch];
  if (!goarch || !['windows', 'linux', 'darwin'].includes(goos)) {
    throw new Error(`Unsupported engine build target: ${target}`);
  }
  const extension = goos === 'windows' ? '.exe' : '';
  // A deb installs its sidecar into /usr/bin, where `endstate` would shadow a CLI install of the engine.
  const installedBase = goos === 'linux' ? 'endstate-engine' : 'endstate';
  const executable = `endstate${extension}`;
  return {
    goos,
    goarch,
    executable,
    installed: `${installedBase}${extension}`,
    sidecar: `${installedBase}-${target}${extension}`,
    releaseAsset: goos === 'windows' ? executable : `endstate-${goos}-${goarch}`,
  };
}

function engineTarget() {
  const hostTarget = execFileSync('rustc', ['--print', 'host-tuple'], { encoding: 'utf8' }).trim();
  const target = process.env.TAURI_ENV_TARGET_TRIPLE || hostTarget;
  return { ...describeEngineTarget(target), native: target === hostTarget };
}

module.exports = { describeEngineTarget, engineTarget };
