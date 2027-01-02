import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ConfigResolution } from '@/types';
import type { ApplyResult } from '../intent/setup-flow';
import type { AppRow } from './app-rows';
import { SetupFinished } from './setup-finished';
import { useShowDetails } from '@/lib/use-show-details';

vi.mock('@/lib/use-show-details', () => ({ useShowDetails: vi.fn(() => false) }));

const set = (moduleId: string, status: string, reason?: string) => ({
  captureId: `capture-${moduleId}`, moduleId, configSetId: 'default', resolution: 'direct', targetCandidates: [], migrationPath: [], resolvedTargets: [], label: '', message: '', remediation: null, status, reason,
}) as unknown as ConfigResolution;

type Rest = Partial<Parameters<typeof SetupFinished>[0]>;
const finished = (result: Partial<ApplyResult>, isNews = () => true, rows: AppRow[] = [], ranModules = ['apps.notes', 'apps.mail'], rest: Rest = {}) => render(
  <SetupFinished
    rows={rows} system="Linux" ranModules={ranModules} moduleNames={new Map([['apps.notes', 'Note Stack'], ['apps.mail', 'Mail Box']])} isNews={isNews} declinedSetup={false} blocked={false}
    result={{ success: true, installed: 0, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [], ...result }}
    onApply={vi.fn()} onTryAgain={vi.fn()} onChooseMore={vi.fn()} onLookAgain={vi.fn()} onDone={vi.fn()} undoes={null} onWindows={false} canRemoveApps {...rest}
  />,
);

