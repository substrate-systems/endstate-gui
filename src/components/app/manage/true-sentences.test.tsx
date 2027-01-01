/**
 * Walks through Manage and the start screen with a model computer, and holds every sentence on them to the table in
 * `src/test/true-sentences.ts`: a sentence that is not in the table, that is not true, or that is missing is a fault.
 *
 * The person leaves and comes back in each step, also in the middle of an update and of a repeat. Other programs
 * update apps at any time, also during an update and while its results are open.
 */

import { useState } from 'react';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers';
// The app loads this with its first command, and `settle` does not wait for a file. So it is here before the first walk.
import '@tauri-apps/api/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings } from '@/settings';
import { IntentLanding } from '@/components/app/intent/intent-landing';
import type { LastUpdateCheck } from '@/lib/last-update-check';
import { whileComputerChanges } from '@/lib/computer-state';
import { act, cleanup, fireEvent, renderWithProviders } from '@/test/test-utils';
import {
  answerOf, isAsked, isDue, isListed, isOffered, ownSave, putIntoSave, saveAll, settle as settleRow, waitsWith,
  type End, type ModelApp, type ModelRow, type World,
} from '@/test/model-computer';
import { HostOsContext } from '@/lib/host-os';
import { PLACES, SENTENCES, type Moment, type Place, type Said, type Sentence } from '@/test/true-sentences';
import { ManageScreen } from './manage-screen';

/**
 * What happens more often in a walk, so that a few walks reach the rare sentences too. `calm`: nearly everything is
 * as in the save. `kept`: the newest save has most of the changes. `auto`: "Keep it up to date" is on. `foreign`: the
 * save is from elsewhere, and few of its apps are here. `restarts` and `repeats`: every app can be updated, and most
 * updates need one. `rare`: a computer of the list below.
 */
const BIASES = ['auto', 'restarts', 'repeats', 'kept', 'none', 'calm', 'rare', 'auto', 'repeats', 'restarts', 'repeats', 'none', 'foreign', 'rare'] as const;
type Bias = (typeof BIASES)[number];
/** The first steps of such a walk. The others are any steps. */
const PLANS: Partial<Record<Bias, string[]>> = { restarts: ['all', 'elsewhere', 'all', 'elsewhere', 'all'], repeats: ['all', 'elsewhere', 'all', 'elsewhere', 'all'], rare: ['all', 'elsewhere'] };

const WALKS = Number(process.env.WALKS ?? 42);
const FIRST = Number(process.env.FIRST_WALK ?? 2000);

