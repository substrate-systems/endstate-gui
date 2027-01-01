import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, within } from '@/test/test-utils';
import type { ScheduleNotice } from '@/lib/schedule-notices';
import type { OwnUpdate } from '@/lib/own-update';
import { IntentLanding } from './intent-landing';

function renderLanding(overrides: Partial<React.ComponentProps<typeof IntentLanding>> = {}) {
  const props = { onSelectSave: vi.fn(), onSelectSetup: vi.fn(), onSelectManage: vi.fn(), onNoticeAct: vi.fn(), canManage: true, ...overrides };
  renderWithProviders(<IntentLanding {...props} />);
  return props;
}

const line = (id: string) => screen.getByTestId(`start-line-${id}`);
const doors = () => screen.getAllByRole('button').map((door) => within(door).getByRole('heading').textContent);

describe('the doors of the start screen', () => {
  it('home-first: has three doors in a fixed order, and each opens its screen', async () => {
    const props = renderLanding();
    expect(doors()).toEqual(['Save this computer', 'Set up this computer', 'Manage this computer']);
    await userEvent.click(screen.getByTestId('intent-save'));
    await userEvent.click(screen.getByTestId('intent-setup'));
    await userEvent.click(screen.getByTestId('intent-manage'));
    expect(props.onSelectSave).toHaveBeenCalledTimes(1);
    expect(props.onSelectSetup).toHaveBeenCalledTimes(1);
    expect(props.onSelectManage).toHaveBeenCalledTimes(1);
  });

  it('leaves the door of Manage out for an engine that cannot scan', () => {
    renderLanding({ canManage: false });
    expect(doors()).toEqual(['Save this computer', 'Set up this computer']);
  });

  it('has no door that can be used while the engine does not answer, and offers to start it again', async () => {
    const onTryEngineAgain = vi.fn();
    renderLanding({ engineConnected: false, onTryEngineAgain });
    for (const kind of ['save', 'setup', 'manage']) expect(screen.getByTestId(`intent-${kind}`)).toBeDisabled();
    expect(line('engine')).toHaveTextContent('Endstate cannot use its engine. The settings say why');
    await userEvent.click(within(line('engine')).getByRole('button', { name: 'Try again' }));
    expect(onTryEngineAgain).toHaveBeenCalledTimes(1);
  });

  it('tells a screen reader the name and the text of a door', () => {
    renderLanding();
    expect(screen.getByRole('button', { name: 'Manage this computer' }))
      .toHaveAccessibleDescription('Update your apps, and keep your save up to date');
  });

  it('home-waiting: says on each door what waits behind it, in the place of the number', () => {
    renderLanding({
      saveHasSession: true, openSetup: { title: 'Carry on with desk', text: '5 installed', isOver: true },
      restartLine: 'Restart to finish 1 update', lastUpdateCheck: { checkedAt: '2031-05-04T09:10:00Z', count: 3 },
    });
    expect(screen.getAllByRole('button').map((door) => door.getAttribute('data-testid'))).toEqual(['intent-save', 'intent-setup', 'intent-manage']);
    expect(screen.getByRole('button', { name: 'Save this computer Ready to look at' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set up this computer Results ready' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage this computer Restart to finish 1 update' })).toBeInTheDocument();
    expect(screen.queryByTestId('manage-update-count')).not.toBeInTheDocument();
  });

  it('home-resume: leads back to a setup that the person left open, and says how far it is', async () => {
    const onSelectSetup = vi.fn();
    renderLanding({ onSelectSetup, openSetup: { title: 'Carry on with desk', text: '3 installed, 2 ready to install' } });
    expect(screen.queryByText('Results ready')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Carry on with desk.*3 installed, 2 ready to install$/ }));
    expect(onSelectSetup).toHaveBeenCalledTimes(1);
  });

  it('gives the focus back to the door that the person comes from', () => {
    renderLanding({ cameFrom: 'manage' });
    expect(screen.getByTestId('intent-manage')).toHaveFocus();
  });
});

