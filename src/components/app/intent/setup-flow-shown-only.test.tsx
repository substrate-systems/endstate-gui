/** A run takes only what the screen showed and the person ticked, and the screen says what that is. */
import { describe, expect, it, vi } from 'vitest';
import { cleanup, renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { looks } from '@/test/fake-look';
import { bringSettings, closeDialog, factsOf, inSettings, install, openSetup, openSettings, rowOf, settingsSwitch, showList, tickOf } from '@/test/setup-flow';
import { itemEventToAppEvent, reconcileLiveActivity } from '@/lib/apply-utils';
import { joinAppActions, joinAppEvents } from '@/lib/join-apps';
import type { ApplyAction, RestoreEntryRow } from '@/types';
import { SetupFlow, type SetupPreviewOptions } from './setup-flow';

const profile = { name: 'example', path: '/profiles/example.zip', displayName: 'example', extension: '.zip' as const, isBundle: true };
const CHANGED = 'This setup changed since you chose. Look at what is ticked.';
const PLACE = '\\\\server\\share\\tool.exe';
const OWN: RestoreEntryRow = { type: 'copy', target: '/home/user/.demorc', source: './demorc' };

const app = (id: string, name: string, rest: Partial<ApplyAction> = {}): ApplyAction =>
  ({ id, ref: `org.example.${id}`, driver: 'flatpak', name, status: 'to_install', ...rest });
const BROWSER = app('browser', 'Browser');
const TOOL = app('tool', 'Tool');

/** The event of an action, as the engine sends it: under the ref when the run acts on it, else under the id. */
const eventOf = (action: ApplyAction, phase: 'plan' | 'apply' = 'plan') => itemEventToAppEvent({
  version: 1, runId: 'run', timestamp: '2026-07-19T00:00:00Z', event: 'item', id: action.status === 'skipped' ? action.id : action.ref ?? action.id,
  driver: action.driver, status: action.status, name: action.name, reason: action.reason ?? null, message: action.message,
} as never, phase as never);

/** The answer that the screen gets for these entries of the setup. */
function answer(entries: ApplyAction[], rest: Record<string, unknown> = {}) {
  const map = (rest.configModuleMap as Record<string, string>) ?? {};
  const actions = joinAppActions(entries, map) ?? [];
  return {
    installed: 1, alreadyPresent: 0, actions,
    appEvents: joinAppEvents(entries.map((entry) => eventOf(entry)), actions, map), restoreEntries: [] as RestoreEntryRow[], networkPaths: [] as string[], ...rest,
  };
}

type Look = (options: SetupPreviewOptions) => unknown;

async function open(look: Look, props: Record<string, unknown> = {}) {
  const user = userEvent.setup();
  const onPreview = vi.fn(async (_profile: unknown, options: SetupPreviewOptions) => look(options));
  const onApply = vi.fn(async (_profile: unknown, _options?: unknown): Promise<unknown> => { throw new Error('Run failed'); });
  const flow = (more: Record<string, unknown> = {}) => (
    <SetupFlow
      profiles={[profile]} onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn().mockResolvedValue(undefined)}
      onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()} onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null}
      liveAppEvents={[]}
      onPreview={looks(onPreview)} onApply={onApply as never} {...props} {...more}
    />
  );
  const { rerender } = renderWithProviders(flow());
  await openSetup('example');
  const ready = async () => { await screen.findByRole('group', { name: 'In this setup' }); await showList(); };
  await ready();
  const apply = async () => {
    await install();
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    return onApply.mock.calls[onApply.mock.calls.length - 1][1] as { onlyAppIds?: string[]; selectedModules?: string[] } | undefined;
  };
  /** From the page after a run that failed. */
  const back = async () => { await user.click(await screen.findByRole('button', { name: 'Back to your choices' })); await ready(); };
  /** The app starts the screen again, as it does from outside of it. */
  const reset = () => rerender(flow({ resetKey: 1 }));
  return { user, onPreview, onApply, apply, back, ready, reset };
}

