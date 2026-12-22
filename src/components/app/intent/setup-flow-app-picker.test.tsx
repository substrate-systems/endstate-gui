/**
 * SetupFlow — per-app picker (apply --only).
 *
 * The picker is capability-gated on the engine advertising `apply --only`
 * (`applyOnlySupported` prop). Selection is presentation-only: the component
 * re-slices engine-reported counts and passes manifest app ids up via
 * `onApply(profile, { onlyAppIds })` ONLY for a strict subset. All-selected
 * omits the field so the invocation is identical to a picker-less run.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithProviders, screen, waitFor, within } from '../../../test/test-utils';
import userEvent from '@testing-library/user-event';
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

/**
 * Preview result shaped like the real dry-run: streamed appEvents keyed by
 * winget ref, envelope actions carrying the manifest app `id` (what --only
 * matches on) plus the ref. git-git/7zip-7zip to install, firefox present.
 */
function makePreviewWithActions() {
  return {
    installed: 2,
    alreadyPresent: 1,
    appEvents: [
      { app: 'Git.Git', action: 'To install', name: 'Git', timestamp: 1 },
      { app: '7zip.7zip', action: 'To install', name: '7-Zip', timestamp: 2 },
      { app: 'Mozilla.Firefox', action: 'OK', name: 'Firefox', timestamp: 3 },
    ],
    actions: [
      { type: 'install', id: 'git-git', ref: 'Git.Git', status: 'to_install', message: '' },
      { type: 'install', id: '7zip-7zip', ref: '7zip.7zip', status: 'to_install', message: '' },
      { type: 'install', id: 'firefox', ref: 'Mozilla.Firefox', status: 'present', message: '' },
    ],
  };
}

async function renderToPreviewDone(props: Record<string, unknown>) {
  renderWithProviders(<SetupFlow {...baseProps} {...props} />);
  const profileButton = screen.getByText('test-profile');
  await userEvent.click(profileButton);
  await waitFor(() => {
    expect(screen.getByTestId('setup-flow-apply')).toBeInTheDocument();
  });
}

