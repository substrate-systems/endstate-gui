/** A program that needs the administrator password: the person reads it before the choice and after, and gets the way on. */
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, waitFor, within } from '@/test/test-utils';
import { closeDialog, install, openSetup, rowOf, showList } from '@/test/setup-flow';
import { looks } from '@/test/fake-look';
import { copyText } from '@/lib/clipboard';
import type { ApplyAction } from '@/types';
import { SetupFlow } from './setup-flow';

vi.mock('@/lib/engine-exec', () => ({ runEndstateOnce: vi.fn() }));
vi.mock('@/lib/clipboard', () => ({ copyText: vi.fn(async () => undefined) }));

const profile = { name: 'setup', path: '/saves/setup.jsonc', displayName: 'setup', extension: '.jsonc' as const, isBundle: false };
const native = (name: string) => ({ ref: name, package: name, transport: 'dnf5', distribution: 'fedora', release: '45', architecture: 'x86_64', status: 'available' });
const notes: ApplyAction = { id: 'notes', ref: 'org.example.Notes', driver: 'flatpak', name: 'Notes', status: 'to_install' };

/** The app itself is in the system packages. */
const term = (isHere = false): ApplyAction => ({
  id: 'term', ref: 'term', driver: isHere ? 'packagekit' : 'catalog', name: 'Term', status: isHere ? 'present' : 'skipped', reason: isHere ? 'host_provided' : 'native_preview_required',
  message: 'Use native --ref term --dry-run to check the separate administrator transaction (module apps.term)',
  mapping: { sourceId: 'winget:Example.Term', moduleId: 'apps.term', class: 'exact', outcome: 'same_app', native: native('term') },
});

const suggestions = [
  { id: 'glass', name: 'Glass', note: 'On some desktops it takes only whole screens.', install: { driver: 'packagekit', ref: 'glass' }, facts: { what: 'Screenshot tool', lose: 'Your upload settings stay behind.' } },
  { id: 'frame', name: 'Frame', note: 'A small one.', install: { ref: 'org.example.Frame' }, facts: { what: 'Screenshot tool' } },
];
const ADVICE = 'Glass installs through the system package manager and needs an administrator step that you approve.';
/** The app has only replacements, and one of them is in the system packages. */
const snap = (chosen: boolean, isHere = false): ApplyAction => ({
  id: 'snap', ref: chosen ? 'glass' : null, driver: isHere ? 'packagekit' : 'catalog', name: 'Snap', status: isHere ? 'present' : 'skipped',
  reason: isHere ? 'host_provided' : chosen ? 'native_preview_required' : 'unsupported_on_linux',
  mapping: chosen
    ? { sourceId: 'winget:Example.Snap', class: 'lossy', outcome: 'stand_in', alternative: 'glass', note: suggestions[0].note, suggestions, native: native('glass') }
    : { sourceId: 'winget:Example.Snap', class: 'unsupported', outcome: 'stand_in', reason: 'unsupported_on_linux', note: `It has no version for this system. ${ADVICE}`, suggestions },
});

