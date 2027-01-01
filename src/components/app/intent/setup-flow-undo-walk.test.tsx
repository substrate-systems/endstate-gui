/**
 * Undo from the profile list and from a setup's card against an engine that keeps state: which
 * setup the screen names, which one the button changes, and where the person ends up.
 * test/undo-engine.ts lists every answer that the engine can give, and which ones are walked here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { openRunUndo } from '../../../test/setup-run';
import { cleanup, fireEvent, renderWithProviders, screen, waitFor } from '../../../test/test-utils';
import { HOLDS, NEW_RUN, NOT_WRITTEN, OLD_RUN, UndoEngine, type UndoRun } from '../../../test/undo-engine';
import { SetupFlow } from './setup-flow';
import { gone, leaving, pressUndo, UNDO } from '../../../test/undo-page';

const OLD_SETUP = 'an earlier setup (“Writing setup”, 3 days ago)';
const NEW_SETUP = 'your last setup (“Editor setup”, yesterday)';
/** A line on a screen ends without a stop when it is one sentence. */
const withoutStop = (text: string) => text.replace(/\.$/, '');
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
/** Another look at what is left. It changes nothing. */
const LOOK_AGAIN = /^(Check|Try) again$/;
const undoButtonOnScreen = () => button(new RegExp(`${UNDO.source}|^(Try again|Go on)$`));
/** The page asks whether to undo the apps of this setup, with when it was. */
const asksFor = (setup: string) => {
  const [, which, facts] = /^(.*) \((.*)\)$/.exec(setup)!;
  return !!screen.queryByRole('heading', { name: `Undo ${which}?`, hidden: true }) && said().includes(facts);
};
/** The title of the result on screen. */
const verdict = () => screen.queryByText(/^(Back to how it was|The apps are back to how they were|The settings are back|Partly undone|Nothing was undone|Undo ran into a problem)$/)?.textContent;
const live = (engine: UndoEngine) => engine.calls.filter((call) => call.includes('live'));
/** Everything that the screen says, for a text that one element or several may hold. */
const said = () => screen.getByTestId('setup-flow').textContent ?? '';

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z'), toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('an undo that the restore records stop', () => {
  const both = () => newRun({ apps: ['org.example.Editor', 'org.example.Viewer'], preferences: true, files: ['/home/example/.editorrc'] });
  const startRecordless = (records: UndoEngine['records'], run = both()) => {
    const engine = new UndoEngine([run]);
    engine.records = records;
    return engine;
  };

  it.each(['edited file', 'damaged', 'unnamed targets', 'unreadable'] as const)('names the cause and the ways out, and offers what does not wait for them (%s)', async (records) => {
    const engine = startRecordless(records);
    startApp(engine);
    await press('Undo changes');

    expect(await screen.findByText(new RegExp(`${HOLDS[records]!.replace(' Then run the command again.', '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} Until then, org.example.Editor stays installed\\.$`))).toBeInTheDocument();
    expect(button(UNDO)).toBeNull();
    expect(screen.getByText(`The apps of ${NEW_SETUP} can be undone`)).toBeInTheDocument();
    await press('Show that undo');
    expect(leaving()).not.toContain('org.example.Editor');
    expect(leaving()).toContain('org.example.Viewer');
    await pressUndo();
    expect(await screen.findByText('Undo ran into a problem')).toBeInTheDocument();
    expect(gone()).toContain('org.example.Viewer');
    // The engine gives the reason as the error and as a warning; the person reads it once.
    expect(screen.getAllByText(new RegExp('is not undone')).length).toBe(1);

    // Nothing is left that can go now, so no undo is offered that would change nothing.
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await press('Undo changes');
    await screen.findByRole('button', { name: 'Check again' });
    expect(button('Show that undo')).toBeNull();
    expect(button(UNDO)).toBeNull();

    // The person does what the text says, and the rest of the same undo is there.
    engine.records = 'fine';
    await press('Check again');
    await pressUndo();
    expect(await screen.findByText('1 setting')).toBeInTheDocument();
    expect(gone()).toContain('org.example.Editor');
    expect(live(engine)).toEqual([`rollback live ${NEW_RUN}`, `rollback live ${NEW_RUN}`, `revert live ${NEW_RUN}`]);
  });

  it('says why after one try when no other answer names the cause, and never promises that Undo finishes the restore', async () => {
    const engine = startRecordless('damaged', newRun({ apps: ['org.example.Editor'], files: ['/home/example/.editorrc'] }));
    startApp(engine);
    await press('Undo changes');
    await pressUndo();

    const reason = 'Cause: config restore recovery required for transaction "record-1": backup digest differs from its record';
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.getByText('Undo ran into a problem')).toBeInTheDocument();
    expect(screen.getByText('Configuration revert recovery failed')).toBeInTheDocument();
    expect(screen.getByText(/^Resolve the pending configuration recovery failure, then retry\./)).toBeInTheDocument();

    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await press('Undo changes');
    expect(await screen.findByText(reason)).toBeInTheDocument();
    expect(screen.queryByText(/Choose Undo/)).toBeNull();
    expect(button(UNDO)).toBeNull();
    // Another try goes on like the first one, and the screen says so before the click.
    expect(said()).toContain('goes on to the newest finished restore, which Endstate can only name afterwards');

    engine.records = 'fine';
    await press('Try again');
    expect(await screen.findByRole('heading', { name: 'Undo your last setup?' })).toBeInTheDocument();
    expect(engine.run(NEW_RUN).filesUndone).toBeFalsy();
  });

  it.each([['linux', false], ['windows', true]])('says at once that the records cannot be opened, and claims no interrupted restore (%s)', async (_host, windows) => {
    const engine = startRecordless('unreadable', newRun({ files: ['/home/example/.editorrc'] }));
    startApp(engine, { windows });
    await press('Undo changes');
    expect(await screen.findByText('Configuration revert recovery failed')).toBeInTheDocument();
    expect(screen.getByText('Cause: open /state/config-restore/v1/mutation.lock: permission denied')).toBeInTheDocument();
    expect(said()).not.toMatch(/interrupt/i);
    expect(undoButtonOnScreen()).toBeNull();
    expect(live(engine)).toEqual([]);

    engine.records = 'fine';
    await press('Check again');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${NEW_SETUP}`)).toBeInTheDocument();
  });

  it.each([
    ['stray file', 'unexpected generation transaction entry "notes.txt"'],
    ['unnamed targets', 'read transaction "record-1" intent: unexpected end of JSON input'],
  ] as const)('shows the engine\'s reason that only the revert reports (%s)', async (records, reason) => {
    const engine = startRecordless(records, newRun({ files: ['/home/example/.editorrc'] }));
    startApp(engine);
    await press('Undo changes');
    expect(await screen.findByText('Failed to inspect configuration restore history')).toBeInTheDocument();
    expect(screen.getByText(`Cause: ${reason}`)).toBeInTheDocument();
    expect(button('Check again')).toBeInTheDocument();
  });

  it('sends nobody from a setup\'s card to the profile list when the rollback names the cause', async () => {
    const engine = startRecordless('damaged');
    await openRunUndo({
      runId: NEW_RUN,
      restored: true,
      onRollback: (dryRun) => engine.rollback(NEW_RUN, dryRun),
      onRevert: (dryRun) => engine.revert(dryRun),
    });
    expect(await screen.findByText(/^theme of Example is not undone\./)).toBeInTheDocument();
    expect(screen.queryByText(/Undo changes, on the page/)).toBeNull();
  });
});

describe('a setup with nothing to put back, which "revert" undoes before an earlier one', () => {
  const nothingOf = `Endstate has no settings of ${NEW_SETUP} to put back`;

  it.each([
    ['files in place already', false, { inPlace: ['/home/example/.editorrc', '/home/example/.viewerrc'] }],
    ['files in place already, windows', true, { inPlace: ['/home/example/.editorrc', '/home/example/.viewerrc'] }],
    ['a setting that the person changed since', false, { edited: ['/home/example/panel'] }],
  ])('goes on from it in one step, and undoes the earlier one only after another look and click (%s)', async (_case, windows, parts) => {
    const engine = new UndoEngine([newRun(parts), oldRun()]);
    startApp(engine, { windows });
    await press('Undo changes');
    expect(await screen.findByText(nothingOf)).toBeInTheDocument();
    expect(said()).not.toMatch(/Nothing to undo|0 settings/);
    expect(live(engine)).toEqual([]);
    // The step after it cannot be taken back, and the page says so before the press.
    expect(said()).toContain('Go on marks its settings as undone and changes no file. That cannot be taken back.');

    await press('Go on');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
    expect(live(engine)).toEqual([`revert live ${NEW_RUN}`]);
    expect(engine.run(OLD_RUN).filesUndone).toBeFalsy();
    await pressUndo();
    expect(await screen.findByText(`This undo covers the settings of ${OLD_SETUP}`)).toBeInTheDocument();
    expect(screen.getByText('1 setting')).toBeInTheDocument();
  });

  it('undoes nothing when the setup has something to put back by then', async () => {
    const engine = new UndoEngine([newRun({ inPlace: ['/home/example/.editorrc'] }), oldRun()]);
    startApp(engine);
    await press('Undo changes');
    await screen.findByText(nothingOf);
    engine.run(NEW_RUN).files = ['/home/example/.viewerrc'];
    await press('Go on');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${NEW_SETUP}`)).toBeInTheDocument();
    expect(live(engine)).toEqual([]);
  });

  it('comes after the undo of the same setup\'s apps', async () => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'], inPlace: ['/home/example/.editorrc'] }), oldRun()]);
    startApp(engine);
    await press('Undo changes');
    await pressUndo();
    expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('setup-flow-back'));
    await press('Undo changes');
    await press('Go on');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
  });
});

