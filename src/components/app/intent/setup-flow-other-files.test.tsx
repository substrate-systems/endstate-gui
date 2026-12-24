import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, within } from '../../../test/test-utils';
import type { ApplyRestoreOptions, RestoreEntryRow } from '../../../types';
import { SetupFlow } from './setup-flow';

const profile = {
  name: 'older-save', path: 'C:\\profiles\\older-save.zip', displayName: 'older-save', extension: '.zip' as const, isBundle: true,
};
const confirmed: RestoreEntryRow = { type: 'copy', target: 'C:\\Demo\\layout.xml', source: './configs/demo/layout.xml', module: 'apps.demo', selected: true };
const claimed: RestoreEntryRow = { type: 'copy', target: 'C:\\Demo\\sites.xml', source: './configs/demo/sites.xml', claimedModule: 'apps.demo', selected: true };
const own: RestoreEntryRow = { type: 'copy', target: 'C:\\Notes\\note.txt', source: './own/note.txt', selected: true };

const preview = (restoreEntries?: RestoreEntryRow[]) => ({
  installed: 1,
  alreadyPresent: 0,
  appEvents: [{ app: 'Vendor.Demo', action: 'To install', name: 'Demo Editor', timestamp: 1 }],
  restoreModulesAvailable: [
    { id: 'apps.demo', displayName: 'Demo Editor', entryCount: 2 },
    { id: 'apps.other', displayName: 'Other', entryCount: 1 },
  ],
  ...(restoreEntries ? { restoreEntries } : {}),
});

const applied = {
  success: true, outcome: 'complete' as const, dryRun: false, installed: 1, alreadyPresent: 0, skipped: 0, failed: 0, appEvents: [],
};

const props = {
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
  onPreview: vi.fn(),
  onApply: vi.fn(),
  manifestEntriesWord: '_manifest',
};

const groupName = 'Other files in this setup';
const box = () => screen.getByRole('checkbox', { name: 'Restore these too' });

async function openSettings() {
  await userEvent.click(screen.getByText('older-save'));
  await userEvent.click(await screen.findByRole('radio', { name: /restore settings/i }));
  await screen.findByTestId('config-module-selector');
}
const apply = () => userEvent.click(screen.getByRole('button', { name: 'Apply changes' }));
const sent = () => props.onApply.mock.calls[0][1] as ApplyRestoreOptions;

