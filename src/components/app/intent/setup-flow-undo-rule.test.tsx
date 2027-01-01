/** Which undo a result leads to, and where a person is after it: an undo is of one run, and a result with more than one has the page that looks at all. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { whileComputerChanges } from '@/lib/computer-state';
import { HostOsContext } from '@/lib/host-os';
import { FILE_CHANGED } from '@/lib/setup-look';
import { looks } from '../../../test/fake-look';
import { install, openSetup, startButton } from '../../../test/setup-flow';
import { renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { CAME_ALONG, NEW_RUN, OLD_RUN, UndoEngine, type UndoRun } from '../../../test/undo-engine';
import { gone, pressUndo } from '../../../test/undo-page';
import { SetupFlow, type ApplyResult } from './setup-flow';

const FILE = '/home/example/.editorrc';
const EARLIER_SETUP = 'apply-20261218-100000-000-cccccccc-host';
const UNDONE = 'You started an undo since, so this may no longer be true. “Undo changes” shows what can still go back.';
const LOST = 'One run of this setup ended without an answer, so this may no longer be true';
const profile = { path: '/home/example/one.jsonc', name: 'one', displayName: 'one', appCount: 2 } as never;
const base = {
  profiles: [profile], onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn(), onFileDrop: vi.fn(), liveAppEvents: [], isRunning: false,
} as never as Parameters<typeof SetupFlow>[0];

type State = 'installed' | 'failed' | 'asks' | 'waits';
const app = (id: string, status: string) => ({ id, ref: `org.example.${id}`, name: id, driver: 'flatpak', status, ...(status === 'failed' ? { reason: 'install_failed', message: 'exit code 7' } : {}) });
/** Player waits for a yes to its licence, until a choice has it. */
const licensed = (choices: Record<string, unknown> = {}) => {
  const isAccepted = 'winget:Example.Player' in choices;
  return { ...app('Player', isAccepted ? 'to_install' : 'skipped'), mapping: { sourceId: 'winget:Example.Player', class: 'exact', requiresUnfree: true }, ...(isAccepted ? {} : { reason: 'unfree_consent_required' }) };
};
/** Player waits for the one-time setup of this computer. */
const waiting = { ...app('Player', 'skipped'), driver: 'nix', reason: 'backend_unavailable', message: 'Package backend is not set up; skipped' };
const oneTimeSetup = (code: string) => [{ code: `backend_setup_${code}`, message: 'A setup that happens once needs the administrator password.', driver: 'nix' }];
/**
 * A run: what became of its apps, and what the engine holds of it. `isLost`: the run does its work, and its answer does
 * not arrive. `isRefused`: the setup file changed, so the engine did nothing. `isPreview`: it did nothing either.
 */
interface Run { apps: Record<string, State>; holds?: Partial<UndoRun>; isLost?: boolean; isRefused?: boolean; isPreview?: boolean; warnings?: unknown[] }

