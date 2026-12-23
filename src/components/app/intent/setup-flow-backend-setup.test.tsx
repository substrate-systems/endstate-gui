/**
 * The one-time setup in the setup flow: asked before the run, answered once,
 * said to be running, and explained afterwards. The sentences and the row
 * shapes are the engine's own; names and most commands are invented.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen, within } from '../../../test/test-utils';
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

const NEEDS = 'Needs the one-time setup';
const NOT_SET_UP = 'This computer is not set up for it yet.';
const NOT_RUN = 'The one-time setup was not run. Everything that needs it was skipped.';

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
    <SetupFlow {...baseProps} {...options.props} onPreview={onPreview} onApply={onApply} />,
  );
  await userEvent.click(screen.getByTestId(`profile-card-${profile.name}`));
  await screen.findByText('Preview complete');
  return { ...view, onPreview, onApply };
}

const setupRegion = () => screen.getByRole('region', { name: 'One-time setup' });
const button = (name: string) => screen.getByRole('button', { name });
const noButton = (name: string) => expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();

describe('SetupFlow one-time setup', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks before the run, and sends consent with one click', async () => {
    const { onApply } = await openPreview();

    expect(setupRegion()).toHaveTextContent(REQUIRED);
    // Under the sentence, the programs that it counts; on each of their rows, why they wait.
    expect(within(setupRegion()).getAllByRole('listitem').map(item => item.textContent)).toEqual(['“Editor”', '“Player”']);
    expect(screen.getAllByText(NEEDS)).toHaveLength(2);
    expect(screen.queryByText(NOT_SET_UP)).not.toBeInTheDocument();
    // Said once: the warning list does not repeat it.
    expect(screen.queryByRole('region', { name: 'Command warnings' })).not.toBeInTheDocument();
    noButton('Apply changes');
    // Nothing else would change, so declining has nothing to apply.
    noButton('Apply without setup');

    await userEvent.click(button('Set up and apply'));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(profile, { backendSetup: 'consent' });
  });

  it('sends a no, and says afterwards that the setup did not run', async () => {
    const { onApply } = await openPreview({
      previewResult: mixedPreview({ warnings: [required, { code: 'package_advisory', message: 'Another warning.' }] }),
      applyResults: [leftOut({ installed: 1 })],
    });

    expect(screen.getByRole('region', { name: 'Command warnings' })).toHaveTextContent('Another warning.');
    expect(button('Set up and apply')).toBeEnabled();

    await userEvent.click(button('Apply without setup'));
    expect(onApply).toHaveBeenCalledWith(profile, { backendSetup: 'decline' });
    expect(await screen.findByText(NOT_RUN)).toBeInTheDocument();
    expect(screen.getAllByText(NEEDS)).toHaveLength(2);
    noButton('Try again');

    // One button runs the setup after all, with the same selection.
    await userEvent.click(button('Set up and apply'));
    expect(onApply).toHaveBeenLastCalledWith(profile, { backendSetup: 'consent' });
    await screen.findByText('Setup complete');
    expect(screen.queryByText(NOT_RUN)).not.toBeInTheDocument();
    expect(screen.queryByText(NEEDS)).not.toBeInTheDocument();
    noButton('Set up and apply');
  });

  it('claims nothing was skipped when the programs could be installed after all', async () => {
    await openPreview({
      previewResult: mixedPreview(),
      applyResults: [applied({ installed: 3, actions: [browser, ...WAITING].map(action => ({ ...action, status: 'installed', reason: undefined })) })],
    });

    await userEvent.click(button('Apply without setup'));
    await screen.findByText('Setup complete');
    expect(screen.queryByText(/one-time setup was not run/)).not.toBeInTheDocument();
    noButton('Set up and apply');
  });

  it('says on a match card that the program needs the setup', async () => {
    const mapped = { ...WAITING[0], mapping: { sourceId: 'winget:Example.Editor', class: 'exact', moduleId: 'apps.example' } };
    await openPreview({ previewResult: preview({ actions: [mapped, WAITING[1]] }) });

    const cards = screen.getByRole('region', { name: 'Destination matches' });
    expect(within(cards).getByText(NEEDS)).toBeInTheDocument();
    expect(screen.queryByText(NOT_SET_UP)).not.toBeInTheDocument();
  });

  it('keeps an unticked app out of the run while the programs waiting for the setup stay in', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview(), props: { applyOnlySupported: true } });

    await userEvent.click(screen.getByTestId('app-picker-select-none'));
    // With nothing ticked a no has nothing to apply, and a yes still has the programs that wait.
    expect(button('Apply without setup')).toBeDisabled();
    await userEvent.click(button('Set up and apply'));

    expect(onApply).toHaveBeenCalledWith(profile, { onlyAppIds: ['editor', 'player'], backendSetup: 'consent' });
  });

  it('gives an engine without these warnings no answer and no new text', async () => {
    const mapped = { ...WAITING[0], mapping: { sourceId: 'winget:Example.Editor', class: 'exact', moduleId: 'apps.example' } };
    const { onApply } = await openPreview({
      previewResult: mixedPreview({ actions: [browser, mapped, WAITING[1]], warnings: [] }),
      applyResults: [leftOut({ installed: 1, outcome: 'complete' })],
    });
    // No setup exists here, so the match card keeps the plain reason.
    expect(screen.getByText(NOT_SET_UP)).toBeInTheDocument();
    expect(screen.queryByText(NEEDS)).not.toBeInTheDocument();

    expect(screen.queryByRole('region', { name: 'One-time setup' })).not.toBeInTheDocument();
    noButton('Set up and apply');
    noButton('Apply without setup');

    await userEvent.click(button('Apply changes'));
    expect(onApply).toHaveBeenCalledWith(profile, undefined);
    await screen.findByText('Setup complete');
    expect(screen.queryByText(/one-time setup/i)).not.toBeInTheDocument();
  });

  it('asks for no consent in a dry run, which sets nothing up', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview(), props: { dryRun: true } });

    expect(setupRegion()).toHaveTextContent(REQUIRED);
    noButton('Set up and apply');
    await userEvent.click(button('Apply changes'));
    expect(onApply).toHaveBeenCalledWith(profile, undefined);
  });

  it('shows the command of a setup it cannot run, and checks again', async () => {
    const { onPreview, onApply } = await openPreview({ previewResult: mixedPreview({ warnings: [manual] }) });

    noButton('Set up and apply');
    expect(within(setupRegion()).getByText('example-tool setup').tagName).toBe('CODE');
    await userEvent.click(within(setupRegion()).getByRole('button', { name: 'Copy command' }));
    expect(copyText).toHaveBeenCalledWith('example-tool setup');

    await userEvent.click(button('Check again'));
    expect(onPreview).toHaveBeenCalledTimes(2);

    await userEvent.click(await screen.findByRole('button', { name: 'Apply changes' }));
    expect(onApply).toHaveBeenCalledWith(profile, undefined);
  });

  it('says that the setup is running until the first program row arrives', async () => {
    const running = 'Running the one-time setup. This can take several minutes.';
    const onPreview = vi.fn().mockResolvedValue(preview());
    const onApply = vi.fn().mockReturnValue(new Promise(() => {}));
    const props = { ...baseProps, onPreview, onApply };
    const view = renderWithProviders(<SetupFlow {...props} />);
    await userEvent.click(screen.getByTestId(`profile-card-${profile.name}`));

    await userEvent.click(await screen.findByRole('button', { name: 'Set up and apply' }));
    expect(screen.getByText(running)).toHaveAttribute('role', 'status');

    view.rerender(
      <SetupFlow {...props} liveAppEvents={[{ app: 'editor', action: 'Installing', timestamp: 2, statusKey: 'installing' }]} />,
    );
    expect(screen.queryByText(running)).not.toBeInTheDocument();
  });

  it('does not claim a running setup after a no', async () => {
    const { onApply } = await openPreview({ previewResult: mixedPreview() });
    onApply.mockReturnValue(new Promise(() => {}));

    await userEvent.click(button('Apply without setup'));
    expect(screen.getByText('Applying setup...')).toBeInTheDocument();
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

    await userEvent.click(button('Set up and apply'));
    await screen.findByText('Setup partially completed');
    expect(setupRegion()).toHaveTextContent(message.split('`')[0].trim());
    expect(within(setupRegion()).getAllByRole('listitem').map(item => item.textContent)).toEqual(['“Editor”', '“Player”']);
    expect(screen.getAllByText(NEEDS)).toHaveLength(2);
    expect(screen.queryByRole('region', { name: 'Command warnings' })).not.toBeInTheDocument();
    if (message.includes('`')) {
      expect(within(setupRegion()).getByRole('button', { name: 'Copy command' })).toBeInTheDocument();
    } else {
      noButton('Copy command');
    }

    await userEvent.click(button('Try again'));
    expect(onApply).toHaveBeenCalledTimes(2);
    expect(onApply).toHaveBeenLastCalledWith(profile, { backendSetup: 'consent' });
    await screen.findByText('Setup complete');
    expect(screen.queryByRole('region', { name: 'One-time setup' })).not.toBeInTheDocument();
  });

  it('after a waiting system update shows each of its commands and checks again', async () => {
    const message = 'A downloaded system update waits, so the one-time setup did not start and 2 programs were skipped. Run `sudo dnf5 offline reboot` in a terminal to install the update, or `sudo dnf5 offline clean` to discard it, then try again.';
    const { onPreview } = await openPreview({
      applyResults: [leftOut({ warnings: [setupWarning('backend_setup_blocked', message)] })],
    });

    await userEvent.click(button('Set up and apply'));
    await screen.findByText('Setup partially completed');
    expect(setupRegion()).toHaveTextContent('A downloaded system update waits');
    expect(within(setupRegion()).getAllByRole('button', { name: 'Copy command' })).toHaveLength(2);
    expect(screen.getAllByText(NEEDS)).toHaveLength(2);
    noButton('Try again');

    await userEvent.click(button('Check again'));
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('button', { name: 'Set up and apply' })).toBeInTheDocument();
  });

  it('after a setup that needs a terminal shows the command and checks again', async () => {
    const { onPreview } = await openPreview({
      applyResults: [leftOut({ warnings: [manual] })],
    });

    await userEvent.click(button('Set up and apply'));
    await screen.findByText('Setup partially completed');
    expect(within(setupRegion()).getByText('example-tool setup')).toBeInTheDocument();
    noButton('Try again');

    await userEvent.click(button('Check again'));
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Preview complete')).toBeInTheDocument();
  });

  it.each([
    ['with the setup warning', [manual], NEEDS],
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

    await userEvent.click(button('Apply without setup'));
    await userEvent.click(await screen.findByRole('button', { name: 'Verify setup' }));

    expect(await screen.findByText(`Editor · Not checked · ${reason}`)).toBeInTheDocument();
    if (warnings.length) {
      expect(within(setupRegion()).getByText('example-tool setup')).toBeInTheDocument();
      expect(within(setupRegion()).getByText('“Editor”')).toBeInTheDocument();
    } else {
      expect(screen.queryByRole('region', { name: 'One-time setup' })).not.toBeInTheDocument();
    }
    noButton('Check again');
  });
});
