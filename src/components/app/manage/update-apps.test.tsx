import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import type { ManageScene } from '@/e2e/mock-manage';
import { runEndstateStreaming } from '@/e2e/mock-engine';
import type { UpdateScene } from '@/e2e/mock-updates';
import { computerState } from '@/lib/computer-state';
import type { AppSettings } from '@/settings';
import { ManageScreen, type ManageScreenProps } from './manage-screen';

const globals = window as any;

beforeEach(() => {
  globals.__ENDSTATE_MOCK_ENGINE__ = { runEndstateStreaming };
  globals.__ENDSTATE_E2E_FILES__ = {};
  globals.__ENDSTATE_E2E_COMMANDS__ = [];
});
afterEach(async () => {
  // A run that a test leaves open would keep the next screen from looking.
  globals.__ENDSTATE_E2E_STEPS__ = false;
  await waitFor(async () => {
    await act(async () => globals.__endstate_e2e_step?.());
    expect(computerState().underWay).toBe(0);
  });
  vi.restoreAllMocks();
  for (const key of Object.keys(globals)) if (key.startsWith('__ENDSTATE_') || key.startsWith('__endstate_')) delete globals[key];
});

function open(updates: UpdateScene, { scene = 'usual', slow = false, ...more }: Partial<ManageScreenProps> & { scene?: ManageScene; slow?: boolean } = {}) {
  globals.__ENDSTATE_E2E_MANAGE__ = scene;
  globals.__ENDSTATE_E2E_UPDATES__ = updates;
  globals.__ENDSTATE_E2E_STEPS__ = slow;
  const props: ManageScreenProps = {
    settings: {} as AppSettings, open: true, atStart: false, canLookForUpdates: true, canUpdate: true, keepsSaves: false, save: 'C:/saves/example.zip', saveMark: '',
    dailyCheck: null, saveSwitch: null, onChecked: vi.fn(), onRunning: vi.fn(), onRestarts: vi.fn(), history: false, onHistory: vi.fn(), onSave: vi.fn(), onBack: vi.fn(), ...more,
  };
  const { rerender, unmount } = renderWithProviders(<ManageScreen {...props} />);
  return { ...props, unmount, set: (later: Partial<ManageScreenProps>) => rerender(<ManageScreen {...props} {...later} />) };
}

/** Waits for the title. A search by role would read the style of each of the many tiles again and again. */
const heading = (text: string) => waitFor(() => {
  const title = document.querySelector('h1')!;
  expect(title.textContent).toBe(text);
  return title;
});
const button = (text: string) => {
  const found = Array.from(document.querySelectorAll('button')).find((one) => one.textContent === text);
  if (!found) throw new Error(`No button "${text}"`);
  return found;
};
const hasButton = (text: string) => Array.from(document.querySelectorAll('button')).some((one) => one.textContent === text);
const press = (text: string) => userEvent.click(button(text));
const enabled = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-app]:not(:disabled)'));
const tile = (name: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-app]')).find((one) => one.getAttribute('aria-label')!.startsWith(name))!;
const step = () => act(async () => { globals.__endstate_e2e_step(); await new Promise((resolve) => setTimeout(resolve, 0)); });
const commands = (name: string) => globals.__ENDSTATE_E2E_COMMANDS__.filter((one: any) => one.command === name).length;
/** The lines under the names in the preview or the results. */
const notes = () => Array.from(document.querySelectorAll('section li p:last-child')).map((note) => note.textContent);
const groups = () => Array.from(document.querySelectorAll('section')).map((section) => section.getAttribute('aria-label'));

