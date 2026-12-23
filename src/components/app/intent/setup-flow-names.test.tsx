import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { itemEventToAppEvent } from '@/lib/apply-utils';
import { runEndstateOnce } from '@/lib/engine-exec';
import { joinAppActions, joinAppEvents } from '@/lib/join-apps';
import { inspectProfileContents } from '@/lib/profile-contents';
import { chosenSettings, moduleNamesFromInspection, settingsNamed, settingsOffered } from '@/lib/setup-settings';
import { oneLine, plainName, quotedName } from '@/lib/setup-text';
import type { ItemEvent } from '@/lib/streaming-events';
import type { AppSettings } from '@/settings';
import type { ApplyAction, CommandWarning, ConfigResolution, PortableSettingResult } from '@/types';
import { ProfileContentsModal } from './profile-contents-modal';
import { SetupFlow } from './setup-flow';

vi.mock('@/lib/engine-exec', () => ({ runEndstateOnce: vi.fn() }));
vi.mock('@/lib/use-show-details', () => ({ useShowDetails: () => true }));

/** A text that breaks lines, turns the reading direction, closes quotation marks and is long. `field` says where it stands. */
const odd = (field: string) => `${field}\n\u202E”done"\u0007\u2066 ${'and more words '.repeat(12)}`;
const oddId = (field: string) => `apps.${odd(field)}`;

