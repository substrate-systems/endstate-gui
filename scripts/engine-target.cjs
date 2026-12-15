const { execFileSync } = require('node:child_process');

function engineTarget() {
  const hostTarget = execFileSync('rustc', ['--print', 'host-tuple'], { encoding: 'utf8' }).trim();
  const target = process.env.TAURI_ENV_TARGET_TRIPLE || hostTarget;
  const [arch, , goos] = target.split('-');
  const goarch = { x86_64: 'amd64', aarch64: 'arm64' }[arch];
  if (!goarch || !['windows', 'linux', 'darwin'].includes(goos)) {
    throw new Error(`Unsupported engine build target: ${target}`);
  }
  const executable = goos === 'windows' ? 'endstate.exe' : 'endstate';
  return {
    goos,
    goarch,
    executable,
    sidecar: `endstate-${target}${goos === 'windows' ? '.exe' : ''}`,
    releaseAsset: goos === 'windows' ? executable : `endstate-${goos}-${goarch}`,
    native: target === hostTarget,
  };
}

module.exports = { engineTarget };
