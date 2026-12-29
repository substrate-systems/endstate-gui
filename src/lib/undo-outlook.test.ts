import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_RUN, OLD_RUN, UndoEngine, type UndoRun } from '../test/undo-engine';
import { lookAtOwnUndo, lookAtUndo, type SavedSetup, type UndoSources } from './undo-outlook';

const NEW_SAVED = { runId: NEW_RUN, profileName: 'Editor setup', timestamp: '2026-12-21T08:01:00.000Z' };
const OLD_SAVED = { runId: OLD_RUN, profileName: 'Writing setup', timestamp: '2026-12-19T10:01:00.000Z' };
const FILES = ['/home/example/.editorrc'];
const APPS = ['org.example.Editor'];

const sourcesOf = (runs: UndoRun[], saved: SavedSetup[] = [NEW_SAVED, OLD_SAVED]) => {
  const engine = new UndoEngine(runs);
  const sources: UndoSources = {
    revert: engine.revert, canSkipPending: true, rollback: engine.rollback, generations: engine.generations, savedSetups: async () => saved,
  };
  return { engine, sources };
};

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') }));
afterEach(() => vi.useRealTimers());

describe('the name of a setup', () => {
  const nameOfMain = async (run: string, saved: SavedSetup[]) => (await lookAtUndo(sourcesOf([{ id: run, files: FILES }], saved).sources)).main?.setup;

  it.each<[string, string, SavedSetup[], string]>([
    ['the newest saved setup', NEW_RUN, [OLD_SAVED, NEW_SAVED], 'your last setup (“Editor setup”, yesterday)'],
    ['a saved setup with a newer one', OLD_RUN, [NEW_SAVED, OLD_SAVED], 'an earlier setup (“Writing setup”, 3 days ago)'],
    ['a setup older than every saved one', OLD_RUN, [NEW_SAVED], 'an earlier setup (3 days ago)'],
    // Another copy of Endstate can have run it, so "last" would be a guess.
    ['a setup newer than every saved one', NEW_RUN, [OLD_SAVED], 'a setup (yesterday)'],
    ['a setup of an app that saved no engine run id', NEW_RUN, [{ profileName: 'Editor setup', timestamp: NEW_SAVED.timestamp }], 'a setup (yesterday)'],
    ['a run id without a time that no saved run has', 'run-1', [NEW_SAVED], 'a setup that this app has no record of'],
  ])('%s', async (_case, run, saved, name) => {
    expect(await nameOfMain(run, saved)).toBe(name);
  });

  it('does not call the newest saved setup the last one when the engine recorded a newer run', async () => {
    const { sources } = sourcesOf([{ id: NEW_RUN, apps: APPS, appsUndone: true }, { id: OLD_RUN, files: FILES }], [OLD_SAVED]);
    expect((await lookAtUndo(sources)).main?.setup).toBe('an earlier setup (“Writing setup”, 3 days ago)');
  });
});

