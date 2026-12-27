import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithProviders, screen, within } from '../../../test/test-utils';
import { bringSettings, closeDialog, counts, factsOf, heading, install, openPart, openSetup, showList, startButton, tickOf } from '../../../test/setup-flow';
import { looks } from '../../../test/fake-look';
import { SetupFlow } from './setup-flow';

const mockProfile = {
  name: 'test-profile',
  path: 'C:\\profiles\\test-profile.jsonc',
  displayName: 'test-profile',
  extension: '.jsonc' as const,
  isBundle: false,
};

const baseProps = {
  profiles: [mockProfile],
  onBack: vi.fn(),
  onOpenProfilesFolder: vi.fn(),
  onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(),
  onUnsupportedFiles: vi.fn(),
  onDeleteProfile: vi.fn(),
  isRunning: false,
  setupProgress: null,
  liveAppEvents: [],
  onPreview: vi.fn(),
  onApply: vi.fn(),
};

/** Preview result with a mix of winget apps and manual config-only apps */
function makePreviewWithManualApps() {
  return {
    installed: 2,
    alreadyPresent: 4,
    appEvents: [
      { app: 'GitHub.cli', action: 'OK', statusKey: 'present' as const, name: 'GitHub CLI', timestamp: 1 },
      { app: 'Inkscape.Inkscape', action: 'OK', statusKey: 'present' as const, name: 'Inkscape', timestamp: 2 },
      { app: 'Docker.DockerDesktop', action: 'To install', statusKey: 'to_install' as const, name: 'Docker Desktop', timestamp: 3 },
      { app: 'Notepad++.Notepad++', action: 'To install', statusKey: 'to_install' as const, name: 'Notepad++', timestamp: 4 },
      // Config-only synthesized apps (driver: "manual")
      { app: 'lightroom-classic', action: 'OK', statusKey: 'present' as const, name: 'Adobe Lightroom Classic', timestamp: 5, driver: 'manual' },
      { app: 'claude-code', action: 'OK', statusKey: 'present' as const, name: 'Claude Code', timestamp: 6, driver: 'manual' },
    ],
    configModuleMap: {
      'GitHub.cli': 'apps.github-cli',
      'lightroom-classic': 'apps.lightroom-classic',
      'claude-code': 'apps.claude-code',
    } as Record<string, string>,
    restoreModulesAvailable: [
      { id: 'apps.github-cli', displayName: 'GitHub CLI' },
      { id: 'apps.lightroom-classic', displayName: 'Adobe Lightroom Classic' },
      { id: 'apps.claude-code', displayName: 'Claude Code' },
    ],
    actions: [
      { id: 'github-cli', ref: 'GitHub.cli', driver: 'winget', status: 'present' },
      { id: 'inkscape', ref: 'Inkscape.Inkscape', driver: 'winget', status: 'present' },
      { id: 'docker', ref: 'Docker.DockerDesktop', driver: 'winget', status: 'to_install' },
      { id: 'notepad', ref: 'Notepad++.Notepad++', driver: 'winget', status: 'to_install' },
      // The engine adds these for the settings, with the place where the app would be.
      { id: 'lightroom-classic', ref: null, driver: 'manual', status: 'present', standsFor: 'apps.lightroom-classic', manual: { verifyPath: '%APPDATA%\\Lightroom' } },
      { id: 'claude-code', ref: null, driver: 'manual', status: 'present', standsFor: 'apps.claude-code', manual: { verifyPath: '~/.claude' } },
    ],
  };
}

