import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { looks } from '@/test/fake-look';
import { bringSettings, closeDialog, inSettings, install, openSetup, openSettings, settingsSwitch, showList, startButton, tick, tickOf } from '@/test/setup-flow';
import type { ConfigResolution, RestoreTargetMapping } from '@/types';
import { EngineEnvelopeError } from '@/lib/engine-envelope-error';
import { SetupFlow } from './setup-flow';

const profile = {
  name: 'generation-profile',
  path: 'C:\\profiles\\generation-profile.zip',
  displayName: 'generation-profile',
  extension: '.zip' as const,
  isBundle: true,
};

const otherProfile = {
  ...profile,
  name: 'other-generation-profile',
  path: 'C:\\profiles\\other-generation-profile.zip',
  displayName: 'other-generation-profile',
};

function configResolution(
  overrides: Partial<ConfigResolution> & Pick<ConfigResolution, 'captureId' | 'resolution' | 'label'>,
): ConfigResolution {
  return {
    moduleId: 'apps.photoshop',
    configSetId: 'preferences',
    targetCandidates: [],
    reason: null,
    migrationPath: [],
    resolvedTargets: [],
    status: 'skipped',
    message: `Message for ${overrides.captureId}`,
    remediation: null,
    ...overrides,
  };
}

/** The look at a setup with these saved sets, before anybody asks for its settings. The engine has them in no list of modules. */
const savedSets = (...modules: string[]) => ({
  configResolutions: modules.map((moduleId) => configResolution({ captureId: `${moduleId}-set`, moduleId, resolution: 'direct', status: 'planned', label: `Set of ${moduleId}` })),
});