describe('a setup that only activated Home Manager', () => {
  const olderApps = { apps: ['org.example.Writer'] };

  it('says plainly that apps of earlier setups stay, after one question to the engine', async () => {
    const engine = new UndoEngine([newRun({ homeManager: true }), oldRun(olderApps), { id: 'apply-20261218-100000-000-cccccccc-host', apps: ['org.example.Reader'] }]);
    startApp(engine);
    await press('Undo changes');
    expect(await screen.findByText('Endstate cannot undo apps past a Home Manager change')).toBeInTheDocument();
    expect(said()).toContain(`${NEW_SETUP.replace('your', 'Your')} activated a Home Manager configuration.`);
    expect(said()).toContain('apps of earlier setups stay');
    expect(said()).not.toContain('Nothing to undo');
    expect(engine.calls.filter((call) => call.startsWith('rollback'))).toEqual([`rollback preview ${NEW_RUN}`]);
  });

  it('still undoes the settings, and says the same beside them', async () => {
    const engine = new UndoEngine([newRun({ homeManager: true, files: ['/home/example/.editorrc'] }), oldRun(olderApps)]);
    startApp(engine);
    await press('Undo changes');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${NEW_SETUP}`)).toBeInTheDocument();
    expect(said()).toContain('activated a Home Manager configuration.');
  });

  const NOT_BACK = 'This undo does not bring back what Home Manager replaced';
  const STAYS = 'Files that Home Manager placed stay as they are';

  it.each<[string, Partial<UndoRun>, string]>([
    ['settings', { files: ['/home/example/.editorrc'] }, 'Partly undone'],
    ['apps and settings', { apps: ['org.example.Editor'], files: ['/home/example/.editorrc'] }, 'Partly undone'],
  ])('says before an undo of %s what does not come back, from the record of the engine', async (_parts, parts, title) => {
    startApp(new UndoEngine([newRun({ homeManager: true, ...parts })]));
    await press('Undo changes');
    expect(await screen.findByText(NOT_BACK)).toBeInTheDocument();
    await pressUndo();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(STAYS)).toBeInTheDocument();
    expect(screen.queryByText(NOT_BACK)).toBeNull();
  });

  it.each<[string, Partial<UndoRun>, string]>([
    ['settings', { files: ['/home/example/.editorrc'] }, 'The settings are back'],
    ['apps and settings', { apps: ['org.example.Editor'], files: ['/home/example/.editorrc'] }, 'The apps are back to how they were'],
    ['a package profile and settings', { apps: [], files: ['/home/example/.editorrc'] }, 'Back to how it was'],
  ])('says nothing of Home Manager before an undo of %s when no record tells it', async (_parts, parts, title) => {
    startApp(new UndoEngine([newRun(parts)]));
    await press('Undo changes');
    await pressUndo();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(said()).not.toContain('Home Manager');
  });

  it('says it of the setup that activated it, and not of the one beside it', async () => {
    startApp(new UndoEngine([newRun({ files: ['/home/example/.editorrc'] }), oldRun({ ...olderApps, homeManager: true })]));
    await press('Undo changes');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${NEW_SETUP}`)).toBeInTheDocument();
    expect(screen.queryByText(NOT_BACK)).toBeNull();
    await press('Show that undo');
    await waitFor(() => expect(asksFor(OLD_SETUP)).toBe(true));
    expect(screen.getByText(NOT_BACK)).toBeInTheDocument();
  });

  it('is no "Nothing to undo" on its own card', async () => {
    const engine = new UndoEngine([newRun({ homeManager: true })]);
    await openRunUndo({
      runId: NEW_RUN,
      actions: [],
      homeManager: true,
      onRollback: (dryRun) => engine.rollback(NEW_RUN, dryRun),
      onRevert: (dryRun) => engine.revert(dryRun),
    });
    expect(await screen.findByText('Generation 3 has no native rollback anchor')).toBeInTheDocument();
    expect(screen.queryByText('Nothing to undo')).toBeNull();
  });
});

