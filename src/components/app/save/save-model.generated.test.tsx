/**
 * The promise of Save: what the screen shows as in the save is in the file, what it shows as left out is not,
 * and what it cannot know it says as not known.
 *
 * A person walks through looks, choices, failures and changes on invented computers. An engine that shares no
 * code with the screen decides what each file has. This test reads the page, reads that file, and compares.
 */

import { describe, expect, it } from 'vitest';
import type { CapturedApp } from '@/types';
import { alertText, backToTiles, button, card, flip, lineButtons, lines, lookAgain, offers, pressLine, receipt, save, tiles, type Card, type Tile } from '@/test/save-page';
import { openOn, standIn, type Engine, type Walk } from '@/test/save-engine/walk';
import { Dice, firstComputer, nextComputer, SHAPES, shapedAs, storyOf, without } from '@/test/save-engine/computers';
import { broughtBy, cannotRead, filesOf, hasPackage, History, holds, isHere, packageOf, preferencesIn, wordsOf, type App } from '@/test/save-engine/history';
import { readOfSave, readSave, SAVE_SENTENCES } from '@/test/save-sentences';
import type { Answer, Computer } from '@/test/save-engine/stand-in';

const seen: Record<string, number> = {};
const count = (what: string, is: unknown = true) => { if (is) seen[what] = (seen[what] ?? 0) + 1; };
const isSame = (one: CapturedApp, other: CapturedApp) => one.excludeId === other.excludeId || one.names!.some((name) => other.names!.includes(name));

// ── What the board says ──────────────────────────────────────────────────

interface Shown { words: string; tile: Tile; readonly card: Card; modules: string[]; app?: CapturedApp; wants: (module: string) => boolean }

/** Reads every tile, and a card when somebody asks for it. It places each of them: every app and every group of settings has exactly one. */
function readBoard(look: Answer, history: History): Shown[] {
  const left = tiles();
  const take = (words: string[], modules: string[], app?: CapturedApp): Shown => {
    const found = words.find((one) => left.has(one));
    if (!found) throw new Error(`no tile for ${words.join(' / ')} among ${[...left.keys()].join(', ')}`);
    const tile = left.get(found)!;
    left.delete(found);
    let read: Card | undefined;
    return { words: found, tile, get card() { return (read ??= card(found)); }, modules, app, wants: (id) => !history.off.has(id) && !(app && history.of(app).isOut) };
  };
  const board = [
    ...look.appsIncluded.map((app) => take(wordsOf(app), app.moduleIds!, app)),
    ...look.modulesWithoutApp.filter(({ id }) => holds(look, id) > 0 || cannotRead(look, id)).map(({ id, displayName }) => take([`Settings of ${displayName}`, displayName!], [id])),
  ];
  expect([...left.keys()], 'tiles of nothing').toEqual([]);
  return board;
}

