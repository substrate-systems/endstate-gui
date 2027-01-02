/** The dialog “What stays in the save”, from the look to the folder. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import type { ExtractSettingsData } from '@/lib/settings-folder';
import { SeeThem } from './setup-part';
import { staysPart, useSettingsFolder, type SettingsFolderActions } from './setup-stays';

const opened = vi.hoisted(() => ({ is: false }));
vi.mock('@/lib/opened-saves', () => ({
  openedFolderOf: () => (opened.is ? '/data/opened-1' : undefined), lockedFileOfRemoved: () => undefined, whileOpenedSaveRuns: (_path: string, run: () => unknown) => run(),
}));
beforeEach(() => { opened.is = false; });

const STAYING = [{ moduleId: 'apps.win-only', path: './configs/win-only', reason: 'no_place_on_this_system', message: 'There is no place for them on Linux.' }];
const ANSWER: ExtractSettingsData = {
  folder: '/home/user/Settings from desk',
  programs: [
    { moduleId: 'apps.win-only', displayName: 'Win Only', files: 3, values: 1, login: 'login_found', reasons: [{ reason: 'no_place_on_this_system', message: 'There is no place for them on Linux.' }] },
    { moduleId: 'apps.editor', displayName: 'Editor', files: 1, values: 0, login: 'nothing_known', reasons: [{ reason: 'by_hand', message: 'Nothing restores them here.' }] },
  ],
  restorable: [], notWritten: [], warnings: [{ code: 'cloud_folder', message: 'This folder goes to a cloud.' }],
};
const answer = (data: ExtractSettingsData = ANSWER) => ({ success: true, envelope: { success: true, data } }) as never;
const failed = (message: string) => ({ success: false, error: { message }, envelope: { success: false, error: { code: 'MANIFEST_WRITE_FAILED', message } } }) as never;
const make = (rest: Partial<SettingsFolderActions> = {}) => ({ free: vi.fn(async () => ANSWER.folder), extract: vi.fn(async () => answer()), open: vi.fn(async () => undefined), ...rest });

function Page({ actions, canLook = true, isAfterRun = false }: { actions?: SettingsFolderActions; canLook?: boolean; isAfterRun?: boolean }) {
  const folder = useSettingsFolder({ actions, save: '/saves/desk.endstate', name: 'desk', isAfterRun, notHere: [], canLook });
  const part = staysPart({ facts: { staying: STAYING, notHere: [] }, names: new Map([['apps.win-only', 'Win Only']]), folder, isAfterRun });
  if (!part) return null;
  return <SeeThem about={part.text} title={part.details!.title}>{part.details!.content}</SeeThem>;
}
const put = () => screen.findByRole('button', { name: 'Put them in a folder' });
async function open(actions?: SettingsFolderActions) {
  renderWithProviders(<Page actions={actions} />);
  await userEvent.click(screen.getByRole('button', { name: /in the save$/ }));
}
async function agree() {
  await waitFor(async () => expect(await put()).not.toHaveAttribute('aria-disabled'));
  await userEvent.click(await put());
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Put these settings in a folder?' })).getByRole('button', { name: 'Put them in a folder' }));
}

describe('the settings that stay in the save', () => {
  it('has the names and no button with an engine that has no such command', async () => {
    await open();
    expect(screen.getByText('Win Only')).toBeVisible();
    expect(screen.queryByRole('button', { name: /folder/ })).toBeNull();
  });

  it('has no number before the answer, and the same one from then on', async () => {
    const actions = make();
    const { rerender } = renderWithProviders(<Page actions={actions} canLook={false} />);
    expect(screen.getByRole('button', { name: /^See them: Some settings of Win Only stay in the save$/ })).toBeVisible();
    expect(actions.extract).not.toHaveBeenCalled();
    rerender(<Page actions={actions} />);
    const line = () => screen.getByRole('button', { name: 'See them: Settings of 2 apps stay in the save' });
    await waitFor(() => expect(line()).toBeVisible());
    await userEvent.click(line());
    await agree();
    expect(await screen.findByRole('button', { name: 'Open the folder' })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(line()).toBeVisible();
    // The write has the options of the look.
    const [look, write] = vi.mocked(actions.extract).mock.calls;
    expect(write).toEqual([...look.slice(0, 4), false]);
  });

  it('says after a run to keep the save', async () => {
    renderWithProviders(<Page actions={make()} isAfterRun />);
    expect(await screen.findByRole('button', { name: 'See them: Keep this save: settings of 2 apps stay in it' })).toBeVisible();
  });

  it('says when Endstate could not check which apps are here, and looks again', async () => {
    const actions = make({ extract: vi.fn().mockResolvedValueOnce(answer({ ...ANSWER, warnings: [{ code: 'computer_not_checked', message: 'It could not ask winget.' }] })).mockResolvedValue(answer()) });
    await open(actions);
    expect(await screen.findByText('Endstate could not check which apps are on this computer')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(screen.queryByText(/could not check/)).toBeNull());
    expect(actions.extract).toHaveBeenCalledTimes(2);
  });

  it('says on the line itself that it could not check, when the list is empty', async () => {
    const unchecked = answer({ ...ANSWER, folder: '', programs: [], notWritten: [], warnings: [{ code: 'computer_not_checked', message: 'No.' }] });
    const actions = make({ extract: vi.fn().mockResolvedValueOnce(unchecked).mockRejectedValueOnce(new Error('No answer.')).mockResolvedValue(answer({ ...ANSWER, folder: '', programs: [], notWritten: [] })) });
    renderWithProviders(<Page actions={actions} isAfterRun />);
    await userEvent.click(await screen.findByRole('button', { name: 'See them: Keep this save: Endstate could not check whether settings stay in it' }));
    expect(screen.getByText('Settings can stay in the save')).toBeVisible();
    expect(screen.queryByText('Endstate can put none of this in a folder')).toBeNull();
    // The list stays open while Endstate looks again, also when that fails.
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText(/could not check/)).toBeNull());
  });

  it('has no folder when it would hold what the person left out', async () => {
    const program = { ...ANSWER.programs[0], moduleId: 'apps.no', displayName: 'No Thanks', reasons: [{ reason: 'excluded_by_profile', message: 'You chose to skip it.' }] };
    await open(make({ extract: vi.fn(async () => answer({ ...ANSWER, programs: [...ANSWER.programs, program] })) }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Put them in a folder' })).toBeNull());
    expect(screen.queryByText('No Thanks')).toBeNull();
  });

  it('looks with the page, and writes nothing before a yes', async () => {
    const actions = make();
    await open(actions);
    expect(await screen.findByText('Editor')).toBeVisible();
    await userEvent.click(await put());
    const question = screen.getByRole('dialog', { name: 'Put these settings in a folder?' });
    expect(question).toHaveTextContent('These files open without a password and can hold private data');
    expect(question).toHaveTextContent('Endstate found a login in the files of Win Only');
    expect(question).toHaveTextContent('knows of no login in the files of Editor, but cannot be sure');
    expect(question).toHaveTextContent('This folder goes to a cloud');
    expect(question).toHaveTextContent('A guide in the folder, READ ME.txt, says where each file was');
    expect(question).toHaveTextContent('Read the files before you give them to another person or to an online assistant');
    await userEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    expect(vi.mocked(actions.extract).mock.calls).toEqual([['/saves/desk.endstate', undefined, ANSWER.folder, [], true]]);
  });

  it('writes after the yes, opens the folder, and keeps that when the list closes', async () => {
    opened.is = true;
    const actions = make();
    await open(actions);
    await waitFor(() => expect(actions.extract).toHaveBeenCalled());
    await userEvent.click(await put());
    expect(screen.getByRole('dialog', { name: 'Put these settings in a folder?' })).toHaveTextContent('Your save has a password, but these files open without one');
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Put these settings in a folder?' })).getByRole('button', { name: 'Put them in a folder' }));
    expect(await screen.findByText('4 files and 1 single setting. These files have no password. To take it all back, delete the folder')).toBeVisible();
    expect(actions.extract).toHaveBeenLastCalledWith('/saves/desk.endstate', undefined, ANSWER.folder, [], false);
    expect(actions.open).toHaveBeenCalledWith(ANSWER.folder);
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: /in the save/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Open the folder' }));
    expect(actions.open).toHaveBeenCalledTimes(2);
    expect(actions.extract).toHaveBeenCalledTimes(2);
  });

  it('keeps the names when the look fails, and looks again', async () => {
    const actions = make({ extract: vi.fn().mockResolvedValueOnce(failed('The save could not be read.')).mockResolvedValue(answer()) });
    await open(actions);
    expect(await screen.findByText('The save could not be read')).toBeVisible();
    expect(screen.getByText('Win Only')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Editor')).toBeVisible();
  });

  it('says why the folder is not there, and tries again with a new name', async () => {
    const actions = make({ extract: vi.fn().mockResolvedValueOnce(answer()).mockResolvedValueOnce(failed('The disk is full.')).mockResolvedValue(answer()) });
    await open(actions);
    await agree();
    expect(await screen.findByText('The disk is full')).toBeVisible();
    expect(actions.open).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Open the folder' })).toBeVisible();
    expect(actions.free).toHaveBeenCalledTimes(3);
  });

  it('offers no folder when nothing would be in it', async () => {
    await open(make({ extract: vi.fn(async () => answer({ ...ANSWER, folder: '', programs: [], notWritten: [{ moduleId: 'apps.keys', displayName: 'Keys', path: 'a', reason: 'can_hold_password', message: 'It can hold a password.' }] })) }));
    expect(await screen.findByText('Endstate can put none of this in a folder')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Put them in a folder' })).toBeNull();
  });

  it('says that the folder is there when it does not open', async () => {
    await open(make({ open: vi.fn().mockRejectedValue(new Error('no')) }));
    await agree();
    expect(await screen.findByText(/The folder could not be opened/)).toBeVisible();
    expect(screen.getByText('In “Settings from desk” in your home folder')).toBeVisible();
  });
});
