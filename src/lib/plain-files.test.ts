import { describe, expect, it } from 'vitest';
import type { ConfigResolution } from '@/types';
import { endOfFiles, type FileEnd } from '../test/fake-setup-engine';
import { lostAlone, listOfFiles, lostFiles, lostFilesText, withFileEnds, type FileEvent } from './plain-files';

const EVENT: Record<FileEnd, Partial<FileEvent>> = {
  restored: { restoreStatus: 'restored' }, skipped_up_to_date: { restoreStatus: 'skipped_up_to_date' }, skipped_missing_source: { restoreStatus: 'skipped_missing_source' },
  failed: { restoreStatus: 'failed' }, not_in_save: { restoreStatus: 'failed', cause: 'source_missing' },
  held: { restoreStatus: 'failed', cause: 'target_collision' },
};
const eventsOf = (ends: readonly FileEnd[], module = 'apps.notes'): FileEvent[] =>
  ends.map((end, at) => ({ kind: 'restore', module, configSet: 'legacy', file: `${at + 1}.ini`, restoreStatus: undefined, cause: undefined, ...EVENT[end] }));
/** The set as the engine gives it when its files end like this, and what the app makes of it. */
const setOf = (more: object) => ({ moduleId: 'apps.notes', captureId: 'c', configSetId: 'legacy', reason: null, ...more }) as unknown as ConfigResolution;
const ended = (ends: readonly FileEnd[], dryRun = false) =>
  withFileEnds({ configResolutions: [setOf({ reason: null, ...endOfFiles(ends, dryRun) })], appEvents: eventsOf(ends) }).configResolutions[0];

describe('the plain files of an app', () => {
  it.each<[FileEnd[], Partial<ConfigResolution>]>([
    [['restored', 'restored'], { status: 'restored', reason: null }],
    [['restored', 'failed'], { status: 'failed', cameInPart: true }],
    [['skipped_up_to_date', 'failed'], { status: 'failed', cameInPart: true }],
    [['failed', 'failed'], { status: 'failed' }],
    [['skipped_missing_source', 'failed'], { status: 'failed' }],
    [['restored', 'skipped_missing_source'], { status: 'restored', reason: null }],
    [['skipped_up_to_date', 'skipped_up_to_date'], { status: 'skipped', reason: 'already_up_to_date' }],
    [['skipped_up_to_date', 'skipped_missing_source'], { status: 'skipped', reason: 'already_up_to_date' }],
    [['skipped_missing_source', 'skipped_missing_source'], { status: 'skipped', reason: 'source_missing' }],
  ])('that ended as %j have this end', (ends, expected) => {
    const row = ended(ends);
    expect(row).toMatchObject(expected);
    expect(row.cameInPart).toBe(expected.cameInPart);
    // Nothing of such a set is put back during a run, so no word may say that this went wrong.
    expect(row.status).not.toBe('rollback_failed');
  });

  it('have the same end when the run only tried', () => {
    expect(ended(['restored', 'not_in_save'], true)).toMatchObject({ status: 'failed', cameInPart: true });
    expect(ended(['not_in_save'], true).cameInPart).toBeUndefined();
  });

  it('came in part when the engine says so and no event tells of them', () => {
    expect(withFileEnds({ configResolutions: [setOf({ status: 'rollback_failed' })] }).configResolutions[0]).toMatchObject({ status: 'failed', cameInPart: true });
    expect(withFileEnds({ configResolutions: [setOf({ status: 'skipped' })] }).configResolutions[0]).toMatchObject({ status: 'skipped', reason: null });
    // The contract gives that only one meaning for a saved set.
    expect(withFileEnds({ configResolutions: [setOf({ configSetId: 'default', status: 'skipped' })] }).configResolutions[0]).toMatchObject({ status: 'skipped', reason: 'already_up_to_date' });
  });

  it('keep the reason of the engine, and change no other set', () => {
    const rows = [setOf({ status: 'failed', reason: 'target_collision' }), setOf({ status: 'rollback_failed', configSetId: 'default' }), setOf({ status: 'rollback_failed', configSetId: 'default', reason: 'commit_failed' })];
    expect(withFileEnds({ configResolutions: rows, appEvents: eventsOf(['restored']) }).configResolutions).toEqual(rows);
  });
});

describe('the files that did not come', () => {
  it('are those of the app, each with the cause', () => {
    const events = [...eventsOf(['restored', 'failed', 'not_in_save']), ...eventsOf(['failed'], 'apps.mail')];
    expect(lostFiles('notes', events)).toEqual({ missing: ['3.ini'], unwritten: ['2.ini'], said: [''] });
    expect(lostFilesText(lostFiles('notes', events), false)).toBe('The save does not have “3.ini”. Endstate could not write “2.ini”.');
    expect(lostFilesText({ missing: [], unwritten: ['2.ini'] }, true)).toBe('Endstate could not check “2.ini”.');
  });

  it('are named, and counted from the third on', () => {
    expect([['a'], ['a', 'b'], ['a', 'b', 'c'], ['a', '', ''], ['a', 'a'], [''], ['', '']].map(listOfFiles))
      .toEqual(['“a”', '“a” and “b”', '“a” and 2 more', '“a” and 2 more', '“a” and 1 more', 'one of its settings', '2 of its settings']);
  });

  it('stand alone when no row of the answer has them', () => {
    const own: FileEvent = { ...eventsOf(['failed'])[0], module: undefined, file: 'own.ini' };
    expect(lostAlone([...eventsOf(['failed', 'restored']), own], [{ moduleId: 'apps.notes' }])).toEqual([own]);
    // The setup can go without this one, and the person asked for it all the same.
    const absent: FileEvent = { ...own, restoreStatus: 'skipped_missing_source' };
    expect(lostAlone([...eventsOf(['restored', 'skipped_missing_source']), absent], [])).toEqual([absent]);
  });
});
