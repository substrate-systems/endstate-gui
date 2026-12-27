import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithProviders, screen, within } from '../../../test/test-utils';
import { bringSettings, closeDialog, factsOf, heading, inSettings, install, openPart, openSettings, openSetup, settingTicks, settingsSwitch, showList, startButton } from '../../../test/setup-flow';
import { looks } from '../../../test/fake-look';
import userEvent from '@testing-library/user-event';
import { SetupFlow } from './setup-flow';
import { reconcileLiveActivity } from '../../../lib/apply-utils';
import { restoreEventToAppEvent } from '../../../lib/restore-activity';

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

/** configModuleMap maps wingetId → qualifiedModuleId (matches real engine format: "apps.vscode") */
function makePreviewWithModules() {
  return {
    installed: 3,
    alreadyPresent: 0,
    appEvents: [
      { app: 'Microsoft.VisualStudioCode', action: 'To install', name: 'Visual Studio Code', timestamp: 1 },
      { app: 'Git.Git', action: 'To install', name: 'Git', timestamp: 2 },
      { app: 'Mozilla.Firefox', action: 'To install', name: 'Firefox', timestamp: 3 },
    ],
    actions: [
      { id: 'code', ref: 'Microsoft.VisualStudioCode', name: 'Visual Studio Code', driver: 'winget', status: 'to_install' },
      { id: 'git-git', ref: 'Git.Git', name: 'Git', driver: 'winget', status: 'to_install' },
      { id: 'firefox', ref: 'Mozilla.Firefox', name: 'Firefox', driver: 'winget', status: 'to_install' },
    ],
    restoreModulesAvailable: [
      { id: 'apps.vscode', displayName: 'Visual Studio Code' },
      { id: 'apps.git', displayName: 'Git' },
    ],
    configModuleMap: { 'Microsoft.VisualStudioCode': 'apps.vscode', 'Git.Git': 'apps.git' } as Record<string, string>,
  };
}

async function open(preview: object, apply?: unknown) {
  const onPreview = vi.fn().mockResolvedValue(preview);
  const onApply = vi.fn().mockResolvedValue(apply ?? { installed: 3, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [] });
  renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview)} onApply={onApply} />);
  await openSetup('test-profile');
  await screen.findByRole('group', { name: 'In this setup' });
  return { onPreview, onApply };
}
const settingBox = (name: RegExp) => screen.getByRole('checkbox', { name });
const KEYBOARD = { id: 'windows-settings.keyboard', displayName: 'Windows keyboard: repeat delay and rate', entryCount: 2 };
/** The run installed all three apps. */
const INSTALLED = [
  { id: 'code', ref: 'Microsoft.VisualStudioCode', name: 'Visual Studio Code', status: 'installed' },
  { id: 'git-git', ref: 'Git.Git', name: 'Git', status: 'installed' },
  { id: 'firefox', ref: 'Mozilla.Firefox', name: 'Firefox', status: 'installed' },
];