describe('SetupFlow — per-app picker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('capability gating', () => {
    it('renders no picker without applyOnlySupported (dark by default)', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      await renderToPreviewDone({ onPreview });

      expect(screen.queryByTestId('app-picker-header')).not.toBeInTheDocument();
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });

    it('omits picker options from onApply when dark', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      const onApply = vi.fn().mockResolvedValue({
        installed: 2, alreadyPresent: 1, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply });

      await userEvent.click(screen.getByTestId('setup-flow-apply'));

      expect(onApply).toHaveBeenCalledWith(mockProfile, undefined);
    });

    it('renders no picker when capability is on but preview carries no actions', async () => {
      const preview = makePreviewWithActions();
      const onPreview = vi.fn().mockResolvedValue({ ...preview, actions: undefined });
      await renderToPreviewDone({ onPreview, applyOnlySupported: true });

      expect(screen.queryByTestId('app-picker-header')).not.toBeInTheDocument();
    });
  });

  describe('selection defaults and affordances', () => {
    it('defaults to all apps checked with an N of M header', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      await renderToPreviewDone({ onPreview, applyOnlySupported: true });

      expect(screen.getByTestId('app-picker-count')).toHaveTextContent('3 of 3 selected');
      expect(screen.getByTestId('app-picker-checkbox-git-git')).toBeChecked();
      expect(screen.getByTestId('app-picker-checkbox-7zip-7zip')).toBeChecked();
      expect(screen.getByTestId('app-picker-checkbox-firefox')).toBeChecked();
    });

    it('select none unchecks everything and disables Apply', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      await renderToPreviewDone({ onPreview, applyOnlySupported: true });

      await userEvent.click(screen.getByTestId('app-picker-select-none'));

      expect(screen.getByTestId('app-picker-count')).toHaveTextContent('0 of 3 selected');
      expect(screen.getByTestId('app-picker-checkbox-git-git')).not.toBeChecked();
      expect(screen.getByTestId('setup-flow-apply')).toBeDisabled();
    });

    it('select all restores the full selection and re-enables Apply', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      const onApply = vi.fn().mockResolvedValue({
        installed: 2, alreadyPresent: 1, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply, applyOnlySupported: true });

      await userEvent.click(screen.getByTestId('app-picker-select-none'));
      await userEvent.click(screen.getByTestId('app-picker-select-all'));

      expect(screen.getByTestId('app-picker-count')).toHaveTextContent('3 of 3 selected');
      const applyButton = screen.getByTestId('setup-flow-apply');
      expect(applyButton).toBeEnabled();

      // Full selection → identical to today: no onlyAppIds field at all.
      await userEvent.click(applyButton);
      expect(onApply).toHaveBeenCalledWith(mockProfile, undefined);
    });

    it('updates the summary counts client-side as apps are unchecked', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      await renderToPreviewDone({ onPreview, applyOnlySupported: true });

      expect(screen.getByRole('button', { name: '2 to install' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '1 present' })).toBeInTheDocument();

      await userEvent.click(screen.getByTestId('app-picker-checkbox-git-git'));

      expect(screen.getByRole('button', { name: '1 to install' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '1 present' })).toBeInTheDocument();
      expect(screen.getByTestId('app-picker-count')).toHaveTextContent('2 of 3 selected');
    });
  });

  describe('subset arg construction', () => {
    it('passes the exact manifest app ids when a strict subset is selected', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      const onApply = vi.fn().mockResolvedValue({
        installed: 1, alreadyPresent: 1, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply, applyOnlySupported: true });

      await userEvent.click(screen.getByTestId('app-picker-checkbox-7zip-7zip'));
      await userEvent.click(screen.getByTestId('setup-flow-apply'));

      expect(onApply).toHaveBeenCalledWith(mockProfile, {
        onlyAppIds: ['git-git', 'firefox'],
      });
    });

    it('always includes manual/config-only app ids in a subset (no checkbox for them)', async () => {
      const base = makePreviewWithActions();
      const preview = {
        ...base,
        alreadyPresent: 2,
        appEvents: [
          ...base.appEvents,
          { app: 'lightroom', action: 'OK', name: 'Lightroom Classic', timestamp: 4, driver: 'manual' },
        ],
        actions: [
          ...base.actions,
          { type: 'install', id: 'lightroom', ref: null, status: 'present', message: '' },
        ],
        restoreModulesAvailable: [{ id: 'apps.lightroom', displayName: 'Lightroom Classic' }],
        synthesizedAppIds: ['lightroom'],
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onApply = vi.fn().mockResolvedValue({
        installed: 1, alreadyPresent: 2, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply, applyOnlySupported: true });

      // Manual apps are governed by the restore-intent controls — no checkbox.
      expect(screen.queryByTestId('app-picker-checkbox-lightroom')).not.toBeInTheDocument();
      expect(screen.getByTestId('app-picker-count')).toHaveTextContent('3 of 3 selected');

      await userEvent.click(screen.getByTestId('app-picker-checkbox-git-git'));
      await userEvent.click(screen.getByTestId('setup-flow-apply'));

      expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({
        onlyAppIds: ['7zip-7zip', 'firefox', 'lightroom'],
      }));
    });

    it('makes user-authored manual apps selectable and includes them in picker counts', async () => {
      const base = makePreviewWithActions();
      const preview = {
        ...base,
        alreadyPresent: 2,
        appEvents: [
          ...base.appEvents,
          { app: 'lightroom', action: 'OK', statusKey: 'present' as const, name: 'Lightroom Classic', timestamp: 4, driver: 'manual' },
        ],
        actions: [
          ...base.actions,
          { type: 'install', id: 'lightroom', ref: null, status: 'present', message: '' },
        ],
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onApply = vi.fn().mockResolvedValue({
        installed: 1, alreadyPresent: 2, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply, applyOnlySupported: true });

      expect(screen.getByTestId('app-picker-count')).toHaveTextContent('4 of 4 selected');
      expect(screen.getByTestId('app-picker-checkbox-lightroom')).toBeChecked();

      await userEvent.click(screen.getByTestId('app-picker-checkbox-lightroom'));
      await userEvent.click(screen.getByTestId('setup-flow-apply'));

      expect(onApply).toHaveBeenCalledWith(mockProfile, {
        onlyAppIds: ['git-git', '7zip-7zip', 'firefox'],
      });
    });

    it('composes onlyAppIds with the restore-intent options', async () => {
      const preview = {
        ...makePreviewWithActions(),
        restoreModulesAvailable: [{ id: 'git', displayName: 'Git' }],
        configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onApply = vi.fn().mockResolvedValue({
        installed: 2, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply, applyOnlySupported: true });

      const appsAndSettingsRadio = screen.getByRole('radio', { name: /settings/i });
      await userEvent.click(appsAndSettingsRadio);
      expect(await screen.findByRole('checkbox', { name: /^Git$/ })).toBeChecked();

      await userEvent.click(screen.getByTestId('app-picker-checkbox-firefox'));
      await userEvent.click(screen.getByTestId('setup-flow-apply'));

      // objectContaining: the apply options also carry the engine display-name
      // context threaded from the preview envelope (restoreModulesAvailable /
      // configModuleMap); this test asserts the restore-intent + subset args.
      expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({
        restoreIntent: 'apps-and-settings',
        selectedModules: ['git'],
        onlyAppIds: ['git-git', '7zip-7zip'],
      }));
    });

    it('does not turn a zero-app selection into an unfiltered settings apply', async () => {
      const preview = {
        ...makePreviewWithActions(),
        restoreModulesAvailable: [{ id: 'git', displayName: 'Git' }],
        configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      await renderToPreviewDone({ onPreview, applyOnlySupported: true });

      await userEvent.click(screen.getByRole('radio', { name: /settings/i }));
      expect(await screen.findByRole('checkbox', { name: /^Git$/ })).toBeChecked();
      await userEvent.click(screen.getByTestId('app-picker-select-none'));

      expect(screen.getByTestId('setup-flow-apply')).toBeDisabled();
    });
  });

  describe('PRESENT apps stay selectable', () => {
    it('lets the user uncheck an already-present app, excluding it from the subset', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      const onApply = vi.fn().mockResolvedValue({
        installed: 2, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply, applyOnlySupported: true });

      const firefoxCheckbox = screen.getByTestId('app-picker-checkbox-firefox');
      expect(firefoxCheckbox).toBeEnabled();
      await userEvent.click(firefoxCheckbox);

      expect(screen.getByRole('button', { name: '2 to install' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /present$/ })).not.toBeInTheDocument();

      await userEvent.click(screen.getByTestId('setup-flow-apply'));
      expect(onApply).toHaveBeenCalledWith(mockProfile, {
        onlyAppIds: ['git-git', '7zip-7zip'],
      });
    });
  });

  describe('boundary guards', () => {
    it('falls back to a full apply when an installable action lacks a manifest id', async () => {
      const base = makePreviewWithActions();
      const preview = {
        ...base,
        appEvents: [...base.appEvents, { app: 'Notepad++.Notepad++', action: 'To install', name: 'Notepad++', timestamp: 4 }],
        actions: [
          ...base.actions,
          { type: 'install', id: null, ref: 'Notepad++.Notepad++', status: 'to_install', message: '' },
        ],
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onApply = vi.fn().mockResolvedValue({
        installed: 3, alreadyPresent: 1, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply, applyOnlySupported: true });

      await userEvent.click(screen.getByTestId('app-picker-checkbox-git-git')); // strict subset
      await userEvent.click(screen.getByTestId('setup-flow-apply'));

      await waitFor(() => expect(onApply).toHaveBeenCalled());
      // Subset mode is deactivated: the unmappable app would be silently
      // skipped by a subset run, so no onlyAppIds may be sent.
      expect(onApply).toHaveBeenCalledWith(mockProfile, undefined);
    });

    it('renders no picker and keeps Apply enabled when no installable rows exist', async () => {
      const preview = {
        installed: 1,
        alreadyPresent: 0,
        appEvents: [{ app: 'lightroom', action: 'To install', statusKey: 'to_install' as const, name: 'Lightroom Classic', timestamp: 1, driver: 'manual' }],
        actions: [{ type: 'install', id: 'lightroom', ref: null, status: 'to_install', message: '' }],
        restoreModulesAvailable: [{ id: 'apps.lightroom', displayName: 'Lightroom Classic' }],
        synthesizedAppIds: ['lightroom'],
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      await renderToPreviewDone({ onPreview, applyOnlySupported: true });

      expect(screen.queryByTestId('app-picker-header')).not.toBeInTheDocument();
      expect(screen.getByTestId('setup-flow-apply')).toBeEnabled();
    });
  });
});