const include = (name: string) => tickOf(name)!;
const ownBox = () => screen.getByRole('switch', { name: 'Write the files of the setup' });

describe('SetupFlow: a run takes only what was ticked', () => {
  it('leaves a second entry of the same package out with its app', async () => {
    const ripgrep = app('ripgrep', 'ripgrep', { mapping: { moduleId: 'apps.ripgrep' } } as never);
    const second = app('rg-windows', 'ripgrep', {
      ref: null, driver: 'catalog', status: 'skipped', reason: 'duplicate_package',
      mapping: { sourceId: 'winget:Example.Ripgrep', moduleId: 'apps.ripgrep', note: 'same package as ripgrep' },
    } as never);
    for (const [list, untick] of [
      [[BROWSER, ripgrep, second], 'ripgrep'],
      // The winner is known by its id alone, or by its package alone.
      [[BROWSER, app('search', 'Search'), app('search-2', 'Search', { ref: null, status: 'skipped', reason: 'duplicate_package', mapping: { note: 'same package as search' } } as never)], 'Search'],
      [[BROWSER, app('search', 'Search'), app('search-2', 'Search again', { ref: 'org.example.search', status: 'skipped', reason: 'duplicate_package' })], 'Search'],
      // No entry says which app it repeats.
      [[BROWSER, app('search', 'Search'), app('search-2', 'Other', { ref: null, status: 'skipped', reason: 'duplicate_package' })], 'Search'],
    ] as Array<[ApplyAction[], string]>) {
      const { user, apply } = await open(() => answer(list));
      await user.click(include(untick));
      expect((await apply())?.onlyAppIds).toEqual(['browser']);
      cleanup();
    }
  });

  it('gives an app from another source a box while its package manager is missing', async () => {
    const { user, apply, back } = await open(() => answer([
      BROWSER, app('tool', 'Tool', { ref: 'example/tools/tool', driver: 'brew', status: 'skipped', reason: 'filtered', message: 'brew is not available here', otherSource: 'example/tools' }),
    ]));
    expect(include('Tool')).not.toBeChecked();
    expect((await apply())?.onlyAppIds).toEqual(['browser']);
    await back();
    await user.click(include('Tool'));
    expect((await apply())?.onlyAppIds).toEqual(['browser', 'tool']);
  });

  it('gives an app that is checked on a network a box that waits for a tick, and names the place', async () => {
    const { user, apply, back } = await open(() => answer([
      BROWSER, app('tool', 'Tool', { ref: null, driver: 'manual', status: 'skipped', reason: 'network_path_not_checked', message: `Not looked at: ${PLACE}`, manual: { verifyPath: PLACE } }),
    ]));
    expect(include('Tool')).not.toBeChecked();
    expect(rowOf('Tool')).toHaveTextContent(`The run looks at this place on a network: ${PLACE}`);
    expect((await apply())?.onlyAppIds).toEqual(['browser']);
    await back();
    await user.click(include('Tool'));
    expect((await apply())?.onlyAppIds).toEqual(['browser', 'tool']);
  });

  it('lists an app whose id looks like another row of the screen', async () => {
    const odd = ['copy:notes', '── APPLY ──', '── tools', 'home-manager configuration'];
    const list = [BROWSER, ...odd.map((id, i) => app(id, `Odd ${i + 1}`, { ref: null, driver: 'manual', manual: { verifyPath: '/opt/tool' } }))];
    const { user, apply } = await open(() => answer(list));
    odd.forEach((_, i) => expect(include(`Odd ${i + 1}`)).toBeChecked());
    await user.click(include('Odd 2'));
    expect((await apply())?.onlyAppIds).toEqual(['browser', 'copy:notes', '── tools', 'home-manager configuration']);
  });

  it('lists an app that the engine sent no event for', async () => {
    const look = answer([BROWSER, TOOL]);
    look.appEvents = [eventOf(BROWSER)];
    const { user, apply } = await open(() => look);
    expect(include('Tool')).toBeChecked();
    await user.click(include('Tool'));
    expect((await apply())?.onlyAppIds).toEqual(['browser']);
  });

  it('names the package of an app whose name is not the package', async () => {
    await open(() => answer([
      BROWSER,
      app('org.example.notes', 'org.example.notes', { ref: 'org.example.notes' }),
      app('player', 'Player', { ref: 'player', driver: 'brew' }), app('player-flat', 'Player', { ref: 'org.example.player' }),
    ].map((action, i) => (i > 1 ? { ...action, mapping: { moduleId: 'apps.player' } } as never : action))));
    expect(rowOf('Browser')).toHaveTextContent('Package: org.example.browser');
    expect(rowOf('org.example.notes')).not.toHaveTextContent('Package:');
    expect(factsOf('Player').filter((fact) => fact.startsWith('Package: '))).toEqual(['Package: player', 'Package: org.example.player']);
  });

  it.each([
    ['Example Browser', 'winget', 'Example.Browser', false],
    ['example.browser', 'chocolatey', 'Example.Browser', false],
    ['Example Browser', 'chocolatey', 'example-browser', true],
    ['Example Browser', 'winget', 'Example-Browser', true],
    ['Browser', 'winget', 'Browser.Browser', true],
    ['Example Browser', 'winget', 'Example.Browser.Beta', true],
    ['Example Browser', 'winget', 'Example..Browser', true],
  ])('for the name %s and the package of %s %s, the line shows: %s', async (name, driver, ref, shows) => {
    await open(() => answer([app('one', name, { ref, driver })]));
    if (shows) expect(rowOf(name)).toHaveTextContent(`Package: ${ref}`);
    else expect(rowOf(name)).not.toHaveTextContent('Package:');
  });

  it('shows the whole of a long package, because the end says which one it is', async () => {
    const ref = `github:example/tools/${'0123456789abcdef'.repeat(8)}#other-tool`;
    await open(() => answer([app('tool', 'Tool', { ref, driver: 'nix' })]));
    expect(factsOf('Tool')).toContain(`Package: ${ref}`);
  });

  it('shows the version that a run would install', async () => {
    await open(() => answer([
      app('one', 'One', { driver: 'winget', version: '1.2' }), app('two', 'Two', { driver: 'chocolatey', version: '3.4' }), app('three', 'Three', { driver: 'brew', version: '5' }),
      app('here', 'Here', { driver: 'winget', status: 'present', version: '6.7' }), app('four', 'Four', { driver: 'nix', version: '8' }),
    ]));
    for (const [name, version] of [['One', '1.2'], ['Two', '3.4'], ['Three', '5']]) expect(rowOf(name)).toHaveTextContent(`Version: ${version}`);
    for (const name of ['Here', 'Four']) expect(rowOf(name)).not.toHaveTextContent('Version:');
  });

  it('shows both apps with one id in the results with their own source', async () => {
    const plan = [
      app('editor', 'Editor', { ref: 'editor', driver: 'brew' }),
      app('editor', 'Editor', { ref: 'example/tools/editor', driver: 'brew', otherSource: 'example/tools' }),
    ];
    for (const failed of [0, 1]) {
      const done = plan.map((action, i): ApplyAction => i === failed ? { ...action, status: 'failed', reason: 'install_failed' } : { ...action, status: 'installed' });
      const { user, onApply } = await open(() => answer(plan));
      onApply.mockResolvedValue({
        installed: 1, alreadyPresent: 0, failed: 1, skipped: 0, actions: done,
        appEvents: joinAppEvents(reconcileLiveActivity(done.map((action) => eventOf(action, 'apply')), done), done, {}),
      });
      await user.click(include('Editor'));
      await install();
      await screen.findByRole('group', { name: 'The result' });
      await showList();
      const row = screen.getByRole('button', { name: /^Editor, didn’t install/ }).closest('li');
      if (failed) expect(row).toHaveTextContent('Source: example/tools');
      else expect(row).not.toHaveTextContent('Source: example/tools');
      cleanup();
    }
  });
});

