/**
 * Holds what the screen says against some thousand generated answers of the engine. The rules here read
 * the raw answers and share no code with the app, so a sentence that says too much has nowhere to hide.
 */

import { describe, expect, it } from 'vitest';
import { parseScan, parseUpdates } from './manage-answer';
import { whatIsKnown, type Known, type Looked, type LookForUpdates } from './manage-known';
import { changeSentence, filterRows, groupRows, headingFor, notLookedAtLine, notReadLine, rowNote, spokenRow, updateSentence, type Filter } from './manage-model';

const NOW = new Date('2031-05-20T12:00:00Z');
const FILTERS: Filter[] = ['all', 'updates', 'restart', 'cannot_start', 'held', 'changed', 'same', 'here', 'none', 'apps', 'by_hand', 'unchecked'];

/** The same seed gives the same answers. */
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const chance = (part: number) => next() < part;
  const of = <T,>(...choices: T[]): T => choices[Math.floor(next() * choices.length)];
  return { next, chance, of };
}

interface Generated {
  scan: any;
  updates: any;
  /** Set when `updates` gave no answer. */
  noUpdates: LookForUpdates | null;
  looked: Pick<Looked, 'save' | 'saveError' | 'at' | 'changedAt' | 'linux'>;
}

/** Most answers have one or two flaws, so that each rule is tested alone as well as with others. */
function generate(seed: number): Generated {
  const { chance, of } = random(seed);
  const flaws = of(0, 0, 0.05, 0.15, 0.5);
  const flaw = () => chance(flaws);

  const hasSave = chance(0.8);
  const unreadable = hasSave && flaw();
  const compared = hasSave && !unreadable;
  const sameComputer = !flaw();
  const older = !sameComputer && chance(0.5);
  const linux = chance(0.3);
  const sources = ['winget', ...(chance(0.6) ? ['flatpak'] : []), ...(flaw() ? ['nix'] : []), ...(flaw() ? ['dnf'] : [])];

  const apps = Array.from({ length: of(0, 1, 2, 3, 5, 8) }, (_, i) => {
    const app: any = { source: of(...sources), ref: `Example.App${i}`, name: `App ${i}`, version: '1.0', installed: true };
    if (flaw()) Object.assign(app, { source: 'uninstall_list', group: 'manual' });
    if (flaw()) app.neededByEndstate = true;
    if (flaw()) app.source = '';
    if (flaw()) delete app.installed;
    if (flaw()) delete app.name;
    if (!compared) return app;
    if (sameComputer) app.change = flaw() ? of('new', 'moved', 'left_out', 'not_checked', 'renamed', undefined) : 'same';
    else Object.assign(app, { change: 'not_checked', reason: older ? 'older_save' : 'other_computer' });
    if (flaw()) Object.assign(app, { change: 'gone', installed: false, reason: undefined, version: undefined });
    return app;
  });

  const here = apps.filter((app) => app.installed && app.change !== 'gone' && app.source && app.group !== 'manual');
  const updates: any[] = here.filter(flaw).map(({ source, ref }) => ({
    source, ref, version: '1.0', available: '2.0', ...(chance(0.3) && { held: true }), ...(chance(0.3) && { available: undefined, reason: of('new_version_unknown', 'something_new') }),
  }));
  const notChecked = here.filter((app) => !updates.some((row) => row.ref === app.ref) && flaw()).map(({ source, ref }) => ({ source, ref, reason: of('no_version', 'something_new') }));
  const gone = apps.find((app) => app.change === 'gone' && app.source);
  if (gone && chance(0.6)) {
    if (chance(0.5)) updates.push({ source: gone.source, ref: gone.ref });
    else notChecked.push({ source: gone.source, ref: gone.ref, reason: 'no_version' });
  }
  if (flaw()) updates.push({ source: 'winget', ref: 'Example.Late', version: '1.0' });
  if (flaw()) updates.push({ source: 'chocolatey', ref: 'example-manager', version: '1.0', available: '2.0', neededByEndstate: true });
  if (flaw()) updates.push({ version: '1.0' });

  // A restart can be due for an app with an offer or without any, and in each other state. An engine that cannot tell
  // when the computer started says it of each one.
  const mayWait = [...apps.filter((app) => app.source && app.group !== 'manual'), ...updates.filter((row) => row.ref), { source: 'winget', ref: 'Example.Away' }];
  const restarts = chance(0.5) ? [] : mayWait.filter(({ ref }) => chance(updates.some((row) => row.ref === ref) ? 0.8 : 0.4))
    .filter((app, i, all) => all.findIndex((one) => one.source === app.source && one.ref === app.ref) === i);
  const unsure = chance(0.3);
  const restartDue = restarts.map(({ source, ref }) => ({ source, ref, name: ref, since: '2031-05-19T09:00:00Z', ...(unsure && { reason: 'start_time_unknown' }) }));

  return {
    scan: {
      apps,
      ...((restartDue.length > 0 || chance(0.8)) && { restartDue }),
      ...(compared && { changes: { ...((sameComputer || !older || chance(0.3)) && { sameComputer }), ...(chance(0.9) && { savedAt: flaw() ? '2031-05-20T11:59:40Z' : '2031-05-04T09:00:00Z' }) } }),
      sources: flaw() && chance(0.3) ? [] : sources.map((source) => ({ source, status: flaw() ? of('failed', 'not_checked', 'something_new') : of('succeeded', 'succeeded', 'not_available') })),
      ...((linux ? !flaw() : flaw()) && { systemPackages: flaw() ? 12 : 0 }),
    },
    updates: {
      checkedAt: '2031-05-20T11:59:30Z',
      count: updates.filter((row) => !row.held && !row.neededByEndstate && !row.reason).length + (flaw() ? 1 : 0),
      updates, notChecked,
      sources: sources.map((source) => ({
        source, status: source === 'nix' ? 'with_endstate' : source === 'dnf' ? 'not_checked' : flaw() ? of('failed', 'not_checked', 'something_new') : 'succeeded',
      })),
    },
    noUpdates: flaw() ? of<LookForUpdates>({ phase: 'failed', message: 'x' }, { phase: 'unsupported' }, { phase: 'looking' }) : null,
    looked: {
      save: hasSave ? 'example.zip' : '', ...(unreadable && { saveError: 'The file is damaged.' }),
      linux, at: '2031-05-20T11:59:00Z', changedAt: flaw() ? '2031-05-20T11:59:10Z' : chance(0.5) ? '2031-05-20T11:58:00Z' : null,
    },
  };
}

