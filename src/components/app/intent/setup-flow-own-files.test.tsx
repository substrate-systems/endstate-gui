/** What a setup writes and checks itself: one line with every place behind it, and one switch that the person turns on. */
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { bringSettings, closeDialog, install, openPart, openSetup, settingsSwitch } from '@/test/setup-flow';
import { looks } from '@/test/fake-look';
import type { RestoreEntryRow } from '@/types';
import { SetupFlow, type SetupPreviewOptions } from './setup-flow';

const profile = { name: 'example', path: '/profiles/example.zip', displayName: 'example', extension: '.zip' as const, isBundle: true };
const GROUP = 'Files this setup writes itself';
const FILES = 'Write the files of the setup';
const PLACES = 'Check the places of the setup';
const NETWORK_PATHS = ['\\\\server\\share\\notes.txt', `\\\\server\\share\\${'folder\\'.repeat(20)}plan.txt`];

const OF_AN_APP: RestoreEntryRow = { type: 'copy', target: '/home/user/.config/demo/a.json', source: './configs/demo/a.json', module: 'apps.demo' };
const OWN: Array<[row: RestoreEntryRow, text: string[]]> = [
  [{ type: 'copy', target: '/home/user/.config/notes', source: './notes', folder: true }, ['/home/user/.config/notes', 'The whole folder']],
  [{ type: 'copy', target: '/home/user/.var/app/org.example.Player/p.conf', otherTarget: '/home/user/.config/p.conf' }, ['/home/user/.var/app/org.example.Player/p.conf', 'Or: /home/user/.config/p.conf']],
  [{ type: 'delete-glob', target: '/home/user/.cache/demo', pattern: '*.tmp' }, ['/home/user/.cache/demo', 'Deletes files: *.tmp']],
  [{ type: 'registry-set', target: 'HKCU\\Software\\Demo\\Theme', data: 'dark' }, ['HKCU\\Software\\Demo\\Theme', 'Windows setting, new value: dark']],
  [{ type: 'home-manager', source: './flake', folder: true }, ['Home Manager: ./flake', 'Setting this part up runs program code that this setup names', 'Undo does not bring it back']],
  [{ type: 'home-manager-file', target: '/home/user/.demorc', source: './demorc' }, ['/home/user/.demorc']],
  // A type that this app does not know, and a row that says nothing else.
  [{ type: 'write-later', target: '/home/user/.later' }, ['/home/user/.later', 'Type: write-later']],
  [{ type: 'write-later' }, ['Unknown place', 'Type: write-later']],
];

async function open(restoreEntries: RestoreEntryRow[], props: Record<string, unknown> = {}, networkPaths?: string[]) {
  const user = userEvent.setup();
  const withDemo = restoreEntries.includes(OF_AN_APP);
  const onPreview = vi.fn(async (_profile: unknown, _options: SetupPreviewOptions) => ({
    installed: 1, alreadyPresent: 0,
    appEvents: [{ app: 'Vendor.Demo', action: 'To install', name: 'Demo app', timestamp: 1 }],
    restoreModulesAvailable: withDemo ? [{ id: 'apps.demo', displayName: 'Demo settings', entryCount: 1 }] : [],
    restoreEntries, ...(networkPaths ? { networkPaths } : {}),
  }));
  const onApply = vi.fn(async (_profile: unknown, _options?: unknown) => ({ installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [] }));
  renderWithProviders(
    <SetupFlow
      profiles={[profile]} onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn().mockResolvedValue(undefined)}
      onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()} onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null}
      liveAppEvents={[]} onPreview={looks(onPreview)} onApply={onApply} {...props}
    />,
  );
  await openSetup('example');
  await screen.findByRole('group', { name: 'In this setup' });
  /** What the run restores, from the press on the button that starts it. */
  const applied = async () => {
    await install();
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    return onApply.mock.calls[0][1];
  };
  return { user, onPreview, applied };
}

const ownSwitch = (name = FILES) => screen.getByRole('switch', { name });
/** What stands behind the line about the files or the places. */
async function ownDetails() {
  await openPart(/This setup (writes|checks)/);
  return screen.getByRole('dialog');
}