/** Reader and Player are to come. Each run after the first one is started by the test. */
async function setUp(runs: Run[], { windows = false, before = [] as UndoRun[], onPark, start }: { windows?: boolean; before?: UndoRun[]; onPark?: () => void; start?: string } = {}) {
  const engine = new UndoEngine([...before]);
  const ids = [OLD_RUN, NEW_RUN];
  const isFirst = (state: State) => Object.values(runs[0].apps).includes(state);
  const player = () => (isFirst('asks') ? licensed(chosen) : isFirst('waits') ? waiting : app('Player', 'to_install'));
  let ran = 0;
  // The app keeps the choices with the save, and a look that names none has them.
  let chosen = {};
  const onUndoComplete = vi.fn();
  const flow = (palette: { pendingUndo?: boolean } = {}) => <HostOsContext.Provider value={windows ? 'windows' : 'linux'}><SetupFlow
    {...base}
    {...palette}
    onPark={onPark}
    onUndoComplete={onUndoComplete}
    onPreview={looks(async (_, { destinationChoices = chosen }) => {
      chosen = destinationChoices;
      return { installed: 2, alreadyPresent: 0, appEvents: [], destinationChoices, actions: [app('Reader', ran > 0 ? 'present' : 'to_install'), player()], warnings: isFirst('waits') ? oneTimeSetup('required') : [] } as never;
    })}
    onApply={vi.fn(async (_profile: unknown, scope: unknown) => {
      const { apps, holds, isLost, isRefused, isPreview, warnings } = runs[ran];
      const id = ids[ran];
      ran += 1;
      if (isRefused) throw new Error(FILE_CHANGED);
      const came = Object.keys(apps).filter((name) => apps[name] === 'installed').map((name) => `org.example.${name}`);
      if (!isPreview && (came.length || holds)) engine.runs.unshift({ id, apps: came.length && !windows ? came : undefined, ...holds });
      if (isLost) throw new Error('Endstate stopped responding.');
      const isWhole = !Object.values(apps).includes('failed');
      return {
        success: isWhole, outcome: isWhole ? 'complete' : 'partial', dryRun: isPreview, stateRunId: id, scope, installed: came.length, alreadyPresent: 0, failed: 0, skipped: 0, warnings,
        actions: Object.entries(apps).map(([name, state]) => (state === 'asks' ? licensed() : state === 'waits' ? waiting : app(name, state))),
        appEvents: holds?.files || holds?.editedFiles ? [{ app: FILE, action: '', kind: 'restore', restoreStatus: 'restored', module: 'apps.Reader' }] : [],
      } as unknown as ApplyResult;
    }) as never}
    onUndoDryRun={(skip) => engine.revert(true, skip)} onUndoExecute={(skip) => whileComputerChanges('revert', [], () => engine.revert(false, skip))}
    onRollbackRun={windows ? undefined : (id, dryRun) => whileComputerChanges('rollback', dryRun ? ['--dry-run'] : [], () => engine.rollback(id, dryRun))}
    onListGenerations={windows ? undefined : engine.generations}
  /></HostOsContext.Provider>;
  const view = renderWithProviders(flow());
  await openSetup('one');
  // The yes to the one-time setup is a press of its own. Without it, Install leaves Player out.
  if (!start && isFirst('waits')) await press('Set it up');
  await (start ? press(start) : install());
  /** The undo of the command palette, which is there on every screen. */
  return { engine, onUndoComplete, undoFromPalette: () => view.rerender(flow({ pendingUndo: true })) };
}

const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const press = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
const back = async () => userEvent.click(screen.getByTestId('setup-flow-back'));
const isResult = async (undo: string | null) => {
  await waitFor(() => expect(screen.queryByTestId('setup-result')).not.toBeNull());
  expect(screen.queryAllByRole('button', { name: /^Undo/ }).map(({ textContent }) => textContent)).toEqual(undo ? [undo] : []);
};
const since = () => screen.queryByTestId('since')?.textContent ?? null;
const live = (engine: UndoEngine) => engine.calls.filter((call) => call.includes('live'));
const tryPlayerAgain = async () => {
  await press('Try again: Player');
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull(), { timeout: 4000 });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Undo changes' })).toBeEnabled(), { timeout: 4000 });
};

const BOTH: Run = { apps: { Reader: 'installed', Player: 'installed' } };
const ONE_OF_TWO: Run = { apps: { Reader: 'installed', Player: 'failed' } };
const PLAYER: Run = { apps: { Player: 'installed' } };

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z'), toFake: ['Date'] }));
afterEach(() => {
  // No sentence of an undo counts the tries of a setup.
  expect(document.body.textContent).not.toMatch(/\b(first|second|third) (try|run)\b/i);
  vi.useRealTimers();
});

describe('a result with one run', () => {
  it('opens the undo of that run, asks only about it, and leads back to the result', async () => {
    const { engine } = await setUp([{ ...BOTH, holds: { files: [FILE] } }], { before: [{ id: EARLIER_SETUP, apps: ['org.example.Writer'] }] });
    await isResult('Undo this setup');
    expect(since()).toBeNull();
    await press('Undo this setup');
    await screen.findByRole('heading', { name: 'Undo the setup from one?' });
    expect(engine.calls).toEqual([`rollback preview ${OLD_RUN}`, 'revert preview']);
    await pressUndo();
    await waitFor(() => expect(title()).toBe('The apps are back to how they were'));
    expect(live(engine)).toEqual([`rollback live ${OLD_RUN}`, `revert live ${OLD_RUN}`]);
    expect(screen.queryByTestId('setup-flow-back')).toBeNull();
    const asked = engine.calls.length;
    await press('Done');
    await isResult('Undo changes');
    expect(screen.getByTestId('setup-flow-back')).toBeVisible();
    expect(since()).toBe(UNDONE);
    expect(engine.calls).toHaveLength(asked);
  });

  it.each(['Cancel', 'Back'])('says nothing of an undo that did not happen: %s', async (way) => {
    const { engine } = await setUp([BOTH]);
    await press('Undo this setup');
    await screen.findByRole('heading', { name: 'Undo the setup from one?' });
    await (way === 'Back' ? back() : press(way));
    await isResult('Undo this setup');
    expect(since()).toBeNull();
    expect(live(engine)).toEqual([]);
  });
});