describe('an interrupted restore that a rollback finishes first', () => {
  it('names what the engine put back, before and after', async () => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'], preferences: true, files: ['/home/example/.editorrc'] })]);
    engine.records = 'interrupted';
    await openRunUndo({
      runId: NEW_RUN,
      restored: true,
      onRollback: (dryRun) => engine.rollback(NEW_RUN, dryRun),
      onRevert: (dryRun) => engine.revert(dryRun),
    });
    expect(await screen.findByText(/^An earlier restore was interrupted, so Endstate first undoes what it can\. It would change back: \/home\/example\/\.otherrc\./)).toBeInTheDocument();
    expect(screen.queryByText(/Undo changes, on the page/)).toBeNull();
    await pressUndo();
    expect(await screen.findByText('An earlier restore was interrupted, so Endstate first undoes what it can. It changed back: /home/example/.otherrc.')).toBeInTheDocument();
    await press('Try again');
    await pressUndo();
    expect(await screen.findByText('1 setting')).toBeInTheDocument();
  });
});

describe('which setup "Undo changes" undoes', () => {
  it('keeps to the newest setup when only its apps are left, and names the older one that it also offers', async () => {
    const engine = new UndoEngine([
      newRun({ apps: ['org.example.Editor'], files: ['/home/example/.editorrc'], filesUndone: true }), oldRun(),
    ]);
    startApp(engine);
    await press('Undo changes');

    await waitFor(() => expect(asksFor(NEW_SETUP)).toBe(true));
    expect(leaving()).toContain('org.example.Editor');
    expect(screen.queryByText(/writerrc/)).toBeNull();
    expect(screen.getByText(`The settings of ${OLD_SETUP} can be undone`)).toBeInTheDocument();

    await press('Show that undo');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
    await pressUndo();
    expect(await screen.findByText(`This undo covers the settings of ${OLD_SETUP}`)).toBeInTheDocument();
    expect(screen.getByText('1 setting')).toBeInTheDocument();
    expect(live(engine)).toEqual([`revert live ${OLD_RUN}`]);
  });

  it('keeps to the newest setup when it only installed apps', async () => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'] }), oldRun()]);
    startApp(engine);
    await press('Undo changes');
    await waitFor(() => expect(asksFor(NEW_SETUP)).toBe(true));
    await pressUndo();
    // The answer about the settings names the older setup, so it does not say whether this one had any.
    expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
    expect(live(engine)).toEqual([`rollback live ${NEW_RUN}`]);
  });

  it('says on Windows, too, that the settings left are an earlier setup\'s', async () => {
    const engine = new UndoEngine([newRun({ apps: ['Example.Editor'] }), oldRun()]);
    startApp(engine, { windows: true });
    await press('Undo changes');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
    expect(said()).not.toMatch(/your last setup/i);
    await pressUndo();
    expect(await screen.findByText('The settings are back')).toBeInTheDocument();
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

describe('a desktop setting that waits beside settings that need no undo', () => {
  it.each<[string, Partial<UndoRun>, string, number]>([
    ['in place already', { inPlace: ['/home/example/.editorrc'] }, 'Back to how it was', 0],
    ['changed since', { edited: ['/home/example/font'] }, 'Partly undone', 1],
  ])('is named on the setup\'s own card, which undoes it once it can (%s)', async (_others, run, title, kept) => {
    const engine = new UndoEngine([newRun({ ...run, desktop: ['/home/example/panel'], waits: 'now' })]);
    await openRunUndo({
      runId: NEW_RUN,
      restored: true,
      onRollback: (dryRun) => engine.rollback(NEW_RUN, dryRun),
      onRevert: (dryRun) => engine.revert(dryRun),
      actions: [],
    });
    expect(await screen.findByRole('heading', { name: 'Endstate can’t undo this now' })).toBeInTheDocument();
    expect(screen.getByText('1 setting has to wait')).toBeInTheDocument();
    expect(screen.getByText('“panel”: KDE Plasma does not run. Log in to a Plasma session. Then undo again.')).toBeInTheDocument();
    expect(button(UNDO)).toBeNull();

    engine.run(NEW_RUN).waits = undefined;
    await press('Check again');
    expect(await screen.findByText('/home/example/panel')).toBeInTheDocument();
    await pressUndo();
    expect(await screen.findByText('1 setting')).toBeInTheDocument();
    expect(verdict()).toBe(title);
    expect(screen.queryAllByText('1 setting stays as it is')).toHaveLength(kept);
    expect(live(engine)).toEqual([`revert live ${NEW_RUN}`]);
  });
});

describe('an app preference that changed since', () => {
  it.each<[string, UndoEngine['recovery'], string]>([
    ['put back what it changed', ['puts back'], 'Partly undone'],
    ['kept its setting', ['keeps'], 'Nothing was undone'],
  ])('stays beside an interrupted restore that the same undo finished, which %s', async (_does, recovery, title) => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'], preferences: true, preferenceEdited: true, files: ['/home/example/.editorrc'] })]);
    engine.records = 'interrupted';
    engine.recovery = recovery;
    await openRunUndo({
      runId: NEW_RUN,
      restored: true,
      onRollback: (dryRun) => engine.rollback(NEW_RUN, dryRun),
      onRevert: (dryRun) => engine.revert(dryRun),
    });
    expect(await screen.findByText(/The undo of the app preferences finishes it first\./)).toBeInTheDocument();
    await pressUndo();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText('Try again to see what is left of them')).toBeInTheDocument();
    expect(screen.queryByText(/blocks the revert preview/)).toBeNull();
  });

  it('is named, keeps the apps, and leaves the way to the older setup open', async () => {
    const engine = new UndoEngine([newRun({ apps: ['org.example.Editor'], preferences: true, preferenceEdited: true }), oldRun({ apps: ['org.example.Writer'] })]);
    startApp(engine);
    await press('Undo changes');
    expect(await screen.findByText(/^Endstate names nothing to undo here\. This undo marks the setup as undone/)).toBeInTheDocument();
    expect(said()).toContain('The apps of this run stay, because one of its preferences stays too.');
    await pressUndo();
    expect(await screen.findByText(/Kept/)).toBeInTheDocument();
    expect(screen.getByText('Nothing was undone')).toBeInTheDocument();
    expect(button(LOOK_AGAIN)).toBeNull();
    expect(said()).not.toMatch(/Removed · |Partly undone/);
    fireEvent.click(screen.getByTestId('setup-flow-back'));
    await press('Undo changes');
    await waitFor(() => expect(asksFor(OLD_SETUP)).toBe(true));
    expect(leaving()).toContain('org.example.Writer');
  });
});

describe('the check right before "Undo settings"', () => {
  it.each([['linux', false], ['windows', true]])('shows the engine\'s own instruction when the settings changed after the preview (%s)', async (_host, windows) => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] })]);
    startApp(engine, { windows });
    await press('Undo changes');
    await screen.findByText('Undo the settings?');
    engine.fails['revert preview'] = EDITED;
    await pressUndo();

    expect(await screen.findByText(withoutStop(EDITED.remediation))).toBeInTheDocument();
    expect(screen.getByText('Nothing was undone')).toBeInTheDocument();
    expect(live(engine)).toEqual([]);
  });

  it('undoes no other setup when the newest restore is another one by then', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] }), oldRun()]);
    startApp(engine);
    await press('Undo changes');
    await screen.findByText(`1 setting will be restored to how it was before ${NEW_SETUP}`);
    engine.run(NEW_RUN).filesUndone = true;
    await pressUndo();

    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(live(engine)).toEqual([]);
    await press('Check again');
    expect(await screen.findByText(`1 setting will be restored to how it was before ${OLD_SETUP}`)).toBeInTheDocument();
  });

  it('says that the engine did not answer', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] })]);
    startApp(engine);
    await press('Undo changes');
    await screen.findByText('Undo the settings?');
    engine.fails['revert preview'] = 'no answer';
    await pressUndo();
    expect(await screen.findByText('Endstate stopped responding')).toBeInTheDocument();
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
    await pressUndo();

    // No way out of the page is there: not "Back", and not the button for the end.
    expect(screen.queryAllByRole('button').filter((one) => /back|done|keep/i.test(one.textContent ?? ''))).toEqual([]);
    finish();
    expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('setup-flow-back')).toBeEnabled());
  });
});