it('shows no result for settings that the run was not about', async () => {
  finished({ configResolutions: [set('apps.notes', 'restored'), set('apps.mail', 'skipped', 'restore_filtered')] });
  await userEvent.click(screen.getByRole('button', { name: /^See them: / }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getAllByText(/Note Stack/).length).toBeGreaterThan(0);
  expect(dialog.queryByText(/Mail Box/)).toBeNull();
});

it('has every file with its state, and the words of the engine, only when the person asked for details', async () => {
  const event = (file: string, restoreStatus: string) => ({ kind: 'restore', app: file, file, name: `Note Stack · ${file}`, module: 'apps.notes', restoreStatus });
  const result = {
    configResolutions: [{ ...set('apps.mail', 'rolled_back', 'commit_failed'), message: 'The engine says why.' }],
    appEvents: [event('a.conf', 'restored'), event('b.conf', 'failed')],
  } as unknown as Partial<ApplyResult>;
  const left = [{ names: ['Mail Box', 'Note Stack'], isPart: true, why: 'Set up again to try once more.' }];
  const open = async () => {
    finished(result, undefined, undefined, undefined, { left });
    await userEvent.click(screen.getByRole('button', { name: 'See them: What happened to the other settings' }));
  };
  await open();
  const dialog = () => within(screen.getByRole('dialog'));
  expect(dialog().getAllByRole('listitem').map((line) => line.textContent)).toEqual(['Note Stack“a.conf” came back']);
  expect(dialog().queryByRole('button', { name: /Every file|Configuration details/ })).toBeNull();
  cleanup();

  vi.mocked(useShowDetails).mockReturnValue(true);
  await open();
  for (const name of ['Every file', 'Configuration details']) await userEvent.click(dialog().getByRole('button', { name }));
  expect(dialog().getByText(/b\.conf/)).toBeVisible();
  expect(dialog().getByText('The engine says why.')).toBeVisible();
  vi.mocked(useShowDetails).mockReturnValue(false);
});

it('says what Endstate could not read when it made the save', async () => {
  finished({ unread: { apps: [{ source: 'flatpak', ref: 'org.example.Draw', name: 'Draw' }] } });
  await userEvent.click(screen.getByRole('button', { name: /^See them: Some apps or settings may be missing from this save/ }));
  expect(within(screen.getByRole('dialog')).getByRole('listitem')).toHaveTextContent('DrawEndstate could not read this app, so it is not in the save. It is from Flatpak.');
});

describe('what stays in the save after a run', () => {
  const scope = { everyApp: true, selectedModules: ['apps.notes'] } as unknown as ApplyResult['scope'];
  const stay = (moduleId: string | undefined, path: string, reason = 'no_place_on_this_system') => ({ moduleId, path, reason, message: `The reason of ${path}.` });
  const line = (name: RegExp) => screen.queryByRole('button', { name });

  it('is one line, with each app and each reason in its list', async () => {
    finished({ scope, staying: [stay('apps.notes', 'a.xml'), stay('apps.notes', 'b.xml'), stay(undefined, 'files/x.ini')] });
    await userEvent.click(line(/^See them: Keep this save: some settings stay in it/)!);
    expect(within(screen.getByRole('dialog')).getAllByRole('listitem').map((one) => one.textContent)).toEqual(['Note StackThe reason of a.xml.The reason of b.xml.', 'files/x.iniThe reason of files/x.ini.']);
  });

  it('names the app when it is one', () => {
    finished({ scope, staying: [stay('apps.notes', 'a.xml')] });
    expect(line(/^See them: Keep this save: some settings of Note Stack stay in it/)).toBeVisible();
  });

  it('is not said of settings that the run was not about', () => {
    finished({ scope, staying: [stay('apps.chat', 'a.xml')] });
    expect(line(/stay/)).toBeNull();
    cleanup();
    finished({ staying: [stay('apps.notes', 'a.xml')] });
    expect(line(/stay/)).toBeNull();
  });

  it('is said of files that a save only keeps after every run, also one without settings', () => {
    for (const run of [{}, { scope }]) {
      const chat = { ...app('installed'), name: 'Chat Room' };
      finished({ ...run, staying: [stay('apps.chat', 'a.xml', 'kept_only')] }, undefined, [chat], undefined, { settings: [{ id: 'apps.chat', owners: ['installed'] }] });
      const row = within(screen.getByRole('region', { name: 'Left for you' })).getByRole('listitem');
      expect(row).toHaveTextContent('Chat RoomKeep this save: it has files of this app that a setup does not bring back');
      expect(within(row).queryByRole('button')).toBeNull();
      // Nothing is left to do, and nothing was asked for that did not come.
      expect(screen.getByText('The setup did all that you asked')).toBeVisible();
      cleanup();
      finished({ ...run, staying: [stay('apps.chat', 'a.xml', 'kept_only'), stay('apps.map', 'b.xml', 'kept_only')] });
      expect(line(/^See them: Keep this save: it has files of some apps that a setup does not bring back/)).toBeVisible();
      cleanup();
    }
  });

  it('leaves the run called done in part only when something is left to do', () => {
    const rows = [app('installed')];
    const run = (reason: string) => finished({ scope, outcome: 'partial', actions: TWICE, staying: [stay('apps.notes', 'a.xml', reason)] }, undefined, rows);
    run('save_again');
    expect(screen.getByText(/Not all of it is done/)).toBeVisible();
    cleanup();
    for (const reason of ['not_saved', 'kept_only']) {
      run(reason);
      expect(screen.queryByText(/Not all of it is done/)).toBeNull();
      cleanup();
    }
    // The engine warns of the same settings too, and that is no reason of its own.
    const warnings = [{ code: 'config_not_carried', message: 'Endstate cannot bring the settings files of Note Stack to Linux, so they stay in the save.' }];
    finished({ scope, outcome: 'partial', actions: TWICE, warnings, staying: [stay('apps.notes', 'a.xml')] }, undefined, rows);
    expect(screen.getByText('The setup did all that you asked')).toBeVisible();
  });
});

it('has no line for settings when the run left out all of them', () => {
  finished({ configResolutions: [set('apps.mail', 'skipped', 'restore_filtered')] });
  expect(screen.queryByRole('button', { name: /^See them: / })).toBeNull();
});

it('says nothing of the settings when the run was about none', () => {
  const settings = [{ id: 'text-size', moduleId: 'apps.notes', status: 'skipped', reason: 'restore_disabled' }] as unknown as ApplyResult['settings'];
  const { unmount } = finished({ settings }, undefined, [], []);
  expect(document.body).not.toHaveTextContent(/settings/i);
  unmount();
  finished({ settings });
  expect(screen.getByRole('button', { name: 'See them: What happened to the settings' })).toBeVisible();
});

it('shows a warning of the run once, and not when the screen says it in its own place', () => {
  const warnings = [{ code: 'example_note', message: 'The engine says something.' }];
  const { unmount } = finished({ warnings });
  expect(screen.getByRole('button', { name: /^See them: / })).toBeVisible();
  unmount();
  finished({ warnings }, () => false);
  expect(screen.queryByRole('button', { name: /^See them: / })).toBeNull();
});

const app = (group: AppRow['group']): AppRow => ({ key: group, name: `App ${group}`, group, lines: [], action: { id: group, status: 'installed' } } as unknown as AppRow);
const failedSetting = { kind: 'restore', app: 'notes', phase: 'restore', status: 'failed', restoreStatus: 'failed' } as unknown as ApplyResult['appEvents'][number];
const TWICE = [{ id: 'notes', status: 'installed', entries: [{ id: 'notes', status: 'installed' }, { id: 'memo', status: 'skipped', reason: 'duplicate_package' }] }] as unknown as ApplyResult['actions'];

it.each<[string, Partial<ApplyResult>, AppRow['group'][], string]>([
  ['a setting did not come back', { appEvents: [failedSetting] }, ['installed'], 'Some settings did not come back'],
  ['Endstate took a setting back', { configResolutions: [set('apps.notes', 'rollback_failed')] }, ['installed', 'self'], 'Some settings did not come back'],
  ['the run left settings alone because they would do harm', { warnings: [{ code: 'restore_entries_not_selected', message: 'This run does not restore these settings of Note Stack.', moduleId: 'apps.notes' }] }, ['installed'], 'Some settings did not come back'],
  ['the engine reports an error', { success: false, error: { code: 'X', message: 'It stopped.' } }, ['installed'], 'Not all of it is done'],
  ['an app comes with another one, and settings of the setup do not come', { outcome: 'partial', actions: TWICE, warnings: [{ code: 'config_not_carried', message: 'Some settings stay behind.' }] }, ['installed'], 'Not all of it is done'],
  ['the engine calls it done in part, and no app says why', { outcome: 'partial' }, ['installed'], 'Not all of it is done'],
  ['the engine calls it done in part, and an app waits', { outcome: 'partial' }, ['installed', 'replace'], '1 other is left for you'],
  ['the person gets an app themselves', { outcome: 'partial' }, ['installed', 'replace', 'self'], '2 others are left for you'],
  ['an app needs the one-time setup', { outcome: 'partial' }, ['installed', 'setup'], '1 other needs the one-time setup first'],
  ['two apps need the one-time setup, and one waits for a choice', { outcome: 'partial' }, ['installed', 'setup', 'setup', 'licence'], '2 others need the one-time setup first'],
  ['an app did not install, and neither came a setting', { appEvents: [failedSetting] }, ['installed', 'failed'], 'Some settings did not come back'],
  ['Endstate put a setting back after a problem', { configResolutions: [set('apps.notes', 'rolled_back')] }, ['installed'], 'Some settings did not come back'],
  ['the engine left settings out because their app was open, and another app is left', { settings: [{ id: 'text-size', moduleId: 'apps.notes', status: 'skipped', reason: 'app_running' }] as unknown as ApplyResult['settings'] }, ['installed', 'self'], 'Some settings did not come back'],
  ['an installer reported a problem, and the app is here', {}, ['installed', 'flawed'], 'Installed with a problem'],
  ['an app waits for a restart', {}, ['installed', 'restart'], 'Restart the computer to finish 1 app'],
  ['the person said no to an installer', {}, ['installed', 'noyes'], '1 did not get your yes'],
  ['nobody knows how one app ended', {}, ['installed', 'unclear'], 'Without an answer'],
  ['nobody knows the end', { outcome: 'unknown' }, ['installed'], 'A part of it may be done'],
])('claims no complete setup when %s', (_, result, groups, says) => {
  finished(result, undefined, groups.map(app));
  expect(screen.getByText(says)).toBeVisible();
  expect(screen.queryByText('The setup did all that you asked')).toBeNull();
});

it('says that a setup did all that was asked only of a real one', () => {
  const { unmount } = finished({ outcome: 'preview', dryRun: true }, undefined, [app('installed')]);
  expect(screen.queryByText('The setup did all that you asked')).toBeNull();
  unmount();
  finished({ outcome: 'complete' }, undefined, [app('installed')]);
  expect(screen.getByText('The setup did all that you asked')).toBeVisible();
});

it('did all that was asked when it left alone only settings that the person did not choose', () => {
  finished({ outcome: 'complete', warnings: [{ code: 'restore_entries_not_selected', message: 'This run does not restore these settings of Clock.', moduleId: 'desktop.clock' }] }, undefined, [app('installed')]);
  expect(screen.getByText('The setup did all that you asked')).toBeVisible();
  expect(screen.getByText('This run does not restore these settings of Clock')).toBeVisible();
});

it('did all that was asked when the engine passed only what comes with another app, and says how many did not come', async () => {
  const behind = { ...app('behind'), action: { id: 'printer', status: 'skipped', reason: 'unsupported_on_linux' } } as unknown as AppRow;
  const actions = [...TWICE!, behind.action];
  const { unmount } = finished({ outcome: 'partial', actions: TWICE }, undefined, [app('installed')]);
  expect(screen.getByText('The setup did all that you asked')).toBeVisible();
  unmount();
  finished({ outcome: 'partial', actions }, undefined, [app('installed'), behind]);
  expect(screen.getByText('1 app did not come')).toBeVisible();
  expect(screen.queryByText(/did all that you asked/)).toBeNull();
  cleanup();
  // The engine could not say of this one before the run, and says nothing new.
  finished({ outcome: 'partial', actions }, undefined, [app('installed'), { ...behind, group: 'unknown', note: 'Flatpak is not here; get it with `example get flatpak`' }]);
  expect(screen.queryByText(/Not all of it is done|did all that you asked/)).toBeNull();
  expect(screen.getByText('1 app did not come')).toBeVisible();
  // Its count leads to the reason.
  await userEvent.click(screen.getByRole('button', { name: '1 stays behind' }));
  await userEvent.click(screen.getByRole('button', { name: 'See why' }));
  expect(screen.getByText('example get flatpak').tagName).toBe('CODE');
  cleanup();
  finished({ outcome: 'partial', actions }, undefined, [app('installed'), app('failed'), app('self'), { ...behind, group: 'unknown' }]);
  expect(screen.getByText('1 didn’t install', { selector: 'p' })).toBeVisible();
  expect(screen.getByRole('button', { name: '1 stays behind' })).toBeVisible();
  cleanup();
  // What the person left out was not asked for.
  finished({ outcome: 'complete' }, undefined, [app('installed'), app('out')]);
  expect(screen.getByText('The setup did all that you asked')).toBeVisible();
  cleanup();
  finished({ outcome: 'partial', configResolutions: [set('apps.other', 'skipped', 'restore_filtered')] }, undefined, [app('installed')]);
  expect(screen.getByText('Not all of it is done')).toBeVisible();
});

it('did not do all that was asked when something that the person ticked did not come back', () => {
  const left = [{ names: ['Note Stack'], isPart: false, needs: 'its app' as const }];
  finished({ outcome: 'partial', configResolutions: [set('apps.notes', 'skipped', 'restore_filtered')] }, undefined, [app('installed')], undefined, { left });
  expect(screen.getByText('Some settings did not come back')).toBeVisible();
  expect(screen.getByText(/^Settings of Note Stack did not come back, because you left that app out\./)).toBeVisible();
  expect(screen.queryByText(/did all that you asked/)).toBeNull();
  cleanup();
  // Also when the engine calls the run complete, and says nothing of these settings.
  finished({ outcome: 'complete' }, undefined, [app('installed')], undefined, { left });
  expect(screen.queryByText(/did all that you asked/)).toBeNull();
});

it('gives the reason of the engine for settings that it holds back once, and not among the notes too', () => {
  const warnings = [{ code: 'restore_entries_not_selected', message: 'This run does not restore these settings of Note Stack.', moduleId: 'apps.notes' }];
  finished({ outcome: 'complete', warnings }, undefined, [app('installed')], undefined, { left: [{ names: ['Note Stack'], isPart: false, why: warnings[0].message }] });
  expect(screen.getByText('Settings of Note Stack did not come back. This run does not restore these settings of Note Stack.')).toBeVisible();
  expect(screen.queryByText(warnings[0].message)).toBeNull();
});

describe('a file of the setup itself at a place of an app', () => {
  const said = '“/home/user/.notes/a.conf” is left out, because the settings of an app go to the same place and come first. It stays in the setup.';
  const warning = { code: 'restore_entry_beside_module', target: '/home/user/.notes/a.conf', message: '/home/user/.notes/a.conf is not restored, because an app of this setup has its settings at that place. It stays in the setup.', terminalHint: 'Run the command again with --restore-filter _manifest.' };
  const result: Partial<ApplyResult> = { outcome: 'partial', warnings: [warning] };

  it('is one line, with its place behind it and never the option', async () => {
    finished(result, undefined, [app('installed')], undefined, { left: [{ names: ['“a.conf”'], isPart: false, isFiles: true, why: 'The settings of an app of this setup go to the same place, and they come first.', says: [[said]], places: [warning.target] }] });
    expect(document.querySelectorAll('[data-part]')).toHaveLength(1);
    expect(screen.getByText('Some settings did not come back')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: /^See them: “a\.conf” did not come back/ }));
    expect(within(screen.getByRole('dialog')).getByText(said)).toBeVisible();
    expect(document.body).not.toHaveTextContent('--restore-filter');
  });

  it('is a note as long as no line says it, and the run is then not done in full', () => {
    finished(result, undefined, [app('installed')]);
    expect(screen.getByText(said)).toBeVisible();
    expect(screen.getByText('Not all of it is done')).toBeVisible();
    expect(document.body).not.toHaveTextContent('--restore-filter');
  });
});

