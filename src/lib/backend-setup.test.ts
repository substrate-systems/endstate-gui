import { describe, expect, it } from 'vitest';
import { messageParts, readBackendSetup, waitingPrograms, withoutBackendSetup } from './backend-setup';

const warning = (code: string, message = 'Engine sentence.') => ({ code, message, driver: 'nix' });

describe('readBackendSetup', () => {
  it.each([
    ['backend_setup_required', 'can-set-up'],
    ['backend_setup_manual', 'needs-terminal'],
    ['backend_setup_cancelled', 'cancelled'],
    ['backend_setup_not_authorized', 'not-authorized'],
    ['backend_setup_blocked', 'blocked'],
    ['backend_setup_failed', 'failed'],
  ])('reads %s as %s', (code, state) => {
    expect(readBackendSetup([warning('possible_duplicate'), warning(code)])).toEqual({ state, warning: warning(code) });
  });

  it('reads no setup from an engine without these codes, whatever the message says', () => {
    const older = [warning('optional_driver_unavailable', 'Programs need a setup that needs the administrator password.')];
    expect(readBackendSetup(older)).toEqual({ state: 'none' });
    expect(readBackendSetup(undefined)).toEqual({ state: 'none' });
    expect(readBackendSetup([])).toEqual({ state: 'none' });
  });

  it('prefers what happened to the setup over what it still needs', () => {
    expect(readBackendSetup([warning('backend_setup_required'), warning('backend_setup_cancelled')]).state).toBe('cancelled');
    expect(readBackendSetup([warning('backend_setup_manual'), warning('backend_setup_blocked')]).state).toBe('blocked');
  });

  it('leaves the other warnings to the warning list', () => {
    expect(withoutBackendSetup([warning('backend_setup_required'), warning('possible_duplicate')])).toEqual([warning('possible_duplicate')]);
    expect(withoutBackendSetup(undefined)).toEqual([]);
  });
});

describe('messageParts', () => {
  it('cuts out each quoted command', () => {
    expect(messageParts('Run `tool one` to install, or `tool two` to discard.')).toEqual([
      { text: 'Run ', command: false },
      { text: 'tool one', command: true },
      { text: ' to install, or ', command: false },
      { text: 'tool two', command: true },
      { text: ' to discard.', command: false },
    ]);
  });

  it('ends with the command when the message does', () => {
    expect(messageParts('Run this command: `tool one`')).toEqual([
      { text: 'Run this command: ', command: false },
      { text: 'tool one', command: true },
    ]);
  });

  it('keeps a message with an unpaired backtick as it is', () => {
    expect(messageParts('A stray ` mark.')).toEqual([{ text: 'A stray ` mark.', command: false }]);
  });
});

describe('waitingPrograms', () => {
  const rows = (count: number) => Array.from({ length: count }, (_, index) => (
    { id: `app-${index + 1}`, name: `App ${index + 1}`, reason: 'backend_unavailable' }
  ));

  it('names only the programs that wait for the setup, by id without a name', () => {
    expect(waitingPrograms([
      { id: 'editor', name: 'Editor', reason: 'backend_unavailable' },
      { id: 'browser', name: 'Browser', reason: 'missing' },
      { id: 'player', reason: 'backend_unavailable' },
    ])).toEqual({ names: ['“Editor”', '“player”'], more: 0 });
  });

  it('names at most eight and counts the other names it has', () => {
    const eight = ['“App 1”', '“App 2”', '“App 3”', '“App 4”', '“App 5”', '“App 6”', '“App 7”', '“App 8”'];
    expect(waitingPrograms(rows(8))).toEqual({ names: eight, more: 0 });
    expect(waitingPrograms(rows(11))).toEqual({ names: eight, more: 3 });
  });

  it('is empty when the run names no program', () => {
    expect(waitingPrograms(undefined)).toEqual({ names: [], more: 0 });
    expect(waitingPrograms([{ id: 'editor', name: 'Editor', reason: 'filtered' }])).toEqual({ names: [], more: 0 });
  });
});
