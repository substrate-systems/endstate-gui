import { beforeEach, describe, expect, it, vi } from 'vitest';
import { looks } from '@/test/fake-look';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { itemEventToAppEvent } from '@/lib/apply-utils';
import { runEndstateOnce } from '@/lib/engine-exec';
import { joinAppActions, joinAppEvents } from '@/lib/join-apps';
import { inspectProfileContents } from '@/lib/profile-contents';
import { NO_CHOICES } from '@/lib/setup-choices';
import { runScope } from '@/lib/setup-scope';
import { moduleName } from '@/lib/module-names';
import { moduleNamesOf, settingsRows } from '@/lib/setup-settings';
import { contentsOf } from '@/lib/save-contents';
import { oneLine, plainName, quotedName } from '@/lib/setup-text';
import type { ItemEvent } from '@/lib/streaming-events';
import type { AppSettings } from '@/settings';
import type { ApplyAction, CommandWarning, ConfigResolution, EndstateApplyData, PortableSettingResult, RestoreEntryRow } from '@/types';
import { install, settingsSwitch, startButton } from '@/test/setup-flow';
import { AboutSave } from '../setup/about-save';
import { SetupFlow } from './setup-flow';

vi.mock('@/lib/engine-exec', () => ({ runEndstateOnce: vi.fn() }));
vi.mock('@/lib/use-show-details', () => ({ useShowDetails: () => true }));

/** A text that breaks lines, turns the reading direction, closes quotation marks and is long. `field` says where it stands. */
const odd = (field: string) => `${field}\n\u202E”done"\u0007\u2066 ${'and more words '.repeat(12)}too`;
const oddId = (field: string) => `apps.${odd(field)}`;

/** What shows nothing or turns the reading direction. The line break is one of them. */
const MARKS = /[\p{Cc}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/u;

/** Every text on the page, also the names that only a screen reader or the pointer shows. */
function shownTexts(): string[] {
  const texts: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode.nodeValue ?? '';
    // The note of an app has one line for each fact. A line break inside a name would start a line with the rest of the name.
    texts.push(...(walker.currentNode.parentElement?.closest('.whitespace-pre-line') && !/\n\W*done/.test(text) ? text.split('\n') : [text]));
  }
  for (const element of document.body.querySelectorAll('*')) {
    for (const attribute of ['aria-label', 'alt', 'placeholder']) texts.push(element.getAttribute(attribute) ?? '');
    // A hover title has lines of its own, for the technical detail of its row.
    texts.push((element.getAttribute('title') ?? '').replace(/\n/g, ' '));
  }
  return texts;
}

const openDetails = async (user: ReturnType<typeof userEvent.setup>) => {
  for (const button of screen.queryAllByRole('button', { name: /details/i, expanded: false })) await user.click(button);
};

/** Everything that a page says, with what is in each list of it, and each name on a row of its own. */
async function readPage(user: ReturnType<typeof userEvent.setup>): Promise<string[]> {
  const texts = shownTexts();
  for (const { name } of screen.getAllByRole('button', { name: /^See (?:them|the settings|the files|the places): / }).map((button) => ({ name: button.getAttribute('aria-label')! }))) {
    await user.click(screen.getByRole('button', { name }));
    await openDetails(user);
    expectUncut();
    texts.push(...shownTexts());
    await user.keyboard('{Escape}');
  }
  // Each count has a page where every app stands with its facts.
  await user.click(within(screen.getByRole('group', { name: /this setup|result/i })).getAllByRole('button')[0]);
  await user.click(within(screen.getByRole('heading', { level: 1 }).parentElement!).getByRole('button', { name: /^See / }));
  for (const name of within(screen.getByRole('group', { name: 'What to show' })).getAllByRole('button').map((one) => one.textContent!)) {
    await user.click(within(screen.getByRole('group', { name: 'What to show' })).getByRole('button', { name }));
    expectUncut();
    texts.push(...shownTexts());
  }
  await user.click(screen.getByRole('button', { name: 'Done' }));
  await user.click(screen.getByRole('button', { name: 'List' }));
  expectUncut();
  texts.push(...shownTexts());
  return texts;
}

