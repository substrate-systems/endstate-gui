/**
 * SetupFlow — the box of each app. A run gets the ids of the ticked boxes, and `everyApp` says that all are ticked.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderWithProviders, screen, waitFor, within } from '../../../test/test-utils';
import { counts, factsOf, install, openSetup, rowOf, settingsSwitch, showList, startButton, tick, tickOf } from '../../../test/setup-flow';
import { looks } from '../../../test/fake-look';
import type { ApplyAction, ProfileInspectionApp } from '../../../types';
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

const needsOtherIds = /^Endstate cannot leave out apps of this setup, because /;

async function renderToPreviewDone({ onPreview, ...props }: Record<string, unknown>) {
  renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(onPreview as Parameters<typeof looks>[0])} {...props} />);
  await openSetup('test-profile');
  await screen.findByText('The setup is ready to look at');
  await showList();
}

describe('SetupFlow — per-app picker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('names the replacement and what it leaves out before and after the install', async () => {
    const loss = 'Macros that use `record` stay behind.';
    const replacement: ApplyAction = {
      id: 'editor', name: 'Kate', ref: 'org.kde.kate', driver: 'flatpak', status: 'to_install',
      mapping: {
        class: 'lossy', outcome: 'stand_in', sourceId: 'winget:Notepad++.Notepad++', alternative: 'kate',
        suggestions: [{ id: 'kate', name: 'Kate', note: 'Text editor', facts: { lose: loss } }],
      },
    };
    const partial: ApplyAction = {
      id: 'paint', name: 'Paint', ref: 'org.example.Paint', driver: 'flatpak', status: 'to_install',
      mapping: { class: 'lossy', outcome: 'partial', facts: { lose: 'Some brushes are unavailable.' } },
    };
    const savedApps: ProfileInspectionApp[] = [
      { id: 'app:editor:1', manifestAppId: 'editor', displayName: 'Notepad++', packageRefs: ['Notepad++.Notepad++'], hasSettings: false },
    ];
    await renderToPreviewDone({
      onPreview: vi.fn().mockResolvedValue({ actions: [replacement, partial], savedApps }),
      onApply: vi.fn().mockResolvedValue({
        success: true, installed: 1, alreadyPresent: 0, failed: 1, skipped: 0, appEvents: [],
        actions: [{ ...replacement, status: 'installed' }, { ...partial, status: 'failed', reason: 'install_failed' }],
      }),
    });
    expect(screen.getByRole('heading', { level: 1, name: '2 apps are ready to install' })).toBeVisible();
    expect(screen.getByText('1 replacement · 2 come without something the original had')).toBeVisible();
    expect(within(rowOf('Kate')).getByText('in place of “Notepad++”')).toBeVisible();
    expect(within(rowOf('Paint')).getByText('would come without something the original had')).toBeVisible();

    await install();
    expect(await screen.findByText('1 replacement · 1 came without something the original had')).toBeVisible();
    await showList();
    const kate = screen.getByRole('button', { name: /^Kate, .*in place of “Notepad\+\+”, came without something the original had$/ });
    expect(within(rowOf('Kate')).getByText('came without something the original had')).toBeVisible();
    expect(within(rowOf('Paint')).queryByText(/without something the original had/)).toBeNull();
    act(() => kate.focus());
    await userEvent.keyboard('{Enter}');
    const card = within(screen.getByRole('dialog'));
    expect(card.getByText('record').tagName).toBe('CODE');
    expect(card.queryByText(loss)).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(kate).toHaveFocus();
  });

  describe('selection defaults and affordances', () => {
    it('has every app that comes ticked, and nothing to choose for one that is here', async () => {
      await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreviewWithActions()) });

      expect(counts()).toEqual(['2 ready', '1 already here']);
      expect(tickOf('Git')).toBeChecked();
      expect(tickOf('7-Zip')).toBeChecked();
      expect(tickOf('Firefox')).toBeNull();
    });

    it('has no run to start when every app is left out', async () => {
      await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreviewWithActions()) });

      await userEvent.click(screen.getByRole('button', { name: 'Leave all out' }));
      expect(counts()).toEqual(['1 already here', '2 left out']);
      expect(tickOf('Git')).not.toBeChecked();
      expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
      expect(screen.getByRole('button', { name: 'Done' })).toBeEnabled();
    });

    it('ticks all of them again with one press', async () => {
      const onApply = vi.fn().mockResolvedValue({
        installed: 2, alreadyPresent: 1, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreviewWithActions()), onApply });

      await userEvent.click(screen.getByRole('button', { name: 'Leave all out' }));
      await userEvent.click(screen.getByRole('button', { name: 'Tick all' }));
      expect(counts()).toEqual(['2 ready', '1 already here']);

      await install();
      expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['git-git', '7zip-7zip', 'firefox'], everyApp: true, manifestHash: 'the-file', selectedModules: [] });
    });

    it('counts again with each tick, also on the button that starts the run', async () => {
      await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreviewWithActions()) });
      expect(await startButton()).toHaveTextContent('Install 2 apps');

      await tick('Git');
      expect(counts()).toEqual(['1 ready', '1 already here', '1 left out']);
      expect(await startButton()).toHaveTextContent('Install 1 app');
    });
  });

  describe('subset arg construction', () => {
    it('passes the exact manifest app ids when a strict subset is selected', async () => {
      const onPreview = vi.fn().mockResolvedValue(makePreviewWithActions());
      const onApply = vi.fn().mockResolvedValue({
        installed: 1, alreadyPresent: 1, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply });

      await tick('7-Zip');
      await install();

      expect(onApply).toHaveBeenCalledWith(mockProfile, {
        onlyAppIds: ['git-git', 'firefox'], everyApp: false, manifestHash: 'the-file', selectedModules: [],
      });
    });

    it('gives a row that the engine made for settings no box, and leaves it out with its settings', async () => {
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
          { type: 'install', id: 'lightroom', ref: null, driver: 'manual', status: 'present', message: '', standsFor: 'apps.lightroom' },
        ],
        restoreModulesAvailable: [{ id: 'apps.lightroom', displayName: 'Lightroom Classic' }],
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onApply = vi.fn().mockResolvedValue({
        installed: 1, alreadyPresent: 2, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply });

      expect(screen.queryByText('Lightroom Classic')).toBeNull();
      expect(counts()).toEqual(['2 ready', '1 already here']);

      await tick('Git');
      await install();

      expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({ onlyAppIds: ['7zip-7zip', 'firefox'] }));
    });

    it('composes onlyAppIds with the restore-intent options', async () => {
      const preview = {
        ...makePreviewWithActions(),
        restoreModulesAvailable: [{ id: 'apps.git', displayName: 'Git' }],
        configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onApply = vi.fn().mockResolvedValue({
        installed: 2, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply });

      await userEvent.click(await settingsSwitch());
      await startButton();
      await tick('7-Zip');
      await install();

      // objectContaining: the apply options also carry the engine display-name
      // context threaded from the preview envelope (restoreModulesAvailable /
      // configModuleMap); this test asserts the restore-intent + subset args.
      expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({
        selectedModules: ['apps.git'],
        onlyAppIds: ['git-git', 'firefox', 'apps.git'],
      }));
    });

    it('does not turn a zero-app selection into an unfiltered settings apply', async () => {
      const preview = {
        ...makePreviewWithActions(),
        restoreModulesAvailable: [{ id: 'apps.git', displayName: 'Git' }],
        configModuleMap: { 'Git.Git': 'apps.git' } as Record<string, string>,
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      await renderToPreviewDone({ onPreview });

      await userEvent.click(await settingsSwitch());
      await startButton();
      await userEvent.click(screen.getByRole('button', { name: 'Leave all out' }));

      // The settings of an app go with its tick, so nothing is left to do.
      expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
    });
  });

  describe('boundary guards', () => {
    it('runs no choice of apps from a setup with an app that has no id', async () => {
      const base = makePreviewWithActions();
      const preview = {
        ...base,
        appEvents: [...base.appEvents, { app: 'Notepad++.Notepad++', action: 'To install', name: 'Notepad++', timestamp: 4 }],
        actions: [
          ...base.actions,
          { type: 'install', id: '', ref: 'Notepad++.Notepad++', status: 'to_install', message: '' },
        ],
      };
      const onPreview = vi.fn().mockResolvedValue(preview);
      const onApply = vi.fn().mockResolvedValue({
        installed: 3, alreadyPresent: 1, failed: 0, skipped: 0, appEvents: [],
      });
      await renderToPreviewDone({ onPreview, onApply });

      expect(screen.queryByText(needsOtherIds)).not.toBeInTheDocument();
      await tick('Git');
      // By the name that the list shows, also when only the event has it.
      expect(screen.getByText(needsOtherIds)).toHaveTextContent('because “Notepad++” has an unclear “id” in the setup file.');
      expect(await startButton()).toBeDisabled();

      await userEvent.click(screen.getByRole('button', { name: 'Select all apps' }));
      expect(screen.queryByText(needsOtherIds)).not.toBeInTheDocument();
      await install();
      expect(onApply).toHaveBeenCalledWith(mockProfile, { everyApp: true, manifestHash: 'the-file', selectedModules: [] });
    });

    it('has no app list to choose from in a setup of settings only, and runs once the person wants them', async () => {
      const preview = {
        installed: 1,
        alreadyPresent: 0,
        appEvents: [{ app: 'lightroom', action: 'To install', statusKey: 'to_install' as const, name: 'Lightroom Classic', timestamp: 1, driver: 'manual' }],
        actions: [{ type: 'install', id: 'lightroom', ref: null, driver: 'manual', status: 'to_install', message: '', standsFor: 'apps.lightroom' }],
        restoreModulesAvailable: [{ id: 'apps.lightroom', displayName: 'Lightroom Classic' }],
      };
      renderWithProviders(<SetupFlow {...baseProps} onPreview={looks(vi.fn().mockResolvedValue(preview))} />);
      await openSetup('test-profile');
      await userEvent.click(await settingsSwitch());
      expect(await startButton()).toHaveTextContent('Bring back the settings');
      expect(screen.queryByRole('button', { name: 'List' })).toBeNull();
    });
  });
});

/** The engine names the source of a package in `otherSource` when it is not the standard one of its driver. */
describe('SetupFlow — apps of another source', () => {
  const tools = {
    id: 'tools', name: 'Example Tools', ref: 'github:example/tools#cli', driver: 'nix', status: 'to_install', reason: 'missing',
    otherSource: 'github:example/tools',
  };
  const setup = { code: 'backend_setup_required', message: 'Example Tools needs a setup that happens once.', driver: 'nix' };

  function makePreview(row: Record<string, unknown> = tools, { alone = false } = {}) {
    const base = makePreviewWithActions();
    const waits = row.status === 'skipped';
    const event = {
      app: row.ref as string, name: row.name as string, timestamp: 4, action: waits ? 'Skipped' : 'To install',
      ...(waits ? { statusKey: 'skipped' as const, reason: row.reason as string } : {}),
    };
    return {
      ...base,
      installed: (alone ? 0 : 2) + (waits ? 0 : 1),
      alreadyPresent: alone ? 0 : 1,
      appEvents: [...(alone ? [] : base.appEvents), event],
      actions: [...(alone ? [] : base.actions), row],
    };
  }
  const box = () => tickOf('Example Tools')!;
  const applied = { installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [] };

  it('shows the source under the name and leaves the app out until it is ticked', async () => {
    const onApply = vi.fn().mockResolvedValue(applied);
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreview()), onApply });

    expect(factsOf('Example Tools')).toContain('Source: github:example/tools');
    expect(box()).not.toBeChecked();
    expect(counts()).toEqual(['2 ready', '1 already here', '1 to look at first']);

    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['git-git', '7zip-7zip', 'firefox'], everyApp: false, manifestHash: 'the-file', selectedModules: [] });
  });

  it('installs the app once it is ticked', async () => {
    const onApply = vi.fn().mockResolvedValue(applied);
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreview()), onApply });

    await userEvent.click(box());
    expect(box()).toBeChecked();
    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['git-git', '7zip-7zip', 'firefox', 'tools'], everyApp: true, manifestHash: 'the-file', selectedModules: [] });
  });

  it('counts for a row that joins several entries', async () => {
    const { otherSource: _, ...standard } = { ...tools, id: 'tools-standard', ref: 'nixpkgs#tools' };
    const joined = { ...standard, entries: [standard, tools] };
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreview(joined)) });

    expect(factsOf('Example Tools')).toContain('Source: github:example/tools');
    expect(box()).not.toBeChecked();
  });

  it('shows a long source in full and as plain text', async () => {
    const otherSource = `<b>example</b>/${'tools'.repeat(40)}`;
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreview({ ...tools, otherSource })) });

    expect(factsOf('Example Tools')).toContain(`Source: ${otherSource}`);
  });

  it('does not install an app that waits for the one-time setup until it is ticked', async () => {
    const waiting = { ...tools, status: 'skipped', reason: 'backend_unavailable', message: 'Package backend is not set up; skipped' };
    const onApply = vi.fn().mockResolvedValue(applied);
    const preview = { ...makePreview(waiting, { alone: true }), warnings: [setup] };
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(preview), onApply });

    expect(factsOf('Example Tools')).toContain('Source: github:example/tools');
    expect(box()).not.toBeChecked();
    // Nothing is ready, so no button starts a run.
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();

    await userEvent.click(box());
    await userEvent.click(await screen.findByRole('button', { name: 'Set up and install 1 app' }));
    expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['tools'], everyApp: true, manifestHash: 'the-file', selectedModules: [], backendSetup: 'consent' });
  });
});