describe('the number of updates on the door of Manage', () => {
  it('home: shows the number of the last look, and tells its time to a screen reader', () => {
    renderLanding({ lastUpdateCheck: { checkedAt: '2031-05-04T09:10:00Z', count: 3 } });
    expect(screen.getByRole('button', { name: 'Manage this computer 3 apps can be updated' })).toBeInTheDocument();
    expect(screen.getByTestId('manage-update-count')).toHaveTextContent('3');
    expect(screen.getByTestId('intent-manage')).toHaveAccessibleDescription(/Checked at \d\d:\d\d on 4 May 2031$/);
  });

  it.each([null, { checkedAt: '2031-05-04T09:10:00Z', count: 0 }])('shows no number and no zero for %j', (lastUpdateCheck) => {
    renderLanding({ lastUpdateCheck });
    expect(screen.queryByTestId('manage-update-count')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage this computer' })).not.toHaveTextContent('0');
  });
});

describe('a restart that is due', () => {
  const door = () => screen.getByTestId('intent-manage');

  it('asks for no restart while apps are updated', () => {
    renderLanding({ restartLine: 'Restart to finish 1 update', updatingApps: 2 });
    expect(door()).toHaveTextContent('Updating 2 apps');
    expect(door()).not.toHaveTextContent('Restart');
  });

  it('is not there without one', () => {
    renderLanding({ restartLine: null });
    expect(door()).not.toHaveTextContent('Restart');
  });
});

describe('the lines below the doors', () => {
  const notices: ScheduleNotice[] = [
    { id: 'check', tone: 'warn', text: 'The daily check did not finish', at: '2031-05-04T09:00:00Z', act: 'settings' },
    { id: 'upload', tone: 'warn', text: 'Sign in to upload your save', act: 'sign-in' },
  ];

  it('has none without anything to say', () => {
    renderLanding();
    expect(screen.queryByTestId('start-lines')).not.toBeInTheDocument();
  });

  it('home-notices: shows both, and each leads to the place where a person can act', async () => {
    const props = renderLanding({ notices });
    expect(within(screen.getByTestId('start-lines')).getAllByRole('listitem')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Open Settings' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(props.onNoticeAct).toHaveBeenNthCalledWith(1, 'settings');
    expect(props.onNoticeAct).toHaveBeenNthCalledWith(2, 'sign-in');
  });

  it.each([['manage', 'See them'], ['save', 'Save this computer']] as const)('leads from the changes to %s', async (act, name) => {
    const props = renderLanding({ notices: [{ id: 'changes', tone: 'warn', text: 'The daily check found 3 changes', act }] });
    await userEvent.click(within(screen.getByTestId('start-lines')).getByRole('button', { name }));
    expect(props.onNoticeAct).toHaveBeenCalledWith(act);
  });

  it('has no button where a person can only wait', () => {
    renderLanding({ notices: [{ id: 'upload', tone: 'muted', text: 'Upload pending' }] });
    expect(within(screen.getByTestId('start-lines')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('home-update: says that a new version of Endstate is there, after the lines about the save, and its button starts the update', async () => {
    const onPress = vi.fn();
    renderLanding({ notices, ownUpdate: { update: { at: 'found', version: '9.9.9', installs: true }, onPress } });
    expect(within(screen.getByTestId('start-lines')).getAllByRole('listitem')[2]).toBe(line('own-update'));
    expect(line('own-update')).toHaveTextContent('A new version of Endstate is ready');
    expect(line('own-update')).toHaveAttribute('title', 'Version 9.9.9');
    await userEvent.click(screen.getByRole('button', { name: 'Restart to update' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ at: 'found', version: '9.9.9', installs: false }, 'A new version of Endstate is ready', 'Download'],
    [{ at: 'downloading', done: 0, of: 0 }, 'Downloading the new version of Endstate: 0.0 MB', null],
    [{ at: 'downloading', done: 19_922_944, of: 62_914_560 }, 'Downloading the new version of Endstate: 19.0 of 60.0 MB', null],
    [{ at: 'here' }, 'The new version of Endstate is here', 'Restart to update'],
    [{ at: 'waits' }, 'The new version of Endstate is here. It waits until the work of Endstate is done', null],
    [{ at: 'installing' }, 'Installing the new version of Endstate', null],
    [{ at: 'installed' }, 'The new version of Endstate is installed. Close Endstate and open it again', null],
    [{ at: 'not-downloaded' }, 'The new version of Endstate could not be downloaded', 'Try again'],
    [{ at: 'not-installed' }, 'The new version of Endstate could not be installed. Download it instead', 'Download'],
  ] as Array<[OwnUpdate, string, string | null]>)('home-update: says how far the new version is: %j', (update, words, press) => {
    renderLanding({ ownUpdate: { update, onPress: vi.fn() } });
    expect(line('own-update')).toHaveTextContent(press ? `${words} ${press}` : words);
    expect(within(line('own-update')).queryAllByRole('button').map((button) => button.textContent)).toEqual(press ? [press] : []);
  });
});

describe('the start screen', () => {
  it('home: says what is behind each door, in the words of the design', () => {
    renderLanding();
    expect(screen.getByTestId('intent-save')).toHaveTextContent('Save this computer' + 'On your old PC: scan your apps and settings, then save everything as a portable file');
    expect(screen.getByTestId('intent-setup')).toHaveTextContent('Set up this computer' + 'On your new PC: import the saved setup or choose an existing profile to install your apps');
    expect(screen.getByTestId('intent-manage')).toHaveTextContent('Manage this computer' + 'Update your apps, and keep your save up to date');
  });

  it('has a mark for dark and one for light colours, with the same shape', () => {
    const [light, dark] = ['mark-sidebar', 'mark-sidebar-dark'].map((name) => readFileSync(`assets/brand/${name}.svg`, 'utf8'));
    expect(light).toContain('#e6edf3');
    expect(dark).toContain('#1f2937');
    const shape = (svg: string) => svg.replace(/#[0-9a-f]{6}/g, 'colour');
    expect(shape(dark)).toBe(shape(light));
    renderLanding();
    const marks = document.querySelectorAll('img');
    expect([...marks].map((mark) => mark.classList.contains('light:hidden'))).toEqual([true, false]);
  });
});