describe('SetupFlow — which settings come', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('brings the settings of every app once they are on, by the names of the apps', async () => {
    await open(makePreviewWithModules());
    expect(screen.getByText('The settings of 2 apps can come along')).toBeVisible();
    await bringSettings();
    expect(screen.getByText(/^The settings of 2 apps come along/)).toBeVisible();
    expect(await settingTicks()).toEqual({ 'Git1 file': true, 'Visual Studio Code1 file': true });
  });

  // A portable-settings profile gets no module list from the engine: the rows are built from the
  // settings of the look, and a person knows the app, not `apps.<id>`.
  it('names the settings in words, not by the module id and not with the name that the setup gives the app', async () => {
    await open({
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{ app: 'com.vscodium.codium', action: 'To install', name: 'Another name', timestamp: 1 }],
      actions: [{ id: 'vscodium-1', ref: 'com.vscodium.codium', name: 'Another name', status: 'to_install' }],
      settings: [{
        appId: 'vscodium-1', moduleId: 'apps.vscodium', id: 'editor.fontSize', class: 'exact', status: 'planned',
      }],
    });
    await bringSettings();
    await openSettings();
    expect(within(screen.getByTestId('config-module-selector')).getByText('Vscodium')).toBeVisible();
    expect(screen.getByText(/editor\.fontSize/)).toBeVisible();
    expect(screen.queryByText(/apps\.vscodium/)).toBeNull();
  });

  it('names them as the engine lists them when the app has no name', async () => {
    await open({
      installed: 1,
      alreadyPresent: 0,
      appEvents: [{ app: 'Some.App', action: 'To install', timestamp: 1 }],
      actions: [{ id: 'some-app', ref: 'Some.App', driver: 'winget', status: 'to_install' }],
      restoreModulesAvailable: [{ id: 'apps.someapp', displayName: 'Some App' }],
      configModuleMap: { 'Some.App': 'apps.someapp' },
    });
    await bringSettings();
    expect(await settingTicks()).toEqual({ 'Some App1 file': true });
  });

  it('lists the settings without a tick while they are off', async () => {
    await open(makePreviewWithModules());
    await inSettings(() => {
      expect(within(screen.getByRole('list', { name: 'Settings in this setup' })).getAllByRole('listitem').map((row) => row.textContent)).toEqual(['Git', 'Visual Studio Code']);
      expect(screen.queryByRole('checkbox')).toBeNull();
    });
  });

  it('says nothing of settings when the setup has none', async () => {
    await open({ installed: 3, alreadyPresent: 0, appEvents: [], actions: makePreviewWithModules().actions });
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: /^See them/ })).toBeNull();
  });

  it('brings only the settings that the person leaves ticked', async () => {
    const { onApply } = await open(makePreviewWithModules());
    await bringSettings();
    await inSettings(() => userEvent.click(settingBox(/^Git/)));
    expect(screen.getByText(/^The settings of 1 app come along/)).toHaveTextContent('The settings of 1 app stay off until you choose them.');
    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({ selectedModules: ['apps.vscode'] }));
  });

  it('leaves all out and ticks all with one press', async () => {
    const { onApply } = await open(makePreviewWithModules());
    await bringSettings();
    await inSettings(() => userEvent.click(screen.getByRole('button', { name: /^Leave all out/ })));
    expect(screen.getByText('No settings are chosen')).toBeVisible();
    await inSettings(() => userEvent.click(screen.getByRole('button', { name: /^Tick all/ })));
    expect(Object.values(await settingTicks())).toEqual([true, true]);
    await inSettings(() => userEvent.click(screen.getByRole('button', { name: /^Leave all out/ })));
    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({ selectedModules: [] }));
  });

  it('brings none after the person turned them off again', async () => {
    const { onPreview, onApply } = await open(makePreviewWithModules());
    await bringSettings();
    await bringSettings();
    expect(await settingsSwitch()).not.toBeChecked();
    expect(onPreview).toHaveBeenCalledTimes(3);
    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({ selectedModules: [] }));
  });

  it('offers a Windows setting in its own group, off, and passes its full module ID to apply', async () => {
    const preview = makePreviewWithModules();
    const { onApply } = await open({ ...preview, restoreModulesAvailable: [...preview.restoreModulesAvailable, KEYBOARD] });
    expect(screen.getByText('The settings of 2 apps and 1 Windows setting can come along')).toBeVisible();
    await bringSettings();
    expect(screen.getByText(/^The settings of 2 apps come along/)).toHaveTextContent('1 Windows setting stays off until you choose it.');

    await openSettings();
    const windowsGroup = screen.getByTestId('config-module-selector-windows');
    expect(within(screen.getByTestId('config-module-selector')).queryByText(KEYBOARD.displayName)).not.toBeInTheDocument();
    expect(within(windowsGroup).getByText('2 values')).toBeInTheDocument();
    await userEvent.click(within(windowsGroup).getByRole('checkbox', { name: /windows keyboard: repeat delay and rate/i }));
    await closeDialog();
    expect(screen.getByText(/^The settings of 2 apps and 1 Windows setting come along/)).toBeVisible();
    await install();

    expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({ selectedModules: ['apps.vscode', 'apps.git', 'windows-settings.keyboard'] }));
  });

  it('counts the Windows settings that the engine lists, not the modules that hold them', async () => {
    const row = (id: string) => ({ appId: KEYBOARD.id, moduleId: KEYBOARD.id, id, class: 'app', status: 'planned' });
    await open({ ...makePreviewWithModules(), settings: [row('delay'), row('rate'), row('layout')] });
    expect(screen.getByText('The settings of 2 apps and 3 Windows settings can come along')).toBeVisible();
  });

  it('can bring settings when every app is here already', async () => {
    const { onApply } = await open({
      installed: 0,
      alreadyPresent: 1,
      appEvents: [{ app: 'Microsoft.VisualStudioCode', action: 'OK', name: 'Visual Studio Code', timestamp: 1 }],
      restoreModulesAvailable: [{ id: 'apps.vscode', displayName: 'Visual Studio Code' }],
      configModuleMap: { 'Microsoft.VisualStudioCode': 'apps.vscode' },
    });
    onApply.mockReturnValue(new Promise(() => {}));
    expect(screen.queryByTestId('setup-flow-apply')).not.toBeInTheDocument();
    await userEvent.click(await settingsSwitch());
    expect(await startButton()).toHaveTextContent('Bring back the settings');

    await inSettings(() => userEvent.click(settingBox(/^Visual Studio Code/)));
    expect(screen.queryByTestId('setup-flow-apply')).not.toBeInTheDocument();
    await inSettings(() => userEvent.click(settingBox(/^Visual Studio Code/)));
    await install();

    expect(heading()).toBe('Setting up this computer');
    expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({ selectedModules: ['apps.vscode'] }));
  });
});