describe('SetupFlow — files that belong to no app settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    props.onPreview.mockResolvedValue(preview([confirmed, claimed, own]));
    props.onApply.mockResolvedValue(applied);
  });

  it('lists every place, without a tick', async () => {
    renderWithProviders(<SetupFlow {...props} />);
    await openSettings();

    const group = screen.getByRole('group', { name: groupName });
    expect(within(group).getByText('C:\\Demo\\sites.xml')).toBeInTheDocument();
    expect(within(group).getByText('C:\\Notes\\note.txt')).toBeInTheDocument();
    expect(within(group).queryByText('C:\\Demo\\layout.xml')).toBeNull();
    expect(box()).not.toBeChecked();
  });

  it('leaves them out when the box is not ticked, and says so beside a ticked app', async () => {
    renderWithProviders(<SetupFlow {...props} />);
    await openSettings();
    const group = screen.getByRole('group', { name: groupName });
    expect(within(group).queryByText(/stay out/)).toBeNull();

    await userEvent.click(screen.getByRole('checkbox', { name: /Demo Editor/ }));
    expect(within(group).getByText('Without this tick, files that this setup lists under Demo Editor stay out.')).toBeInTheDocument();
    await apply();

    expect(sent().selectedModules).toEqual(['apps.demo']);
    expect(sent()).not.toHaveProperty('manifestEntries');
  });

  it('sends the word of the engine when the box is ticked', async () => {
    renderWithProviders(<SetupFlow {...props} manifestEntriesWord="_words" />);
    await openSettings();
    await userEvent.click(screen.getByRole('checkbox', { name: /Demo Editor/ }));
    await userEvent.click(box());
    expect(screen.queryByText(/stay out/)).toBeNull();
    await apply();

    expect(sent()).toMatchObject({ restoreIntent: 'apps-and-settings', selectedModules: ['apps.demo'], manifestEntries: '_words' });
  });

  it('offers no settings under a text that is no module id', async () => {
    const texts = ['_manifest', ' _manifest', 'apps.demo,_manifest'];
    props.onPreview.mockResolvedValue({
      ...preview([confirmed, claimed, own]),
      restoreModulesAvailable: [
        { id: 'apps.demo', displayName: 'Demo Editor', entryCount: 2 },
        ...texts.map((id, index) => ({ id, displayName: `Wrong ${index}`, entryCount: 1 })),
      ],
      settings: texts.map((moduleId, index) => ({ id: `wrong-${index}`, class: 'preference', appId: 'demo', moduleId, status: 'planned' })),
    });
    renderWithProviders(<SetupFlow {...props} />);
    await openSettings();
    expect(screen.queryByText(/Wrong \d/)).toBeNull();

    for (const checkbox of within(screen.getByTestId('config-module-selector')).getAllByRole('checkbox')) {
      if (checkbox.getAttribute('aria-checked') !== 'true') await userEvent.click(checkbox);
    }
    expect(box()).not.toBeChecked();
    await apply();

    expect(sent().selectedModules).toEqual(['apps.demo']);
    expect(sent()).not.toHaveProperty('manifestEntries');
  });

  it('can restore these files alone, also when no app is to be installed', async () => {
    props.onPreview.mockResolvedValue({ ...preview([claimed]), installed: 0, alreadyPresent: 1 });
    renderWithProviders(<SetupFlow {...props} />);
    await openSettings();
    expect(screen.getByTestId('no-settings-selected-notice')).toBeInTheDocument();
    await userEvent.click(box());
    expect(screen.queryByTestId('no-settings-selected-notice')).toBeNull();
    await apply();

    expect(sent()).toMatchObject({ selectedModules: [], manifestEntries: '_manifest' });
  });

  it('forgets the tick when the person goes back to apps only', async () => {
    renderWithProviders(<SetupFlow {...props} />);
    await openSettings();
    await userEvent.click(box());
    await userEvent.click(screen.getByRole('radio', { name: 'Install apps only' }));
    await userEvent.click(await screen.findByRole('radio', { name: /restore settings/i }));
    await screen.findByRole('group', { name: groupName });
    expect(box()).not.toBeChecked();
  });

  it.each([
    ['every file belongs to an app', { word: '_manifest', rows: [confirmed] }],
    ['the engine gives no list', { word: '_manifest', rows: undefined }],
    ['the engine has no such choice', { word: undefined, rows: [claimed] }],
  ])('shows no box when %s', async (_case, { word, rows }) => {
    props.onPreview.mockResolvedValue(preview(rows));
    renderWithProviders(<SetupFlow {...props} manifestEntriesWord={word} />);
    await openSettings();
    expect(screen.queryByRole('group', { name: groupName })).toBeNull();
  });

  // The check would open every place that the setup names, also one on another computer, and find nothing more.
  it('does not send these files to the check after the run', async () => {
    const onVerifyRun = vi.fn().mockResolvedValue({ success: true, envelope: { success: true, data: { summary: { total: 0, pass: 0, fail: 0 }, results: [] } } });
    props.onApply.mockResolvedValue({ ...applied, stateRunId: 'run-1' });
    renderWithProviders(<SetupFlow {...props} onVerifyRun={onVerifyRun} />);
    await openSettings();
    await userEvent.click(box());
    await apply();
    await userEvent.click(await screen.findByRole('button', { name: /^Verify/ }));
    expect(onVerifyRun.mock.calls[0][3]).toEqual([]);
  });

  describe('with an app that the person leaves out', () => {
    const leftOut = 'You leave out an app. The tick also covers files that this setup lists under it. If any of them stay out, the result names them.';
    const stayed = 'These stay out, although the box was ticked, because you left out an app. To restore them, set up again with all apps.';

    async function applyWithoutDemo(selected: boolean) {
      props.onPreview.mockResolvedValue({
        ...preview([claimed, own]),
        installed: 2,
        actions: [
          { id: 'demo', ref: 'Vendor.Demo', driver: 'winget', name: 'Demo Editor', status: 'to_install' },
          { id: 'other', ref: 'Vendor.Other', driver: 'winget', name: 'Other', status: 'to_install' },
        ],
        appEvents: [
          { app: 'Vendor.Demo', action: 'To install', name: 'Demo Editor', timestamp: 1 },
          { app: 'Vendor.Other', action: 'To install', name: 'Other', timestamp: 1 },
        ],
      });
      props.onApply.mockResolvedValue({ ...applied, restoreEntries: [{ ...claimed, selected }, own] });
      renderWithProviders(<SetupFlow {...props} applyOnlySupported />);
      await openSettings();
      expect(screen.queryByText(leftOut)).toBeNull();
      await userEvent.click(screen.getByRole('checkbox', { name: /Include Demo Editor/ }));
      expect(screen.getByText(leftOut)).toBeInTheDocument();
      await userEvent.click(box());
      expect(screen.getByText(leftOut)).toBeInTheDocument();
      await apply();
      await screen.findByText('Setup complete');
    }

    it('names its files when the engine left them out', async () => {
      await applyWithoutDemo(false);
      expect(screen.getByText(stayed)).toBeInTheDocument();
      expect(screen.getByText('C:\\Demo\\sites.xml')).toBeInTheDocument();
      expect(screen.queryByText('C:\\Notes\\note.txt')).toBeNull();
    });

    it('says nothing when the engine brought them', async () => {
      await applyWithoutDemo(true);
      expect(screen.queryByText(stayed)).toBeNull();
    });
  });

  it('says in plain words afterwards which files stayed behind', async () => {
    props.onApply.mockResolvedValue({
      ...applied,
      restoreEntries: [confirmed, { ...claimed, selected: false }],
      warnings: [{
        code: 'restore_entries_not_selected',
        message: '--restore-filter leaves out restore entries that belong to no module of the catalogue: 1. They name apps.demo. Add _manifest to the filter to restore them as well.',
      }],
    });
    renderWithProviders(<SetupFlow {...props} />);
    await openSettings();
    await userEvent.click(screen.getByRole('checkbox', { name: /Demo Editor/ }));
    await apply();

    const warnings = await screen.findByRole('region', { name: 'Command warnings' });
    expect(within(warnings).getByText(/^Some files of this setup were not restored \(Demo Editor\)/)).toBeInTheDocument();
    expect(warnings).not.toHaveTextContent('_manifest');
  });
});
