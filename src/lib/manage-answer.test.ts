import { describe, it, expect } from 'vitest';
import { AnswerShapeError } from './answer-shape';
import { parseScan, parseUpdates } from './manage-answer';

/** The invented example of the engine's contract. */
function scan(): any {
  return {
    apps: [
      {
        source: 'winget', ref: 'Example.Notes', name: 'Example Notes', maker: 'Example Software', version: '2.5.0',
        icon: 'data:image/png;base64,AAAA', change: 'moved', direction: 'newer',
        installed: true, saved: { id: 'example-notes', version: '2.4.1', held: true },
      },
      {
        source: 'winget', ref: 'Example.Mixer', name: 'Example Mixer', version: '1.0', installed: true, change: 'not_checked',
        reason: 'no_version', saved: { id: 'example-mixer' },
      },
    ],
    changes: {
      savedAt: '2031-05-04T09:00:00Z', sameComputer: true,
      counts: { gone: 0, new: 0, moved: 1, same: 0, leftOut: 0, notChecked: 1 },
    },
    sources: [{ source: 'winget', status: 'succeeded' }],
    systemPackages: 12,
  };
}

function updates(): any {
  return {
    checkedAt: '2031-05-04T09:10:00Z',
    count: 2,
    updates: [
      { source: 'winget', ref: 'Example.Chat', version: '7.1' },
      { source: 'winget', ref: 'Example.Notes', version: '2.5.0', available: '2.6.0' },
      { source: 'chocolatey', ref: 'example-tool', version: '1.4.0', available: '1.5.0', held: true },
    ],
    notChecked: [{ source: 'winget', ref: 'Example.Paint', reason: 'no_version' }],
    sources: [
      { source: 'winget', status: 'succeeded' },
      { source: 'msstore', status: 'not_checked' },
      { source: 'chocolatey', status: 'failed', reason: 'timed_out' },
    ],
  };
}

describe('parseScan', () => {
  it('reads the example of the contract', () => {
    const answer = parseScan(scan());
    expect(answer.apps[0]).toMatchObject({ name: 'Example Notes', manual: false, change: 'moved', direction: 'newer' });
    expect(answer.apps[0]).toMatchObject({ installed: true, saved: { version: '2.4.1', held: true } });
    expect(answer.changes).toEqual({ savedAt: '2031-05-04T09:00:00Z', sameComputer: true });
    expect(answer.systemPackages).toBe(12);
  });

  it('reads an answer without a save, in which nothing has a change', () => {
    const { changes: _changes, systemPackages: _packages, ...rest } = scan();
    for (const app of rest.apps) { delete app.change; delete app.direction; delete app.reason; delete app.saved; }
    const answer = parseScan(rest);
    expect(answer.changes).toBeUndefined();
    // Absent, not 0: nobody counted them.
    expect(answer.systemPackages).toBeUndefined();
  });

  it('reads a save that names no computer', () => {
    const data = scan();
    delete data.changes.sameComputer;
    expect(parseScan(data).changes).toEqual({ savedAt: '2031-05-04T09:00:00Z', sameComputer: undefined });
  });

  it.each([{ group: 'manual' }, { source: 'by_hand' }])('knows an app that a person updates by hand: %j', (row) => {
    const data = scan();
    Object.assign(data.apps[1], row);
    expect(parseScan(data).apps.map((app) => app.manual)).toEqual([false, true]);
  });

  it('reads `null` as an empty list, which the engine writes for a computer without apps', () => {
    expect(parseScan({ apps: null, sources: null })).toMatchObject({ apps: [], sources: [] });
    expect(parseUpdates({ checkedAt: '2031-05-04T09:10:00Z', count: 0, updates: null, notChecked: null, sources: [] })).toMatchObject({ updates: [], notChecked: [], odd: false });
  });

  it('knows the apps that Endstate works with', () => {
    const data = scan();
    data.apps[1].neededByEndstate = true;
    expect(parseScan(data).apps.map((app) => app.neededByEndstate)).toEqual([undefined, true]);
  });

  it.each<[string, (data: any) => void]>([
    ['no apps', (d) => { delete d.apps; }],
    ['apps under another name', (d) => { d.programs = d.apps; delete d.apps; }],
    ['no sources', (d) => { delete d.sources; }],
    ['changes that are a list', (d) => { d.changes = []; }],
  ])('refuses %s', (_name, spoil) => {
    const data = scan();
    spoil(data);
    expect(() => parseScan(data)).toThrow(AnswerShapeError);
  });

  it.each<[string, (data: any) => void, object]>([
    ['an empty source', (d) => { d.apps[0].source = ''; }, { source: '', name: 'Example Notes', change: 'moved' }],
    ['an unknown change', (d) => { d.apps[0].change = 'updated'; }, { name: 'Example Notes', change: 'not_checked' }],
    ['no change', (d) => { delete d.apps[0].change; }, { name: 'Example Notes', change: 'not_checked' }],
    ['no name', (d) => { delete d.apps[0].name; }, { name: 'Example.Notes' }],
    ['no reference', (d) => { delete d.apps[0].ref; }, { name: 'Example Notes', ref: '' }],
    ['no name and no reference', (d) => { delete d.apps[0].name; delete d.apps[0].ref; }, { name: 'App without a name' }],
    ['a version that is a number', (d) => { d.apps[0].version = 2.5; }, { name: 'Example Notes', version: undefined }],
    ['an unknown direction', (d) => { d.apps[0].direction = 'sideways'; }, { change: 'moved', direction: undefined }],
    ['a saved app that is a text', (d) => { d.apps[0].saved = 'x'; }, { name: 'Example Notes', saved: undefined }],
    ['nothing at all', (d) => { d.apps[0] = null; }, { name: 'App without a name', change: 'not_checked' }],
  ])('keeps every app when one row has %s', (_name, spoil, row) => {
    const data = scan();
    spoil(data);
    const answer = parseScan(data);
    expect(answer.apps).toHaveLength(2);
    expect(answer.apps[0]).toMatchObject(row);
    expect(answer.apps[1]).toMatchObject({ name: 'Example Mixer', change: 'not_checked' });
  });

  it('never takes a missing word for a good one', () => {
    const data = scan();
    delete data.changes.sameComputer;
    data.changes.savedAt = 'yesterday';
    data.systemPackages = '12';
    data.sources = [{ source: 'winget' }];
    expect(parseScan(data)).toMatchObject({
      changes: { sameComputer: undefined, savedAt: undefined }, systemPackages: undefined, sources: [{ source: 'winget', status: '' }],
    });
  });

  it('puts the text of other programs on one short line', () => {
    const data = scan();
    data.apps[0].name = 'Example\n\u202ENotes';
    data.apps[0].maker = '\u200B';
    data.apps[0].version = `2.5\n${'9'.repeat(200)}`;
    const [app] = parseScan(data).apps;
    expect(app.name).toBe('Example Notes');
    expect(app.maker).toBeUndefined();
    expect(app.version).toMatch(/^2\.5 9+…$/);
    expect(app.version!.length).toBeLessThanOrEqual(80);
  });

  it('accepts a save that does not say when it was made', () => {
    const data = scan();
    delete (data.changes as any).savedAt;
    expect(parseScan(data).changes!.savedAt).toBeUndefined();
  });

  it.each([null, undefined, 'text', [], 3])('refuses %j in place of an answer', (data) => {
    expect(() => parseScan(data)).toThrow(AnswerShapeError);
  });

  it('accepts words that the contract may add', () => {
    const data = scan();
    data.apps[1].reason = 'something_new';
    data.apps[0].group = 'something_new';
    data.sources.push({ source: 'something_new', status: 'something_new' });
    const answer = parseScan(data);
    expect(answer.apps[1].reason).toBe('something_new');
    expect(answer.apps[0].manual).toBe(false);
  });

  it.each([
    'https://example.com/icon.png',
    'data:image/svg+xml;base64,AAAA',
    'data:text/html;base64,AAAA',
    'data:image/png;base64,AA"onerror=',
    7,
  ])('drops only the icon when it is %j', (icon) => {
    const data = scan();
    data.apps[0].icon = icon;
    const [app] = parseScan(data).apps;
    expect(app.icon).toBeUndefined();
    expect(app.name).toBe('Example Notes');
  });
});