describe('an interrupted restore', () => {
  it('promises only a try, and then says what it undid of which setup', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/.editorrc'] }), oldRun()]);
    engine.records = 'interrupted';
    engine.interruptedRun = NEW_RUN;
    startApp(engine);
    await press('Undo changes');
    expect(await screen.findByText('An interrupted configuration restore blocks the revert preview')).toBeInTheDocument();
    expect(screen.getByText('Choose Undo to try to put back what it changed')).toBeInTheDocument();
    expect(screen.getByText('If that works, Undo goes on to the newest finished restore, which Endstate can only name afterwards')).toBeInTheDocument();
    await pressUndo();
    expect(await screen.findByText('The settings are back')).toBeInTheDocument();
    expect(screen.getByText('The interrupted restore is finished')).toBeInTheDocument();
    // The engine lists what it put back of both restores together, so no count belongs to one setup alone.
    expect(screen.getByText(`This undo covers the settings of ${OLD_SETUP}`)).toBeInTheDocument();
    expect(screen.getByText('2 settings')).toBeInTheDocument();
  });

  const KEPT = '“ElectricBorder”: changed after the restore, so it stays as it is';
  const FINISHED = 'The interrupted restore is finished';
  const covers = `This undo covers the settings of ${OLD_SETUP}`;
  const NONE = 'No setting was put back';
  const ONE = '1 setting';
  const STAYS = '1 setting stays as it is';

  it.each<[string, UndoEngine['recovery'], Partial<UndoRun> | null, { title: string; lines: string[]; not: RegExp; undone: boolean }]>([
    ['its file is put back, nothing older', ['puts back'], null,
      { title: 'The settings are back', lines: [FINISHED, ONE], not: /This undo covers|stays as/, undone: true }],
    ['its setting changed since, nothing older', ['keeps'], null,
      { title: 'Nothing was undone', lines: [FINISHED, NONE, STAYS, KEPT], not: /This undo covers/, undone: false }],
    ['its setting changed since, an older restore', ['keeps'], { files: ['/home/example/.writerrc'] },
      { title: 'Partly undone', lines: [FINISHED, covers, ONE, STAYS, KEPT], not: /interrupted restore changed/, undone: true }],
    ['its file had its earlier content, nothing older', [], null,
      { title: 'Nothing was undone', lines: [FINISHED, NONE], not: /This undo covers|stays as/, undone: false }],
    ['its file had its earlier content, an older restore', [], { files: ['/home/example/.writerrc'] },
      { title: 'The settings are back', lines: [FINISHED, covers, ONE], not: /stays as/, undone: true }],
    ['nothing is put back of either restore', [], { inPlace: ['/home/example/.writerrc'] },
      { title: 'Nothing was undone', lines: [FINISHED, covers, NONE], not: /stays as/, undone: false }],
    ['one of its settings changed since', ['puts back', 'keeps'], null,
      { title: 'Partly undone', lines: [FINISHED, ONE, KEPT], not: /This undo covers/, undone: true }],
    ['its desktop refuses the write, an older restore', ['waits'], { files: ['/home/example/.writerrc'] },
      { title: 'Partly undone', lines: [covers, ONE, '1 setting of an earlier setup (2 days ago) has to wait'], not: /restore is finished|another setup/, undone: true }],
  ])('says "put back" only of what the answer lists as reverted: %s', async (_case, recovery, older, { title, lines, not, undone }) => {
    const engine = new UndoEngine(older ? [oldRun(older)] : []);
    engine.records = 'interrupted';
    engine.recovery = recovery;
    const onUndoComplete = vi.fn();
    startApp(engine, { onUndoComplete });
    await press('Undo changes');
    await pressUndo();
    expect(await screen.findByText(title)).toBeInTheDocument();
    lines.forEach((line) => expect(screen.getByText(line)).toBeInTheDocument());
    expect(said()).not.toMatch(not);
    expect(said()).not.toContain('What the interrupted restore changed');
    expect(onUndoComplete.mock.calls.map(([result]) => result.title)).toEqual(undone ? [title] : []);
  });
});