/**
 * A profile saved on another system: the plan installs some apps and skips others. A tick on a
 * skipped app would promise an install that never happens, so the picker leaves those apps out.
 */
describe('SetupFlow — apps the plan skips', () => {
  const genericNote = 'Not installed. Endstate does not install this program on this system, but you can choose a counterpart instead: name one of the suggestions in your choices file, or leave it out.';
  const names: Record<string, string | undefined> = {
    'amber-editor': 'Amber Editor', 'birch-notes': 'Birch Notes', 'cobalt-browser': 'Cobalt Browser', 'dune-driver': undefined, 'ember-viewer': 'Ember Viewer',
  };

  /** The dry run for these choices: Cobalt Browser installs once a counterpart is chosen for it. */
  function plan(chosen: boolean) {
    const mapping = (source: string, rest: object) => ({ sourceId: `winget:${source}`, moduleId: '', ...rest });
    const suggestions = [{ id: 'open-browser', name: 'Open Browser', note: 'Sign in again.' }];
    const actions = [
      { id: 'amber-editor', ref: 'org.example.Amber', status: 'to_install', mapping: mapping('Example.Amber', { class: 'exact' }) },
      { id: 'birch-notes', ref: 'org.example.Birch', status: 'present', mapping: mapping('Example.Birch', { class: 'exact' }) },
      chosen
        ? { id: 'cobalt-browser', ref: 'org.example.Open', status: 'to_install', mapping: mapping('Example.Cobalt', { class: 'lossy', alternative: 'open-browser', suggestions }) }
        : { id: 'cobalt-browser', ref: null, status: 'skipped', reason: 'unsupported_on_linux', message: `No linux install in the catalogue: ${genericNote}`, mapping: mapping('Example.Cobalt', { class: 'unsupported', reason: 'unsupported_on_linux', note: genericNote, suggestions }) },
      { id: 'dune-driver', ref: null, status: 'skipped', reason: 'unsupported_on_linux', mapping: mapping('Example.Dune', { class: 'unsupported', reason: 'unsupported_on_linux', note: 'Stays on Windows. It is a driver for hardware that Linux already supports.' }) },
      { id: 'ember-viewer', ref: 'org.example.Birch', status: 'skipped', reason: 'duplicate_package', mapping: mapping('Example.Ember', { class: 'exact', reason: 'duplicate_package', note: 'same package as birch-notes' }) },
      // A package from the source system's own list: the profile holds no app for it.
      { id: 'apt:example-tool', ref: null, name: 'apt:example-tool', status: 'skipped', reason: 'unsupported_on_linux', mapping: { sourceId: 'apt:example-tool', moduleId: '', class: 'unsupported', reason: 'unsupported_on_linux' } },
    ].map((action) => ({ type: 'install', name: names[action.id], ...action }));
    return {
      installed: chosen ? 2 : 1,
      alreadyPresent: 1,
      // The engine keys a row by its package ref when the plan acts on it, else by the app id.
      appEvents: actions.map((action, i) => ({
        app: action.status === 'skipped' ? action.id : action.ref!,
        action: action.status,
        statusKey: action.status as 'skipped' | 'present' | 'to_install',
        name: action.name,
        timestamp: i,
      })),
      actions,
      authoredAppIds: Object.keys(names),
      destinationChoices: chosen ? { 'winget:Example.Cobalt': { alternative: 'open-browser' } } : {},
    };
  }

  const applied = () => vi.fn().mockResolvedValue({ installed: 1, alreadyPresent: 1, failed: 0, skipped: 4, appEvents: [] });
  const list = () => screen.getByText(/^\d+ of \d+ selected$/).closest('[data-testid="app-picker-header"]')!.parentElement!;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('gives a skipped app no tick and counts only the apps a tick affects', async () => {
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(plan(false)), applyOnlySupported: true });

    expect(screen.getByTestId('app-picker-count')).toHaveTextContent('2 of 2 selected');
    expect(screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual(['Include Amber Editor', 'Include Birch Notes']);

    await userEvent.click(screen.getByTestId('app-picker-select-none'));
    expect(screen.getByTestId('app-picker-count')).toHaveTextContent('0 of 2 selected');
    await userEvent.click(screen.getByTestId('app-picker-select-all'));
    expect(screen.getByTestId('app-picker-count')).toHaveTextContent('2 of 2 selected');
  });

  it('applies the whole profile while every tick is on', async () => {
    const onApply = applied();
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(plan(false)), onApply, applyOnlySupported: true });

    await userEvent.click(screen.getByTestId('setup-flow-apply'));
    expect(onApply).toHaveBeenCalledWith(mockProfile, undefined);
  });

  it('keeps the skipped apps of the profile in a subset run, without a package the profile holds no app for', async () => {
    const onApply = applied();
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(plan(false)), onApply, applyOnlySupported: true });

    await userEvent.click(screen.getByTestId('app-picker-checkbox-birch-notes'));
    await userEvent.click(screen.getByTestId('setup-flow-apply'));
    expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['amber-editor', 'cobalt-browser', 'dune-driver', 'ember-viewer'] });
  });

  it('ticks a skipped app once a choice makes it installable, and leaves the other ticks as they were', async () => {
    const onPreview = vi.fn().mockResolvedValueOnce(plan(false)).mockResolvedValueOnce(plan(true));
    const onApply = applied();
    await renderToPreviewDone({ onPreview, onApply, applyOnlySupported: true });
    await userEvent.click(screen.getByTestId('app-picker-checkbox-amber-editor'));

    await userEvent.click(screen.getByRole('combobox', { name: 'Destination choice for Cobalt Browser' }));
    await userEvent.click(await screen.findByRole('option', { name: /Open Browser/ }));

    expect(await screen.findByTestId('app-picker-checkbox-cobalt-browser')).toBeChecked();
    expect(screen.getByTestId('app-picker-checkbox-amber-editor')).not.toBeChecked();
    expect(screen.getByTestId('app-picker-count')).toHaveTextContent('2 of 3 selected');
    await userEvent.click(screen.getByTestId('setup-flow-apply'));
    expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({ onlyAppIds: ['birch-notes', 'cobalt-browser', 'dune-driver', 'ember-viewer'] }));
  });

  it('shows why each app is skipped, in words that fit the screen', async () => {
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(plan(false)), applyOnlySupported: true });

    const rows = within(list() as HTMLElement);
    expect(rows.getByText('Not installed. Endstate does not install this program on this system, but you can choose a counterpart instead.')).toBeInTheDocument();
    expect(rows.getByText('Stays on Windows. It is a driver for hardware that Linux already supports.')).toBeInTheDocument();
    expect(rows.getByText('Another app in this setup uses the same package.')).toBeInTheDocument();
    expect(rows.getByText('same package as “Birch Notes”')).toBeInTheDocument();
    expect(rows.getByText('This package is unavailable on Linux.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/choices file/i);
  });

  it('gives a program one name in both lists, and its id when the engine sends no name', async () => {
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(plan(false)), applyOnlySupported: true });

    const matches = within(screen.getByRole('region', { name: 'Destination matches' }));
    const rows = within(list() as HTMLElement);
    for (const name of ['Amber Editor', 'Birch Notes', 'Cobalt Browser', 'dune-driver', 'Ember Viewer', 'example-tool']) {
      expect(matches.getByText(name)).toBeInTheDocument();
      expect(rows.getByText(name)).toBeInTheDocument();
    }
    expect(document.body).not.toHaveTextContent('winget:');
  });
});

