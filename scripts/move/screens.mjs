// Reads and presses the screens of the installed app, by the words and the roles that a person or a screen reader meets.
// Every press is a click of the WebDriver on something that is in sight. No command of the app is called for one.
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { sleep, waitUntil } from '../linux-webdriver.mjs';

export const MINUTE = 60_000;

// What a script in the page needs: whether something is in sight, and what it is called. The app keeps the pages that a
// person left in the document, so a search without `visible` finds their buttons too.
const HELPERS = `
  const flat = (text) => (text ?? '').replace(/\\s+/g, ' ').trim();
  const visible = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
  const named = (element) => flat(element.getAttribute('aria-label')
    ?? (element.getAttribute('aria-labelledby') ? element.getAttribute('aria-labelledby').split(' ').map((id) => document.getElementById(id)?.textContent).join(' ') : element.innerText || element.textContent));
  const all = (selector, from = document) => [...from.querySelectorAll(selector)].filter(visible);
  const free = (element) => !element.disabled && element.getAttribute('aria-disabled') !== 'true';
`;

const BUTTONS = 'button:not([role])';
const pattern = (words) => (words instanceof RegExp ? words : new RegExp(`^${words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));

// The names of all that is in sight and fits `selector`.
export const namesOf = (session, selector) => session.read(`${HELPERS} return all(arguments[0]).map(named);`, selector);

// The first free one with this name. It is brought into sight, as a person scrolls to it.
const findNamed = (session, selector, words) => session.findBy(`${HELPERS}
  const found = all(arguments[0]).find((element) => free(element) && new RegExp(arguments[1], arguments[2]).test(named(element)));
  found?.scrollIntoView({ block: 'center' });
  return found ?? null;`, selector, pattern(words).source, pattern(words).flags);

// Clicks what `find` finds. Something can move or cover it between the two, and then the click did nothing and the next one counts.
export const clickOn = (session, what, find, timeoutMs = MINUTE) => waitUntil(what, async () => {
  const element = await find();
  if (!element) return false;
  await session.click(element).catch((error) => {
    // Nobody knows whether any other failed click arrived, so it is not repeated. A failed search is.
    throw /click intercepted|stale element|not interactable/.test(error.message) ? error : Object.assign(error, { final: true });
  });
  return true;
}, { timeoutMs, stopOn: (error) => error.final });

export const press = (session, words, { selector = BUTTONS, timeoutMs = MINUTE } = {}) =>
  clickOn(session, `${selector} with the name ${words}`, () => findNamed(session, selector, words), timeoutMs);

export const pressTestId = (session, id, timeoutMs = MINUTE) => clickOn(session, `the element ${id}`, () => session.testId(id), timeoutMs);

export const headingOf = (session) => session.read(`${HELPERS} return named(all('h1')[0] ?? document.body);`);
// The heading with the line below it, where a result says what went wrong.
export const titleOf = (session) => session.read(`${HELPERS} const title = all('h1')[0]; return { heading: title ? named(title) : '', line: flat(title?.nextElementSibling?.innerText) };`);
const statusOf = (session) => session.read(`${HELPERS} return all('[role=status]').map((element) => flat(element.textContent)).join(' | ');`);

// The headings of a page on which the app gave up.
const STOPPED = /went wrong|Nothing was done|couldn.t look/i;
const stopped = async (session) => Object.assign(new Error(`the app says: ${(await session.pageText()).slice(0, 1500)}`), { final: true });

// Waits for one of the headings, and ends at once at one that says that the app stopped.
export async function waitForHeading(session, words, { timeoutMs }) {
  let heading = '';
  return waitUntil(`the heading ${words}`, async () => {
    heading = await headingOf(session);
    if (STOPPED.test(heading)) throw await stopped(session);
    return words.test(heading) && heading;
  }, { timeoutMs, intervalMs: 1000, stopOn: (error) => error.final }).catch((error) => {
    throw new Error(`${error.message}${error.final ? '' : `. The heading is "${heading}"`}`);
  });
}

// ── The setup ──────────────────────────────────────────────────────────────────────────────────────────────────

const LOOKED = 'The setup is ready to look at';

// Waits until the engine has looked at this computer. A press starts a look a moment later, so `after` runs first and
// the old answer has that moment to go away.
export async function lookedAgain(session, after = async () => {}) {
  await after();
  await sleep(1500);
  await waitUntil('the look at this computer', async () => {
    if (STOPPED.test(await headingOf(session))) throw await stopped(session);
    return (await statusOf(session)).includes(LOOKED);
  }, { timeoutMs: 20 * MINUTE, intervalMs: 1000, stopOn: (error) => error.final });
}

// The page for Set up: the save that the person just opened, or the card with this id. Returns the id of the card, because
// the app marks a save as just opened only until the person looks into it.
export async function openSave(session, card = null) {
  const findCard = 'const card = all("li[data-testid]").find((one) => (arguments[0] ? one.dataset.testid === arguments[0] : one.dataset.new));';
  const id = await waitUntil('the save on the page "Set up from what?"', () => session.read(`${HELPERS} ${findCard} return card?.dataset.testid;`, card), { timeoutMs: 5 * MINUTE });
  const button = await waitUntil('the button of the save', () => session.findBy(`${HELPERS} ${findCard} return (card && all('button', card).find(free)) ?? null;`, id));
  await lookedAgain(session, () => session.click(button));
  return id;
}

// The button that installs, or null when there is nothing to do.
export const installButton = (session) => session.findBy(`${HELPERS} return all('[data-testid=setup-flow-apply]').find(free) ?? null;`);

// The list of the apps: each group with its title, and each app with all that its row says. `spoken` is its name and where
// it stands for a screen reader. An app with an answered question stays in the group of the question, wherever it stands.
export async function readList(session, label) {
  if (!(await namesOf(session, '[aria-pressed=true]')).includes('List')) await press(session, 'List');
  return session.read(`${HELPERS}
    const legend = document.querySelector('[role=group][aria-label="' + arguments[0] + '"]');
    return {
      groups: all('[data-tray] section[aria-label]').map((section) => ({
        title: section.getAttribute('aria-label'),
        rows: all('li', section).map((row) => {
          const name = flat(row.querySelector('[data-app]').innerText);
          return { key: row.querySelector('[data-app]').dataset.app, name, spoken: named(row.querySelector('[data-app]')), says: flat(row.innerText).replace(name, '').trim() };
        }),
      })),
      counts: legend ? all('b', legend).map((count) => Number(count.textContent)) : [],
      words: legend ? flat(legend.innerText) : '',
    };`, label);
}

export const isOn = async (session, words) => session.read(`${HELPERS}
  const found = all('[role=switch]').find((element) => named(element) === arguments[0]);
  return found ? found.getAttribute('aria-checked') === 'true' : null;`, words);

// Every row behind "See them" of the settings: its name, what it says, and whether it is ticked. A row that cannot come has no tick.
export async function readSettings(session) {
  await clickOn(session, 'the button "See them" of the settings', () => session.findBy(`${HELPERS} return all('[data-part=settings] button[aria-label^="See them: "]').find(free) ?? null;`));
  const rows = await waitUntil('the list of the settings', () => session.read(`${HELPERS}
    const dialog = all('[role=dialog]')[0];
    return dialog && all('[data-testid^=config-module-selector] :is(p, label) > span:first-child', dialog).map((span) => {
      const name = flat(span.firstChild.textContent);
      const tick = span.parentElement.htmlFor && document.getElementById(span.parentElement.htmlFor);
      return { name, ticked: tick ? tick.getAttribute('aria-checked') === 'true' : null, says: [...span.parentElement.querySelectorAll('span')].map((one) => flat(one.innerText).replace(name, '')).join(' ').trim() };
    });`));
  await session.press('\uE00C');
  await waitUntil('the dialog to close', async () => (await namesOf(session, '[role=dialog]')).length === 0);
  return rows;
}

// The name of a program stands in quotation marks, because a setup can write any text there.
const QUESTION = /^(?:What replaces|Install part of|Install|Accept the licence of) “(.+)”\?$/;

// Goes through the questions one by one. `answerFor(name)` gives the name of an option as a RegExp, 'leave out', or
// nothing for "Decide later". Returns each question for `questionProblems`.
export async function answerQuestions(session, start, answerFor) {
  const asked = [];
  await press(session, start);
  let last;
  for (;;) {
    const heading = await waitUntil('the next question', async () => {
      const now = await headingOf(session);
      return now !== last && now;
    });
    const name = QUESTION.exec(heading)?.[1];
    if (!name) break;
    last = heading;
    const options = await session.read(`${HELPERS} return all('[role=radio]').map((one) => ({ name: named(one), marked: one.getAttribute('aria-checked') === 'true', says: flat(one.closest('label')?.innerText) }));`);
    const answer = answerFor(name);
    const taken = answer instanceof RegExp ? options.find((option) => answer.test(option.name)) : undefined;
    asked.push({ name, licence: heading.startsWith('Accept the licence'), marked: options.filter(({ marked }) => marked).map((option) => option.name), says: taken?.says ?? '' });
    if (!answer) {
      await press(session, 'Decide later');
    } else if (answer === 'leave out') {
      await press(session, 'Leave it out');
    } else {
      if (!taken) throw new Error(`no option ${answer} for ${name}. The page has: ${options.map((option) => option.name).join(', ')}`);
      await press(session, taken.name, { selector: '[role=radio]' });
      await press(session, /^(Use |Accept the licence and install$)/);
    }
  }
  await lookedAgain(session);
  return asked;
}

export async function runSetup(session) {
  await clickOn(session, 'the button that installs', () => installButton(session));
  await waitUntil('the result of the setup', async () => {
    if (STOPPED.test(await headingOf(session))) throw await stopped(session);
    return (await namesOf(session, '[role=group][aria-label="The result"]')).length > 0;
  }, { timeoutMs: 75 * MINUTE, intervalMs: 2000, stopOn: (error) => error.final });
}

// Lets the app look whether what the setup brought is here. Returns all that the result of that check says.
export async function checkSetup(session) {
  await press(session, 'Check it');
  return waitUntil('the result of the check', () => session.read(`${HELPERS} return flat(all('section[aria-label="Check of this setup"]')[0]?.innerText);`), { timeoutMs: 5 * MINUTE, intervalMs: 1000 });
}

// Presses one of the two buttons for an undo, "Undo changes" on the page "Set up from what?" or "Undo this setup" on a
// result, and goes through to that page. A setup with nothing to put back can be in the way of the newest one that has
// something: the app then offers "Go on", which passes it. Returns the title of the end.
export async function undo(session, button) {
  await press(session, button, { timeoutMs: 2 * MINUTE });
  let go;
  do {
    await sleep(1500);
    const question = await waitForHeading(session, /^Undo .+\?$|^Nothing|^Settings that have to wait$|can.t undo/, { timeoutMs: 10 * MINUTE });
    go = (await namesOf(session, '[data-testid=step-buttons] button')).find((name) => /^(Undo|Go on)/.test(name));
    console.log(`    the screen: ${question} The button: ${go ?? 'none'}`);
    if (!go) throw new Error(`the app offers no undo: ${(await session.pageText()).slice(0, 1500)}`);
    await press(session, go);
  } while (go === 'Go on');
  const end = await waitForHeading(session, /^Undo finished$|^Partly undone$|^Nothing |^Undo ran into/, { timeoutMs: 20 * MINUTE });
  console.log(`    the screen: ${end}`);
  await press(session, /^(Done|Leave it)$/);
  return end;
}

// ── The save ───────────────────────────────────────────────────────────────────────────────────────────────────

const TICKS = '[role=checkbox][data-tick]';

// Leaves out every app and takes only the ones whose name fits. Returns the names that fit each of `names`.
export async function takeOnly(session, names) {
  await press(session, 'List');
  while ((await namesOf(session, 'button')).includes('Turn all off')) await press(session, 'Turn all off');
  const found = [];
  for (const name of names) {
    const own = (await namesOf(session, TICKS)).filter((tick) => new RegExp(name).test(tick.replace(/^Save /, '')));
    for (const tick of own.slice(0, 1)) await press(session, tick, { selector: TICKS });
    found.push(own);
  }
  return found;
}

// What the save says below the apps about a computer with Linux.
export const readLinux = (session) => session.read(`${HELPERS} return flat(all('[role=group][aria-label="On Linux"]')[0]?.innerText);`);

// ── What stays when something goes wrong ───────────────────────────────────────────────────────────────────────

// The logs of the engine, wherever this install keeps them. Nothing else of the state goes along: a backup holds files of a person.
function copyLogs(from, to, depth = 3) {
  if (!existsSync(from)) return;
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name === 'logs') cpSync(join(from, entry.name), join(to, `logs-${depth}`), { recursive: true });
    else if (depth > 0) copyLogs(join(from, entry.name), to, depth - 1);
  }
}

export async function keepEvidence(session, folder, name, stateFolder) {
  mkdirSync(folder, { recursive: true });
  try {
    writeFileSync(join(folder, `${name}.png`), await session.screenshot());
    writeFileSync(join(folder, `${name}.txt`), await session.pageText());
  } catch (error) {
    console.log(`    no picture of the window: ${error.message}`);
  }
  copyLogs(stateFolder, folder);
}