describe('SetupFlow: a tick belongs to what was shown', () => {
  /** A setup that is another one after the first run. */
  async function openChanging(before: object, after: object) {
    let current = before;
    const flow = await open(() => current);
    return { ...flow, change: () => { current = after; } };
  }
  const demo = { id: 'apps.demo', displayName: 'Demo settings', entryCount: 1 };
  const withDemo = (own: RestoreEntryRow[], networkPaths: string[] = []) => ({
    restoreEntries: [{ type: 'copy', target: '/home/user/.config/demo', source: './configs/demo', module: 'apps.demo' }, ...own], networkPaths, restoreModulesAvailable: [demo],
  });

  it('takes the tick of the own files back when what they write is another thing, and says so', async () => {
    const same = answer([BROWSER, TOOL], withDemo([OWN]));
    for (const next of [
      withDemo([{ type: 'home-manager', source: 'github:example/dotfiles' }]), withDemo([{ ...OWN, source: './other' }]), withDemo([OWN], [PLACE]),
    ]) {
      const { user, onPreview, apply, change, back } = await openChanging(same, { ...same, ...next });
      await bringSettings();
      await user.click(ownBox());
      await user.click(include('Tool'));
      expect(await apply()).toMatchObject({ selectedModules: ['apps.demo'], ownWord: '_manifest', onlyAppIds: ['browser', 'apps.demo'] });
      change();
      const looks = onPreview.mock.calls.length;
      await back();
      expect(await screen.findByText(CHANGED)).toBeInTheDocument();
      expect(ownBox()).not.toBeChecked();
      // What did not change keeps its choice.
      expect(include('Browser')).toBeChecked();
      expect(include('Tool')).not.toBeChecked();
      // The engine was not asked to restore what the person did not see.
      for (const [, options] of onPreview.mock.calls.slice(looks)) expect(options.scope?.ownWord).toBeUndefined();
      expect(await apply()).toMatchObject({ selectedModules: ['apps.demo'], onlyAppIds: ['browser', 'apps.demo'] });
      cleanup();
    }
  }, 20_000);

  it('takes the tick of an app back that now comes from another source', async () => {
    const moved = { ...TOOL, ref: 'example/tools/tool', driver: 'brew', otherSource: 'example/tools' };
    const { apply, change, back } = await openChanging(answer([BROWSER, TOOL]), answer([BROWSER, moved]));
    expect((await apply())?.onlyAppIds).toEqual(['browser', 'tool']);
    change();
    await back();
    expect(include('Tool')).not.toBeChecked();
    expect(screen.getByText('What this setup will do has changed. Look at it, then install.')).toBeInTheDocument();
    expect((await apply())?.onlyAppIds).toEqual(['browser']);
  });

  it('asks again for an app whose other source is not the one that was ticked', async () => {
    const from = (source: string) => ({ ...TOOL, ref: `${source}/tool`, driver: 'brew', otherSource: source });
    const { user, apply, change, back } = await openChanging(answer([BROWSER, from('example/tools')]), answer([BROWSER, from('example/other')]));
    await user.click(include('Tool'));
    expect((await apply())?.onlyAppIds).toEqual(['browser', 'tool']);
    change();
    await back();
    expect(include('Tool')).not.toBeChecked();
    expect(screen.getByText(CHANGED)).toBeInTheDocument();
  });

  it('keeps an app out that the person unticked, also when it is another package now', async () => {
    const { user, apply, change, back } = await openChanging(answer([BROWSER, TOOL]), answer([BROWSER, { ...TOOL, ref: 'org.example.tool2' }]));
    await user.click(include('Tool'));
    await apply();
    change();
    await back();
    expect(include('Tool')).not.toBeChecked();
    expect((await apply())?.onlyAppIds).toEqual(['browser']);
  });

  it('says nothing after a failed run when the setup is the same', async () => {
    const look = answer([BROWSER, TOOL], withDemo([OWN]));
    const { user, apply, back } = await open(() => ({ ...look, appEvents: [...look.appEvents] }));
    await bringSettings();
    await user.click(ownBox());
    await user.click(include('Tool'));
    await apply();
    await back();
    expect(include('Tool')).not.toBeChecked();
    expect(ownBox()).toBeChecked();
    expect(screen.queryByText(CHANGED)).toBeNull();
    expect(screen.queryByText(/has changed/)).toBeNull();
  });

  it('keeps the tick of an app from another source when the person chooses another match for a second app', async () => {
    const suggestions = [{ id: 'open-notes', name: 'Open Notes' }];
    const mapping = { sourceId: 'winget:Example.Notes', moduleId: '', class: 'lossy', suggestions };
    const notes = (ref: string, alternative?: string) => app('notes', 'Notes', { ref, mapping: { ...mapping, alternative } } as never);
    const partOf = { 'winget:Example.Notes': { allowLossy: true } };
    const other = { ...TOOL, driver: 'brew', otherSource: 'example/tools' };
    const { user, apply } = await open(({ destinationChoices }) => ({
      ...answer([BROWSER, other, notes(destinationChoices ? 'org.example.OpenNotes' : 'org.example.Notes', destinationChoices && 'open-notes')]), destinationChoices: destinationChoices ?? partOf,
    }));
    await user.click(include('Tool'));
    await user.click(screen.getByRole('button', { name: /^Notes, / }));
    await user.click(screen.getByRole('radio', { name: 'Open Notes' }));
    await closeDialog();
    // The other match is a new start for Notes, and no news.
    await waitFor(() => expect(factsOf('Notes')).toContain('Package: org.example.OpenNotes'));
    expect(include('Tool')).toBeChecked();
    expect(screen.queryByText(CHANGED)).toBeNull();
    expect((await apply())?.onlyAppIds).toEqual(['browser', 'tool', 'notes']);
  });

  it('leaves an app out that was unticked and has no box any more', async () => {
    const gone = { ...TOOL, ref: null, status: 'skipped', reason: 'unsupported_on_linux' };
    const { user, apply, change, back } = await openChanging(answer([BROWSER, TOOL]), answer([BROWSER, gone]));
    await user.click(include('Tool'));
    await apply();
    change();
    await back();
    expect(tickOf('Tool')).toBeNull();
    expect((await apply())?.onlyAppIds).toEqual(['browser']);
  });

  it('goes on after a look that failed, with the choices as they were', async () => {
    const look = answer([BROWSER, TOOL], withDemo([OWN]));
    let fails = false;
    const { user, apply, ready } = await open(() => { if (fails) throw new Error('No answer'); return look; });
    await bringSettings();
    await user.click(ownBox());
    await user.click(include('Tool'));
    await apply();
    fails = true;
    await user.click(await screen.findByRole('button', { name: 'Back to your choices' }));
    expect(await screen.findByText('No answer')).toBeInTheDocument();
    fails = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await ready();
    expect(include('Tool')).not.toBeChecked();
    expect(include('Browser')).toBeChecked();
    expect(ownBox()).toBeChecked();
    expect(await apply()).toMatchObject({ selectedModules: ['apps.demo'], ownWord: '_manifest', onlyAppIds: ['browser', 'apps.demo'] });
  });

  it('shows no answer to a look that came after the screen started again', async () => {
    let finish = (_: unknown) => {};
    const { user, onPreview, reset } = await open(() => answer([BROWSER], withDemo([])));
    onPreview.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    await user.click(await settingsSwitch());
    reset();
    await screen.findByTestId('profile-card-example');
    finish(answer([TOOL]));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole('group', { name: 'In this setup' })).toBeNull();
    expect(screen.queryByText('Tool')).toBeNull();
  });
});