describe('more than two things to say', () => {
  const left: Rest['left'] = [{ names: ['Mail Box'], isPart: false, why: 'Start it once, then set up again.' }];
  const versions: Rest['versions'] = [{ name: 'Note Stack', came: ['5.1'], left: ['4.2'], folders: [], advice: [], canChoose: true }];
  const ownLeft = [{ type: 'copy', source: './demo.conf', target: '/home/user/demo.conf' }];
  const result = { configResolutions: [set('apps.notes', 'restored')], warnings: [{ code: 'example_note', message: 'The engine says something.' }] };
  const lines = () => screen.getAllByRole('button', { name: /^See them: / }).map((button) => button.parentElement!.textContent!.replace(/See them$/, ''));

  it('stand in two lines, first what did not come back, with everything in the list of the other', async () => {
    finished(result, undefined, [app('installed')], undefined, { left, versions, ownLeft });
    expect(document.querySelectorAll('[data-part]')).toHaveLength(2);
    expect(screen.getByText('Settings of Mail Box did not come back. Start it once, then set up again.')).toBeVisible();
    expect(lines()).toEqual(['4 more things to knowSaved versions of settings, files this setup writes itself, notes, settings']);
    await userEvent.click(screen.getByRole('button', { name: 'See them: 4 more things to know' }));
    const dialog = within(screen.getByRole('dialog', { name: 'More about this setup' }));
    expect(dialog.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
      'Note Stack: the settings of version 5.1 came back. Those of version 4.2 are still in the save.',
      '1 file of this setup was left out', 'Notes', 'What happened to the other settings',
    ]);
    for (const text of ['To choose a version yourself, set up again', '/home/user/demo.conf', 'The engine says something']) expect(dialog.getByText(text)).toBeVisible();
  });

  it('begin with a problem of Home Manager when all settings came back', () => {
    const appEvents = [{ kind: 'home-manager', app: 'home', phase: 'apply', status: 'failed', configStatus: 'failed', name: 'Home Manager configuration' }] as unknown as ApplyResult['appEvents'];
    finished({ ...result, appEvents }, undefined, [app('installed')], undefined, { versions });
    expect([...document.querySelectorAll('[data-part]')].map((part) => part.getAttribute('data-part'))).toEqual(['home-home', 'rest']);
  });

  it('stand each for itself as long as they are two', () => {
    finished({ configResolutions: result.configResolutions }, undefined, [app('installed')], undefined, { versions });
    expect([...document.querySelectorAll('[data-part]')].map((part) => part.getAttribute('data-part'))).toEqual(['versions-several', 'settings']);
  });
});

