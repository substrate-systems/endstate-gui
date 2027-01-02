/** Each drawn state of "Set up this computer", in the whole app with an invented computer: what a person reads in it, and what they can do. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { capabilitiesOf, type FakeSetup } from './test/fake-setup-engine';
import { engine, finished, installSetup, openSetup, removeSetup, startButton, switchSettingsOn } from './test/setup-app';
import { heading } from './test/setup-flow';
import { cleanup, screen, within } from './test/test-utils';
import type { ApplyAction } from './types';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

const app = (name: string, rest: Partial<ApplyAction> = {}): ApplyAction =>
  ({ id: name.toLowerCase(), ref: `Example.${name}`, driver: 'winget', name, status: 'to_install', reason: 'missing', ...rest });
const here = (name: string) => app(name, { status: 'present', reason: 'already_installed' });
const manual = (name: string) => app(name, { ref: null, driver: 'manual', status: 'skipped', reason: 'manual_required', manual: { verifyPath: `C:\\Programs\\${name}.exe`, instructions: `Download ${name} from its maker, and open the file.`, launch: `https://${name.toLowerCase()}.example/download` } });
const mapped = (name: string, mapping: Record<string, unknown>, rest: Partial<ApplyAction> = {}) =>
  app(name, { ref: null, driver: 'nix', status: 'skipped', reason: mapping.reason as string, mapping: { sourceId: `winget:Example.${name}`, ...mapping } as ApplyAction['mapping'], ...rest });
const licensed = (name: string) => mapped(name, { class: 'exact', requiresUnfree: true, reason: 'unfree_consent_required' }, { ref: `Example.${name}` });
const replaced = (name: string) => mapped(name, {
  class: 'unsupported', reason: 'unsupported_on_linux',
  suggestions: [{ id: 'sable', name: 'Sable', facts: { what: 'Paint and draw', lose: 'You lose your colour themes' } }, { id: 'cedar', name: 'Cedar', facts: { what: 'Draws lines' } }],
});
const behind = (name: string, outcome: 'no_match' | 'not_needed') => mapped(name, { class: 'unsupported', outcome, reason: 'unsupported_on_linux', note: `The maker has ${name} for Windows only.` });

const onLinux = { capabilities: capabilitiesOf({ os: 'linux' }) };
const onWindows = { capabilities: capabilitiesOf({ os: 'windows' }) };
const begin = async (setup: FakeSetup, rest: Parameters<typeof installSetup>[1] = {}) => {
  installSetup(setup, rest);
  return openSetup(App);
};
/** The counts below the apps. */
const counts = (name = 'In this setup') => within(screen.getByRole('group', { name })).getAllByRole('button').map(({ textContent }) => textContent);
/** The line below the heading. */
const line = () => screen.getByRole('heading', { level: 1 }).nextElementSibling?.textContent;
const buttons = () => within(screen.getByTestId('step-buttons')).getAllByRole('button').map(({ textContent }) => textContent);
/** What a person reads in it, without the letters that stand for a missing icon. */
const read = (part: HTMLElement) => {
  const copy = part.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[aria-hidden]').forEach((one) => one.remove());
  return copy.textContent;
};
const press = (name: string | RegExp) => screen.getByRole('button', { name });

afterEach(removeSetup);