function checkBoard(board: Shown[], look: Answer, history: History) {
  for (const { tile, app, modules, wants } of board) {
    if (app) expect(tile.isIn, `${tile.name} is shown as in the save`).toBe(!history.of(app).isOut);
    else if (holds(look, modules[0]) > 0) expect(tile.isIn, `${tile.name} is shown as in the save`).toBe(!history.off.has(modules[0]));
    // One switch for a group: every app that has it says the same.
    const here = modules.filter((id) => isHere(look, id));
    if (tile.isIn && app && here.length > 0) expect(/without its settings/.test(tile.note), `${tile.name}: ${tile.note}`).toBe(!here.some(wants));
  }
  for (const { tile, app, modules } of board) if (tile.isIn && app && !modules.some((id) => holds(look, id) > 0)) expect(tile.note, tile.name).not.toContain('with settings');
  for (const { tile } of board) if (tile.isOut) expect(button(`Save ${tile.name}`), `${tile.name} is left out, and nothing brings it back`).toBeDefined();
  const apps = board.filter((one) => one.app && one.tile.isIn).length;
  if (apps > 0) expect(offers()).toMatch(new RegExp(`^Save ${apps} apps?\\b`));
}
/** Opening a card takes long, so the walk does this only before a look and before a save. */
function checkCards(board: Shown[], look: Answer, history: History) {
  for (const { tile, card, app, modules } of board) {
    const those = modules.filter((id) => isHere(look, id));
    const on = those.filter((id) => !history.off.has(id));
    if (tile.isIn && those.length > 0 && card.settings !== undefined) expect(card.settings, `the settings of ${tile.name}`).toBe(on.length === those.length || (on.length > 0 ? 'some' : false));
    if (tile.isIn) count('some of the settings', card.settings === 'some');
    if (app) expect((card.facts['Found by'] ?? '').split(', ').includes(packageOf(app)!), tile.name).toBe(hasPackage(app) && packageOf(app) !== app.name);
    if (!tile.isIn && card.app === false && !app) expect(Object.values(card.facts).join(), tile.name).not.toMatch(/\bsaved\b/i);
    if (those.length > 0) expect(card.facts.Settings, `the settings of ${tile.name} are on this computer`).not.toBe('None found on this computer');
    const kept = readSave('card', card.facts.Settings ?? '');
    const wordsFor = (apps: ReturnType<History['keepers']>) => apps.map((one) => board.find((other) => other.app && history.of(other.app) === one)!.words);
    const isWithout = kept?.kind === 'without';
    if (isWithout || card.facts.Settings === 'Not in this save') expect(isWithout ? [...kept.names].sort() : [], `the settings of ${tile.name}: ${card.facts.Settings}`).toEqual(wordsFor(history.takers(those)).sort());
    count('settings that left with another app', isWithout);
    const isByName = !!kept && !isWithout && kept.names[0] !== 'another app';
    const keepers = app && (tile.isOut || isByName) ? wordsFor(history.keepers(history.of(app), those)) : [];
    expect(isByName ? [...kept.names].sort() : [], `the settings of ${tile.name} are saved with: ${card.facts.Settings}`).toEqual(keepers.sort());
    count('settings that are saved with another app', isByName);
    if (app && tile.isIn && those.some((id) => history.off.has(id) || history.isSaved(id))) expect(card.settings, `the switch of ${tile.name}`).toBeDefined();
    if (!app || !tile.isIn || card.settings === undefined) continue;
    // Before a press, the card names each app for which its switch counts too.
    const others = board.filter((other) => other.app && other.app !== app && other.modules.some((id) => those.includes(id)));
    const shared = card.shared === undefined ? undefined : readSave('card', card.shared);
    expect([...(shared?.names ?? [])].sort(), `the switch of ${tile.name} counts for`).toEqual(others.map((other) => other.words).sort());
    if (shared) expect(!!shared.isSome).toBe(!those.every((id) => others.some((other) => other.modules.includes(id))));
    count('a switch that two apps share', others.length > 0);
  }
}
/** Every line is true, and nothing that happened is without one. */
function checkLines(history: History, isNewLook: boolean) {
  const said = lines();
  const wrong = history.judge(said, isNewLook, lineButtons());
  if (wrong.length > 0) throw new Error([...wrong, 'on these lines:', ...said].join('\n'));
}

// ── The file ─────────────────────────────────────────────────────────────

