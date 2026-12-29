import { describe, expect, it } from 'vitest';
import { askingRows, boardItem, countRows, GROUP_IDS, headingOf, legendOf, openEndsOf, resultHeadingOf, startLabelOf, trayOrder, type SetupGroup, type SetupRow } from './rows';

const row = (key: string, group: SetupGroup, more: Partial<SetupRow> = {}): SetupRow => ({ key, name: `App ${key}`, group, lines: [], ...more });
const many = (count: number, group: SetupGroup) => Array.from({ length: count }, (_, i) => row(`${group}-${i}`, group));

describe('the groups of a setup', () => {
  it('add up to every app, whatever the groups are', () => {
    const rows = GROUP_IDS.flatMap((group, i) => many(i + 1, group));
    expect(Object.values(countRows(rows)).reduce((total, count) => total + count, 0)).toBe(rows.length);
    expect(legendOf(rows).reduce((total, entry) => total + entry.count!, 0)).toBe(rows.length);
  });

  it('show only the groups that have an app, with words for one and for many', () => {
    expect(legendOf([...many(1, 'replace'), ...many(2, 'licence'), ...many(1, 'behind')]).map(({ count, label }) => `${count} ${label}`)).toEqual([
      '1 needs your choice', '2 licences to accept', '1 stays behind',
    ]);
  });

  it('never look alike to a screen reader', () => {
    const words = GROUP_IDS.map((group) => boardItem(row('a', group)).spoken);
    expect(new Set(words).size).toBe(GROUP_IDS.length);
  });

  it('put what goes ahead first, then what waits, then what stays', () => {
    const rows = [row('d', 'behind'), row('c', 'replace'), row('b', 'ready'), row('a', 'failed')];
    expect(trayOrder(rows).map(({ key }) => key)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('put a part of the system after every app', () => {
    const rows = [row('a', 'ready', { part: true }), row('c', 'behind'), row('b', 'ready')];
    expect(trayOrder(rows).map(({ key }) => key)).toEqual(['b', 'c', 'a']);
  });
});

const settingsOf = (count: number) => ({ text: `the settings of ${count} apps`, label: `Bring back settings of ${count} apps` });

describe('the heading before a run', () => {
  it.each([
    [many(46, 'ready'), undefined, '46 apps are ready to install', 'Install 46 apps'],
    [[...many(1, 'ready'), ...many(3, 'behind')], undefined, '1 app is ready to install', 'Install 1 app'],
    [[...many(2, 'ready')], settingsOf(3), '2 apps are ready to install', 'Install 2 apps'],
    [many(4, 'here'), undefined, 'Every app is already here', 'Install'],
    [many(4, 'here'), settingsOf(3), 'The settings of 3 apps are ready', 'Bring back settings of 3 apps'],
    [[...many(173, 'here'), ...many(1, 'replace')], undefined, 'Almost every app is already here', 'Install'],
    [[...many(9, 'here'), ...many(1, 'licence')], undefined, 'Almost every app is already here', 'Install'],
    [[...many(8, 'here'), ...many(1, 'replace')], undefined, 'Most apps are already here', 'Install'],
    [[...many(4, 'here'), ...many(3, 'behind')], undefined, 'Most apps are already here', 'Install'],
    [[...many(2, 'here'), ...many(2, 'replace')], undefined, 'Nothing is ready to install yet', 'Install'],
    [[...many(173, 'here'), ...many(1, 'ready')], undefined, '1 app is ready to install', 'Install 1 app'],
    [many(3, 'out'), undefined, 'Choose what to set up', 'Install'],
    [[...many(2, 'here'), ...many(1, 'out')], undefined, 'Choose what to set up', 'Install'],
    [[...many(5, 'ready'), ...many(1, 'unchecked')], undefined, '5 apps are ready to install, 1 could not be checked', 'Install 6 apps'],
    [[...many(4, 'here'), ...many(2, 'unchecked')], undefined, '2 apps could not be checked', 'Install 2 apps'],
    [many(1, 'unchecked'), settingsOf(3), 'The settings of 3 apps are ready, 1 could not be checked', 'Install 1 app'],
    [many(4, 'here'), { text: '1 Windows setting', label: 'Bring back the settings', one: true }, '1 Windows setting is ready', 'Bring back the settings'],
    // The run only looks for it, so it is never counted as an app that the run installs.
    [[row('disk', 'self', { looksFor: true, ticked: true }), ...many(1, 'ready')], undefined, '1 app is ready to install', 'Install 1 app'],
    [[row('disk', 'self', { looksFor: true, ticked: true })], undefined, 'Nothing is ready to install yet', 'Look for 1 app'],
    [[row('disk', 'look', { looksFor: true, ticked: false })], undefined, 'Nothing is ready to install yet', 'Install'],
    [[], undefined, 'This setup has no apps', 'Install'],
  ] as const)('counts what the run installs (%#)', (rows, settings, heading, button) => {
    expect(headingOf([...rows], settings)).toBe(heading);
    expect(startLabelOf([...rows], settings)).toBe(button);
  });
});

describe('the heading after a run', () => {
  it('counts what is ready to use, and does not say that all is done when one failed', () => {
    expect(resultHeadingOf([...many(9, 'installed'), ...many(1, 'failed')])).toBe('9 apps are ready to use');
    expect(resultHeadingOf([...many(2, 'installed'), ...many(3, 'here')])).toBe('5 apps are ready to use');
    expect(resultHeadingOf(many(1, 'failed'))).toBe('No app was installed');
    expect(resultHeadingOf([...many(2, 'failed'), ...many(3, 'here')])).toBe('No app was installed');
    expect(resultHeadingOf([...many(1, 'noyes'), ...many(3, 'here')])).toBe('No app was installed');
  });

  it('calls no app ready to use that needs a restart, or whose end nobody knows', () => {
    expect(resultHeadingOf([...many(2, 'installed'), ...many(1, 'restart')])).toBe('2 apps are ready to use');
    expect(resultHeadingOf(many(1, 'restart'))).toBe('1 app needs a restart');
    expect(resultHeadingOf([...many(2, 'restart'), ...many(1, 'failed')])).toBe('2 apps need a restart');
    expect(resultHeadingOf([...many(1, 'unclear'), ...many(1, 'failed')])).toBe('Endstate did not say how this ended');
    expect(resultHeadingOf([...many(1, 'unclear'), ...many(1, 'restart')])).toBe('Endstate did not say how this ended');
    expect(resultHeadingOf([...many(1, 'flawed'), ...many(1, 'failed')])).toBe('1 app was installed with a problem');
  });

  it('is followed by everything that did not come to its end', () => {
    expect(openEndsOf(many(3, 'installed'))).toEqual([]);
    expect(openEndsOf([...many(1, 'failed'), ...many(2, 'noyes'), ...many(1, 'unclear'), ...many(1, 'restart')], 'Some settings did not come back')).toEqual([
      '1 didn’t install', '2 did not get your yes', 'Endstate did not say how 1 app ended', 'Some settings did not come back', 'Restart the computer to finish 1 app',
    ]);
  });
});

it('asks about apps that need a choice and have an option', () => {
  const choice = { title: 'Not in Endstate for Linux', options: [{ id: 'x', name: 'X' }], chosen: null };
  const rows = [row('a', 'replace', { choice }), row('b', 'ready', { home: 'replace', choice: { ...choice, chosen: 'x' } }), row('c', 'licence', { choice }), row('d', 'ready')];
  // A choice that is made keeps its place among the questions.
  expect(askingRows(rows).map(({ key }) => key)).toEqual(['a', 'b', 'c']);
  expect(askingRows(rows, 'replace').map(({ key }) => key)).toEqual(['a', 'b', 'c']);
  // The maker has the app itself, so this one asks nothing.
  expect(askingRows([row('a', 'self', { choice })])).toEqual([]);
});

describe('a tile', () => {
  it('says the state in words, with the word of the row before that of the group', () => {
    expect(boardItem(row('a', 'behind')).spoken).toBe('App a, stays behind');
    expect(boardItem(row('a', 'failed', { word: 'The download stopped' }))).toMatchObject({ spoken: 'App a, didn’t install, the download stopped', look: 'bad' });
  });

  it('has a tick only when the person can change it, and names the app in it', () => {
    expect(boardItem(row('a', 'ready')).tick).toBeUndefined();
    expect(boardItem(row('a', 'look', { ticked: false })).tick).toEqual({ on: false, label: 'Install “App a”' });
  });

  it('never has a box that says "Install" for what no run installs', () => {
    expect(boardItem(row('a', 'look', { ticked: false, looksFor: true })).tick!.label).toBe('Look for “App a”');
    expect(boardItem(row('a', 'here', { ticked: false })).tick!.label).toBe('Keep “App a” in this setup');
    expect(boardItem(row('a', 'self', { ticked: true })).tick!.label).toBe('Keep “App a” in this setup');
    // An app that the person left out keeps the words of the place where it was.
    expect(boardItem(row('a', 'out', { ticked: false, home: 'self' })).tick!.label).toBe('Keep “App a” in this setup');
  });

  it('names the apps that come with it', () => {
    expect(boardItem(row('a', 'ready', { also: [row('b', 'ready')] })).spoken).toBe('App a, with “App b”, ready');
  });
});