describe('a result after an undo that started, whatever came of it', () => {
  const isMarkedAfter = async (way: string) => {
    await press(way);
    await isResult('Undo changes');
    expect(since()).toBe(UNDONE);
  };
  const REFUSED = { code: 'INTERNAL_ERROR', message: 'Endstate did nothing, because its folder is read-only.' };
  const EDITED: Run = { apps: { Reader: 'installed', Player: 'installed' }, holds: { preferences: true, preferenceEdited: true } };

  it.each<[string, Run, UndoEngine['fails'], string]>([
    ['its answer was lost (Linux)', BOTH, { 'rollback live': 'answer lost' }, 'Undo ran into a problem'],
    ['its answer has no data (Linux)', BOTH, { 'rollback live': 'empty answer' }, 'Undo ran into a problem'],
    ['the engine refused it (Linux)', BOTH, { 'rollback live': REFUSED }, 'Undo ran into a problem'],
    ['it kept a changed preference and closed the setup', EDITED, {}, 'Nothing was undone'],
  ])('says that it may no longer be true, and leads to “Undo changes”: %s', async (_, run, fails, end) => {
    const { engine } = await setUp([run]);
    await isResult('Undo this setup');
    await press('Undo this setup');
    Object.assign(engine.fails, fails);
    await press(/^Undo (this setup|\d apps?)$/);
    await waitFor(() => expect(title()).toBe(end));
    expect(live(engine)).toEqual([`rollback live ${OLD_RUN}`]);
    await isMarkedAfter('Done');
  });

  it.each<[string, UndoEngine['fails']]>([
    ['its answer was lost (Windows)', { 'revert live': 'answer lost' }],
    ['the engine refused it (Windows)', { 'revert live': REFUSED }],
  ])('says that it may no longer be true, and leads to “Undo changes”: %s', async (_, fails) => {
    const { engine, onUndoComplete } = await setUp([{ ...BOTH, holds: { files: [FILE] } }], { windows: true });
    await press('Undo the settings');
    Object.assign(engine.fails, fails);
    await press('Undo the settings');
    await waitFor(() => expect(title()).toBe('Undo ran into a problem'));
    expect(onUndoComplete).not.toHaveBeenCalled();
    await isMarkedAfter('Leave it');
  });

  it('says nothing when the look at the undo failed, because no undo started', async () => {
    const { engine } = await setUp([BOTH]);
    engine.fails['rollback preview'] = REFUSED;
    await press('Undo this setup');
    await waitFor(() => expect(title()).toBe('Endstate can’t undo this now'));
    await press('Done');
    await isResult('Undo this setup');
    expect(since()).toBeNull();
    expect(live(engine)).toEqual([]);
  });
});