/** What the screens can say beside the table. None of it speaks of a save, a restart or a number. */
const OTHER = [
  /^(Checking for updates|Checking again|You can already click any app|You see your apps from .*|Looking for your apps|Still looking for your apps|Waiting|\d+ s|\d+ min \d+ s\. It goes on when you go back|Nothing on this computer changes|Looking at this computer|Finding your apps|Your apps|Your apps are here|No updates found so far)$/,
  /^(Show all|See them|Save them|Save them all|Keep them all|Check again|Pick several|Pick all|Cancel|Done|Back to your apps|Only the other one|Update the other app|Stop|Stop after this app|Show \d more for you|Update|Try (again|both again|all \d+ again|\d+ apps? again)|Ask again|Update them now)$/,
  /^(Click an app to see why|Click the apps to update|Pick some apps|They come straight from their makers|It comes straight from its maker)$/,
  /^(You asked to keep it that way|You left it out|You update this app by hand|Not on this computer|Winget|Its own installer|Checking|From its maker|you update by hand|Endstate looks at this app again)$/i,
  /^(Endstate couldn't read the new version|Not checked|Not checked: .*|Updates were not checked(: .*)?|Not checked for updates(: .*)?|Winget did not answer in two minutes)$/i,
  // The marks of an update. `markOf` holds them to what became of the app.
  /^(waits|updating|done|not updated|no result yet|needed a restart|up to date already|not started|not known|can ask for your yes|does not ask|stays as it is)$/i,
  /^(App \w is open|Close it, then try again|Endstate cannot tell whether App \w is open|Save your work and close it first|App \w waits for a restart|Choose Restart in Windows; switching off and on is not enough|\d\.\d to \d\.\d|\d\.\d|It is open|Close it, or it stays as it is)$/,
  /^(You can keep using your computer|Stops after this app|Stops before the next app|Finishing|Getting ready|Getting the next app ready|Updating|Windows may ask for your yes|The update goes on)$/,
  /^(The update did not work|The update ended without an error, and there was no new version|The update ended without an error, but Endstate could not tell which version was there afterwards|It had another version than at the last look|Look again first|It was not found on this computer|The engine gave no answer\.?|The engine cannot start)$/,
  /^(Endstate|What would you like to do\?|Checked at \d\d:\d\d( on .*)?)$/,
];

type Random = ReturnType<typeof random>;
function random(seed: number) {
  let state = Math.imul(seed + 1, 0x9e3779b1);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const of = <T,>(...choices: T[]): T => choices[Math.floor(next() * choices.length)];
  return { chance: (part: number) => next() < part, of };
}

/** Computers that chance makes too seldom. */
const RARE: World[] = [
  // No look can compare the only app with the save: the person left it out, and it is away until the restart.
  { apps: [{ ref: 'Example.A', name: 'App A', here: false, version: '1.0', newest: '2.0', leftOut: true, waits: true }], save: 'compared', keeps: false, source: 'answers', looking: false },
  // Nothing is here.
  { apps: [{ ref: 'Example.A', name: 'App A', here: false, version: '1.0', newest: '1.0' }], save: 'none', keeps: false, source: 'answers', looking: false },
  // The save of another computer has only an app that is not here.
  { apps: [{ ref: 'Example.A', name: 'App A', here: false, version: '1.0', newest: '1.0', base: '1.0', saved: '1.0' }], save: 'other_computer', keeps: false, source: 'answers', looking: false },
];

function worldOf({ chance, of }: Random, bias: Bias): World {
  const save = bias === 'kept' || bias === 'auto' || bias === 'restarts' ? 'compared' : bias === 'repeats' ? of<World['save']>('compared', 'compared', 'compared', 'older', 'none') : bias === 'foreign' ? of<World['save']>('other_computer', 'other_computer', 'older') : of<World['save']>('none', 'none', 'compared', 'compared', 'older', 'other_computer');
  const keeps = (save === 'compared' || save === 'none') && (bias === 'kept' || bias === 'auto' || chance(0.5));
  const auto = keeps && (bias === 'auto' || chance(0.3)) ? (chance(0.85) ? 'on' : 'fails') : undefined;
  const calm = bias === 'calm';
  const updates = bias === 'restarts' || bias === 'repeats';
  const apps = Array.from({ length: updates ? of(2, 3) : of(1, 2, 3, 3, 4, 5) }, (_, i): ModelApp => {
    const app: ModelApp = { ref: `Example.${'ABCDE'[i]}`, name: `App ${'ABCDE'[i]}`, here: updates || chance({ kept: 0.85, foreign: 0.6 }[bias as 'kept'] ?? 0.94), version: '1.0', newest: updates || chance(calm ? 0.2 : 0.8) ? '2.0' : '1.0' };
    if (!updates && chance(0.07)) return { ...app, here: true, manual: true, ...(save !== 'none' && { base: '1.0', saved: '1.0', settings: i % 2 === 0 }) };
    if (chance(0.12)) app.second = '0.9';
    if (chance(updates ? 0.2 : calm ? 0.02 : 0.08)) app.waits = true;
    if (updates) app.unreadable = false;
    else if (chance(0.12)) app.unreadable = true;
    else if (chance(calm ? 0.5 : 0.1)) app.held = true;
    if (save === 'none') return app;
    if (app.here && save === 'compared' && chance(0.1)) return { ...app, leftOut: true };
    app.base = !app.here || chance(calm ? 0.95 : bias === 'kept' ? 0.4 : updates ? 0.6 : 0.65) ? '1.0' : of('0.5', '1.5', undefined, undefined);
    if (auto && !app.held && chance(app.base === undefined ? 0.7 : 0.2)) app.asks = app.base === undefined ? of('undone', 'may_be_left_out') : 'undone';
    app.saved = keeps && app.base !== app.version && app.here ? (bias === 'kept' && chance(0.85) ? app.version : of(app.version, app.base, app.base ?? '0.8')) : app.base;
    return app;
  });
  const cutOff = chance(0.15) ? { app: of(...apps), since: '2031-05-04T08:00:00Z' } : undefined;
  return { apps, save, keeps, auto, cutOff, noStartTime: chance(0.25), newEntries: auto && chance(0.4) ? of(1, 2) : undefined, source: updates || chance(0.9) ? 'answers' : of('fails', 'no_answer'), looking: false };
}

interface Call {
  command: string;
  sent?: Array<{ ref: string }>;
  send: (event: object) => void;
  /** An answer, a refusal, or nothing from an engine that ended too early. */
  end: (envelope: object | null) => Promise<void>;
  over?: boolean;
}

const globals = window as unknown as Record<string, any>;
const turn = () => new Promise<void>((resolve) => { setImmediate(resolve); });
/** Lets every command end that the model answers. */
const settle = () => act(async () => { for (let i = 0; i < 7; i++) await turn(); });

const clock = Date.now;
/** For how long the person was away, in all. */
let away = 0;

const said = new Set<Sentence>();
const faults: string[] = [];

interface Kind {
  end: End;
  status: string;
  sees?: 'old' | 'new';
  more?: { reason: string; canRetry?: boolean; newVersionPresent?: boolean };
}

const PRESENT: Kind = { end: 'present', status: 'present', more: { reason: 'already_current', newVersionPresent: true } };
const UPDATED: Kind = { end: 'updated', status: 'updated' };
const RESTART: Kind = { end: 'restart', status: 'updated', sees: 'old' };
const REFUSED: Kind = { end: 'refused', status: 'skipped', more: { reason: 'cancelled_by_user', canRetry: true } };
const CLOSED: Kind = { end: 'closed', status: 'skipped', more: { reason: 'installer_closed', canRetry: true } };
const CLOSED_OR_NOT_ALLOWED: Kind = { end: 'closed', status: 'skipped', more: { reason: 'closed_or_not_allowed', canRetry: true } };
const FAILED: Kind = { end: 'failed', status: 'failed', more: { reason: 'update_failed', canRetry: true } };
/** A new version is there, after an error and after a closed installer. */
const THERE: Kind = { end: 'there', status: 'failed', more: { reason: 'update_failed', newVersionPresent: true } };
const THERE_AFTER_CLOSED: Kind = { end: 'there', status: 'skipped', more: { reason: 'installer_closed', newVersionPresent: true } };
const LATER_WORD: Kind = { end: 'unclear', status: 'put_in_line' };

/** One run of a script. Without a word about it, each app is updated, and its save is good. */
interface PlayedRun {
  /** What the preview says of each app. */
  plan?: Array<ModelRow['plan']>;
  /** What becomes of each app that is updated. */
  ends?: Kind[];
  /** How many windows ask for a permission, and whether that is certain. */
  asks?: boolean[];
  /** The engine says no before it begins. */
  refuses?: boolean;
  /** Something happens between the preview and the first app. */
  first?: (world: World) => void;
  /** The person presses Stop at the first app. */
  stops?: boolean;
  /** The person goes to the start screen during the first app, and comes back. */
  leaves?: boolean;
  /** The engine goes away after its last event. */
  lost?: boolean;
  save?: string;
  whyNotSaved?: string;
  /** Another program changes this computer before the next press. */
  meanwhile?: (world: World) => void;
  /** The person repeats what can be repeated. The next run of the script is that repeat. */
  again?: boolean;
}

/** A walk without chance. It looks at every part of each screen. */
interface Play {
  world: Partial<World> & Pick<World, 'apps'>;
  /** What the person does: updates all apps or one of them, goes away and comes back, or looks again after a change. */
  steps?: Array<'all' | 'some' | 'away' | 'slow' | ((world: World) => void)>;
  runs?: PlayedRun[];
  /** The app runs on Linux and not on Windows. */
  linux?: boolean;
}

/** The start screen and Manage, connected as in the app. */
function Screens({ open, save, saveMark, linux }: { open: boolean; save: string; saveMark: string; linux?: boolean }) {
  const [check, setCheck] = useState<LastUpdateCheck | null>(null);
  const [running, setRunning] = useState(0);
  const [restarts, setRestarts] = useState<string | null>(null);
  const nothing = () => {};
  return (
    <HostOsContext.Provider value={linux ? 'linux' : null}>
      {!open && <IntentLanding onSelectSave={nothing} onSelectSetup={nothing} onSelectManage={nothing} canManage lastUpdateCheck={check} updatingApps={running} restartLine={restarts} />}
      <div hidden={!open}>
        <ManageScreen
          settings={{} as AppSettings} open={open} atStart={!open} canLookForUpdates canUpdate keepsSaves={globals.__MODEL_KEEPS__} save={save} saveMark={saveMark} dailyCheck={null} saveSwitch={null}
          onChecked={setCheck} onRunning={setRunning} onRestarts={setRestarts} history={false} onHistory={nothing} onSave={nothing} onBack={nothing}
        />
      </div>
    </HostOsContext.Provider>
  );
}

const DAY = String.raw`(?:your last save|\d{1,2} \w{3,9}(?: \d{4})?|\d\d:\d\d today)`;
const escaped = (text: string) => text.replace(/[.*+?^$()[\]\\]/g, '\\$&');

/** Reads a sentence with its template: the numbers and versions, or null when it is another sentence. */
function read({ says }: Sentence, text: string, anyCase: boolean): Said | null {
  const names: string[] = [];
  const words: Array<[string, string]> = [];
  const pattern = says.split(/(\{[^}]*\})/).map((part) => {
    if (!part.startsWith('{')) return escaped(part);
    const name = part.slice(1, -1);
    if (name === 'day') return DAY;
    if (name === 'text') {
      names.push(name);
      return '(.+)';
    }
    if (name.includes('|')) {
      const [one, more] = name.split('|');
      names.push(`word${words.length}`);
      words.push([one, more]);
      return `(${escaped(one)}|${escaped(more)})`;
    }
    names.push(name);
    return name === 'n' || name === 'm' ? '(\\d+)' : '(\\d\\.\\d)';
  }).join('');
  const found = new RegExp(`^${pattern}$`, anyCase ? 'i' : '').exec(text);
  if (!found) return null;
  const got = Object.fromEntries(names.map((name, i) => [name, found[i + 1]]));
  // Without a number, the words themselves say whether they are about one or more.
  const n = names.includes('n') ? Number(got.n) : got.word0 === words[0]?.[0] ? 1 : 2;
  if (!words.every(([one, more], i) => got[`word${i}`] === (n === 1 ? one : more))) return null;
  return { n, m: Number(got.m), version: got.version, other: got.other, text: got.text };
}

