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
/** The one line below the title. */
const line = () => document.querySelector<HTMLElement>('h1 + p')!;
const button = (text: string) => {
  const found = Array.from(document.querySelectorAll('button')).find((one) => one.textContent === text);
  if (!found) throw new Error(`No button "${text}"`);
  return found;
};
const hasButton = (text: string) => Array.from(document.querySelectorAll('button')).some((one) => one.textContent === text);
const press = (text: string) => userEvent.click(button(text));
/** An app that is up to date. */
const withoutUpdate = () => enabled().find((one) => /as you saved it|no update/i.test(one.getAttribute('aria-label')!) || !/new version|update/i.test(one.getAttribute('aria-label')!))!;
const enabled = () => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-app]:not(:disabled)'));
const tile = (name: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-app]')).find((one) => one.getAttribute('aria-label')!.startsWith(name))!;
const step = () => act(async () => { globals.__endstate_e2e_step(); await new Promise((resolve) => setTimeout(resolve, 0)); });
const commands = (name: string) => globals.__ENDSTATE_E2E_COMMANDS__.filter((one: any) => one.command === name).length;
/** The lines under the names in the preview or the results. */
const notes = () => Array.from(document.querySelectorAll('section li p:last-child')).map((note) => note.textContent);
/** The results in full: what became of each app, one group after the other. */
const seeList = async () => { if (button('List').getAttribute('aria-pressed') !== 'true') await press('List'); };
/** What the update left for the person, one row for each app. */
const rows = () => Array.from(document.querySelectorAll('li[data-row]')).map((row) => row.textContent);
/** The line of the app at work. */
const atWork = () => screen.getByTestId('manage-run-line');

/** Updates all apps that can be updated. Where the system or an app needs the person first, this answers the question. */
async function updateAll(count: string) {
  await press(`Update ${count}`);
  await waitFor(() => expect(document.querySelector('h1')!.textContent).toMatch(/\?$|^Updating|updated?$|result$|^Restart/));
  if (document.querySelector('h1')!.textContent!.endsWith('?')) await press(button(`Update ${count}`).textContent!);
}

const groups = () => Array.from(document.querySelectorAll('section')).map((section) => section.getAttribute('aria-label'));

