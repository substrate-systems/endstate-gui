import { looks } from '@/test/fake-look';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import {
  renderWithProviders,
  screen,
  waitFor,
  within,
} from '../../../test/test-utils';
import { bringSettings, closeDialog, counts, install, openPart, openSetup, showList, tick, tickOf } from '../../../test/setup-flow';
import { SetupFlow } from './setup-flow';

const mockProfile = {
  name: 'mixed-drivers',
  path: 'C:\\profiles\\mixed-drivers.jsonc',
  displayName: 'Mixed drivers',
};

const previewWarning = {
  code: 'two_copies_installed',
  message: 'winget and Chocolatey entries may refer to the same product.',
  driver: 'choco',
  ref: 'git.install',
};

/** The line on the screen: a single sentence stands without its stop. */
const lineOf = ({ message }: { message: string }) => message.replace(/\.$/, '');
const liveWarning = {
  code: 'other_copy_installed',
  message: 'Live apply warning from the final envelope.',
  driver: 'winget',
  ref: 'Git.Git',
};

const previewResult = {
  installed: 2,
  alreadyPresent: 1,
  appEvents: [
    { app: 'Git.Git', action: 'To install', name: 'Git (winget)', timestamp: 1, statusKey: 'to_install' as const },
    { app: 'git.install', action: 'To install', name: 'Git (Chocolatey)', timestamp: 2, statusKey: 'to_install' as const },
    { app: 'Mozilla.Firefox', action: 'OK', name: 'Firefox', timestamp: 3, statusKey: 'present' as const },
  ],
  actions: [
    { type: 'install', id: 'git-winget', ref: 'Git.Git', status: 'to_install', message: '' },
    { type: 'install', id: 'git-choco', ref: 'git.install', status: 'to_install', message: '' },
    { type: 'install', id: 'firefox', ref: 'Mozilla.Firefox', status: 'present', message: '' },
  ],
  warnings: [previewWarning],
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

function successfulApply(overrides: Record<string, unknown> = {}) {
  return {
    installed: 2,
    alreadyPresent: 1,
    failed: 0,
    skipped: 0,
    appEvents: [],
    ...overrides,
  };
}

/** Every note, with what is behind its line. */
async function warningMessages(line: string): Promise<string[]> {
  await openPart(new RegExp(line));
  const texts = within(screen.getByRole('region', { name: 'Command warnings' })).getAllByRole('listitem').map((item) => item.textContent ?? '');
  await closeDialog();
  return texts;
}

async function renderPreview(overrides: Record<string, unknown> = {}) {
  const onPreview = vi.fn().mockResolvedValue(previewResult);
  const onApply = vi.fn().mockResolvedValue(successfulApply());
  const view = renderWithProviders(
    <SetupFlow {...baseProps} onPreview={looks(onPreview)} onApply={onApply} {...overrides} />,
  );

  await openSetup(mockProfile.name);
  await screen.findByTestId('setup-flow-apply');
  return { ...view, onPreview, onApply };
}

describe('SetupFlow command warnings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the notes of a look, and changes no app, count or tick for them', async () => {
    const { onApply } = await renderPreview();

    expect(screen.getByText(lineOf(previewWarning))).toBeVisible();
    expect(await warningMessages(lineOf(previewWarning))).toEqual([expect.stringContaining(lineOf(previewWarning))]);
    expect(counts()).toEqual(['2 ready', '1 already here']);
    await showList();
    expect(tickOf('Git (winget)')).toBeChecked();
    expect(tickOf('Git (Chocolatey)')).toBeChecked();

    await tick('Git (Chocolatey)');
    expect(screen.getByText(lineOf(previewWarning))).toBeVisible();
    expect(counts()).toEqual(['1 ready', '1 already here', '1 turned off']);

    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, {
      onlyAppIds: ['git-winget', 'firefox'], everyApp: false, manifestHash: 'the-file', selectedModules: [],
    });
  });

  it('replaces preview warnings with the live apply warning list', async () => {
    const onApply = vi.fn().mockResolvedValue(successfulApply({ warnings: [liveWarning] }));
    await renderPreview({ onApply });

    expect(screen.getByText(lineOf(previewWarning), { exact: true })).toBeInTheDocument();
    await install();

    expect(await screen.findByText(lineOf(liveWarning), { exact: true })).toBeInTheDocument();
    expect(screen.queryByText(lineOf(previewWarning), { exact: true })).not.toBeInTheDocument();
    expect(await warningMessages(lineOf(liveWarning))).toHaveLength(1);
  });

  it.each([
    ['omitted', {}],
    ['empty', { warnings: [] }],
  ])('clears preview warnings when live apply warnings are %s', async (_label, warningShape) => {
    const onApply = vi.fn().mockResolvedValue(successfulApply(warningShape));
    await renderPreview({ onApply });

    expect(screen.getByText(lineOf(previewWarning))).toBeVisible();
    await install();

    await screen.findByRole('group', { name: 'The result' });
    expect(screen.queryByText(lineOf(previewWarning), { exact: true })).not.toBeInTheDocument();
  });

  it('shows before and after the run what it leaves alone, also in a setup with files of its own', async () => {
    const leftAlone = { code: 'restore_entries_not_selected', moduleId: 'apps.demo', message: 'This run does not restore these settings of Demo. /home/user/.demo/accounts: They would replace the accounts of this computer.' };
    const ownFiles = { code: 'restore_entries_not_selected', message: 'This run does not restore 1 of the settings in the setup.' };
    const warnings = [leftAlone, ownFiles];
    const onPreview = vi.fn().mockResolvedValue({
      ...previewResult, warnings, configModuleMap: { 'Git.Git': 'apps.demo' }, restoreModulesAvailable: [{ id: 'apps.demo', displayName: 'Demo' }],
      restoreEntries: [{ type: 'copy', target: '/home/user/.demo/theme', source: './configs/demo/theme', module: 'apps.demo' }, { type: 'copy', target: '/home/user/.notes', source: './notes' }],
    });
    await renderPreview({ onPreview: looks(onPreview), onApply: vi.fn().mockResolvedValue(successfulApply({ warnings })) });

    // Neither the files of the setup nor the settings of the app have a tick.
    await bringSettings();
    await openPart(/the settings of 1 app/);
    await userEvent.click(screen.getByRole('checkbox', { name: /^Demo/ }));
    await closeDialog();
    expect(screen.getByRole('switch', { name: 'Write the files of the setup' })).not.toBeChecked();
    expect(screen.getByText(leftAlone.message)).toBeVisible();
    expect(screen.queryByText(/does not restore 1 of the settings/)).toBeNull();
    await install();
    await screen.findByRole('group', { name: 'The result' });
    expect(screen.getByText(leftAlone.message)).toBeVisible();
    expect(screen.queryByText(/does not restore 1 of the settings/)).toBeNull();
  });

  it('clears the current warning list when the parent resets the flow', async () => {
    const { rerender } = await renderPreview({ resetKey: 0 });

    expect(screen.getByText(lineOf(previewWarning))).toBeVisible();
    rerender(<SetupFlow {...baseProps} onPreview={vi.fn()} onApply={vi.fn()} resetKey={1} />);

    await waitFor(() => {
      expect(screen.queryByText(lineOf(previewWarning))).not.toBeInTheDocument();
    });
    expect(screen.getByTestId(`profile-card-${mockProfile.name}`)).toBeInTheDocument();
  });

  it('clears preview A while preview B is still pending', async () => {
    const previewBWarning = {
      code: 'other_copy_installed',
      message: 'Warning from preview B.',
    };
    const previewB = {
      ...previewResult,
      warnings: [previewBWarning],
    };
    let resolvePreviewB!: (result: typeof previewB) => void;
    const pendingPreviewB = new Promise<typeof previewB>((resolve) => {
      resolvePreviewB = resolve;
    });
    const onPreview = vi.fn()
      .mockResolvedValueOnce(previewResult)
      .mockReturnValueOnce(pendingPreviewB);
    renderWithProviders(
      <SetupFlow
        {...baseProps}
        onPreview={looks(onPreview)}
        onApply={vi.fn().mockResolvedValue(successfulApply())}
      />,
    );

    await openSetup(mockProfile.name);
    await screen.findByText(lineOf(previewWarning), { exact: true });
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await openSetup(mockProfile.name);

    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('heading', { name: 'Looking at this computer' })).toBeVisible();
    expect(screen.queryByText(lineOf(previewWarning), { exact: true })).not.toBeInTheDocument();

    resolvePreviewB(previewB);
    expect(await screen.findByText(lineOf(previewBWarning), { exact: true })).toBeInTheDocument();
  });

  it('does not change partial-failure status, counts, item copy, or controls', async () => {
    const partialWarning = {
      code: 'other_copy_installed',
      message: 'One package failed; this advisory is not the failure state.',
    };
    const onApply = vi.fn().mockResolvedValue(successfulApply({
      installed: 1,
      alreadyPresent: 1,
      failed: 1,
      appEvents: [
        { app: 'git.install', action: 'Failed', name: 'Git (Chocolatey)', timestamp: 4, statusKey: 'failed' },
      ],
      actions: previewResult.actions.map((row, index) => ({ ...row, status: ['installed', 'failed', 'present'][index] })),
      warnings: [partialWarning],
    }));
    await renderPreview({ onApply });

    await install();

    expect(await screen.findByText('1 didn’t install', { selector: 'p' })).toBeVisible();
    expect(counts()).toEqual(['1 installed', '1 already here', '1 didn’t install']);
    expect(screen.getByRole('region', { name: 'Left for you' })).toHaveTextContent('Git (Chocolatey)');
    expect(screen.getByText(lineOf(partialWarning), { exact: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