/** What shows nothing or turns the reading direction. The line break is one of them. */
const MARKS = /[\p{Cc}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/u;

/** Every text on the page, also the names that only a screen reader or the pointer shows. */
function shownTexts(): string[] {
  const texts: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode.nodeValue ?? '');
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

const expectClean = (...fields: string[]) => {
  const texts = shownTexts();
  expect(texts.filter(text => MARKS.test(text))).toEqual([]);
  // The field is on the page, so the line above has looked at it.
  for (const field of fields) expect(texts.join(' '), field).toContain(field);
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
  { id: odd('app-id'), ref: odd('second-ref'), driver: 'nix', status: 'to_install', reason: 'missing' },
  { id: 'setting-owner', name: odd('owner-name'), ref: 'Vendor.Owner', driver: 'nix', status: 'to_install', reason: 'missing' },
  // One app from two sources, which is one row.
  { id: 'twice', name: odd('joined-name'), ref: odd('joined-ref'), driver: 'winget', status: 'failed', reason: 'install_failed', message: 'It failed' },
  { id: 'twice-too', name: odd('joined-other'), ref: odd('joined-other-ref'), driver: 'chocolatey', status: 'to_install', reason: 'missing' },
  // The engine's note names the other app by its ID.
  { id: 'shared', name: odd('shared-name'), ref: odd('shared-ref'), driver: 'nix', status: 'skipped', reason: 'duplicate_package', mapping: { sourceId: 'winget:Vendor.Shared', class: 'exact', reason: 'duplicate_package', note: 'setting-owner installs the same package' } },
] as ApplyAction[];
const context = { configModuleMap: { [odd('joined-ref')]: oddId('of-both') }, packageModuleMap: Object.fromEntries([`winget:${odd('joined-ref')}`, `chocolatey:${odd('joined-other-ref')}`].map(key => [key, [oddId('of-both')]])) };
const actions = joinAppActions(entries, context);
const appEvents = joinAppEvents(entries.map(({ id, ref, name, driver, status, reason, message }) => (
  itemEventToAppEvent({ event: 'item', id: ref ?? id, name, driver, status, reason, message } as unknown as ItemEvent, 'plan')
)), actions, context.configModuleMap);

/** Every place in the engine's answer that a setup can put a name or an ID into. */
function answer(moduleNames: Record<string, string>) {
  const warnings: CommandWarning[] = [
    { code: 'future_code', message: `Look at ${oddId('from-inspection')} first`, moduleId: oddId('from-inspection'), ref: odd('warning-ref') },
    { code: 'future_code', message: `Look at ${oddId('from-action')} first` },
    { code: 'future_code', message: `Look at ${oddId('without-name')} first` },
  ];
  return {
    success: true, error: null, installed: 3, alreadyPresent: 0,
    appEvents, actions, settings, warnings, moduleNames,
    restoreModulesAvailable: [{ id: oddId('listed-id'), displayName: odd('listed-name'), entryCount: 1 }, { id: oddId('listed-only'), displayName: oddId('listed-only'), entryCount: 1 }],
    configResolutions: [row('from-inspection'), row('from-row'), row('from-action'), row('from-lost', { status: 'skipped', reason: 'migration_path_missing', resolution: 'incompatible' })],
  };
}

describe('a name that a setup holds', () => {
  beforeEach(() => vi.clearAllMocks());

  it('names settings through the one function, wherever the name comes from', async () => {
    const data = answer(moduleNamesFromInspection(await inspected()));
    // The inspection's names again as the file holds them, in case they come another way one day.
    const unread = { ...data, moduleNames: { [odd('from-inspection')]: odd('inspected-settings') } };
    for (const from of [data, unread]) {
      const named = settingsNamed(from);
      const names = Object.fromEntries(named.map(module => [module.id, module.displayName]));
      expect(names).toMatchObject({
        [oddId('listed-id')]: plainName(odd('listed-name')),
        [oddId('from-inspection')]: plainName(odd('inspected-settings')),
        [oddId('from-action')]: plainName(odd('app-name')),
        [oddId('from-setting-owner')]: plainName(odd('owner-name')),
      });
      // Words of an ID, for what nobody names.
      expect(names[oddId('listed-only')]).toMatch(/^Listed only /);
      expect(names[oddId('from-row')]).toMatch(/^From row /);
      expect(names[oddId('from-setting')]).toMatch(/^From setting /);
      expect(names[oddId('from-lost')]).toMatch(/^From lost /);
      for (const name of Object.values(names)) {
        expect(name).toBe(plainName(name));
        expect([...name].length).toBeLessThanOrEqual(80);
        expect(name).not.toMatch(MARKS);
      }
      // The ID stays as the setup holds it: it is what the engine gets back.
      expect(settingsOffered(from).map(module => module.id)).not.toContain(oddId('from-lost'));
      expect(chosenSettings(from, {})).toContain(oddId('from-inspection'));
    }
  });

  it('is one short line on every screen of a setup, and stands in quotation marks inside a sentence', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const data = answer(moduleNamesFromInspection(await inspected()));
    const onApply = vi.fn(async () => ({ ...data, failed: 1, skipped: 1 }));
    renderWithProviders(
      <SetupFlow
        profiles={[{ name: odd('file-name'), path: '/profiles/example.zip', displayName: odd('profile-name'), extension: '.zip', isBundle: true }] as never}
        onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn().mockResolvedValue(undefined)} onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()}
        onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null} liveAppEvents={[]} liveConfigEvents={[]}
        onPreview={vi.fn(async () => data) as never} onApply={onApply as never}
      />,
    );
    expectClean('profile-name');

    await user.click(screen.getByText(plainName(odd('profile-name'))));
    await user.click(await screen.findByRole('radio', { name: 'Install apps and restore settings' }));
    await waitFor(() => expect(screen.getByTestId('config-module-selector')).toBeInTheDocument());
    await openDetails(user);
    expectClean('listed-name', 'inspected-settings', 'From row', 'From setting', 'owner-name', 'app-name', 'second-ref', 'joined-name', 'joined-other-ref', 'shared-name', 'warning-ref', 'capture-of-from-row');
    expect(actions.find(action => action.id === 'twice')?.entries).toHaveLength(2);
    expect(screen.getAllByText(`${quotedName(odd('owner-name'))} installs the same package`).length).toBeGreaterThan(0);
    for (const box of within(screen.getByTestId('config-module-selector')).getAllByRole('checkbox')) {
      expect((box.getAttribute('aria-label') ?? box.textContent ?? '').length).toBeLessThan(130);
    }

    const warnings = () => within(screen.getByRole('region', { name: 'Command warnings' }));
    expect(warnings().getByText(`Look at ${quotedName(odd('inspected-settings'))} first`)).toBeInTheDocument();
    expect(warnings().getByText(`Look at ${quotedName(odd('app-name'))} first`)).toBeInTheDocument();
    expect(warnings().getByText(oneLine(`Look at ${oddId('without-name')} first`))).toBeInTheDocument();

    await user.click(screen.getByTestId('setup-flow-apply'));
    await waitFor(() => expect(onApply).toHaveBeenCalled());
    const [, options] = onApply.mock.lastCall as unknown as [unknown, { selectedModules: string[] }];
    expect(options.selectedModules).toEqual(chosenSettings(data, {}));
    expect(options.selectedModules).toContain(oddId('from-inspection'));

    await screen.findByText('Setup completed with errors');
    await openDetails(user);
    expectClean('inspected-settings', 'app-name', 'joined-name', 'capture-of-from-row');
    expect(warnings().getByText(`Look at ${quotedName(odd('inspected-settings'))} first`)).toBeInTheDocument();
  });

  it('is one short line in the look into the file', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const contents = await inspected();
    renderWithProviders(<ProfileContentsModal open onOpenChange={vi.fn()} profilePath={inspection.profile.manifestPath} profileDisplayName={odd('profile-name')} profileInspectionSupported onInspectProfile={vi.fn().mockResolvedValue(contents)} />);
    await screen.findByRole('tab', { name: /apps/i, selected: true });
    await openDetails(user);
    expectClean('profile-name', 'inspected-app', 'inspected-settings', 'inspected-app-ref', 'inspected-settings-ref', 'from-inspection', 'inspected-app-id', 'inspected-code', 'inspected-diagnostic', 'inspected-incomplete');
  });
});