describe('choosing what to update', () => {
  it('shows nothing of it with an engine that cannot update apps', async () => {
    open('work', { canUpdate: false });
    await heading('7 apps can be updated');
    expect(screen.queryByRole('button', { name: /^Update \d/ })).not.toBeInTheDocument();
    await userEvent.click(tile('Cedar Notes'));
    expect(within(screen.getByRole('dialog')).queryByText('Update it')).not.toBeInTheDocument();
  });

  it('offers nothing when no app has an update', async () => {
    open('work', { scene: 'up_to_date' });
    await heading('Everything is up to date');
    expect(screen.queryByRole('button', { name: /^Update \d/ })).not.toBeInTheDocument();
  });

  it('manage-pick: lets a person pick any app, and says how many of them can be updated', async () => {
    const { onBack } = open('work');
    await heading('7 apps can be updated');
    await press('Pick several');
    expect(await heading('Pick some apps')).toHaveFocus();
    expect(line()).toHaveTextContent('Click the apps to update');
    expect(enabled().length).toBeGreaterThan(7);
    expect(hasButton('Update')).toBe(false);

    await userEvent.click(tile('Cedar Notes'));
    expect(line()).toHaveTextContent('It can be updated');
    await userEvent.click(tile('Opal Mail'));
    await heading('2 apps picked');
    expect(line()).toHaveTextContent('All of them can be updated');
    expect(tile('Cedar Notes')).toHaveAttribute('aria-pressed', 'true');
    expect(tile('Harbour Chat')).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(withoutUpdate());
    await heading('3 apps picked');
    expect(line()).toHaveTextContent('2 of them can be updated');
    expect(hasButton('Update 2')).toBe(true);
    await userEvent.click(tile('Cedar Notes'));
    await userEvent.click(tile('Opal Mail'));
    await heading('1 app picked');
    expect(line()).toHaveTextContent('There is no update to start for it');
    expect(button('Update')).toBeDisabled();

    await press('Pick all');
    expect(await heading(`${enabled().length} apps picked`)).toHaveFocus();
    expect(line()).toHaveTextContent('7 of them can be updated');
    expect(hasButton('Pick all')).toBe(false);
    await userEvent.keyboard('{Escape}');
    await heading('7 apps can be updated');
    expect(onBack).not.toHaveBeenCalled();
  });

  it('manage-pick-list: picks in the list too, and a tick there begins it', async () => {
    open('work');
    await heading('7 apps can be updated');
    await press('List');
    const tick = (name: string) => Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-tick]')).find((one) => one.getAttribute('aria-label') === `Pick ${name}`)!;
    await userEvent.click(tick('Cedar Notes'));
    await heading('1 app picked');
    await userEvent.click(tile('Opal Mail'));
    await heading('2 apps picked');
    expect(hasButton('Update 2')).toBe(true);
    await press('Cancel');
    await heading('Your 108 apps');
  });

  it('does not count the update of a picked app that is gone after a new look', async () => {
    const { set } = open('work', { slow: true });
    await heading('7 apps can be updated');
    await press('Pick several');
    await userEvent.click(tile('Cedar Notes'));
    await userEvent.click(tile('Opal Mail'));
    await userEvent.click(tile('Harbour Chat'));
    expect(hasButton('Update 3')).toBe(true);
    // Another program updated one of them meanwhile.
    globals.__endstate_e2e_updated = new Map([['Example.CedarNotes', '11.0']]);
    set({ saveMark: 'another save' });
    await waitFor(() => expect(hasButton('Update 2')).toBe(true));
    await heading('3 apps picked');
    await press('Update 2');
    await heading('Updating 2 apps');
  });

  it('names the app of another run as its tile does, while this run waits for it', async () => {
    open('waits_for_app', { slow: true });
    await heading('7 apps can be updated');
    await press('Pick several');
    await userEvent.click(tile('Cedar Notes'));
    await press('Update 1');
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

  it('updates the picked apps and no other one', async () => {
    open('work', { slow: true });
    await heading('7 apps can be updated');
    await press('Pick several');
    await userEvent.click(tile('Cedar Notes'));
    await userEvent.click(tile('Opal Mail'));
    await userEvent.click(withoutUpdate());
    await press('Update 2');
    expect(await heading('Updating 2 apps')).toHaveFocus();
    // It looked first, and nothing needed the person.
    expect(commands('install-updates')).toBe(2);
    await press('List');
    expect(groups()[0]).toBe('In this update, 2');
  });

  it('updates one app from its card', async () => {
    open('work', { slow: true });
    await heading('7 apps can be updated');
    await userEvent.click(tile('Opal Mail'));
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Update it'));
    await heading('Updating 1 app');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(atWork()).toHaveTextContent('Opal Mail'));
  });

  it('has no button for an app that stays on its version', async () => {
    open('work');
    await heading('7 apps can be updated');
    const held = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-app]')).find((one) => /stays on/.test(one.getAttribute('aria-label')!))!;
    await userEvent.click(held);
    expect(within(screen.getByRole('dialog')).queryByText('Update it')).not.toBeInTheDocument();
  });
});

