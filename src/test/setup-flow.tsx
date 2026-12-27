import { screen, userEvent, within } from './test-utils';

/** What a person does on the screens of "Set up this computer". */

const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));

/** Opens a save of the first page. `key` is the name of its file. */
export const openSetup = (key: string) => userEvent.click(within(screen.getByTestId(`profile-card-${key}`)).getAllByRole('button')[0]);

/** The one button that starts the run. It is there once Endstate has looked. */
export const startButton = () => screen.findByTestId('setup-flow-apply');
export const install = async () => userEvent.click(await startButton());

export const settingsSwitch = () => screen.findByRole('switch', { name: 'Bring the settings' });
/** Turns the settings on or off, which looks at this computer again. */
export const bringSettings = async () => { await userEvent.click(await settingsSwitch()); await startButton(); };

/** Opens the details behind one line about the setup, for example its settings. */
export const openPart = (text: RegExp) => press(new RegExp(`^See them: .*${text.source}`, text.flags));
export const closeDialog = () => userEvent.keyboard('{Escape}');

/** Every app on its own row, with its packages and sources. */
export const showList = () => press('List');
/** The names of the groups that the list has, with their counts. */
export const groups = () => screen.getAllByRole('region').map((group) => group.getAttribute('aria-label'));
export const rowOf = (name: string) => screen.getAllByRole('button', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, `) })[0].closest('li')!;
/** The name of the tick of an app, also of one that the person gets themselves, and of one that a run only looks for. */
export const isTickOf = (name: string) => (label: string) => [`Install “${name}”`, `Keep “${name}” in this setup`, `Look for “${name}”`].includes(label);
export const tickOf = (name: string) => screen.queryByRole('checkbox', { name: isTickOf(name) });
/** The counts below the apps, such as "2 ready". */
export const counts = () => within(screen.getByRole('group', { name: /this setup|result/i })).getAllByRole('button').map((count) => count.textContent);

/** The heading of the page. */
export const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
/** Each fact and note on the row of an app, as the person reads it. */
export const factsOf = (name: string) => Array.from(rowOf(name).querySelector('[data-app]')!.parentElement!.querySelectorAll('span.block'))
  .filter((line) => !line.querySelector('span.block')).flatMap((line) => line.textContent!.split('\n')).filter(Boolean);
/** Takes the tick of apps away, or gives it back. */
export const tick = async (...names: string[]) => { for (const name of names) await userEvent.click(tickOf(name)!); };
/** The line of the settings. A note of the engine can be about settings too, and has a button of its own. */
export const SETTINGS_LINE = /^See them: (?!Endstate |Some settings\b.* do not come along).*settings?\b/i;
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

/** Does one of the things that a save on the first page offers behind its button. */
export async function aboutSave(key: string, action: string) {
  await userEvent.click(screen.getByTestId(`save-more-${key}`));
  await userEvent.click(await screen.findByRole('button', { name: action }));
}
