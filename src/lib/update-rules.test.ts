/**
 * Holds what the screen says against some thousand generated runs of `install-updates`. The rules here read
 * the raw events and answers and share no code with the app, so words that say too much have nowhere to hide.
 */

import { describe, expect, it } from 'vitest';
import type { StreamingEvent } from './streaming-events';
import { mayRepeat, parseInstallUpdates, type RunApp } from './update-answer';
import { planQuestion, resultGroups, runHeading, runningLine } from './update-words';
import { follow, leftIn, resultsOf, type RunProgress } from './use-update-run';

const NOW = new Date('2031-05-04T15:30:00Z');

/** The table of the contract. A row without a reason has none in the contract either. */
const TABLE: Array<[string, string?]> = [
  ['updated'], ['present', 'already_current'],
  ...['held_in_save', 'held_by_package_manager', 'app_open', 'cancelled_by_user', 'installer_closed', 'closed_or_not_allowed', 'version_changed', 'not_installed', 'endstate_itself', 'package_manager_itself', 'not_supported', 'new_version_unknown'].map((reason): [string, string] => ['skipped', reason]),
  ...['not_offered', 'unreachable', 'needs_administrator', 'blocked_by_policy', 'disk_full', 'installer_busy', 'reboot_required', 'not_available', 'version_not_read', 'version_unchanged', 'update_by_hand', 'update_failed'].map((reason): [string, string] => ['failed', reason]),
  ['not_started', 'stopped'],
];
const NEW_WORDS: Array<[string, string?]> = [['failed', 'a_new_word'], ['failed'], ['skipped', 'constructor'], ['skipped']];
const NO_REASON = 'Endstate gave no reason';

const last = <T,>(list: T[]): T | undefined => list[list.length - 1];

/** The same seed gives the same run. */
function random(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const of = <T,>(...choices: T[]): T => choices[Math.floor(next() * choices.length)];
  return { chance: (part: number) => next() < part, of };
}

interface Generated {
  seed: number;
  asked: any[];
  events: any[];
  /** The rows of the answer, or null when none came. */
  answer: any[] | null;
}