/** Compares what the board said and what the receipt says with the file. */
function checkFile({ board, look, file, history, isSame: isUnchanged }: { board: Shown[]; look: Answer; file: Answer; history: History; isSame: boolean }) {
  const said = receipt();
  const told = (from: Record<string, string>, names: string[]) => names.some((name) => name in from);
  const about = (words: string[]) => words.flatMap((one) => [one, `Settings of ${one}`, `Some settings of ${one}`, `${one} and its settings`, `${one} and some of its settings`]);
  const doubt = said.unknown.join('\n');
  let isWhole = true;

  for (const [name, why] of Object.entries(said.gone)) expect(history.isRightReason(name, why, file), `${name}: ${why}`).toBe(true);
  for (const { words, tile, app } of board) {
    if (!app) continue;
    const isIn = file.appsIncluded.some((other) => isSame(app, other) || history.find(other, file) === history.of(app));
    const names = wordsOf(app);
    const isGone = told(said.gone, names.flatMap((name) => [name, `${name} and its settings`, `${name} and some of its settings`]));
    if (tile.isIn && !isIn) { isWhole = false; expect(isGone, `${words} is not in the file, and nothing says it\n${JSON.stringify(said.gone)}`).toBe(true); }
    else if (!tile.isIn && isIn) { isWhole = false; expect(told(said.stillIn, names), `${words} is in the file, and nothing says it`).toBe(true); }
    else expect(isGone || told(said.stillIn, names), `${words}: a loss that is none`).toBe(false);
    expect(names.some((name) => said.leftOut.includes(name)), `${words} in the list of what was left out on ${said.text}`).toBe(!tile.isIn && !isIn);
  }
  expect(history.isBackIn(file), 'a left-out thing that the look did not have is in the file').toBe(false);
  for (const words of history.losses(file)) {
    isWhole = false;
    expect(told(said.gone, words), `${words[0]} was there before, and nothing says it\n${said.text}`).toBe(true);
  }

  for (const id of new Set(board.flatMap((one) => one.modules))) {
    const rows = board.filter((one) => one.modules.includes(id));
    const title = [...look.modulesWithoutApp, ...file.modulesWithoutApp, ...(look.configModules ?? [])].find((one) => one.id === id)?.displayName ?? '';
    const names = about([title, ...[...look.appsIncluded, ...file.appsIncluded].filter((app) => app.moduleIds!.includes(id)).flatMap(wordsOf)]);
    const isDoubted = names.some((name) => name && doubt.includes(name));
    if (!rows.some((row) => row.wants(id))) {
      if (holds(file, id) > 0) { isWhole = false; expect(told(said.stillIn, names) || isDoubted, `${id} is in the file, and nothing says it\n${said.text}`).toBe(true); }
      continue;
    }
    // A preference of an app that was left out goes with it, unless an app that stays brings it too.
    const wanted = rows.filter((row) => row.wants(id)).flatMap(({ app }) => (app ? broughtBy(app, id) : preferencesIn(look, id)));
    const isLess = filesOf(file, id) < filesOf(look, id) || wanted.some((one) => preferencesIn(look, id).includes(one) && !preferencesIn(file, id).includes(one));
    if (isLess || cannotRead(file, id)) { isWhole = false; expect(told(said.gone, names) || told(said.missing, names) || isDoubted, `${id} is not all in the file, and nothing says it\n${said.text}`).toBe(true); }
  }

  // An app that the look did not have is back, and its settings stayed out with another one.
  for (const app of file.appsIncluded) {
    for (const id of history.lostWith(app, file)) {
      isWhole = false;
      expect(told(said.gone, about(wordsOf(app))) || told(said.missing, about(wordsOf(app))), `${app.name} is back without ${id}, and nothing says it\n${said.text}`).toBe(true);
      seen['an app that is back without its settings'] = 1;
    }
  }

  // Settings that the look did not have, that the file could not get, and that the person did not leave out.
  for (const { id, displayName } of [...file.modulesWithoutApp, ...(file.configModules ?? [])]) if (cannotRead(file, id) && !history.off.has(id) && !board.some((one) => one.modules.includes(id))) { isWhole = false; expect(told(said.missing, about([displayName!, ...file.appsIncluded.filter((app) => app.moduleIds!.includes(id)).flatMap(wordsOf)])), `${id} could not be read, and nothing says it`).toBe(true); }

  const unread = (file.warnings ?? []).filter((warning) => warning.code === 'capture_source_unavailable');
  const unplaced = (file.discovery?.unresolved ?? []).filter((item) => !item.package);
  expect(said.unknown.length > 0 || (unread.length === 0 && unplaced.length === 0), 'what it could not read').toBe(true);
  for (const item of unplaced) expect(doubt).toContain(item.displayName);
  if (unread.length + unplaced.length > 0 || Object.keys(said.stillIn).length > 0) isWhole = false;
  // The distribution's packages have no names in an answer, only a count.
  for (const [manager, before] of Object.entries(look.sourceInventoryCounts ?? {})) {
    const now = file.sourceInventoryCounts?.[manager] ?? 0;
    if (now < before) { isWhole = false; expect(doubt).toContain(`had ${before} ${manager} package${before === 1 ? '' : 's'}, and the file has ${now}`); }
  }
  if (history.hasUnreadLoss(file)) { isWhole = false; expect(Object.keys({ ...said.gone, ...said.missing }), `settings that could never be read are gone, and nothing says it on ${said.text}`).not.toEqual([]); }
  // The tick says that the file is there. What a plain "Saved" does not have, the page names itself.
  if (said.hasTick) expect(isWhole || Object.keys(said.missing).length > 0, `a tick on ${said.text}`).toBe(true);
  if (isUnchanged && isWhole) expect(said.hasTick, `no tick on ${said.text}`).toBe(true);
  if (/not everything/.test(said.title)) expect(isWhole, `nothing is missing on ${said.text}`).toBe(false);
  expect(said.title).not.toBe('');

  const count = file.appsIncluded.length;
  if (count > 0) expect(said.contents).toMatch(new RegExp(`^${count} apps?\\b`));
  for (const [manager, packages] of Object.entries(file.sourceInventoryCounts ?? {})) expect(said.contents).toContain(`${packages} ${manager} package`);

  // Nothing changed since the look, so the board has to be right by itself.
  if (!isUnchanged) return;
  for (const { words, tile, app, modules } of board) {
    if (!app) { expect(tile.isIn && holds(file, modules[0]) > 0, words).toBe(modules.some((id) => holds(file, id) > 0)); continue; }
    const inFile = modules.filter((id) => holds(file, id) > 0);
    if (tile.isIn) expect(/with (some )?settings/.test(tile.note), `${words}: "${tile.note}", and the file has ${inFile}`).toBe(inFile.length > 0);
  }
}

