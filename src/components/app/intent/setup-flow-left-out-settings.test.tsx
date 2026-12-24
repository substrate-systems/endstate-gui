import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen } from '../../../test/test-utils';
import type { ApplyAction, ApplyRestoreOptions, PortableSettingResult, RestoreEntryRow } from '../../../types';
import { SetupFlow } from './setup-flow';

/** What the person ticked and did not come back is named in the result, with the reason and what to do. */

const profile = {
  name: 'my-save', path: 'C:\\profiles\\my-save.zip', displayName: 'my-save', extension: '.zip' as const, isBundle: true,
};
const app = (id: string, name: string, status = 'to_install'): ApplyAction =>
  ({ id, ref: `Vendor.${id}`, driver: 'winget', name, status });
const row = (module: string, selected?: boolean): RestoreEntryRow =>
  ({ type: 'copy', target: `C:\\Demo\\${module}.xml`, source: `./configs/${module}/a.xml`, module, ...(selected === undefined ? {} : { selected }) });
const preference = (appId: string, id = 'theme'): PortableSettingResult =>
  ({ appId, moduleId: `apps.${appId}`, id, class: 'preference', status: 'planned' });
const filtered = (moduleId: string) => ({
  captureId: `${moduleId}-capture`, moduleId, configSetId: 'preferences', resolution: 'unknown', status: 'skipped', reason: 'restore_filtered',
});

const MODULES = [
  { id: 'apps.demo', displayName: 'Demo Editor', entryCount: 1 },
  { id: 'apps.other', displayName: 'Other', entryCount: 1 },
  { id: 'apps.third', displayName: 'Third', entryCount: 1 },
];
const ACTIONS = [app('demo', 'Demo Editor'), app('other', 'Other'), app('third', 'Third')];
const previewOf = (overrides: Record<string, unknown> = {}) => {
  const actions = (overrides.actions as ApplyAction[] | undefined) ?? ACTIONS;
  return {
    installed: actions.length,
    alreadyPresent: 0,
    actions,
    appEvents: actions.map(({ ref, name }) => ({ app: ref!, action: 'To install', name, timestamp: 1 })),
    configModuleMap: { 'Vendor.demo': 'apps.demo', 'Vendor.other': 'apps.other', 'Vendor.third': 'apps.third' },
    restoreModulesAvailable: MODULES,
    ...overrides,
  };
};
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
  applyOnlySupported: true,
};

const NAMED = 'Settings of Demo Editor were not restored, because you left that app out. To restore them, set up again with it.';
const CAN_STAY_OUT = 'You leave out Demo Editor. Its ticked settings can stay out. If they do, the result names them.';
const notRestored = () => screen.queryAllByText(/not (be |have been )?restored, because you left/).map(element => element.textContent);

/** Ticks the settings, leaves the apps out, and runs the setup. */
async function run({ tick, leaveOut, box = false }: { tick: string[]; leaveOut: string[]; box?: boolean }) {
  renderWithProviders(<SetupFlow {...props} />);
  await userEvent.click(screen.getByText('my-save'));
  await userEvent.click(await screen.findByRole('radio', { name: /restore settings/i }));
  await screen.findByTestId('config-module-selector');
  for (const name of tick) await userEvent.click(screen.getAllByRole('checkbox', { name: new RegExp(name) }).pop()!);
  for (const name of leaveOut) await userEvent.click(screen.getByRole('checkbox', { name: `Include ${name}` }));
  if (box) await userEvent.click(screen.getByRole('checkbox', { name: 'Restore these too' }));
  const before = screen.queryByText(/icked settings .*can stay out/)?.textContent;
  await userEvent.click(screen.getByRole('button', { name: 'Apply changes' }));
  await screen.findByText(/^(Setup|Preview) (complete|failed|partially)/);
  return { before, sent: props.onApply.mock.calls[0][1] as ApplyRestoreOptions };
}