describe('SetupFlow: what Undo brings back', () => {
  const POETRY = app('poetry', 'Poetry', { mapping: { moduleId: 'apps.poetry' } } as never);
  const available = [{ id: 'apps.poetry', displayName: 'Poetry settings', entryCount: 1 }];
  const FULL = /Undo brings them back/;
  const NOT_FULL = /Settings are backed up first. Undo does not bring back everything. “See them” says what./;

  it('promises no full undo while Home Manager places the settings of an app', async () => {
    const look = answer([BROWSER, POETRY], {
      restoreEntries: [{ type: 'config-set', source: './configs/poetry', module: 'apps.poetry', captureId: 'poetry-set', configSetId: 'default' }],
      configResolutions: [{ captureId: 'poetry-set', moduleId: 'apps.poetry', configSetId: 'default', resolution: 'direct', status: 'planned', targetCandidates: [], migrationPath: [], resolvedTargets: [], label: '', message: '', remediation: null }],
      homeManager: { status: 'would_configure' } });
    await open(() => look);
    await bringSettings();
    expect(screen.queryByText(FULL)).toBeNull();
    expect(screen.getByText(NOT_FULL)).toBeInTheDocument();
    await openSettings();
    const also = within(screen.getByRole('group', { name: 'Also part of these settings' }));
    expect(also.getByText('Home Manager').closest('li')).toHaveTextContent('Undo does not bring it back');
  });

  it('shows a row of an unknown type that belongs to an app, and promises no full undo with it', async () => {
    const { user } = await open(() => answer([BROWSER, POETRY], {
      restoreModulesAvailable: available, restoreEntries: [{ type: 'a-later-type', target: '/home/user/.later', module: 'apps.poetry' }],
    }));
    await bringSettings();
    expect(screen.getByText(NOT_FULL)).toBeInTheDocument();
    await openSettings();
    const row = within(screen.getByRole('group', { name: 'Also part of these settings' })).getByText('/home/user/.later').closest('li');
    expect(row).toHaveTextContent('Type: a-later-type');
    expect(row).toHaveTextContent('Undo may not bring back what was there');
    // Without the settings of that app the run writes nothing of the kind.
    await user.click(screen.getByRole('checkbox', { name: /^Poetry settings/ }));
    expect(screen.queryByText('/home/user/.later')).toBeNull();
    await closeDialog();
    expect(screen.queryByText(NOT_FULL)).toBeNull();
  });
});