// ── The walks ────────────────────────────────────────────────────────────

/** The buttons of the lines about what a look changed. */
const LINE_BUTTONS = [/^Save (it|them)$/, /^Leave them out$/, /^That’s right$/, /^Save (it|them) if/, /^Leave both out$/];

/** Chance alone hardly brings together what one line needs, so some steps go for it. */
type Press = 'look' | 'save' | 'line' | 'settings' | { tick: App } | { tap: 'package' | 'part'; named?: string } | { to: () => Computer };
interface Script { first: Computer; story: ReturnType<typeof storyOf>; steps: Press[] }

async function walk(system: Computer['system'], seed: number, engine: Engine, log: string[] = [], script?: Script) {
  const dice = new Dice(seed);
  // A story is about the apps that have the same settings, so its looks change what the lines are about.
  const story = script ? script.story : seed % 4 > 0 ? storyOf(system, dice, seed) : undefined;
  let computer = script ? script.first : story ? story.first() : firstComputer(system, dice);
  let atLook = computer;
  const page: Walk = await openOn(computer, engine);
  const history = new History();
  let look = page.answer()!;
  let looks = 0;
  const isBoard = () => !!button('Save');
  const isNotSaved = () => /^Your file was not saved/.test(document.querySelector('h1')?.textContent ?? '');
  const brief = ({ settings, ...rest }: Computer) => JSON.stringify([rest, settings]);
  log.push(`starts on ${brief(computer)}`);
  let earlier = computer;
  const change = (next: Computer) => { earlier = computer; computer = next; page.change(computer); log.push(`changes to ${brief(computer)}`); count('a change between look and save'); };

  const arrive = () => {
    look = page.answer()!;
    atLook = computer;
    looks++;
    history.sees(look, computer);
    log.push(`sees ${lines().join(' / ') || 'no line'}`);
    const board = readBoard(look, history);
    checkBoard(board, look, history);
    checkLines(history, true);
    history.reached.forEach((what) => count(what));
    count('a third look', looks === 3);
    return board;
  };
  /** Presses the button of a line. The line goes, or becomes another one that is true. */
  const pressOf = (isIt: RegExp): boolean => {
    const text = pressLine(isIt);
    if (text === undefined) return false;
    const [what] = ['Save it', 'Leave them out', 'That’s right', 'Save it if it comes back', 'Leave both out'].filter((_, index) => LINE_BUTTONS[index] === isIt);
    log.push(`presses "${what}" on: ${text}`);
    if (what === 'That’s right') { count('a loss that is right, beside settings that cannot be read', board.some((row) => row.modules.some((id) => cannotRead(look, id)))); history.accept(); } else history.presses(text);
    count(`"${what}"`);
    return true;
  };

  let plan: Press[] = script ? [...script.steps] : [];
  const packagesOf = (apps: App[]) => new Set(apps.flatMap((app) => [...app.names].filter((name) => !name.startsWith('uninstall_list:'))));
  const makePlan = (): Press[] => {
    // The package goes, and what the list of installed programs has of it stands on its own.
    const asOthers = board.filter((row) => row.app && row.tile.isIn && hasPackage(row.app) && computer.list?.some(([entry]) => row.app!.names!.includes(`uninstall_list:${entry}`))).map((row) => history.of(row.app!));
    if (asOthers.length > 0 && dice.is(looks === 1 ? 1 : 0.5)) {
      const one = dice.one(asOthers)!;
      if (looks === 1 && story && story.asOthers.length > 0) return [{ tick: one }, ...story.asOthers.flatMap((next): Press[] => [{ to: () => ({ ...computer, ...next }) }, 'look']), 'line'];
      return [{ tick: one }, { to: () => without(computer, packagesOf(history.apps.filter((other) => other === one || [...other.names].some((name) => one.names.has(name))))) }, 'look', 'line'];
    }
    // Something is right to be gone, while settings beside it cannot be read. These go next.
    const [reader, other] = dice.some(board.filter((row) => row.app && row.tile.isIn), 0.7);
    const [module] = reader?.modules.filter((id) => filesOf(look, id) > 0) ?? [];
    if (other && module && dice.is(0.3)) {
      const settingsAre = (now: 'none' | 'unreadable') => () => ({ ...computer, settings: { ...computer.settings, [module.replace(/^apps\./, '')]: now } });
      return [{ to: () => without(settingsAre('unreadable')(), history.of(other.app!).names) }, 'look', 'line', { to: settingsAre('none') }, 'look'];
    }
    if (dice.is(0.25)) return ['settings', { to: () => (story ? story.next(computer) : nextComputer(computer, dice)) }, 'look', { to: () => earlier }, 'look'];
    const rows = board.filter((row) => row.app && row.tile.isIn && row.modules.some((id) => holds(look, id) > 0)).map((row) => ({ ...row, one: history.of(row.app!) }));
    const has = (id: string) => board.filter((row) => row.app && row.modules.includes(id)).map((row) => history.of(row.app!));
    const shared = rows.filter((row) => row.modules.some((id) => has(id).length > 1));
    const first = dice.one(shared.length > 0 && dice.is(0.8) ? shared : rows);
    if (!first) return [];
    const { one, modules } = first;
    const others = has(modules.find((id) => has(id).length > 1) ?? modules[0]).filter((other) => other !== one);
    const was = computer;
    return dice.one<Press[]>([
      // The other apps with these settings go, and only the left-out one has them.
      [{ tick: one }, { to: () => without(computer, new Set(others.flatMap((other) => [...other.names]))) }, 'look', 'line'],
      // The left-out app goes, and its settings are with another app or alone. Then it is back.
      [{ tick: one }, { to: () => without(computer, one.names) }, 'look', 'line', { to: () => was }, dice.is(0.5) ? 'save' : 'look'],
    ]);
  };

  let board = isBoard() ? arrive() : [];
  for (let step = 0; script ? plan.length > 0 : step < 36; step++) {
    // Nothing was written, because the computer has changed. The page has the button for a new look.
    if (!isBoard() && isNotSaved()) {
      if (plan[0] === 'look') plan.shift();
      log.push('looks again after a refused save');
      await lookAgain();
      if (isBoard()) board = arrive();
      continue;
    }
    if (!isBoard()) {
      computer = story ? story.first() : firstComputer(system, dice);
      page.change(computer);
      plan = [];
      await lookAgain();
      if (isBoard()) board = arrive();
      continue;
    }
    if (!script && plan.length === 0 && computer === atLook && dice.is(looks === 1 ? 0.8 : 0.4)) plan = looks > 1 && dice.is(0.3) ? ['line'] : makePlan();
    const planned = plan.shift();
    const press = typeof planned === 'object' ? ('to' in planned ? 'change' : 'tick') : planned ?? dice.one(computer !== atLook
      ? ['look', 'look', 'look', 'look', 'save', 'tick'] as const
      : ['tick', 'tick', 'settings', 'change', 'change', 'change', 'save', 'line', 'line', 'line'] as const);
    if (press === 'tick') {
      const those = board.filter((row) => !story || row.modules.some(story.isAbout));
      const isAsked = ({ app }: Shown) => !!app && typeof planned === 'object' && ('tick' in planned ? history.of(app) === planned.tick : 'tap' in planned && (planned.named || !/Mail|Paint|Radio/.test(app.name!)) && hasPackage(app) === (planned.tap === 'package') && (!planned.named || planned.named === app.name || planned.named === app.excludeId));
      const its = planned ? board.filter(isAsked) : those.length > 0 && dice.is(0.8) ? those : board;
      const { words, app, modules } = dice.one(its) ?? {};
      if (!words) continue;
      log.push(`ticks ${words}`);
      if (!flip(words)) continue;
      if (app) { history.toggleApp(history.of(app)); count('an app that is left out', history.of(app).isOut); } else history.toggleGroups(modules, history.off.has(modules[0]));
    } else if (press === 'settings') {
      const having = board.filter(({ tile, app }) => app && tile.isIn && /settings/.test(tile.note));
      if (having.length === 0) continue;
      const shared = having.filter((row) => row.modules.some((id) => board.filter((other) => other.app && other.modules.includes(id)).length > 1));
      const { words, modules, card: { settings } } = dice.one(shared.length > 0 && dice.is(0.6) ? shared : having);
      if (settings === undefined) continue;
      log.push(`turns the settings of ${words}`);
      card(words, 'settings');
      history.toggleGroups(modules, settings !== true);
      count('settings that are left out', settings === true);
    } else if (press === 'line') {
      if (!(planned ? LINE_BUTTONS.some(pressOf) : pressOf(dice.one(LINE_BUTTONS)))) continue;
    } else if (press === 'change') {
      if (typeof planned === 'object' && 'to' in planned) { change(planned.to()); continue; }
      const out = history.apps.filter((one: App) => one.isOut);
      const next = story ? story.next(computer) : nextComputer(computer, dice);
      change(dice.is(0.25) ? earlier : out.length > 0 && dice.is(0.4) ? without(next, dice.one(out).names) : next);
      continue;
    } else if (press === 'look') {
      if (!button('Look again')) {
        if (!story || system !== 'windows') continue;
        const those = board.find((row) => row.words === story.beside);
        if (those?.tile.isIn) { flip(those.words); history.toggleApp(history.of(those.app!)); }
        change(story.withBeside(computer, !those));
        if (offers() === null) continue;
        log.push('saves for a new look');
        const runs = page.sent.length;
        const isWritten = await save();
        // With nothing to leave out of the look, no second run comes back with it.
        if (page.sent.length > runs && history.apps.find((one) => one.words.has(story.beside))!.isOut) expect(isWritten, 'a file that is not as the screen shows it').toBe(false);
        if (isWritten) await backToTiles();
        if (!button('Look again')) continue;
      }
      if (isBoard()) checkCards(board, look, history);
      log.push('looks again');
      await lookAgain();
      if (isBoard()) board = arrive();
      continue;
    } else {
      if (offers() === null) continue;
      checkCards(board, look, history);
      const wrote = page.file();
      const runs = page.sent.length;
      const isWritten = await save();
      // With nothing left out, the look itself is the file.
      const isUnchanged = atLook === computer || page.sent.length === runs;
      const sent = page.sent.length > runs ? page.sent[runs] : [];
      log.push(`saves without ${sent.join(',') || 'nothing'}: ${isWritten ? 'written' : alertText()}`);
      const known = new Set([...look.appsIncluded.map((app) => app.excludeId), ...look.appsIncluded.flatMap((app) => app.moduleIds!), ...look.modulesWithoutApp.map((one) => one.id)]);
      for (const id of sent) expect(known, 'an id that the look does not have').toContain(id);
      if (!isWritten) {
        expect(page.file()).toBe(wrote);
        if (/here again/.test(alertText())) { expect(history.isBackIn(page.answer()!), alertText()).toBe(true); count('a thing that waits and is back'); }
        else { expect(isUnchanged, `refused without a change: ${alertText()}`).toBe(false); count('a refused save'); }
        continue;
      }
      checkFile({ board, look, file: page.file()!, history, isSame: isUnchanged });
      count('a file');
      count('a loss', Object.keys({ ...receipt().gone, ...receipt().missing }).length > 0);
      count('a tick', receipt().hasTick);
      await backToTiles();
      continue;
    }
    board = readBoard(look, history);
    checkBoard(board, look, history);
    checkLines(history, false);
  }
}