describe('SetupFlow — ticked settings of an app that the person leaves out', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    props.onPreview.mockResolvedValue(previewOf());
    props.onApply.mockResolvedValue(applied);
  });

  it.each([
    ['an engine that marks the rows and gives a reason', { restoreEntries: [row('apps.demo', false)], configResolutions: [filtered('apps.demo')] }],
    ['an engine that only marks the rows', { restoreEntries: [row('apps.demo', false)] }],
    ['an engine that only gives a reason', { configResolutions: [filtered('apps.demo')] }],
    ['a run that partly fails', { outcome: 'partial', failed: 1, actions: [{ ...ACTIONS[1], status: 'failed' }], restoreEntries: [row('apps.demo', false)] }],
  ])('names them after %s', async (_case, answer) => {
    props.onApply.mockResolvedValue({ ...applied, ...answer });
    const { before, sent } = await run({ tick: ['Demo Editor'], leaveOut: ['Demo Editor'] });
    expect(sent).toMatchObject({ selectedModules: ['apps.demo'], onlyAppIds: ['other', 'third'] });
    expect(before).toBe(CAN_STAY_OUT);
    expect(notRestored()).toEqual([NAMED]);
  });

  // Engine 2.38 restores them when the app is already installed, so without a list nobody knows.
  it.each([
    ['an answer without a list', {}, 'may not have been'],
    ['a run that fails without a list', { success: false, outcome: 'failed', error: { code: 'X', message: 'It stopped.' } }, 'may not have been'],
    ['a run that changes nothing and gives no list', { dryRun: true, outcome: 'preview' }, 'might not be'],
  ])('claims no more than it knows after %s', async (_case, answer, verb) => {
    props.onApply.mockResolvedValue({ ...applied, ...answer });
    await run({ tick: ['Demo Editor'], leaveOut: ['Demo Editor'] });
    expect(notRestored()).toEqual([NAMED.replace('were not', verb)]);
  });

  it.each([
    ['left them out', false, [NAMED]],
    ['brought them, because the app is on this computer', true, []],
  ])('follows the engine when the app is already installed and it %s', async (_case, selected, expected) => {
    props.onPreview.mockResolvedValue(previewOf({ actions: [app('demo', 'Demo Editor', 'present'), ACTIONS[1]] }));
    props.onApply.mockResolvedValue({ ...applied, restoreEntries: [row('apps.demo', selected)] });
    await run({ tick: ['Demo Editor'], leaveOut: ['Demo Editor'] });
    expect(notRestored()).toEqual(expected);
  });

  it('names several apps in one sentence, and not the ones that came', async () => {
    props.onApply.mockResolvedValue({
      ...applied, restoreEntries: [row('apps.demo', false), row('apps.other', false), row('apps.third', true)],
    });
    const { before } = await run({ tick: ['Demo Editor', 'Other', 'Third'], leaveOut: ['Demo Editor', 'Other'] });
    expect(before).toBe('You leave out Demo Editor and Other. Their ticked settings can stay out. If they do, the result names them.');
    expect(notRestored()).toEqual([
      'Settings of Demo Editor and Other were not restored, because you left those apps out. To restore them, set up again with those apps.',
    ]);
  });

  it('names preferences that the run left out', async () => {
    const settings = [preference('demo'), preference('other')];
    props.onPreview.mockResolvedValue(previewOf({ restoreModulesAvailable: [], settings }));
    props.onApply.mockResolvedValue({ ...applied, settings: [{ ...settings[1], status: 'restored' }] });
    const { before } = await run({ tick: ['Demo Editor', 'Other'], leaveOut: ['Demo Editor'] });
    expect(before).toBe(CAN_STAY_OUT);
    expect(notRestored()).toEqual([NAMED]);
  });

  it('says "some" when the files came and the preferences did not', async () => {
    props.onPreview.mockResolvedValue(previewOf({ settings: [preference('demo')] }));
    props.onApply.mockResolvedValue({ ...applied, restoreEntries: [row('apps.demo', true)], settings: [] });
    await run({ tick: ['Demo Editor'], leaveOut: ['Demo Editor'] });
    expect(notRestored()).toEqual([`Some settings${NAMED.slice('Settings'.length)}`]);
  });

  it('names settings that no listed app owns, without blaming one app', async () => {
    props.onPreview.mockResolvedValue(previewOf({
      restoreModulesAvailable: [...MODULES, { id: 'windows-settings.taskbar', displayName: 'Taskbar', entryCount: 1 }],
    }));
    props.onApply.mockResolvedValue({ ...applied, restoreEntries: [row('windows-settings.taskbar', false)] });
    const { before } = await run({ tick: ['Taskbar'], leaveOut: ['Demo Editor'] });
    expect(before).toBe('You leave out an app. Ticked settings that belong to no app in the list can stay out too.');
    expect(notRestored()).toEqual([
      'Settings of Taskbar were not restored, because you left out an app. To restore them, set up again with all apps.',
    ]);
  });

  // Settings of an older save that the engine does not confirm any more. The box brings them, and no app does.
  it.each([
    ['its app is in the run', ['Other']],
    ['its app is left out', ['Demo Editor']],
  ])('blames no app for settings that only the box brings, when %s', async (_case, leaveOut) => {
    const claimed = (selected?: boolean): RestoreEntryRow =>
      ({ type: 'copy', target: 'C:\\Demo\\old.xml', source: './configs/demo/old.xml', claimedModule: 'apps.demo', selected });
    const { 'Vendor.demo': _gone, ...configModuleMap } = previewOf().configModuleMap;
    props.onPreview.mockResolvedValue(previewOf({ configModuleMap, restoreEntries: [claimed()] }));
    props.onApply.mockResolvedValue({
      ...applied,
      restoreEntries: [claimed(false)],
      configResolutions: [filtered('apps.demo')],
      warnings: [{ code: 'restore_entries_not_selected', message: '1 entry was left out.' }],
    });
    const { before } = await run({ tick: ['Demo Editor'], leaveOut });
    expect(before).toBeUndefined();
    expect(notRestored()).toEqual([]);
    expect(screen.queryByText(/set up again with (it|all apps)/)).toBeNull();
    expect(screen.getByText(/\(Demo Editor\), because the box “Restore these too” was not ticked/)).toBeInTheDocument();
  });

  it('blames no app when a failed run gives no list and no app in the list owns the settings', async () => {
    props.onPreview.mockResolvedValue(previewOf({
      restoreModulesAvailable: [...MODULES, { id: 'windows-settings.taskbar', displayName: 'Taskbar', entryCount: 1 }],
    }));
    props.onApply.mockResolvedValue({ ...applied, success: false, outcome: 'failed', error: { code: 'X', message: 'It stopped.' } });
    await run({ tick: ['Taskbar'], leaveOut: ['Demo Editor'] });
    expect(notRestored()).toEqual([]);
  });

  it('names them also when the box for the other files is ticked', async () => {
    const other: RestoreEntryRow = { type: 'copy', target: 'C:\\Notes\\note.txt', source: './own/note.txt', selected: true };
    props.onPreview.mockResolvedValue(previewOf({ restoreEntries: [row('apps.demo', false), other] }));
    props.onApply.mockResolvedValue({ ...applied, restoreEntries: [row('apps.demo', false), other] });
    const { sent } = await run({ tick: ['Demo Editor'], leaveOut: ['Demo Editor'], box: true });
    expect(sent).toMatchObject({ manifestEntries: '_manifest' });
    expect(notRestored()).toEqual([NAMED]);
  });

  it('says what would happen in a run that changes nothing', async () => {
    props.onApply.mockResolvedValue({ ...applied, dryRun: true, outcome: 'preview', restoreEntries: [row('apps.demo', false)] });
    await run({ tick: ['Demo Editor'], leaveOut: ['Demo Editor'] });
    expect(notRestored()).toEqual([NAMED.replace('were not', 'would not be')]);
  });

  it.each([
    ['no app is left out', ['Demo Editor'], [], [row('apps.demo', true)]],
    ['the settings of the app left out were not ticked', ['Other'], ['Demo Editor'], [row('apps.demo', false), row('apps.other', true)]],
  ])('says nothing when %s', async (_case, tick, leaveOut, restoreEntries) => {
    props.onApply.mockResolvedValue({ ...applied, restoreEntries });
    const { before } = await run({ tick, leaveOut });
    expect(before).toBeUndefined();
    expect(notRestored()).toEqual([]);
  });
});
