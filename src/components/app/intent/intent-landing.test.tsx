import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, within } from '@/test/test-utils';
import type { ScheduleNotice } from '@/lib/schedule-notices';
import { HostOsContext, type HostOs } from '@/lib/host-os';
import { IntentLanding } from './intent-landing';

function renderLanding(overrides: Partial<React.ComponentProps<typeof IntentLanding>> = {}) {
  const props = { onSelectSave: vi.fn(), onSelectSetup: vi.fn(), onSelectManage: vi.fn(), onNoticeAct: vi.fn(), canManage: true, ...overrides };
  renderWithProviders(<IntentLanding {...props} />);
  return props;
}

const doors = () => screen.getAllByRole('button').map((door) => within(door).getByRole('heading').textContent);

describe('the doors of the start screen', () => {
  it('has three doors in a fixed order, and each opens its screen', async () => {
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

  it('has no door that can be used while the engine does not answer', () => {
    renderLanding({ engineConnected: false });
    for (const door of screen.getAllByRole('button')) expect(door).toBeDisabled();
  });

  it('tells a screen reader the name and the text of a door', () => {
    renderLanding();
    expect(screen.getByRole('button', { name: 'Manage this computer' }))
      .toHaveAccessibleDescription('See all your apps, which ones have an update, and what changed since your last save.');
  });

  it('says that work waits behind a door', () => {
    renderLanding({ saveHasSession: true });
    expect(screen.getByRole('button', { name: 'Save this computer Ready to look at' })).toBeInTheDocument();
  });

  it('leads back to a setup that the person left open, and says how far it is', async () => {
    const onSelectSetup = vi.fn();
    renderLanding({ onSelectSetup, openSetup: { title: 'Carry on with desk', text: '3 installed, 2 ready to install' } });
    await userEvent.click(screen.getByRole('button', { name: /^Carry on with desk/ }));
    expect(onSelectSetup).toHaveBeenCalledTimes(1);
  });

  it('gives the focus back to the door that the person comes from', () => {
    renderLanding({ cameFrom: 'manage' });
    expect(screen.getByTestId('intent-manage')).toHaveFocus();
  });
});

describe('the number of updates on the door of Manage', () => {
  it('shows the number of the last look, with its time', () => {
    renderLanding({ lastUpdateCheck: { checkedAt: '2031-05-04T09:10:00Z', count: 3 } });
    expect(screen.getByRole('button', { name: 'Manage this computer 3 apps can be updated' })).toBeInTheDocument();
    // The time is a text and no tooltip, so nobody needs a mouse for it.
    expect(screen.getByText(/^Checked at \d\d:\d\d on 4 May 2031$/)).toBeVisible();
    expect(screen.getByTestId('intent-manage')).toHaveAccessibleDescription(/Checked at .+ on 4 May 2031/);
  });

  it('has no line for the time of a look of today, and still tells it to a screen reader', () => {
    renderLanding({ lastUpdateCheck: { checkedAt: new Date().toISOString(), count: 3 } });
    expect(screen.getByText(/^Checked at \d\d:\d\d$/)).toHaveClass('sr-only');
    expect(screen.getByTestId('intent-manage')).toHaveAccessibleDescription(/Checked at \d\d:\d\d$/);
  });

  it.each([null, { checkedAt: '2031-05-04T09:10:00Z', count: 0 }])('shows no number and no zero for %j', (lastUpdateCheck) => {
    renderLanding({ lastUpdateCheck });
    expect(screen.queryByTestId('manage-update-count')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage this computer' })).not.toHaveTextContent('0');
  });
});

describe('a restart that is due', () => {
  const door = () => screen.getByTestId('intent-manage');

  it('stands in one line on the door of Manage, with and without a number of updates', () => {
    renderLanding({ restartLine: 'Restart the computer to finish 1 update' });
    expect(screen.getByText('Restart the computer to finish 1 update')).toBeVisible();
    expect(door()).toHaveAccessibleDescription(/Restart the computer to finish 1 update$/);
    expect(screen.queryByTestId('manage-update-count')).not.toBeInTheDocument();
  });

  it('leaves the time of the check beside the number', () => {
    renderLanding({ restartLine: 'Restart the computer to finish 2 updates', lastUpdateCheck: { checkedAt: '2031-05-04T09:10:00Z', count: 3 } });
    expect(door()).toHaveAccessibleDescription(/Restart the computer to finish 2 updates Checked at .+ on 4 May 2031$/);
    expect(screen.getByTestId('manage-update-count')).toHaveTextContent('3');
  });

  it('asks for no restart while apps are updated', () => {
    renderLanding({ restartLine: 'Restart the computer to finish 1 update', updatingApps: 2 });
    expect(door()).toHaveTextContent('Updating 2 apps');
    expect(door()).not.toHaveTextContent('Restart');
  });

  it('is not there without one', () => {
    renderLanding({ restartLine: null });
    expect(door()).not.toHaveTextContent('Restart');
  });
});

describe('the lines about the daily check and uploads', () => {
  const notices: ScheduleNotice[] = [
    { id: 'check', tone: 'warn', text: 'The daily check did not finish', at: '2031-05-04T09:00:00Z', act: 'settings' },
    { id: 'upload', tone: 'warn', text: 'Sign in required to upload', act: 'sign-in' },
  ];

  it('has none without anything to say', () => {
    renderLanding();
    expect(screen.queryByTestId('schedule-notices')).not.toBeInTheDocument();
  });

  it('shows both, and each leads to the place where a person can act', async () => {
    const props = renderLanding({ notices });
    expect(within(screen.getByTestId('schedule-notices')).getAllByRole('listitem')).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'Open Settings' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(props.onNoticeAct).toHaveBeenNthCalledWith(1, 'settings');
    expect(props.onNoticeAct).toHaveBeenNthCalledWith(2, 'sign-in');
  });

  it.each([['manage', 'See them'], ['save', 'Save this computer']] as const)('leads from the changes to %s', async (act, name) => {
    const props = renderLanding({ notices: [{ id: 'changes', tone: 'warn', text: 'The daily check found 3 changes', act }] });
    await userEvent.click(within(screen.getByTestId('schedule-notices')).getByRole('button', { name }));
    expect(props.onNoticeAct).toHaveBeenCalledWith(act);
  });

  it('has no button where a person can only wait', () => {
    renderLanding({ notices: [{ id: 'upload', tone: 'muted', text: 'Upload pending' }] });
    expect(within(screen.getByTestId('schedule-notices')).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('the start screen', () => {
  it.each<HostOs | null>(['windows', 'linux', null])('says in plain words what Save and Set up do (%s)', (os) => {
    renderWithProviders(<HostOsContext.Provider value={os}><IntentLanding onSelectSave={vi.fn()} onSelectSetup={vi.fn()} onSelectManage={vi.fn()} canManage saveHasSession /></HostOsContext.Provider>);
    expect(screen.getByTestId('intent-save')).toHaveTextContent('Save this computer' + 'Put your apps and their settings in one file. You can set up another computer from it.' + 'Ready to look at');
    expect(screen.getByTestId('intent-setup')).toHaveTextContent('Set up this computer' + 'Choose a save, from this computer or another one, to get its apps and settings here.');
    expect(document.body).not.toHaveTextContent(/\b(import|profile|scan|capture|PC|Windows)\b/i);
  });

  it('has a mark for dark and one for light colours, with the same shape', () => {
    const [light, dark] = ['mark-sidebar', 'mark-sidebar-dark'].map((name) => readFileSync(`assets/brand/${name}.svg`, 'utf8'));
    expect(light).toContain('#e6edf3');
    expect(dark).toContain('#1f2937');
    const shape = (svg: string) => svg.replace(/#[0-9a-f]{6}/g, 'colour');
    expect(shape(dark)).toBe(shape(light));
    renderLanding();
    const marks = document.querySelectorAll('img');
    expect([...marks].map((mark) => mark.className.includes('[.light_&]:hidden'))).toEqual([true, false]);
  });
});
