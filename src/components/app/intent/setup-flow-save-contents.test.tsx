/** What a save holds shows before anything is chosen, and stays in sight from the list of saves to the run. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscoveredProfile } from '../../../file-discovery';
import { forgetKnownApps, rememberApps } from '../../../lib/known-apps';
import { forgetContents } from '../../../lib/save-contents';
import type { AppEvent } from '../../../lib/apply-utils';
import type { ProfileInspectionData } from '../../../types';
import { looks } from '../../../test/fake-look';
import { aboutSave, bringSettings, openAbout, openSetup, rowOf, showList, startButton } from '../../../test/setup-flow';
import { renderWithProviders, screen, userEvent, waitFor, within } from '../../../test/test-utils';
import { SetupFlow } from './setup-flow';

const PNG = 'data:image/png;base64,AAAA';
const OTHER_PNG = 'data:image/png;base64,BBBB';
const desk: DiscoveredProfile = { name: 'desk.endstate', path: 'C:\\Setups\\desk.endstate', modified: 1 };
const laptop: DiscoveredProfile = { name: 'laptop.endstate', path: 'C:\\Setups\\laptop.endstate', modified: 1 };

const inspection = (path: string, apps: Array<{ name: string; icon?: string; maker?: string; description?: string }>): ProfileInspectionData => ({
  profile: { name: 'desk', capturedAt: '2026-12-14T12:00:00Z', manifestVersion: 1, manifestPath: path },
  summary: { appCount: apps.length, settingsRowCount: 0, verifiedSettingsAppCount: 0, unidentifiedSettingsRowCount: 0 },
  apps: apps.map(({ name, ...look }) => ({ id: `app:${name}`, manifestAppId: name.toLowerCase(), displayName: name, packageRefs: [`Example.${name}`], hasSettings: false, ...look })),
  settingsApps: [], warnings: [],
});
const APPS = [{ name: 'Mixer', icon: PNG, maker: 'Example Sound' }, { name: 'Notes', maker: 'Example Text', description: 'Writes things down' }];

const answer = { dryRun: true, appEvents: [], actions: APPS.map(({ name }) => ({ id: name.toLowerCase(), ref: `Example.${name}`, name, driver: 'winget', status: 'to_install' })) };

const props = (more: Partial<Parameters<typeof SetupFlow>[0]> = {}): Parameters<typeof SetupFlow>[0] => ({
  profiles: [desk],
  onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue([]), onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(),
  isRunning: false, setupProgress: null, liveAppEvents: [],
  onPreview: looks(() => answer), onApply: vi.fn(),
  profileInspectionSupported: true, onInspectProfile: vi.fn(async (path: string) => inspection(path, APPS)),
  ...more,
});
const card = (name: string) => screen.getByTestId(`profile-card-${name}`);
const tiles = () => Array.from(document.querySelectorAll<HTMLElement>('[data-app]'));
const looksOf = () => Object.fromEntries(tiles().map((tile) => [tile.getAttribute('aria-label')!.split(',')[0], tile.dataset.look]));
const iconOfTile = (name: string) => tiles().find((tile) => tile.getAttribute('aria-label')!.startsWith(name))!.querySelector('img')?.getAttribute('src') ?? null;

// In the year of the saves, so that their dates have no year.
beforeEach(() => { vi.setSystemTime(new Date(2026, 11, 20, 12)); forgetContents(); forgetKnownApps(); });
afterEach(() => { vi.useRealTimers(); });

describe('the list of saves', () => {
  it('setup-from: opens the card of a save beside its row, and does with the file what the person chooses there', async () => {
    const onPushProfileToCloud = vi.fn();
    const onPreview = vi.fn(looks(() => answer));
    const at = props({ profiles: [desk, laptop], onPreview, onPushProfileToCloud, hostedBackupSupported: true, hostedBackupSignedIn: true, cloudStorageKnown: true, hostedBackupProviderKind: 'endstate-cloud', hostedBackupSubscriptionStatus: 'active', onOpenHostedBackup: vi.fn() });
    renderWithProviders(<SetupFlow {...at} />);
    await waitFor(() => expect(card('desk.endstate')).toHaveTextContent('2 apps'));
    const dialog = await openAbout('desk.endstate');
    expect(dialog).toHaveTextContent('In it2 apps');
    expect(dialog).toHaveTextContent(desk.path);
    await userEvent.keyboard('{Escape}');
    expect(within(card('desk.endstate')).getByRole('button', { name: 'About desk' })).toHaveFocus();
    await aboutSave('desk.endstate', 'Copy to Endstate Cloud');
    expect(onPushProfileToCloud).toHaveBeenCalledWith(desk.path, desk.name);
    await aboutSave('laptop.endstate', 'Delete it');
    expect(at.onDeleteProfile).toHaveBeenCalledWith(laptop.path, laptop.name);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onPreview).not.toHaveBeenCalled();
  });

  it('shows of each save its name without the ending, its apps and its day, and starts no look', async () => {
    const at = props({ profiles: [desk, laptop] });
    renderWithProviders(<SetupFlow {...at} />);
    await waitFor(() => expect(card('laptop.endstate')).toHaveTextContent(/^laptop2 apps, saved 14 DecAbout$/));
    expect(card('desk.endstate')).toHaveTextContent(/^desk2 apps, saved 14 DecAbout$/);
    expect(card('desk.endstate').querySelector('img')).toHaveAttribute('src', PNG);
  });

  it('keeps the ending where two saves would have one name', () => {
    renderWithProviders(<SetupFlow {...props({ profiles: [desk, { name: 'desk', path: 'C:\\Setups\\desk.jsonc' }] })} />);
    expect(card('desk.endstate')).toHaveTextContent('desk.endstate');
  });

  it('reads one file at a time, and each file once while it is the same', async () => {
    let atWork = 0;
    let most = 0;
    const onInspectProfile = vi.fn(async (path: string) => { most = Math.max(most, atWork += 1); await Promise.resolve(); atWork -= 1; return inspection(path, APPS); });
    const at = props({ profiles: [desk, laptop], onInspectProfile });
    const { rerender } = renderWithProviders(<SetupFlow {...at} />);
    await waitFor(() => expect(card('laptop.endstate')).toHaveTextContent('2 apps'));
    expect(most).toBe(1);
    rerender(<SetupFlow {...at} profiles={[{ ...desk }, { ...laptop, modified: 2 }]} />);
    await waitFor(() => expect(onInspectProfile).toHaveBeenCalledTimes(3));
    expect(onInspectProfile.mock.calls.map(([path]) => path)).toEqual([desk.path, laptop.path, laptop.path]);
  });

  it.each([
    ['the engine cannot read it', { onInspectProfile: vi.fn().mockRejectedValue(new Error('no')) }],
    ['the engine is too old to look inside', { profileInspectionSupported: false }],
  ])('shows only the name when %s, and the save still opens', async (_why, more) => {
    renderWithProviders(<SetupFlow {...props(more)} />);
    await openSetup('desk.endstate');
    expect(await startButton()).toHaveTextContent('Install 2 apps');
  });

  it('shows a save whose file is only online, with what to do first and nothing to press', () => {
    renderWithProviders(<SetupFlow {...props({ profiles: [{ ...desk, availability: 'online-only' }] })} />);
    expect(within(card('desk.endstate')).getByText('Only online. Make it available on this computer in your sync app first.')).toBeVisible();
    expect(within(card('desk.endstate')).queryByRole('button')).toBeNull();
  });

  it('shows a save file that the engine refuses, with the reason and only a way to delete it', async () => {
    const at = props({ profiles: [{ ...desk, problem: 'The stand-in engine does not take this file.' }] });
    renderWithProviders(<SetupFlow {...at} />);
    expect(within(card('desk.endstate')).getByText('The stand-in engine does not take this file.')).toBeVisible();
    const [button, ...others] = within(card('desk.endstate')).getAllByRole('button');
    expect(others).toEqual([]);
    await userEvent.click(button);
    expect(at.onDeleteProfile).toHaveBeenCalledWith(desk.path, desk.name);
    expect(at.onInspectProfile).not.toHaveBeenCalled();
  });

  it('looks again when the person comes back to the window, and not while something runs', async () => {
    const at = props();
    const { rerender } = renderWithProviders(<SetupFlow {...at} />);
    window.dispatchEvent(new Event('focus'));
    expect(at.onRefreshProfiles).toHaveBeenCalledTimes(1);
    rerender(<SetupFlow {...at} isRunning />);
    window.dispatchEvent(new Event('focus'));
    expect(at.onRefreshProfiles).toHaveBeenCalledTimes(1);
  });
});

describe('the board of a save', () => {
  /** Opens the save, and holds the answer of the look until `end`. */
  const open = async (more: Partial<Parameters<typeof SetupFlow>[0]> = {}) => {
    let end = () => {};
    const held = new Promise<void>((resolve) => { end = resolve; });
    const at = props({ onPreview: looks(async () => { await held; return answer; }), ...more });
    const view = renderWithProviders(<SetupFlow {...at} />);
    await waitFor(() => expect(card('desk.endstate')).toHaveTextContent('2 apps'));
    await openSetup('desk.endstate');
    return { end, at, view };
  };
  const event = (app: string): AppEvent => ({ app, action: 'To install', statusKey: 'to_install' });

  it('has all apps at once, and each becomes bright when the engine looked at it. The newest has the ring', async () => {
    const { end, at, view } = await open();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Looking at this computer');
    expect(screen.getByText('From desk, saved 14 Dec')).toBeVisible();
    expect(looksOf()).toEqual({ Mixer: 'wait', Notes: 'wait' });
    expect(tiles().every((tile) => (tile as HTMLButtonElement).disabled)).toBe(true);
    view.rerender(<SetupFlow {...at} liveAppEvents={[event('Example.Notes')]} />);
    expect(looksOf()).toEqual({ Mixer: 'wait', Notes: 'busy' });
    // Most answers come at the end, so no number says how far the look is.
    expect(document.body).not.toHaveTextContent(/looked at/);
    view.rerender(<SetupFlow {...at} liveAppEvents={[event('Example.Notes'), event('Example.Mixer')]} />);
    expect(looksOf()).toEqual({ Mixer: 'busy', Notes: 'plain' });
    const tile = tiles()[0];
    end();
    await startButton();
    expect(looksOf()).toEqual({ Mixer: 'plain', Notes: 'plain' });
    // The same element, so that nothing on the board flashes or jumps.
    expect(tiles()[0]).toBe(tile);
    expect(screen.getByText('From desk, saved 14 Dec')).toBeVisible();
  });

  it('shows the apps as the engine names them when nobody could read the save', async () => {
    const at = props({ profileInspectionSupported: false, onPreview: () => new Promise(() => {}) });
    const { rerender } = renderWithProviders(<SetupFlow {...at} />);
    await openSetup('desk.endstate');
    expect(tiles()).toEqual([]);
    rerender(<SetupFlow {...at} liveAppEvents={[{ ...event('Example.Notes'), name: 'Notes' }]} />);
    expect(looksOf()).toEqual({ Notes: 'busy' });
  });

  it('has the icons of the save, then those that Endstate saw on this computer', async () => {
    rememberApps([{ source: 'winget', ref: 'Example.Notes', name: 'Notes', icon: OTHER_PNG }]);
    const { end } = await open();
    end();
    await startButton();
    expect(iconOfTile('Mixer')).toBe(PNG);
    expect(iconOfTile('Notes')).toBe(OTHER_PNG);
  });

  it('says in the list what an app is, and names its package at the end of the row', async () => {
    const { end } = await open();
    end();
    await startButton();
    await showList();
    expect(rowOf('Notes')).toHaveTextContent(/NotesWrites things downPackage: Example\.Notes$/);
    expect(rowOf('Mixer')).toHaveTextContent(/MixerExample SoundPackage: Example\.Mixer$/);
  });

  it('says of what day the settings are, before they come and once they come', async () => {
    const configResolutions = [{ captureId: 'one', moduleId: 'apps.mixer', configSetId: 'preferences', targetCandidates: [], resolution: 'direct', status: 'planned', reason: null, migrationPath: [], resolvedTargets: [], label: 'Set', message: '', remediation: null }];
    renderWithProviders(<SetupFlow {...props({ onPreview: looks(() => ({ ...answer, configResolutions })) })} />);
    await openSetup('desk.endstate');
    expect(await screen.findByText('Bring back the settings of 1 app')).toBeVisible();
    expect(screen.getByText('The ones from 14 Dec. Off until you turn it on')).toBeVisible();
    await bringSettings();
    expect(screen.getByText(/^From the save of 14 Dec/)).toBeVisible();
    expect(screen.getByText(/saved 14 Dec/)).toBeVisible();
  });

  it('opens the next save at once while the look at the last one still ends', async () => {
    let end = () => {};
    const held = new Promise<void>((resolve) => { end = resolve; });
    const onPreview = vi.fn().mockImplementationOnce(async () => { await held; return answer; }).mockResolvedValue(answer);
    const { at, view } = await open({ profiles: [desk, laptop], onPreview: looks(onPreview) });
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Set up from what?');
    view.rerender(<SetupFlow {...at} isRunning liveAppEvents={[event('Example.Notes')]} />);

    await openSetup('laptop.endstate');
    expect(screen.getByText('Endstate still ends the last look')).toBeVisible();
    // What the engine still says is about the other save.
    await waitFor(() => expect(looksOf()).toEqual({ Mixer: 'wait', Notes: 'wait' }));
    expect(onPreview).toHaveBeenCalledTimes(1);
    view.rerender(<SetupFlow {...at} />);
    end();
    await startButton();
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(screen.getByText('From laptop, saved 14 Dec')).toBeVisible();
  });

  it('starts no look for a save that the person left before its turn', async () => {
    let end = () => {};
    const held = new Promise<void>((resolve) => { end = resolve; });
    const onPreview = vi.fn().mockImplementationOnce(async () => { await held; return answer; }).mockResolvedValue(answer);
    await open({ profiles: [desk, laptop], onPreview: looks(onPreview) });
    const back = () => userEvent.click(screen.getByTestId('setup-flow-back'));
    await back();
    await openSetup('laptop.endstate');
    await back();
    expect(screen.getByText(/^Endstate still ends the last look/)).toBeVisible();
    end();
    await waitFor(() => expect(screen.queryByText(/still ends the last look/)).toBeNull());
    expect(onPreview).toHaveBeenCalledTimes(1);
    await openSetup('laptop.endstate');
    await startButton();
    expect(onPreview).toHaveBeenCalledTimes(2);
  });
});