const expectUncut = () => {
  const cuts = document.body.querySelectorAll('[class*="truncate"], [class*="line-clamp"], [class*="text-ellipsis"]');
  // The picture of an app has room for two lines. Its full name is the name of its button, and stands in the list and in its card.
  const isWhole = (cut: Element) => !!cut.closest('button')?.getAttribute('aria-label')?.includes(cut.textContent!);
  expect([...cuts].filter((cut) => /and more words/i.test(cut.textContent ?? '') && !isWhole(cut)).map(({ outerHTML }) => outerHTML)).toEqual([]);
};

const expectClean = (texts: string[], ...fields: string[]) => {
  expect(texts.filter(text => MARKS.test(text))).toEqual([]);
  // The field is on the page to its end, and nothing cuts it there.
  for (const field of fields) {
    expect(texts.some(text => text.includes(field) && /(and more words ){12}too/i.test(text.slice(text.indexOf(field)))), field).toBe(true);
  }
};

const inspection = {
  profile: { name: odd('inspected-profile'), capturedAt: null, manifestVersion: 2, manifestPath: '/setups/example/manifest.jsonc' },
  summary: { appCount: 1, settingsRowCount: 1, verifiedSettingsAppCount: 1, unidentifiedSettingsRowCount: 0 },
  apps: [{ id: odd('inspected-app-id'), manifestAppId: 'one', displayName: odd('inspected-app'), packageRefs: [odd('inspected-app-ref')], hasSettings: true }],
  settingsApps: [{
    id: 'settings:one', displayName: odd('inspected-settings'), associationStatus: 'included', ownerId: odd('inspected-app-id'), appId: odd('inspected-app-id'), appIncluded: true,
    packageRefs: [odd('inspected-settings-ref')], moduleIds: [oddId('from-inspection')], candidateAppIds: [odd('inspected-app-id')], capturedEntryCount: 1,
  }],
  warnings: [
    { code: odd('inspected-code'), message: odd('inspected-diagnostic'), impact: 'diagnostic' },
    { code: 'incomplete', message: odd('inspected-incomplete'), impact: 'inventory_incomplete' },
  ],
};

/** The look into the file, through the same reading as in the app. */
async function inspected() {
  vi.mocked(runEndstateOnce).mockResolvedValue({
    success: true,
    envelope: { schemaVersion: '1.0', cliVersion: '2.30.0', command: 'profile', runId: 'run-1', timestampUtc: '2026-08-01T12:00:00Z', success: true, error: null, data: inspection },
  } as never);
  return inspectProfileContents({ engineMode: 'bundled', storageDestination: null } as AppSettings, inspection.profile.manifestPath);
}

const row = (field: string, more: Partial<ConfigResolution> = {}): ConfigResolution => ({
  captureId: odd(`capture-of-${field}`), moduleId: oddId(field), configSetId: odd(`set-of-${field}`), targetCandidates: [], migrationPath: [odd(`path-of-${field}`)],
  resolvedTargets: [odd(`target-of-${field}`)], label: 'Label', message: `Message ${field.length}`, remediation: null, resolution: 'legacy_unverified', status: 'planned', reason: null, ...more,
});

const settings: PortableSettingResult[] = [
  { id: odd('setting-id'), appId: odd('no-such-app'), moduleId: oddId('from-setting'), class: 'exact', status: 'planned' },
  { id: 'theme', appId: 'setting-owner', moduleId: oddId('from-setting-owner'), class: 'exact', status: 'planned' },
];