/** The version of an app that the settings are of. */
const savedFrom = (rawVersion: string): ConfigResolution['sourceInstance'] => ({
  id: `saved-${rawVersion}`, detectorId: 'photoshop-install', rawVersion, normalizedVersion: `${rawVersion}.0`, evidence: { type: 'registry', appId: 'Adobe.Photoshop' },
});
const WHERE = 'Which version here gets these settings?';
/** The engine follows the version that the person chose. */
const followsChoice = <T extends { configResolutions: ConfigResolution[] }>(answer: T, { scope }: { scope?: { restoreTargets?: RestoreTargetMapping[] } } = {}): T => ({
  ...answer,
  configResolutions: answer.configResolutions.map((row) => {
    const chosen = scope?.restoreTargets?.find(({ captureId }) => captureId === row.captureId);
    return chosen ? { ...row, resolution: 'direct', status: 'planned', reason: null, targetInstanceId: chosen.targetInstanceId, folderVersion: row.targetCandidates.find(({ id }) => id === chosen.targetInstanceId)!.rawVersion } : row;
  }),
});
/** Chooses a version on the row of these settings, and waits for the look that this asks for. */
async function chooseVersion(settings: string, version: string) {
  const field = screen.getByRole('combobox', { name: `${settings}: ${WHERE}` });
  await userEvent.click(field);
  await userEvent.click(screen.getByRole('option', { name: version }));
  await waitFor(() => expect(field).toHaveTextContent(version));
  await waitFor(() => expect(screen.getByTestId('setup-flow-apply')).toBeEnabled());
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const baseProps = {
  profiles: [profile],
  onBack: vi.fn(),
  onOpenProfilesFolder: vi.fn(),
  onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(),
  onUnsupportedFiles: vi.fn(),
  onDeleteProfile: vi.fn(),
  isRunning: false,
  setupProgress: null,
  liveAppEvents: [],
  liveConfigEvents: [],
  onPreview: vi.fn(),
  onApply: vi.fn(),
};

describe('SetupFlow config generations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps native acceptance visible when previewing replaces the Setup drop zone', async () => {
    const pending = deferred<{
      installed: number;
      alreadyPresent: number;
      appEvents: [];
    }>();
    const onPreview = vi.fn().mockReturnValue(pending.promise);

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onPreview={looks(onPreview)}
        nativeDragAccepted
      />,
    );

    expect(screen.getByTestId('drop-zone')).toHaveTextContent('Drop to open it');
    await openSetup('generation-profile');
    await waitFor(() => expect(onPreview).toHaveBeenCalledTimes(1));

    expect(screen.queryByTestId('drop-zone')).not.toBeInTheDocument();
    expect(screen.getByTestId('native-profile-drop-feedback')).toHaveTextContent('Drop to open it');
  });

  it('says once that settings can come, and nothing of what the engine says of settings that are off', async () => {
    const onPreview = vi.fn().mockResolvedValue({
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{
        app: 'Adobe.Photoshop',
        action: 'To install',
        name: 'Adobe Photoshop',
        timestamp: 1,
      }],
      configResolutions: [
        configResolution({
          captureId: 'photoshop-disabled',
          resolution: 'unknown',
          status: 'planned',
          label: 'Compatible',
          message: 'Settings are compatible with the selected target.',
        }),
        configResolution({
          captureId: 'vscode-disabled',
          moduleId: 'apps.vscode',
          resolution: 'unknown',
          status: 'planned',
          label: 'Compatible',
          message: 'Settings are compatible with the selected target.',
        }),
      ],
    });

    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} />);

    await openSetup('generation-profile');
    await startButton();

    expect(onPreview).toHaveBeenCalledWith(profile, {});
    expect(screen.getAllByText(/The settings of 2 apps can come along/)).toHaveLength(1);
    expect(await settingsSwitch()).not.toBeChecked();
    await openSettings();
    expect(screen.queryByTestId('config-resolution-photoshop-disabled')).not.toBeInTheDocument();
    expect(screen.queryByTestId('config-resolution-vscode-disabled')).not.toBeInTheDocument();
    expect(screen.queryByText('Settings are compatible with the selected target.')).not.toBeInTheDocument();
  });

  it('retries a failed settings preview without exposing stale configuration state', async () => {
    const installOnlyPreview = {
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{ app: 'Vendor.Alpha', action: 'To install', name: 'Alpha package', timestamp: 1 }],
      ...savedSets('apps.alpha'),
    };
    const recoveredSettingsPreview = {
      ...installOnlyPreview,
      configResolutions: [configResolution({
        captureId: 'recovered-settings',
        moduleId: 'apps.alpha',
        resolution: 'direct',
        status: 'planned',
        label: 'Recovered settings preview',
      })],
    };
    const onPreview = vi.fn()
      .mockResolvedValueOnce(installOnlyPreview)
      .mockRejectedValueOnce(new Error('Settings preview unavailable'))
      .mockResolvedValueOnce(installOnlyPreview)
      .mockResolvedValueOnce(recoveredSettingsPreview);
    const user = userEvent.setup();

    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} />);

    await openSetup('generation-profile');
    await startButton();
    await user.click(await settingsSwitch());

    expect(await screen.findByText('Settings preview unavailable')).toBeVisible();
    expect(screen.queryByRole('group', { name: 'In this setup' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Go on without the settings' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(onPreview).toHaveBeenNthCalledWith(4, profile, expect.objectContaining({ scope: expect.objectContaining({ selectedModules: ['apps.alpha'] }) })));
    expect(onPreview).toHaveBeenNthCalledWith(3, profile, {});
    await startButton();
    expect(screen.queryByText('Settings preview unavailable')).not.toBeInTheDocument();
    await openSettings();
    // The settings have their row, which says it all, so the engine's word for them stands nowhere else.
    expect(screen.getByRole('checkbox', { name: 'Alpha' })).toBeChecked();
    expect(within(screen.getByRole('dialog')).getAllByText(/^Alpha/)).toHaveLength(1);
  });

  it('retries an engine-declared unsuccessful settings preview', async () => {
    const installOnlyPreview = {
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{ app: 'Vendor.Alpha', action: 'To install', name: 'Alpha package', timestamp: 1 }],
      ...savedSets('apps.alpha'),
    };
    const unsuccessfulSettingsPreview = {
      ...installOnlyPreview,
      success: false,
      error: { code: 'SETTINGS_PREVIEW_FAILED', message: 'Engine settings preview failed' },
      configResolutions: [configResolution({
        captureId: 'failed-settings',
        moduleId: 'apps.alpha',
        resolution: 'incompatible',
        label: 'Not supported',
        message: 'Engine-authored settings warning',
      })],
    };
    const onPreview = vi.fn()
      .mockResolvedValueOnce(installOnlyPreview)
      .mockResolvedValueOnce(unsuccessfulSettingsPreview)
      .mockResolvedValue(installOnlyPreview);
    const user = userEvent.setup();

    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} />);

    await openSetup('generation-profile');
    await startButton();
    await user.click(await settingsSwitch());

    expect(await screen.findByText('Engine settings preview failed')).toBeVisible();
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
    await inSettings(() => expect(screen.getByText('These settings do not fit this computer')).toBeVisible());
    await user.click(screen.getByRole('button', { name: 'Look again' }));

    await waitFor(() => expect(onPreview).toHaveBeenNthCalledWith(4, profile, expect.objectContaining({ scope: expect.objectContaining({ selectedModules: ['apps.alpha'] }) })));
    expect(onPreview).toHaveBeenNthCalledWith(3, profile, {});
    await waitFor(() => expect(screen.queryByText('Engine settings preview failed')).not.toBeInTheDocument());
    expect(await startButton()).toBeEnabled();
  });

  it('keeps what the person chose when it looks at the settings again', async () => {
    const preview = {
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{ app: 'Vendor.Alpha', action: 'To install', name: 'Alpha package', timestamp: 1 }],
      ...savedSets('apps.alpha', 'apps.bravo'),
    };
    const onPreview = vi.fn()
      .mockResolvedValueOnce(preview)
      .mockResolvedValueOnce({
        ...preview, success: false, error: { code: 'SETTINGS_PREVIEW_FAILED', message: 'Engine settings preview failed' },
        configResolutions: [configResolution({ captureId: 'capture-1', moduleId: 'apps.alpha', resolution: 'direct', status: 'planned', label: 'Saved settings' })],
      })
      .mockResolvedValue({ ...preview, ...savedSets('apps.alpha', 'apps.bravo', 'apps.charlie') });
    const user = userEvent.setup();

    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} />);

    await openSetup('generation-profile');
    await user.click(await settingsSwitch());
    await screen.findByText('Engine settings preview failed');
    await inSettings(() => user.click(screen.getByRole('checkbox', { name: 'Alpha' })));
    await user.click(screen.getByRole('button', { name: 'Look again' }));

    await waitFor(async () => expect(await startButton()).toBeEnabled());
    await openSettings();
    expect(screen.getByRole('checkbox', { name: 'Alpha' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Bravo' })).toBeChecked();
    // Nobody could drop these before, so the choice to restore settings covers them.
    expect(screen.getByRole('checkbox', { name: 'Charlie' })).toBeChecked();
    expect(onPreview).toHaveBeenLastCalledWith(profile, expect.objectContaining({ scope: expect.objectContaining({ selectedModules: ['apps.bravo', 'apps.charlie'] }) }));
  });

  it('does not offer a run that failed as one more look', async () => {
    const preview = {
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{ app: 'Vendor.Alpha', action: 'To install', name: 'Alpha package', timestamp: 1 }],
      actions: [{ id: 'alpha', ref: 'Vendor.Alpha', driver: 'winget', status: 'to_install' }],
      ...savedSets('apps.alpha'),
    };
    const user = userEvent.setup();

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onPreview={looks(vi.fn().mockResolvedValue(preview))}
        onApply={vi.fn().mockRejectedValue(new Error('Live Apply unavailable'))}
      />,
    );

    await openSetup('generation-profile');
    await startButton();
    await bringSettings();
    await inSettings(() => user.click(screen.getByRole('checkbox', { name: 'Alpha' })));
    await install();

    expect(await screen.findByText('Live Apply unavailable')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go on without the settings' })).toBeVisible();
  });

  it('takes the choice to restore settings as the yes to those it cannot check, says so, and forwards only an explicit target mapping', async () => {
    const installOnlyPreview = {
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{
        app: 'Adobe.Photoshop',
        action: 'To install',
        name: 'Adobe Photoshop',
        timestamp: 1,
      }],
      ...savedSets('apps.photoshop'),
      configResolutions: [configResolution({
        captureId: 'restore-disabled',
        resolution: 'unknown',
        status: 'planned',
        label: 'Compatible',
        message: 'Settings restore is not enabled for this invocation',
      })],
    };
    const restoreEnabledPreview = {
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{
        app: 'Adobe.Photoshop',
        action: 'To install',
        name: 'Adobe Photoshop',
        timestamp: 1,
      }],
      ...savedSets('apps.photoshop'),
      restoreEntries: [
        { type: 'copy', module: 'apps.photoshop', source: './configs/photoshop/tools.dat', target: '/home/user/tools.dat', selected: true },
        { type: 'config-set', module: 'apps.photoshop', source: './configs/photoshop', captureId: 'ambiguous-capture', configSetId: 'preferences', selected: true },
      ],
      configModuleMap: { 'Adobe.Photoshop': 'apps.photoshop' },
      configResolutions: [
        configResolution({
          captureId: 'legacy-capture',
          configSetId: 'legacy',
          resolution: 'legacy_unverified',
          status: 'planned',
          label: 'Compatibility unknown',
          message: 'Engine legacy warning',
        }),
        configResolution({
          captureId: 'ambiguous-capture',
          sourceInstance: savedFrom('24.0'),
          resolution: 'unknown',
          label: 'Engine target warning',
          reason: 'ambiguous_target_instance',
          targetCandidates: [
            {
              id: 'photoshop-2024',
              moduleId: 'apps.photoshop',
              detectorId: 'photoshop-install',
              rawVersion: '25.0',
              normalizedVersion: '25.0.0',
              evidence: { type: 'registry', appId: 'Adobe.Photoshop' },
              restoreModuleRevision: 'revision-restore',
            },
            {
              id: 'photoshop-2025',
              moduleId: 'apps.photoshop',
              detectorId: 'photoshop-install',
              rawVersion: '26.0',
              normalizedVersion: '26.0.0',
              evidence: { type: 'registry', appId: 'Adobe.Photoshop' },
              restoreModuleRevision: 'revision-restore',
            },
          ],
        }),
      ],
    };
    const onPreview = vi.fn()
      .mockResolvedValueOnce(installOnlyPreview)
      .mockImplementation(async (_profile, options) => followsChoice(restoreEnabledPreview, options));
    const onApply = vi.fn().mockResolvedValue({
      installed: 1,
      alreadyPresent: 0,
      failed: 0,
      skipped: 0,
      appEvents: [],
    });
    const user = userEvent.setup();

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onPreview={looks(onPreview)}
        onApply={onApply}
      />,
    );

    await openSetup('generation-profile');
    await startButton();
    expect(screen.queryByTestId('config-resolution-folded')).not.toBeInTheDocument();
    await user.click(await settingsSwitch());

    await waitFor(() => expect(onPreview).toHaveBeenNthCalledWith(2, profile, expect.objectContaining({ scope: expect.objectContaining({ selectedModules: ['apps.photoshop'] }) })));
    await startButton();
    const consent = 'Endstate cannot check that these settings fit the app versions here. It keeps a copy of what it replaces, and Undo brings it back.';
    const says = () => within(screen.getByTestId('setup-flow')).queryByText((text) => text.includes(consent));
    expect(says()).toBeVisible();
    await openSettings();
    // The folded line is the compatibility notice shown before the run.
    expect(await screen.findByTestId('config-resolution-folded')).toHaveTextContent(
      'Compatibility not checked for 1 setting. It carries no version, so Endstate cannot tell whether it fits here.',
    );

    const legacyConsent = screen.getByRole('checkbox', { name: /^Photoshop/ });
    expect(legacyConsent).toBeChecked();
    await user.click(legacyConsent);
    await closeDialog();
    expect(says()).toBeNull();
    await openSettings();
    await user.click(screen.getByRole('checkbox', { name: /^Photoshop/ }));

    // The engine takes no version by itself, and neither does the app.
    expect(screen.getByRole('combobox', { name: `Photoshop: ${WHERE}` })).toHaveAttribute('data-placeholder');
    await chooseVersion('Photoshop', 'Version 26.0');
    const target = [{ captureId: 'ambiguous-capture', targetInstanceId: 'photoshop-2025' }];
    expect(onPreview).toHaveBeenLastCalledWith(profile, expect.objectContaining({ scope: expect.objectContaining({ restoreTargets: target }) }));
    await closeDialog();

    await install();
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    // objectContaining: options also carry the threaded display-name context
    // (configModuleMap) from the preview envelope.
    expect(onApply).toHaveBeenCalledWith(profile, expect.objectContaining({
      selectedModules: ['apps.photoshop'],
      restoreTargets: [{
        captureId: 'ambiguous-capture',
        targetInstanceId: 'photoshop-2025',
      }],
    }));
  });

  it('looks again with each change of the settings switch, starts no run meanwhile, and keeps the ticks of the apps', async () => {
    const installOnlyPreview = {
      installed: 2,
      alreadyPresent: 0,
      appEvents: [
        { app: 'Vendor.Alpha', action: 'To install', name: 'Alpha package', timestamp: 1 },
        { app: 'Vendor.Bravo', action: 'To install', name: 'Bravo package', timestamp: 2 },
      ],
      actions: [
        { type: 'install', id: 'alpha', ref: 'Vendor.Alpha', status: 'to_install', message: '' },
        { type: 'install', id: 'bravo', ref: 'Vendor.Bravo', status: 'to_install', message: '' },
      ],
      configResolutions: [configResolution({
        captureId: 'install-only-stale',
        resolution: 'unknown',
        label: 'Settings restore disabled',
      })],
    };
    const restoreEnabledPreview = {
      ...installOnlyPreview,
      appEvents: [
        { app: 'Vendor.Bravo', action: 'To install', name: 'Bravo package', timestamp: 3 },
        { app: 'Vendor.Alpha', action: 'To install', name: 'Alpha package', timestamp: 4 },
      ],
      actions: [
        { type: 'install', id: 'bravo', ref: 'Vendor.Bravo', status: 'to_install', message: '' },
        { type: 'install', id: 'alpha', ref: 'Vendor.Alpha', status: 'to_install', message: '' },
      ],
      configModuleMap: { 'Vendor.Alpha': 'apps.photoshop' },
      configResolutions: [configResolution({
        captureId: 'restore-target',
        sourceInstance: savedFrom('24.0'),
        resolution: 'unknown',
        label: 'Choose an engine target',
        reason: 'ambiguous_target_instance',
        targetCandidates: [{
          id: 'photoshop-current',
          moduleId: 'apps.photoshop',
          detectorId: 'photoshop-install',
          rawVersion: '26.0',
          normalizedVersion: '26.0.0',
          evidence: { type: 'registry', appId: 'Vendor.Alpha' },
          restoreModuleRevision: 'revision-restore',
        }],
      })],
    };
    const freshInstallOnlyPreview = {
      ...installOnlyPreview,
      appEvents: [
        { app: 'Vendor.Alpha', action: 'To install', name: 'Fresh install-only Alpha', timestamp: 5 },
        { app: 'Vendor.Bravo', action: 'To install', name: 'Fresh install-only Bravo', timestamp: 6 },
      ],
    };
    const restorePending = deferred<typeof restoreEnabledPreview>();
    const installOnlyPending = deferred<typeof freshInstallOnlyPreview>();
    const onPreview = vi.fn()
      .mockResolvedValueOnce(installOnlyPreview)
      .mockReturnValueOnce(restorePending.promise)
      .mockReturnValueOnce(installOnlyPending.promise);
    const user = userEvent.setup();

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onPreview={looks(onPreview)}
      />,
    );

    await openSetup('generation-profile');
    await startButton();
    await showList();
    await tick('Bravo package');
    expect(tickOf('Alpha package')).toBeChecked();
    expect(tickOf('Bravo package')).not.toBeChecked();

    await user.click(await settingsSwitch());

    await waitFor(() => expect(onPreview).toHaveBeenNthCalledWith(2, profile, expect.objectContaining({ scope: expect.objectContaining({ selectedModules: ['apps.photoshop'] }) })));
    expect(await startButton()).toBeDisabled();

    await act(async () => {
      restorePending.resolve(restoreEnabledPreview);
    });

    expect(await startButton()).toBeEnabled();
    expect(tickOf('Alpha package')).toBeChecked();
    expect(tickOf('Bravo package')).not.toBeChecked();
    await openSettings();
    expect(screen.queryByTestId('config-resolution-install-only-stale')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /^Photoshop.*Choose a version, or they stay as they are$/ })).toBeChecked();
    expect(screen.getByRole('combobox', { name: `Photoshop: ${WHERE}` })).toBeInTheDocument();
    await closeDialog();

    await user.click(await settingsSwitch());

    // Bravo is not ticked, so this look has the list of the run.
    await waitFor(() => expect(onPreview).toHaveBeenCalledTimes(3));
    expect(onPreview).toHaveBeenLastCalledWith(profile, expect.objectContaining({ scope: { onlyAppIds: ['alpha'], everyApp: false, selectedModules: [] } }));
    expect(await startButton()).toBeDisabled();
    await inSettings(() => {
      expect(screen.queryByRole('checkbox')).toBeNull();
      expect(screen.queryByRole('combobox')).toBeNull();
    });

    await act(async () => {
      installOnlyPending.resolve(freshInstallOnlyPreview);
    });

    await waitFor(() => expect(tickOf('Fresh install-only Alpha')).toBeChecked());
    expect(tickOf('Fresh install-only Bravo')).not.toBeChecked();
    await inSettings(() => expect(screen.queryByTestId('config-resolution-install-only-stale')).not.toBeInTheDocument());
  });

  it('ignores the look from before a reset, and starts the next one only when that has ended', async () => {
    const lookOf = (name: string) => ({ installed: 1, alreadyPresent: 0, appEvents: [{ app: `Vendor.${name}`, action: 'To install', name: `${name} generation app`, timestamp: 1 }] });
    const older = deferred<ReturnType<typeof lookOf>>();
    const onPreview = vi.fn().mockReturnValueOnce(older.promise).mockResolvedValueOnce(lookOf('Newest'));
    const { rerender } = renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} resetKey={0} />);
    await openSetup('generation-profile');
    await waitFor(() => expect(onPreview).toHaveBeenCalledTimes(1));

    rerender(<SetupFlow {...baseProps} onPreview={looks(onPreview)} resetKey={1} />);
    expect(screen.getByText('Endstate still ends the last look. Then you can choose a save.')).toBeVisible();
    expect(() => openSetup('generation-profile')).toThrow();
    await act(async () => { older.resolve(lookOf('Older')); });
    expect(screen.queryByText('Older generation app')).toBeNull();

    await openSetup('generation-profile');
    await startButton();
    await showList();
    expect(tickOf('Newest generation app')).toBeChecked();
    expect(screen.queryByText('Older generation app')).toBeNull();
  });

  it('resets restore consent before previewing a different profile', async () => {
    const preview = {
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{
        app: 'Vendor.Alpha',
        action: 'To install',
        name: 'Alpha package',
        timestamp: 1,
      }],
      ...savedSets('apps.alpha'),
    };
    const onPreview = vi.fn().mockResolvedValue(preview);
    const user = userEvent.setup();

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        profiles={[profile, otherProfile]}
        onPreview={looks(onPreview)}
      />,
    );

    await openSetup('generation-profile');
    await startButton();
    await bringSettings();
    expect(await settingsSwitch()).toBeChecked();

    await user.click(screen.getByTestId('setup-flow-back'));
    await openSetup('other-generation-profile');

    await waitFor(() => expect(onPreview).toHaveBeenNthCalledWith(3, otherProfile, {}));
    await startButton();
    expect(await settingsSwitch()).not.toBeChecked();
  });

  it('drops the chosen version of settings that the person leaves out', async () => {
    const onPreview = vi.fn(async (_profile, options) => followsChoice({
      installed: 2,
      alreadyPresent: 0,
      appEvents: [],
      configResolutions: [
        configResolution({
          captureId: 'photoshop-capture',
          sourceInstance: savedFrom('25.0'),
          moduleId: 'apps.photoshop',
          resolution: 'unknown',
          label: 'Choose Photoshop target',
          reason: 'ambiguous_target_instance',
          targetCandidates: [{
            id: 'photoshop-2025',
            moduleId: 'apps.photoshop',
            detectorId: 'photoshop-install',
            rawVersion: '26.0',
            normalizedVersion: '26.0.0',
            evidence: { type: 'registry', appId: 'Adobe.Photoshop' },
            restoreModuleRevision: 'revision-restore',
          }],
        }),
        configResolution({
          captureId: 'vscode-capture',
          sourceInstance: savedFrom('1.90'),
          moduleId: 'apps.vscode',
          resolution: 'unknown',
          label: 'Choose VS Code target',
          reason: 'ambiguous_target_instance',
          targetCandidates: [{
            id: 'vscode-stable',
            moduleId: 'apps.vscode',
            detectorId: 'vscode-install',
            rawVersion: '1.100',
            normalizedVersion: '1.100.0',
            evidence: { type: 'installed-app', appId: 'Microsoft.VisualStudioCode' },
            restoreModuleRevision: 'revision-restore',
          }],
        }),
      ],
    }, options));
    const onApply = vi.fn().mockResolvedValue({
      installed: 2,
      alreadyPresent: 0,
      failed: 0,
      skipped: 0,
      appEvents: [],
    });
    const user = userEvent.setup();

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onPreview={looks(onPreview)}
        onApply={onApply}
      />,
    );

    await openSetup('generation-profile');
    // Without an app and before a choice there is nothing to run, so the button is not there yet.
    await user.click(await settingsSwitch());
    await screen.findByText(/^Choose a version for Photoshop and Vscode, or their settings stay as they are/);
    await openSettings();
    expect(screen.getByRole('checkbox', { name: /^Photoshop/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /^Vscode/ })).toBeChecked();

    await chooseVersion('Photoshop', 'Version 26.0');
    await chooseVersion('Vscode', 'Version 1.100');

    await user.click(screen.getByRole('checkbox', { name: /^Photoshop/ }));
    await closeDialog();
    await install();

    await waitFor(() => expect(onApply).toHaveBeenCalledWith(profile, expect.objectContaining({
      selectedModules: ['apps.vscode'],
      restoreTargets: [{
        captureId: 'vscode-capture',
        targetInstanceId: 'vscode-stable',
      }],
    })));
  });

  it('takes no other place for settings while it looks again', async () => {
    const ambiguous = {
      installed: 2, alreadyPresent: 0,
      appEvents: ['Alpha', 'Bravo'].map((name) => ({ app: `Vendor.${name}`, action: 'To install', name: `${name} package`, timestamp: 1 })),
      ...savedSets('apps.alpha'),
      configResolutions: [configResolution({
        captureId: 'alpha-capture', sourceInstance: savedFrom('1.0'), moduleId: 'apps.alpha', resolution: 'unknown', label: 'Choose a target', reason: 'ambiguous_target_instance',
        targetCandidates: ['2.0', '3.0'].map((version) => ({
          id: `alpha-${version}`, moduleId: 'apps.alpha', detectorId: 'install', rawVersion: version, normalizedVersion: `${version}.0`, evidence: { type: 'registry', appId: 'Vendor.Alpha' }, restoreModuleRevision: 'revision',
        })),
      })],
    };
    const again = deferred<typeof ambiguous>();
    const onPreview = vi.fn().mockResolvedValueOnce(ambiguous).mockResolvedValueOnce(ambiguous).mockReturnValueOnce(again.promise);
    const onApply = vi.fn().mockResolvedValue({ installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [] });
    const user = userEvent.setup();
    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} onApply={onApply} />);
    await openSetup('generation-profile');
    await bringSettings();
    await showList();
    await tick('Bravo package');
    // The run has other lists than the last look, so it begins with one, and the details stay open to the person.
    await install();
    await openSettings();
    const place = screen.getByRole('combobox', { name: `Alpha: ${WHERE}` });
    await user.click(place);
    await user.click(screen.getByRole('option', { name: 'Version 3.0' }));
    expect(place).toHaveTextContent('Choose a version');
    await closeDialog();
    await act(async () => again.resolve(ambiguous));

    await waitFor(() => expect(onApply).toHaveBeenCalled());
    expect(onApply.mock.calls[0][1]).not.toHaveProperty('restoreTargets');
  });

  it('says only the error after a look before the run that failed', async () => {
    const preview = {
      installed: 2, alreadyPresent: 0,
      appEvents: ['Alpha', 'Bravo'].map((name) => ({ app: `Vendor.${name}`, action: 'To install', name: `${name} package`, timestamp: 1 })),
      ...savedSets('apps.alpha'),
    };
    const failed = {
      ...preview, success: false, error: { code: 'SETTINGS_PREVIEW_FAILED', message: 'Engine settings preview failed' },
      configResolutions: [configResolution({ captureId: 'capture-1', moduleId: 'apps.alpha', resolution: 'direct', label: 'Saved settings' })],
    };
    const onPreview = vi.fn().mockResolvedValueOnce(preview).mockResolvedValueOnce(preview).mockResolvedValue(failed);
    const onApply = vi.fn();
    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} onApply={onApply} />);
    await openSetup('generation-profile');
    await bringSettings();
    await showList();
    await tick('Bravo package');
    await install();

    expect(await screen.findByText('Engine settings preview failed')).toBeVisible();
    expect(screen.queryByText(/What this setup will do has changed/)).toBeNull();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('uses progress only while applying and renders final resolution state from the envelope', async () => {
    const onPreview = vi.fn().mockResolvedValue({
      installed: 1,
      alreadyPresent: 0,
      appEvents: [],
      ...savedSets('apps.photoshop'),
    });
    let resolveApply!: (result: {
      installed: number;
      alreadyPresent: number;
      failed: number;
      skipped: number;
      appEvents: [];
      configResolutions: ConfigResolution[];
    }) => void;
    const onApply = vi.fn().mockReturnValue(new Promise((resolve) => {
      resolveApply = resolve;
    }));
    const user = userEvent.setup();

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onPreview={looks(onPreview)}
        onApply={onApply}
        liveConfigEvents={[{
          version: 1,
          event: 'config-migration',
          runId: 'run-1',
          timestamp: '2026-07-16T00:00:00Z',
          captureId: 'capture-1',
          configSetId: 'preferences',
          stage: 'commit',
          status: 'completed',
          reason: null,
          message: 'Transient migration completed',
          remediation: null,
        }]}
      />,
    );

    await openSetup('generation-profile');
    // What happened to settings is there only for a run with settings.
    await user.click(await settingsSwitch());
    await waitFor(() => expect(onPreview).toHaveBeenNthCalledWith(2, profile, expect.objectContaining({ scope: expect.objectContaining({ selectedModules: ['apps.photoshop'] }) })));
    await startButton();
    await install();
    await user.click(await screen.findByRole('button', { name: 'Show the steps' }));
    expect(screen.getByText('Transient migration completed')).toBeInTheDocument();

    await act(async () => {
      resolveApply({
        installed: 1,
        alreadyPresent: 0,
        failed: 0,
        skipped: 0,
        appEvents: [],
        configResolutions: [configResolution({
          captureId: 'capture-1',
          resolution: 'migrate',
          label: 'Engine final result',
          status: 'rolled_back',
          message: 'Engine final rollback',
          remediation: 'Engine final remediation',
        })],
      });
    });

    await screen.findByRole('button', { name: 'Done' });
    // The page says it once, in its first line. The words of the engine are for the details.
    expect(screen.getByText('Settings of Photoshop did not come back. Endstate put back what was there before. Set up again to try once more.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^See them/ })).toBeNull();
    expect(screen.queryByText('Engine final rollback')).toBeNull();
    expect(screen.queryByText('Transient migration completed')).toBeNull();
  });

  it('renders no configuration cards for an install-only apply that carries resolution data', async () => {
    const onPreview = vi.fn().mockResolvedValue({
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{ app: 'Vendor.Alpha', action: 'To install', name: 'Alpha package', timestamp: 1 }],
    });
    const onApply = vi.fn().mockResolvedValue({
      installed: 1,
      alreadyPresent: 0,
      failed: 0,
      skipped: 0,
      appEvents: [{ app: 'Vendor.Alpha', action: 'Installed', name: 'Alpha package', timestamp: 1 }],
      configResolutions: [
        configResolution({
          captureId: 'install-only-legacy',
          resolution: 'legacy_unverified',
          label: 'Compatibility unknown',
          message: 'Engine install-only leftover warning',
        }),
        configResolution({
          captureId: 'install-only-migrate',
          resolution: 'migrate',
          label: 'Will be upgraded',
          status: 'restored',
          message: 'Engine install-only migrate result',
        }),
      ],
    });

    renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} onApply={onApply} />);

    await openSetup('generation-profile');
    await startButton();
    // The settings stay off.
    await install();

    await screen.findByRole('group', { name: 'The result' });
    expect(screen.queryByRole('button', { name: /^See them: .*settings/i })).toBeNull();
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['Vendor.Alpha'], everyApp: true, manifestHash: 'the-file', selectedModules: [] });
    expect(screen.queryByTestId('config-resolution-folded')).not.toBeInTheDocument();
    expect(screen.queryByTestId('config-resolution-group-migrate')).not.toBeInTheDocument();
    expect(screen.queryByText('Engine install-only leftover warning')).not.toBeInTheDocument();
    expect(screen.queryByText('Engine install-only migrate result')).not.toBeInTheDocument();
  });

  it('renders structured engine error copy and remediation without rewriting either', async () => {
    const onPreview = vi.fn().mockResolvedValue({
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{ app: 'Vendor.Alpha', action: 'To install', name: 'Alpha package', timestamp: 1 }],
    });
    const onApply = vi.fn().mockRejectedValue(new EngineEnvelopeError({
      code: 'config_generation_incompatible',
      message: 'Exact engine incompatibility message',
      remediation: 'Exact engine remediation',
    }));

    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onPreview={looks(onPreview)}
        onApply={onApply}
      />,
    );

    await openSetup('generation-profile');
    await startButton();
    await install();

    expect(await screen.findByText('Exact engine incompatibility message')).toBeInTheDocument();
    expect(screen.getByText('Exact engine remediation')).toBeInTheDocument();
  });
});