const split = (text: string) => text.split(/\.\s+|\.$/).map((part) => part.trim()).filter(Boolean);

async function walk(seed: number, play?: Play) {
  const { chance, of }: Random = play ? { chance: () => false, of: (...choices) => choices[0] } : random(seed);
  const bias: Bias = play ? 'calm' : BIASES[seed % BIASES.length];
  const updates = bias === 'restarts' || bias === 'repeats';
  const world: World = play ? { save: 'compared', keeps: true, source: 'answers', looking: false, ...structuredClone(play.world) } : bias === 'rare' ? structuredClone(RARE[Math.floor((seed * 2) / BIASES.length) % RARE.length]) : worldOf({ chance, of }, bias);
  const calls: Call[] = [];
  const log: string[] = [];
  let holdUpdates = false;
  /** The scans that wait, while a look behind the results is held back. */
  let heldScans: Array<() => void> | null = null;
  let looks = 0;
  let open = true;
  /** The run of the script that comes next, or goes on now. */
  const runs = [...play?.runs ?? []];
  let played: PlayedRun = {};
  let mark = 0;

  globals.__MODEL_KEEPS__ = world.keeps;
  // The app keeps which line the person hid.
  localStorage.clear();
  globals.__ENDSTATE_E2E_FILES__ = {};
  globals.__ENDSTATE_MOCK_ENGINE__ = {
    runEndstateStreaming: (_settings: unknown, command: string, args: string[], _onOutput: unknown, options: any) => new Promise((resolve) => {
      const from = args.indexOf('--from');
      const name = args.includes('--dry-run') ? `${command} --dry-run` : command === 'saves' ? `saves ${args[0]}` : command;
      const finish = (envelope: object | null) => { call.over = true; resolve({ envelope: envelope && { command, ...envelope }, exitCode: envelope ? 0 : 1 }); };
      const call: Call = {
        command: name,
        sent: from >= 0 ? JSON.parse(globals.__ENDSTATE_E2E_FILES__[args[from + 1]]).updates : undefined,
        send: (event) => options.onNdjsonEvent({ version: 1, runId: 'example', timestamp: '2031-05-04T09:00:00Z', ...event }),
        end: (envelope) => act(async () => { finish(envelope); await turn(); }),
      };
      calls.push(call);
      const answer = async () => {
        await turn();
        if (name === 'updates' && holdUpdates) return;
        if (name === 'scan' && heldScans) await new Promise<void>((release) => { heldScans!.push(release); });
        const data = answerOf(world, name, args, call.sent);
        if (data === undefined) return;
        if (name === 'updates') looks++;
        finish(data && ('error' in data ? { success: false, error: data.error } : { success: true, data }));
      };
      void answer();
    }),
    runEndstateOnce: async (_settings: unknown, command: string, args: string[]) => ({
      success: true, stdout: '', stderr: '', exitCode: 0,
      envelope: { schemaVersion: '1.0', cliVersion: '0.0.0', command, runId: 'example', timestampUtc: '2031-05-04T09:00:00Z', success: true, error: null, data: answerOf(world, `${command} ${args[0]}`, args, undefined) },
    }),
  };

  const props = () => ({ open, save: world.save === 'none' ? '' : 'C:/Example/save.zip', saveMark: String(mark) });
  const { rerender } = renderWithProviders(<Screens {...props()} linux={play?.linux} />);

  const all = (selector: string, root: ParentNode = document) => Array.from(root.querySelectorAll<HTMLElement>(selector));
  const manage = () => document.querySelector<HTMLElement>('[data-testid=manage-screen]')!;
  const button = (name: string | RegExp) => all('button', manage()).find((one) => !one.dataset.app && (typeof name === 'string' ? one.textContent === name : name.test(one.textContent!)));
  const press = async (name: string | RegExp) => {
    const found = button(name);
    if (!found) return fault(`no button ${name}`);
    log.push(`press "${found.textContent}"`);
    fireEvent.click(found);
    await settle();
  };
  const fault = (what: string) => { if (faults.length < 40) faults.push(`${play ? 'script' : 'walk'} ${seed}: ${what}\n    after ${log.slice(-Number(process.env.STEPS ?? 9)).join(', ')}${process.env.STEPS ? JSON.stringify(world) : ''}`); };
  /** The rows below the apps, also those that open with a press. */
  const rowsBelow = async () => {
    const read = (root: ParentNode) => all('li[data-row]', root).map((row) => row.children[1]).map((row) => ({ name: row.firstChild!.textContent!, says: row.querySelector('span')!.textContent! }));
    const rows = read(manage());
    const more = button(/^Show \d more for you$/);
    if (!more) return rows;
    fireEvent.click(more);
    await settle();
    const card = document.querySelector<HTMLElement>('[role=dialog]')!;
    rows.push(...read(card));
    fireEvent.keyDown(card, { key: 'Escape' });
    await settle();
    return rows;
  };
  const lastCall = (name: string): Call => calls.filter(({ command }) => command === name).slice(-1)[0];
  const appOf = (key: string): ModelApp => world.apps.find((app) => key.includes(`"${app.ref}"`))!;

  /** Holds these texts to the table. `whole` is false for a part of a place, so nothing can be missing in it. */
  function judge(place: Place, texts: Array<string | null | undefined>, more: Omit<Moment, 'world'> = {}, whole = true) {
    const moment: Moment = { world, ...more };
    const anyCase = place === 'app' || place === 'card';
    const here = SENTENCES.filter(({ where }) => where.includes(place));
    const found = new Set<Sentence>();
    const about = more.app ? ` of ${more.app.name}` : '';
    for (const text of texts.flatMap((text) => (text ? (place === 'app' ? text.split(', ') : split(text).flatMap((part) => part.split(place === 'card' ? /$^/ : /, (?=because |once for )/))) : []))) {
      const matches = here.flatMap((sentence) => { const got = read(sentence, text, anyCase); return got ? [{ sentence, got }] : []; });
      if (matches.length === 0 && OTHER.some((other) => other.test(text))) continue;
      if (matches.length !== 1) fault(`${place}${about}: "${text}" is ${matches.length ? 'twice' : 'not'} in the table`);
      for (const { sentence, got } of matches) {
        found.add(sentence);
        said.add(sentence);
        if (!sentence.holds(moment, got)) fault(`${place}${about}: "${text}" is not true`);
      }
    }
    if (whole) for (const sentence of here) if (sentence.must?.(moment) && !found.has(sentence)) fault(`${place}${about}: "${sentence.says}" is missing. It says "${texts.filter(Boolean).join(' / ')}"`);
  }

  const heading = () => { const title = document.querySelector('#nothing') ?? manage().querySelector('h1')!; return [title.textContent, ...all(':scope > span', title.nextElementSibling ?? title).map((one) => one.textContent)]; };
  const buttons = () => all('button', manage().querySelector('[data-testid=manage-actions], [data-testid=step-buttons]') ?? document.createElement('p')).map((one) => one.textContent);

  function judgeDoor() {
    const door = document.querySelector<HTMLElement>('[data-testid=intent-manage]')!;
    judge('door', ['#door-manage-more', '#door-manage-spoken'].map((part) => door.querySelector(part)?.textContent)
      .map((text) => text ?? undefined));
  }

  function judgeGroups(place: 'group' | 'results_group', region: ParentNode, nameOf: (section: HTMLElement) => ModelApp[]) {
    const names: string[] = [];
    for (const section of all('section', region)) {
      const under = [...new Set(nameOf(section))];
      judge(place, [section.querySelector('h2')!.textContent], { under });
      names.push(...under.map((app) => app.name));
    }
    return names.sort();
  }

  const tiles = () => all('[data-app]', manage());
  const keyOf = (tile: HTMLElement) => tile.dataset.app!;

  function judgeTiles() {
    for (const tile of tiles()) {
      const app = appOf(keyOf(tile));
      const label = tile.getAttribute('aria-label')!;
      if (!label.startsWith(app.name)) fault(`the mark of ${app.name} says "${label}"`);
      // With two rows, one of them can be the one that changed.
      judge('app', [label.slice(app.name.length + 2)], { app });
      // The line below the name, which only the list has.
      if (tile.children.length > 2) judge('app', [tile.lastElementChild!.textContent], { app }, false);
    }
  }

  /** The groups of the list, with their numbers. */
  const judgeApps = () => judgeGroups('group', manage(), (section) => tiles().filter((tile) => section.contains(tile)).map((tile) => appOf(keyOf(tile))));

  async function judgeCard(tile: HTMLElement) {
    const app = appOf(keyOf(tile));
    fireEvent.click(tile);
    await settle();
    const card = document.querySelector<HTMLElement>('[role=dialog]');
    if (!card) return fault(`no card for ${app.name}`);
    const facts = all('dt', card).map((name) => [name.textContent, name.nextElementSibling!.textContent] as const);
    const about = card.querySelector('[data-testid=card-updates]');
    const changed = document.getElementById(card.getAttribute('aria-describedby') ?? '');
    judge('card', [card.querySelector('h2 + p')?.textContent, about?.textContent, changed?.textContent, ...facts.map(([, text]) => text), all('div > h3 + * > span > span', card)[1]?.textContent], { app });
    const mayUpdate = all('button', card).some((one) => one.textContent ?.startsWith('Update it'));
    if (mayUpdate !== isOffered(world, app)) fault(`the card of ${app.name} ${mayUpdate ? 'offers' : 'does not offer'} the update`);
    fireEvent.keyDown(card, { key: 'Escape' });
    await settle();
  }

  /** The look without a run: the title, the numbers, the marks and the cards. */
  async function judgeLook() {
    const numbers = () => all('[aria-label="How many"] button', manage());
    // With the source silent, the title says something else first.
    judge('heading', heading(), { chosen: world.looking ? 'group' : undefined });
    // The engine saves after it looked for updates.
    judge('notice', [manage().querySelector('[data-testid=manage-not-looked-at]')?.textContent]);
    if (!world.looking) judge('foot', buttons());
    judge('numbers', numbers().map((one) => one.textContent));
    judgeTiles();
    const listed = world.apps.filter((app) => isListed(world, app)).map((app) => app.name);
    const shown = [...new Set(tiles().map((tile) => appOf(keyOf(tile)).name))];
    if (JSON.stringify([...shown].sort()) !== JSON.stringify(listed)) fault(`the screen shows ${shown.join(', ')} and not ${listed.join(', ')}`);
    const cards = tiles();
    for (const tile of play ? cards : cards.length > 0 ? [of(...cards)] : []) await judgeCard(tile);
    if (world.looking) return;

    if (world.cutOff && !world.cutOff.hidden && (play || chance(0.3))) {
      await press('Hide');
      world.cutOff.hidden = true;
      judge('heading', heading());
      if (button('Hide')) fault('the line about the update that was cut off is still there');
    }

    const chosen = numbers().map((one) => one.textContent!);
    for (const name of play ? chosen : chosen.length > 0 && chance(updates ? 0.1 : 0.5) ? [of(...chosen)] : []) {
      await press(name);
      judge('heading', heading(), { chosen: 'group' });
      // The apps that a person updates by hand open the list by themselves.
      const isList = numbers().length === 0;
      if (isList || play || chance(0.5)) {
        if (!isList) await press('List');
        judgeApps();
        await press('Icons');
      }
      await press(name);
    }
    if (tiles().length > 0 && (play || chance(bias === 'restarts' ? 0.8 : 0.4))) {
      await press('List');
      judgeTiles();
      const chips = all('[aria-label="Show"] button', manage()).map((one) => one.textContent!);
      for (const chip of play ? chips : [of('All', 'Changed', of(...chips))]) {
        if (chip !== 'All') await press(chip);
        judge('heading', heading(), { chosen: chip === 'All' ? undefined : 'group', list: true });
        const names = judgeApps();
        if (chip === 'All' && JSON.stringify([...new Set(names)]) !== JSON.stringify(listed)) fault(`the list has ${names.join(', ')}`);
        if (chip !== 'All') await press('All');
      }
      await press('Icons');
    }
    const search = manage().querySelector<HTMLInputElement>('[role=searchbox]');
    if (search && (play || chance(0.2))) {
      fireEvent.change(search, { target: { value: 'app' } });
      await settle();
      judge('heading', heading(), { chosen: 'search', under: world.apps.filter((app) => isListed(world, app)) });
      fireEvent.change(search, { target: { value: '' } });
      await settle();
    }
  }

  const numbersOfRun = () => all('[aria-label="How many"] > *', manage()).map((one) => one.textContent);
  const markOf = (end: End) => ({ updated: 'done', restart: 'needed a restart', refused: 'not updated', failed: 'not updated', closed: 'not updated', unclear: 'not known', there: 'not known', not_started: 'not started', present: 'up to date already' })[end];

  async function judgeRun() {
    const run = world.run!;
    if (run.stage === 'running') {
      judge('run', heading());
      if (play || chance(0.15)) {
        await press('List');
        judgeApps();
        await press('Icons');
      }
      for (const tile of tiles()) judge('app', [tile.getAttribute('aria-label')!.slice(7)], { app: appOf(keyOf(tile)) }, false);
      judge('run_numbers', numbersOfRun());
      judge('run', all('p, span', manage().querySelector('[data-testid=manage-run-line]')!).filter((one) => one.children.length === 0 && !/^A(pp \w|[A-F])$/.test(one.textContent!)).map((one) => one.textContent), {}, false);
      return;
    }
    const byName = (name: string) => world.apps.find((app) => app.name === name)!;
    if (run.stage === 'preview') {
      judge('preview', [...heading(), ...buttons()]);
      judge('run_numbers', numbersOfRun());
      const rows = await rowsBelow();
      for (const { says } of rows) judge('preview', [says], {}, false);
      const word = run.rows.filter(({ plan }) => plan === 'skipped').map(({ app }) => app.name);
      if (!word.every((name) => rows.some((row) => row.name === name))) fault(`only ${rows.map(({ name }) => name).join(', ')} have a row, and ${word.join(', ')} stay as they are`);
      return;
    }
    judge('results', [...heading(), ...buttons()]);
    if (run.stage === 'nothing') return;
    judge('run_numbers', numbersOfRun());
    for (const { app, end } of run.rows) for (const tile of tiles().filter((tile) => appOf(keyOf(tile)) === app)) {
      const mark = tile.getAttribute('aria-label')!.slice(app.name.length + 2);
      if (mark !== markOf(end!)) fault(`the mark of ${app.name} says "${mark}" after ${end}`);
    }
    for (const { name, says } of await rowsBelow()) judge('result', [says], { app: byName(name) });
    await press('List');
    const region = manage().querySelector('[aria-label="Results"]');
    if (!region) return fault('the list of the run is not there');
    const closed = all('button[aria-expanded=false]', region)[0];
    if (closed) {
      fireEvent.click(closed);
      await settle();
    }
    const names = judgeGroups('results_group', region, (section) => all('li', section).map((line) => byName(line.querySelector('p')!.textContent!)));
    const expected = [...run.rows, ...run.also ?? []].map(({ app }) => app.name).sort();
    if (JSON.stringify(names) !== JSON.stringify(expected)) fault(`the list has ${names.join(', ')} and not ${expected.join(', ')}`);
    for (const section of all('section', region)) for (const line of all('li', section)) {
      const [name, note] = all('p', line).map((one) => one.textContent!);
      judge('result', [note], { app: byName(name) }, !/^Also saved/.test(section.getAttribute('aria-label')!));
    }
    await press('Icons');
  }

  let seen = 0;
  /** What the app knows after a look ended. */
  function afterLook() {
    if (looks === seen || !open) return;
    seen = looks;
    const waiting = world.apps.filter((app) => app.waits).length;
    world.door = { restarts: waiting, unsure: !!world.noStartTime };
    if (world.source === 'answers') world.counted = world.apps.filter((app) => isOffered(world, app)).length;
  }
  async function judgeNow() {
    await settle();
    afterLook();
    if (!open) return judgeDoor();
    if (world.run) return judgeRun();
    return judgeLook();
  }

  async function leave() {
    log.push('leave');
    // The person stays away for so long that the last look says nothing of now.
    away += 5 * 60_000;
    open = false;
    if (world.run && world.run.stage !== 'running') world.run = undefined;
    rerender(<Screens {...props()} linux={play?.linux} />);
    await judgeNow();
  }
  async function comeBack() {
    log.push('come back');
    open = true;
    rerender(<Screens {...props()} linux={play?.linux} />);
    await judgeNow();
  }

  /** Something that Endstate did not do. The next look sees it. */
  function elsewhere() {
    if (updates && !world.run && chance(0.6)) {
      log.push('elsewhere: a newer version of each app');
      for (const app of world.apps) app.newest = app.newest === '3.0' ? '4.0' : '3.0';
      return;
    }
    const app = of(...world.apps);
    const what = app.waits && bias === 'rare' ? 'here' : of('updated', 'newer', 'newer', world.run ? 'updated' : 'here', 'source', 'waits', 'unreadable');
    log.push(`elsewhere: ${what} ${app.name}`);
    // During a run, a program can also bring a version that nobody offered here yet.
    if (what === 'updated' && !app.manual && app.here) app.version = app.newest = world.run && chance(0.5) ? '4.0' : app.newest;
    if (what === 'newer' && !app.manual) app.newest = app.newest === '3.0' ? '4.0' : '3.0';
    if (what === 'here' && !app.manual) app.here = !app.here;
    if (what === 'source') world.source = world.source === 'answers' ? of('fails', 'no_answer') : 'answers';
    // Another run of Endstate updated it, or the scheduled one.
    if (what === 'waits' && !app.manual && app.here) app.waits = true;
    if (what === 'unreadable' && !app.manual && !app.held) app.unreadable = !app.unreadable;
  }

  /** Leaves or comes back, in the middle of whatever goes on. */
  const maybeMove = async () => {
    if (chance(0.15)) elsewhere();
    if (chance(0.3)) await (open ? leave() : comeBack());
  };

  /** The engine updates these apps. `before` are the results that stay for all other apps. */
  async function drive(now: ModelRow[], before: ModelRow[]) {
    const run = world.run!;
    if (before.length > 0) played = runs.shift() ?? {};
    Object.assign(run, { stage: 'running', now, stopped: false });
    world.counted = undefined;
    world.door = undefined;
    const call = lastCall('install-updates');
    if (JSON.stringify(call.sent!.map(({ ref }) => ref).sort()) !== JSON.stringify(now.map(({ app }) => app.ref).sort())) fault(`the engine got ${JSON.stringify(call.sent)}`);
    await judgeNow();
    await maybeMove();

    const finish = async (rows: ModelRow[], envelope: object | null) => {
      // The record of the run before keeps an app that this one did not have.
      const done = new Map([...before, ...rows].map((row) => [row.app, row]));
      Object.assign(run, { stage: rows.length || before.length ? 'results' : 'nothing', rows: [...done.values()], now: [] });
      world.noYes = run.rows.filter(({ end, canRetry }) => end === 'refused' && canRetry).map(({ app }) => app);
      // What the results say must be true before the look behind them, which can correct them.
      if (open && chance(0.75)) heldScans = [];
      await call.end(envelope);
      log.push(open ? 'the run ends' : 'the run ends without the person');
      if (heldScans) {
        await settle();
        log.push('the look behind it waits');
        await judgeNow();
        const waiting = heldScans;
        heldScans = null;
        waiting.forEach((release) => release());
        await settle();
        log.push('the look answers');
      }
      await judgeNow();
      if (!open) await comeBack();
    };

    played.first?.(world);
    if (played.refuses || chance(0.06)) {
      log.push('the engine says no');
      return finish([], { success: false, error: { code: 'INTERNAL_ERROR', message: 'The engine cannot start.' } });
    }

    const kinds: Kind[] = [
      UPDATED, UPDATED, UPDATED, UPDATED, RESTART, { ...RESTART, sees: 'new' }, REFUSED, REFUSED, CLOSED, CLOSED_OR_NOT_ALLOWED,
      FAILED, { end: 'failed', status: 'failed', more: { reason: 'version_unchanged', canRetry: true } }, THERE, THERE_AFTER_CLOSED,
      { end: 'there', status: 'failed', more: { reason: of('installer_busy', 'version_unchanged', 'a_later_word'), newVersionPresent: true } }, { end: 'there', status: 'put_in_line', more: { reason: 'a_later_word', newVersionPresent: true } },
      PRESENT, PRESENT, LATER_WORD,
    ];
    const answers: Array<Record<string, unknown> & { row: ModelRow }> = [];
    let lost = false;
    const event = async (row: ModelRow, status: string, more = {}) => { act(() => call.send({ event: 'item', id: row.app.ref, driver: 'winget', status, reason: null, ...more })); await settle(); };
    for (const [i, row] of now.entries()) {
      const { app } = row;
      const { version: was, available } = call.sent!.find(({ ref }) => ref === app.ref)! as { ref: string; version: string; available: string };
      const about = { source: 'winget', ref: app.ref, name: app.name, version: was, available };
      row.before = app.version;
      if (run.stopped || lost) {
        // Nobody told the app that an engine that went away did not begin with this one.
        row.end = lost ? 'unclear' : 'not_started';
        row.canRetry = !lost;
        answers.push({ row, ...about, status: 'not_started', reason: 'stopped', canRetry: true });
        continue;
      }
      row.event = 'updating';
      world.cutOff = undefined;
      await event(row, 'updating');
      await judgeNow();
      await maybeMove();
      if (played.leaves && i === 0) {
        await leave();
        await comeBack();
      }
      if (open && (play ? played.stops && i === 0 : chance(0.2)) && button('Stop after this app')) { await press('Stop after this app'); run.stopped = true; }
      const wanted = { restarts: of('restart', 'restart', 'restart', 'updated'), rare: 'restart', repeats: of('updated', 'updated', 'updated', 'refused', 'refused', 'restart', 'unclear', 'closed', 'there') }[bias as 'rare'];
      // Another program can have been here since the look.
      const kind: Kind = isDue(world, app) ? { end: 'failed', status: 'failed', more: { reason: 'reboot_required', canRetry: true } } : app.version === available ? PRESENT
        : app.version !== was ? { end: 'failed', status: 'skipped', more: { reason: 'version_changed' } }
          : play ? played.ends?.[i] ?? UPDATED : of(...kinds.filter(({ end }) => end === wanted || !wanted || (bias !== 'rare' && chance(0.4))));
      lost = chance(answers.length > 0 && bias !== 'repeats' ? 0.25 : 0.05);
      settleRow({ row, version: available, end: kind.end, sees: kind.sees });
      if (kind.end === 'present') app.version = available;
      // The engine looks once, right after its work on the app.
      row.seen = app.version;
      row.end = kind.end;
      row.why = kind.more?.reason;
      row.failed = kind.status === 'failed';
      row.mustRestart = kind.more?.reason === 'reboot_required';
      // The restart ends Endstate too, so a repeat before it is of no use.
      row.canRetry = !!kind.more?.canRetry && !row.mustRestart;
      if (lost) {
        row.end = 'unclear';
        row.canRetry = row.mustRestart = false;
        // The computer switched off, or only the engine went away.
        if (chance(0.7)) world.cutOff = { app, since: `${seed}.${calls.length}` };
        log.push(`${app.name} is lost`);
        continue;
      }
      log.push(`${app.name}: ${kind.end} ${kind.sees ?? ''}`);
      const needs = kind.end === 'restart' && { rebootRequired: true };
      const { canRetry: _, ...why } = kind.more ?? {};
      await event(row, kind.status, { ...why, ...needs });
      await judgeNow();
      await maybeMove();
      answers.push({ row, ...about, status: kind.status, ...kind.more, ...needs, installedVersion: row.seen });
    }

    // The engine can also go away after its last event.
    if (played.lost || (!lost && !run.stopped && chance(answers.some((answer) => answer.newVersionPresent) ? 0.4 : 0.04))) {
      lost = true;
      log.push('the answer is lost');
    }

    const updated = now.filter(({ app, before: old }) => app.version !== old).map(({ app }) => app);
    // The save of an update takes the changes of other apps too, so it can have something to save without a new version.
    const holds = updated.some((app) => app.saved !== undefined || app.base !== undefined) || world.apps.some((app) => app.here && !waitsWith(app) && app.saved !== undefined && app.saved !== app.version);
    let status: string | undefined = !ownSave(world) ? 'no_save' : !holds ? 'nothing_to_save' : play ? played.save ?? 'saved'
      // A repeat can save what the first run could not.
      : bias === 'repeats' ? (before.length > 0 ? of('saved', 'saved', 'saved', 'failed') : of('saved', 'saved', 'failed', 'failed')) : updates ? of('saved', 'saved', 'saved', 'saved', 'failed') : of('saved', 'saved', 'failed', 'failed', 'a_later_word', undefined);
    const reason = status === 'failed' ? played.whyNotSaved ?? of('write_failed', 'write_failed', 'lock_unavailable', 'saves_newer', undefined) : undefined;
    if (lost) {
      status = undefined;
      for (const row of now) {
        row.onlyEvent = true;
        row.canRetry = false;
      }
    }
    let also: NonNullable<typeof run.also> = [];
    if (ownSave(world) && (status === 'saved' || (!['failed', 'nothing_to_save'].includes(status ?? '') && chance(0.5)))) also = putIntoSave(world, updated).filter(({ app }) => !now.some((row) => row.app === app));
    // The save took in what the run before could not.
    for (const { app, to } of also) {
      const earlier = before.find((row) => row.app === app);
      if (earlier && !lost) Object.assign(earlier, { kept: true, told: true, savedLater: to, noSave: false, notSaved: undefined });
    }
    for (const row of now) {
      const { app } = row;
      row.seen ??= app.version;
      row.noSave = !ownSave(world);
      row.kept = !row.noSave && app.saved === app.version;
      row.told = !lost && (row.noSave || !!play || chance(0.95));
      row.notSaved = !row.noSave && status === 'failed' ? reason ?? '' : undefined;
      if (row.end === 'restart') app.waits = true;
    }
    if (!lost) {
      const others = also.filter(({ app }) => !before.some((row) => row.app === app));
      run.also = [...new Map([...(before.length > 0 ? run.also ?? [] : []), ...others].map((one) => [one.app, one])).values()];
    } else if (before.length === 0) run.also = [];
    log.push(`save: ${lost ? 'no answer' : status}`);
    await finish(now, lost ? null : { success: true, data: { dryRun: false, stopped: !!run.stopped, permission: { asks: [] }, 
      apps: answers.map(({ row, ...answer }) => ({ installedVersion: row.seen, ...answer, ...(row.told && !row.noSave && { inSave: row.kept }) })),
      ...(ownSave(world) && { alsoChanged: also.map(({ app, from, to }) => ({ source: 'winget', ref: app.ref, name: app.name, from, to })) }),
      ...(status && { save: { status, ...(reason && { reason }) } }),
    } });
  }

  async function results() {
    while (world.run) {
      if (world.run.stage === 'nothing') return void await back(/^Back to your apps$/);
      if (chance(0.35)) {
        // The save changes too, so the screen looks again behind the results.
        for (let i = of(1, 1, 2); i > 0; i--) elsewhere();
        if (chance(0.4)) {
          log.push('saved elsewhere');
          saveAll(world);
        }
        mark++;
        rerender(<Screens {...props()} linux={play?.linux} />);
        await judgeNow();
      }
      const again = world.run.rows.filter((row) => row.canRetry);
      const labelOf = ({ end }: ModelRow) => ({ refused: 'Ask again', failed: 'Try again', closed: 'Try again', not_started: 'Update them now' }[end as 'refused']);
      const label = again[0] && labelOf(again[0]);
      played.meanwhile?.(world);
      if (label && (play ? played.again : chance(bias === 'repeats' ? 0.9 : 0.6))) {
        const before = world.run.rows;
        const now = before.filter((row) => labelOf(row) === label && row.canRetry).map(({ app }): ModelRow => ({ app, plan: 'to_update', before: app.version }));
        // Another program brings a later version of an app that the run updated, and the save of the repeat takes that one.
        const newer = before.find(({ end }) => end === 'updated')?.app;
        if (newer && chance(0.6)) {
          newer.version = newer.newest = '4.0';
          log.push(`elsewhere: 4.0 of ${newer.name}`);
        }
        await press('List');
        // The button of the whole group, which counts when it has more than one app.
        const group = all('section', manage()).some((section) => section.getAttribute('aria-label') === 'Not updated, 1');
        await press(label !== 'Try again' || group ? label : /^Try (both again|all \d+ again|\d+ apps? again)$/);
        await press('Icons');
        await drive(now, before);
      } else if (chance(0.3)) {
        await leave();
        await comeBack();
      } else await back(/^Done$/);
    }
  }
  async function back(name: RegExp) {
    world.run = undefined;
    await press(name);
    await judgeNow();
  }

  async function update(begin: () => Promise<void>, apps: ModelApp[]) {
    world.noYes = undefined;
    played = runs.shift() ?? {};
    const rows = apps.map((app, i): ModelRow => {
      const plan = isDue(world, app) ? 'skipped' : played.plan?.[i] ?? of<ModelRow['plan']>('to_update', 'to_update', 'to_update', 'to_update', 'to_update', 'to_update', 'skipped', 'present');
      if (plan === 'present') app.version = app.newest;
      return { app, plan, before: app.version };
    });
    const now = rows.filter(({ plan }) => plan === 'to_update');
    world.run = { stage: 'preview', rows, now: [], asks: played.asks ?? now.slice(0, of(0, 1, 1, 2, 3)).map(() => chance(0.6)) };
    await begin();
    log.push(`preview: ${rows.map(({ app, plan }) => `${app.name} ${plan}`).join(', ')}`);
    // With nothing to answer, the press that chose the apps starts the update.
    if (isAsked(world.run)) {
      await judgeNow();
      if (chance(0.15)) {
        await leave();
        return comeBack();
      }
      if (now.length === 0 || chance(0.1)) return back(/^(Cancel|Back to your apps)$/);
      await press(/^Update \d+ apps?$/);
    }
    await drive(now, []);
    await results();
  }

  await judgeNow();
  for (let i = 0; i < (play ? play.steps?.length ?? 0 : 5); i++) {
    const offered = world.apps.filter((app) => isOffered(world, app));
    const what = play ? play.steps![i] : PLANS[bias]?.[i] ?? of('all', 'all', 'some', 'away', 'elsewhere', 'elsewhere', 'slow');
    if (offered.length > 0 && what === 'all') await update(() => press(/^Update \d/), offered);
    else if (offered.length > 1 && what === 'some') {
      await press('Pick several');
      const judgePicked = () => {
        const picked = tiles().filter((tile) => tile.getAttribute('aria-pressed') === 'true').map((tile) => appOf(keyOf(tile)));
        Object.assign(world, { picked: picked.length, pickedOffers: new Set(picked.filter((app) => isOffered(world, app))).size });
        judge('picking', [...heading(), ...buttons()]);
      };
      if (play || chance(0.3)) {
        await press('Pick all');
        judgePicked();
        await press('Cancel');
        await press('Pick several');
      }
      const app = of(...offered);
      await act(async () => { fireEvent.click(tiles().find((tile) => appOf(keyOf(tile)) === app)!); });
      judgePicked();
      await update(() => press('Update 1'), [app]);
    } else if (what === 'away') {
      await leave();
      if (chance(0.5)) elsewhere();
      if (chance(0.4)) {
        log.push('save');
        await act(async () => { await whileComputerChanges('capture', [], async () => { saveAll(world); }); });
        mark++;
      }
      await comeBack();
    } else if (button('Check again')) {
      if (typeof what === 'function') what(world);
      if (what === 'elsewhere') elsewhere();
      holdUpdates = what === 'slow';
      world.looking = holdUpdates;
      await press('Check again');
      if (holdUpdates) {
        await judgeNow();
        const call = lastCall('updates');
        world.looking = holdUpdates = false;
        const data = answerOf(world, 'updates', [], undefined);
        looks++;
        await call.end(data ? { success: true, data } : null);
      }
      await judgeNow();
    }
  }
  for (const call of calls.filter(({ over }) => !over)) await call.end(null);
  await settle();
  cleanup();
}