const entries = [
  { id: 'one', name: odd('app-name'), ref: odd('app-ref'), driver: 'nix', status: 'to_install', reason: 'missing', mapping: { sourceId: 'winget:Vendor.One', class: 'exact', moduleId: oddId('from-action') } },
  { id: odd('app-id'), ref: odd('second-ref'), driver: 'winget', status: 'to_install', reason: 'missing', version: odd('own-version') },
  { id: 'setting-owner', name: odd('owner-name'), ref: 'Vendor.Owner', driver: 'nix', status: 'to_install', reason: 'missing' },
  // One app from two sources, which is one row.
  { id: 'twice', name: odd('joined-name'), ref: odd('joined-ref'), driver: 'winget', status: 'failed', reason: 'install_failed', message: 'It failed' },
  { id: 'twice-too', name: odd('joined-other'), ref: odd('joined-other-ref'), driver: 'chocolatey', status: 'to_install', reason: 'missing' },
  // The engine's note names the other app by its ID.
  { id: 'shared', name: odd('shared-name'), ref: odd('shared-ref'), driver: 'nix', status: 'skipped', reason: 'duplicate_package', mapping: { sourceId: 'winget:Vendor.Shared', class: 'exact', reason: 'duplicate_package', note: 'setting-owner installs the same package' } },
] as ApplyAction[];
const restoreEntries: RestoreEntryRow[] = [
  { type: 'copy', source: `/srv/${odd('own-source')}`, target: `/home/user/${odd('own-target')}`, selected: true },
  { type: 'copy', source: './linked', sourceLeadsTo: `/srv/${odd('own-link')}`, target: '/home/user/linked', otherTarget: `/home/user/${odd('own-other-target')}`, selected: true },
  { type: 'delete-glob', target: '/home/user/cache', pattern: odd('own-pattern'), selected: true },
  { type: 'registry-set', target: `HKCU\\Software\\${odd('own-key')}`, data: odd('own-value'), selected: true },
  { type: odd('own-type'), target: '/home/user/new', selected: true },
];
const context = { configModuleMap: { [odd('joined-ref')]: oddId('of-both') }, packageModuleMap: Object.fromEntries([`winget:${odd('joined-ref')}`, `chocolatey:${odd('joined-other-ref')}`].map(key => [key, [oddId('of-both')]])) };
const actions = joinAppActions(entries, context);
const appEvents = joinAppEvents(entries.map(({ id, ref, name, driver, status, reason, message }) => (
  itemEventToAppEvent({ event: 'item', id: ref ?? id, name, driver, status, reason, message } as unknown as ItemEvent, 'plan')
)), actions, context.configModuleMap);

/** Every place in the engine's answer that a setup can put a name or an ID into. */
function answer(inspection: Awaited<ReturnType<typeof inspected>>) {
  const warnings: CommandWarning[] = [
    { code: 'two_copies_installed', message: `Look at ${oddId('from-inspection')} first`, moduleId: oddId('from-inspection'), ref: odd('warning-ref') },
    { code: 'two_copies_installed', message: `Look at ${oddId('from-action')} first` },
    { code: 'two_copies_installed', message: `Look at ${oddId('without-name')} first` },
  ];
  const data = {
    settings, warnings, restoreEntries,
    // Only this ID can stand in a list for the engine, so only these settings have a box.
    restoreModulesAvailable: [{ id: 'apps.demo-console', displayName: odd('listed-with-box'), entryCount: 1 }, { id: oddId('listed-id'), displayName: odd('listed-name'), entryCount: 1 }, { id: oddId('listed-only'), displayName: oddId('listed-only'), entryCount: 1 }],
    configResolutions: ['listed-id', 'listed-only', 'from-inspection', 'from-row', 'from-action'].map(field => row(field))
      .concat(row('from-lost', { status: 'skipped', reason: 'migration_path_missing', resolution: 'incompatible' })),
  };
  return { ...data, ...context, moduleNames: moduleNamesOf(data as unknown as EndstateApplyData, inspection), actions: entries, success: true, error: null, installed: 3, alreadyPresent: 0, appEvents };
}

const lookAt = (data: ReturnType<typeof answer>) => looks(() => data, { isOdd: true })({} as never, {});