describe('a new run or a new look, which covers a result', () => {
  const ONE_WAITS: Run = { apps: { Reader: 'installed', Player: 'waits' } };
  const SET_UP: Run = { apps: { Player: 'installed' } };
  /** The question about the one-time setup stays open, so this run does not do it. */
  const DECLINE = 'Install 1 app';

  it.each<[string, Run, string | undefined, string]>([
    ['“Set up and install”', ONE_WAITS, DECLINE, 'Set up and install'],
    ['“Try again” of the one-time setup', { ...ONE_WAITS, warnings: oneTimeSetup('failed') }, undefined, 'Try again'],
  ])('leads back to that result when the answer of the run is lost: %s', async (_, first, start, again) => {
    const { engine } = await setUp([first, { ...SET_UP, isLost: true }], { start });
    await isResult('Undo this setup');
    await press(again);
    await waitFor(() => expect(title()).toBe('The setup did not finish'));
    await press('Back to your choices');
    await startButton();
    await back();
    await isResult('Undo changes');
    expect(since()).toBe(LOST);
    await press('Undo changes');
    await screen.findByRole('button', { name: 'Undo this setup' });
    expect(engine.calls.pop()).toBe(`rollback preview ${NEW_RUN}`);
  });

  it.each<[string, Run, string | undefined, string]>([
    ['“Set up and install”', ONE_WAITS, DECLINE, 'Set up and install'],
    ['“Try again” of the one-time setup', { ...ONE_WAITS, warnings: oneTimeSetup('failed') }, undefined, 'Try again'],
  ])('leads back to that result, with its own undo, when the setup file changed and nothing ran: %s', async (_, first, start, again) => {
    const { engine } = await setUp([first, { ...SET_UP, isRefused: true }], { start });
    await press(again);
    await screen.findByText(FILE_CHANGED);
    await back();
    await isResult('Undo this setup');
    expect(since()).toBeNull();
    await press('Undo this setup');
    await screen.findByRole('button', { name: 'Undo this setup' });
    expect(engine.calls).toEqual([`rollback preview ${OLD_RUN}`, 'revert preview']);
  });

  it('has only the new result when the run has one', async () => {
    await setUp([ONE_WAITS, SET_UP], { start: DECLINE });
    await press('Set up and install');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Set up and install' })).toBeNull());
    await isResult('Undo changes');
    expect(since()).toBeNull();
    await back();
    expect(title()).toBe('Set up from what?');
  });

  it('leads back to that result from a preview run, which did nothing', async () => {
    const onPark = vi.fn();
    await setUp([ONE_WAITS, { ...SET_UP, isPreview: true }], { start: DECLINE, onPark });
    await press('Set up and install');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Set up and install' })).toBeNull());
    await isResult(null);
    await back();
    await isResult('Undo this setup');
    expect(since()).toBeNull();
    expect(onPark).not.toHaveBeenCalled();
    await back();
    expect(onPark).toHaveBeenCalledOnce();
  });

  it('keeps the mark with that result, and not with a preview run that came later', async () => {
    await setUp([ONE_WAITS, { ...SET_UP, isLost: true }, { ...SET_UP, isPreview: true }], { start: DECLINE });
    await press('Set up and install');
    await press('Back to your choices');
    await userEvent.click(await startButton());
    await isResult(null);
    expect(since()).toBeNull();
    await back();
    await isResult('Undo changes');
    expect(since()).toContain('ended without an answer');
  });

  it('leads back to that result after an undo of the command palette', async () => {
    const { engine, undoFromPalette } = await setUp([{ apps: { Reader: 'installed', Player: 'asks' } }]);
    await press('Go through 1 licence');
    await press('Accept and install');
    await startButton();
    undoFromPalette();
    await pressUndo();
    await waitFor(() => expect(gone()).toEqual(['Reader']));
    const asked = engine.calls.length;
    await press('Done');
    await isResult('Undo changes');
    expect(since()).toBe(UNDONE);
    expect(engine.calls).toHaveLength(asked);
  });

  it('leads back to the review that covers it when the undo of the command palette did not start', async () => {
    const { engine, undoFromPalette } = await setUp([{ apps: { Reader: 'installed', Player: 'asks' } }]);
    await press('Go through 1 licence');
    await press('Accept and install');
    await startButton();
    undoFromPalette();
    await screen.findByRole('button', { name: 'Undo this setup' });
    await press('Cancel');
    await startButton();
    await back();
    await isResult('Undo this setup');
    expect(since()).toBeNull();
    expect(live(engine)).toEqual([]);
  });
});

describe('what the engine says in its field `warning`', () => {
  const RIGHTS = 'The system asked for an administrator’s permission and did not get it.';
  it.each<[string, string, string, string]>([
    ['the constant', CAME_ALONG, 'The apps are back to how they were', 'Some apps bring other parts along, and those can stay on this computer. Endstate keeps no list of them.'],
    ['the constant with another sentence', `${RIGHTS} ${CAME_ALONG}`, 'Partly undone', `${RIGHTS} ${CAME_ALONG}`],
    ['a text that this app does not know', 'One part stays.', 'Partly undone', 'One part stays'],
  ])('stands on the page before and after the undo, and the title counts it: %s', async (_, warning, end, line) => {
    const { engine } = await setUp([{ ...BOTH, holds: { files: [FILE] } }]);
    engine.warning = warning;
    await press('Undo this setup');
    await screen.findByRole('heading', { name: 'Undo the setup from one?' });
    expect(screen.getByText(line)).toBeVisible();
    await pressUndo();
    await waitFor(() => expect(title()).toBe(end));
    expect(screen.getByText(line)).toBeVisible();
  });
});