/** An app of a script: as in the save, and with a new version. */
const appNo = (i: number, more: Partial<ModelApp> = {}): ModelApp => ({ ref: `Example.${'ABCDE'[i]}`, name: `App ${'ABCDE'[i]}`, here: true, version: '1.0', newest: '2.0', base: '1.0', saved: '1.0', ...more });
const appsWith = (...more: Array<Partial<ModelApp>>) => more.map((one, i) => appNo(i, one));
const NEW = { base: undefined, saved: undefined };
const CURRENT = { newest: '1.0' };

/** One script for each sentence that chance brings seldom, and enough of them for all others. */
const PLAYS: Play[] = [
  // Each app in another state, with and without the source.
  { world: { apps: appsWith({}, { base: '0.5', saved: '0.5' }, { base: '0.5' }, { ...CURRENT, ...NEW }, { held: true }) }, steps: ['some', (world) => { world.source = 'fails'; }, (world) => { world.source = 'no_answer'; }, 'slow'] },
  { world: { apps: appsWith({ unreadable: true }, { ...CURRENT, manual: true }, { here: false, waits: true, leftOut: true }, { second: '0.9' }, { here: false }) }, steps: ['away'] },
  // One kind of app alone.
  ...[{ ...CURRENT }, { held: true }, { unreadable: true }, { ...CURRENT, manual: true }, { ...CURRENT, manual: true, settings: true }, { here: false }, { ...CURRENT, base: '0.5' }, { ...CURRENT, base: '0.5', saved: '0.5' }, { ...CURRENT, leftOut: true }, { ...CURRENT, ...NEW }, { waits: true }]
    .map((one): Play => ({ world: { apps: appsWith(one) } })),
  // The other saves.
  ...(['none', 'older', 'other_computer'] as const).flatMap((save): Play[] => [
    { world: { apps: appsWith({}, CURRENT, { here: false }), save, keeps: false }, steps: ['all'] },
    { world: { apps: appsWith(CURRENT), save, keeps: false } },
    { world: { apps: appsWith({ ...CURRENT, manual: true, settings: save !== 'none' }), save, keeps: false } },
    { world: { apps: appsWith({ here: false, waits: true }), save, keeps: false } },
  ]),
  // An app that may only be away until a restart: no answer about updates, about both, and beside an app without one about the save.
  ...(['none', 'compared', 'other_computer'] as const).map((save): Play => ({ world: { apps: appsWith(CURRENT, { here: false, waits: true, ...NEW }), save, keeps: false, noStartTime: true } })),
  // "Keep it up to date" is on, and each app that it leaves out has another reason.
  ...(['on', 'fails'] as const).map((auto): Play => ({ world: { apps: appsWith({ base: '0.5', saved: '0.5' }, { ...NEW, asks: 'may_be_left_out' }, { base: '0.5', saved: '0.5', asks: 'undone' }, { base: '0.5', saved: '0.5', held: true }), auto, newEntries: 1 } })),
  // A restart that is due, that may be, and an update that was cut off.
  ...[false, true].map((noStartTime): Play => ({ world: { apps: appsWith({ waits: true }, { waits: true, ...CURRENT }, {}), noStartTime, cutOff: { app: appNo(2), since: '2031-05-04T08:00:00Z' } }, steps: ['away', 'all'], runs: [{ ends: [UPDATED] }] })),
  // The ends of a run, and what its save did.
  { world: { apps: appsWith({}, {}, {}, {}, {}) }, steps: ['all'], runs: [{ ends: [UPDATED, REFUSED, CLOSED, CLOSED_OR_NOT_ALLOWED, FAILED], asks: [true, false], again: true }, { ends: [UPDATED], again: true }] },
  { world: { apps: appsWith({}, {}, {}, {}, {}) }, steps: ['all'], runs: [{ plan: ['to_update', 'to_update', 'to_update', 'present', 'skipped'], ends: [THERE, THERE_AFTER_CLOSED, LATER_WORD], leaves: true }] },
  { world: { apps: appsWith({}, {}, {}) }, steps: ['all'], runs: [{ ends: [RESTART, THERE, THERE_AFTER_CLOSED], lost: true }] },
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ ends: [UPDATED, RESTART] }] },
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ ends: [UPDATED, RESTART], save: 'failed' }] },
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ save: 'failed', whyNotSaved: 'write_failed' }] },
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ stops: true, save: 'failed', again: true }, {}] },
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ lost: true }] },
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ plan: ['present', 'skipped'] }] },
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ ends: [FAILED, REFUSED] }] },
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ ends: [PRESENT, REFUSED] }] },
  // The first save fails, another program updates the app, and the save of the repeat takes that version.
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ ends: [UPDATED, REFUSED], save: 'failed', meanwhile: (world) => { world.apps[0].version = world.apps[0].newest = '4.0'; }, again: true }, {}] },
  // The save of the first run is good, and the one of the repeat is not.
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ ends: [UPDATED, REFUSED], again: true }, { save: 'failed' }] },
  // An app waits for a restart since the preview.
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ first: (world) => { world.apps[0].waits = true; } }] },
  { world: { apps: appsWith({}) }, steps: ['all'], runs: [{ refuses: true }] },
  // How often a window asks, with an app that stays as it is, and nothing left to do in the preview or in the run.
  ...[[true], [false], [true, true]].map((asks): Play => ({ world: { apps: appsWith({}, {}, {}) }, steps: ['all'], runs: [{ plan: ['to_update', 'to_update', 'skipped'], asks, ends: [PRESENT, PRESENT] }] })),
  { world: { apps: appsWith({}, {}) }, steps: ['all'], runs: [{ plan: ['present', 'present'] }] },
  // Apps and changes that the newest save has already, and no app at all.
  { world: { apps: appsWith({ ...CURRENT, base: '0.5' }, { here: false }, { ...CURRENT, base: undefined }) } },
  { world: { apps: appsWith({ here: false, waits: true, leftOut: true }) } },
  { world: { apps: appsWith({ here: false, waits: true, leftOut: true }) }, linux: true },
  { world: { apps: appsWith({ here: false }), save: 'none' } },
  // Every app has an update, and one of them gets no yes.
  { world: { apps: appsWith({}, {}, {}) }, steps: ['some', 'all'], runs: [{ ends: [REFUSED] }, { asks: [true, false], stops: true }] },
  // An app got no yes, and the next look could not save.
  { world: { apps: appsWith({}, {}), auto: 'fails' }, steps: ['all'], runs: [{ ends: [UPDATED, REFUSED] }] },
  // Back on the start screen, with updates and no restart: the door has the number.
  { world: { apps: appsWith({}, {}) }, steps: ['away'] },
];