describe('SetupFlow — what happened to the settings', () => {
  const restoreItem = {
    event: 'restore-item' as const, version: 1, runId: 'apply', timestamp: '2025-01-01T00:00:00.000Z',
    reason: null, backupPath: null, targetExisted: true, source: '',
  };

  it('says what happened to the settings of an app whose id in the setup is not that of its package', async () => {
    // The engine keys configModuleMap by the package ref, and the rows of a run have the ids of the setup.
    const preview = makePreviewWithModules();
    await open(preview, {
      installed: 3, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: reconcileLiveActivity([], INSTALLED), actions: INSTALLED, configModuleMap: preview.configModuleMap,
      configResolutions: [{ captureId: 'capture-1', moduleId: 'apps.vscode', configSetId: 'all', targetCandidates: [], resolution: 'direct', status: 'restored', reason: null, migrationPath: [], resolvedTargets: [], label: 'Label', message: 'Message', remediation: null }],
    });
    await bringSettings();
    await install();
    await screen.findByRole('group', { name: 'The result' });
    const cardOf = async (name: RegExp) => {
      await userEvent.click(screen.getByRole('button', { name }));
      const text = screen.getByRole('dialog').textContent;
      await closeDialog();
      return text;
    };
    expect(await cardOf(/^Visual Studio Code, /)).toContain('SettingsCame along');
    expect(await cardOf(/^Firefox, /)).not.toContain('Settings');
  });

  it('gives a setting the reason that the engine sent as a warning', async () => {
    const setting = { appId: 'code', moduleId: 'apps.vscode', id: 'editor.fontSize', class: 'exact' };
    await open({ ...makePreviewWithModules(), settings: [{ ...setting, status: 'planned' }] }, {
      installed: 3, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: reconcileLiveActivity([], INSTALLED), actions: INSTALLED,
      settings: [{ ...setting, status: 'skipped', reason: 'a_code_of_tomorrow' }],
      warnings: [{ code: 'a_code_of_tomorrow', moduleId: 'apps.vscode', message: 'The blue lamp of the tool is still warm.' }],
    });
    await bringSettings();
    await install();
    await screen.findByRole('group', { name: 'The result' });
    await userEvent.click(screen.getAllByRole('button', { name: /^See them: / })[0]);
    expect(within(screen.getByRole('dialog')).getAllByText(/The blue lamp of the tool is still warm/)[0]).toBeVisible();
    expect(document.body).not.toHaveTextContent('gave no reason');
  });

  it('counts the settings that came back, with each file behind the line', async () => {
    const preview = makePreviewWithModules();
    const restoreRow = restoreEventToAppEvent({
      ...restoreItem, id: 'copy:./configs/git/.gitconfig', module: 'apps.git', restorer: 'copy',
      source: './configs/git/.gitconfig', target: '%USERPROFILE%/.gitconfig', status: 'restored',
    }, { restoreModulesAvailable: preview.restoreModulesAvailable });
    await open(preview, {
      installed: 3, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: reconcileLiveActivity([restoreRow], INSTALLED), actions: INSTALLED, configModuleMap: preview.configModuleMap,
    });
    await bringSettings();
    await install();
    expect(await screen.findByText('Settings came back: Git')).toBeVisible();
    await openPart(/Settings came back: /);
    expect(within(screen.getByRole('dialog')).getByRole('listitem')).toHaveTextContent(/^Git“.gitconfig” came back$/);
    expect(within(screen.getByRole('dialog')).queryByText('Firefox')).toBeNull();
  });

  it('leads with what failed and what is left for the person, among the apps and among the settings', async () => {
    const preview = makePreviewWithModules();
    const restoreModulesAvailable = [...preview.restoreModulesAvailable, KEYBOARD, { id: 'windows-settings.personalization', displayName: 'Windows theme: light or dark mode' }];
    const actions = [
      INSTALLED[0],
      { id: 'git-git', ref: 'Git.Git', name: 'Git', status: 'failed', reason: 'install_failed', message: 'Installer exited with code 1603' },
      { id: 'firefox', ref: 'Mozilla.Firefox', name: 'Firefox', status: 'skipped', reason: 'manual_required' },
    ];
    const restoreRows = [
      restoreEventToAppEvent({
        ...restoreItem, id: 'registry-set:delay', module: 'windows-settings.keyboard', restorer: 'registry-set',
        target: 'HKCU\\Control Panel\\Keyboard\\KeyboardDelay', label: 'Keyboard repeat delay', status: 'restored',
      }, { restoreModulesAvailable }),
      restoreEventToAppEvent({
        ...restoreItem, id: 'registry-set:theme', module: 'windows-settings.personalization', restorer: 'registry-set',
        target: 'HKCU\\Software\\Example\\AppsUseLightTheme', status: 'failed', message: 'cannot set DWORD value: Access is denied.',
      }, { restoreModulesAvailable }),
    ];
    await open({ ...preview, restoreModulesAvailable }, {
      installed: 1, alreadyPresent: 0, failed: 1, skipped: 1, appEvents: reconcileLiveActivity(restoreRows, actions), actions, configModuleMap: preview.configModuleMap,
    });
    await bringSettings();
    await inSettings(() => userEvent.click(within(screen.getByTestId('config-module-selector-windows')).getByRole('button', { name: /^Tick all/ })));
    await install();

    const left = await screen.findByRole('list', { name: 'Left for you' });
    // A failed install has a plain reason. The words of the installer stand with the details of the app.
    expect(within(left).getAllByRole('listitem')).toHaveLength(1);
    expect(left).toHaveTextContent(/Git.*It could not be installed/);
    expect(screen.queryByText(/Installer exited/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show 1 more' }));
    expect(within(left).getAllByRole('listitem')[1]).toHaveTextContent('Firefox');

    // What did not come back stands in the line, and the list behind the other has what came.
    expect(screen.getByText(/^“Windows theme: light or dark mode” did not come back\./)).toBeVisible();
    await openPart(/the other settings/);
    expect(within(screen.getByRole('dialog')).getAllByRole('listitem').map((line) => line.textContent)).toEqual([expect.stringMatching(/“Keyboard repeat delay” came back$/)]);
    await closeDialog();
    await showList();
    expect(factsOf('Git')).toContain('Message: Installer exited with code 1603');
  });
});