describe('a run with the one-time setup of a package manager', () => {
  const STAYS = 'What the one-time setup put on this computer stays';
  const ONE_WAITS: Run = { apps: { Reader: 'installed', Player: 'waits' } };
  /** The question about the setup stays open, so this run does not do it. */
  const DECLINE = 'Install 1 app';

  it.each<[string, string | undefined, string | undefined, number]>([
    ['ran', undefined, undefined, 1],
    ['failed and may have left a part', undefined, 'failed', 1],
    ['was cancelled at the password', undefined, 'cancelled', 0],
    ['got a no', DECLINE, undefined, 0],
  ])('says after the undo what stays of a setup that %s', async (_, start, code, times) => {
    await setUp([{ ...ONE_WAITS, ...(code ? { warnings: oneTimeSetup(code) } : {}) }], { start });
    await isResult('Undo this setup');
    await press('Undo this setup');
    await pressUndo();
    await waitFor(() => expect(title()).toBe('The apps are back to how they were'));
    expect(screen.queryAllByText(STAYS)).toHaveLength(times);
  });

  it('says it of the run with the setup, and not of the one before it', async () => {
    await setUp([ONE_WAITS, PLAYER], { start: DECLINE });
    await press('Set up and install');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Set up and install' })).toBeNull());
    await press('Undo changes');
    await pressUndo();
    await waitFor(() => expect(gone()).toEqual(['Player']));
    expect(screen.getByText(STAYS)).toBeInTheDocument();
    await press('Done');
    await pressUndo();
    await waitFor(() => expect(gone()).toEqual(['Reader']));
    expect(screen.queryByText(STAYS)).toBeNull();
  });
});

describe('a result with more than one run', () => {
  it.each<[string, Run]>([['brought its app', PLAYER], ['failed', { apps: { Player: 'failed' } }]])('leads to the page that looks at every setup when “Try again” %s', async (_, second) => {
    const { engine } = await setUp([ONE_OF_TWO, second]);
    await isResult('Undo this setup');
    await tryPlayerAgain();
    await isResult('Undo changes');
    await press('Undo changes');
    await screen.findByRole('button', { name: 'Undo this setup' });
    // It goes by the history of the engine, and by no order that this app remembers.
    expect(engine.calls).toEqual(['revert preview', 'generations', `rollback preview ${engine.runs[0].id}`]);
  });

  it('undoes one run at a time, looks again after each, and ends at the result', async () => {
    const { engine } = await setUp([ONE_OF_TWO, PLAYER], { before: [{ id: EARLIER_SETUP, apps: ['org.example.Writer'] }] });
    await tryPlayerAgain();
    await press('Undo changes');
    await pressUndo();
    await waitFor(() => expect(title()).toBe('The apps are back to how they were'));
    // The page speaks of the one run, and says of no other that it is there, or that it is not.
    expect(gone()).toEqual(['Player']);
    expect(live(engine)).toEqual([`rollback live ${NEW_RUN}`]);
    await press('Done');
    await pressUndo();
    await waitFor(() => expect(gone()).toEqual(['Reader']));
    await press('Done');
    // What the engine has next is another setup's, so the result is where the person came from.
    await isResult('Undo changes');
    expect(since()).toBe(UNDONE);
    expect(live(engine)).toEqual([`rollback live ${NEW_RUN}`, `rollback live ${OLD_RUN}`]);
  });

  it.each(['Cancel', 'Back'])('goes back to the result halfway: %s', async (way) => {
    const onPark = vi.fn();
    const { engine } = await setUp([ONE_OF_TWO, PLAYER], { onPark });
    await tryPlayerAgain();
    await press('Undo changes');
    await pressUndo();
    await waitFor(() => expect(gone()).toEqual(['Player']));
    await press('Done');
    await screen.findByRole('button', { name: 'Undo this setup' });
    await (way === 'Back' ? back() : press(way));
    await isResult('Undo changes');
    expect(since()).toBe(UNDONE);
    expect(onPark).not.toHaveBeenCalled();
    expect(live(engine)).toEqual([`rollback live ${NEW_RUN}`]);
  });
});