beforeEach(() => {
  // The app writes to it what the engine did not answer.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(Date, 'now').mockImplementation(() => clock() + away);
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const key of Object.keys(globals)) if (key.startsWith('__ENDSTATE_') || key.startsWith('__MODEL_')) delete globals[key];
});

/** A walk that breaks off keeps its faults, and leaves none of them to the next test. */
async function expectNoFaults(walks: () => Promise<void>) {
  try {
    await walks();
  } catch (error) {
    faults.push(`a walk broke off: ${error instanceof Error ? error.stack : error}`);
  }
  expect(faults.splice(0).join('\n')).toBe('');
}

describe('the sentences of Manage and its door', () => {
  it.each(Array.from({ length: Math.ceil(WALKS / 10) }, (_, i) => i * 10))('are in the table and true, from walk %i on', async (first) => {
    await expectNoFaults(async () => { for (let seed = first; seed < Math.min(first + 10, WALKS); seed++) await walk(FIRST + seed); });
  }, 120_000);

  it('are each said in a script, whatever chance brings', async () => {
    said.clear();
    await expectNoFaults(async () => { for (const [i, play] of PLAYS.entries()) await walk(i, play); });
    expect(SENTENCES.filter((sentence) => !said.has(sentence)).map(({ says, where }) => `${where}: ${says}`)).toEqual([]);
  }, 120_000);

  it('stand in the table of the documentation, with the same words', () => {
    const doc = readFileSync('docs/ux-language.md', 'utf8');
    const table = doc.slice(doc.indexOf('<!-- true-sentences -->'), doc.indexOf('<!-- /true-sentences -->')).split('\n').filter((line) => line.startsWith('|')).slice(2);
    expect(table).toEqual(SENTENCES.map(({ says, where, when }) => `| ${says.replace(/\|/g, '\\|')} | ${where.map((place) => PLACES[place]).join('. ')} | ${when} |`));
  });
});