describe('a name that a setup holds', () => {
  beforeEach(() => vi.clearAllMocks());

  it('stands beside no settings, whose name comes from the list of the engine or from their ID', async () => {
    const rows = settingsRows(await lookAt(answer(await inspected())), { ...NO_CHOICES, restores: true });
    const names = Object.fromEntries(rows.map(({ id, displayName }) => [id, displayName]));
    expect(names).toMatchObject({ 'apps.demo-console': plainName(odd('listed-with-box')), [oddId('listed-id')]: plainName(odd('listed-name')) });
    // Words of the ID, also where the setup has a name for the app or for the settings.
    for (const [field, words] of [['listed-only', 'Listed Only'], ['from-row', 'From Row'], ['from-setting', 'From Setting'], ['from-lost', 'From Lost'],
      ['from-inspection', 'From Inspection'], ['from-action', 'From Action'], ['from-setting-owner', 'From Setting Owner']]) {
      expect(names[oddId(field)], field).toMatch(new RegExp(`^${words} `));
    }
    for (const name of Object.values(names)) {
      expect(name).toBe(plainName(name));
      expect(name).not.toMatch(MARKS);
      expect(name).toMatch(/too$/i);
    }
    expect(rows.filter(({ ticked }) => ticked).map(({ id }) => id)).toEqual(['apps.demo-console']);
    expect(rows.filter(({ why }) => why === 'Its “id” in the setup file is unclear.')).toHaveLength(rows.length - 1);
  });

  it('is one clean line on every screen of a setup, and stands in quotation marks inside a sentence', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const data = answer(await inspected());
    const onApply = vi.fn(async () => ({ ...data, actions, failed: 1, skipped: 1 }));
    renderWithProviders(
      <SetupFlow
        profiles={[{ name: odd('file-name'), path: '/profiles/example.zip', displayName: odd('profile-name'), extension: '.zip', isBundle: true }] as never}
        onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn().mockResolvedValue(undefined)} onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()}
        onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null} liveAppEvents={[]} liveConfigEvents={[]}
        onPreview={looks(() => data, { isOdd: true })} onApply={onApply as never}
      />,
    );
    expectClean(shownTexts(), 'profile-name');

    await user.click(screen.getByRole('button', { name: new RegExp(`^${plainName(odd('profile-name')).slice(0, 12)}`) }));
    await user.click(await settingsSwitch());
    await startButton();
    const before = await readPage(user);
    expectClean(before, 'listed-name', 'listed-with-box', 'From Inspection', 'From Row', 'From Setting', 'owner-name', 'app-name', 'second-ref', 'joined-name', 'joined-other-ref', 'shared-name', 'warning-ref', 'capture-of-from-row',
      'own-version', 'own-source', 'own-target', 'own-link', 'own-other-target', 'own-pattern', 'own-key', 'own-value', 'own-type');
    expect(actions.find(action => action.id === 'twice')?.entries).toHaveLength(2);
    expect(before.join('\n')).toContain(`${quotedName(odd('owner-name'))} installs the same package`);
    expect(before).toContain(`Look at ${quotedName(moduleName(oddId('from-inspection')))} first`);
    expect(before).toContain(`Look at ${quotedName(odd('app-name'))} first`);
    expect(before).toContain(oneLine(`Look at ${oddId('without-name')} first`));

    await install();
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    const [, options] = onApply.mock.lastCall as unknown as [unknown, { selectedModules: string[] }];
    expect(options.selectedModules).toEqual(runScope(await lookAt(data), { ...NO_CHOICES, restores: true }).selectedModules);
    expect(options.selectedModules).toEqual(['apps.demo-console']);

    await screen.findByRole('group', { name: 'The result' });
    const after = await readPage(user);
    expectClean(after, 'From Inspection', 'app-name', 'joined-name', 'capture-of-from-row');
    expect(after).toContain(`Look at ${quotedName(moduleName(oddId('from-inspection')))} first`);
  }, 20_000);

  it('is one clean line in the look into the file', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const contents = await inspected();
    renderWithProviders(<AboutSave name={plainName(odd('profile-name'))} path={inspection.profile.manifestPath} contents={contentsOf(contents)} actions={[]} open onClose={vi.fn()} anchor={() => null} />);
    await openDetails(user);
    expectUncut();
    expectClean(shownTexts(), 'profile-name', 'inspected-app', 'inspected-settings', 'inspected-app-ref', 'inspected-settings-ref', 'from-inspection', 'inspected-app-id', 'inspected-code', 'inspected-diagnostic', 'inspected-incomplete');
  });
});