describe('the way back from a run', () => {
  const way = (groups: AppRow['group'][], rest: Rest, result: Partial<ApplyResult> = {}) => {
    const onUndo = rest.undoes ? vi.fn() : undefined;
    const { unmount } = finished({ outcome: 'complete', ...result }, undefined, groups.map(app), [], { onUndo, ...rest });
    const said = [screen.queryByRole('button', { name: /^Undo/ })?.textContent ?? null, screen.queryByTestId('way-back')?.textContent ?? null];
    unmount();
    return said;
  };
  const WINDOWS = { onWindows: true, canRemoveApps: false };
  const CHANGES = '“Undo changes”, on the page with your saves, shows what can go back';

  it('is named by what the undo takes back', () => {
    expect(way(['installed'], { undoes: 'run' })).toEqual(['Undo this setup', null]);
    expect(way(['installed'], { undoes: 'settings', ...WINDOWS })).toEqual(['Undo the settings', 'The apps stay, and you can remove them in the Windows settings']);
    expect(way(['here'], { undoes: 'settings', ...WINDOWS })).toEqual(['Undo the settings', null]);
    // The end of the run is not known, and it was about no app.
    expect(way(['here'], { undoes: 'settings', ...WINDOWS }, { outcome: 'unknown' })).toEqual(['Undo the settings', null]);
  });

  it('is said to be missing when there is none', () => {
    expect(way(['installed'], { undoes: null, ...WINDOWS })).toEqual([null, 'The apps stay, and you can remove them in the Windows settings']);
    expect(way(['restart'], { undoes: null, ...WINDOWS })).toEqual([null, 'The apps stay, and you can remove them in the Windows settings']);
    expect(way(['here', 'failed'], { undoes: null, ...WINDOWS })).toEqual([null, 'Nothing was installed, so there is nothing to undo']);
    // A try changes nothing.
    expect(way(['ready'], { undoes: null, ...WINDOWS }, { dryRun: true })).toEqual([null, null]);
  });

  it('is on another page after a run without an answer', () => {
    expect(way(['installed'], { undoes: null }, { outcome: 'unknown' })).toEqual([null, CHANGES]);
    expect(way(['unclear'], { undoes: null, ...WINDOWS })).toEqual([null, `${CHANGES}. Apps stay, and you can remove them in the Windows settings.`]);
  });

  it('is the page that looks at every setup, and promises nothing of this one', () => {
    expect(way(['installed'], { undoes: 'page' })).toEqual(['Undo changes', null]);
    expect(way(['installed'], { undoes: 'page', ...WINDOWS })).toEqual(['Undo changes', 'The apps stay, and you can remove them in the Windows settings']);
  });
});

