import { expect } from 'vitest';
import { fireEvent, screen, userEvent, waitFor, within } from './test-utils';

/** What a person does on the screens of "Set up this computer". */

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

/** Opens a save of the first page. `key` is the name of its file. */
export const openSetup = (key: string) => userEvent.click(within(screen.getByTestId(`profile-card-${key}`)).getAllByRole('button')[0]);

/** The page after a look stands. The look stays on the screen until all of that page is built. */
export const pageStands = () => waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull());

/** The one button that starts the run. It is there once Endstate has looked. */
export const startButton = () => screen.findByTestId('setup-flow-apply');
export const install = async () => userEvent.click(await startButton());

/** The switch of the settings. Its name says how many come back. */
export const SETTINGS_SWITCH = /^Bring back /;
export const settingsSwitch = () => screen.findByRole('switch', { name: SETTINGS_SWITCH });
/** Turns the settings on or off, which looks at this computer again. */
export const bringSettings = async () => { await userEvent.click(await settingsSwitch()); await startButton(); await pageStands(); };

/** The box of a part of the setup, with its switch and all that it says. */
export const boxOf = (title: string | RegExp) => screen.getByText(title).closest<HTMLElement>('[data-part]')!;

/** Opens the details behind one line or box of the setup, for example its settings. */
// nosemgrep: ep-word-search-js -- names of this app's own buttons in a test, not free text
export const openPart = (text: RegExp) => press(new RegExp(`^See (?:them|the settings|the files|the places): .*${text.source}`, text.flags));
export const closeDialog = () => userEvent.keyboard('{Escape}');

/** Every app with its name, and with its tick. */
export const showList = async () => userEvent.click(await screen.findByRole('button', { name: 'List' }));
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const countsNow = () => screen.queryByRole('group', { name: /this setup|result/i });
/** The counts stand below the icons. A person who has the list open goes there and comes back. */
export function atCounts<T>(read: () => T): T {
  const isList = !countsNow();
  if (isList) click('Icons');
  const result = read();
  if (isList) click('List');
  return result;
}
/** The rows of the apps on the pages of the counts, as they stood there: each with its packages, its source and its reason. */
export function rowsBy(isWanted: (count: string) => boolean = () => true): HTMLElement[] {
  return atCounts(() => {
    const inGroup = (name: string) => within(screen.getByRole('group', { name }));
    for (const count of within(countsNow()!).getAllByRole('button')) {
      fireEvent.click(count);
      // The way to the page stands in the line below the heading. What is turned off has a button that turns it on instead.
      const way = within(screen.getByRole('heading', { level: 1 }).parentElement!).queryByRole('button', { name: /^See / });
      if (way) { fireEvent.click(way); break; }
      fireEvent.click(count);
    }
    // Every app is turned off, and that count has no page.
    if (!screen.queryByRole('group', { name: 'What to show' })) return [];
    const pages = inGroup('What to show').getAllByRole('button').map((one) => one.textContent!).filter(isWanted);
    const rows = pages.flatMap((page) => {
      fireEvent.click(inGroup('What to show').getByRole('button', { name: page }));
      return Array.from(document.querySelectorAll('[data-testid=setup-topic] li:has([data-app])')).map((row) => row.cloneNode(true) as HTMLElement);
    });
    click('Done');
    return rows;
  });
}
/** The row of one app. */
export function rowOf(name: string): HTMLElement {
  const app = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:, |$)`);
  const row = rowsBy().find((one) => app.test(one.querySelector('[data-app]')!.getAttribute('aria-label')!));
  if (!row) throw new Error(`no row for ${name}`);
  return row;
}
/** The name of the tick of an app, also of one that the person gets themselves, and of one that a run only looks for. */
export const isTickOf = (name: string) => (label: string) => [`Install “${name}”`, `Keep “${name}” in this setup`, `Look for “${name}”`].includes(label);
export const tickOf = (name: string) => screen.queryByRole('checkbox', { name: isTickOf(name) });
/** The counts below the apps, such as "2 ready". */
export const counts = () => atCounts(() => within(countsNow()!).getAllByRole('button').map((count) => count.textContent));

/** How the apps differ from those of the save, as the line below the heading says it. */
export const differences = () => atCounts(() => document.querySelector('[data-app-differences]')?.textContent ?? null);

/** The heading of the page. */
export const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
/** Each fact and note on the row of an app, as the person reads it. */
export const factsOf = (name: string) => Array.from(rowOf(name).querySelectorAll('span.block'))
  .filter((line) => !line.querySelector('span.block') && !line.closest('[aria-hidden]')).flatMap((line) => line.textContent!.split('\n')).filter(Boolean);
/** Takes the tick of apps away, or gives it back. */
export const tick = async (...names: string[]) => { for (const name of names) await userEvent.click(tickOf(name)!); };
/** The button for the settings. A note of the engine can be about settings too, and has a button of its own. */
export const SETTINGS_LINE = /^See the settings: |^See them: (?!Endstate |Some settings\b.* do not come along).*settings?\b/i;
/** Opens the list of the settings, where each has its own tick. */
export const openSettings = () => press(SETTINGS_LINE);
/** Does something in the list of the settings, and closes it. */
export async function inSettings<T>(act: () => T | Promise<T>): Promise<T> {
  await openSettings();
  const result = await act();
  await closeDialog();
  return result;
}
/** The settings in the list, with their ticks. One without a tick cannot come. */
export const settingTicks = () => inSettings(() => Object.fromEntries(screen.getAllByRole('checkbox').map((box) => [box.closest('div')!.textContent, (box as HTMLButtonElement).dataset.state === 'checked'])));

/** Opens the card of a save, from its row in the list. `key` is the name of its file. */
export async function openAbout(key: string): Promise<HTMLElement> {
  await userEvent.click(within(screen.getByTestId(`profile-card-${key}`)).getByRole('button', { name: /^About / }));
  return screen.findByRole('dialog');
}
/** Does one of the things that a person can do with the file of a save. */
export const aboutSave = async (key: string, action: string) => userEvent.click(within(await openAbout(key)).getByRole('button', { name: action }));