function look({ scan, updates, noUpdates, looked }: Generated): Known {
  return whatIsKnown({ scan: parseScan(scan), updates: noUpdates ?? { phase: 'answered', answer: parseUpdates(updates) }, ...looked });
}

/** Everything that the screen and its cards can say about an answer. */
function allWords(known: Known): string {
  const words = FILTERS.flatMap((filter) => ['', 'app', 'zebra'].flatMap((query) => {
    const { title, sub, action } = headingFor(known, { filter, query, now: NOW });
    return [title, sub, action, ...groupRows(known, filter, filterRows(known.rows, filter, query)).map((group) => group.title)];
  }));
  const cards = known.rows.flatMap((row) => [rowNote(row), spokenRow(row), changeSentence(row, known, NOW), updateSentence(row)]);
  return [...words, ...cards, notReadLine(known, NOW)?.sub, notLookedAtLine(known)].filter(Boolean).join('\n');
}

const nameOf = ({ source, ref }: { source: string; ref: string }) => `${source} ${ref}`;

/** The apps with a restart that is due, or that may be, read from the raw answers alone. */
const dueIn = ({ scan }: Generated): string[] => (scan.restartDue ?? []).map(nameOf).sort();
const isUnsure = ({ scan }: Generated): boolean => !!scan.restartDue?.some((row: any) => row.reason);

/** Whether nobody can be wrong who speaks of all apps, read from the raw answers alone. */
function nothingIsOpen(given: Generated): boolean {
  const { scan, updates, noUpdates, looked } = given;
  if (dueIn(given).length > 0) return false;
  if (noUpdates || looked.changedAt === '2031-05-20T11:59:10Z' || scan.changes?.savedAt === '2031-05-20T11:59:40Z') return false;
  const read = (source: any) => source.status === 'succeeded' || source.status === 'not_available';
  if (scan.sources.length === 0 || !scan.sources.every(read)) return false;
  const status = new Map<string, string>(updates.sources.map((source: any) => [source.source, source.status]));
  if (!updates.sources.some((source: any) => source.status === 'succeeded')) return false;
  if (updates.sources.some((source: any) => source.status === 'failed' || source.status === 'something_new')) return false;
  if (updates.updates.some((row: any) => !row.ref) || updates.count !== updates.updates.filter((row: any) => !row.held && !row.neededByEndstate && !row.reason).length) return false;
  if (scan.systemPackages > 0 || (scan.systemPackages === undefined && looked.linux)) return false;
  if (scan.changes && updates.updates.some((row: any) => row.ref === 'Example.Late' || row.ref === 'example-manager')) return false;
  return scan.apps.every((app: any) => {
    if (scan.changes && !['gone', 'new', 'moved', 'same', 'left_out'].includes(app.change)) return false;
    const isIn = (rows: any[]) => rows.some((row) => row.source === app.source && row.ref === app.ref);
    if (isIn(updates.notChecked)) return false;
    if (app.change === 'gone') return !isIn(updates.updates);
    if (app.group === 'manual' || isIn(updates.updates)) return true;
    return app.installed === true && ['succeeded', 'with_endstate'].includes(status.get(app.source) ?? '');
  });
}