/** More of them: `SAVE_WALKS=100-200 npx vitest run save-model.generated`. */
const [FIRST, LAST] = (process.env.SAVE_WALKS ?? '1-16').split('-').map(Number);

describe.each(['linux', 'windows'] as const)('on %s', (system) => {
  it.each(Array.from({ length: LAST - FIRST + 1 }, (_, index) => FIRST + index))('keeps its word on walk %i', async (seed) => {
    const log: string[] = [];
    try { await walk(system, seed, standIn, log); } catch (failure) {
      if (failure instanceof Error) failure.message = [failure.message, ...log].join('\n  ');
      throw failure;
    }
    // A walk is long, and a busy computer is slow.
  }, 30_000);
});

/**
 * One app into two, two into one, and one of two gone: at a look and between look and save, with settings and
 * with preferences, wanted and left out, and each button pressed before the next change.
 * They are many, so `SAVE_SHAPES=1` to `SAVE_SHAPES=61` each walk other ones.
 */
const SCRIPTS = (['notes', 'suite'] as const).flatMap((about) => [true, false].flatMap((isSure) => (['there', 'preferences', 'none', 'unreadable', 'unread'] as const).flatMap((later) =>
  SHAPES.slice(0, 3).flatMap((first) => SHAPES.filter((one) => one !== first).flatMap((second) => SHAPES.filter((one) => one !== second).flatMap((third) =>
    (['in', 'out', 'settings'] as const).flatMap((choice) => (['look', 'save'] as const).flatMap((when) =>
      ([undefined, 'line', { tap: first === 'package' ? 'part' : 'package' }] as const).map((press) => ({ about, isSure, later, first, second, third, choice, when, press }))))))))));
