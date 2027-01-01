/**
 * The one-time setup in the setup flow: asked before the run, answered once,
 * said to be running, and explained afterwards. The sentences and the row
 * shapes are the engine's own; names and most commands are invented.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, within } from '../../../test/test-utils';
import { looks } from '../../../test/fake-look';
import { closeDialog, counts, factsOf, heading, install, openSetup, showList, startButton, tick, tickOf } from '../../../test/setup-flow';
import { copyText } from '@/lib/clipboard';
import { SetupFlow } from './setup-flow';

vi.mock('@/lib/clipboard', () => ({ copyText: vi.fn().mockResolvedValue(undefined) }));

const profile = {
  name: 'fresh-pc',
  path: '/profiles/fresh-pc.jsonc',
  displayName: 'Fresh PC',
};

const setupWarning = (code: string, message: string) => ({ code, message, driver: 'nix' });

const REQUIRED = '2 programs need a setup that happens once on this computer and needs the administrator password.';
const required = setupWarning('backend_setup_required', REQUIRED);
const manual = setupWarning(
  'backend_setup_manual',
  `${REQUIRED} Run this command in a terminal, then try again: \`example-tool setup\``,
);

/** A program that waits for the setup, as the engine reports it on a computer without it. */
const waiting = (id: string, name: string) => ({
  id, name, ref: `nixpkgs#${id}`, driver: 'nix', status: 'skipped',
  reason: 'backend_unavailable', message: 'Package backend is not set up; skipped',
});
const WAITING = [waiting('editor', 'Editor'), waiting('player', 'Player')];
/** A program that installs without the setup. */
const browser = { id: 'browser', name: 'Browser', ref: 'org.example.Browser', driver: 'flatpak', status: 'to_install', reason: 'missing' };

/** Their list rows. The engine's item events, which the app builds rows from, are keyed by the package ref. */
const waitingRows = WAITING.map(({ ref, name }) => (
  { app: ref, action: 'Skipped', name, timestamp: 1, statusKey: 'skipped' as const, reason: 'backend_unavailable' }
));

/** On the row of an app that waits, and on a result of a check. */
const NEEDS = 'Needs the one-time setup first';
const UNCHECKED = 'Needs the one-time setup';
const NOT_SET_UP = 'This computer is not set up for it yet.';
const NOT_RUN = 'The one-time setup was not run. Everything that needs it was left out.';

/** A fresh PC: both programs wait, so nothing counts as "to install". */
function preview(overrides: Record<string, unknown> = {}) {
  return {
    installed: 0,
    alreadyPresent: 0,
    appEvents: waitingRows,
    actions: WAITING as Array<Record<string, unknown>>,
    warnings: [required] as Array<ReturnType<typeof setupWarning>>,
    ...overrides,
  };
}

/** The same PC with one program that installs either way. */
function mixedPreview(overrides: Record<string, unknown> = {}) {
  return preview({
    installed: 1,
    appEvents: [{ app: browser.ref, action: 'To install', name: 'Browser', timestamp: 1, statusKey: 'to_install' as const }, ...waitingRows],
    actions: [browser, ...WAITING],
    ...overrides,
  });
}

function applied(overrides: Record<string, unknown> = {}) {
  return { installed: 1, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [], ...overrides };
}

/** A run that left both waiting programs out. */
function leftOut(overrides: Record<string, unknown> = {}) {
  return applied({ installed: 0, skipped: 2, outcome: 'partial', actions: WAITING, appEvents: waitingRows, ...overrides });
}

const baseProps = {
  profiles: [profile],
  onBack: vi.fn(),
  onOpenProfilesFolder: vi.fn(),
  onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(),
  onUnsupportedFiles: vi.fn(),
  onDeleteProfile: vi.fn(),
  isRunning: false,
  setupProgress: null,
  liveAppEvents: [],
};

async function openPreview(options: {
  previewResult?: ReturnType<typeof preview>;
  applyResults?: Array<ReturnType<typeof applied> | Promise<ReturnType<typeof applied>>>;
  props?: Record<string, unknown>;
} = {}) {
  const onPreview = vi.fn().mockResolvedValue(options.previewResult ?? preview());
  const onApply = vi.fn().mockResolvedValue(applied());
  for (const result of options.applyResults ?? []) onApply.mockImplementationOnce(() => Promise.resolve(result));
  const view = renderWithProviders(
    <SetupFlow {...baseProps} {...options.props} onPreview={looks(onPreview)} onApply={onApply} />,
  );
  await openSetup(profile.name);
  await screen.findByRole('group', { name: 'In this setup' });
  return { ...view, onPreview, onApply };
}