const open = async (answer: (choices: Record<string, unknown>) => ApplyAction[], ends?: Promise<void>) => {
  let saved = {};
  const onPreview = vi.fn(looks(async (_profile, { destinationChoices }) => {
    if (destinationChoices) saved = destinationChoices;
    return { actions: [notes, ...answer(saved)], destinationChoices: saved };
  }));
  const onApply = vi.fn(async () => (await ends, { success: true, installed: 1, alreadyPresent: 0, failed: 0, skipped: 1, appEvents: [], actions: [{ ...notes, status: 'installed' }, ...answer(saved)] }));
  renderWithProviders(
    <SetupFlow
      profiles={[profile]} onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn(async () => undefined)} onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()}
      onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null} liveAppEvents={[]} onPreview={onPreview} onApply={onApply}
    />,
  );
  await openSetup('setup');
  await screen.findByTestId('setup-flow-apply');
};
const openCard = (name: string) => userEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}, `) }));
/** The line to copy, as it stands, and as the button copies it. */
const copiedIn = async (where: HTMLElement) => {
  await userEvent.click(within(where).getByRole('button', { name: 'Copy command' }));
  return [where.querySelector('code')!.textContent, vi.mocked(copyText).mock.lastCall![0]];
};
const step = (name: string) => `It needs the administrator password, so you install it yourself. Copy this line into a terminal. It installs the package “${name}”. After that, press “Check again”.`;

describe('a program that needs the administrator password', () => {
  it('has a line to copy when it is the app itself, and is here after another look', async () => {
    let isHere = false;
    await open(() => [term(isHere)]);
    await showList();
    expect(rowOf('Term')).toHaveTextContent(step('term'));
    await openCard('Term');
    expect(screen.getByRole('dialog')).toHaveTextContent(step('term'));
    expect(await copiedIn(screen.getByRole('dialog'))).toEqual(['sudo dnf install term', 'sudo dnf install term']);
    await closeDialog();
    isHere = true;
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Term, already here/ })).toBeVisible());
    expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
  });

  it('says it on a replacement before the choice, and gives the line after it', async () => {
    let isHere = false;
    await open((choices) => [snap('winget:Example.Snap' in choices, isHere)]);
    await showList();
    await openCard('Snap');
    const NEED = 'It needs the administrator password. You install it yourself, and Endstate shows you how.';
    expect(screen.getByRole('radio', { name: 'Glass' })).toHaveAccessibleDescription(expect.stringContaining(NEED));
    expect(screen.getByRole('radio', { name: 'Frame' })).not.toHaveAccessibleDescription(expect.stringContaining('administrator'));

    await userEvent.click(screen.getByRole('radio', { name: 'Glass' }));
    const chosen = `You chose “Glass”. ${step('glass')}`;
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent(chosen));
    expect(await copiedIn(screen.getByRole('dialog'))).toEqual(['sudo dnf install glass', 'sudo dnf install glass']);
    await closeDialog();
    expect(screen.getByRole('button', { name: /^Snap, to get yourself/ })).toBeVisible();
    isHere = true;
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Snap, already here/ })).toBeVisible());
  });

  it('says it on the page that asks about one app at a time', async () => {
    await open((choices) => [snap('winget:Example.Snap' in choices)]);
    await userEvent.click(screen.getByRole('button', { name: 'Choose 1 replacement' }));
    expect(await screen.findByText(/It needs the administrator password\. You install it yourself/)).toBeVisible();
  });

  it('says it beside the apps, and during the run that does not install it', async () => {
    let end = () => {};
    await open((choices) => [snap('winget:Example.Snap' in choices)], new Promise((resolve) => { end = resolve; }));
    await userEvent.click(screen.getByRole('button', { name: /^Snap, / }));
    await userEvent.click(screen.getByRole('radio', { name: 'Glass' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('You chose “Glass”.'));
    await closeDialog();
    expect(screen.getByRole('button', { name: 'Snap, to get yourself, needs the administrator password' })).toBeVisible();
    expect(screen.getByText('“Glass” needs the administrator password')).toHaveTextContent('Press “Snap” to see how you install it');
    await install();
    expect(await screen.findByRole('heading', { name: 'Setting up this computer' })).toBeVisible();
    expect(screen.getByText('“Glass” needs the administrator password. You install it yourself after this setup, and Endstate shows you how.')).toBeVisible();
    end();
    expect(await screen.findByTestId('setup-result')).toHaveTextContent('You chose “Glass”. You install it yourself, with the administrator password. “Open” shows how');
  });

  it('still gives the line after the run, with a look that finds the program', async () => {
    let isHere = false;
    await open((choices) => [snap('winget:Example.Snap' in choices, isHere)]);
    await showList();
    await openCard('Snap');
    await userEvent.click(screen.getByRole('radio', { name: 'Glass' }));
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveTextContent('You chose “Glass”.'));
    await closeDialog();
    await install();
    const left = within(await screen.findByTestId('setup-result')).getByRole('region', { name: 'Left for you' });
    // One line on the page, and the steps with their command in the card.
    await userEvent.click(within(left).getByRole('button', { name: 'Open “Snap”' }));
    const card = await screen.findByRole('dialog');
    expect(card).toHaveTextContent(step('glass'));
    expect(await copiedIn(card)).toEqual(['sudo dnf install glass', 'sudo dnf install glass']);
    await closeDialog();
    isHere = true;
    await userEvent.click(within(left).getByRole('button', { name: 'Check again: Snap' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Snap, already here/ })).toBeVisible());
  });
});