// The steps have no factor in common with the lengths of the lists above.
const SHAPED = process.env.SAVE_SHAPES ? SCRIPTS.filter((_, index) => index % 61 === Number(process.env.SAVE_SHAPES) - 1) : SCRIPTS.filter((_, index) => index % 211 === 0);

describe('an app that becomes two, and two that become one', () => {
  it.each(SHAPED.map((one) => [`${one.about} ${one.first} > ${one.second} (${one.later}${one.isSure ? '' : ', a list fails'}) > ${one.third}, ${one.choice}, at the ${one.when}, ${JSON.stringify(one.press) ?? 'no press'}`, one] as const))('%s', async (_, { about, isSure, later, first, second, third, choice, when, press }) => {
    const log: string[] = [];
    const as = (shape: typeof first, now: typeof later = 'there') => ({ to: () => shapedAs(about, shape, now, isSure) });
    const own = { tap: first === 'package' ? 'package' : 'part' } as const;
    const steps: Press[] = [
      ...(choice === 'out' ? [own] : choice === 'settings' ? ['settings' as const] : []),
      as(second, later), ...(when === 'save' ? ['save' as const] : []), 'look', ...(press ? [press] : []),
      as(third, later), ...(when === 'save' ? ['save' as const] : []), 'look', 'line',
      as(first), 'look', 'save',
    ];
    try { await walk('windows', 1, standIn, log, { first: shapedAs(about, first, 'there', isSure), story: storyOf('windows', new Dice(1), 1), steps }); } catch (failure) {
      if (failure instanceof Error) failure.message = [failure.message, ...log].join('\n  ');
      throw failure;
    }
  }, 30_000);
  it('has walks of each shape', () => expect(new Set(SHAPED.map((one) => one.first + one.second)).size).toBe(12));
});