function generate(seed: number): Generated {
  const { chance, of } = random(seed);
  const about = { version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z' };
  const asked = Array.from({ length: of(1, 2, 3, 5) }, (_, i) => ({
    source: of('winget', 'winget', 'chocolatey', 'flatpak'), ref: `Example.App${i}`, name: `App ${i}`,
    ...(chance(0.8) && { version: '1.0' }), ...(chance(0.9) && { available: '2.0' }), permission: of('needed', 'unknown', 'not_needed'), status: 'to_update', canRetry: false,
  })).map((app) => ({ ...app, ...(app.source === 'flatpak' && { newest: true }) }));
  const events: any[] = [];
  const rows = asked.map((app) => {
    const it = { id: app.ref, driver: app.source };
    const [status, reason] = chance(0.4) ? ['updated'] : chance(0.2) ? ['skipped', 'cancelled_by_user'] : chance(0.9) ? of(...TABLE) : of(...NEW_WORDS);
    const message = chance(0.4) ? `A sentence of the engine about ${app.name}.` : undefined;
    if (chance(0.1)) events.push({ ...about, event: 'waiting', for: of('package-managers', 'something_new') });
    if (chance(0.1)) events.push({ ...about, event: 'waiting', for: 'package-managers', since: '2031-05-04T13:00:00Z', items: [{ id: 'Example.Other', driver: 'winget' }] });
    if (chance(0.1)) events.push({ ...about, event: 'item', ...it, status: 'to_update', reason: null });
    if (status !== 'not_started') {
      if (app.permission !== 'not_needed') events.push({ ...about, event: 'waiting', for: 'permission', ask: 1, items: [it] });
      events.push({ ...about, event: 'item', ...it, status: 'updating', reason: null });
      if (chance(0.15)) events.push({ ...about, event: 'waiting', for: 'installer', since: '2031-05-04T13:00:00Z', items: [it] });
    }
    const rebootRequired = (status === 'updated' && chance(0.3)) || undefined;
    // An installer can report an error and do its work all the same. Only the engine can say that.
    const newVersionPresent = status === 'present' || (status !== 'updated' && chance(0.2)) || undefined;
    // One version can have two texts.
    const installedVersion = status === 'updated' || newVersionPresent ? of('2.0', '2.0', '2.0', undefined) : of(app.version, app.version && '1.0.0');
    events.push({ ...about, event: 'item', ...it, status, reason: reason ?? of(null, ''), message, rebootRequired, newVersionPresent });
    return { ...app, status, reason, message, canRetry: !newVersionPresent && chance(0.5), rebootRequired, newVersionPresent, installedVersion };
  });
  const answered = chance(0.6);
  if (answered) return { seed, asked, events, answer: chance(0.8) ? rows : rows.filter(() => chance(0.5)) };
  return { seed, asked, events: events.slice(0, of(0, 1, 2, 4, 7, events.length)), answer: null };
}

const RUNS = Array.from({ length: 3000 }, (_, seed) => generate(seed));

/** Checks a rule on each run, and that enough runs put it to the test. */
function always(holds: (run: Generated) => boolean, applies: (run: Generated) => boolean = () => true) {
  const some = RUNS.filter(applies);
  expect(some.length).toBeGreaterThan(50);
  expect(some.filter((run) => !holds(run)).slice(0, 3)).toEqual([]);
}

const start = ({ asked }: Generated): RunProgress => ({
  apps: parseInstallUpdates({ dryRun: true, permission: { asks: [] }, apps: asked }, true).apps, said: {},
});
/** Where the run is after each of its events. */
function walk(run: Generated): RunProgress[] {
  const steps = [start(run)];
  for (const event of run.events) steps.push(follow(last(steps)!, event as StreamingEvent));
  return steps;
}
const results = (run: Generated) =>
  resultsOf(last(walk(run))!, run.answer === null ? undefined : parseInstallUpdates({ dryRun: false, apps: run.answer }, false));
const ended = (results: RunApp[]) => ({ phase: 'ended' as const, chosen: [], results, alsoChanged: [] });

/** The rows of the screen: the group, the name and the line of each app. */
const shown = (run: Generated) => resultGroups(ended(results(run))).flatMap((group) => group.apps.map(({ app, note }) => ({ group: group.title, ref: app.ref, note, repeat: group.repeat !== undefined && mayRepeat(app as RunApp) })));
const heading = (run: Generated) => runHeading({ ...ended(results(run)), ...(run.answer === null && { problem: { message: 'The engine gave no answer.' } }) }, true);

const lastWord = (run: Generated, ref: string) => last(run.events.filter((event) => event.event === 'item' && event.id === ref && !['to_update', 'updating'].includes(event.status)));
const answerFor = (run: Generated, ref: string) => run.answer?.find((row) => row.ref === ref);
/** The last thing that the engine said about an app. */
const wordOn = (run: Generated, ref: string) => answerFor(run, ref) ?? lastWord(run, ref);
/** The new version is on the computer and works. */
const isThere = (row: any) => row?.status === 'updated' && !row.rebootRequired;
/** The engine called it neither updated nor up to date, and its new version was there. */
const thereAnyway = (run: Generated, ref: string) => wordOn(run, ref)?.newVersionPresent === true && wordOn(run, ref).status !== 'present';

describe('what the screen may say, for any run', () => {
  it('shows each app of the run once', () => {
    always((run) => JSON.stringify(shown(run).map((row) => row.ref).sort()) === JSON.stringify(run.asked.map((app) => app.ref).sort()));
  });

  it('says "updated" of an app when, and only when, its new version was there', () => {
    always((run) => shown(run).every((row) => (row.group === 'Updated') === isThere(wordOn(run, row.ref))));
    always((run) => {
      const there = run.asked.filter((app) => isThere(wordOn(run, app.ref))).length;
      const { title, sub } = heading(run);
      const said = /(\d+) apps? (?:was|were) updated/.exec(`${title}. ${sub ?? ''}`);
      return Number(said?.[1] ?? 0) === there;
    });
  });

  it('gives an app that needs a restart its own result, its own line and its own number', () => {
    const due = (run: Generated) => run.asked.map((app) => wordOn(run, app.ref)).filter((row) => row?.status === 'updated' && row.rebootRequired).length;
    always((run) => {
      const rows = shown(run).filter((row) => row.group === 'Needed a restart');
      const { title, sub } = heading(run);
      const said = /Restart the computer to finish (\d+)/.exec(`${title}. ${sub ?? ''}`);
      return rows.length === due(run) && Number(said?.[1] ?? 0) === due(run)
        && rows.every((row) => /^Updated( to .+)?\. The restart of the computer was still to come\.$/.test(row.note));
    }, (run) => due(run) > 0);
  });

  it('says of an app without any word that nobody knows it, and offers no repeat without an answer', () => {
    always((run) => shown(run).every((row) => {
      if (answerFor(run, row.ref)) return true;
      return (lastWord(run, row.ref) !== undefined || row.group === 'Not known') && !row.repeat;
    }), (run) => run.asked.some((app) => !answerFor(run, app.ref)));
  });

  it('asks the person to check an app only when its update failed and a new version was there', () => {
    always(
      (run) => shown(run).every((row) => (thereAnyway(run, row.ref) && wordOn(run, row.ref).status === 'failed') === /Check that the app works/.test(row.note)),
      (run) => run.asked.some((app) => thereAnyway(run, app.ref)),
    );
  });

  it('says of a new version that came some other way that it was there, and not how the update ended', () => {
    always(
      (run) => shown(run).every((row) => thereAnyway(run, row.ref) === / was there(\. Check that the app works\.)?$/.test(row.note) && (!thereAnyway(run, row.ref) || (row.group === 'Not known' && !row.repeat))),
      (run) => run.asked.some((app) => thereAnyway(run, app.ref)),
    );
  });

  it('calls an app "not known" only for a new version that was there, a lost answer or a word that is new', () => {
    const statuses = new Set(TABLE.map(([status]) => status));
    always((run) => shown(run).every((row) => (row.group === 'Not known') === (thereAnyway(run, row.ref) || !statuses.has(wordOn(run, row.ref)?.status))));
  });

  it('keeps a "no" when its answer gets lost', () => {
    always(
      (run) => shown(run).every((row) => (answerFor(run, row.ref) ?? lastWord(run, row.ref))?.reason !== 'cancelled_by_user' || thereAnyway(run, row.ref) || (row.group === 'Did not get your yes' && !/reason/.test(row.note))),
      (run) => run.asked.some((app) => !answerFor(run, app.ref) && lastWord(run, app.ref)?.reason === 'cancelled_by_user'),
    );
  });

  it('has its own words in the past for a reason that it knows, and the sentence of the engine for any other', () => {
    const known = new Set(TABLE.map(([, reason]) => reason).filter(Boolean));
    always((run) => shown(run).every((row) => {
      const word = answerFor(run, row.ref) ?? lastWord(run, row.ref);
      if (!word || thereAnyway(run, row.ref) || ['updated', 'present', 'not_started'].includes(word.status)) return !row.note.includes(NO_REASON);
      if (known.has(word.reason)) return !row.note.includes(NO_REASON) && !row.note.includes('A sentence of the engine');
      // A single sentence stands without its stop.
      return row.note === (word.message ?? NO_REASON).replace(/\.$/, '');
    }));
  });

  it('calls no app that is up to date a failure', () => {
    const current = (run: Generated) => run.asked.filter((app) => (answerFor(run, app.ref) ?? lastWord(run, app.ref))?.status === 'present').map((app) => app.ref);
    always((run) => shown(run).every((row) => (row.group === 'Up to date already') === current(run).includes(row.ref)), (run) => current(run).length > 0);
  });

  it('names during the run the app that the engine works on, and nothing that can be over already', () => {
    always((run) => walk(run).every((progress, i) => {
      const done = run.events.slice(0, i);
      const works = (ref: string) => done.some((event) => event.items?.[0]?.id === ref || (event.id === ref && event.status === 'updating')) && !done.some((event) => event.id === ref && !['to_update', 'updating'].includes(event.status));
      const { text, app: working } = runningLine(progress, true, NOW);
      const at = run.asked.filter((app) => app.ref === working?.ref);
      if (/needs? your|waits? for you/.test(text)) return false;
      if (/^Waiting for/.test(text)) return last(done)?.for === 'package-managers' && /another run/.test(text) === !last(done).items && (!last(done).items || text.includes('“Example.Other”, running since'));
      return at.length === 1 ? works(at[0].ref) : at.length === 0 && !run.asked.some((app) => works(app.ref));
    }));
  });

  it('counts down to 0, and then says that it finishes', () => {
    always((run) => {
      const steps = walk(run);
      return steps.every((progress, i) => i === 0 || leftIn(progress) <= leftIn(steps[i - 1])) && leftIn(last(steps)!) === 0
        && runningLine(last(steps)!, true, NOW).text === 'Finishing';
    }, (run) => run.answer !== null);
  });
});

describe('each word of the contract', () => {
  const row = (status: string, reason?: string, more = {}) => ({ source: 'winget', ref: 'Example.Paint', name: 'Paint', version: '1.0', available: '2.0', status, reason, canRetry: false, ...more });
  /** What the screen says of an app whose answer got lost, so that only its event is there. */
  const heard = (row: any) => {
    const asked = parseInstallUpdates({ dryRun: true, permission: { asks: [] }, apps: [{ ...row, status: 'to_update', reason: undefined }] }, true).apps;
    const event = { version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z', event: 'item', id: row.ref, driver: row.source, status: row.status, reason: row.reason ?? null, newVersionPresent: row.newVersionPresent };
    const [group] = resultGroups(ended(resultsOf(follow({ apps: asked, said: {} }, event as unknown as StreamingEvent))));
    return { group: group.title, repeat: group.repeat, note: group.apps[0].note };
  };
  const noted = (more: any, dryRun: boolean) => {
    const answer = parseInstallUpdates({ dryRun, permission: { asks: [] }, apps: [more] }, dryRun);
    if (dryRun) return { group: 'Stays as it is', note: planQuestion(answer, true).rows[0]?.says };
    const [group] = resultGroups(ended(answer.apps));
    return { group: group.title, repeat: group.repeat, note: group.apps[0].note };
  };
  const reasons = TABLE.filter(([, reason]) => reason);

  it('has words of its own, before the run and after it', () => {
    for (const dryRun of [true, false]) {
      // The title of the group says these two, and the line above the preview counts what is up to date.
      const notes = reasons.filter(([status, reason]) => !['cancelled_by_user', 'stopped'].includes(reason!) && !(dryRun && status === 'present')).map(([status, reason]) => noted(row(status, reason), dryRun).note);
      expect(new Set(notes).size).toBe(notes.length);
      expect(notes.filter((note) => !note || note.includes(NO_REASON))).toEqual([]);
    }
  });

  it.each(reasons)('%s, %s: the sentence of the engine stands before the run, and not in its record', (status, reason) => {
    const message = 'A sentence of the engine.';
    // The preview has a shorter sentence for an app that is open.
    if (['skipped', 'failed'].includes(status) && reason !== 'app_open') expect(noted(row(status, reason, { message }), true).note).toBe('A sentence of the engine');
    expect(noted(row(status, reason, { message }), false).note).not.toContain(message);
  });

  it.each(NEW_WORDS)('%s, %s: says only that nothing was updated and that there is no reason', (status, reason) => {
    expect(noted(row(status, reason), true)).toEqual({ group: 'Stays as it is', note: NO_REASON });
    expect(noted(row(status, reason), false)).toEqual({ group: 'Not updated', note: NO_REASON });
  });

  /** What the screen says for each pair, with "V" for the version that was there. The words of the engine alone decide it. */
  const says = (status: string, reason?: string): [group: string, repeat?: string] => {
    if (status === 'updated') return ['Updated'];
    if (status === 'present') return ['Up to date already'];
    if (status === 'not_started') return ['Not started', 'Update them now'];
    if (!['skipped', 'failed'].includes(status)) return ['Not known'];
    if (reason === 'cancelled_by_user') return ['Did not get your yes', 'Ask again'];
    return ['Not updated', ['reboot_required', 'update_by_hand'].includes(reason ?? '') ? undefined : 'Try again'];
  };
  const PAIRS: Array<[string, string?]> = [...TABLE, ...NEW_WORDS, ['put_in_line'], ['put_in_line', 'update_failed'], ['put_in_line', 'cancelled_by_user']];
  /** The same version in two texts, another version, and none. */
  const TEXTS = ['1.4', '1.4.0', '2.0', undefined];

  it.each(PAIRS)('%s, %s: no text of a version changes what the screen says', (status, reason) => {
    const [group, repeat] = says(status, reason);
    const notes = TEXTS.map((installedVersion) => {
      const said = noted(row(status, reason, { version: '1.4', installedVersion, canRetry: true }), false);
      expect([said.group, said.repeat]).toEqual([group, repeat]);
      return installedVersion ? said.note.replace(installedVersion, 'V') : undefined;
    }).filter((note) => note !== undefined);
    expect(new Set(notes).size).toBe(1);
    // Only the event is there: the same group, and never a button, because no answer allowed one.
    expect(heard(row(status, reason))).toMatchObject({ group, repeat: undefined });
    if (group === 'Not known') expect(notes[0]).toBe('It was not clear whether it was updated');
  });

  it.each(PAIRS.filter(([status]) => !['updated', 'present'].includes(status)))('%s, %s: a new version that is there all the same is "not known"', (status, reason) => {
    const there = { version: '1.4', newVersionPresent: true };
    const [start, more] = status === 'failed' ? ['Its update reported an error, and version', '. Check that the app works.'] : ['Version', ''];
    expect(noted(row(status, reason, { ...there, installedVersion: '2.0' }), false)).toEqual({ group: 'Not known', repeat: undefined, note: `${start} 2.0 was there${more}` });
    // The event has no version.
    const bare = `${start.replace(/version$/, 'a new version').replace(/^Version$/, 'A new version')} was there${more}`;
    expect(heard(row(status, reason, there))).toEqual({ group: 'Not known', repeat: undefined, note: bare });
  });

  it('calls an app that was up to date already just that, although its new version is there', () => {
    const was = row('present', 'already_current', { installedVersion: '2.0', newVersionPresent: true });
    expect(noted(was, false)).toEqual({ group: 'Up to date already', repeat: undefined, note: '2.0' });
    expect(heard(was)).toMatchObject({ group: 'Up to date already' });
  });

  it.each([
    ['installer_closed', 'Its installer was closed or stopped'],
    ['closed_or_not_allowed', 'Its installer was closed, or permission was not given'],
  ])('%s: never says that a yes was missing, because nobody knows it', (reason, words) => {
    for (const status of ['skipped', 'failed']) {
      const said = noted(row(status, reason, { canRetry: true, installedVersion: '1.0' }), false);
      expect(said).toEqual({ group: 'Not updated', repeat: 'Try again', note: `${words}. The app was still on version 1.0.` });
      expect(heard(row(status, reason))).toEqual({ group: 'Not updated', repeat: undefined, note: words });
    }
  });
});
