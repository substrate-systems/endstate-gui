import { describe, expect, it } from 'vitest';
import { renderWithProviders, screen, within } from '../../test/test-utils';
import { BackendSetupNotice } from './backend-setup-notice';

const message = 'Two programs need a one-time setup that asks for the administrator password.';
const setup = { state: 'can-set-up' as const, warning: { code: 'backend_setup_required', message, driver: 'nix' } };
const waits = (name: string) => ({ id: name, name, reason: 'backend_unavailable' });

describe('BackendSetupNotice', () => {
  it('lists the waiting programs apart from the sentence, each one quoted, short and on one line', () => {
    renderWithProviders(<BackendSetupNotice setup={setup} rows={[waits('Photo\n\u202Eeditor'), waits('P'.repeat(300))]} />);

    const names = within(screen.getByRole('list', { name: 'Programs that wait for the setup' })).getAllByRole('listitem');
    expect(names.map(name => name.textContent)).toEqual(['“Photo editor”', `“${'P'.repeat(79)}…”`]);
    expect(screen.getByText(message).textContent).toBe(message);
  });

  it('counts the names that it leaves out in a line of their own', () => {
    renderWithProviders(<BackendSetupNotice setup={setup} rows={Array.from({ length: 11 }, (_, index) => waits(`App ${index + 1}`))} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(9);
    expect(items[8]).toHaveTextContent('and 3 more');
  });

  it('shows no list when the run names no program', () => {
    renderWithProviders(<BackendSetupNotice setup={setup} />);
    expect(screen.queryByRole('list')).toBeNull();
  });
});