/** What chance alone hardly brings together. */
describe('keeps its word when', () => {
  const none = shapedAs('suite', 'none', 'there', true).settings;
  const at = (packages: Computer['winget'], more: Partial<Computer> = {}): Computer => ({ system: 'windows', winget: [['Example.Mail', 'Example Mail'], ...packages!], choco: [['example-paint', 'Example Paint']], list: [['Radio_is1', 'Example Radio']], fails: ['chocolatey'], settings: none, ...more });
  const to = (computer: Computer): Press => ({ to: () => computer });
  const [calendar, suite] = [['Example.Calendar', 'Example Calendar'], ['Example.Suite', 'Example Suite']] as const;
  const entries: Partial<Computer> = { list: [['Radio_is1', 'Example Radio'], ['Suite_is1', 'Example Suite 2'], ['Suite2_is1', 'Example Suite 3']] };
  const [apart, unread, inside] = [at([[...suite, 'Suite_is1']], entries), at([suite], { list: [] }), at([[...suite, 'Suite_is1', 'Suite2_is1']], entries)];
  /** Two copies, and Endstate knows the one from Chocolatey by its name alone. */
  const copies = (ref: string, id: string, title: string, now: Computer['settings'][string]) => at([[ref, title]], { choco: [['example-paint', 'Example Paint'], [id, title]], fails: [], settings: { ...none, [id]: now } });
  /** The same computer without settings. */
  const bare = (computer: Computer): Computer => ({ ...computer, settings: Object.fromEntries(Object.keys(computer.settings).map((id) => [id, 'none' as const])) });
  const bareBut = (now: Computer['settings'][string]) => at([['Example.Editor', 'Example Editor']], { settings: { ...bare(at([])).settings, 'example-editor': now } });
  /** Copies of one app, on a computer whose list of installed programs cannot be read. */
  const [copy, other] = [['Example.Editor', 'Example Editor'], ['example-editor', 'Example Editor']] as const;
  const unlisted = (those: Array<typeof copy | typeof other>) => at(those.filter((one) => one === copy), { choco: [['example-paint', 'Example Paint'], ...those.filter((one) => one === other)], list: [], fails: [], settings: { ...none, 'example-editor': 'there' } });
  it.each<[string, Computer, Press[]]>([
    ['the only preference leaves with one of two copies', copies('Example.Browser', 'example-browser', 'Example Browser', 'there'), [{ tap: 'package', named: 'winget:Example.Browser' }, 'save']],
    ['the preferences leave with one of two copies, and there are no files', copies('Example.Editor', 'example-editor', 'Example Editor', 'preferences'), [{ tap: 'package', named: 'winget:Example.Editor' }, 'save']],
    ['a left-out app is a part of a saved one only at the save', apart, [{ tap: 'part' }, { tap: 'package', named: 'Example Mail' }, to(unread), 'look', to(inside), 'save', 'look', 'save']],
    ['an app comes whose settings were in the save only in part', at([calendar]), [{ tap: 'package' }, to(at([calendar, suite])), 'look', 'line', to(at([calendar])), 'look', 'save']],
    ['a left-out app is back and takes a part of its settings with it', at([calendar, suite]), [{ tap: 'package', named: 'Example Suite' }, to(at([calendar])), 'look', to(at([calendar, suite])), 'look', 'line', 'save']],
    ['a left-out app is a part of a saved one', apart, [{ tap: 'part' }, to(inside), 'look', 'save', 'line', 'save', to(apart), 'look', 'save']],
    ['it is so after a list could not be read', apart, [{ tap: 'part' }, to(unread), 'look', to(inside), 'save', 'look', 'save', to(apart), 'look', 'save']],
    ['a part of a saved app stands alone again', apart, [{ tap: 'part' }, to(inside), 'look', to(apart), 'look', 'line', 'save']],
    ['it does so after the person left both out and saved that app again', apart, [{ tap: 'part' }, to(inside), 'look', 'line', { tap: 'package' }, to(apart), 'look', 'line', 'save']],
    ['it does so when that app becomes two entries', bare(apart), [{ tap: 'part' }, to(bare(inside)), 'look', to(bare(at([], entries))), 'look', 'line', 'save']],
    ['a copy is gone, and back at the save without its settings', unlisted([copy, other]), [{ tap: 'package', named: 'winget:Example.Editor' }, to(unlisted([copy])), 'look', to(unlisted([copy, other])), 'save']],
    ['a preference that could not be read is read later, and nothing is set', bareBut('unread'), [to(bareBut('none')), 'look', 'save']],
    ['it is so only at the save', bareBut('unread'), [to(bareBut('none')), 'save', 'look', 'save']],
    ['a preference that could not be read goes away with its app', bareBut('unread'), [to(at([])), 'look', 'line', 'save']],
    ['both of them are left out', apart, [{ tap: 'part' }, { tap: 'package' }, to(inside), 'look', 'save', { tap: 'package' }, 'save', to(apart), 'look', 'save']],
  ])('%s', async (_, first, steps) => {
    const log: string[] = [];
    try { await walk('windows', 1, standIn, log, { first, story: storyOf('windows', new Dice(1), 1), steps }); } catch (failure) {
      if (failure instanceof Error) failure.message = [failure.message, ...log].join('\n  ');
      throw failure;
    }
  }, 30_000);
});

it('had cases of each kind', () => {
  expect(Object.keys(seen)).toEqual(expect.arrayContaining([
    '"Leave both out"', '"Leave them out"', '"Save it if it comes back"', '"Save it"', '"That’s right"', 'a change between look and save', 'a file', 'a left-out app that is a part of a saved one', 'a left-out app that is away', 'a loss', 'a loss that is right, beside settings that cannot be read', 'a preference that comes into the file',
    'a preference that leaves the file with a left-out app', 'a refused save', 'a switch that two apps share', 'a thing that waits and is back', 'a third look', 'a tick', 'a wanted thing that is gone',
    'an app that is back as another', 'an app that is back as two', 'an app that is back without its settings', 'an app that is left out', 'left-out settings that are away', 'settings that are left out', 'settings that come into the file',
    'settings that leave the file with a left-out app', 'shared settings', 'shared settings that are switched off', 'shared settings with an app that is left out', 'some of the settings',
  ]));
});

it('read each sentence of the table', () => {
  expect(SAVE_SENTENCES.filter((sentence) => !readOfSave.has(sentence)).map(({ says }) => says)).toEqual([]);
});