describe('the files that the setup writes itself', () => {
  const file = (name: string, claimedModule?: string) => ({ type: 'copy', source: `./${name}`, target: `/home/user/${name}`, ...(claimedModule ? { claimedModule } : {}) });

  it('are named after a run that left them out, with how to get them', async () => {
    finished({ outcome: 'complete' }, undefined, [app('installed')], undefined, { ownLeft: [file('demo.conf'), file('easel.conf', 'apps.easel')] });
    // The person left them out, so nothing is missing.
    expect(screen.getByText('The setup did all that you asked')).toBeVisible();
    const says = '2 files of this setup were left out';
    expect(screen.getByText('Some are for the app that the setup calls “easel”. To get them, set up again and choose them')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: `See them: ${says}` }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('/home/user/easel.conf')).toBeVisible();
    expect(dialog.getByText('For the app that the setup calls “easel”')).toBeVisible();
    cleanup();
    finished({ outcome: 'preview', dryRun: true }, undefined, [app('installed')], undefined, { ownLeft: [file('demo.conf')] });
    expect(screen.queryByText(/of this setup (was|were) left out/)).toBeNull();
  });

  it('stand in the first line, and in no list, when they did not come back', () => {
    finished({ configResolutions: [{ ...set('apps.easel', 'failed'), resolution: 'legacy_unverified' }] }, undefined, [app('installed')], [], { ownModules: ['apps.easel'], left: [{ names: ['“easel”'], isPart: false, isOwn: true }] });
    expect(screen.getByText('Some settings did not come back')).toBeVisible();
    expect(screen.getByText(/^Files for the app that the setup calls “easel” did not come back/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /^See them: / })).toBeNull();
  });

  it('have a line in the list of what came back, also when they name an app that has no box', async () => {
    const event = { kind: 'restore', app: 'easel.conf', file: 'easel.conf', name: 'easel · easel.conf', module: 'apps.easel', configSet: 'legacy', restoreStatus: 'restored' };
    finished({ configResolutions: [{ ...set('apps.easel', 'restored'), configSetId: 'legacy', resolution: 'legacy_unverified' }], appEvents: [event] as never }, undefined, [app('installed')], [], { ownModules: ['apps.easel'] });
    await userEvent.click(screen.getByRole('button', { name: /^See them: What happened to the settings$/ }));
    const list = within(screen.getByRole('dialog'));
    expect(list.getAllByRole('listitem')[0]).toHaveTextContent('Files for the app that the setup calls “easel”“easel.conf” came back');
  });
});

