import { beforeEach, describe, expect, it, vi } from 'vitest';
import { contentsOf } from '@/lib/save-contents';
import { useShowDetails } from '@/lib/use-show-details';
import { render, screen, userEvent, within } from '@/test/test-utils';
import type { ProfileInspectionData, ProfileInspectionSettingsApp } from '@/types';
import { useState } from 'react';
import { AboutSave } from './about-save';

vi.mock('@/lib/use-show-details', () => ({ useShowDetails: vi.fn(() => false) }));
beforeEach(() => vi.mocked(useShowDetails).mockReturnValue(false));

const setting = (name: string, more: Partial<ProfileInspectionSettingsApp> = {}): ProfileInspectionSettingsApp => ({
  id: `settings:${name}`, displayName: name, associationStatus: 'included', ownerId: null, appId: null, appIncluded: true, packageRefs: [],
  moduleIds: [`apps.${name.toLowerCase().replace(/ /g, '-')}`], candidateAppIds: [], capturedEntryCount: 2, ...more,
});
const app = (name: string) => ({ id: `app:${name}`, manifestAppId: name, displayName: name, packageRefs: [`Example.${name}`], hasSettings: false });

const SETTINGS = [
  setting('Sketch'),
  setting('Mixer', { associationStatus: 'not_in_profile', appIncluded: false }),
  setting('Unidentified app settings', { associationStatus: 'unresolved', appIncluded: false }),
  setting('Theme', { associationStatus: 'unresolved', appIncluded: false, moduleIds: ['windows-settings.personalization'] }),
];
const dataOf = (more: Partial<ProfileInspectionData> = {}): ProfileInspectionData => ({
  profile: { name: 'desk', capturedAt: '2026-07-18T12:00:00Z', manifestVersion: 2, manifestPath: 'C:\\Setups\\desk.endstate' },
  summary: { appCount: 2, settingsRowCount: 4, verifiedSettingsAppCount: 2, unidentifiedSettingsRowCount: 2 },
  apps: [app('Sketch'), app('Notes')], settingsApps: SETTINGS, warnings: [], ...more,
});

const about = async (data: ProfileInspectionData | null, more: Partial<Parameters<typeof AboutSave>[0]> = {}) => {
  function Page() {
    const [open, setOpen] = useState(true);
    return <AboutSave name="desk" path="C:\Setups\desk.endstate" contents={data ? contentsOf(data) : undefined} actions={[]} open={open} onClose={() => setOpen(false)} anchor={() => null} {...more} />;
  }
  render(<Page />);
  return screen.findByRole('dialog', { name: 'desk' });
};
/** The names in a group of the dialog, after a press on its title. */
const inGroup = async (dialog: HTMLElement, title: RegExp) => {
  const summary = within(dialog).getByText(title);
  await userEvent.click(summary);
  return Array.from(summary.closest('details')!.querySelectorAll('li')).map((row) => row.textContent);
};

describe('what a save is', () => {
  it('says when it was made, what it holds and where it is', async () => {
    const dialog = await about(dataOf());
    expect(dialog).toHaveTextContent(/Saved 18 Jul.*, \d\d:\d\d/);
    expect(dialog).toHaveTextContent('In it2 apps, the settings of 2 apps, 1 Windows setting');
    expect(dialog).toHaveTextContent('WhereC:\\Setups\\desk.endstate');
  });

  it('keeps settings of the system apart, and says of the others when their app is not known', async () => {
    const dialog = await about(dataOf());
    expect(await inGroup(dialog, /^Settings of apps/)).toEqual(['Sketch', 'MixerIts app is not in this save', 'Unidentified app settingsEndstate does not know which app it belongs to']);
    expect(await inGroup(dialog, /^Windows settings/)).toEqual(['Theme']);
  });

  it('has one row for an app with settings, by the name of the app, also when the engine keeps them in parts under other names', async () => {
    const its = { ownerId: 'app:Sketch', appId: 'app:Sketch' };
    const dialog = await about(dataOf({ settingsApps: [setting('Sketchbook Files', its), setting('Brushes', its), setting('Notes Files', { associationStatus: 'not_in_profile', appIncluded: false })] }));
    expect(await inGroup(dialog, /^Settings of apps/)).toEqual(['Sketch', 'Notes FilesIts app is not in this save']);
    expect(within(dialog).getByText(/^Settings of apps/)).toHaveTextContent(/^Settings of apps, 2$/);
  });

  it.each([
    ['that the engine names', { sourceInventory: { brew: ['example-tool'] } }, undefined, ['example-tool']],
    ['that the app read in a plain file first', { sourceInventory: { brew: ['example-tool'] } }, { brew: ['read-one', 'read-two'] }, ['read-one', 'read-two']],
  ])('lists the packages %s', async (_what, more, read, names) => {
    const dialog = await about(dataOf(more), read && { onReadPackages: vi.fn().mockResolvedValue(read) });
    await screen.findByText(new RegExp(`${names.length} Homebrew package`));
    expect(await inGroup(dialog, /^Homebrew packages/)).toEqual(names);
  });

  it('claims no packages when the list could not be read', async () => {
    const dialog = await about(dataOf(), { onReadPackages: vi.fn().mockRejectedValue(new Error('no')) });
    expect(dialog).not.toHaveTextContent('packages');
  });

  it('says that a file has no date', async () => {
    expect(await about(dataOf({ profile: { ...dataOf().profile, capturedAt: null } }))).toHaveTextContent('The file does not say when');
  });

  it('says that something can be missing only when the engine could not read all of it', async () => {
    const warning = (impact: 'diagnostic' | 'inventory_incomplete') => dataOf({ warnings: [{ code: 'example', message: 'Example message', impact }] });
    expect(await about(warning('inventory_incomplete'))).toHaveTextContent('Endstate could not read everything in this file, so something can be missing here');
  });

  it('keeps a note for a person who looks into a problem behind the setting for it', async () => {
    const dialog = await about(dataOf({ warnings: [{ code: 'example', message: 'Example message', impact: 'diagnostic' }] }));
    expect(dialog).not.toHaveTextContent('can be missing');
    expect(within(dialog).queryByRole('button', { name: 'Configuration details' })).toBeNull();
  });

  it('has the ids and the packages with that setting', async () => {
    vi.mocked(useShowDetails).mockReturnValue(true);
    const dialog = await about(dataOf({ warnings: [{ code: 'example', message: 'Example message', impact: 'diagnostic' }] }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Configuration details' }));
    for (const text of ['Example.Sketch', 'apps.sketch', 'Example message']) expect(within(dialog).getByText(text)).toBeVisible();
  });

  it('says nothing of what a file holds that nobody read, and still offers what a person can do with it', async () => {
    const onPress = vi.fn();
    const dialog = await about(null, { actions: [{ id: 'delete', label: 'Delete it', onPress }] });
    expect(dialog).toHaveTextContent('In itNot known');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete it' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