describe('an interrupted restore of which one part waits, with no other restore', () => {
  it('is not called finished, and its waiting setting is named by its own run', async () => {
    const engine = new UndoEngine([]);
    engine.records = 'interrupted';
    engine.recovery = ['puts back', 'waits'];
    startApp(engine);
    await press('Undo changes');
    await pressUndo();
    expect(await screen.findByText('1 setting')).toBeInTheDocument();
    expect(said()).not.toMatch(/another setup|restore is finished|Nothing was undone/);
    expect(screen.getByText('Partly undone')).toBeInTheDocument();
    expect(screen.getByText('1 setting of an earlier setup (2 days ago) has to wait')).toBeInTheDocument();
  });
});

describe('settings that changed between the last look and the undo', () => {
  const changesThen = (engine: UndoEngine) => {
    engine.before['revert live'] = () => {
      const run = engine.run(NEW_RUN);
      Object.assign(run, { edited: run.files, files: undefined });
    };
  };

  it('are not called undone in the profile list', async () => {
    const engine = new UndoEngine([newRun({ files: ['/home/example/panel'] })]);
    const onUndoComplete = vi.fn();
    startApp(engine, { onUndoComplete });
    await press('Undo changes');
    changesThen(engine);
    await pressUndo();
    expect(await screen.findByText('Nothing was undone')).toBeInTheDocument();
    expect(screen.getByText(`This undo covers the settings of ${NEW_SETUP}`)).toBeInTheDocument();
    expect(screen.getByText('No setting was put back')).toBeInTheDocument();
    expect(screen.getByText('1 setting stays as it is')).toBeInTheDocument();
    expect(onUndoComplete).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<UndoRun>, string]>([
    ['settings only', {}, 'Nothing was undone'],
    ['beside its apps', { apps: ['org.example.Editor'] }, 'Partly undone'],
  ])('are not called undone on the setup\'s own card (%s)', async (_parts, parts, title) => {
    const engine = new UndoEngine([newRun({ ...parts, files: ['/home/example/panel'] })]);
    const onUndone = vi.fn();
    await openRunUndo({
      runId: NEW_RUN,
      restored: true,
      actions: [],
      onUndone,
      onRollback: (dryRun) => engine.rollback(NEW_RUN, dryRun),
      onRevert: (dryRun) => engine.revert(dryRun),
    });
    changesThen(engine);
    await pressUndo();
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText('No setting was put back')).toBeInTheDocument();
    expect(screen.getByText('1 setting stays as it is')).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledTimes(parts.apps ? 1 : 0);
    // The engine closed this part, so there is nothing to try again.
    expect(button(LOOK_AGAIN)).toBeNull();
  });
});