const cases = Array.from({ length: 6000 }, (_, seed) => {
  const given = generate(seed);
  const known = look(given);
  return { seed, given, known, words: allWords(known) };
});

/** Checks a rule on each generated answer, and that the generator reaches both sides of it. */
function always(rule: (one: (typeof cases)[number]) => boolean, reached: (one: (typeof cases)[number]) => boolean) {
  expect(cases.filter((one) => !rule(one)).map((one) => one.seed)).toEqual([]);
  const count = cases.filter(reached).length;
  expect(count).toBeGreaterThan(40);
  expect(count).toBeLessThan(cases.length - 40);
}

describe('what the screen may say, for any answer', () => {
  it('says "Everything is up to date" when, and only when, each app has the answer that it is', () => {
    const allCurrent = ({ scan, updates }: Generated) => scan.apps.length > 0 && updates.updates.length === 0
      && scan.apps.every((app: any) => app.change === 'gone' || (app.group !== 'manual' && app.source !== 'nix'));
    always(
      ({ given, words }) => words.includes('Everything is up to date') === (nothingIsOpen(given) && allCurrent(given)),
      ({ words }) => words.includes('Everything is up to date'),
    );
  });

  it('names each app that waits for a restart, whatever else the look says, and offers none of them', () => {
    always(({ given, known }) => {
      if (isUnsure(given)) return true;
      const due = dueIn(given);
      const rows = known.rows.filter((row) => row.restart);
      const { title, sub: line = '' } = headingFor(known, { filter: 'all', query: '', now: NOW });
      return JSON.stringify(rows.map(nameOf).sort()) === JSON.stringify(due) && known.counts.restart === due.length
        && rows.every((row) => row.update.kind !== 'available' && /waits for a restart of the computer$/.test(updateSentence(row)) && spokenRow(row).includes('needs a restart') && rowNote(row).startsWith('Needs a restart'))
        && (due.length === 0 || title === 'Checking for updates' || `${title} ${line}`.includes('Restart the computer to finish'));
    }, ({ given }) => dueIn(given).length > 0 && !isUnsure(given));
    // Also when the package manager shows the new version already and offers nothing.
    expect(cases.filter(({ given }) => dueIn(given).length > 0 && !given.noUpdates && given.updates.updates.length === 0).length).toBeGreaterThan(100);
  });

  it('says only that a restart may be needed when the engine cannot tell when the computer started, and still offers the update', () => {
    always(({ given, known, words }) => {
      if (!isUnsure(given)) return true;
      const rows = known.rows.filter((row) => row.restart);
      return JSON.stringify(rows.map(nameOf).sort()) === JSON.stringify(dueIn(given)) && !/(?<!may )needs? a restart|Restart the computer/i.test(words)
        && rows.every((row) => /A restart may still be needed\.$/.test(updateSentence(row)) && /may need a restart/i.test(rowNote(row)) && spokenRow(row).includes('may need a restart'));
    }, ({ given }) => isUnsure(given));
    expect(cases.filter(({ given, known }) => isUnsure(given) && known.rows.some((row) => row.restart && row.update.kind === 'available')).length).toBeGreaterThan(40);
  });

  it('knows no restart when the engine names none', () => {
    always(({ given, words }) => dueIn(given).length > 0 || !/restart/i.test(words.replace(/No app waits for a restart/g, '')), ({ given }) => dueIn(given).length === 0);
  });

  it('says "Nothing changed since" when, and only when, each app was compared and is the same', () => {
    const unchanged = ({ scan, looked }: Generated) => scan.apps.length > 0 && looked.saveError === undefined && scan.changes?.sameComputer === true
      && scan.apps.every((app: any) => app.change === 'same' || app.change === 'left_out');
    always(
      ({ given, words }) => words.includes('Nothing changed') === (nothingIsOpen(given) && unchanged(given)),
      ({ words }) => words.includes('Nothing changed'),
    );
  });

  it('speaks of another computer only when the engine does', () => {
    always(
      ({ given, words }) => !words.includes('another computer') || given.scan.apps.some((app: any) => app.reason === 'other_computer'),
      ({ words }) => words.includes('another computer'),
    );
  });

  it('asks for a new save when the save is from an older Endstate', () => {
    const older = ({ given }: { given: Generated }) => given.looked.saveError === undefined && !!given.scan.changes
      && (given.scan.changes.sameComputer === undefined || given.scan.apps.some((app: any) => app.reason === 'older_save'));
    always((one) => older(one) === one.words.includes('Save again to see changes'), older);
  });

  it('speaks of no save only when there is none', () => {
    always(({ given, words }) => (words.includes('No save yet') || words.includes('Save this computer')) === (given.looked.save === ''), ({ given }) => given.looked.save === '');
  });

  it('names an unreadable save in each view, and offers a new one', () => {
    const unreadable = ({ given }: { given: Generated }) => given.looked.saveError !== undefined;
    always((one) => unreadable(one) === (one.words.includes('Your save can’t be read, so changes are not shown') && one.words.includes('The file is damaged')), unreadable);
  });

  it('shows no number of updates when nobody has an answer', () => {
    always(({ given, words }) => !given.noUpdates || !/can be updated|No updates found|Nothing to update/.test(words.replace(/Can be updated/g, '')), ({ given }) => !!given.noUpdates);
  });

  it('has the same number at a count, in its heading and in its group', () => {
    always(({ known }) => {
      const { counts, rows } = known;
      const shown = (filter: Filter) => filterRows(rows, filter, '').length;
      const listed = groupRows(known, 'all').reduce((sum, group) => sum + group.rows.length, 0);
      const heading = headingFor(known, { filter: 'unchecked', query: '', now: NOW }).sub ?? '';
      return listed === counts.all && shown('updates') === counts.updates && shown('restart') === counts.restart && shown('cannot_start') === counts.cannotStart && shown('changed') === counts.changed && shown('held') === counts.held
        && shown('same') === counts.same && shown('by_hand') === counts.byHand && shown('unchecked') === counts.unchecked
        && (counts.unchecked === 0 || heading.startsWith(`${counts.unchecked} app`) || /^(It comes|They come) from .+\. Endstate does not look for updates there$/.test(heading));
    }, ({ known }) => known.counts.unchecked > 0);
  });

  it('counts only the apps that the engine found as apps on this computer', () => {
    always(({ given, known }) => {
      const found = given.scan.apps.filter((app: any) => app.installed === true && app.change !== 'gone').length;
      const isLate = (row: any) => row.ref === 'Example.Late' || row.ref === 'example-manager' || given.scan.apps.some((app: any) => app.ref === row.ref && app.change === 'gone');
      const late = given.noUpdates ? 0 : [...given.updates.updates, ...given.updates.notChecked].filter(isLate).length;
      return known.counts.here === found + late;
    }, ({ known }) => known.counts.here < known.counts.all);
  });

  const waits = ({ given }: { given: Generated }, row: any) => dueIn(given).includes(nameOf(row)) && !isUnsure(given);

  it('names each app that the engine could not check, also one that Endstate works with', () => {
    // An app that waits for a restart says that instead.
    const unchecked = (one: { given: Generated }) => (one.given.noUpdates ? [] : one.given.updates.notChecked.filter((row: any) => !waits(one, row))) as Array<{ ref: string }>;
    always(
      ({ given, known }) => unchecked({ given }).every(({ ref }) => filterRows(known.rows, 'unchecked', '').some((row) => row.ref === ref)),
      ({ given }) => unchecked({ given }).some(({ ref }) => given.scan.apps.some((app: any) => app.ref === ref && app.neededByEndstate)),
    );
  });

  /** The updates that are neither held nor of an app that Endstate works with. */
  const free = ({ given }: { given: Generated }) => (given.noUpdates ? [] : given.updates.updates.filter((row: any) => row.ref && !row.held
    && !row.neededByEndstate && !given.scan.apps.some((app: any) => app.ref === row.ref && app.neededByEndstate)));

  it('counts each update that the engine offers, also of an app that the scan called gone', () => {
    const offered = (one: { given: Generated }) => free(one).filter((row: any) => !row.reason && !waits(one, row));
    always(
      (one) => one.known.counts.updates === offered(one).length,
      (one) => offered(one).some((row: any) => one.given.scan.apps.some((app: any) => app.ref === row.ref && app.change === 'gone')),
    );
  });

  it('names each update that nobody can start, and offers none of them', () => {
    const blocked = (one: { given: Generated }) => free(one).filter((row: any) => row.reason && !waits(one, row));
    always(
      (one) => one.known.counts.cannotStart === blocked(one).length && new Set(filterRows(one.known.rows, 'cannot_start', '').map((row) => row.ref)).size === blocked(one).length
        && filterRows(one.known.rows, 'updates', '').every((row) => !blocked(one).some((update: any) => update.ref === row.ref))
        && (!blocked(one).some((row: any) => row.reason === 'new_version_unknown') || one.words.includes("Endstate couldn't read the new version")),
      (one) => blocked(one).length > 0,
    );
  });

  it('never counts an app that Endstate works with as an update', () => {
    always(({ known }) => known.rows.every((row) => !row.neededByEndstate || row.update.kind !== 'available'), ({ known }) => known.rows.some((row) => row.neededByEndstate));
  });
});
