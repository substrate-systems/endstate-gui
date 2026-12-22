/**
 * Undo from the profile list and from a setup's card against an engine that keeps state: which
 * setup the screen names, which one the button changes, and where the person ends up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { cleanup, fireEvent, renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { DAMAGED, NEW_RUN, OLD_RUN, STRAY, UndoEngine, type UndoRun } from '../../../test/undo-engine';
import { SetupFlow } from './setup-flow';
import { SetupRunControls } from './setup-run-controls';

const OLD_SETUP = 'an earlier setup (Writing setup, 3 days ago)';
const NEW_SETUP = 'your last setup (Editor setup, yesterday)';
const EDITED = {
  code: 'RESTORE_FAILED', message: 'The revert cannot start.',
  detail: { reason: 'target_changed_since_restore', target: '/home/example/.editorrc' },
  remediation: 'Change /home/example/.editorrc back to the state the restore wrote or to its earlier state, then revert again.',
};

const saved = [
  { runId: NEW_RUN, profileName: 'Editor setup', timestamp: '2026-12-21T08:01:00.000Z' },
  { runId: OLD_RUN, profileName: 'Writing setup', timestamp: '2026-12-19T10:01:00.000Z' },
];
const newRun = (parts: Partial<UndoRun>): UndoRun => ({ id: NEW_RUN, ...parts });
const oldRun = (parts: Partial<UndoRun> = { files: ['/home/example/.writerrc'] }): UndoRun => ({ id: OLD_RUN, ...parts });

const base = {
  profiles: [], onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(), isRunning: false, setupProgress: null,
  liveAppEvents: [], onPreview: vi.fn(), onApply: vi.fn(),
};

/** The app as it is after a start: it holds no run, only what the engine and the saved runs know. */
function startApp(engine: UndoEngine, { windows = false, setups = saved as typeof saved | 'unreadable', onUndoComplete = vi.fn() } = {}) {
  return renderWithProviders(
    <SetupFlow {...base} canSkipPendingUndo onUndoComplete={onUndoComplete}
      onUndoDryRun={(skipPending) => engine.revert(true, skipPending)} onUndoExecute={(skipPending) => engine.revert(false, skipPending)}
      onRollbackRun={windows ? undefined : engine.rollback} onListGenerations={windows ? undefined : engine.generations}
      onListSavedSetups={async () => { if (setups === 'unreadable') throw new Error('No access.'); return setups; }} />,
  );
}