describe('settings of another restore that wait', () => {
  it('does not hold back the undo of the setup that the revert finished', async () => {
    const engine = new UndoEngine([newRun({ desktop: ['/home/example/panel'], waits: 'now' }), oldRun({ apps: ['org.example.Writer'], files: ['/home/example/.writerrc'] })]);
    const onUndone = vi.fn();
    await openRunUndo({
      runId: OLD_RUN,
      restored: true,
      onUndone,
      onRollback: (dryRun) => engine.rollback(OLD_RUN, dryRun),
      onRevert: (dryRun) => engine.revert(dryRun, true),
    });
    await pressUndo();
    expect(await screen.findByText('The apps are back to how they were')).toBeInTheDocument();
    expect(screen.getByText('1 setting')).toBeInTheDocument();
    expect(screen.getByText('1 setting of another setup has to wait')).toBeInTheDocument();
    expect(onUndone).toHaveBeenCalledOnce();
    expect(button(LOOK_AGAIN)).toBeNull();
  });

  it('are named by their own setup when the desktop refused them and an older restore went back', async () => {
    // The newest setup waits, so the undo passes over what waits, also over the setup that it was asked for.
    const engine = new UndoEngine([
      { id: 'apply-20261222-080000-000-cccccccc-host', desktop: ['/home/example/wallpaper'], waits: 'now' },
      newRun({ desktop: ['/home/example/panel'], waits: 'on write' }), oldRun(),
    ]);
    startApp(engine);
    await press('Undo changes');
    await press('Show that undo');
    await pressUndo();
    expect(await screen.findByText('Partly undone')).toBeInTheDocument();
    expect(screen.getByText(`This undo covers the settings of ${OLD_SETUP}`)).toBeInTheDocument();
    expect(screen.getByText('1 setting of an earlier setup (“Editor setup”, yesterday) has to wait')).toBeInTheDocument();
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
  const NO_RESULT = 'Endstate returned no result.';
  const NAMES: Record<string, string> = { [NEW_RUN]: NEW_SETUP, [OLD_RUN]: OLD_SETUP };

  const DESKTOP = 'Log in to a Plasma session. Then undo again.';
  /** Settings of the newest setup that need their desktop: all that it has to put back, or one more. */
  const desktopRefuses = (waits: UndoRun['waits'], one = false): Obstacle => ({
    says: DESKTOP,
    set: (_engine, newest) => {
      if (!newest.files && !newest.inPlace && !newest.edited) return;
      newest.waits = waits;
      newest.desktop = (!one && newest.files) || ['/home/example/panel'];
      if (!one) newest.files = undefined;
    },
  });
  interface Obstacle { says?: string; ofApps?: boolean; set: (engine: UndoEngine, newest: UndoRun) => void }
  const fails = (call: keyof UndoEngine['fails'], failure: Exclude<UndoEngine['fails'][typeof call], undefined>, says: string): Obstacle =>
    ({ says, ofApps: !call.startsWith('revert'), set: (engine) => { engine.fails[call] = failure; } });
  const records = (kind: UndoEngine['records'], says?: string): Obstacle => ({ says, set: (engine) => { engine.records = kind; } });
  const obstacles: Record<string, Obstacle> = {
    'nothing in the way': { set: () => {} },
    'the newest apps undone before': { set: (_engine, newest) => { newest.appsUndone = !!newest.apps; } },
    'the newest settings undone before': { set: (_engine, newest) => { newest.filesUndone = true; } },
    'the recorded runs not listed': fails('generations', REFUSED, REFUSED.remediation),
    'no answer to the list of runs': fails('generations', 'no answer', NO_ANSWER),
    'the apps preview refused': fails('rollback preview', REFUSED, REFUSED.remediation),
    'no answer to the apps preview': fails('rollback preview', 'no answer', NO_ANSWER),
    'the apps undo failed': fails('rollback live', REFUSED, REFUSED.remediation),
    'no answer to the apps undo': fails('rollback live', 'no answer', NO_ANSWER),
    'the answer to the apps undo lost': fails('rollback live', 'answer lost', NO_ANSWER),
    'an empty answer to the apps undo': fails('rollback live', 'empty answer', NO_RESULT),
    'no app goes': { says: 'org.example.ViewerIt could not be removed', ofApps: true, set: (engine) => { engine.stuck = ['org.example.Editor', 'org.example.Viewer']; } },
    'an app that runs': { says: '“Example” is open, so its settings stay as they are. Close it, then try again.', ofApps: true, set: (engine) => { engine.running = true; } },
    'a preference that cannot be written': { says: 'Cannot restore a previous preference. Package removal did not start.', ofApps: true, set: (engine) => { engine.stops = 'preference'; } },
    'a preference that the coming engine cannot write': { says: NOT_WRITTEN, ofApps: true, set: (engine) => { engine.stops = 'preference'; engine.namesOnlyWork = true; } },
    'no app goes in the coming engine': { says: 'org.example.ViewerIt could not be removed', ofApps: true, set: (engine) => { engine.stuck = ['org.example.Editor', 'org.example.Viewer']; engine.namesOnlyWork = true; } },
    'a package profile that does not switch': { says: 'The package profile could not be switched.', ofApps: true, set: (engine) => { engine.stops = 'profile'; } },
    'an app that does not go': { says: 'org.example.ViewerIt could not be removed', ofApps: true, set: (engine) => { engine.stuck = ['org.example.Viewer']; } },
    'the settings preview refused': fails('revert preview', EDITED, EDITED.remediation),
    'no answer to the settings preview': fails('revert preview', 'no answer', NO_ANSWER),
    'the settings undo failed': fails('revert live', REFUSED, REFUSED.remediation),
    'no answer to the settings undo': fails('revert live', 'no answer', NO_ANSWER),
    'the answer to the settings undo lost': fails('revert live', 'answer lost', NO_ANSWER),
    'an empty answer to the settings undo': fails('revert live', 'empty answer', NO_RESULT),
    'the newest settings have to wait': desktopRefuses('now'),
    'one more of the newest settings has to wait': desktopRefuses('now', true),
    'the newest settings refused at the write': desktopRefuses('on write'),
    'the newest settings held by their own interrupted restore': desktopRefuses('interrupted'),
    'an interrupted restore of the newest setup': { set: (engine, newest) => { engine.records = 'interrupted'; engine.interruptedRun = newest.files && newest.id; } },
    'an interrupted restore of no setup here': records('interrupted'),
    'an interrupted restore with a setting changed since': { set: (engine) => { engine.records = 'interrupted'; engine.recovery = ['keeps']; } },
    'an interrupted restore with its files as before': { set: (engine) => { engine.records = 'interrupted'; engine.recovery = []; } },
    'an interrupted restore with a file edited since': records('edited file', '/home/example/.otherrc'),
    'a damaged restore record': records('damaged', 'record-1'),
    'a restore record that does not say what it holds': records('unnamed targets', 'record-1'),
    'a stray file in the restore records': records('stray file', 'notes.txt'),
    'restore records that cannot be opened': records('unreadable', '/state/config-restore'),
  };
  const newestSetups: Record<string, Partial<UndoRun>> = {
    'apps only': { apps: ['org.example.Editor', 'org.example.Viewer'] },
    'settings only': { files: ['/home/example/.editorrc'] },
    both: { apps: ['org.example.Editor', 'org.example.Viewer'], preferences: true, files: ['/home/example/.editorrc'] },
    'package updates only': { apps: [] },
    'package updates and a preference': { apps: [], preferences: true },
    'settings in place already': { inPlace: ['/home/example/.editorrc', '/home/example/.viewerrc'] },
    'apps, and settings in place already': { apps: ['org.example.Editor', 'org.example.Viewer'], inPlace: ['/home/example/.editorrc'] },
    'apps, and a setting changed since': { apps: ['org.example.Editor', 'org.example.Viewer'], edited: ['/home/example/panel'] },
  };
  const hosts = { linux: {}, 'linux, restarted at every step': { restart: true }, windows: { windows: true } } as Record<string, { restart?: boolean; windows?: boolean }>;
  const older = { apps: ['org.example.Writer'], files: ['/home/example/.writerrc'] };

  /** What the engine still holds of each setup. Windows has no undo of apps. */
  const left = (engine: UndoEngine, windows?: boolean) => engine.runs.flatMap((run) => [
    ...(!run.apps || run.appsUndone || windows ? [] : run.apps.length ? run.apps.filter((ref) => !run.removed?.includes(ref)).map((ref) => `app ${ref}`) : ['packages']),
    ...(run.preferences && !run.preferenceUndone && !run.appsUndone && !windows ? ['preference'] : []),
    ...(run.filesUndone ? [] : run.files || run.desktop ? [...run.files ?? [], ...run.desktop ?? []].map((file) => `file ${file}`) : run.inPlace || run.edited ? ['record'] : []),
  ].map((part) => `${run.id} ${part}`));
  /** The person does what the engine says. */
  const removeObstacle = (engine: UndoEngine, newest: UndoRun) => {
    Object.keys(engine.fails).forEach((call) => { delete engine.fails[call as keyof UndoEngine['fails']]; });
    engine.records = 'fine';
    engine.stuck = [];
    engine.running = false;
    engine.stops = undefined;
    newest.waits = undefined;
  };
  /** The rollback finished an interrupted restore and said so, so what the revert said before no longer holds. */
  const finishesRestore = (engine: UndoEngine) => /so this command undid it first|"code":"setting_conflict"/.test(engine.said);
  const losesAnswer = (engine: UndoEngine) => Object.values(engine.fails).some((failure) => failure === 'answer lost' || failure === 'empty answer');
  /** Clicks, and holds that no screen claims an interrupted restore that the engine did not report. */
  const click = async (engine: UndoEngine, target: HTMLElement) => {
    fireEvent.click(target);
    await waitFor(() => {
      expect(said()).not.toMatch(/Looking at what can be undone|Undoing the setup/);
      expect(screen.getByTestId('setup-flow-back')).toBeEnabled();
    });
    if (!/interrupt/i.test(engine.said)) expect(said()).not.toMatch(/interrupt/i);
  };
  const undoButton = () => button(new RegExp(`${UNDO.source}|^Try again$`));
  /** The number of settings that the page says went back. */
  const putBack = () => {
    const [, count] = /(\d+) settings?\s*Put back/.exec(said()) ?? [];
    return count ? Number(count) : said().includes('No setting was put back') ? 0 : undefined;
  };
  /** The newest of the other setups that the screen offers. */
  const other = () => screen.queryAllByRole('button', { name: 'Show that undo' })[0];
  /** The screen lists the file or setting as one that the undo changes, and not only as one that waits. */
  const listsFile = (path: string) => screen.queryAllByText((text) => text === path
    || text.includes(`It would change back: ${path}`)).length > 0;

  /** Press "Go on" and hold that it only closed the record of the setup on screen, or passed the settings of it that wait. */
  async function goOn(engine: UndoEngine): Promise<boolean> {
    const before = left(engine);
    const named = [NEW_RUN, OLD_RUN].filter((id) => said().includes(`Endstate has no settings of ${NAMES[id]} to put back`));
    const waiting = [NEW_RUN, OLD_RUN].filter((id) => said().includes(`The settings of ${NAMES[id]} that have to wait stay as they are`));
    expect([...named, ...waiting]).toHaveLength(1);
    if (waiting.length) expect(said()).toContain(`“panel”: KDE Plasma does not run. ${DESKTOP}`);
    expect(said()).not.toContain('--skip-pending');
    await click(engine, button('Go on')!);
    expect(['Back to how it was', 'The apps are back to how they were', 'The settings are back', 'Partly undone']).not.toContain(verdict());
    const changed = before.filter((part) => !left(engine).includes(part));
    expect(waiting.length ? [[]] : [[], [`${named[0]} record`]]).toContainEqual(changed);
    return waiting.length ? !!other() : changed.length > 0 && !button(LOOK_AGAIN);
  }

  /** Press the undo on screen and hold its words, before and after, against what the engine changed. */
  async function undoAndCompare(engine: UndoEngine, windows?: boolean): Promise<boolean> {
    const before = left(engine, windows);
    const from = live(engine).length;
    const finishes = said().includes('Undo has to finish a restore first');
    const named = [NEW_RUN, OLD_RUN].filter((id) => asksFor(NAMES[id]) || said().includes(`will be restored to how it was before ${NAMES[id]}`));
    expect(named).toHaveLength(finishes ? 0 : 1);
    const promised = before.filter((part) => {
      const [, kind, name] = part.slice(named[0]?.length ?? 0).split(' ');
      return part.startsWith(named[0]) && (kind === 'app' ? leaving().includes(name)
        : kind === 'preference' ? said().includes(' · To undo')
        : kind === 'packages' ? said().includes('Packages return to their state before this setup')
        // Only "Go on" passes a setup that has nothing to put back.
        : kind !== 'record' && listsFile(name));
    });
    const onCard = named.length > 0 && asksFor(NAMES[named[0]]);
    const mayLoseAnswer = losesAnswer(engine);
    await click(engine, undoButton()!);

    const after = left(engine, windows);
    const changed = before.filter((part) => !after.includes(part));
    if (mayLoseAnswer && !losesAnswer(engine)) {
      // The engine did its work and nobody heard of it, so the screen claims neither.
      expect(verdict()).toBe('Undo ran into a problem');
      return false;
    }
    if (finishes) {
      // No screen can name beforehand what a live revert goes on to; afterwards the result does.
      const reverted = live(engine).slice(from).map((call) => call.split(' ')[2]).filter(Boolean);
      expect([NEW_RUN, OLD_RUN].filter((id) => said().includes(`This undo covers the settings of ${NAMES[id]}`))).toEqual(reverted);
      const finished = engine.records === 'fine';
      const last = (field: string) => Number([...engine.said.matchAll(new RegExp(`"${field}":(\\d+)`, 'g'))].pop()?.[1] ?? 0);
      const count = finished ? last('revertCount') : 0;
      // A setting that waits can be one of the interrupted restore, and the answer does not say so.
      expect(said().includes('The interrupted restore is finished')).toBe(finished && last('pendingCount') === 0);
      expect(putBack()).toBe(finished ? count : undefined);
      expect(/^(The settings are back|Partly undone)$/.test(verdict() ?? '')).toBe(count > 0);
      return finished;
    }
    expect(promised).toEqual(expect.arrayContaining(changed));
    const changedOf = (kind: string) => changed.filter((part) => part.split(' ')[1] === kind);
    expect(gone()).toEqual(changedOf('app').map((part) => part.split(' ')[2]));
    expect(said().includes('Packages returned to their state before this setup')).toBe(changedOf('packages').length > 0);
    const files = changedOf('file').length;
    expect(putBack() || undefined).toBe(files || undefined);
    const stays = after.filter((part) => part.startsWith(named[0]) && !part.endsWith(' record'));
    // The settings screen speaks of settings alone; the card speaks of the setup, whose apps can stay.
    const open = stays.some((part) => (part.includes(' file ') ? files > 0 : onCard));
    expect(verdict()).toMatch(!changed.length ? /^(Nothing was undone|Undo ran into a problem)$/ : open ? /^(Partly undone|Undo ran into a problem)$/ : onCard ? /^(Back to how it was|The apps are back to how they were|Partly undone|Undo ran into a problem)$/ : /^(The settings are back|Partly undone|Undo ran into a problem)$/);
    // No title says that all is as before while the engine still holds something of this setup, or gave a setting up.
    // A package manager can leave what it brought along with an app.
    if (verdict() === 'Back to how it was') expect([...stays, ...gone(), ...engine.run(named[0]).edited ?? []]).toEqual([]);
    if (verdict() === 'The apps are back to how they were') expect(stays.filter((part) => !part.includes(' file '))).toEqual([]);
    return changed.length > 0;
  }

  async function follow(engine: UndoEngine, { restart, windows }: { restart?: boolean; windows?: boolean }): Promise<'nothing left' | 'stopped'> {
    let app = startApp(engine, { windows });
    const open = async () => {
      await click(engine, await screen.findByText('Undo changes'));
    };
    await open();
    for (let step = 0; step < 10; step += 1) {
      if (screen.queryByText('Nothing to undo')) return 'nothing left';
      if (!undoButtonOnScreen() && other()) await click(engine, other());
      if (button('Go on')) {
        if (!await goOn(engine)) return 'stopped';
        continue;
      }
      if (!undoButton() || !await undoAndCompare(engine, windows)) return 'stopped';
      if (restart) {
        app.unmount();
        app = startApp(engine, { windows });
      } else await click(engine, screen.getByTestId('setup-flow-back'));
      await open();
    }
    throw new Error('The screens send the person round in a circle.');
  }

  const plain = ['apps only', 'settings only', 'both'];
  const cases = Object.keys(obstacles).flatMap((obstacle) => Object.keys(newestSetups).flatMap((newest) =>
    ['no older setup', 'an older setup'].flatMap((others) => Object.keys(hosts)
      .filter((host) => !(hosts[host].windows && obstacles[obstacle].ofApps))
      // The other setups matter for the older one behind them, and a restart is no different for them.
      .filter((host) => plain.includes(newest) || (others === 'an older setup' && !hosts[host].restart))
      .map((host) => ({ obstacle, newest, others, host })))));

  it.each(cases)('$obstacle, newest setup with $newest, $others ($host)', async ({ obstacle, newest, others, host }) => {
    const setup = newRun(structuredClone(newestSetups[newest]));
    const engine = new UndoEngine([setup, ...(others === 'an older setup' ? [oldRun(structuredClone(older))] : [])]);
    obstacles[obstacle].set(engine, setup);
    const losing = losesAnswer(engine);

    const { windows } = hosts[host];
    if (await follow(engine, hosts[host]) === 'nothing left') {
      expect(left(engine, windows)).toEqual([]);
      return;
    }
    expect(said()).toContain(withoutStop(obstacles[obstacle].says ?? 'no obstacle may stop this undo'));

    // The button on screen then leads on, and all can be undone.
    removeObstacle(engine, setup);
    const again = button(LOOK_AGAIN)!;
    await click(engine, again);
    // An undo whose answer got lost is done, and a look from the setup's own card can only say what the engine does.
    if (!losing) expect(undoButtonOnScreen() ?? other() ?? screen.queryByText('Nothing to undo')).toBeTruthy();
    cleanup();
    expect(await follow(engine, hosts[host])).toBe('nothing left');
    expect(left(engine, windows)).toEqual([]);
  });

  const cardCases = cases.filter(({ obstacle, newest, host }) => host === 'linux' && !/list/.test(obstacle) && plain.includes(newest));

  it.each(cardCases)("on the setup's own card: $obstacle, newest setup with $newest, $others", async ({ obstacle, newest, others }) => {
    const setup = newRun(structuredClone(newestSetups[newest]));
    const engine = new UndoEngine([setup, ...(others === 'an older setup' ? [oldRun(structuredClone(older))] : [])]);
    obstacles[obstacle].set(engine, setup);
    const losing = losesAnswer(engine);
    const ofOthers = () => left(engine).filter((part) => part.startsWith(OLD_RUN));
    const own = () => left(engine).filter((part) => part.startsWith(NEW_RUN));
    const othersBefore = ofOthers();
    await openRunUndo({
      runId: NEW_RUN,
      restored: !!setup.files,
      actions: (setup.apps ?? []).map((ref) => ({ type: 'app', id: ref, ref, driver: 'nix', status: 'installed' })),
      onRollback: (dryRun) => engine.rollback(NEW_RUN, dryRun),
      onRevert: (dryRun) => engine.revert(dryRun),
    });
    const card = () => document.body.textContent ?? '';
    const pressCard = async (name: string | RegExp) => {
      fireEvent.click(button(name)!);
      await waitFor(() => expect(card()).not.toMatch(/Looking at what can be undone|Undoing the setup/));
      if (!/interrupt/i.test(engine.said)) expect(card()).not.toMatch(/interrupt/i);
    };

    const before = own();
    const promised = before.filter((part) => {
      const [, kind, name] = part.split(' ');
      return kind === 'app' ? leaving().includes(name) : kind === 'preference' ? card().includes(' · To undo') : listsFile(name);
    });
    if (button(UNDO)) await pressCard(UNDO);
    const changed = before.filter((part) => !own().includes(part));
    expect(promised).toEqual(expect.arrayContaining(changed));
    if (losing && !losesAnswer(engine)) {
      expect(verdict()).toBe('Undo ran into a problem');
      expect(card()).toContain(withoutStop(obstacles[obstacle].says ?? 'no obstacle may stop this undo'));
      expect(own()).toEqual([]);
    } else if (own().length) {
      expect(['Back to how it was', 'The apps are back to how they were']).not.toContain(verdict());
      // Without app preferences the rollback says nothing about the records, and a preview of the revert does not look at the files.
      const namesTheCause = obstacle !== 'an interrupted restore with a file edited since' || !!setup.preferences;
      expect(card()).toContain(finishesRestore(engine) ? 'Try again to see what is left of them'
        : withoutStop((namesTheCause && obstacles[obstacle].says) || 'An interrupted configuration restore blocks the revert preview.'));

      removeObstacle(engine, setup);
      await pressCard(LOOK_AGAIN);
      await pressCard(UNDO);
      expect(own()).toEqual([]);
    }
    expect(ofOthers()).toEqual(othersBefore);
  });
});
