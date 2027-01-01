/**
 * The Save screen as a person reads it: its tiles, a card, its lines, and the receipt. It reads what is
 * rendered and nothing else, so a test that compares it with a file knows nothing of the code of the screen.
 */

import { act, fireEvent } from './test-utils';

const all = <T extends HTMLElement>(what: string, from: ParentNode = document) => Array.from(from.querySelectorAll<T>(what));
const textOf = (one: Element | null | undefined) => one?.textContent ?? '';
const nameOf = (one: HTMLElement) => one.getAttribute('aria-label') ?? (one.getAttribute('role') === 'switch' ? textOf(one.closest('label')) : textOf(one));

// The search by role reads the whole page for each control, and a walk presses hundreds of them.
export const button = (name: string | RegExp, from: ParentNode = document) =>
  all<HTMLButtonElement>('button', from).find((one) => (typeof name === 'string' ? nameOf(one) === name : name.test(nameOf(one))));
const toggle = (name: RegExp, from: ParentNode) => all<HTMLButtonElement>('[role=switch]', from).find((one) => name.test(nameOf(one)));

/** Lets the promises of the page go on until this is there. */
export async function until<T>(what: () => T | null | undefined | false): Promise<T> {
  for (let turn = 0; turn < 100; turn++) {
    const found = what();
    if (found) return found;
    await act(async () => { await Promise.resolve(); });
  }
  throw new Error(`never there: ${what}\n${document.body.textContent}`);
}

export const alertText = () => textOf(document.querySelector('[role=alert]'));

// ── The board ────────────────────────────────────────────────────────────

export interface Tile {
  /** The words on it, which no other tile has. */
  name: string;
  /** The words below the name. */
  note: string;
  isIn: boolean;
  /** The person left it out. A tile can be neither, when it could not be saved. */
  isOut: boolean;
  /** It is in the save, and brings its settings. */
  bringsSettings: boolean;
}

/** The name of a tile. Settings without their app have only the name of it on their tile, and are spoken of as settings. */
function wordsOn(one: HTMLElement): { name: string; note: string } {
  const [name, ...rest] = nameOf(one).split(', ');
  const isAlone = rest[0] === 'settings only';
  return { name: isAlone ? `Settings of ${name}` : name, note: rest.slice(isAlone ? 1 : 0).join(', ') };
}

/** The tiles by name. The list shows also the settings of the system. */
export function tiles(): Map<string, Tile> {
  if (!document.querySelector('[data-tray] [data-tick], [data-tray] section')) { const list = button('List'); if (list) fireEvent.click(list); }
  const found = new Map<string, Tile>();
  for (const one of all('[data-app]')) {
    const { name, note } = wordsOn(one);
    if (found.has(name)) throw new Error(`two tiles have the words "${name}"`);
    found.set(name, { name, note, isIn: !/^(left out|not saved)/.test(note), isOut: note.startsWith('left out'), bringsSettings: !/^(left out|not saved)|without its settings|settings missing/.test(note) });
  }
  return found;
}
const tileButton = (name: string) => all('[data-app]').find((one) => wordsOn(one).name === name)!;

/** Presses the tick of a tile. False when it has none. */
export function flip(name: string): boolean {
  tiles();
  const tick = button(`Save ${name}`);
  if (tick) fireEvent.click(tick);
  return !!tick;
}

export interface Card {
  facts: Record<string, string>;
  /** Undefined for a card without this switch. */
  app?: boolean;
  settings?: boolean | 'some';
  /** What the switch for the settings says beside its name. */
  amount?: string;
  /** What it says about other apps with the same settings. */
  shared?: string;
  text: string;
}

/** Opens the card of a tile, reads it, presses the switch for its settings when that is asked, and closes it. */
export function card(name: string, press?: 'settings'): Card {
  fireEvent.click(tileButton(name));
  const dialog = document.querySelector<HTMLElement>('[role=dialog]')!;
  const app = toggle(/^Save (this app|these settings)/, dialog);
  const settings = toggle(/^Save its settings/, dialog);
  const read: Card = {
    facts: Object.fromEntries(all('dt', dialog).map((term) => [textOf(term), textOf(term.nextElementSibling)])),
    app: app && app.getAttribute('aria-checked') === 'true',
    settings: settings && (settings.dataset.some ? 'some' : settings.getAttribute('aria-checked') === 'true'),
    amount: settings && textOf(settings.closest('label')).replace(/^Save its settings/, ''),
    shared: all('span', dialog).map(textOf).find((text) => /^(Some are s|S)hared with/.test(text)),
    text: textOf(dialog),
  };
  if (press) fireEvent.click(settings!);
  fireEvent.keyDown(dialog, { key: 'Escape' });
  return read;
}

/** "Example A, Example B and 28 more": the full line stands behind the button with the notes. */
const isBrief = (text: string) => / and \d+ more\b/.test(text);

/** What the button of each line says, by the text of the line. Without a button: empty. */
export function lineButtons(): Record<string, string> {
  const more = button(/^\d+ notes?$/);
  if (more) fireEvent.click(more);
  // The dialog comes last on the page, and its lines have the names and the buttons in full.
  const read = Object.fromEntries(all('[role=note]').filter((one) => !isBrief(textOf(one.querySelector('span')))).map((one) => [textOf(one.querySelector('span')), all<HTMLElement>('button', one).map(nameOf).join()]));
  const dialog = document.querySelector('[role=dialog]');
  if (dialog) fireEvent.keyDown(dialog, { key: 'Escape' });
  return read;
}