const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
// `hidden` skips the slow visibility check of every element; no button of these screens is ever hidden.
const button = (name: string | RegExp) => screen.queryByRole('button', { name, hidden: true });
const live = (engine: UndoEngine) => engine.calls.filter((call) => call.includes('live'));
/** Everything that the screen says, for a text that one element or several may hold. */
const said = () => screen.getByTestId('setup-flow').textContent ?? '';

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z'), toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('an undo that the restore records stop', () => {
  it.each([['damaged', DAMAGED], ['stray file', STRAY]] as const)('names the record and the fix when it is %s, and offers no undo that cannot work', async (records, cause) => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'], preferences: true, files: ['/home/example/.editorrc'] })]);
    engine.records = records;
    startApp(engine);
    await press('Undo changes');

    expect(await screen.findByText(cause.message)).toBeInTheDocument();
    expect(screen.getByText(cause.remediation)).toBeInTheDocument();
    expect(button(/^undo$/i)).toBeNull();
    expect(button('Show that undo')).toBeNull();

    // The person does what the text says, and the undo is there.
    engine.records = 'fine';
    await press('Check again');
    await press('Confirm undo');
    expect(await screen.findByText('Restored settings and files were undone.')).toBeInTheDocument();
    expect(live(engine)).toEqual([`rollback live ${NEW_RUN}`, `revert live ${NEW_RUN}`]);
  });

  it('says why after one try when no other answer names the record, and never promises that Undo finishes it', async () => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'], files: ['/home/example/.editorrc'] })]);
    engine.records = 'damaged';
    startApp(engine);
    await press('Undo changes');
    await press('Undo');

    const reason = 'Cause: config restore recovery required for transaction "record-1": invalid terminal record';
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.getByText('Resolve the pending configuration recovery failure, then retry.')).toBeInTheDocument();

    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await press('Undo changes');
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.queryByText(/Choose Undo/)).toBeNull();
    expect(button(/^undo$/i)).toBeNull();

    engine.records = 'fine';
    await press('Try again');
    expect(await screen.findByText('Undo preview')).toBeInTheDocument();
    expect(engine.run(NEW_RUN).filesUndone).toBeFalsy();
  });

  it('shows the engine\'s reason for a stray file that only the revert reports', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] })]);
    engine.records = 'stray file';
    startApp(engine);
    await press('Undo changes');
    expect(await screen.findByText('Failed to inspect configuration restore history.')).toBeInTheDocument();
    expect(screen.getByText('Cause: unexpected transaction-store entry "notes.txt"')).toBeInTheDocument();
    expect(button('Check again')).toBeInTheDocument();
  });

  it.each(['damaged', 'stray file'] as const)('sends nobody from a setup\'s card to the profile list for a %s record', async (records) => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'], preferences: true, files: ['/home/example/.editorrc'] })]);
    engine.records = records;
    renderWithProviders(
      <SetupRunControls runId={NEW_RUN} restored onRollback={(dryRun) => engine.rollback(NEW_RUN, dryRun)} onRevert={(dryRun) => engine.revert(dryRun)} />,
    );
    await press('Preview undo');
    expect(await screen.findByText((records === 'damaged' ? DAMAGED : STRAY).message)).toBeInTheDocument();
    expect(screen.queryByText(/Undo changes, in the profile list/)).toBeNull();
  });
});

