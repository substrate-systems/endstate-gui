import { describe, expect, it } from 'vitest';
import { oneTimePart } from './backend-setup-notice';
import type { BackendSetup } from '@/lib/backend-setup';

const NEEDS = '2 programs need a setup that happens once on this computer and needs the administrator password.';
const RIGHT = 'Your account also gets the lasting right to use the service that this sets up.';
const setup = (message: string, driver = 'nix', state: 'can-set-up' | 'blocked' = 'can-set-up'): BackendSetup => ({ state, warning: { code: 'backend_setup_required', message, driver } });
const waiting = [{ id: 'editor', name: 'Editor' }, { id: 'player', name: 'Player' }];

describe('The one-time setup as one line', () => {
  it('counts the apps that need the password', () => {
    expect(oneTimePart(setup(NEEDS), waiting)?.note).toBe('At the start. 2 of these apps need it');
    expect(oneTimePart(setup(NEEDS), waiting.slice(1))?.note).toBe('At the start. 1 of these apps needs it');
    expect(oneTimePart(setup(NEEDS), [])?.note).toBe('At the start. Some settings need it');
  });

  it('says a lasting right in sight, and not only behind a button', () => {
    expect(oneTimePart(setup(`${NEEDS} ${RIGHT}`), waiting)?.note).toBe(`At the start. 2 of these apps need it. ${RIGHT}`);
    expect(oneTimePart(setup(`${NEEDS} ${RIGHT}`), waiting.slice(1))?.note).toContain(RIGHT);
  });

  it('says for Chocolatey that Install sets it up, and asks for no password', () => {
    const part = oneTimePart(setup('This app comes from Chocolatey.', 'chocolatey'), waiting.slice(1));
    expect(part?.text).toBe('Chocolatey is set up first');
    expect(part?.note).toBe('Install does it. 1 of these apps comes from it');
  });

  it('leaves a setup that cannot run to the box', () => {
    expect(oneTimePart(setup(NEEDS, 'nix', 'blocked'), waiting)).toBeNull();
    expect(oneTimePart({ state: 'none' }, waiting)).toBeNull();
  });
});