describe('what can be undone from the profile list', () => {
  it('puts both parts of one setup in one undo', async () => {
    const { sources } = sourcesOf([{ id: NEW_RUN, apps: APPS, files: FILES }]);
    const { main, others, obstacle } = await lookAtUndo(sources);
    expect(main).toMatchObject({ runId: NEW_RUN, rollback: { success: true }, revert: { success: true } });
    expect([others, obstacle]).toEqual([[], null]);
  });

  it('shows the newest setup and offers the older one beside it, whichever part each has', async () => {
    const apps = await lookAtUndo(sourcesOf([{ id: NEW_RUN, apps: APPS }, { id: OLD_RUN, files: FILES }]).sources);
    expect(apps.main).toMatchObject({ runId: NEW_RUN });
    expect(apps.others.map(({ text }) => text)).toEqual(['The settings of an earlier setup (“Writing setup”, 3 days ago) can be undone.']);

    const settings = await lookAtUndo(sourcesOf([{ id: NEW_RUN, files: FILES }, { id: OLD_RUN, apps: APPS }]).sources);
    expect(settings.main).toMatchObject({ runId: NEW_RUN });
    expect(settings.others.map(({ text }) => text)).toEqual(['The apps of an earlier setup (“Writing setup”, 3 days ago) can be undone.']);
  });

  it('passes over a setup in which every setting waits only with an engine that knows how, and names both setups', async () => {
    const runs = () => [{ id: NEW_RUN, desktop: FILES, waits: 'now' as const }, { id: OLD_RUN, files: FILES }];
    const outlook = await lookAtUndo(sourcesOf(runs()).sources);
    expect(outlook.obstacle).toMatchObject({ title: 'The settings of your last setup (“Editor setup”, yesterday) cannot be undone right now', message: '“.editorrc”: KDE Plasma does not run. Log in to a Plasma session. Then undo again.' });
    expect(outlook.others).toMatchObject([{ text: 'The settings of an earlier setup (“Writing setup”, 3 days ago) can be undone.', offer: { runId: OLD_RUN, skipPending: true } }]);

    const { engine, sources } = sourcesOf(runs());
    const revert = vi.fn(engine.revert);
    expect((await lookAtUndo({ ...sources, canSkipPending: false, revert })).others).toEqual([]);
    expect(revert.mock.calls).toEqual([[true]]);
  });

  it('passes a setup with nothing to put back only as a step of its own, after the undo of that setup\'s apps', async () => {
    const own = await lookAtUndo(sourcesOf([{ id: NEW_RUN, apps: APPS, inPlace: FILES }, { id: OLD_RUN, files: FILES }]).sources);
    expect(own.main).toMatchObject({ runId: NEW_RUN, rollback: { success: true } });
    // Its answer goes along, so that the undo of the apps knows that no setting is left. Another setup's answer does not.
    expect(own.main?.revert).toMatchObject({ envelope: { data: { revertedRestoreRunId: NEW_RUN, revertCount: 0 } } });
    const beside = await lookAtUndo(sourcesOf([{ id: NEW_RUN, files: FILES }, { id: OLD_RUN, apps: APPS }]).sources);
    expect(beside.others[0].offer).toMatchObject({ runId: OLD_RUN });
    expect(beside.others[0].offer?.revert).toBeUndefined();
    expect(own.others).toMatchObject([{ offer: { runId: NEW_RUN, passes: true } }]);

    const behindOneThatWaits = await lookAtUndo(sourcesOf([{ id: NEW_RUN, desktop: FILES, waits: 'now' as const }, { id: OLD_RUN, inPlace: FILES }]).sources);
    expect(behindOneThatWaits.others).toMatchObject([{ offer: { runId: OLD_RUN, passes: true, skipPending: true } }]);
  });

  it('names what waits beside settings that need no undo, and leads past it only with an engine that knows how', async () => {
    const runs = () => [{ id: NEW_RUN, inPlace: FILES, edited: ['/home/example/font'], desktop: ['/home/example/panel'], waits: 'now' as const }, { id: OLD_RUN, files: FILES }];
    const { engine, sources } = sourcesOf(runs());
    const outlook = await lookAtUndo(sources);
    expect(outlook).toMatchObject({ main: null, obstacle: {
      title: 'The settings of your last setup (“Editor setup”, yesterday) cannot be undone right now',
      message: '“panel”: KDE Plasma does not run. Log in to a Plasma session. Then undo again.',
    } });
    expect(outlook.others).toMatchObject([{
      text: 'Endstate cannot undo settings of your last setup (“Editor setup”, yesterday) right now, and has to pass that setup before it undoes settings of earlier ones.',
      offer: { runId: NEW_RUN, passes: true, skipPending: true },
    }]);
    expect(await lookAtOwnUndo(sources, NEW_RUN)).toMatchObject({ main: null, obstacle: { message: outlook.obstacle!.message } });
    expect((await lookAtUndo({ ...sources, canSkipPending: false })).others).toEqual([]);

    await engine.revert(false, true);
    expect((await lookAtUndo(sources)).others).toMatchObject([{ offer: { runId: OLD_RUN, skipPending: true } }]);
  });

  it('knows from the history of the engine which setup activated Home Manager, and claims it of no other', async () => {
    const told = async (newest: Partial<UndoRun>, change: Partial<UndoSources> = {}) => {
      const { sources } = sourcesOf([{ id: NEW_RUN, files: FILES, ...newest }, { id: OLD_RUN, files: FILES }]);
      const { main } = await lookAtUndo({ ...sources, ...change });
      expect(main?.runId).toBe(NEW_RUN);
      return !!main?.homeManager;
    };
    expect(await told({ homeManager: true })).toBe(true);
    expect(await told({ homeManager: true, apps: APPS })).toBe(true);
    expect(await told({ apps: APPS })).toBe(false);
    // The engine does not know what an activation that failed replaced.
    expect(await told({ homeManager: 'failed' })).toBe(false);
    // A computer without a history, and one whose history cannot be read.
    expect(await told({ homeManager: true }, { rollback: undefined, generations: undefined })).toBe(false);
    const broken = sourcesOf([]);
    broken.engine.fails.generations = 'no answer';
    expect(await told({ homeManager: true }, { generations: broken.engine.generations })).toBe(false);

    const { main, others } = await lookAtUndo(sourcesOf([{ id: NEW_RUN, files: FILES }, { id: OLD_RUN, apps: APPS, homeManager: true }]).sources);
    expect(main?.homeManager).toBeFalsy();
    expect(others).toMatchObject([{ offer: { runId: OLD_RUN, homeManager: true } }]);
  });

  it('says that the apps of earlier setups stay only while they do', async () => {
    const { engine, sources } = sourcesOf([
      { id: 'hm-run', homeManager: true }, { id: NEW_RUN, apps: APPS }, { id: 'updates-run', apps: [] }, { id: OLD_RUN, files: FILES, filesUndone: true },
    ]);
    expect((await lookAtUndo(sources)).obstacle).toMatchObject({ title: 'Endstate cannot undo apps past a Home Manager change', message: expect.stringContaining('so the apps of earlier setups stay.') });
    engine.rollbackTo(OLD_RUN);
    expect((await lookAtUndo(sources)).obstacle).toMatchObject({ title: 'Endstate cannot undo a Home Manager change from here', message: expect.not.stringContaining('stay') });
  });

  it('says what stands before the apps when a setup only updated packages without a package generation', async () => {
    const { sources } = sourcesOf([{ id: NEW_RUN, apps: [], noAnchor: true }, { id: OLD_RUN, apps: APPS }]);
    expect((await lookAtUndo(sources)).obstacle).toMatchObject({
      title: 'Endstate cannot undo apps past a package change',
      message: 'Your last setup (“Editor setup”, yesterday) changed packages without adding one. Endstate undoes setups from the newest back, and this app cannot undo that one, so the apps of earlier setups stay.',
      cause: 'Generation 3 has no native rollback anchor.',
    });
  });

  it('never calls a failed look "nothing to undo"', async () => {
    const { engine, sources } = sourcesOf([]);
    engine.fails.generations = 'no answer';
    expect(await lookAtUndo(sources)).toMatchObject({ main: null, obstacle: { message: 'Endstate stopped responding.' } });
    delete engine.fails.generations;
    expect(await lookAtUndo(sources)).toMatchObject({ main: null, obstacle: null, others: [] });
  });

  it('offers a run that only updated packages, and one of which only the record is left', async () => {
    expect((await lookAtUndo(sourcesOf([{ id: NEW_RUN, apps: [] }]).sources)).main).toMatchObject({ runId: NEW_RUN });
    const { main, obstacle } = await lookAtUndo(sourcesOf([
      { id: NEW_RUN, apps: APPS, removed: APPS, preferences: true, preferenceUndone: true }, { id: OLD_RUN, apps: ['org.example.Writer'] },
    ]).sources);
    expect([main?.runId, obstacle]).toEqual([NEW_RUN, null]);
  });

  it('shows the engine\'s words when it refuses every run that no record calls undone', async () => {
    const { engine, sources } = sourcesOf([{ id: NEW_RUN, apps: APPS, appsUndone: true }]);
    const generations = async () => ({ success: true, envelope: { success: true, data: { generations: [{ runId: NEW_RUN }] } } }) as never;
    const refusal = { obstacle: { message: 'There is no outstanding apply run.' }, main: null };
    expect(await lookAtUndo({ ...sources, generations })).toMatchObject(refusal);
    expect(await lookAtOwnUndo({ ...sources, generations }, NEW_RUN)).toMatchObject(refusal);
    // Its own history says that the run is undone, so nothing is left.
    expect(await lookAtOwnUndo(sources, NEW_RUN)).toMatchObject({ main: null, obstacle: null });
    engine.fails.generations = 'no answer';
    expect(await lookAtOwnUndo(sources, NEW_RUN)).toMatchObject({ main: null, obstacle: { message: 'Endstate stopped responding.' } });
  });

  it('goes past a recorded run that the engine no longer undoes', async () => {
    const { engine, sources } = sourcesOf([{ id: NEW_RUN, apps: APPS, appsUndone: true }, { id: OLD_RUN, apps: APPS }]);
    // A rollback to an older generation passed over the newer run, and no record says that it is undone.
    const generations = async () => ({ success: true, envelope: { success: true, data: { generations: [{ runId: NEW_RUN }, { runId: OLD_RUN }] } } }) as never;
    expect((await lookAtUndo({ ...sources, generations })).main).toMatchObject({ runId: OLD_RUN });
    expect(engine.calls.filter((call) => call.startsWith('rollback'))).toEqual([`rollback preview ${NEW_RUN}`, `rollback preview ${OLD_RUN}`]);
  });
});

