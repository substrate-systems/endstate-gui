/**
 * A run that changed nothing must never be presented as one that did.
 *
 * The GUI shipped with dryRunEnabled defaulting to true, so the primary action
 * appended --dry-run, installed nothing, and the results screen still said
 * that the setup was complete. The engine reported `dryRun` on every apply envelope the
 * whole time; nothing read it. These tests pin the disclosure so the copy
 * cannot silently regress to claiming work that never happened.
 *
 * See docs/contracts/gui-integration-contract.md, "Dry-Run Disclosure".
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen } from '../../../test/test-utils';
import { looks } from '../../../test/fake-look';
import { bringSettings, counts, install, openSetup, settingsSwitch } from '../../../test/setup-flow';
import { SetupFlow } from './setup-flow';

const mockProfile = {
  name: 'fresh-pc',
  path: 'C:\\profiles\\fresh-pc.jsonc',
  displayName: 'fresh-pc',
};

const previewResult = {
  installed: 1,
  alreadyPresent: 1,
  appEvents: [
    { app: 'Warp.Warp', action: 'To install', name: 'Warp', timestamp: 1, statusKey: 'to_install' as const },
    { app: 'VideoLAN.VLC', action: 'OK', name: 'VLC', timestamp: 2, statusKey: 'present' as const },
  ],
  actions: [
    { type: 'install', id: 'warp', ref: 'Warp.Warp', status: 'to_install', message: '' },
    { type: 'install', id: 'vlc', ref: 'VideoLAN.VLC', status: 'present', message: '' },
  ],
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

function applyResult(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    installed: 1,
    alreadyPresent: 1,
    failed: 0,
    skipped: 0,
    appEvents: [],
    // A real run says that it installed the app.
    actions: overrides.dryRun ? previewResult.actions : [{ ...previewResult.actions[0], status: 'installed' }, previewResult.actions[1]],
    ...overrides,
  };
}

async function runApply(result: Record<string, unknown>) {
  const onPreview = vi.fn().mockResolvedValue(previewResult);
  const onApply = vi.fn().mockResolvedValue(result);
  renderWithProviders(
    <SetupFlow {...baseProps} onPreview={looks(onPreview)} onApply={onApply} />,
  );

  await openSetup(mockProfile.name);
  await install();
}

describe('SetupFlow dry-run disclosure', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not claim setup completed when the run was a dry run', async () => {
    await runApply(applyResult({ dryRun: true }));

    expect(await screen.findByText(/nothing was installed/i)).toBeInTheDocument();
    expect(screen.queryByText(/ready to use/)).not.toBeInTheDocument();
  });

  it('does not report installs for a dry run', async () => {
    await runApply(applyResult({ dryRun: true }));

    // "1 installed" would assert work that never happened.
    expect(await screen.findByText(/nothing was installed/i)).toBeInTheDocument();
    expect(counts()).toEqual(['1 ready', '1 already here']);
  });

  it('reports completed setup for a real apply', async () => {
    await runApply(applyResult({ dryRun: false }));

    expect(await screen.findByText('2 apps are ready to use')).toBeInTheDocument();
    expect(screen.queryByText(/nothing was installed/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/The settings stayed off/)).toBeNull();
  });

  it.each([false, true])('names the settings switch after a real setup only when it was offered and left off (on: %s)', async (on) => {
    const result = applyResult({ dryRun: false });
    const preview = { ...previewResult, restoreEntries: [{ type: 'copy', module: 'apps.vlc', target: 'C:\\Example\\vlc.ini' }] };
    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(() => preview)} onApply={vi.fn().mockResolvedValue(result)} />);

    await openSetup(mockProfile.name);
    expect(await settingsSwitch()).not.toBeChecked();
    if (on) await bringSettings();
    await install();
    await screen.findByRole('heading', { name: '2 apps are ready to use' });
    const prompt = screen.queryByText('The settings stayed off');
    if (on) expect(prompt).toBeNull();
    else expect(prompt).toHaveTextContent('To bring them, set up again with “Bring the settings” on');
  });

  it.each([true, false])('says once that the settings stayed off after a try (details: %s)', async (hasDetails) => {
    const settings = [{ id: 'volume', appId: 'vlc', moduleId: 'apps.vlc', status: 'skipped', reason: 'restore_disabled' }];
    const preview = { ...previewResult, restoreEntries: [{ type: 'copy', module: 'apps.vlc', target: 'C:\\Example\\vlc.ini' }] };
    const result = applyResult({ dryRun: true, ...(hasDetails ? { settings } : {}) });
    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(() => preview)} onApply={vi.fn().mockResolvedValue(result)} />);

    await openSetup(mockProfile.name);
    expect(await settingsSwitch()).not.toBeChecked();
    await install();
    expect(await screen.findAllByText('The settings stayed off')).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: 'See them: The settings stayed off' })).toHaveLength(hasDetails ? 1 : 0);
    expect(screen.queryByText(/To bring them, set up again/)).toBeNull();
  });

  it('treats a missing dryRun flag as a real apply', async () => {
    // Older engines omit the field. Defaulting to "preview" would under-report a
    // run that genuinely installed things, which is the opposite failure.
    await runApply(applyResult());

    expect(await screen.findByText('2 apps are ready to use')).toBeInTheDocument();
  });

  it('still reports errors ahead of dry-run copy', async () => {
    await runApply(applyResult({ dryRun: true, failed: 1, success: false }));

    // Problems win over the plain title of a try, and a try never claims a
    // completed setup.
    expect(await screen.findByText('This was only a try, and it found problems')).toBeInTheDocument();
    expect(screen.queryByText(/nothing was installed|ready to use/i)).not.toBeInTheDocument();
  });
});