/** An id can repeat in a setup. `--only` takes every app with exactly that id, so those apps have one tick. */
describe('SetupFlow — apps that share an id', () => {
  const editor = { id: 'editor', name: 'Editor', ref: 'Example.Editor', driver: 'winget', status: 'to_install', version: '2.1' };
  const addons = { id: 'editor', name: 'Editor add-ons', ref: 'Example.Addons', driver: 'winget', status: 'to_install', version: '1.4', otherSource: 'example-feed' };
  const applied = { installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [] };

  /** The rows of the picker's own preview, between two others. */
  function makePreview(first: Record<string, unknown>, last: Record<string, unknown>) {
    const base = makePreviewWithActions();
    const event = (row: Record<string, unknown>, timestamp: number) => (row.status === 'skipped'
      ? { app: row.id as string, name: row.name as string, driver: 'winget', action: 'Skipped', statusKey: 'skipped' as const, reason: row.reason as string, timestamp }
      : { app: row.ref as string, name: row.name as string, driver: 'winget', action: 'To install', timestamp });
    return {
      ...base,
      installed: 4,
      appEvents: [event(first, 0), ...base.appEvents, event(last, 4)],
      actions: [first, ...base.actions, last],
    };
  }
  async function open(first: Record<string, unknown>, last: Record<string, unknown>) {
    const onApply = vi.fn().mockResolvedValue(applied);
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(makePreview(first, last)), onApply });
    return onApply;
  }

  it('gives them one box that waits for a tick when one of them has another source', async () => {
    const onApply = await open(editor, addons);

    expect(screen.getAllByRole('checkbox', { name: /Editor/ })).toHaveLength(1);
    expect(tickOf('Editor')).not.toBeChecked();
    expect(counts()).toEqual(['2 ready', '1 already here', '2 to look at first']);

    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['git-git', '7zip-7zip', 'firefox'], everyApp: false, manifestHash: 'the-file', selectedModules: [] });
  });

  it('shows the name, the source and the version of each, one under the other', async () => {
    await open(editor, addons);

    expect(factsOf('Editor')).toEqual(['Package: Example.Editor', 'Source: winget', 'Version: 2.1']);
    expect(factsOf('Editor add-ons')).toEqual(['Package: Example.Addons', 'Source: example-feed', 'Version: 1.4', 'Goes with “Editor”']);
  });

  it('shows a long version in full', async () => {
    const version = `2.1-${'0'.repeat(90)}`;
    await open({ ...editor, version }, addons);
    expect(factsOf('Editor')).toContain(`Version: ${version}`);
  });

  it('tells two apps with one name apart after the run by their source, and no others', async () => {
    const namesake = { ...addons, name: 'Editor', ref: 'Example.EditorPreview' };
    const onApply = await open(editor, namesake);
    const git = { id: 'git-git', name: 'Git', ref: 'Git.Git', driver: 'winget', status: 'installed' };
    onApply.mockResolvedValue({
      ...applied,
      installed: 2,
      failed: 1,
      appEvents: [
        { app: 'editor', ref: 'Example.Editor', name: 'Editor', driver: 'winget', action: 'Installed', statusKey: 'installed' as const, timestamp: 0 },
        { app: 'editor', ref: 'Example.EditorPreview', name: 'Editor', driver: 'winget', action: 'Failed', statusKey: 'failed' as const, secondary: "Couldn't install this app", timestamp: 1 },
        { app: 'git-git', ref: 'Git.Git', name: 'Git', driver: 'winget', action: 'Installed', statusKey: 'installed' as const, timestamp: 2 },
      ],
      actions: [{ ...editor, status: 'installed' }, { ...namesake, status: 'failed' }, git],
    });
    await tick('Editor');
    await install();

    await screen.findByRole('group', { name: 'The result' });
    await showList();
    const editors = screen.getAllByRole('button', { name: /^Editor, / }).map((row) => row.closest('li')!.textContent);
    expect(editors).toEqual([expect.stringMatching(/Source: example-feed/), expect.stringMatching(/Source: winget/)]);
    expect(screen.getByRole('button', { name: /^Editor, didn’t install/ }).closest('li')).toHaveTextContent('Source: example-feed');
  });

  it('takes both with the tick, and names their id once', async () => {
    const onApply = await open(editor, addons);

    await tick('Editor');
    expect(counts()).toEqual(['4 ready', '1 already here']);
    await tick('Git');
    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['editor', '7zip-7zip', 'firefox'], everyApp: false, manifestHash: 'the-file', selectedModules: [] });
  });

  it('starts them ticked when none has another source', async () => {
    const onApply = await open(editor, { ...addons, otherSource: undefined });

    expect(tickOf('Editor')).toBeChecked();
    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['editor', 'git-git', '7zip-7zip', 'firefox'], everyApp: true, manifestHash: 'the-file', selectedModules: [] });
  });

  it('puts the box on the app that the run can install, also when the setup lists the skipped one first', async () => {
    const skipped = { ...addons, status: 'skipped', reason: 'manual_required' };
    await open(skipped, editor);

    expect(screen.getAllByRole('checkbox', { name: /Editor/ })).toHaveLength(1);
    expect(tickOf('Editor')).not.toBeChecked();
    expect(factsOf('Editor')).toEqual(expect.arrayContaining(['Source: winget', 'Version: 2.1']));
    expect(factsOf('Editor add-ons')).toEqual(expect.arrayContaining(['Source: example-feed', 'Goes with “Editor”']));
  });

  it('keeps an id with a space at its end apart from the same id without it, and runs only the whole setup', async () => {
    const onApply = await open(
      { ...editor, id: 'tools', name: 'Tools' },
      { ...addons, id: 'tools ', name: 'More tools', otherSource: undefined },
    );
    const tools = () => tickOf('Tools');
    const more = () => tickOf('More tools')!;
    expect(counts()).toEqual(['4 ready', '1 already here']);
    expect(screen.queryByText(needsOtherIds)).not.toBeInTheDocument();

    await userEvent.click(more());
    expect(more()).not.toBeChecked();
    expect(tools()).toBeChecked();
    expect(screen.getByText(needsOtherIds)).toHaveTextContent('because “More tools” has an unclear “id”');
    expect(await startButton()).toBeDisabled();

    await userEvent.click(more());
    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, { everyApp: true, manifestHash: 'the-file', selectedModules: [] });
  });

  it('runs a setup that has an unclear id and an app from another source only when every app is ticked', async () => {
    const onApply = await open({ ...editor, id: 'tools', name: 'Tools' }, { ...addons, id: 'tools ', name: 'More tools' });
    const message = /^Endstate cannot run this setup, because an app comes from another source than usual and “More tools” has an unclear “id”/;
    expect(screen.getByText(message)).toBeVisible();
    expect(await startButton()).toBeDisabled();

    await tick('More tools');
    expect(counts()).toEqual(['4 ready', '1 already here']);
    expect(screen.queryByText(message)).not.toBeInTheDocument();
    await install();
    // The hash of the file makes sure that the whole setup is still the one on screen.
    expect(onApply).toHaveBeenCalledWith(mockProfile, { everyApp: true, manifestHash: 'the-file', selectedModules: [] });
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
      destinationChoices: chosen ? { 'winget:Example.Cobalt': { alternative: 'open-browser' } } : {},
    };
  }

  const applied = () => vi.fn().mockResolvedValue({ installed: 1, alreadyPresent: 1, failed: 0, skipped: 4, appEvents: [] });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('gives a skipped app no tick, and says where it stands', async () => {
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(plan(false)) });

    expect(counts()).toEqual(['1 ready', '1 already here', '1 needs a replacement', '3 stay behind']);
    expect(screen.getAllByRole('checkbox').map((box) => box.getAttribute('aria-label'))).toEqual(['Install “Amber Editor”']);
  });

  it('names every app with a tick while every tick is on', async () => {
    const onApply = applied();
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(plan(false)), onApply });

    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, { onlyAppIds: ['amber-editor', 'birch-notes'], everyApp: true, manifestHash: 'the-file', selectedModules: [] });
  });

  it('ticks a skipped app once a choice makes it installable, and leaves the other ticks as they were', async () => {
    const onPreview = vi.fn().mockResolvedValueOnce(plan(false)).mockResolvedValue(plan(true));
    const onApply = applied();
    await renderToPreviewDone({ onPreview, onApply });
    await tick('Amber Editor');

    await userEvent.click(screen.getByRole('button', { name: /^Cobalt Browser, needs a replacement/ }));
    await userEvent.click(await screen.findByRole('radio', { name: /Open Browser/ }));
    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(counts()).toEqual(['1 ready', '1 already here', '3 stay behind', '1 left out']));
    expect(rowOf('Cobalt Browser')).toHaveTextContent('Open Browser instead');
    expect(tickOf('Amber Editor')).not.toBeChecked();
    await install();
    expect(onApply).toHaveBeenCalledWith(mockProfile, expect.objectContaining({ onlyAppIds: ['birch-notes', 'cobalt-browser'] }));
  });

  it('shows why each app is skipped, in words that fit the screen', async () => {
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(plan(false)) });

    expect(factsOf('dune-driver')).toEqual(['Stays on Windows. It is a driver for hardware that Linux already supports.']);
    expect(factsOf('Ember Viewer')).toEqual(expect.arrayContaining(['Another app in this setup uses the same package.', 'same package as “Birch Notes”']));
    expect(factsOf('example-tool')).toEqual(['This package is unavailable on Linux.']);
    // Its question says it already.
    await userEvent.click(screen.getByRole('button', { name: /^Cobalt Browser, / }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('It doesn’t run on this computer');
    // An option of which the engine says nothing in parts has its whole note before the choice.
    expect(screen.getByRole('radio', { name: 'Open Browser' })).toHaveAccessibleDescription('Sign in again.');
    expect(document.body).not.toHaveTextContent(/choices file/i);
    expect(document.body).not.toHaveTextContent('winget:');
  });

  it('says of an app that the person has to install how, and gives it no tick', async () => {
    const preview = makePreviewWithActions();
    preview.actions[2] = { type: 'install', id: 'firefox', driver: 'manual', name: 'Firefox', status: 'skipped', reason: 'manual_required', message: '', manual: { instructions: 'Get it from its maker.' } } as never;
    preview.appEvents[2] = { app: 'firefox', action: 'Skipped', statusKey: 'skipped', reason: 'manual_required', name: 'Firefox', timestamp: 3, driver: 'manual' } as never;
    await renderToPreviewDone({ onPreview: vi.fn().mockResolvedValue(preview) });
    expect(counts()).toEqual(['2 ready', '1 to get yourself']);
    expect(tickOf('Firefox')).toBeNull();
    expect(factsOf('Firefox')).toContain('The setup says: “Get it from its maker.”');
  });
});