describe('parseUpdates', () => {
  it('reads the example of the contract', () => {
    const answer = parseUpdates(updates());
    expect(answer.odd).toBe(false);
    expect(answer.updates[0].available).toBeUndefined();
    expect(answer.updates[2].held).toBe(true);
    expect(answer.sources[2]).toEqual({ source: 'chocolatey', status: 'failed', reason: 'timed_out' });
  });

  it.each<[string, (data: any) => void]>([
    ['no time of the check', (d) => { delete d.checkedAt; }],
    ['no updates', (d) => { delete d.updates; }],
    ['no list of what was not checked', (d) => { delete d.notChecked; }],
    ['no sources', (d) => { d.sources = {}; }],
  ])('refuses %s', (_name, spoil) => {
    const data = updates();
    spoil(data);
    expect(() => parseUpdates(data)).toThrow(AnswerShapeError);
  });

  it.each<[string, (data: any) => void, number, boolean]>([
    ['no count', (d) => { delete d.count; }, 3, true],
    ['a count that also has the held apps', (d) => { d.count = 3; }, 3, true],
    ['an app that Endstate works with, which is not in the count', (d) => { d.updates[0].neededByEndstate = true; d.count = 1; }, 3, false],
    ['an update that nobody can start, which is not in the count', (d) => { d.updates[0].reason = 'new_version_unknown'; d.count = 1; }, 3, false],
    ['an update that nobody can start and that is in the count', (d) => { d.updates[0].reason = 'new_version_unknown'; }, 3, true],
    ['an update without a reference', (d) => { delete d.updates[0].ref; }, 2, true],
    ['an update without a version', (d) => { delete d.updates[0].version; }, 3, false],
    ['two copies of one app', (d) => { d.updates.push({ ...d.updates[1] }); d.count = 3; }, 3, false],
    ['an app without a reason', (d) => { delete d.notChecked[0].reason; }, 3, false],
    ['parts of a source that are no names', (d) => { d.sources[1].remotes = [7]; }, 3, false],
  ])('keeps the updates with %s', (_name, spoil, rows, odd) => {
    const data = updates();
    spoil(data);
    expect(parseUpdates(data)).toMatchObject({ odd });
    expect(parseUpdates(data).updates).toHaveLength(rows);
  });

  it('accepts an unknown status and reason', () => {
    const data = updates();
    data.sources[1].status = 'something_new';
    data.notChecked[0].reason = 'something_new';
    expect(parseUpdates(data).sources[1].status).toBe('something_new');
  });
});