describe('what a setup\'s own "Undo settings" can undo', () => {
  it('leaves the settings of another setup alone', async () => {
    const { sources } = sourcesOf([{ id: NEW_RUN, files: FILES }, { id: OLD_RUN, files: FILES }]);
    expect(await lookAtOwnUndo(sources, OLD_RUN)).toMatchObject({ main: null, obstacle: null, leftAlone: 'The latest settings restore is not from this setup, so it is left alone.' });
    expect((await lookAtOwnUndo(sources, NEW_RUN)).main).toMatchObject({ runId: NEW_RUN, setup: 'this setup' });
  });

  it('shows why a try to finish a restore failed instead of promising another one', async () => {
    const { engine, sources } = sourcesOf([{ id: NEW_RUN, files: FILES }]);
    engine.records = 'damaged';
    expect((await lookAtOwnUndo(sources, NEW_RUN)).obstacle).toMatchObject({ message: 'An interrupted configuration restore blocks the revert preview.', offerUndo: false });
    const tried = { title: 'Nothing was undone', message: 'Configuration revert recovery failed.', nextStep: null, cause: 'invalid terminal record', offerUndo: true, tried: true };
    expect((await lookAtOwnUndo(sources, NEW_RUN, tried)).obstacle).toMatchObject({ message: tried.message, cause: tried.cause, offerUndo: false });
  });
});
