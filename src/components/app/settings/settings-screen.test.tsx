import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { loadSettings } from '@/settings';
import { SettingsScreen, type SettingsScreenProps } from './settings-screen';

vi.mock('./storage-location', async () => {
  const { Button } = await import('@/components/ui/button');
  return { StorageLocation: ({ onRefused }: { onRefused?: () => void }) => <Button onClick={onRefused}>A folder that is refused later</Button> };
});

const REPORT = 'Endstate 9.9.9\nEngine 9.9.9, the one of Endstate\nWhat went wrong: an invented fault';
const act = {
  onChange: vi.fn(), onStart: vi.fn(), onSafeMode: vi.fn(), onReset: vi.fn(), onRuns: vi.fn(), onSaveSwitch: vi.fn(), onSignOut: vi.fn(),
};

function props(overrides: Partial<SettingsScreenProps> = {}): SettingsScreenProps {
  return {
    settings: loadSettings(),
    onChange: act.onChange,
    saveSwitch: { on: true, busy: false, onChange: act.onSaveSwitch },
    compare: { enabled: false, time: '09:00', autoPush: false, autoPushAvailable: false, manifestAvailable: true, onToggle: vi.fn(), onTimeChange: vi.fn(), onAutoPushToggle: vi.fn() },
    folder: 'C:\\Users\\someone\\Documents\\Endstate\\Profiles',
    cloud: {
      providerKind: 'endstate-cloud', session: 'signed-in', canCopy: true,
      status: { signedIn: true, issuerUrl: 'https://cloud.example.test', email: 'someone@example.test', subscriptionStatus: 'active', quotaUsedBytes: 0, quotaTotalBytes: 1024 ** 3 },
      onSignIn: vi.fn(), onUseCode: vi.fn(), onSeeSaves: vi.fn(), onSignedOut: vi.fn(), onDeleted: vi.fn(),
    },
    engine: { version: '9.9.9', broken: null, isAtWork: false, onStart: act.onStart, onSafeMode: act.onSafeMode },
    onReset: act.onReset,
    onRuns: act.onRuns,
    report: () => REPORT,
    ...overrides,
  };
}
const show = (overrides?: Partial<SettingsScreenProps>) => renderWithProviders(<SettingsScreen {...props(overrides)} />);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('the page of the settings', () => {
  beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('__APP_VERSION__', '1.0.0'); });

  it('settings: has three boxes, and says in each row what is so now and what can be done', async () => {
    show();
    expect(screen.getByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual(['Daily check', 'Your saves', 'Endstate']);

    const daily = within(screen.getByRole('region', { name: 'Daily check' }));
    await userEvent.click(daily.getByRole('switch', { name: 'Keep it up to date' }));
    expect(act.onSaveSwitch).toHaveBeenCalledWith(false);

    const saves = within(screen.getByRole('region', { name: 'Your saves' }));
    expect(saves.getByText('Where they are kept')).toBeInTheDocument();
    expect(saves.getByText('Endstate › Profiles', { exact: false })).toBeInTheDocument();
    expect(saves.getByRole('button', { name: 'Change' })).toBeInTheDocument();
    expect(saves.getByText('Signed in as someone@example.test')).toBeInTheDocument();
    expect(saves.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();

    const own = within(screen.getByRole('region', { name: 'Endstate' }));
    expect(own.getByText(/^Version /)).toBeInTheDocument();
    expect(own.getByRole('button', { name: 'Check for updates' })).toBeInTheDocument();
    expect(own.getByRole('button', { name: 'Make a report' })).toBeInTheDocument();
    // Nothing is wrong, so nothing asks for a new start of the engine.
    expect(screen.queryByText(/cannot use its engine/)).toBeNull();
    expect(screen.queryByText('Safe Mode')).toBeNull();
  });

  it('settings: leaves out what the engine cannot do', () => {
    show({ saveSwitch: null, compare: null, cloud: null });
    expect(screen.getAllByRole('heading', { level: 2 }).map((one) => one.textContent)).toEqual(['Your saves', 'Endstate']);
    expect(screen.queryByText('Endstate Cloud')).toBeNull();
  });

  it('settings: has the parts of the engine behind one row', async () => {
    show();
    expect(screen.queryByText('Engine')).toBeNull();
    await press('Show');
    expect(screen.getByText('Version 9.9.9')).toBeInTheDocument();
    await press('Start it again');
    expect(act.onStart).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('switch', { name: 'Use the engine that is installed on this computer' }));
    expect(act.onChange).toHaveBeenLastCalledWith({ engineMode: 'path' });
    await userEvent.click(screen.getByRole('switch', { name: 'Show details' }));
    expect(act.onChange).toHaveBeenLastCalledWith({ showDetails: true });
    await press('Open');
    expect(act.onRuns).toHaveBeenCalledOnce();
    await press('Reset them');
    expect(act.onReset).toHaveBeenCalledOnce();
    await press('Hide');
    expect(screen.queryByText('Version 9.9.9')).toBeNull();
  });

  it('settings: starts no engine and resets nothing while something runs', async () => {
    show({ engine: { ...props().engine, isAtWork: true } });
    await press('Show');
    expect(screen.getAllByText('Another run has to finish first')).toHaveLength(2);
    for (const name of ['Start it again', 'Reset them']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('aria-disabled', 'true');
      await press(name);
    }
    expect(act.onStart).not.toHaveBeenCalled();
    expect(act.onReset).not.toHaveBeenCalled();
    expect(screen.getByRole('switch', { name: 'Use the engine that is installed on this computer' })).toBeDisabled();
  });

  it('settings: says why the engine cannot be used, with a new try and Safe Mode above everything else', async () => {
    show({ engine: { ...props().engine, broken: 'The engine did not start' } });
    expect(screen.getByText(/Endstate cannot use its engine\. The engine did not start/)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('Until the engine works');
    await press('Try again');
    expect(act.onStart).toHaveBeenCalledOnce();
    await press('Go on without it');
    expect(act.onSafeMode).toHaveBeenCalledOnce();
  });

  it('settings: opens the choice of the folder in its row, and again when the folder is refused after it was closed', async () => {
    show();
    expect(screen.queryByText('A folder that is refused later')).toBeNull();
    await press('Change');
    const choice = screen.getByText('A folder that is refused later');
    expect(choice).toBeVisible();
    await press('Done');
    expect(choice).not.toBeVisible();
    choice.click();
    await waitFor(() => expect(choice).toBeVisible());
    expect(screen.getByRole('button', { name: 'Done' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('settings: shows the whole report before the person copies it', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    show();
    await user.click(screen.getByRole('button', { name: 'Make a report' }));
    const card = within(screen.getByRole('dialog', { name: 'Your report' }));
    expect(card.getByLabelText('The report').textContent).toBe(REPORT);
    expect(writeText).not.toHaveBeenCalled();
    await user.click(card.getByRole('button', { name: 'Copy the report' }));
    expect(writeText).toHaveBeenCalledExactlyOnceWith(REPORT);
    expect(await card.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('settings: says so when the report cannot be copied', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('no'));
    show();
    await user.click(screen.getByRole('button', { name: 'Make a report' }));
    await user.click(screen.getByRole('button', { name: 'Copy the report' }));
    expect(await screen.findByText('It could not be copied. Mark the text and copy it yourself')).toBeInTheDocument();
  });
});
