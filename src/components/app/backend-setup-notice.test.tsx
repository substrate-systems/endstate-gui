import { describe, expect, it } from 'vitest';
import { renderWithProviders, screen, userEvent, within } from '../../test/test-utils';
import { BackendSetupNotice } from './backend-setup-notice';

const message = 'Two programs need a one-time setup that asks for the administrator password.';
const setup = { state: 'can-set-up' as const, warning: { code: 'backend_setup_required', message, driver: 'nix' } };
const waits = (name: string) => ({ id: name, name });
/** The names are behind the button beside the sentence. */
const seeThem = () => userEvent.setup().click(screen.getByRole('button', { name: `See them: ${message}` }));

describe('BackendSetupNotice', () => {
  it('lists the waiting programs apart from the sentence, each one quoted, in full and on one line', async () => {
    renderWithProviders(<BackendSetupNotice setup={setup} shown={[waits('Photo\n\u202Eeditor'), waits('P'.repeat(300))]} />);
    expect(screen.getByText(message).textContent).toBe(message);
    await seeThem();
    const names = within(screen.getByRole('list', { name: 'Programs that wait for the setup' })).getAllByRole('listitem');
    expect(names.map(name => name.textContent)).toEqual(['“Photo editor”', `“${'P'.repeat(300)}”`]);
  });

  it('counts the names that it leaves out in a line of their own', async () => {
    renderWithProviders(<BackendSetupNotice setup={setup} shown={Array.from({ length: 11 }, (_, index) => waits(`App ${index + 1}`))} />);
    await seeThem();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(9);
    expect(items[8]).toHaveTextContent('and 3 more');
  });

  it('shows no list when the screen counts no app', () => {
    renderWithProviders(<BackendSetupNotice setup={setup} shown={[]} />);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