/** Real manual install entries are apps, even though their driver is "manual". */
function makePreviewWithUserAuthoredManualApps() {
  return {
    installed: 3,
    alreadyPresent: 3,
    appEvents: [
      { app: '7zip', action: 'OK', statusKey: 'present' as const, name: '7-Zip', timestamp: 1, driver: 'manual' },
      { app: 'obsidian', action: 'OK', statusKey: 'present' as const, name: 'Obsidian', timestamp: 2, driver: 'manual' },
      { app: 'vlc', action: 'OK', statusKey: 'present' as const, name: 'VLC media player', timestamp: 3, driver: 'manual' },
      { app: 'blender', action: 'To install', statusKey: 'to_install' as const, name: 'Blender', timestamp: 4, driver: 'manual' },
      { app: 'handbrake', action: 'To install', statusKey: 'to_install' as const, name: 'HandBrake', timestamp: 5, driver: 'manual' },
      { app: 'keepassxc', action: 'To install', statusKey: 'to_install' as const, name: 'KeePassXC', timestamp: 6, driver: 'manual' },
    ],
    actions: [
      { id: '7zip', ref: null, driver: 'manual', status: 'present' },
      { id: 'obsidian', ref: null, driver: 'manual', status: 'present' },
      { id: 'vlc', ref: null, driver: 'manual', status: 'present' },
      // The engine plans what the person has to get themselves as to_install too.
      { id: 'blender', ref: null, driver: 'manual', status: 'to_install', reason: 'manual_required', manual: { verifyPath: '%ProgramFiles%\\Blender\\blender.exe' } },
      { id: 'handbrake', ref: null, driver: 'manual', status: 'to_install', reason: 'manual_required', manual: { verifyPath: '%ProgramFiles%\\HandBrake\\HandBrake.exe' } },
      { id: 'keepassxc', ref: null, driver: 'manual', status: 'to_install', reason: 'manual_required', manual: { verifyPath: '%ProgramFiles%\\KeePassXC\\KeePassXC.exe' } },
    ],
    // Catalog metadata is not evidence that this profile carries settings.
    configModuleMap: {
      'Git.Git': 'apps.git-bash',
      // The global catalog can map an app in this profile even when the
      // profile carries no restore payload for that module.
      'vlc': 'apps.vlc',
    } as Record<string, string>,
  };
}

/** Preview result with only winget apps (no manual entries) */
function makePreviewWingetOnly() {
  return {
    installed: 1,
    alreadyPresent: 2,
    appEvents: [
      { app: 'GitHub.cli', action: 'OK', statusKey: 'present' as const, name: 'GitHub CLI', timestamp: 1 },
      { app: 'Inkscape.Inkscape', action: 'OK', statusKey: 'present' as const, name: 'Inkscape', timestamp: 2 },
      { app: 'Docker.DockerDesktop', action: 'To install', statusKey: 'to_install' as const, name: 'Docker Desktop', timestamp: 3 },
    ],
    configModuleMap: { 'GitHub.cli': 'apps.github-cli' } as Record<string, string>,
  };
}

async function navigateToPreview(previewResult: Record<string, unknown>) {
  const onPreview = vi.fn().mockResolvedValue(previewResult);
  renderWithProviders(
    <SetupFlow {...baseProps} onPreview={looks(onPreview)} />
  );
  await openSetup('test-profile');
  await screen.findByRole('group', { name: 'In this setup' });
}

/**
 * Apply result mirroring a real run: winget apps present, config-only settings
 * SKIPPED. Skipped entries are not part of installed+present+failed, so
 * subtracting every config-only app from that sum removes apps it never held.
 */
function makeApplyWithSkippedManualApps() {
  return {
    installed: 2,
    alreadyPresent: 2,
    failed: 0,
    skipped: 2,
    appEvents: [
      { app: 'GitHub.cli', action: 'OK', statusKey: 'present' as const, name: 'GitHub CLI', timestamp: 1 },
      { app: 'Inkscape.Inkscape', action: 'OK', statusKey: 'present' as const, name: 'Inkscape', timestamp: 2 },
      { app: 'lightroom-classic', action: 'Skipped', statusKey: 'skipped' as const, name: 'Adobe Lightroom Classic', timestamp: 3, driver: 'manual' },
      { app: 'claude-code', action: 'Skipped', statusKey: 'skipped' as const, name: 'Claude Code', timestamp: 4, driver: 'manual' },
    ],
    actions: [
      { id: 'github-cli', ref: 'GitHub.cli', driver: 'winget', status: 'present' },
      { id: 'inkscape', ref: 'Inkscape.Inkscape', driver: 'winget', status: 'present' },
      { id: 'docker', ref: 'Docker.DockerDesktop', driver: 'winget', name: 'Docker Desktop', status: 'installed' },
      { id: 'notepad', ref: 'Notepad++.Notepad++', driver: 'winget', name: 'Notepad++', status: 'installed' },
      { id: 'lightroom-classic', ref: null, driver: 'manual', status: 'skipped', standsFor: 'apps.lightroom-classic' },
      { id: 'claude-code', ref: null, driver: 'manual', status: 'skipped', standsFor: 'apps.claude-code' },
    ],
    configModuleMap: {
      'GitHub.cli': 'apps.github-cli',
      'lightroom-classic': 'apps.lightroom-classic',
      'claude-code': 'apps.claude-code',
    } as Record<string, string>,
  };
}

async function navigateToApply(
  previewResult: Record<string, unknown>,
  applyResult: Record<string, unknown>,
) {
  const onPreview = vi.fn().mockResolvedValue(previewResult);
  const onApply = vi.fn().mockResolvedValue(applyResult);
  renderWithProviders(
    <SetupFlow {...baseProps} onPreview={looks(onPreview)} onApply={onApply} />,
  );
  await openSetup('test-profile');
  await install();
  await screen.findByRole('group', { name: 'The result' });
}