describe('SetupFlow: a plain save', () => {
  const plain = () => answer([
    { ...BROWSER, driver: 'winget' }, { ...TOOL, driver: 'winget' }, app('ride', 'ride', { ref: null, driver: 'winget', status: 'skipped', reason: 'unsupported_on_linux' }),
  ], {
    configModuleMap: { 'org.example.browser': 'apps.browser' },
    restoreModulesAvailable: [{ id: 'apps.browser', displayName: 'Browser settings', entryCount: 1 }],
    restoreEntries: [{ type: 'copy', target: '/home/user/.config/browser/a.json', source: './configs/browser/a.json', module: 'apps.browser' }],
  });

  it('asks for no more than before: every tick is on, and nothing new needs attention', async () => {
    const { apply } = await open(plain);
    await bringSettings();
    const areTicked = (count: number) => {
      expect(screen.getAllByRole('checkbox')).toHaveLength(count);
      for (const box of screen.getAllByRole('checkbox')) expect(box).toBeChecked();
    };
    areTicked(2);
    await inSettings(() => areTicked(1));
    for (const words of [CHANGED, /on a network/, /another computer/, /outside this setup/, /Source:/, /Undo does not/]) expect(screen.queryByText(words)).toBeNull();
    expect(screen.getByText(/Undo brings them back/)).toBeInTheDocument();
    expect(await apply()).toMatchObject({ selectedModules: ['apps.browser'], onlyAppIds: ['browser', 'tool', 'apps.browser'] });
  });
});