/** The engine says "programs", and the screen says "apps". */
const inApps = (text: string) => text.replace(/(\d+) program/, '$1 app');
const setupRegion = () => screen.getByRole('region', { name: 'One-time setup' });
/** The programs that wait, behind the button beside the sentence that counts them. */
async function waitingPrograms() {
  await userEvent.click(within(setupRegion()).getByRole('button', { name: /^See them: / }));
  const names = within(screen.getByRole('dialog', { name: 'Apps that wait for the setup' })).getAllByRole('listitem').map((item) => item.textContent);
  await closeDialog();
  return names;
}
/** The rows of the list that say why an app waits. */
const waitingFor = (reason: string) => ['Editor', 'Player'].filter((name) => factsOf(name).includes(reason));
/** The programs that the list of a result has below the title of the one-time setup. */
const stillWaiting = () => within(screen.getByRole('region', { name: /^Need the one-time setup, / })).getAllByRole('button', { name: /, needs the one-time setup$/ }).map((app) => app.dataset.tip);
const button = (name: string) => screen.getByRole('button', { name });
const noButton = (name: string) => expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();

describe('SetupFlow one-time setup', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks before the run, and sends consent with one click', async () => {
    const { onApply } = await openPreview();

    expect(setupRegion()).toHaveTextContent('Your password, onceAt the start. 2 of these apps need it');
    expect(screen.getByTestId('step-buttons')).toContainElement(await startButton());
    // One press away the programs that the sentence counts; on each of their rows, why they wait.
    expect(await waitingPrograms()).toEqual(['“Editor”', '“Player”']);
    await showList();
    expect(waitingFor(NEEDS)).toHaveLength(2);
    expect(screen.queryByText(NOT_SET_UP)).not.toBeInTheDocument();
    // Said once: the warning list does not repeat it.
    expect(screen.queryByText(/notes? about this setup/i)).not.toBeInTheDocument();
    expect(await startButton()).toHaveTextContent('Install 2 apps');
    // Nothing else would change, so there is nothing to ask.
    noButton('Set it up');

    await install();
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['editor', 'player'], everyApp: true, manifestHash: 'the-file', selectedModules: [], backendSetup: 'consent' });
  });

  it('says what an app that waits comes without, because the same run brings it', async () => {
    const [editor, player] = WAITING;
    const mapping = { class: 'lossy', outcome: 'partial', facts: { lose: 'Some themes are missing.' } };
    await openPreview({ previewResult: preview({ actions: [{ ...editor, mapping }, player] }) });
    expect(await screen.findByText('1 lacks something that the old one had')).toBeVisible();
  });

  it('sends a no, and says afterwards that the setup did not run', async () => {
    const { onApply } = await openPreview({
      previewResult: mixedPreview({ warnings: [required, { code: 'two_copies_installed', message: 'Another warning.' }] }),
      applyResults: [leftOut({ installed: 1 })],
    });

    expect(screen.getByText('Another warning')).toBeVisible();
    expect(await startButton()).toBeEnabled();

    await install();
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['browser', 'editor', 'player'], everyApp: true, manifestHash: 'the-file', selectedModules: [], backendSetup: 'decline' });
    expect(await screen.findByText(NOT_RUN)).toBeInTheDocument();
    await showList();
    expect(stillWaiting()).toEqual(['Editor', 'Player']);
    noButton('Try again');

    // One button runs the setup after all, with the same selection.
    await userEvent.click(button('Set up and install'));
    expect(onApply).toHaveBeenLastCalledWith(profile, { onlyAppIds: ['browser', 'editor', 'player'], everyApp: true, manifestHash: 'the-file', selectedModules: [], backendSetup: 'consent' });
    await vi.waitFor(() => expect(screen.queryByText(NOT_RUN)).not.toBeInTheDocument());
    await screen.findByRole('group', { name: 'The result' });
    expect(screen.queryByText(NEEDS)).not.toBeInTheDocument();
    noButton('Set up and install');
  });

  it('claims nothing was skipped when the programs could be installed after all', async () => {
    await openPreview({
      previewResult: mixedPreview(),
      applyResults: [applied({ installed: 3, actions: [browser, ...WAITING].map(action => ({ ...action, status: 'installed', reason: undefined })) })],
    });

    await install();
    await screen.findByText('3 apps are ready to use');
    expect(screen.queryByText(/one-time setup was not run/)).not.toBeInTheDocument();
    noButton('Set up and install');
  });

  it('setup-one-time: asks before the run about the apps that need it, and Install does what the person chose', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview() });

    expect(setupRegion()).toHaveTextContent('NixSet up once, with your password. 2 apps come from it');
    expect(counts()).toEqual(['1 ready', '2 need the one-time setup']);
    expect(await startButton()).toHaveTextContent(/^Install 1 app$/);

    await userEvent.click(button('Set it up'));
    expect(onApply).not.toHaveBeenCalled();
    noButton('Set it up');
    expect(setupRegion()).toHaveTextContent('Your password, onceAt the start. 2 of these apps need it');
    expect(counts()).toEqual(['3 ready']);
    expect(await startButton()).toHaveTextContent('Install 3 apps');
    await install();
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['browser', 'editor', 'player'], everyApp: true, manifestHash: 'the-file', selectedModules: [], backendSetup: 'consent' });
  });

  it('leaves the apps that need the setup out with one press, and asks no more', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview() });

    await userEvent.click(button('Leave these apps out'));
    expect(screen.queryByRole('region', { name: 'One-time setup' })).toBeNull();
    expect(counts()).toEqual(['1 ready', '2 turned off']);
    await install();
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['browser'], everyApp: false, manifestHash: 'the-file', selectedModules: [] });
  });

  it('gives the programs that wait for the setup a box, so a person can leave each app out', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview() });

    await showList();
    await tick('Browser', 'Editor', 'Player');
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
    noButton('Set it up');

    await tick('Editor');
    await userEvent.click(button('Install 1 app'));
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['editor'], everyApp: false, manifestHash: 'the-file', selectedModules: [], backendSetup: 'consent' });
  });

  it('asks for no setup once every app that needs it is left out', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview() });
    await showList();
    await tick('Editor');
    expect(button('Leave that app out')).toBeEnabled();
    await tick('Player');

    expect(await startButton()).toHaveTextContent(/^Install 1 app$/);
    expect(screen.queryByRole('region', { name: 'One-time setup' })).toBeNull();
    noButton('Set it up');
    await install();
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['browser'], everyApp: false, manifestHash: 'the-file', selectedModules: [] });
  });

  it('gives an engine without these warnings no answer and no new text', async () => {
    const mapped = { ...WAITING[0], mapping: { sourceId: 'winget:Example.Editor', class: 'exact', moduleId: 'apps.example' } };
    const { onApply } = await openPreview({
      previewResult: mixedPreview({ actions: [browser, mapped, WAITING[1]], warnings: [] }),
      applyResults: [leftOut({ installed: 1, outcome: 'complete' })],
    });
    // No setup exists here, so both rows that wait for it keep the plain reason. The run still asks for them, which their ticks say.
    await showList();
    expect(waitingFor(NOT_SET_UP)).toHaveLength(2);
    expect(screen.queryByText(NEEDS)).not.toBeInTheDocument();
    expect(counts()).toEqual(['1 ready', '2 to get yourself']);
    expect(tickOf('Editor')).toBeChecked();

    expect(screen.queryByRole('region', { name: 'One-time setup' })).not.toBeInTheDocument();
    expect(await startButton()).toHaveTextContent(/^Install 1 app$/);
    noButton('Set it up');

    await install();
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['browser', 'editor', 'player'], everyApp: true, manifestHash: 'the-file', selectedModules: [] });
    await screen.findByRole('group', { name: 'The result' });
    expect(screen.queryByText(/one-time setup/i)).not.toBeInTheDocument();
  });

  it('asks for no consent in a dry run, which sets nothing up', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview(), props: { dryRun: true } });

    expect(setupRegion()).toHaveTextContent(inApps(REQUIRED));
    expect(await startButton()).toHaveTextContent(/^Install 1 app$/);
    await install();
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['browser', 'editor', 'player'], everyApp: true, manifestHash: 'the-file', selectedModules: [] });
  });

  it('shows the command of a setup it cannot run, and checks again', async () => {
    const { onPreview, onApply } = await openPreview({ previewResult: mixedPreview({ warnings: [manual] }) });

    expect(await startButton()).toHaveTextContent(/^Install 1 app$/);
    expect(within(setupRegion()).getByText('example-tool setup').tagName).toBe('CODE');
    // The marks around the command are the engine's, and no part of what a person reads or hears.
    expect(within(setupRegion()).getByRole('button', { name: /^See them: / })).toHaveAccessibleName(`See them: ${inApps(REQUIRED)} Run this command in a terminal, then try again: example-tool setup`);
    await userEvent.click(within(setupRegion()).getByRole('button', { name: 'Copy command' }));
    expect(copyText).toHaveBeenCalledWith('example-tool setup');

    await userEvent.click(button('Check again'));
    expect(onPreview).toHaveBeenCalledTimes(2);

    await vi.waitFor(async () => expect(await startButton()).toBeEnabled());
    await install();
    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['browser', 'editor', 'player'], everyApp: true, manifestHash: 'the-file', selectedModules: [] });
  });

  it('looks again when something waits before the setup, also before the first run', async () => {
    const message = 'A downloaded system update waits, so the one-time setup cannot start. Run `sudo dnf5 offline reboot` in a terminal to install the update, then try again.';
    const { onPreview } = await openPreview({ previewResult: preview({ actions: WAITING, warnings: [setupWarning('backend_setup_blocked', message)] }) });

    expect(setupRegion()).toHaveTextContent('A downloaded system update waits');
    await userEvent.click(within(setupRegion()).getByRole('button', { name: 'Check again' }));
    expect(onPreview).toHaveBeenCalledTimes(2);
  });

  it('says that the setup is running until the first program row arrives', async () => {
    const running = 'Running the one-time setup. This can take several minutes.';
    const onPreview = looks(vi.fn().mockResolvedValue(preview()));
    const onApply = vi.fn().mockReturnValue(new Promise(() => {}));
    const props = { ...baseProps, onPreview, onApply };
    const view = renderWithProviders(<SetupFlow {...props} />);
    await openSetup(profile.name);

    await install();
    expect(screen.getByText(running).closest('[role="status"]')).not.toBeNull();

    view.rerender(
      <SetupFlow {...props} liveAppEvents={[{ app: 'editor', action: 'Installing', timestamp: 2, statusKey: 'installing' }]} />,
    );
    expect(screen.queryByText(running)).not.toBeInTheDocument();
  });

  it('does not claim a running setup after a no', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview() });
    onApply.mockReturnValue(new Promise(() => {}));

    await install();
    expect(heading()).toBe('Setting up this computer');
    expect(screen.queryByText(/Running the one-time setup/)).not.toBeInTheDocument();
  });

  it.each([
    ['backend_setup_cancelled', 'The one-time setup was cancelled, so 2 programs were skipped. To finish it, apply again and enter the administrator password.'],
    ['backend_setup_not_authorized', 'The one-time setup did not get the administrator password, so 2 programs were skipped. Apply again to enter it, or run this command in a terminal first: `example-tool setup`'],
    ['backend_setup_failed', 'The one-time setup did not finish, so 2 programs were skipped. Run this command in a terminal to see the cause, then try again: `example-tool setup`'],
  ])('after %s offers to try again with the same consent', async (code, message) => {
    const { onApply } = await openPreview({
      applyResults: [leftOut({ warnings: [setupWarning(code, message)] })],
    });

    await install();
    await screen.findByRole('group', { name: 'The result' });
    // “Try again” is the way on, so the rest of the message stands behind the button that also names the programs.
    expect(setupRegion()).toHaveTextContent(inApps(message.slice(0, message.indexOf('. ') + 1)));
    expect(screen.getByRole('region', { name: 'Left for you' })).toContainElement(setupRegion());
    expect(await waitingPrograms()).toEqual(['“Editor”', '“Player”']);
    await showList();
    expect(stillWaiting()).toEqual(['Editor', 'Player']);
    expect(screen.queryByText(/notes? about this setup/i)).not.toBeInTheDocument();
    noButton('Copy command');
    if (message.includes('`')) {
      await userEvent.click(within(setupRegion()).getByRole('button', { name: /^See them: / }));
      expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Copy command' })).toBeInTheDocument();
      expect(within(screen.getByRole('dialog')).getByText('example-tool setup').tagName).toBe('CODE');
      await closeDialog();
    }

    await userEvent.click(button('Try again'));
    expect(onApply).toHaveBeenCalledTimes(2);
    expect(onApply).toHaveBeenLastCalledWith(profile, { onlyAppIds: ['editor', 'player'], everyApp: true, manifestHash: 'the-file', selectedModules: [], backendSetup: 'consent' });
    await vi.waitFor(() => expect(screen.queryByRole('region', { name: 'One-time setup' })).not.toBeInTheDocument());
    await screen.findByRole('group', { name: 'The result' });
    expect(screen.queryByRole('region', { name: 'One-time setup' })).not.toBeInTheDocument();
  });

  it('names and counts in a check the apps that the check counts, also when the engine counts more packages', async () => {
    const packages = ['windows:winget:Painter.Painter', 'windows:chocolatey:painter'].map((sourceId, at) => ({ ...waiting(`painter-${at}`, 'Painter'), mapping: { sourceId } }));
    const check = [WAITING[0], ...packages].map(({ id, name }) => ({ type: 'app', id, name, status: 'skipped', reason: 'backend_unavailable', message: 'The package backend is unavailable.' }));
    const engineSays = manual.message.replace('2 programs', '3 programs');
    const actions = [...packages, WAITING[0], browser];
    const ran = [{ ...packages[0], entries: packages }, WAITING[0], { ...browser, status: 'installed', reason: undefined }];
    await openPreview({
      previewResult: preview({ actions, warnings: [setupWarning('backend_setup_manual', engineSays)] }),
      applyResults: [applied({ actions: ran, outcome: 'partial', stateRunId: 'run-1' })],
      props: { onVerifyRun: vi.fn().mockResolvedValue({ envelope: { success: true, data: { summary: { total: 3, pass: 0, fail: 0, skipped: 3 }, results: check, warnings: [setupWarning('backend_setup_manual', engineSays)] } } }) },
    });
    await install();
    await userEvent.click(await screen.findByRole('button', { name: 'Check it' }));
    expect(await screen.findByText('The check is not complete')).toBeVisible();
    expect(screen.getByText('0 of 2 checks passed')).toBeVisible();
    expect(setupRegion()).toHaveTextContent('Some apps here need a setup that happens once on this computer and needs the administrator password. Run this command in a terminal, then try again:');
    expect(within(setupRegion()).getByText('example-tool setup')).toBeVisible();
    expect(setupRegion()).not.toHaveTextContent(/\d/);
    expect(await waitingPrograms()).toEqual(['“Editor”', '“Painter”']);
  });

  it('after a waiting system update shows each of its commands and checks again', async () => {
    const message = 'A downloaded system update waits, so the one-time setup did not start and 2 programs were skipped. Run `sudo dnf5 offline reboot` in a terminal to install the update, or `sudo dnf5 offline clean` to discard it, then try again.';
    const { onPreview } = await openPreview({
      applyResults: [leftOut({ warnings: [setupWarning('backend_setup_blocked', message)] })],
    });

    await install();
    await screen.findByRole('group', { name: 'The result' });
    expect(setupRegion()).toHaveTextContent('A downloaded system update waits');
    expect(within(setupRegion()).getAllByRole('button', { name: 'Copy command' })).toHaveLength(2);
    await showList();
    expect(stillWaiting()).toEqual(['Editor', 'Player']);
    noButton('Try again');

    await userEvent.click(button('Check again'));
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(await startButton()).toHaveTextContent('Install 2 apps');
  });

  it('after a setup that needs a terminal shows the command and checks again', async () => {
    const { onPreview } = await openPreview({
      applyResults: [leftOut({ warnings: [manual] })],
    });

    await install();
    await screen.findByRole('group', { name: 'The result' });
    expect(within(setupRegion()).getByText('example-tool setup')).toBeInTheDocument();
    noButton('Try again');

    await userEvent.click(button('Check again'));
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('group', { name: 'In this setup' })).toBeVisible();
  });

  it.each([
    ['with the setup warning', [manual], UNCHECKED],
    ['without one', [], NOT_SET_UP],
  ])('reads a program that a verify could not check, %s', async (_case, warnings, reason) => {
    const onVerifyRun = vi.fn().mockResolvedValue({
      envelope: {
        success: true,
        data: {
          summary: { total: 1, pass: 0, fail: 0, skipped: 1 },
          results: [{ type: 'app', id: 'editor', name: 'Editor', status: 'skip', reason: 'backend_unavailable', message: 'The package backend is unavailable.' }],
          warnings,
        },
      },
    });
    await openPreview({
      previewResult: mixedPreview(),
      applyResults: [applied({ stateRunId: 'run-1' })],
      props: { onVerifyRun },
    });

    await install();
    await userEvent.click(await screen.findByRole('button', { name: 'Check it' }));

    expect(await screen.findByText(`Editor · Not checked · ${reason}`)).toBeInTheDocument();
    if (warnings.length) {
      expect(within(setupRegion()).getByText('example-tool setup')).toBeInTheDocument();
      expect(await waitingPrograms()).toEqual(['“Editor”']);
    } else {
      expect(screen.queryByRole('region', { name: 'One-time setup' })).not.toBeInTheDocument();
    }
    noButton('Check again');
  });
});
