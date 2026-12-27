/**
 * The three pictures of the app for its web page: the real screens, with an invented computer.
 * Run: node scripts/capture-screenshots.mjs
 * Requires: a dev server at http://127.0.0.1:1420, or the one that ENDSTATE_DEV_URL names.
 *
 * Screenshots:
 *   01-landing.png       — the start screen
 *   02-save-results.png  — what a save of this computer holds
 *   03-setup-results.png — what a setup does here, before it does anything
 */
import { chromium } from 'playwright';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'screenshots');
mkdirSync(outDir, { recursive: true });

const BASE = process.env.ENDSTATE_DEV_URL ?? 'http://127.0.0.1:1420';
const SCALE = 2; // 2x retina

// ── Mock Data ─────────────────────────────────────────────────────
// Windows apps: 3 to install, the others are here already.

const MOCK_APPS = [
  // 3 apps to install
  { id: 'Anthropic.ClaudeCode', name: 'Claude Code', status: 'to_install', reason: null, driver: 'winget' },
  { id: 'Hashicorp.Terraform', name: 'Terraform', status: 'to_install', reason: null, driver: 'winget' },
  { id: 'Pulumi.Pulumi', name: 'Pulumi', status: 'to_install', reason: null, driver: 'winget' },
  // 69 already present (alphabetical, realistic winget IDs)
  { id: '7zip.7zip', name: '7-Zip 25.01 (x64)', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Adobe.CreativeCloud', name: 'Adobe Creative Cloud', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Anthropic.Claude', name: 'Claude Desktop', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Apple.MobileDeviceSupport', name: 'Apple Mobile Device Support', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Apple.SoftwareUpdate', name: 'Apple Software Update', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Bitwarden.Bitwarden', name: 'Bitwarden', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Brave.Brave', name: 'Brave', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'BurntSushi.ripgrep.MSVC', name: 'RipGrep MSVC', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Bytedance.CapCut', name: 'CapCut', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Cloudflare.cloudflared', name: 'cloudflared', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Codeium.Windsurf', name: 'Windsurf (User)', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Cryptomator.Cryptomator', name: 'Cryptomator', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Discord.Discord', name: 'Discord', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Docker.DockerDesktop', name: 'Docker Desktop', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Figma.Figma', name: 'Figma', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Git.Git', name: 'Git', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'GIMP.GIMP', name: 'GIMP', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'GitHub.cli', name: 'GitHub CLI', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'GitHub.GitHubDesktop', name: 'GitHub Desktop', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'GoLang.Go', name: 'Go', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Google.Chrome', name: 'Google Chrome', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Insomnia.Insomnia', name: 'Insomnia', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'JetBrains.IntelliJIDEA.Ultimate', name: 'IntelliJ IDEA Ultimate', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'JetBrains.Rider', name: 'Rider', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'junegunn.fzf', name: 'fzf', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'KeePassXCTeam.KeePassXC', name: 'KeePassXC', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Kubernetes.kubectl', name: 'kubectl', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Microsoft.AzureCLI', name: 'Azure CLI', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Microsoft.DotNet.SDK.8', name: '.NET SDK 8.0', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Microsoft.PowerShell', name: 'PowerShell', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Microsoft.PowerToys', name: 'PowerToys', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Microsoft.VisualStudioCode', name: 'Visual Studio Code', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Microsoft.WindowsTerminal', name: 'Windows Terminal', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Mozilla.Firefox', name: 'Firefox', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Notion.Notion', name: 'Notion', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Notepad++.Notepad++', name: 'Notepad++', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'OBSProject.OBSStudio', name: 'OBS Studio', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Obsidian.Obsidian', name: 'Obsidian', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'OpenJS.NodeJS', name: 'Node.js', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'OpenVPNTechnologies.OpenVPN', name: 'OpenVPN', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Postman.Postman', name: 'Postman', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'PuTTY.PuTTY', name: 'PuTTY', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Python.Python.3.12', name: 'Python 3.12', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Rustlang.Rustup', name: 'rustup', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'sharkdp.bat', name: 'bat', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'sharkdp.fd', name: 'fd', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'SlackTechnologies.Slack', name: 'Slack', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Spotify.Spotify', name: 'Spotify', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'SublimeHQ.SublimeMerge', name: 'Sublime Merge', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Transmission.Transmission', name: 'Transmission', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Valve.Steam', name: 'Steam', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'VideoLAN.VLC', name: 'VLC Media Player', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'WinMerge.WinMerge', name: 'WinMerge', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'WinSCP.WinSCP', name: 'WinSCP', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'ajeetdsouza.zoxide', name: 'zoxide', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Zoom.Zoom', name: 'Zoom', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'RealVNC.VNCViewer', name: 'VNC Viewer', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'WireGuard.WireGuard', name: 'WireGuard', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Audacity.Audacity', name: 'Audacity', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'HandBrake.HandBrake', name: 'HandBrake', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'ShareX.ShareX', name: 'ShareX', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'gerardog.gsudo', name: 'gsudo', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Microsoft.Sysinternals.ProcessExplorer', name: 'Process Explorer', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Starship.Starship', name: 'Starship', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Casey.Just', name: 'Just', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'FiloSottile.age', name: 'age', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'eza-community.eza', name: 'eza', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'dandavison.delta', name: 'delta', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Byron.dua-cli', name: 'dua', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'Elgato.StreamDeck', name: 'Stream Deck', status: 'present', reason: 'already_installed', driver: 'winget' },
  { id: 'tailscale.tailscale', name: 'Tailscale', status: 'present', reason: 'already_installed', driver: 'winget' },
];

/** The apps with settings, by their package. */
const MOCK_SETTINGS = {
  'Microsoft.VisualStudioCode': 'vscode',
  'Git.Git': 'git',
  'Microsoft.WindowsTerminal': 'windows-terminal',
  'Microsoft.PowerShell': 'powershell',
  'Microsoft.PowerToys': 'powertoys',
  'Starship.Starship': 'starship',
  'Codeium.Windsurf': 'windsurf',
  'OBSProject.OBSStudio': 'obs-studio',
};

// ── Helpers ───────────────────────────────────────────────────────

/** The native side with one save, and an engine that knows the invented computer. */
async function installMocks(context) {
  const profilePath = 'C:\\test\\profiles\\work-laptop.jsonc';
  const metaPath = 'C:\\test\\profiles\\work-laptop.meta.json';

  // 1. E2E mode flag
  await context.addInitScript(() => {
    (window).__ENDSTATE_E2E_MODE__ = true;
  });

  // 2. Tauri bridge mock (profile discovery, file I/O)
  await context.addInitScript(({ profilePath, metaPath }) => {
    const profileFiles = new Set([profilePath, metaPath]);
    const fileContents = new Map();
    fileContents.set(metaPath, JSON.stringify({ displayName: 'Work Laptop' }));
    fileContents.set(profilePath, JSON.stringify({ version: 1, apps: [] }));

    (window).__test_profileFiles = profileFiles;
    (window).__test_fileContents = fileContents;
    (window).__test_operations = [];
    (window).__test_writeFileCalls = [];
    (window).__test_deleteFileCalls = [];

    const pluginStoreData = new Map();

    const handlers = {
      ensure_dir: () => null,
      list_saved_runs: () => ({ runs: [], total: 0 }),
      list_manifest_files: () => Array.from(profileFiles),
      get_default_profiles_directory: () => 'C:\\test\\profiles',
      get_capture_cache_directory: () => 'C:\\test\\cache',
      read_text_file: (args) => fileContents.get(args?.path) || '{"version": 1, "apps": []}',
      check_file_exists: (args) => profileFiles.has(args?.path),
      validate_profile: () => ({ valid: true, summary: { name: 'work-laptop', version: 1, appCount: 72 } }),
      delete_file_silent: () => null,
      write_text_file: (args) => { if (args?.path) { profileFiles.add(args.path); fileContents.set(args.path, args.content); } return null; },
      copy_file: () => null,
      cleanup_capture_cache: () => null,
      'plugin:store|load': () => { const r = {}; pluginStoreData.forEach((v, k) => { r[k] = v; }); return r; },
      'plugin:store|save': () => null,
      'plugin:store|get': (args) => pluginStoreData.get(args?.key) ?? null,
      'plugin:store|set': (args) => { if (args?.key !== undefined) pluginStoreData.set(args.key, args.value); return null; },
      'plugin:store|delete': (args) => { if (args?.key !== undefined) pluginStoreData.delete(args.key); return null; },
      'plugin:store|clear': () => { pluginStoreData.clear(); return null; },
      'plugin:store|keys': () => Array.from(pluginStoreData.keys()),
      'plugin:store|values': () => Array.from(pluginStoreData.values()),
      'plugin:store|entries': () => Array.from(pluginStoreData.entries()),
      'plugin:store|length': () => pluginStoreData.size,
      'plugin:store|has': (args) => pluginStoreData.has(args?.key),
    };

    (window).__TAURI__ = {
      core: { invoke: async (cmd, args) => {
        if (handlers[cmd]) return handlers[cmd](args);
        console.warn('[SCREENSHOT MOCK] unhandled invoke:', cmd);
        return null;
      }},
      invoke: async (cmd, args) => {
        if (handlers[cmd]) return handlers[cmd](args);
        console.warn('[SCREENSHOT MOCK] unhandled invoke:', cmd);
        return null;
      },
      event: { listen: async () => () => {} },
    };
  }, { profilePath, metaPath });

  // 3. The engine. Set up gets its answers from the stand-in engine of the tests, so they have the shape of real ones.
  await context.addInitScript(({ apps, settings }) => {
    const nameOf = (ref) => apps.find((app) => app.id === ref).name;
    const setup = {
      apps: apps.map((app) => ({ ...app, ref: app.id })),
      modules: Object.entries(settings).map(([ref, id]) => ({ id: `apps.${id}`, name: nameOf(ref), owners: [ref] })),
    };
    const capture = {
      outputPath: 'C:\\test\\cache\\capture.endstate', outputFormat: 'zip',
      appsIncluded: apps.map(({ id, name }) => ({ id, name, manifestId: id, source: 'winget' })),
      configModules: Object.entries(settings).map(([ref, id]) => ({ id: `apps.${id}`, appId: id, displayName: nameOf(ref), wingetRefs: [ref], status: 'captured', filesCaptured: 1, paths: [`configs/${id}`] })),
    };
    const answer = async (command, args) => {
      const { answerOf, capabilitiesOf } = await import('/src/test/fake-setup-engine.ts');
      if (command === 'capabilities') {
        const said = capabilitiesOf({ os: 'windows' });
        return { data: { ...said, commands: { ...said.commands, capture: { supported: true, flags: ['--exclude'] } } } };
      }
      if (command === 'capture') return { data: capture };
      if (['plan', 'apply', 'verify'].includes(command)) return answerOf(setup, command, args);
      return { data: command === 'report' ? { hasState: false } : {} };
    };
    const run = async (command, args, onEvent) => {
      const { data, error = null, events = [] } = await answer(command, args);
      for (const event of events) onEvent?.({ version: 1, runId: 'run', timestamp: '2026-01-01T00:00:00Z', ...event });
      const envelope = { schemaVersion: '1.0', cliVersion: '1.0.0', command, success: !error, data, error };
      return { success: !error, exitCode: error ? 1 : 0, stdout: JSON.stringify(envelope), stderr: '', envelope, ndjsonEvents: events };
    };
    window.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateOnce: (_settings, command, args) => run(command, args),
      runEndstateStreaming: (_settings, command, args, _onEvent, options) => run(command, args, options?.onNdjsonEvent),
    };
  }, { apps: MOCK_APPS, settings: MOCK_SETTINGS });
}

// ── Main ──────────────────────────────────────────────────────────

/** One picture of the window at this height. `go` leads to the screen from the start. */
async function capture(browser, file, height, go) {
  const context = await browser.newContext({ viewport: { width: 840, height }, deviceScaleFactor: SCALE, colorScheme: 'dark' });
  await installMocks(context);
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByTestId('intent-save').waitFor();
  await go?.(page);
  // No app has its name out because the pointer rests on it.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(outDir, file) });
  console.log(`screenshots/${file}`);
  await context.close();
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  await capture(browser, '01-landing.png', 620);
  await capture(browser, '02-save-results.png', 740, async (page) => {
    await page.getByTestId('intent-save').click();
    await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
  });
  await capture(browser, '03-setup-results.png', 820, async (page) => {
    await page.getByTestId('intent-setup').click();
    await page.getByTestId('profile-card-work-laptop').getByRole('button', { name: /^Work Laptop/ }).click();
    await page.getByTestId('setup-flow-apply').waitFor();
  });
  await browser.close();
}

main().catch((err) => {
  console.error('Screenshot capture failed:', err.message);
  process.exit(1);
});