describe('until Install', () => {
  it('setup-looking: has the apps of the save at once, each waiting until the engine spoke of it, and no number', async () => {
    let goOn = () => {};
    const pause = new Promise<void>((resolve) => { goOn = resolve; });
    installSetup({ apps: [app('Browser'), app('Player')] }, { pause: (command) => (command === 'apply' ? pause : undefined) });
    await openSetup(App, { looks: false });
    expect(await screen.findByRole('heading', { name: 'Looking at this computer' })).toBeVisible();
    expect(line()).toMatch(/^From fresh-pc/);
    expect(line()).not.toMatch(/ of /);
    expect(screen.getByText(/^Which( of the \d+)? apps are already here\?$/).parentElement).toHaveTextContent('Nothing is installed yet');
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
    goOn();
    await screen.findByText('The setup is ready to look at');
  });

  it('setup-windows: says how many apps are ready, from which save, and offers the settings in a box', async () => {
    await begin({ apps: [app('Browser'), app('Player'), here('Editor')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }] }, onWindows);
    expect(heading()).toBe('2 apps are ready to install');
    expect(line()).toMatch(/^From fresh-pc/);
    expect(counts()).toEqual(['2 ready', '1 already here']);
    expect(screen.getByRole('switch', { name: /^Bring back / })).not.toBeChecked();
    expect(screen.getByText(/Off until you turn it on/)).toBeVisible();
    expect(buttons()[0]).toBe('Install 2 apps');
  });

  it('setup-windows-settings: says after the switch how many apps bring their settings, and that yours are kept', async () => {
    const user = await begin({ apps: [app('Browser'), app('Player')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }] }, onWindows);
    await switchSettingsOn(user);
    expect(screen.getByRole('switch', { name: /^Bring back / })).toBeChecked();
    expect(line()).toMatch(/1 brings its settings$/);
    expect(screen.getByText(/Yours are kept for undo/)).toBeVisible();
    await user.click(press(/^See the settings/));
    expect(within(await screen.findByRole('dialog')).getByRole('checkbox', { name: /^Browser/ })).toBeChecked();
  });

  it('setup-linux: counts what comes, what asks something and what stays, and Install takes only what is ready', async () => {
    await begin({ apps: [app('Browser', { driver: 'nix' }), replaced('Painter'), licensed('Chat'), manual('Drawer'), behind('Panel', 'not_needed')] }, onLinux);
    expect(heading()).toBe('1 app is ready to install');
    expect(counts()).toEqual(['1 ready', '1 needs a replacement', '1 licence to accept', '1 to get yourself', '1 stays behind']);
    expect(buttons().slice(0, 2)).toEqual(['Install 1 app', 'Choose 1 replacement']);
  });

  it('setup-app: has a card beside the app with what it is, where it comes from and the switch that leaves it out', async () => {
    const user = await begin({ apps: [app('Browser', { description: 'Shows pages', publisher: 'Example Works' } as Partial<ApplyAction>), app('Player')] }, onWindows);
    await user.click(press(/^Browser/));
    const card = await screen.findByRole('dialog', { name: 'Browser' });
    expect(card).toHaveTextContent('Shows pages');
    expect(card).toHaveTextContent('Winget');
    await user.click(within(card).getByRole('switch', { name: 'Install this app' }));
    // The rest of the page is behind the card.
    await user.keyboard('{Escape}');
    expect(heading()).toBe('1 app is ready to install');
  });

  it('setup-list: has every app with its name and its tick, below the title of its count', async () => {
    const user = await begin({ apps: [app('Browser', { driver: 'nix' }), app('Player', { driver: 'nix' }), replaced('Painter')] }, onLinux);
    await user.click(press('List'));
    expect(line()).toBe('Click an app to open it');
    expect(within(screen.getByRole('region', { name: 'Ready, 2' })).getAllByRole('checkbox')).toHaveLength(2);
    expect(within(screen.getByRole('region', { name: 'Need a replacement, 1' })).queryByRole('checkbox')).toBeNull();
  });

  it('setup-list: has a choice of kinds once the save has tools beside its apps, and shows only the chosen kind', async () => {
    const user = await begin({ apps: [app('Browser'), app('Runtime', { kind: 'tool' } as Partial<ApplyAction>)] }, onWindows);
    await user.click(press('List'));
    const kinds = within(screen.getByRole('group', { name: 'What to show' }));
    expect(kinds.getAllByRole('button').map(({ textContent }) => textContent)).toEqual(['Everything', 'Apps', 'Tools and libraries']);
    await user.click(kinds.getByRole('button', { name: 'Tools and libraries' }));
    expect(screen.getByRole('checkbox', { name: 'Install “Runtime”' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Install “Browser”' })).toBeNull();
  });

  it('setup-choose: asks about one app at a time, with what each option gives and takes', async () => {
    const user = await begin({ apps: [replaced('Painter'), replaced('Sketcher')] }, onLinux);
    await user.click(press('Choose 2 replacements'));
    expect(heading()).toBe('What should replace Painter?');
    expect(screen.getByText('1 of 2')).toBeVisible();
    const [first, second] = within(screen.getByRole('group', { name: 'Options for “Painter”' })).getAllByRole('button');
    expect(first).toHaveTextContent('Suggested');
    expect(first).toHaveAccessibleDescription(/You lose your colour themes/);
    expect(second).not.toHaveTextContent('Suggested');
    expect(buttons()).toEqual(['Overview', 'Don’t install', 'Let Endstate choose the last 2']);
    await user.click(second);
    expect(heading()).toBe('What should replace Sketcher?');
  });

  it('setup-licence: accepts a licence only with the button that says so', async () => {
    const accepted = { ...licensed('Chat'), status: 'to_install', reason: 'missing', mapping: { sourceId: 'winget:Example.Chat', class: 'exact', requiresUnfree: true } } as ApplyAction;
    const user = await begin({ apps: [licensed('Chat')], file: 'one file' }, {
      ...onLinux,
      // The engine has the choices from the file where the app keeps them.
      before: () => { if (/"allowUnfree":true/.test(JSON.stringify(engine.saved))) engine.setup = { ...engine.setup, apps: [accepted] }; },
    });
    await user.click(press('Go through 1 licence'));
    expect(heading()).toBe('Install Chat?');
    expect(buttons()).toEqual(['Overview', 'Don’t install', 'Accept and install']);
    await user.click(press('Accept and install'));
    await vi.waitFor(() => expect(heading()).toBe('1 app is ready to install'));
  });

  it('setup-yourself: has a page of its own for the apps that the person gets, each with the way to it', async () => {
    const user = await begin({ apps: [app('Browser', { driver: 'nix' }), manual('Drawer')] }, onLinux);
    await user.click(press('1 to get yourself'));
    await user.click(press('See how to get them'));
    expect(heading()).toBe('Get these yourself');
    expect(screen.getByText(/Download Drawer from its maker, and open the file/)).toBeVisible();
    expect(press(/^Open the website of “Drawer”/)).toBeEnabled();
    await user.click(press('Done'));
    expect(heading()).toBe('1 app is ready to install');
  });

  it('setup-behind: says why each app stays, under the reason that it shares with others', async () => {
    const user = await begin({ apps: [app('Browser', { driver: 'nix' }), behind('Panel', 'not_needed'), behind('Drawer', 'no_match')] }, onLinux);
    await user.click(press('2 stay behind'));
    await user.click(press('See why'));
    expect(heading()).toBe('These stay behind');
    expect(within(screen.getByRole('region', { name: 'Linux doesn’t need these' })).getByText(/^Panel/)).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('setup-nothing-new: says that everything is here, and leads nowhere but out', async () => {
    await begin({ apps: [here('Browser'), here('Player')] }, onWindows);
    expect(heading()).toBe('Every app is already here');
    expect(line()).toMatch(/^This computer has all 2 apps from /);
    expect(counts()).toEqual(['2 already here']);
    expect(buttons()[0]).toBe('Done');
    expect(screen.queryByTestId('setup-flow-apply')).toBeNull();
  });

  it('small-setup: keeps the counts and the way on in sight of a small window', async () => {
    const [width, height] = [window.innerWidth, window.innerHeight];
    Object.assign(window, { innerWidth: 800, innerHeight: 600 });
    try {
      await begin({ apps: [app('Browser', { driver: 'nix' }), replaced('Painter'), licensed('Chat')] }, onLinux);
      expect(counts()).toEqual(['1 ready', '1 needs a replacement', '1 licence to accept']);
      expect(startButton()).toBeEnabled();
    } finally {
      Object.assign(window, { innerWidth: width, innerHeight: height });
    }
  });
});

describe('what a person has to know of extensions and tools before Install', () => {
  const EXTENSION = { kind: 'vscode', name: 'example.lint', version: '1.0.0', status: 'can_install', shop: 'vscode' };
  const TOOL = { kind: 'npm', name: 'example-grep', version: '1.0.0', status: 'can_install', reason: 'shop_not_asked', shop: 'npm' };
  const on = (os: string) => ({ capabilities: capabilitiesOf({ os, features: { restoreFilter: { manifestEntries: '_manifest' }, captureNames: true, additions: true } }) });
  const SETTINGS = [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }];
  const TRUST = /Take (it|them) only from a save you trust/;
  const part = (id: string) => document.querySelector(`[data-part="${id}"]`)?.textContent ?? '';
  const TELLS = /An undo leaves [^.]* here/g;
  const told = () => document.body.textContent?.match(TELLS) ?? [];

  it('says it on the line with a switch, and on the one without', async () => {
    await begin({ apps: [app('Browser')], additions: [EXTENSION, TOOL] }, on('linux'));
    expect(part('additions')).toMatch(/^Install 1 extensionTake it only from a save you trust\. example-grep 1\.0\.0 stays off until you choose it$/);
    expect(told()).toEqual([]);
    removeSetup();
    cleanup();
    await begin({ apps: [app('Browser')], additions: [TOOL, { ...TOOL, name: 'example-notes' }] }, on('linux'));
    expect(part('additions')).toMatch(/^2 tools stay off until you choose themTake them only from a save you trust/);
  });

  it('does not say it where nothing can be installed', async () => {
    await begin({ apps: [app('Browser')], additions: [{ ...TOOL, status: 'by_hand', reason: 'other_source' }] }, on('linux'));
    expect(part('additions')).not.toBe('');
    expect(part('additions')).not.toMatch(TRUST);
  });

  it('says once on Windows what an undo leaves, for the kinds that are chosen', async () => {
    const user = await begin({ apps: [app('Browser')], modules: SETTINGS, additions: [EXTENSION, TOOL] }, on('windows'));
    expect(told()).toEqual(['An undo leaves apps and extensions here']);
    expect(part('additions')).toMatch(TELLS);
    // With settings it stands with the other words about undo.
    await switchSettingsOn(user);
    expect(told()).toEqual(['An undo leaves apps and extensions here']);
    expect(part('settings')).toMatch(/Yours are kept for undo\. An undo leaves apps and extensions here$/);
    await user.click(screen.getByRole('switch', { name: 'Install 1 extension' }));
    expect(told()).toEqual([]);
  });
});

describe('the run and its end', () => {
  const item = (name: string, status: string) => ({ event: 'item', id: `Example.${name}`, driver: 'winget', status, reason: null, name });
  const card = () => screen.getAllByRole('status').map(read);
  const tiles = () => within(screen.getByRole('group', { name: 'Apps' })).getAllByRole('button').map((one) => one.getAttribute('aria-label'));

  it('setup-installing: has every app in its place, dark until it came, and the one at work in the card', async () => {
    const user = await begin({ apps: [app('Browser'), app('Player'), here('Editor')] }, {
      ...onWindows, hold: new Promise(() => {}), alterEvents: (_command, args, events) => (args.includes('--dry-run') ? events : [item('Browser', 'installing'), item('Browser', 'installed'), item('Player', 'installing')]),
    });
    await user.click(startButton());
    await screen.findByText('1 of 2 apps');
    expect(heading()).toBe('Setting up this computer');
    expect(tiles()).toEqual(['Browser, done', 'Player, at work', expect.stringMatching(/^Editor, already here/)]);
    // setup-windows-asks: Endstate cannot see the window of Windows, so it only says that one may come.
    expect(card()).toContain('PlayerInstalling from Winget. Windows may ask for your yes');
    // A run has no way back until it ends.
    expect(screen.queryByTestId('setup-flow-back')).toBeNull();
    expect(screen.queryByRole('button', { name: /Pause/ })).toBeNull();
  });

  it('setup-steps: has the steps below the card, the newest first, with their times', async () => {
    const user = await begin({ apps: [app('Browser'), app('Player')] }, {
      ...onWindows, hold: new Promise(() => {}), alterEvents: (_command, args, events) => (args.includes('--dry-run') ? events : [item('Browser', 'installed'), item('Player', 'installing')]),
    });
    await user.click(startButton());
    await screen.findByText('1 of 2 apps');
    await user.click(press('Show the steps'));
    const rows = within(screen.getByRole('region', { name: 'Steps' })).getAllByRole('listitem').map(({ textContent }) => textContent);
    expect(rows).toEqual([expect.stringMatching(/^\d\d:\d\d.*Player/), expect.stringMatching(/^\d\d:\d\d.*Browser/)]);
    expect(press('Hide the steps')).toBeVisible();
  });

  const isLive = (command: string, args: string[]) => command === 'apply' && !args.includes('--dry-run');
  /** The first run installs the browser and then breaks off, without an answer. */
  const breaksOff = async () => {
    let runs = 0;
    const breaks = (command: string, args: string[]) => isLive(command, args) && runs === 1;
    const apps = [app('Browser'), app('Player'), app('Studio'), here('Editor')];
    const user = await begin({ apps, file: 'one file' }, {
      ...onWindows,
      alter: (command, args, data) => (breaks(command, args) ? undefined : data),
      alterEvents: (command, args, events) => (breaks(command, args) ? [item('Browser', 'installed'), item('Player', 'installing')] : events),
      fail: (command, args) => {
        if (isLive(command, args)) runs += 1;
        if (!breaks(command, args)) return null;
        engine.setup = { ...engine.setup, apps: engine.setup.apps.map((one) => (one.id === 'browser' ? here('Browser') : one)) };
        return { code: 'INTERNAL_ERROR', message: 'The disk is full.' };
      },
    });
    await user.click(startButton());
    await screen.findByRole('heading', { name: 'The setup did not finish' });
    return user;
  };
  const live = () => engine.runs.filter(([command, ...args]) => isLive(command, args));

  it('setup-stopped: says how far it came, and carries on with the apps that did not come', async () => {
    const user = await breaksOff();
    expect(line()).toBe('1 of 3 apps is here. The other 2 are waiting');
    expect(counts('What came before it stopped')).toEqual(['1 installed', '2 ready', '1 already here']);
    expect(buttons().slice(0, 2)).toEqual(['Carry on with 2 apps', 'See what happened']);
    // The reason, and what can go back, stand behind a button.
    await user.click(press('See what happened'));
    const what = within(screen.getByRole('dialog', { name: 'What happened' }));
    expect(what.getByText('The disk is full.')).toBeVisible();
    expect(what.getByTestId('way-back')).toHaveTextContent('A part of it may be done');
    expect(within(what.getByRole('region', { name: 'Steps' })).getAllByRole('listitem')).toHaveLength(2);
    await user.keyboard('{Escape}');

    await user.click(press('Carry on with 2 apps'));
    await finished();
    // The same setup starts at once, with the same lists, and the engine leaves alone what is here.
    expect(live()).toHaveLength(2);
    expect(live()[1]).toEqual(live()[0]);
    expect(heading()).toBe('4 apps are ready to use');
    expect(counts('The result')).toEqual(['2 installed', '2 already here']);
  });

  it('goes back to the choices from a run that stopped, with a new look', async () => {
    const user = await breaksOff();
    await user.click(press('Back to your choices'));
    await screen.findByText('The setup is ready to look at');
    expect(heading()).toBe('2 apps are ready to install');
    expect(counts()).toEqual(['2 ready', '2 already here']);
  });

  const ends = async (setup: FakeSetup, system: Parameters<typeof installSetup>[1] = onWindows, settings = false) => {
    const user = await begin(setup, system);
    if (settings) await switchSettingsOn(user);
    await user.click(startButton());
    await finished();
    return user;
  };

  it('setup-done: has the count, the marks and the way out, and nothing of settings that nobody asked for', async () => {
    await ends({ apps: [app('Browser'), here('Editor')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'] }] });
    expect(heading()).toBe('2 apps are ready to use');
    expect(line()).toBe('The setup did all that you asked');
    expect(counts('The result')).toEqual(['1 installed', '1 already here']);
    expect(buttons()[0]).toBe('Done');
    // Only settings can go back on Windows, and none came.
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    expect(screen.queryByText(/settings stayed/i)).toBeNull();
    expect(screen.getByTestId('way-back')).toHaveTextContent('The apps stay, and you can remove them in the Windows settings');
    // Once, at the end of the page.
    expect(screen.getByText('Not in a save: documents, photos, mail, browser bookmarks, browser passwords and app licences. Copy them before you erase the old computer')).toBeVisible();
  });

  it('setup-left-for-you: has a row for the app that failed, and the licences behind the main button', async () => {
    await ends({ apps: [app('Browser'), app('Player'), licensed('Studio')], ends: { player: { status: 'failed', reason: 'install_failed', message: 'exit code 7' } } }, onLinux);
    expect(line()).toBe('The other one waits here until you choose');
    expect(counts('The result')).toEqual(['1 installed', '1 didn’t install', '1 licence to accept']);
    const row = within(screen.getByRole('region', { name: 'Left for you' })).getByRole('listitem');
    expect(row).toHaveTextContent('PlayerIt could not be installed');
    expect(within(row).getByRole('button', { name: 'Try again: Player' })).toBeVisible();
    expect(buttons()[0]).toBe('Go through 1 licence');
    expect(press('Later')).toBeVisible();
  });

  it('setup-not-all: says what each app ran into, with the button that helps', async () => {
    await ends({ apps: [app('Browser'), app('Player'), app('Studio')], ends: { player: { status: 'failed', reason: 'install_failed', message: 'exit code 7' }, studio: { status: 'failed', reason: 'user_denied', message: 'No.' } } });
    expect(line()).toBe('1 didn’t install, 1 did not get your yes');
    expect(counts('The result')).toEqual(['1 installed', '2 left for you']);
    const rows = within(screen.getByRole('region', { name: 'Left for you' })).getAllByRole('listitem').map(read);
    expect(rows).toEqual(['PlayerIt could not be installedTry again', 'StudioIt did not get your yes in WindowsAsk again']);
  });

  it('setup-settings-missing: says that some settings did not come back, and what helps', async () => {
    await ends({ apps: [app('Browser'), app('Player')], modules: [{ id: 'apps.browser', name: 'Browser', owners: ['browser'], open: true }] }, onWindows, true);
    expect(heading()).toBe('2 apps are ready to use');
    expect(line()).toBe('Some settings did not come back');
    const row = within(screen.getByRole('region', { name: 'Left for you' })).getByRole('listitem');
    expect(row).toHaveTextContent('BrowserIt was open, so its settings did not come back. Close it first');
    expect(within(row).getByRole('button', { name: 'Try again: Browser' })).toBeVisible();
  });

  it('setup-restart: says it once for all apps that need it, and which button of Windows does it', async () => {
    const restart = { status: 'installed', rebootRequired: true } as const;
    await ends({ apps: [app('Browser'), app('Player'), app('Studio')], ends: { player: restart, studio: restart } });
    expect(heading()).toBe('1 app is ready to use');
    expect(line()).toBe('Restart the computer to finish 2 apps. Choose Restart, not Shut down');
    expect(counts('The result')).toEqual(['1 installed', '2 need a restart']);
    expect(screen.queryByRole('region', { name: 'Left for you' })).toBeNull();
    expect(buttons()[0]).toBe('Done');
  });
});