describe('choosing what to update', () => {
  it('shows nothing of it with an engine that cannot update apps', async () => {
    open('work', { canUpdate: false });
    await heading('7 apps can be updated');
    expect(screen.queryByTestId('manage-actions')).not.toBeInTheDocument();
    await userEvent.click(tile('Cedar Notes'));
    expect(within(screen.getByRole('dialog')).queryByText('Update this app')).not.toBeInTheDocument();
  });

  it('offers nothing when no app has an update', async () => {
    open('work', { scene: 'up_to_date' });
    await heading('Everything is up to date');
    expect(screen.queryByRole('button', { name: /^Update \d/ })).not.toBeInTheDocument();
  });

  it('lets a person pick only apps with an update, and Escape leaves it', async () => {
    const { onBack } = open('work');
    await heading('7 apps can be updated');
    await press('Pick several');
    expect(await heading('Pick some apps')).toHaveFocus();
    expect(enabled()).toHaveLength(7);
    expect(button('Update')).toBeDisabled();

    await userEvent.click(tile('Cedar Notes'));
    await userEvent.click(tile('Opal Mail'));
    await heading('2 apps picked');
    expect(tile('Cedar Notes')).toHaveAttribute('aria-pressed', 'true');
    expect(tile('Harbour Chat')).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(tile('Cedar Notes'));
    await heading('1 app picked');

    await press('Pick all 7');
    await heading('7 apps picked');
    await userEvent.keyboard('{Escape}');
    await heading('7 apps can be updated');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('does not count a picked app whose update is gone after a new look', async () => {
    const { set } = open('work');
    await heading('7 apps can be updated');
    await press('Pick several');
    await press('Pick all 7');
    await heading('7 apps picked');
    // Another program updated one of them meanwhile.
    globals.__endstate_e2e_updated = new Map([['Example.CedarNotes', '11.0']]);
    set({ saveMark: 'another save' });
    await heading('6 apps picked');
    expect(hasButton('Pick all 6')).toBe(false);
    await press('Update 6 apps');
    await heading('Ready to update 6 apps');
  });

  it('names the app of another run as its tile does, while this run waits for it', async () => {
    open('waits_for_app', { slow: true });
    await heading('7 apps can be updated');
    await press('Pick several');
    await userEvent.click(tile('Cedar Notes'));
    await press('Update 1 app');
    await heading('Ready to update 1 app');
    await press('Update now');
    expect(await screen.findByText(/^Waiting for the update of “Harbour Chat”, running since /)).toBeInTheDocument();
  });

  it('picks with the keyboard alone', async () => {
    open('work');
    await heading('7 apps can be updated');
    await press('Pick several');
    enabled()[0].focus();
    await userEvent.keyboard(' {ArrowRight} ');
    await heading('2 apps picked');
    expect(enabled().slice(0, 3).map((one) => one.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'false']);
  });

  it('shows the list for the picked apps only, and updates nothing before the second press', async () => {
    open('work');
    await heading('7 apps can be updated');
    await press('Pick several');
    await userEvent.click(tile('Cedar Notes'));
    await userEvent.click(tile('Opal Mail'));
    await press('Update 2 apps');
    expect(await heading('Ready to update 2 apps')).toHaveFocus();
    expect(groups()).toEqual(['Will be updated, 2']);
    expect(commands('install-updates')).toBe(1);
    await press('Cancel');
    await heading('7 apps can be updated');
    expect(commands('install-updates')).toBe(1);
  });

  it('updates one app from its card', async () => {
    open('work');
    await heading('7 apps can be updated');
    await userEvent.click(tile('Opal Mail'));
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Update this app'));
    await heading('Ready to update 1 app');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Opal Mail')).toBeInTheDocument();
  });

  it('has no button for an app that stays on its version', async () => {
    open('work');
    await heading('7 apps can be updated');
    const held = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-app]')).find((one) => /stays on/.test(one.getAttribute('aria-label')!))!;
    await userEvent.click(held);
    expect(within(screen.getByRole('dialog')).queryByText('Update this app')).not.toBeInTheDocument();
  });
});

describe('an update whose new version nobody can say', () => {
  it('is named beside the button for all updates, and is not among them', async () => {
    open('work', { scene: 'unread_version' });
    await heading('6 apps can be updated');
    const line = screen.getByTestId('manage-left-out');
    expect(line).toHaveTextContent(/^Left out: “.+”\. Endstate couldn't read the new version\.$/);
    const name = /“(.+)”/.exec(line.textContent!)![1];
    await userEvent.click(tile(name));
    expect(screen.getByRole('dialog')).toHaveTextContent("Endstate couldn't read the new version");
    expect(within(screen.getByRole('dialog')).queryByText('Update this app')).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await press('Pick several');
    expect(tile(name)).toBeDisabled();
    expect(tile(name).querySelector('[data-mark$="picked"]')).toBeNull();
    expect(screen.getByTestId('manage-left-out')).toBeInTheDocument();
    await press('Pick all 6');
    await press('Update 6 apps');
    await heading('Ready to update 6 apps');
    expect(screen.queryByText(name)).not.toBeInTheDocument();
    expect(screen.queryByTestId('manage-left-out')).not.toBeInTheDocument();
  });

  it('names three of them, and the rest behind a button', async () => {
    open('work', { scene: 'unread_versions' });
    await heading('2 apps can be updated');
    const line = screen.getByTestId('manage-left-out');
    expect(line).toHaveTextContent(/^Left out: “[^”]+”, “[^”]+”, “[^”]+” and 2 more\. Endstate couldn't read the new version\.$/);
    const more = button('and 2 more');
    more.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = screen.getByRole('dialog', { name: '5 apps left out' });
    expect(dialog).toHaveAccessibleDescription("Endstate couldn't read the new version");
    const names = within(dialog).getAllByRole('listitem').map((item) => item.textContent!);
    expect(names).toHaveLength(5);
    // Each of them says on its tile and card why it is left out.
    for (const name of names) expect(tile(name).getAttribute('aria-label')).toMatch(/Endstate couldn't read the new version/);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(more).toHaveFocus();
    await heading('2 apps can be updated');
  });

  it('says so when it is the only one, and has no button for it', async () => {
    open('work', { scene: 'only_unread_version' });
    await heading('1 app cannot be updated now');
    expect(screen.queryByRole('button', { name: /^Update \d/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByText("Endstate couldn't read the new version")).toBeInTheDocument();
  });
});

describe('the list before the run', () => {
  it('says how often the system asks, and about which apps', async () => {
    open('questions');
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    expect(screen.getByText(/usually asks for your yes 2 times/)).toBeInTheDocument();
    expect(screen.getByText('Cedar Notes').closest('li')).toHaveTextContent(/asks$/);
    expect(screen.getByText('Harbour Chat').closest('li')).toHaveTextContent(/may ask$/);
  });

  it('has no button to start when nothing can be updated', async () => {
    open('nothing', { scene: 'few' });
    await heading('1 app can be updated');
    await press('Update 1 app');
    await heading('Nothing can be updated now');
    expect(screen.getByText(/ is open\. Close it, then try again\.$/)).toBeInTheDocument();
    expect(hasButton('Update now')).toBe(false);
    globals.__ENDSTATE_E2E_UPDATES__ = 'work';
    await press('Check again');
    await heading('Ready to update 1 app');
  });

  it('updates none of the apps that stay as they are', async () => {
    open('trouble');
    const sent: string[][] = [];
    globals.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: (settings: AppSettings, command: string, args: string[], ...rest: [any, any]) => {
        if (command === 'install-updates') sent.push(JSON.parse(globals.__ENDSTATE_E2E_FILES__[args[args.indexOf('--from') + 1]]).updates.map((update: any) => update.ref));
        return runEndstateStreaming(settings, command, args, ...rest);
      },
    };
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 6 apps');
    expect(groups()).toEqual(['Will be updated, 6', 'Stay as they are, 1']);
    await press('Update now');
    await heading('2 apps did not update');
    expect(sent).toEqual([expect.arrayContaining(['Example.CedarNotes']), sent[0].filter((ref) => ref !== 'Example.CedarNotes')]);
    expect(sent[1]).toHaveLength(6);
  });

  it('names an installer that still runs, and starts nothing', async () => {
    const { onRunning } = open('installer_running');
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Nothing was updated');
    expect(screen.getByTestId('manage-problem')).toHaveTextContent(
      /^“Example Paint” was still being updated, since \d\d:00 on 1 Jan 2025\. A large app can take long\. If Windows asks for your yes or its installer shows a window, answer it there\.$/,
    );
    expect(onRunning).not.toHaveBeenCalledWith(7);
    await press('Back to your apps');
    await heading('7 apps can be updated');
  });
});

describe('the run', () => {
  it('keeps the filter and the search of the person while the apps update, and gives all apps back when nothing is left of them', async () => {
    open('questions', { slow: true });
    await heading('7 apps can be updated');
    await press('List');
    await press('Updates');
    await userEvent.type(screen.getByRole('searchbox'), 'r');
    const inSight = () => enabled().map((app) => app.getAttribute('aria-label')!.split(', ')[0]).sort();
    const before = inSight();
    expect(before.length).toBeGreaterThan(0);
    await userEvent.click(button('Icons'));
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    await press('Update now');
    await heading('Updating 7 apps');
    expect(screen.getByRole('searchbox')).toHaveValue('r');
    await press('List');
    expect(button('Updates')).toHaveAttribute('aria-pressed', 'true');
    expect(inSight()).toEqual(before);
    // The person can still look at the others.
    await press('All');
    expect(inSight().length).toBeGreaterThan(before.length);
  });

  it('says where it is, what the system asks, and what became of each app', async () => {
    const { onRunning, onChecked } = open('questions', { slow: true });
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    const looks = commands('scan');
    await press('Update now');
    expect(await heading('Updating 7 apps')).toHaveFocus();
    expect(onRunning).toHaveBeenLastCalledWith(7);
    // The number on the start screen would be from before this run.
    expect(onChecked).toHaveBeenLastCalledWith(null);
    expect(screen.getByText('7 left. You can keep using your computer.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('manage-run-line')).toHaveTextContent('Updating “Cedar Notes”. Windows may ask for your yes.'));
    expect(tile('Cedar Notes')).toHaveAccessibleName('Cedar Notes, updating');
    expect(tile('Harbour Chat')).toHaveAccessibleName('Harbour Chat, waits');
    // The run made the last look old, so nothing of it stands here but the names.
    expect(document.body.textContent).not.toMatch(/since|can be updated|as you saved|not checked/);
    await userEvent.click(tile('Harbour Chat'));
    expect(screen.getByRole('dialog')).toHaveTextContent(/^Harbour Chat.*Waits/);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/version|2\.1/);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(groups()[0]).toBe('In this update, 7');
    expect(groups()[1]).toMatch(/^Other apps, \d+$/);
    expect(document.body.textContent).not.toMatch(/New version|Newer|Gone|Stays on|From its maker|Not checked/);
    await userEvent.click(screen.getByRole('button', { name: 'Icons' }));
    // No second look and no second run while this one goes on.
    expect(hasButton('Check again')).toBe(false);
    expect(hasButton('Pick several')).toBe(false);

    await step();
    await waitFor(() => expect(screen.getByTestId('manage-run-line')).toHaveTextContent('Updating “Harbour Chat”. Windows may ask for your yes.'));
    expect(tile('Cedar Notes')).toHaveAccessibleName('Cedar Notes, not updated');
    await step();
    await waitFor(() => expect(screen.getByTestId('manage-run-line')).toHaveTextContent('Updating “Iris Recorder”'));
    expect(tile('Harbour Chat')).toHaveAccessibleName('Harbour Chat, done');
    expect(screen.getByText('5 left. You can keep using your computer.')).toBeInTheDocument();
    expect(commands('scan')).toBe(looks);

    for (let left = 5; left > 0; left--) await step();
    expect(await heading('6 apps updated')).toHaveFocus();
    // The save takes in the versions of the apps that updated themselves, too.
    expect(groups()).toEqual(['Did not get your yes, 1', 'Updated, 6', 'Also new in your save, 4']);
    expect(onRunning).toHaveBeenLastCalledWith(0);
    // The versions are others now, so the screen looks again behind the results.
    await waitFor(() => expect(commands('scan')).toBe(looks + 1));

    await press('Ask again');
    await heading('Updating 1 app');
    await step();
    await heading('7 apps updated');
    expect(groups()).toEqual(['Updated, 7', 'Also new in your save, 4']);
    await press('Done');
    // Some apps of this computer have no answer about updates.
    await heading('No updates found');
  });

  it('goes on when the person leaves, and is there when they come back', async () => {
    const { set } = open('work', { slow: true });
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    await press('Update now');
    await heading('Updating 7 apps');
    set({ open: false });
    await step();
    set({ open: true });
    await heading('Updating 7 apps');
    expect(screen.getByText('6 left. You can keep using your computer.')).toBeInTheDocument();
    expect(commands('install-updates')).toBe(2);
  });

  it('stops between two apps, and can go on with the rest', async () => {
    open('work', { slow: true });
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    await press('Update now');
    await heading('Updating 7 apps');
    await press('Stop');
    expect(await screen.findByText('Stops after this app')).toBeInTheDocument();
    expect(hasButton('Stop')).toBe(false);
    await step();
    await heading('1 app updated');
    expect(groups()).toEqual(['Not started, 6', 'Updated, 1', 'Also new in your save, 4']);
    await press('Update them now');
    await heading('Updating 6 apps');
  });

  it('says that nobody knows the rest when the engine ends without an answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open('dies');
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    await press('Update now');
    await heading('The update ended without a clear result');
    // The engine said of the first app that it is updated, and named no version.
    expect(groups()).toEqual(['Not known, 6', 'Updated, 1']);
    expect(notes()[0]).toBe('It was not clear whether it was updated');
    expect(notes()[6]).toBe('Updated');
    expect(screen.getByText('1 app updated. It was not clear whether all new versions were saved.')).toBeInTheDocument();
    expect(screen.getByTestId('manage-problem')).toHaveTextContent('The engine gave no answer.');
  });

  it('keeps a no that the engine gave no answer about', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open('no_then_dies');
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    await press('Update now');
    await heading('The update ended without a clear result');
    expect(groups()).toEqual(['Did not get your yes, 1', 'Not known, 6']);
    expect(hasButton('Ask again')).toBe(false);
    expect(commands('install-updates')).toBe(2);
  });

  /** Updates all apps that can be updated, up to the results. */
  async function updateAll(count: string) {
    await press(`Update ${count}`);
    await heading(`Ready to update ${count}`);
    await press('Update now');
  }

  // The package manager can still show the old version and offer the update again, or show the new one already.
  it.each<UpdateScene>(['one_restart', 'one_restart_seen'])('keeps a restart that is due after the results are gone (%s)', async (scene) => {
    const { onRestarts, onChecked } = open(scene, { scene: 'few' });
    await heading('1 app can be updated');
    expect(onRestarts).toHaveBeenLastCalledWith(null);
    await updateAll('1 app');
    await heading('Restart the computer to finish 1 update');
    expect(groups()[0]).toBe('Needed a restart, 1');
    expect(notes()[0]).toMatch(/^Updated to .+\. The restart of the computer was still to come\.$/);
    const name = document.querySelector('section li p')!.textContent!;
    await press('Done');
    for (const look of ['the first look', 'the next look']) {
      await waitFor(() => expect(screen.getByText('Check again'), look).toBeInTheDocument());
      await heading('Restart the computer to finish 1 update');
      expect(screen.getByTestId('manage-screen')).not.toHaveTextContent(/up to date|No updates found|Nothing to update/);
      expect(screen.queryByRole('button', { name: /^Update \d/ })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /1 needs a restart/ })).toBeInTheDocument();
      expect(tile(name).getAttribute('aria-label')).toMatch(/, needs a restart/);
      await userEvent.click(tile(name));
      const card = screen.getByRole('dialog');
      expect(card).toHaveTextContent(scene === 'one_restart' ? /Version .+ waits for a restart of the computer/ : 'An update waits for a restart of the computer');
      expect(within(card).queryByText('Update this app')).not.toBeInTheDocument();
      await userEvent.keyboard('{Escape}');
      await press('Check again');
    }
    await waitFor(() => expect(onChecked).toHaveBeenLastCalledWith(expect.objectContaining({ count: 0 })));
    expect(onRestarts).toHaveBeenLastCalledWith('Restart the computer to finish 1 update');
  });

  it('has the restart of an earlier run in the overview, and not in the results of the next run', async () => {
    const { onRestarts } = open('one_restart_seen');
    await heading('7 apps can be updated');
    await userEvent.click(tile('Cedar Notes'));
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Update this app'));
    await heading('Ready to update 1 app');
    await press('Update now');
    await heading('Restart the computer to finish 1 update');
    await press('Done');
    await heading('6 apps can be updated');
    await waitFor(() => expect(onRestarts).toHaveBeenLastCalledWith('Restart the computer to finish 1 update'));

    globals.__ENDSTATE_E2E_UPDATES__ = 'work';
    globals.__ENDSTATE_E2E_STEPS__ = true;
    await updateAll('6 apps');
    await heading('Updating 6 apps');
    // The start screen names no restart while apps are updated.
    expect(onRestarts).toHaveBeenLastCalledWith(null);
    globals.__ENDSTATE_E2E_STEPS__ = false;
    await step();
    await heading('6 apps updated');
    expect(groups()).toEqual(['Updated, 6']);
    expect(screen.getByTestId('manage-screen')).not.toHaveTextContent(/restart/i);
    await press('Done');
    await heading('Restart the computer to finish 1 update');
    expect(onRestarts).toHaveBeenLastCalledWith('Restart the computer to finish 1 update');
  });

  it('says of the save what is true of the list below, also after a repeat', async () => {
    const { onChecked } = open('second_save_failed');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('1 app did not update');
    // Some of these apps are new since the save, and a run adds no app to it.
    expect(screen.getByText('6 apps updated. Some new versions were not saved.')).toBeInTheDocument();
    expect(notes().filter((note) => /This version was not saved\.$/.test(note!)).length).toBeGreaterThan(0);
    expect(hasButton('Save this computer')).toBe(false);
    await press('Try again');
    await heading('7 apps updated');
    expect(screen.getByText('Some new versions were not saved')).toBeInTheDocument();
    expect(hasButton('Save this computer')).toBe(true);
    // The look behind the results changes nothing in them.
    await waitFor(() => expect(onChecked).toHaveBeenLastCalledWith(expect.objectContaining({ count: 0 })));
    expect(screen.getByText('Some new versions were not saved')).toBeInTheDocument();
  });

  it('stays the record of the run when somebody saves or updates apps behind the results', async () => {
    const { set } = open('save_failed');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('7 apps updated');
    const said = () => screen.getByTestId('manage-screen').textContent;
    const record = said();
    expect(record).toContain('The new versions were not saved');
    const looks = commands('updates');
    // The daily check saves the computer, and another program updates an app again.
    globals.__endstate_e2e_saved = new Map(globals.__endstate_e2e_updated);
    globals.__endstate_e2e_updated.set('Example.CedarNotes', '40.0');
    set({ saveMark: 'a later save' });
    await waitFor(() => expect(commands('updates')).toBeGreaterThan(looks));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(said()).toBe(record);
  });

  it.each(['before', 'after'])('keeps what it knows of the save when the person leaves during a repeat and comes back %s its end', async (when) => {
    const { set } = open('second_save_failed');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('1 app did not update');
    globals.__ENDSTATE_E2E_STEPS__ = true;
    await press('Try again');
    await heading('Updating 1 app');
    set({ open: false });
    if (when === 'before') set({ open: true });
    await step();
    set({ open: true });
    await heading('7 apps updated');
    expect(screen.getByText('Some new versions were not saved')).toBeInTheDocument();
  });

  it('says nothing of an earlier list after the person closed it', async () => {
    open('second_save_failed');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('1 app did not update');
    await press('Done');
    await heading('1 app can be updated');
    await updateAll('1 app');
    await heading('1 app updated');
    expect(screen.getByText('The new version was not saved, because Endstate could not finish its copy of the save')).toBeInTheDocument();
  });

  it('offers no app that waits for a restart, also when a newer version is there', async () => {
    const { onRestarts, onChecked } = open('newer_after_restart');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('6 apps updated');
    await press('Done');
    await heading('Restart the computer to finish 1 update');
    expect(tile('Cedar Notes')).toHaveAccessibleName(/^Cedar Notes, needs a restart/);
    expect(tile('Cedar Notes').querySelector('[class*=rotate]')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Update \d/ })).not.toBeInTheDocument();
    expect(onChecked).toHaveBeenLastCalledWith(expect.objectContaining({ count: 0 }));
    expect(onRestarts).toHaveBeenLastCalledWith('Restart the computer to finish 1 update');
    await userEvent.click(tile('Cedar Notes'));
    const card = screen.getByRole('dialog');
    expect(card).toHaveTextContent('Version 40.0 waits for a restart of the computer');
    expect(within(card).queryByText('Update this app')).not.toBeInTheDocument();
  });

  it('knows a restart that was due before Endstate was opened, and picks the app for no update', async () => {
    const { onRestarts, onChecked } = open('work', { scene: 'restart_due' });
    await heading('6 apps can be updated');
    expect(onRestarts).toHaveBeenLastCalledWith('Restart the computer to finish 1 update');
    expect(onChecked).toHaveBeenLastCalledWith(expect.objectContaining({ count: 6 }));
    await press('Pick several');
    await heading('Pick some apps');
    expect(tile('Harbour Chat')).toBeDisabled();
    expect(enabled()).toHaveLength(6);
  });

  it('says that a restart may be needed when the engine cannot tell, and still updates the app', async () => {
    const { onRestarts } = open('work', { scene: 'restart_unsure' });
    await heading('7 apps can be updated');
    expect(onRestarts).toHaveBeenLastCalledWith('A restart may still be needed');
    expect(screen.getByRole('button', { name: /1 may need a restart/ })).toBeInTheDocument();
    await userEvent.click(tile('Harbour Chat'));
    expect(screen.getByRole('dialog')).toHaveTextContent('A restart may still be needed');
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Update this app'));
    await heading('Ready to update 1 app');
  });

  it('names an update that was cut off until the person hides it, and again when another one is cut off', async () => {
    const { unmount } = open('work', { scene: 'cut_off' });
    await heading('7 apps can be updated');
    expect(screen.getByTestId('manage-cut-off')).toHaveTextContent('The update of “Harbour Chat” was interrupted. Check that the app works.');
    await userEvent.click(screen.getByRole('button', { name: 'Hide this message' }));
    expect(screen.queryByTestId('manage-cut-off')).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    unmount();
    globals.__endstate_e2e_cut_off.row = { ...globals.__endstate_e2e_cut_off.row, since: '2025-02-01T13:00:00Z' };
    const again = open('work', { scene: 'cut_off' });
    await heading('7 apps can be updated');
    expect(screen.getByTestId('manage-cut-off')).toBeInTheDocument();
    // The next update ends it.
    await updateAll('7 apps');
    await heading('7 apps updated');
    await press('Done');
    await waitFor(() => expect(screen.queryByTestId('manage-cut-off')).not.toBeInTheDocument());
    again.unmount();
  });

  it('says nothing about an older update that was interrupted while it shows a run', async () => {
    open('work', { scene: 'cut_off', slow: true });
    const line = () => screen.queryByTestId('manage-cut-off');
    await heading('7 apps can be updated');
    expect(line()).toBeInTheDocument();
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    expect(line()).not.toBeInTheDocument();
    await press('Update now');
    await heading('Updating 7 apps');
    expect(line()).not.toBeInTheDocument();
    globals.__ENDSTATE_E2E_STEPS__ = false;
    await step();
    // The last look had the line, and nobody looked again yet.
    await heading('7 apps updated');
    expect(line()).not.toBeInTheDocument();
  });

  it('says of an app whose new version came some other way that the person should look', async () => {
    open('error_after_work');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('5 apps updated');
    expect(groups()[0]).toBe('Not known, 2');
    for (const note of notes().slice(0, 2)) expect(note).toMatch(/^Its update reported an error, and version .+ was there\. Check that the app works\.$/);
    expect(hasButton('Try again')).toBe(false);
  });

  it('says of a closed installer what happened, and asks for no yes', async () => {
    open('closed_installer');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('2 apps did not update');
    expect(groups()).toEqual(['Not updated, 2', 'Updated, 5', 'Also new in your save, 4']);
    expect(notes()[0]).toMatch(/^Its installer was closed, or permission was not given\. The app was still on version [^ ]+\.$/);
    expect(notes()[1]).toMatch(/^Its installer was closed or stopped\. The app was still on version [^ ]+\.$/);
    expect(hasButton('Ask again')).toBe(false);
    // The repeat starts at once. Here somebody closes both again.
    await press('Try both again');
    await heading('2 apps did not update');
    expect(groups()[0]).toBe('Not updated, 2');
  });

  it('opens a long list of other changed apps with a press', async () => {
    globals.__ENDSTATE_E2E_RUN__ = {
      fates: Object.fromEntries(['CedarNotes'].map((name) => [`Example.${name}`, { status: 'updated' }])),
      others: ['Ada', 'Bay', 'Cove', 'Dale'].map((name) => ({ source: 'winget', ref: `Example.${name}`, name: `${name} Tool`, from: '1.0', to: '1.1' })),
    };
    open('work');
    await heading('7 apps can be updated');
    await userEvent.click(tile('Cedar Notes'));
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Update this app'));
    await heading('Ready to update 1 app');
    await press('Update now');
    await heading('1 app updated');
    expect(screen.queryByText('Ada Tool')).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: /^Also new in your save, 4/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Ada Tool').closest('li')).toHaveTextContent('1.0 to 1.1');
  });

  it('counts an app that is there twice as one, and sends it once', async () => {
    const sent: number[] = [];
    globals.__ENDSTATE_E2E_FILES__ = new Proxy({} as Record<string, string>, {
      set(files, path: string, content: string) {
        if (path.includes('updates-')) sent.push(JSON.parse(content).updates.length);
        return Reflect.set(files, path, content);
      },
    });
    const { onChecked } = open('work', { scene: 'twice' });
    await heading('1 app can be updated');
    expect(onChecked).toHaveBeenLastCalledWith(expect.objectContaining({ count: 1 }));
    await updateAll('1 app');
    await heading('1 app updated');
    expect(sent).toEqual([1, 1]);
    expect(groups()[0]).toBe('Updated, 1');
  });

  it.each([['present', 1], ['to_update', 0]])('looks again after a preview only when the computer is another one (%s)', async (status, looks) => {
    globals.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: async (...call: Parameters<typeof runEndstateStreaming>) => {
        const result = await runEndstateStreaming(...call);
        if (call[1] === 'install-updates') (result.envelope!.data as any).apps[0].status = status;
        return result;
      },
    };
    open('work');
    await heading('7 apps can be updated');
    const scans = commands('scan');
    await press('Update 7 apps');
    await heading(`Ready to update ${7 - looks} apps`);
    await press('Cancel');
    await heading('7 apps can be updated');
    expect(commands('scan')).toBe(scans + looks);
  });

  it('goes on after a word for an end that it does not know, and claims nothing about the app', async () => {
    open('later_word', { slow: true });
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await waitFor(() => expect(screen.getByTestId('manage-run-line')).toHaveTextContent('Updating “Cedar Notes”'));
    expect(screen.getByText('7 left. You can keep using your computer.')).toBeInTheDocument();
    await step();
    await waitFor(() => expect(screen.getByText('6 left. You can keep using your computer.')).toBeInTheDocument());
    expect(tile('Cedar Notes')).toHaveAccessibleName('Cedar Notes, no result yet');
    globals.__ENDSTATE_E2E_STEPS__ = false;
    await step();
    await heading('6 apps updated');
    expect(groups()).toEqual(['Not known, 1', 'Updated, 6', 'Also new in your save, 4']);
    expect(notes()[0]).toBe('It was not clear whether it was updated');
  });

  it('gives each reason its own words when the engine writes no sentence', async () => {
    open('reasons');
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    await press('Update now');
    await heading('5 apps did not update');
    expect(groups()).toEqual(['Not updated, 5', 'Updated, 1', 'Up to date already, 1', 'Also new in your save, 4']);
    expect(new Set(notes()).size).toBe(7);
    expect(notes().filter((note) => note === 'Endstate gave no reason')).toHaveLength(1);
  });

  it('says that a stop did not reach the engine yet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open('work', { slow: true });
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Ready to update 7 apps');
    await press('Update now');
    await heading('Updating 7 apps');
    await waitFor(() => expect(screen.getByTestId('manage-run-line')).toHaveTextContent('Updating “Cedar Notes”'));
    const written = globals.__ENDSTATE_E2E_FILES__;
    globals.__ENDSTATE_E2E_FILES__ = new Proxy(written, { set: (target, path: string, value) => { if (/stop/.test(path)) throw new Error('The disk is full.'); target[path] = value; return true; } });
    await press('Stop');
    expect(await screen.findByText('Endstate could not stop the update yet. It tries again.')).toBeInTheDocument();
    expect(hasButton('Stop')).toBe(false);
    globals.__ENDSTATE_E2E_FILES__ = written;
    expect(await screen.findByText('Stops after this app', {}, { timeout: 5000 })).toBeInTheDocument();
    await step();
    await heading('1 app updated');
  });

  it('offers a save by hand when the new versions are not in the save', async () => {
    const { onSave } = open('save_failed', { scene: 'few' });
    await heading('1 app can be updated');
    await press('Update 1 app');
    await heading('Ready to update 1 app');
    await press('Update now');
    await heading('1 app updated');
    expect(screen.getByText('The new version was not saved, because Endstate could not finish its copy of the save')).toBeInTheDocument();
    await press('Save this computer');
    expect(onSave).toHaveBeenCalled();
  });
});
