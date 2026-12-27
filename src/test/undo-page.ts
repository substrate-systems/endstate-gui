import { screen, userEvent, within } from './test-utils';

/** What a person does on the pages of an undo. */

/** Starts the undo that is on screen: of apps, of settings, or of a restore that stopped. */
export const UNDO = /^Undo( this setup| the settings| \d+ apps?| \d+ settings?)?$/;
export const pressUndo = async () => userEvent.click(await screen.findByRole('button', { name: UNDO }));

/** The apps that the undo on screen would remove, by the names that the person reads. */
export function leaving(): string[] {
  const list = screen.queryByRole('list', { name: 'Apps that leave' });
  return list ? within(list).getAllByRole('listitem').map((item) => item.lastElementChild!.textContent!) : [];
}
