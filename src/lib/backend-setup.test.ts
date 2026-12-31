import { describe, expect, it } from 'vitest';
import { messageParts, readBackendSetup, setupMessage, waitingPrograms, withoutBackendSetup } from './backend-setup';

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

describe('setupMessage', () => {
  const box = (code: string, message: string) => {
    const setup = readBackendSetup([warning(code, message)]);
    if (setup.state === 'none') throw new Error(code);
    return setup;
  };
  const NEEDS = '3 programs need a setup that happens once on this computer and needs the administrator password.';
  const apps = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `app-${index}` }));
  /** Each sentence of the engine about three programs, and what stands there when the screen counts two apps. */
  const SENTENCES: Array<[string, string, string]> = [
    ['backend_setup_required', NEEDS, 'Some apps here need a setup that happens once on this computer and needs the administrator password.'],
    ['backend_setup_manual', `${NEEDS} Run this command in a terminal, then try again: \`example-tool setup --count 3 --once\``,
      'Some apps here need a setup that happens once on this computer and needs the administrator password. Run this command in a terminal, then try again: `example-tool setup --count 3 --once`'],
    ['backend_setup_cancelled', 'The one-time setup was cancelled, so 3 programs were skipped. To finish it, apply again and enter the administrator password.',
      'The one-time setup was cancelled, so the apps that need it were left out. To finish it, apply again and enter the administrator password.'],
    ['backend_setup_not_authorized', 'The one-time setup did not get the administrator password, so 3 programs were skipped. Apply again to enter it, or run this command in a terminal first: `example-tool setup`',
      'The one-time setup did not get the administrator password, so the apps that need it were left out. Apply again to enter it, or run this command in a terminal first: `example-tool setup`'],
    ['backend_setup_blocked', 'A system update waits for a restart, so the one-time setup did not start and 3 programs were skipped. Restart to finish the update, then try again.',
      'A system update waits for a restart, so the one-time setup did not start and the apps that need it were left out. Restart to finish the update, then try again.'],
    ['backend_setup_blocked', 'A downloaded system update waits, so the one-time setup did not start and 3 programs were skipped. Run `sudo dnf5 offline reboot` in a terminal to install the update, or `sudo dnf5 offline clean` to discard it, then try again.',
      'A downloaded system update waits, so the one-time setup did not start and the apps that need it were left out. Run `sudo dnf5 offline reboot` in a terminal to install the update, or `sudo dnf5 offline clean` to discard it, then try again.'],
    ['backend_setup_failed', 'The one-time setup did not finish, so 3 programs were skipped. Run this command in a terminal to see the cause, then try again: `example-tool setup`',
      'The one-time setup did not finish, so the apps that need it were left out. Run this command in a terminal to see the cause, then try again: `example-tool setup`'],
    ['backend_setup_failed', "The system's package repositories could not provide the one-time setup, so 3 programs were skipped. Check the internet connection and that the standard Fedora repositories are enabled, then try again.",
      "The system's package repositories could not provide the one-time setup, so the apps that need it were left out. Check the internet connection and that the standard Fedora repositories are enabled, then try again."],
  ];

  it.each(SENTENCES)('has the number of the engine only while the screen counts as many: %s', (code, message, other) => {
    const setup = box(code, message);
    expect(setupMessage(setup, apps(3))).toBe(message.replace('3 programs', '3 apps'));
    expect(setupMessage(setup, apps(2))).toBe(other);
    for (const count of [0, 1, 4]) expect(setupMessage(setup, apps(count)).replace(/`[^`]*`/g, '')).not.toMatch(/\d/);
  });

  it('reads one program as a number too, and speaks of one app as one', () => {
    const one = box('backend_setup_required', NEEDS.replace('3 programs need', '1 program needs'));
    expect(setupMessage(one, apps(1))).toBe(one.warning.message.replace('1 program', '1 app'));
    expect(setupMessage(one, apps(2))).toMatch(/^Some apps here need a setup /);
    expect(setupMessage(box('backend_setup_required', NEEDS), apps(1))).toMatch(/^An app here needs a setup /);
    expect(setupMessage(one, [])).toMatch(/^Something here needs a setup /);
  });

  it('asks about Chocolatey without a password, and with a number only while the screen counts as many', () => {
    const message = 'Endstate can set it up once. Windows then asks for an administrator\'s yes.';
    const many = `3 apps here come from Chocolatey, a free service that installs apps on Windows. ${message} Without it, these apps are left out and everything else goes on.`;
    const one = `1 app here comes from Chocolatey, a free service that installs apps on Windows. ${message} Without it, this app is left out and everything else goes on.`;
    const says = (engine: string, count: number) => setupMessage(readBackendSetup([{ code: 'backend_setup_required', message: engine, driver: 'chocolatey' }]) as ReturnType<typeof box>, apps(count));
    const other = (start: string) => `${start} from Chocolatey, a free service that installs apps on Windows. ${message} Without it, what comes from Chocolatey is left out and everything else goes on.`;
    expect(says(many, 3)).toBe(many);
    expect(says(one, 1)).toBe(one);
    expect(says(many, 1)).toBe(other('An app here comes'));
    expect(says(one, 2)).toBe(other('Some apps here come'));
    expect(says(many, 0)).toBe(other('Something here comes'));
  });

  it.each([
    ['backend_setup_cancelled', 'Windows did not get an administrator\'s yes, so Chocolatey is not set up and 3 apps are left out. To set it up, apply again and agree when Windows asks.',
      'Windows did not get an administrator\'s yes, so Chocolatey is not set up and the apps that need it are left out. To set it up, apply again and agree when Windows asks.'],
    ['backend_setup_not_authorized', 'A rule of this computer does not allow the setup of Chocolatey, so 1 app is left out. The person who manages this computer can change that.',
      'A rule of this computer does not allow the setup of Chocolatey, so the apps that need it are left out. The person who manages this computer can change that.'],
    ['backend_setup_blocked', 'Endstate sets Chocolatey up through WinGet, and this computer has no WinGet, so 3 apps are left out. Install “App Installer” from the Microsoft Store, then try again.',
      'Endstate sets Chocolatey up through WinGet, and this computer has no WinGet, so the apps that need it are left out. Install “App Installer” from the Microsoft Store, then try again.'],
    ['backend_setup_failed', 'The setup of Chocolatey did not finish, so 3 apps are left out. To see the cause, run this command in a terminal: `example-tool install --count 3`',
      'The setup of Chocolatey did not finish, so the apps that need it are left out. To see the cause, run this command in a terminal: `example-tool install --count 3`'],
  ])('says without a number how the setup of Chocolatey ended: %s', (code, message, other) => {
    expect(setupMessage(box(code, message), apps(2))).toBe(other);
  });

  it('is what the engine says of a setup for settings, which has no number', () => {
    for (const [code, message] of [
      ['backend_setup_required', 'Some settings need a setup that happens once on this computer and needs the administrator password.'],
      ['backend_setup_cancelled', 'The one-time setup was cancelled, so the settings that need it were skipped. To finish it, apply again and enter the administrator password.'],
    ]) expect(setupMessage(box(code, message), [])).toBe(message);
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
  const apps = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `app-${index + 1}`, name: `App ${index + 1}` }));

  it('names the apps that wait for the setup, by id without a name', () => {
    expect(waitingPrograms([{ id: 'editor', name: 'Editor' }, { id: 'player' }])).toEqual({ names: ['“Editor”', '“player”'], more: 0 });
    expect(waitingPrograms([])).toEqual({ names: [], more: 0 });
  });

  it('names at most eight and counts the other names it has', () => {
    const eight = ['“App 1”', '“App 2”', '“App 3”', '“App 4”', '“App 5”', '“App 6”', '“App 7”', '“App 8”'];
    expect(waitingPrograms(apps(8))).toEqual({ names: eight, more: 0 });
    expect(waitingPrograms(apps(11))).toEqual({ names: eight, more: 3 });
  });
});