describe('which setup "Undo changes" undoes', () => {
  it('keeps to the newest setup when only its apps are left, and names the older one that it also offers', async () => {
    const engine = new UndoEngine([
      newRun({ apps: ['org.example.Editor'], files: ['/home/example/.editorrc'], filesUndone: true }), oldRun(),
    ]);
    startApp(engine);
    await press('Undo changes');

    expect(await screen.findByText(`Undo ${NEW_SETUP}`)).toBeInTheDocument();
    expect(screen.getByText('To remove · org.example.Editor')).toBeInTheDocument();
    expect(screen.queryByText(/writerrc/)).toBeNull();
    expect(screen.getByText(`The settings of ${OLD_SETUP} can be undone.`)).toBeInTheDocument();

    await press('Show that undo');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
    await press('Undo');
    expect(await screen.findByText(`1 setting restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
    expect(live(engine)).toEqual([`revert live ${OLD_RUN}`]);
  });

  it('keeps to the newest setup when it only installed apps', async () => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'] }), oldRun()]);
    startApp(engine);
    await press('Undo changes');
    expect(await screen.findByText(`Undo ${NEW_SETUP}`)).toBeInTheDocument();
    await press('Confirm undo');
    expect(await screen.findByText(/^Undo finished/)).toBeInTheDocument();
    expect(live(engine)).toEqual([`rollback live ${NEW_RUN}`]);
  });

  it('says on Windows, too, that the settings left are an earlier setup\'s', async () => {
    const engine = new UndoEngine([newRun({ apps: ['Example.Editor'] }), oldRun()]);
    startApp(engine, { windows: true });
    await press('Undo changes');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
    expect(said()).not.toMatch(/your last setup/i);
    await press('Undo');
    expect(await screen.findByText('Changes undone')).toBeInTheDocument();
    expect(live(engine)).toEqual([`revert live ${OLD_RUN}`]);
  });

  it('gives the time of a setup that it has no saved run of, and never calls it the last one', async () => {
    const engine = new UndoEngine([oldRun()]);
    startApp(engine, { setups: 'unreadable' });
    await press('Undo changes');
    expect(await screen.findByText('1 setting will be restored to how it was before a setup (3 days ago)')).toBeInTheDocument();
    expect(said()).not.toMatch(/your last setup/i);
  });
});

describe('the check right before "Undo settings"', () => {
  it.each([['linux', false], ['windows', true]])('shows the engine\'s own instruction when the settings changed after the preview (%s)', async (_host, windows) => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] })]);
    startApp(engine, { windows });
    await press('Undo changes');
    await screen.findByText('Undo settings changes');
    engine.fails['revert preview'] = EDITED;
    await press('Undo');

    expect(await screen.findByText(EDITED.remediation)).toBeInTheDocument();
    expect(screen.getByText('Nothing was undone')).toBeInTheDocument();
    expect(live(engine)).toEqual([]);
  });

  it('undoes no other setup when the newest restore is another one by then', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] }), oldRun()]);
    startApp(engine);
    await press('Undo changes');
    await screen.findByText(`1 setting will be restored to how it was before ${NEW_SETUP}`);
    engine.run(NEW_RUN).filesUndone = true;
    await press('Undo');

    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(live(engine)).toEqual([]);
    await press('Check again');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
  });

  it('says that the engine did not answer', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] })]);
    startApp(engine);
    await press('Undo changes');
    await screen.findByText('Undo settings changes');
    engine.fails['revert preview'] = 'no answer';
    await press('Undo');
    expect(await screen.findByText('Endstate stopped responding.')).toBeInTheDocument();
    expect(live(engine)).toEqual([]);
  });
});

describe('an undo while the engine works', () => {
  it('keeps Back shut until the result of the card is there', async () => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'] })]);
    startApp(engine);
    await press('Undo changes');
    let finish = () => {};
    engine.before['rollback live'] = () => new Promise<void>((resolve) => { finish = resolve; });
    await press('Confirm undo');

    expect(screen.getByTestId('setup-flow-back')).toBeDisabled();
    screen.getAllByRole('button', { name: 'Back to profiles' }).forEach((back) => expect(back).toBeDisabled());
    finish();
    expect(await screen.findByText(/^Undo finished/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('setup-flow-back')).toBeEnabled());
  });
});

describe('an interrupted restore', () => {
  it('promises only a try, and reports no count of settings when nothing else was left to undo', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] })]);
    engine.records = 'interrupted';
    engine.interruptedRun = NEW_RUN;
    const onUndoComplete = vi.fn();
    startApp(engine, { onUndoComplete });
    await press('Undo changes');
    expect(await screen.findByText('Choose Undo to try to put back what it changed. If that works, Undo goes on to the newest finished restore, which Endstate can only name afterwards.')).toBeInTheDocument();
    await press('Undo');
    expect(await screen.findByText('What the interrupted restore changed was put back.')).toBeInTheDocument();
    expect(said()).not.toMatch(/0 settings/);
    expect(onUndoComplete).not.toHaveBeenCalled();
  });
});

describe('settings of another restore that wait', () => {
  it('does not hold back the undo of the setup that the revert finished', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/panel'], waits: true }), oldRun({ apps: ['org.example.Writer'], files: ['/home/example/.writerrc'] })]);
    const onUndone = vi.fn();
    renderWithProviders(
      <SetupRunControls runId={OLD_RUN} restored onUndone={onUndone} leftoverAfterRevert="nothing"
        onRollback={(dryRun) => engine.rollback(OLD_RUN, dryRun)} onRevert={(dryRun) => engine.revert(dryRun, true)} />,
    );
    await press('Preview undo');
    await press('Confirm undo');
    expect(await screen.findByText('Undo complete')).toBeInTheDocument();
    expect(screen.getByText('1 setting of another setup has to wait')).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledWith({ apps: true, files: true, verdict: 'Undo complete' });
  });
});

/**
 * A person who starts at the profile list and does what each screen offers, until it says that
 * nothing is left or that the engine stops the undo. On the way, what a screen promises is held
 * against what the engine then changed.
 */
describe('following "Undo changes" to the end', () => {
  const REFUSED = { code: 'ENGINE_REFUSED', message: 'The history cannot be read.', remediation: 'Restart the computer. Then run the command again.' };
  const NO_ANSWER = 'Endstate stopped responding.';
  const NAMES: Record<string, string> = { [NEW_RUN]: NEW_SETUP, [OLD_RUN]: OLD_SETUP };

  interface Obstacle { says?: string; ofApps?: boolean; set: (engine: UndoEngine, newest: UndoRun) => void }
  const fails = (call: keyof UndoEngine['fails'], failure: Exclude<UndoEngine['fails'][typeof call], undefined>, says: string): Obstacle =>
    ({ says, ofApps: !call.startsWith('revert'), set: (engine) => { engine.fails[call] = failure; } });
  const obstacles: Record<string, Obstacle> = {
    'nothing in the way': { set: () => {} },
    'the newest apps undone before': { set: (_engine, newest) => { newest.appsUndone = !!newest.apps; } },
    'the newest settings undone before': { set: (_engine, newest) => { newest.filesUndone = !!newest.files; } },
    'the recorded runs not listed': fails('generations', REFUSED, REFUSED.remediation),
    'no answer to the list of runs': fails('generations', 'no answer', NO_ANSWER),
    'the apps preview refused': fails('rollback preview', REFUSED, REFUSED.remediation),
    'no answer to the apps preview': fails('rollback preview', 'no answer', NO_ANSWER),
    'the apps undo failed': fails('rollback live', REFUSED, REFUSED.remediation),
    'no answer to the apps undo': fails('rollback live', 'no answer', NO_ANSWER),
    'the settings preview refused': fails('revert preview', EDITED, EDITED.remediation),
    'no answer to the settings preview': fails('revert preview', 'no answer', NO_ANSWER),
    'the settings undo failed': fails('revert live', REFUSED, REFUSED.remediation),
    'no answer to the settings undo': fails('revert live', 'no answer', NO_ANSWER),
    'the newest settings have to wait': { says: 'Log in to a Plasma session. Then undo again.', set: (_engine, newest) => { newest.waits = true; } },
    'an interrupted restore of the newest setup': { set: (engine, newest) => { engine.records = 'interrupted'; engine.interruptedRun = newest.files && newest.id; } },
    'an interrupted restore of no setup here': { set: (engine) => { engine.records = 'interrupted'; } },
    'a damaged restore record': { says: 'record-1', set: (engine) => { engine.records = 'damaged'; } },
    'a stray file in the restore records': { says: 'notes.txt', set: (engine) => { engine.records = 'stray file'; } },
  };
  const newestSetups: Record<string, Partial<UndoRun>> = {
    'apps only': { apps: ['org.example.Editor'] },
    'settings only': { files: ['/home/example/.editorrc'] },
    both: { apps: ['org.example.Editor'], preferences: true, files: ['/home/example/.editorrc'] },
  };
  const hosts = { linux: {}, 'linux, restarted at every step': { restart: true }, windows: { windows: true } } as Record<string, { restart?: boolean; windows?: boolean }>;

  /** The parts of each setup that are not undone. Windows has no undo of apps. */
  const left = (engine: UndoEngine, windows?: boolean) => engine.runs.flatMap((run) => [
    ...(run.apps && !run.appsUndone && !windows ? [`apps ${run.id}`] : []),
    ...(run.files && !run.filesUndone ? [`settings ${run.id}`] : []),
  ]);
  /** The person does what the engine says. */
  const removeObstacle = (engine: UndoEngine, newest: UndoRun) => {
    Object.keys(engine.fails).forEach((call) => { delete engine.fails[call as keyof UndoEngine['fails']]; });
    engine.records = 'fine';
    newest.waits = false;
  };
  const settled = () => waitFor(() => {
    expect(said()).not.toMatch(/Checking for recent changes|Undoing changes|Checking undo/);
    expect(screen.getByTestId('setup-flow-back')).toBeEnabled();
  });
  const undoButton = () => button(/^(Confirm undo|Undo|Try again)$/);
  const click = async (target: HTMLElement) => { fireEvent.click(target); await settled(); };

  /** Press the undo on screen and hold its words, before and after, against what the engine changed. */
  async function undoAndCompare(engine: UndoEngine, windows?: boolean): Promise<boolean> {
    const before = left(engine, windows);
    const from = live(engine).length;
    const finishes = said().includes('Undo has to finish a restore first');
    const named = [NEW_RUN, OLD_RUN].filter((id) => said().includes(`Undo ${NAMES[id]}`) || said().includes(`will be restored to how it was before ${NAMES[id]}`));
    const promised = [
      ...(/To remove · /.test(said()) ? [`apps ${named[0]}`] : []),
      ...(/To undo · |will be restored to how it was/.test(said()) ? [`settings ${named[0]}`] : []),
    ];
    expect(named).toHaveLength(finishes ? 0 : 1);
    const appsHeldBack = said().includes('Apps and app preferences are not part of this undo.');
    const settingsWait = said().includes('has to wait') && !promised.some((part) => part.startsWith('settings'));
    await click(undoButton()!);

    const changed = before.filter((part) => !left(engine, windows).includes(part));
    if (finishes) {
      // No screen can name beforehand what a live revert goes on to; afterwards the result does.
      const reverted = live(engine).slice(from).map((call) => call.split(' ')[2]).filter(Boolean);
      expect([NEW_RUN, OLD_RUN].filter((id) => said().includes(`restored to how it was before ${NAMES[id]}`))).toEqual(reverted);
      expect(said().includes('What the interrupted restore changed was put back.')).toBe(engine.records === 'fine');
      return engine.records === 'fine';
    }
    expect(promised).toEqual(expect.arrayContaining(changed));
    expect(/Removed · /.test(said())).toBe(changed.some((part) => part.startsWith('apps')));
    expect(/settings and files were undone\.|setting restored to how it was/.test(said())).toBe(changed.some((part) => part.startsWith('settings')));
    if (changed.length === promised.length && !appsHeldBack) {
      expect(said()).toMatch(settingsWait ? /Undo finished, settings files stay/ : /Undo complete|Undo finished|hanges undone/);
      if (left(engine, windows).some((part) => part.endsWith(named[0]))) expect(said()).not.toContain('Undo complete');
    }
    else {
      expect(said()).not.toMatch(/Undo complete|Undo finished|hanges undone/);
      expect(said()).toMatch(changed.length ? /Undo partially completed/ : /Nothing was undone|Undo failed|Undo result unavailable|Something went wrong/);
    }
    return changed.length > 0;
  }

  async function follow(engine: UndoEngine, { restart, windows }: { restart?: boolean; windows?: boolean }): Promise<'nothing left' | 'stopped'> {
    let app = startApp(engine, { windows });
    for (let look = 0; look < 8; look += 1) {
      if (restart && look) {
        app.unmount();
        app = startApp(engine, { windows });
      }
      await click(await screen.findByText('Undo changes'));
      expect(said()).toContain('Undo the changes from a setup');
      if (screen.queryByText('Nothing to undo')) return 'nothing left';
      if (!undoButton() && button('Show that undo')) await click(button('Show that undo')!);
      if (!undoButton() || !await undoAndCompare(engine, windows)) return 'stopped';
      await click(screen.getByTestId('setup-flow-back'));
    }
    throw new Error('The screens send the person round in a circle.');
  }

  const cases = Object.keys(obstacles).flatMap((obstacle) => Object.keys(newestSetups).flatMap((newest) =>
    ['no older setup', 'an older setup'].flatMap((older) => Object.keys(hosts)
      .filter((host) => !(hosts[host].windows && obstacles[obstacle].ofApps)).map((host) => ({ obstacle, newest, older, host })))));

  it.each(cases)('$obstacle, newest setup with $newest, $older ($host)', async ({ obstacle, newest, older, host }) => {
    const setup = newRun(newestSetups[newest]);
    const engine = new UndoEngine([setup, ...(older === 'an older setup' ? [oldRun({ apps: ['org.example.Writer'], files: ['/home/example/.writerrc'] })] : [])]);
    obstacles[obstacle].set(engine, setup);

    const { windows } = hosts[host];
    if (await follow(engine, hosts[host]) === 'nothing left') {
      expect(left(engine, windows)).toEqual([]);
      return;
    }
    expect(said()).toContain(obstacles[obstacle].says ?? 'no obstacle may stop this undo');

    // The button on screen then leads on, and all can be undone.
    removeObstacle(engine, setup);
    await click(button(/^(Check again|Try again|Preview undo)$/)!);
    expect(undoButton() ?? button('Show that undo') ?? screen.queryByText('Nothing to undo')).toBeTruthy();
    cleanup();
    expect(await follow(engine, hosts[host])).toBe('nothing left');
    expect(left(engine, windows)).toEqual([]);
  });

  const cardCases = cases.filter(({ obstacle, host }) => host === 'linux' && !/list/.test(obstacle));

  it.each(cardCases)("on the setup's own card: $obstacle, newest setup with $newest, $older", async ({ obstacle, newest, older }) => {
    const setup = newRun(newestSetups[newest]);
    const engine = new UndoEngine([setup, ...(older === 'an older setup' ? [oldRun({ apps: ['org.example.Writer'], files: ['/home/example/.writerrc'] })] : [])]);
    obstacles[obstacle].set(engine, setup);
    const others = left(engine).filter((part) => part.endsWith(OLD_RUN));
    const own = () => left(engine).filter((part) => part.endsWith(NEW_RUN));
    renderWithProviders(
      <SetupRunControls runId={NEW_RUN} restored={!!setup.files}
        actions={(setup.apps ?? []).map((ref) => ({ type: 'app', id: ref, ref, driver: 'nix', status: 'installed' }))}
        onRollback={(dryRun) => engine.rollback(NEW_RUN, dryRun)} onRevert={(dryRun) => engine.revert(dryRun)} />,
    );
    const card = () => screen.getByRole('region', { name: 'Run actions' }).textContent ?? '';
    const pressCard = async (name: string) => {
      fireEvent.click(button(name)!);
      await waitFor(() => expect(card()).not.toMatch(/Undoing changes|Checking undo/));
    };

    const before = own();
    await pressCard('Preview undo');
    const promised = [...(/To remove · /.test(card()) ? [`apps ${NEW_RUN}`] : []), ...(/To undo · /.test(card()) ? [`settings ${NEW_RUN}`] : [])];
    if (button('Confirm undo')) await pressCard('Confirm undo');
    const changed = before.filter((part) => !own().includes(part));
    expect(promised).toEqual(expect.arrayContaining(changed));
    if (own().length) {
      expect(card()).not.toContain('Undo complete');
      // Without app preferences the rollback says nothing about the records, and only a try can show the damage.
      const namesTheCause = obstacle !== 'a damaged restore record' || !!setup.preferences;
      expect(card()).toContain((namesTheCause && obstacles[obstacle].says) || 'A restore was interrupted. Undo changes, in the profile list, tries to finish it first.');

      removeObstacle(engine, setup);
      await pressCard('Preview undo');
      await pressCard('Confirm undo');
      expect(own()).toEqual([]);
    }
    expect(left(engine).filter((part) => part.endsWith(OLD_RUN))).toEqual(others);
  });
});