/**
 * The "N apps" chip clears the filters, so it counts every app row the cleared
 * list shows: a manual app the engine skipped is an app row too.
 */
describe('SetupFlow — preview "N apps" chip', () => {
  function makePreviewWithManualApp() {
    return {
      installed: 1,
      alreadyPresent: 1,
      appEvents: [
        { app: 'Git.Git', action: 'To install', statusKey: 'to_install' as const, name: 'Git', timestamp: 1 },
        { app: 'Mozilla.Firefox', action: 'OK', statusKey: 'present' as const, name: 'Firefox', timestamp: 2 },
        { app: 'lightroom', action: 'Skipped', statusKey: 'skipped' as const, reason: 'manual_required', name: 'Lightroom Classic', timestamp: 3, driver: 'manual' },
      ],
      actions: [
        { type: 'install', id: 'git-git', ref: 'Git.Git', status: 'to_install', message: '' },
        { type: 'install', id: 'firefox', ref: 'Mozilla.Firefox', status: 'present', message: '' },
        { type: 'install', id: 'lightroom', status: 'skipped', reason: 'manual_required', message: '' },
      ],
    };
  }

  const appRowLabels = () => screen.getAllByText(/^(TO INSTALL|PRESENT|SKIPPED)$/);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('counts a skipped manual app, the same rows its click shows', async () => {
    const onPreview = vi.fn().mockResolvedValue(makePreviewWithManualApp());
    await renderToPreviewDone({ onPreview });

    await userEvent.click(screen.getByRole('button', { name: '1 to install' }));
    expect(appRowLabels()).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: '3 apps' }));
    expect(appRowLabels()).toHaveLength(3);
    expect(screen.getByText('Lightroom Classic')).toBeInTheDocument();
  });

  it('counts a skipped manual app with the per-app picker on, and gives it no tick', async () => {
    const onPreview = vi.fn().mockResolvedValue(makePreviewWithManualApp());
    await renderToPreviewDone({ onPreview, applyOnlySupported: true });

    expect(screen.getByRole('button', { name: '3 apps' })).toBeInTheDocument();
    expect(appRowLabels()).toHaveLength(3);

    expect(screen.queryByTestId('app-picker-checkbox-lightroom')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('app-picker-checkbox-git-git'));
    expect(screen.getByRole('button', { name: '2 apps' })).toBeInTheDocument();
  });
});
