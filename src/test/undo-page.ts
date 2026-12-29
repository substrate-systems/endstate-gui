import { screen, userEvent } from './test-utils';

/** What a person does on the pages of an undo. */

/** Starts the undo that is on screen: of apps, of settings, or of a restore that stopped. */
export const UNDO = /^Undo( this setup| the settings| \d+ apps?| \d+ settings?)?$/;
export const pressUndo = async () => userEvent.click(await screen.findByRole('button', { name: UNDO }));

const namesOf = (apps: string) => Array.from(document.querySelectorAll(`[data-testid="undo-apps"] ${apps}`)).map((app) => app.getAttribute('aria-label')!);
/** The apps that the undo on screen would remove, by the names that the person reads. */
export const leaving = (): string[] => namesOf('[data-app]:not([data-look="out"])');
/** The apps that an undo removed, by name. */
export const gone = (): string[] => namesOf('[data-look="out"]').map((name) => name.replace(/, removed$/, ''));