describe('an update whose new version nobody can say', () => {
  it('is counted below the apps, its card says why, and it is not among the updates', async () => {
    open('work', { scene: 'unread_version' });
    await heading('6 apps can be updated');
    await press('1 cannot be updated now');
    await waitFor(() => expect(line()).toHaveTextContent('1 app cannot be updated now. Click an app to see why'));
    expect(enabled()).toHaveLength(1);
    const label = enabled()[0].getAttribute('aria-label')!;
    expect(label).toMatch(/Endstate couldn't read the new version/);
    await userEvent.click(enabled()[0]);
    expect(screen.getByRole('dialog')).toHaveTextContent("Endstate couldn't read the new version");
    expect(within(screen.getByRole('dialog')).queryByText('Update it')).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    // "Pick all" picks what is lit, so the count is off first.
    await userEvent.click(screen.getByRole('button', { name: '1 cannot be updated now' }));
    await press('Pick several');
    await press('Pick all');
    expect(line()).toHaveTextContent('6 of them can be updated');
    await press('Update 6');
    await heading('6 apps were updated');
    await seeList();
    expect(screen.queryByText(label.split(',')[0])).not.toBeInTheDocument();
  });

  it('says so when it is the only one, and has no button for it', async () => {
    open('work', { scene: 'only_unread_version' });
    await heading('1 app cannot be updated now');
    expect(screen.queryByRole('button', { name: /^Update \d/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByText("Endstate couldn't read the new version")).toBeInTheDocument();
  });
});

describe('the question before the run', () => {
  it('manage-before: says how often the system asks and about which apps, and updates nothing before the answer', async () => {
    open('questions');
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    expect(await heading('Update 7 apps?')).toHaveFocus();
    expect(line()).toHaveTextContent('Windows usually asks for your yes 2 times, once for each marked app');
    expect(screen.getByText('ask in Windows', { exact: false })).toHaveTextContent('2 ask in Windows');
    expect(enabled()).toHaveLength(7);
    expect(tile('Cedar Notes')).toHaveAccessibleName('Cedar Notes, can ask for your yes');
    expect(tile('Harbour Chat')).toHaveAccessibleName('Harbour Chat, can ask for your yes');
    expect(tile('Opal Mail')).toHaveAccessibleName('Opal Mail, does not ask');
    // The engine has a word about one of them, so it stands there.
    expect(rows()).toEqual([expect.stringMatching(/^Iris Recorder.*cannot tell/)]);
    expect(commands('install-updates')).toBe(1);
    await press('Cancel');
    await heading('7 apps can be updated');
    expect(commands('install-updates')).toBe(1);
  });

  it('manage-before: starts only the apps that nothing asks about, when the person wants that', async () => {
    open('questions', { slow: true });
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Update 7 apps?');
    await press('Only the 5 that don’t ask');
    await heading('Updating 5 apps');
    expect(tile('Cedar Notes')).toHaveAccessibleName('Cedar Notes');
  });

  it('says that nothing can be updated, looks again, and starts nothing without the person', async () => {
    open('nothing', { scene: 'few' });
    await heading('1 app can be updated');
    await press('Update 1 app');
    await heading('Nothing can be updated now');
    expect(rows()).toEqual([expect.stringMatching(/It is open\. Close it, or it stays as it is/)]);
    expect(hasButton('Update 1 app')).toBe(false);
    globals.__ENDSTATE_E2E_UPDATES__ = 'work';
    await press('Look again');
    await heading('Update 1 app?');
    expect(rows()).toEqual([]);
    expect(commands('install-updates')).toBe(2);
    await press('Update 1 app');
    await heading('1 app was updated');
  });

  it('keeps the question and its focus while it looks again', async () => {
    open('trouble');
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Update 6 apps?');
    const look = button('Look again');
    await press('Look again');
    expect(document.querySelector('h1')).toHaveTextContent('Update 6 apps?');
    await waitFor(() => expect(commands('install-updates')).toBe(2));
    await waitFor(() => expect(button('Look again')).not.toHaveAttribute('aria-busy'));
    expect(button('Look again')).toBe(look);
    expect(look).toHaveFocus();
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
    await heading('Update 6 apps?');
    expect(rows()).toEqual(['Cedar NotesIt is open. Close it, or it stays as it is.Look again']);
    await press('Update 6 apps');
    await heading('4 apps were updated');
    expect(screen.getByText('not updated', { exact: false })).toHaveTextContent('2 not updated');
    expect(sent).toEqual([expect.arrayContaining(['Example.CedarNotes']), sent[0].filter((ref) => ref !== 'Example.CedarNotes')]);
    expect(sent[1]).toHaveLength(6);
  });

  it('names an installer that still runs, and starts nothing', async () => {
    const { onRunning } = open('installer_running');
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Nothing was updated');
    expect(line()).toHaveTextContent(
      /^“Example Paint” was still being updated, since \d\d:00 on 1 Jan 2025\. A large app can take long\. If Windows asks for your yes or its installer shows a window, answer it there/,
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
    await updateAll('7 apps');
    await heading('Updating 7 apps');
    expect(screen.getByRole('searchbox')).toHaveValue('r');
    await press('List');
    expect(button('Updates')).toHaveAttribute('aria-pressed', 'true');
    expect(inSight()).toEqual(before);
    // The person can still look at the others.
    await press('All');
    expect(inSight().length).toBeGreaterThan(before.length);
  });

  it('manage-updating, manage-windows-asks and manage-updating-list: says where it is, what the system asks, and what became of each app', async () => {
    const { onRunning, onChecked } = open('questions', { slow: true });
    await heading('7 apps can be updated');
    await press('Update 7 apps');
    await heading('Update 7 apps?');
    const looks = commands('scan');
    await press('Update 7 apps');
    expect(await heading('Updating 7 apps')).toHaveFocus();
    expect(onRunning).toHaveBeenLastCalledWith(7);
    // The number on the start screen would be from before this run.
    expect(onChecked).toHaveBeenLastCalledWith(null);
    expect(line()).toHaveTextContent('0 done, 7 left. You can keep using your computer');
    await waitFor(() => expect(atWork()).toHaveTextContent('Cedar NotesUpdating. Windows may ask for your yes'));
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
    await waitFor(() => expect(atWork()).toHaveTextContent('Harbour ChatUpdating. Windows may ask for your yes'));
    expect(tile('Cedar Notes')).toHaveAccessibleName('Cedar Notes, not updated');
    await step();
    await waitFor(() => expect(atWork()).toHaveTextContent('Iris RecorderUpdating'));
    expect(tile('Harbour Chat')).toHaveAccessibleName('Harbour Chat, done');
    expect(line()).toHaveTextContent('2 done, 5 left. You can keep using your computer');
    expect(commands('scan')).toBe(looks);

    for (let left = 5; left > 0; left--) await step();
    expect(await heading('6 apps were updated')).toHaveFocus();
    expect(line()).toHaveTextContent('Some new versions were not saved');
    expect(rows()).toEqual(['Cedar NotesIt did not get your yes in WindowsAsk again']);
    await press('List');
    // The save takes in the versions of the apps that updated themselves, too.
    expect(groups()).toEqual(['Did not get your yes, 1', 'Updated, 6', 'Also saved, 4']);
    expect(onRunning).toHaveBeenLastCalledWith(0);
    // The versions are others now, so the screen looks again behind the results.
    await waitFor(() => expect(commands('scan')).toBe(looks + 1));

    await press('Ask again');
    await heading('Updating 1 app');
    await step();
    await heading('7 apps were updated');
    expect(groups()).toEqual(['Updated, 7', 'Also saved, 4']);
    await press('Icons');
    await press('Done');
    // Some apps of this computer have no answer about updates.
    await heading('No updates found');
  });

  it('goes on when the person leaves, and is there when they come back', async () => {
    const { set } = open('work', { slow: true });
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('Updating 7 apps');
    set({ open: false });
    await step();
    set({ open: true });
    await heading('Updating 7 apps');
    expect(line()).toHaveTextContent('1 done, 6 left. You can keep using your computer');
    expect(commands('install-updates')).toBe(2);
  });

  it('stops between two apps, and can go on with the rest', async () => {
    open('work', { slow: true });
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('Updating 7 apps');
    await waitFor(() => expect(hasButton('Stop after this app')).toBe(true));
    await press('Stop after this app');
    expect(await screen.findByText('Stops after this app')).toBeInTheDocument();
    expect(hasButton('Stop after this app')).toBe(false);
    await step();
    await heading('1 app was updated');
    expect(hasButton('Update the other 6 apps')).toBe(true);
    await seeList();
    expect(groups()).toEqual(['Not started, 6', 'Updated, 1', 'Also saved, 4']);
    await press('Update them now');
    await heading('Updating 6 apps');
  });

  it('says that nobody knows the rest when the engine ends without an answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open('dies');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('The update ended without a clear result');
    await seeList();
    // The engine said of the first app that it is updated, and named no version.
    expect(groups()).toEqual(['Not known, 6', 'Updated, 1']);
    expect(notes()[0]).toBe('It was not clear whether it was updated');
    expect(notes()[6]).toBe('Updated');
    expect(line()).toHaveTextContent('1 app was updated. It was not clear whether all new versions were saved');
    expect(line()).toHaveTextContent('The engine gave no answer');
  });

  it('keeps a no that the engine gave no answer about', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open('no_then_dies');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('The update ended without a clear result');
    await seeList();
    expect(groups()).toEqual(['Did not get your yes, 1', 'Not known, 6']);
    expect(hasButton('Ask again')).toBe(false);
    expect(commands('install-updates')).toBe(2);
  });

  // The package manager can still show the old version and offer the update again, or show the new one already.
  it.each<UpdateScene>(['one_restart', 'one_restart_seen'])('keeps a restart that is due after the results are gone (%s)', async (scene) => {
    const { onRestarts, onChecked } = open(scene, { scene: 'few' });
    await heading('1 app can be updated');
    expect(onRestarts).toHaveBeenLastCalledWith(null);
    await updateAll('1 app');
    await heading('Restart the computer to finish 1 update');
    await seeList();
    expect(groups()[0]).toBe('Needed a restart, 1');
    expect(notes()[0]).toMatch(/^Updated to .+\. The restart of the computer was still to come\.$/);
    const name = document.querySelector('section li p')!.textContent!;
    await press('Icons');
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
      expect(within(card).queryByText('Update it')).not.toBeInTheDocument();
      await userEvent.keyboard('{Escape}');
      await press('Check again');
    }
    await waitFor(() => expect(onChecked).toHaveBeenLastCalledWith(expect.objectContaining({ count: 0 })));
    expect(onRestarts).toHaveBeenLastCalledWith('Restart to finish 1 update');
  });

  it('has the restart of an earlier run in the overview, and not in the results of the next run', async () => {
    const { onRestarts } = open('one_restart_seen');
    await heading('7 apps can be updated');
    await userEvent.click(tile('Cedar Notes'));
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Update it'));
    await heading('Restart the computer to finish 1 update');
    await press('Done');
    await heading('6 apps can be updated');
    await waitFor(() => expect(onRestarts).toHaveBeenLastCalledWith('Restart to finish 1 update'));

    globals.__ENDSTATE_E2E_UPDATES__ = 'work';
    globals.__ENDSTATE_E2E_STEPS__ = true;
    await updateAll('6 apps');
    await heading('Updating 6 apps');
    // The start screen names no restart while apps are updated.
    expect(onRestarts).toHaveBeenLastCalledWith(null);
    globals.__ENDSTATE_E2E_STEPS__ = false;
    await step();
    await heading('6 apps were updated');
    await seeList();
    expect(groups()).toEqual(['Updated, 6']);
    await press('Icons');
    expect(screen.getByTestId('manage-screen')).not.toHaveTextContent(/restart/i);
    await press('Done');
    await heading('Restart the computer to finish 1 update');
    expect(onRestarts).toHaveBeenLastCalledWith('Restart to finish 1 update');
  });

  it('says of the save what is true of the list below, also after a repeat', async () => {
    const { onChecked } = open('second_save_failed');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('6 apps were updated');
    await seeList();
    // Some of these apps are new since the save, and a run adds no app to it.
    expect(screen.getByText('Some new versions were not saved')).toBeInTheDocument();
    expect(notes().filter((note) => /This version was not saved\.$/.test(note!)).length).toBeGreaterThan(0);
    expect(hasButton('Save this computer')).toBe(false);
    await press('Try again');
    await heading('7 apps were updated');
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
    await heading('7 apps were updated');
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
    await heading('6 apps were updated');
    globals.__ENDSTATE_E2E_STEPS__ = true;
    await press('Try again');
    await heading('Updating 1 app');
    set({ open: false });
    if (when === 'before') set({ open: true });
    await step();
    set({ open: true });
    await heading('7 apps were updated');
    expect(screen.getByText('Some new versions were not saved')).toBeInTheDocument();
  });

  it('says nothing of an earlier list after the person closed it', async () => {
    open('second_save_failed');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('6 apps were updated');
    await press('Done');
    await heading('1 app can be updated');
    await updateAll('1 app');
    await heading('1 app was updated');
    expect(screen.getByText('The new version was not saved, because Endstate could not finish its copy of the save')).toBeInTheDocument();
  });

  it('offers no app that waits for a restart, also when a newer version is there', async () => {
    const { onRestarts, onChecked } = open('newer_after_restart');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('6 apps were updated');
    await press('Done');
    await heading('Restart the computer to finish 1 update');
    expect(tile('Cedar Notes')).toHaveAccessibleName(/^Cedar Notes, needs a restart/);
    expect(tile('Cedar Notes').querySelector('[class*=rotate]')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Update \d/ })).not.toBeInTheDocument();
    expect(onChecked).toHaveBeenLastCalledWith(expect.objectContaining({ count: 0 }));
    expect(onRestarts).toHaveBeenLastCalledWith('Restart to finish 1 update');
    await userEvent.click(tile('Cedar Notes'));
    const card = screen.getByRole('dialog');
    expect(card).toHaveTextContent('Version 40.0 waits for a restart of the computer');
    expect(within(card).queryByText('Update it')).not.toBeInTheDocument();
  });

  it('manage-restart: knows a restart that was due before Endstate was opened, and picks the app for no update', async () => {
    const { onRestarts, onChecked } = open('work', { scene: 'restart_due' });
    await heading('6 apps can be updated');
    expect(onRestarts).toHaveBeenLastCalledWith('Restart to finish 1 update');
    expect(onChecked).toHaveBeenLastCalledWith(expect.objectContaining({ count: 6 }));
    await press('Pick several');
    await heading('Pick some apps');
    await userEvent.click(tile('Harbour Chat'));
    expect(line()).toHaveTextContent('There is no update to start for it');
    expect(button('Update')).toBeDisabled();
  });

  it('says that a restart may be needed when the engine cannot tell, and still updates the app', async () => {
    const { onRestarts } = open('work', { scene: 'restart_unsure' });
    await heading('7 apps can be updated');
    expect(onRestarts).toHaveBeenLastCalledWith('A restart may still be needed');
    expect(screen.getByRole('button', { name: /1 may need a restart/ })).toBeInTheDocument();
    await userEvent.click(tile('Harbour Chat'));
    expect(screen.getByRole('dialog')).toHaveTextContent('A restart may still be needed');
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Update it'));
    await heading('1 app was updated');
  });

  it('manage-interrupted: names an update that was cut off until the person hides it, and again when another one is cut off', async () => {
    const { unmount } = open('work', { scene: 'cut_off' });
    await heading('7 apps can be updated');
    expect(line()).toHaveTextContent('The update of Harbour Chat was interrupted. Check that the app works');
    await press('Hide');
    expect(line()).not.toHaveTextContent('interrupted');
    expect(document.activeElement).not.toBe(document.body);
    unmount();
    globals.__endstate_e2e_cut_off.row = { ...globals.__endstate_e2e_cut_off.row, since: '2025-02-01T13:00:00Z' };
    const again = open('work', { scene: 'cut_off' });
    await heading('7 apps can be updated');
    expect(line()).toHaveTextContent('interrupted');
    // The next update ends it.
    await updateAll('7 apps');
    await heading('7 apps were updated');
    await press('Done');
    await waitFor(() => expect(line()).not.toHaveTextContent('interrupted'));
    again.unmount();
  });

  it('says nothing about an older update that was interrupted while it shows a run', async () => {
    open('work', { scene: 'cut_off', slow: true });
    await heading('7 apps can be updated');
    expect(line()).toHaveTextContent('interrupted');
    await updateAll('7 apps');
    await heading('Updating 7 apps');
    expect(line()).not.toHaveTextContent('interrupted');
    globals.__ENDSTATE_E2E_STEPS__ = false;
    await step();
    // The last look had the line, and nobody looked again yet.
    await heading('7 apps were updated');
    expect(line()).not.toHaveTextContent('interrupted');
  });

  it('says of an app whose new version came some other way that the person should look', async () => {
    open('error_after_work');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('5 apps were updated');
    await seeList();
    expect(groups()[0]).toBe('Not known, 2');
    for (const note of notes().slice(0, 2)) expect(note).toMatch(/^Its update reported an error, and version .+ was there\. Check that the app works\.$/);
    expect(hasButton('Try again')).toBe(false);
  });

  it('says of a closed installer what happened, and asks for no yes', async () => {
    open('closed_installer');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('5 apps were updated');
    await seeList();
    expect(groups()).toEqual(['Not updated, 2', 'Updated, 5', 'Also saved, 4']);
    expect(notes()[0]).toMatch(/^Its installer was closed, or permission was not given\. The app was still on version [^ ]+\.$/);
    expect(notes()[1]).toMatch(/^Its installer was closed or stopped\. The app was still on version [^ ]+\.$/);
    expect(hasButton('Ask again')).toBe(false);
    // The repeat starts at once. Here somebody closes both again.
    await press('Try both again');
    await heading('5 apps were updated');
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
    await userEvent.click(within(screen.getByRole('dialog')).getByText('Update it'));
    await heading('1 app was updated');
    await seeList();
    expect(screen.queryByText('Ada Tool')).not.toBeInTheDocument();
    const more = screen.getByRole('button', { name: /^Also saved, 4/ });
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
    await heading('1 app was updated');
    expect(sent).toEqual([1, 1]);
    await seeList();
    expect(groups()[0]).toBe('Updated, 1');
  });

  it.each([['present', 1], ['to_update', 0]])('looks again after a question only when the computer is another one (%s)', async (status, looks) => {
    globals.__ENDSTATE_MOCK_ENGINE__ = {
      runEndstateStreaming: async (...call: Parameters<typeof runEndstateStreaming>) => {
        const result = await runEndstateStreaming(...call);
        if (call[1] === 'install-updates') (result.envelope!.data as any).apps[6].status = status;
        return result;
      },
    };
    open('questions');
    await heading('7 apps can be updated');
    const scans = commands('scan');
    await press('Update 7 apps');
    await heading(`Update ${7 - looks} apps?`);
    await press('Cancel');
    await heading('7 apps can be updated');
    expect(commands('scan')).toBe(scans + looks);
  });

  it('goes on after a word for an end that it does not know, and claims nothing about the app', async () => {
    open('later_word', { slow: true });
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await waitFor(() => expect(atWork()).toHaveTextContent('Cedar NotesUpdating'));
    expect(line()).toHaveTextContent('0 done, 7 left. You can keep using your computer');
    await step();
    await waitFor(() => expect(line()).toHaveTextContent('1 done, 6 left. You can keep using your computer'));
    expect(tile('Cedar Notes')).toHaveAccessibleName('Cedar Notes, no result yet');
    globals.__ENDSTATE_E2E_STEPS__ = false;
    await step();
    await heading('6 apps were updated');
    await seeList();
    expect(groups()).toEqual(['Not known, 1', 'Updated, 6', 'Also saved, 4']);
    expect(notes()[0]).toBe('It was not clear whether it was updated');
  });

  it('gives each reason its own words when the engine writes no sentence', async () => {
    open('reasons');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('1 app was updated');
    await seeList();
    expect(groups()).toEqual(['Not updated, 5', 'Updated, 1', 'Up to date already, 1', 'Also saved, 4']);
    expect(new Set(notes()).size).toBe(7);
    expect(notes().filter((note) => note === 'Endstate gave no reason')).toHaveLength(1);
  });

  it('says that a stop did not reach the engine yet', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open('work', { slow: true });
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('Updating 7 apps');
    await waitFor(() => expect(atWork()).toHaveTextContent('Cedar NotesUpdating'));
    const written = globals.__ENDSTATE_E2E_FILES__;
    globals.__ENDSTATE_E2E_FILES__ = new Proxy(written, { set: (target, path: string, value) => { if (/stop/.test(path)) throw new Error('The disk is full.'); target[path] = value; return true; } });
    await press('Stop after this app');
    expect(await screen.findByText('Endstate could not stop the update yet. It tries again')).toBeInTheDocument();
    expect(hasButton('Stop after this app')).toBe(false);
    globals.__ENDSTATE_E2E_FILES__ = written;
    expect(await screen.findByText('Stops after this app', {}, { timeout: 5000 })).toBeInTheDocument();
    await step();
    await heading('1 app was updated');
  });

  it('manage-slow: says since when the app at work updates, and that its installer can ask', async () => {
    open('long_installer', { slow: true });
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await waitFor(() => expect(atWork()).toHaveTextContent(/^Cedar Notes.*Still updating, since .*\d\d:\d\d.*\. If its installer shows a window, answer it there$/));
  });

  it('manage-result and small-result: has a row for each app that needs the person, and the words behind each icon', async () => {
    open('closed_installer');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('5 apps were updated');
    expect(screen.getByRole('region', { name: 'Left for you' })).toBeInTheDocument();
    expect(rows()).toEqual([expect.stringMatching(/^Cedar NotesIts installer was closed.*Try again$/), expect.stringMatching(/^Harbour ChatIts installer was closed.*Try again$/)]);
    expect(tile('Cedar Notes')).toHaveAccessibleName('Cedar Notes, not updated');
    await userEvent.click(tile('Opal Mail'));
    expect(screen.getByRole('dialog')).toHaveTextContent(/Updated to \d/);
    await userEvent.keyboard('{Escape}');
    // A press repeats this app and no other one. Somebody closes its installer again.
    await userEvent.click(screen.getByRole('button', { name: 'Try again: Cedar Notes' }));
    await heading('5 apps were updated');
    expect(rows()).toHaveLength(2);
  });

  it('manage-said-no: keeps saying which apps got no yes, and asks for them again', async () => {
    open('questions');
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('6 apps were updated');
    await press('Done');
    await heading('1 app can be updated');
    expect(line()).toHaveTextContent('1 app did not get your yes');
    await press('Ask again');
    await heading('1 app was updated');
    await press('Done');
    await heading('No updates found');
    expect(line()).not.toHaveTextContent('did not get your yes');
  });

  it('manage-said-no: says first that the changes were not saved', async () => {
    globals.__ENDSTATE_E2E_SAVES__ = 'write_failed';
    open('questions', { keepsSaves: true });
    await heading('7 apps can be updated');
    await updateAll('7 apps');
    await heading('6 apps were updated');
    await press('Done');
    await heading('1 app can be updated');
    expect(line()).toHaveTextContent(/^Your changes were not saved: /);
    expect(line()).not.toHaveTextContent('did not get your yes');
  });

  it('offers a save by hand when the new versions are not in the save', async () => {
    const { onSave } = open('save_failed', { scene: 'few' });
    await heading('1 app can be updated');
    await updateAll('1 app');
    await heading('1 app was updated');
    expect(screen.getByText('The new version was not saved, because Endstate could not finish its copy of the save')).toBeInTheDocument();
    await press('Save this computer');
    expect(onSave).toHaveBeenCalled();
  });
});