describe('SetupFlow — files that a setup writes itself', () => {
  it('names the Home Manager configuration once, with the settings, without a tick and as no setting', async () => {
    await open([OF_AN_APP], {
      onPreview: looks(async (_profile, { scope }) => ({
        installed: 1, alreadyPresent: 0, actions: [{ id: 'demo', ref: 'Vendor.Demo', driver: 'flatpak', name: 'Demo app', status: 'to_install' }],
        configModuleMap: { 'Vendor.Demo': 'apps.demo' }, restoreEntries: [OF_AN_APP], restoreModulesAvailable: [{ id: 'apps.demo', displayName: 'Demo settings' }],
        ...(scope?.selectedModules.length ? { homeManager: { status: 'action_required' } } : {}),
      })),
    });
    expect(screen.queryByText(/Home Manager/)).not.toBeInTheDocument();
    await bringSettings();
    // It is no setting that counts.
    expect(screen.getByText(/^Bring back the settings of 1 app/)).toBeVisible();
    await openPart(/the settings of 1 app/);
    // It stands with the settings, because Undo does not bring it back.
    const also = screen.getByRole('group', { name: 'Also part of these settings' });
    expect(screen.getAllByText('Home Manager')).toEqual([within(also).getByText('Home Manager')]);
    expect(within(also).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('shows each place behind one line with one switch, which starts off', async () => {
    await open([OF_AN_APP, ...OWN.map(([row]) => row)]);
    await bringSettings();
    expect(ownSwitch()).not.toBeChecked();
    const group = await ownDetails();
    expect(within(group).getByRole('heading', { name: GROUP })).toBeVisible();
    expect(within(group).queryByRole('checkbox')).toBeNull();
    const shown = within(group).getAllByRole('listitem');
    expect(shown).toHaveLength(OWN.length);
    OWN.forEach(([, text]) => {
      const row = shown.find((item) => text.every((part) => item.textContent?.includes(part)));
      expect(row, text[0]).toBeDefined();
    });
    // What Undo does not bring back is at the top, where nobody has to scroll for it.
    expect(shown[0]).toHaveTextContent('Home Manager: ./flake');
    // Only a row with a target writes a whole folder there.
    expect(within(group).getAllByText('The whole folder')).toHaveLength(1);
    await closeDialog();
    await openPart(/the settings of 1 app/);
    expect(screen.getByRole('checkbox', { name: /^Demo settings/ })).toBeChecked();
  });

  it('counts the files as the settings of an app are counted, and the places on a network apart', async () => {
    await open([OWN[5][0], { type: 'copy', target: '/home/user/.other' }], {}, NETWORK_PATHS);
    expect(screen.getByText('This setup writes 2 files itself, and checks 2 places on your network')).toBeVisible();
  });

  it('promises a full undo only while no row that says otherwise is ticked', async () => {
    const all = 'Yours are kept for undo';
    const notAll = 'Settings are backed up first. Undo does not bring back everything';
    const { user } = await open([OF_AN_APP, OWN[0][0], OWN[4][0]]);
    await bringSettings();
    expect(screen.getByText(new RegExp(all))).toBeVisible();
    await user.click(ownSwitch());
    // The settings all come back, so only the line of the setup's own files leads to its list.
    expect(screen.getByText(notAll)).toBeVisible();
    expect(screen.getByText(/^This setup writes .+ itself\. Undo does not bring back everything here\. “See the files” says what$/)).toBeVisible();
    expect(screen.queryByText(new RegExp(all))).not.toBeInTheDocument();
    await openPart(/This setup writes/);
    expect(within(screen.getByRole('dialog')).getAllByRole('listitem')[0]).toHaveTextContent(/Undo (does|may) not bring/);
    await closeDialog();
    await user.click(ownSwitch());
    expect(screen.getByText(new RegExp(all))).toBeVisible();
  });

  it('says it beside the own files when the setup has no settings', async () => {
    const { user } = await open([OWN[4][0]]);
    await user.click(ownSwitch());
    expect(screen.getByText(/^This setup writes .+ itself\. Settings are backed up first\. Undo does not bring back everything\. “See the files” says what$/)).toBeVisible();
  });

  it('keeps the promise of a full undo when the ticked files all come back', async () => {
    const { user } = await open([OF_AN_APP, OWN[0][0]]);
    await bringSettings();
    await user.click(ownSwitch());
    expect(screen.getByText(/Yours are kept for undo/)).toBeVisible();
  });

  it('stays out of the preview and the run without the tick', async () => {
    const { applied, onPreview } = await open([OF_AN_APP, OWN[0][0]]);
    await bringSettings();
    expect(onPreview).toHaveBeenLastCalledWith(profile, expect.objectContaining({ scope: expect.objectContaining({ selectedModules: ['apps.demo'] }) }));
    expect(await applied()).toMatchObject({ selectedModules: ['apps.demo'] });
  });

  it('goes into the run with the tick, beside the chosen settings', async () => {
    const { user, applied } = await open([OF_AN_APP, OWN[0][0]]);
    await bringSettings();
    await user.click(ownSwitch());
    expect(await applied()).toMatchObject({ selectedModules: ['apps.demo'], ownWord: '_manifest' });
  });

  it('has its own switch in a setup without any settings, and stays out until the person turns it on', async () => {
    const { user, applied, onPreview } = await open([OWN[0][0]]);
    expect(screen.queryByRole('switch', { name: /^Bring back / })).toBeNull();
    expect(ownSwitch()).not.toBeChecked();
    await user.click(ownSwitch());
    expect(ownSwitch()).toBeChecked();
    await user.click(ownSwitch());
    expect(ownSwitch()).not.toBeChecked();
    await user.click(ownSwitch());
    // The first look asked for nothing of it.
    expect(onPreview.mock.calls[0][1].scope?.selectedModules ?? []).toEqual([]);
    expect(await applied()).toMatchObject({ selectedModules: [], ownWord: '_manifest' });
  });

  it('goes off with the settings, and needs a new yes once they are on again', async () => {
    const { user, applied } = await open([OF_AN_APP, OWN[0][0]]);
    // Without the settings the engine takes nothing of it, which the line says.
    expect(screen.queryByRole('switch', { name: FILES })).toBeNull();
    expect(screen.getByText('You can choose this once the settings are on')).toBeVisible();
    await bringSettings();
    await user.click(ownSwitch());
    await bringSettings();
    expect(await settingsSwitch()).not.toBeChecked();
    expect(screen.queryByRole('switch', { name: FILES })).toBeNull();
    await bringSettings();
    expect(ownSwitch()).not.toBeChecked();
    expect(await applied()).toMatchObject({ selectedModules: ['apps.demo'] });
  });

  it('shows the places on a network below the files, under the same switch', async () => {
    await open([OWN[0][0]], {}, NETWORK_PATHS);
    expect(screen.getAllByRole('switch')).toEqual([ownSwitch()]);
    const group = await ownDetails();
    expect(within(group).getByText('/home/user/.config/notes')).toBeVisible();
    const places = within(within(group).getByRole('list', { name: 'It also checks places on your network or another computer' })).getAllByRole('listitem');
    expect(places).toHaveLength(2);
    expect(places[0]).toHaveTextContent(NETWORK_PATHS[0]);
    // A long place stays whole: what is in its middle can matter.
    expect(places[1]).toHaveTextContent(NETWORK_PATHS[1]);
  });

  it('shows the places on a network also when the setup writes no files itself', async () => {
    const { user, applied, onPreview } = await open([OF_AN_APP], {}, NETWORK_PATHS);
    await bringSettings();
    expect(screen.getByText('This setup checks 2 places on your network')).toBeVisible();
    expect(ownSwitch(PLACES)).not.toBeChecked();
    const group = await ownDetails();
    expect(within(group).getAllByRole('listitem')).toHaveLength(NETWORK_PATHS.length);
    expect(within(group).getByText(NETWORK_PATHS[0])).toBeVisible();
    await closeDialog();
    // The switch is off, so the look names the chosen settings.
    expect(onPreview).toHaveBeenLastCalledWith(profile, expect.objectContaining({ scope: expect.objectContaining({ selectedModules: ['apps.demo'] }) }));
    await user.click(ownSwitch(PLACES));
    expect(await applied()).toMatchObject({ selectedModules: ['apps.demo'], ownWord: '_manifest' });
  });

  it('is on offer in a setup that has only checks on a network', async () => {
    const { applied } = await open([], {}, NETWORK_PATHS);
    expect(screen.getByText('This setup checks 2 places on your network')).toBeVisible();
    expect(ownSwitch(PLACES)).not.toBeChecked();
    expect(await applied()).toMatchObject({ selectedModules: [] });
  });
});