describe('a run whose answer was lost', () => {
  it('leaves the undo of “Try again” to the page that looks at every setup', async () => {
    const { engine } = await setUp([ONE_OF_TWO, { ...PLAYER, isLost: true }]);
    await tryPlayerAgain();
    await isResult('Undo changes');
    expect(since()).toBe(LOST);
    await press('Undo changes');
    await pressUndo();
    await waitFor(() => expect(gone()).toEqual(['Player']));
    expect(live(engine)).toEqual([`rollback live ${NEW_RUN}`]);
  });

  it('keeps the result of the run before it, after “Back to your choices” and Back', async () => {
    const { engine } = await setUp([{ apps: { Reader: 'installed', Player: 'asks' } }, { ...PLAYER, isLost: true }]);
    await isResult('Undo this setup');
    await press('Go through 1 licence');
    await press('Accept and install');
    await startButton();
    await install();
    await waitFor(() => expect(title()).toBe('The setup did not finish'));
    await press('See what happened');
    expect(screen.getByTestId('way-back')).toHaveTextContent('A part of it may be done. “Undo changes” shows what can go back');
    await userEvent.keyboard('{Escape}');
    await press('Back to your choices');
    await startButton();
    await back();
    await isResult('Undo changes');
    expect(since()).toBe(LOST);
    await press('Undo changes');
    await screen.findByRole('button', { name: 'Undo this setup' });
    expect(engine.calls.pop()).toBe(`rollback preview ${NEW_RUN}`);
  });
});

describe('“Undo changes” on the page with the saves', () => {
  it('goes back to the saves after an undo, as it always did', async () => {
    const engine = new UndoEngine([{ id: NEW_RUN, apps: ['org.example.Player'] }, { id: OLD_RUN, apps: ['org.example.Reader'] }]);
    renderWithProviders(<SetupFlow {...base} onPreview={vi.fn() as never} onApply={vi.fn() as never} onUndoDryRun={(skip) => engine.revert(true, skip)}
      onUndoExecute={(skip) => engine.revert(false, skip)} onRollbackRun={engine.rollback} onListGenerations={engine.generations} />);
    await press('Undo changes');
    await pressUndo();
    await waitFor(() => expect(gone()).toEqual(['org.example.Player']));
    const asked = engine.calls.length;
    await press('Done');
    expect(title()).toBe('Set up from what?');
    expect(engine.calls).toHaveLength(asked);
  });
});

describe('Windows, where no undo takes an app back', () => {
  const EMPTY = 'Endstate has no settings of a setup to put back. Apps that a setup installed stay, and you can remove them in the Windows settings.';

  it('has no undo after a setup of apps only, and the page for it says what it cannot do', async () => {
    const { engine } = await setUp([BOTH], { windows: true });
    await isResult(null);
    expect(screen.getByTestId('way-back')).toHaveTextContent('The apps stay, and you can remove them in the Windows settings');
    await back();
    await press('Undo changes');
    await waitFor(() => expect(title()).toBe('Nothing to undo'));
    expect(screen.getByText(EMPTY)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/No recent setup changes/);
    expect(engine.calls).toEqual(['revert preview']);
  });

  it('undoes the settings of one run, and says that the apps stay', async () => {
    const { engine, onUndoComplete } = await setUp([{ ...BOTH, holds: { files: [FILE] } }], { windows: true });
    await isResult('Undo the settings');
    await press('Undo the settings');
    await press('Undo the settings');
    await waitFor(() => expect(title()).toBe('The settings are back'));
    expect(screen.getByText('This undo does not cover apps or app preferences. To remove an app, use Windows Settings.')).toBeVisible();
    expect(onUndoComplete).toHaveBeenCalledOnce();
    await press('Done');
    await isResult('Undo changes');
    expect(since()).toBe(UNDONE);
    expect(live(engine)).toEqual([`revert live ${OLD_RUN}`]);
  });
});