it('names the one tool of a row, and counts more', async () => {
  const tool = (name: string, more: object) => ({ kind: 'npm', name, version: '1.2.0', status: 'installed', ...more });
  const { unmount } = finished({ additions: [tool('example-a', {}), tool('example-b', { status: 'failed' }), tool('example-c', { status: 'not_asked' })] });
  expect(screen.getByText('example-a 1.2.0 installed')).toBeVisible();
  const left = within(screen.getByRole('region', { name: 'Left for you' }));
  expect(left.getByText('example-b 1.2.0')).toBeVisible();
  expect(left.getByRole('button', { name: /^See it: example-b 1\.2\.0/ })).toHaveTextContent('See it');
  await userEvent.click(screen.getByRole('button', { name: /example-c 1\.2\.0 stayed off/ }));
  expect(within(screen.getByRole('dialog')).getByText(/You did not choose it/)).toBeVisible();
  unmount();
  finished({ additions: [tool('example-a', { status: 'failed' }), tool('example-b', { status: 'failed' })] });
  expect(within(screen.getByRole('region', { name: 'Left for you' })).getByRole('button', { name: /^See them: 2 tools/ })).toHaveTextContent('See them');
});

it('names the tools that stayed off, and why', async () => {
  const off = (name: string, needs?: string) => ({ kind: 'npm', name, status: 'not_asked', needs });
  finished({ additions: [off('example-a'), off('example-b', 'Node.js'), { kind: 'npm', name: 'example-c', status: 'installed' }] });
  await userEvent.click(screen.getByRole('button', { name: /2 tools stayed off/ }));
  const dialog = within(screen.getByRole('dialog'));
  for (const text of ['example-a', 'example-b', /You did not choose it/, /It needs Node\.js/]) expect(dialog.getByText(text)).toBeVisible();
  expect(dialog.queryByText('example-c')).toBeNull();
});

it('keeps the line about the save on the page when there is more than a person reads at once', () => {
  finished({
    scope: { everyApp: true, selectedModules: ['apps.notes'] } as unknown as ApplyResult['scope'],
    configResolutions: [set('apps.mail', 'failed', 'restore_failed'), set('apps.notes', 'restored')],
    unread: { partial: true } as never,
    warnings: [{ code: 'source_inventory_unmapped', message: 'One.' }] as never,
    staying: [{ moduleId: 'apps.notes', path: 'a.xml', reason: 'no_place_on_this_system', message: 'No place.' }, { path: 'x', reason: 'for_another_system', message: 'No.' }],
  });
  expect(screen.getByRole('button', { name: /^See them: \d+ more things to know/ })).toBeVisible();
  expect(screen.getByRole('button', { name: /^See them: Keep this save: some settings stay in it/ })).toBeVisible();
});
