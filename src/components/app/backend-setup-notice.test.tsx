import { describe, expect, it } from 'vitest';
import { passwordPart } from './backend-setup-notice';
import type { BackendSetup } from '@/lib/backend-setup';

const NEEDS = '2 programs need a setup that happens once on this computer and needs the administrator password.';
const RIGHT = 'Your account also gets the lasting right to use the service that this sets up.';
const setup = (message: string, driver = 'nix', state: 'can-set-up' | 'blocked' = 'can-set-up'): BackendSetup => ({ state, warning: { code: 'backend_setup_required', message, driver } });
const waiting = [{ id: 'editor', name: 'Editor' }, { id: 'player', name: 'Player' }];

describe('The one-time setup as one line', () => {
  it('counts the apps that need the password', () => {
    expect(passwordPart(setup(NEEDS), waiting)?.note).toBe('At the start. 2 of these apps need it');
    expect(passwordPart(setup(NEEDS), waiting.slice(1))?.note).toBe('At the start. 1 of these apps needs it');
    expect(passwordPart(setup(NEEDS), [])?.note).toBe('At the start. Some settings need it');
  });

  it('says a lasting right in sight, and not only behind a button', () => {
    expect(passwordPart(setup(`${NEEDS} ${RIGHT}`), waiting)?.note).toBe(`At the start. 2 of these apps need it. ${RIGHT}`);
    expect(passwordPart(setup(`${NEEDS} ${RIGHT}`), waiting.slice(1))?.note).toContain(RIGHT);
  });

  it('leaves the question for Chocolatey, and a setup that cannot run, to the box', () => {
    expect(passwordPart(setup('This app comes from Chocolatey.', 'chocolatey'), waiting)).toBeNull();
    expect(passwordPart(setup(NEEDS, 'nix', 'blocked'), waiting)).toBeNull();
    expect(passwordPart({ state: 'none' }, waiting)).toBeNull();
  });
});