/** The lines above the name of the file, and what stands behind the button with the notes. */
export function lines(): string[] {
  const shown = all('[role=note]').map((one) => textOf(one.querySelector('span')));
  const more = button(/^\d+ notes?$/);
  if (!more) return shown;
  fireEvent.click(more);
  const dialog = document.querySelector<HTMLElement>('[role=dialog]')!;
  const folded = [...all('[role=note]', dialog).map((one) => textOf(one.querySelector('span'))), ...all('li', dialog).map(textOf)];
  fireEvent.keyDown(dialog, { key: 'Escape' });
  // The first line can stand behind the button a second time, with all of its names or with its own button.
  return [...shown.filter((one) => !folded.includes(one) && !isBrief(one)), ...folded];
}

/** Presses the button of a line, also behind the button with the notes. The text of that line, or undefined without one. */
export function pressLine(isIt: RegExp): string | undefined {
  if (!button(isIt)) { const more = button(/^\d+ notes?$/); if (more) fireEvent.click(more); }
  const press = button(isIt);
  const text = press && textOf(press.closest('[role=note]')?.querySelector('span'));
  if (press) fireEvent.click(press);
  const dialog = document.querySelector('[role=dialog]');
  if (dialog) fireEvent.keyDown(dialog, { key: 'Escape' });
  return text;
}
/** Presses "Save it if it comes back". False when nothing waits. */
export const forgetWaiting = (): boolean => pressLine(/^Save (it|them) if/) !== undefined;
/** What the page says it would write: "Save 3 apps". Null when Save is off. */
export const offers = () => (button('Save')?.disabled ?? true ? null : textOf(document.querySelector('h1')));

// ── The receipt ──────────────────────────────────────────────────────────

export interface Receipt {
  title: string;
  contents: string;
  /** All is in it. */
  hasTick: boolean;
  /** What it could not read, and what it does not know. */
  unknown: string[];
  /** What was there at the look, and is not in the file, with the reason. */
  gone: Record<string, string>;
  /** Settings that are not in it, with the reason. */
  missing: Record<string, string>;
  /** What the person left out, and is not in it. */
  leftOut: string[];
  /** What the person left out, and is in it. */
  stillIn: Record<string, string>;
  notes: string[];
  text: string;
}

export function receipt(): Receipt {
  const root = document.querySelector<HTMLElement>('[data-testid=save-receipt]')!;
  const text = textOf(root);
  const [lacks, still] = ['What this save may lack', 'Left out, and still in the file'].map((label) => root.querySelector(`section[aria-label="${label}"]`));
  const isFound = (term: Element) => /that Endstate found before/.test(textOf(term.closest('details')?.querySelector('summary')));
  const losses = (from: ParentNode | null, isIn = (_: Element) => true) => Object.fromEntries((from ? all('dt', from) : []).filter(isIn).map((term) => [textOf(term).replace(/: $/, ''), textOf(term.nextElementSibling)]));
  // An app that can bring its settings the next time stands under the file, or behind the button for more of them, and in no list.
  const rowsOf = (from: ParentNode) => Object.fromEntries(all('li[data-row]', from).map((one) => { const name = one.querySelector(':scope > span.min-w-0')!; return [textOf(name.firstChild as Element), textOf(name.querySelector('span'))]; }));
  /** What the card behind a button holds. */
  const behind = <T>(name: RegExp, read: (dialog: ParentNode) => T, without: T): T => {
    const press = button(name, root);
    if (!press) return without;
    fireEvent.click(press);
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!;
    const said = read(dialog);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    return said;
  };
  const again = { ...rowsOf(root), ...behind(/^Show \d+ more for you$/, rowsOf, {}) };
  const elsewhere = behind(/^Full list$/, (dialog) => {
    const under = (title: RegExp) => all('details', dialog).filter((one) => title.test(textOf(one.querySelector('summary')))).flatMap((one) => all('li', one).map(textOf));
    return { leftOut: under(/^You left out/), notes: under(/notes? about this save/), text: textOf(dialog as Element) };
  }, { leftOut: [] as string[], notes: [] as string[], text: '' });
  return {
    title: textOf(root.querySelector('h1')), contents: textOf(root.querySelector('[data-testid=save-receipt-contents]')),
    hasTick: root.querySelector('[data-testid=save-whole]') !== null,
    unknown: all('[data-testid=save-unread] > div:first-child > *', root).map(textOf),
    gone: losses(lacks, isFound), missing: { ...losses(lacks, (term) => !isFound(term)), ...again }, leftOut: elsewhere.leftOut, stillIn: losses(still), notes: elsewhere.notes, text: text + elsewhere.text,
  };
}

/** Presses Save and waits. True when the file was written. */
export async function save(): Promise<boolean> {
  const press = button('Save')!;
  fireEvent.click(press);
  await until(() => document.querySelector('[data-testid=save-receipt], [data-testid=save-flow-error]'));
  return document.querySelector('[data-testid=save-receipt]') !== null;
}

/** Back from the receipt to the tiles. */
export async function backToTiles() {
  fireEvent.click(document.querySelector('[data-testid=save-flow-back]')!);
  await until(() => button('Save'));
}

/** The look is over: the board is there, or the screen that says why there is none. */
export const settled = () => until(() => !/^(Finding your apps|Looking at this computer|Waiting for another run of Endstate)$/.test(textOf(document.querySelector('h1'))) && (button('Save') ?? button('Try again') ?? button('Look again')));

/** Presses "Look again" and waits for the new look. */
export async function lookAgain() {
  const press = (button('Look again') ?? button(/^Try again/))!;
  fireEvent.click(press);
  await until(() => !press.isConnected);
  await settled();
}