/** The settings that the setup has, as the person reads them behind "See them". */
async function settingsList() {
  await openPart(/settings/i);
  const rows = within(screen.getByRole('list', { name: 'Settings in this setup' })).getAllByRole('listitem').map((row) => row.textContent);
  await closeDialog();
  return rows;
}
const ONLY_SETTINGS = 'This save has only its settings, not the app';

describe('SetupFlow — settings whose app is not in the setup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('stand with the settings and say that the app does not come, and are no app', async () => {
    await navigateToPreview(makePreviewWithManualApps());

    expect(counts()).toEqual(['2 ready', '2 already here']);
    expect(await startButton()).toHaveTextContent('Install 2 apps');
    expect(await settingsList()).toEqual([`Adobe Lightroom Classic${ONLY_SETTINGS}`, `Claude Code${ONLY_SETTINGS}`, 'GitHub CLI']);
    await showList();
    expect(screen.queryByText('Adobe Lightroom Classic')).toBeNull();
  });

  it('say so also once they are on', async () => {
    await navigateToPreview(makePreviewWithManualApps());
    await bringSettings();
    await openPart(/settings/i);
    expect(screen.getAllByText(ONLY_SETTINGS)).toHaveLength(2);
    expect(screen.getByRole('checkbox', { name: /^Claude Code/ })).toBeChecked();
  });

  it('move no count when the run skips them', async () => {
    await navigateToApply(makePreviewWithManualApps(), makeApplyWithSkippedManualApps());
    expect(counts()).toEqual(['2 installed', '2 already here']);
    expect(heading()).toBe('4 apps are ready to use');
  });

  it('move no count when their files are here already', async () => {
    const preview = makePreviewWithManualApps();
    await navigateToApply(preview, {
      installed: 2, alreadyPresent: 4, skipped: 0, failed: 0, appEvents: preview.appEvents,
      actions: preview.actions.map((action) => (action.status === 'to_install' ? { ...action, status: 'installed' } : action)),
    });
    expect(counts()).toEqual(['2 installed', '2 already here']);
  });

  it('say why the engine cannot bring them back, and do not count as settings that can come', async () => {
    const preview = makePreviewWithManualApps();
    await navigateToPreview({
      ...preview,
      configResolutions: [{ captureId: 'capture-1', moduleId: 'apps.claude-code', configSetId: 'legacy', targetCandidates: [], resolution: 'legacy_unverified', status: 'skipped', reason: 'payload_integrity_failed', migrationPath: [], resolvedTargets: [], label: 'Label', message: 'The captured settings payload failed integrity verification.', remediation: null }],
    });
    expect(screen.getByText('The settings of 2 apps can come along')).toHaveTextContent(/The settings of 1 app can’t come along/);
    expect(await settingsList()).toContainEqual(expect.stringMatching(/^Claude Code.*damaged/));
  });

  it('are not there in a setup without settings, whatever the catalogue of the engine has', async () => {
    await navigateToPreview(makePreviewWingetOnly());
    expect(screen.queryByRole('switch', { name: 'Bring the settings' })).toBeNull();
    expect(screen.queryByText(/settings/i)).toBeNull();
  });
});

/** An app of the setup that no package manager has. */
describe('SetupFlow — apps that the person gets themselves', () => {
  it('are apps, and no run promises to install them', async () => {
    await navigateToPreview(makePreviewWithUserAuthoredManualApps());

    expect(counts()).toEqual(['3 already here', '3 to get yourself']);
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
    expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled();
    await showList();
    expect(screen.getByRole('checkbox', { name: 'Keep “Blender” in this setup' })).toBeChecked();
    expect(tickOf('VLC media player')).toBeNull();
  });

  it('say how to get them, also when their settings are in the setup', async () => {
    const preview = makePreviewWithUserAuthoredManualApps();
    await navigateToPreview({
      ...preview,
      actions: preview.actions.map((action) => (action.id === 'blender' ? { ...action, manual: { verifyPath: '/opt/blender', instructions: 'Get it from the shop.' } } : action)),
      restoreModulesAvailable: [{ id: 'apps.blender', displayName: 'Blender' }],
      configModuleMap: { blender: 'apps.blender' },
    });

    expect(counts()).toEqual(['3 already here', '3 to get yourself']);
    expect(await settingsList()).toEqual(['Blender']);
    await showList();
    expect(factsOf('Blender')).toContain('The setup says: “Get it from the shop.”');
  });
});
