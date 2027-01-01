import { screen, userEvent } from './test-utils';

/** What a person does on the pages of an undo. */

/** Starts the undo that is on screen: of apps, of settings, or of a restore that stopped. */
export const UNDO = /^Undo( this setup| the settings| \d+ apps?)?$/;
export const pressUndo = async () => userEvent.click(await screen.findByRole('button', { name: UNDO }));
/** The way off the page of an undo: "Back", or "Done" after something went back. */
export const wayOut = (): HTMLElement => screen.queryByTestId('setup-flow-back') ?? screen.getByRole('button', { name: 'Done' });

const namesOf = (apps: string) => Array.from(document.querySelectorAll(`[data-testid="undo-apps"] ${apps}`)).map((app) => app.getAttribute('aria-label')!);
/** The apps that the undo on screen would remove, by the names that the person reads. */
export const leaving = (): string[] => namesOf('[data-app]:not([data-look="gone"])');
/** The apps that an undo removed, by name. */
export const gone = (): string[] => namesOf('[data-look="gone"]').map((name) => name.replace(/, removed$/, ''));
