/**
 * The rehearsal of a move clicks through the installed app on two hosted computers and takes long. It finds the screens
 * by their words, so a changed word would show there first. Here the same functions click through the same app with an
 * invented engine.
 */
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { ApplyAction } from './types';
import { capabilitiesOf } from './test/fake-setup-engine';
import windowsSave from './test/engine-answers/windows-settings/answers.json';
import { engine, installSetup, removeSetup } from './test/setup-app';
import { NEW_RUN, UndoEngine } from './test/undo-engine';
import { renderWithProviders } from './test/test-utils';
// @ts-expect-error -- A script for Node, without types.
import { againProblems, askedAgainProblems, groupProblems, linuxProblems, oneTimeProblems, questionProblems, resultProblems, rowsOf, settingProblems, wordProblems } from '../scripts/move/checks.mjs';
import plan from '../scripts/move/plan.json';
// @ts-expect-error -- A script for Node, without types.
import * as screens from '../scripts/move/screens.mjs';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }) }));
const host = vi.hoisted(() => ({ undo: undefined as unknown }));
vi.mock('./lib/engine-exec', async () => {
  const actual = await (await import('./test/setup-app')).mockEngineExec();
  return { ...actual, runEndstateOnce: vi.fn((settings, command: string, args: string[] = []) => {
    const undo = host.undo as UndoEngine;
    const isDry = args.includes('--dry-run');
    return command === 'revert' ? undo.revert(isDry) : command === 'rollback' ? undo.rollback(args[args.indexOf('--run-id') + 1], isDry)
      : command === 'generations' ? undo.generations() : actual.runEndstateOnce(settings, command, args);
  }) };
});

import App from './App';

// Longer than a press waits for its button, so that a failed test names the button.
const TIME = 90_000;

// jsdom lays nothing out, so an element is in sight here when nothing around it is hidden.
beforeAll(() => {
  // The clicks come from outside of React here, as in the installed app.
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  const isShown = (element: Element | null): boolean => !element || (getComputedStyle(element).display !== 'none' && isShown(element.parentElement));
  Object.defineProperty(HTMLElement.prototype, 'innerText', { configurable: true, get(this: HTMLElement) { return this.textContent; } });
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) { return (isShown(this) ? [{}] : []) as unknown as DOMRectList; });
});
afterEach(removeSetup);

/** What `AppSession` does over WebDriver, on the page of this test. */
function sessionOf() {
  const user = userEvent.setup();
  const read = async (script: string, ...args: unknown[]) => new Function(script).apply(null, args);
  return {
    read,
    findBy: read,
    testId: async (id: string) => document.querySelector(`[data-testid="${id}"]`),
    click: (element: Element) => user.click(element),
    text: async (element: Element) => element.textContent,
    pageText: async () => document.body.textContent,
    press: () => user.keyboard('{Escape}'),
  };
}

const row = (id: string, name: string, more: Partial<ApplyAction> = {}): ApplyAction => ({ id, name, ref: `org.example.${id}`, driver: 'flatpak', status: 'to_install', mapping: { sourceId: `windows:winget:${id}`, class: 'exact' }, ...more } as ApplyAction);
const left = (id: string, name: string, reason: string, outcome: string, more = {}) => row(id, name, { ref: undefined, driver: undefined, status: 'skipped', reason, message: `${name} has no package here.`, mapping: { sourceId: `windows:winget:${id}`, class: 'unsupported', outcome, ...more } } as Partial<ApplyAction>);
const known = capabilitiesOf({ os: 'linux' });
const fedora = { ...known, commands: Object.assign({ revert: { flags: ['--dry-run'] } }, known.commands) };
const suggestions = [{ id: 'cog', name: 'Cog', note: 'It writes text too.' }, { id: 'wheel', name: 'Wheel', note: 'It writes text too.' }];

it('goes through a setup, from the save to the undo', async () => {
  host.undo = new UndoEngine([{ id: NEW_RUN, apps: ['org.example.reader'], files: ['/home/example/.readerrc'] }]);
  const apps = [
    row('reader', 'Reader'),
    row('clock', 'Clock', { status: 'present' } as Partial<ApplyAction>),
    left('writer', 'Writer', 'unsupported_on_linux', 'stand_in', { suggestions }),
    left('service', 'Service Tool', 'unsupported_on_linux', 'no_match'),
    left('terminal', 'Terminal', 'native_preview_required', 'same_app', { class: 'exact', native: { ref: 'terminal', package: 'terminal', transport: 'dnf5' } }),
  ];
  // The run brings the apps, so the next look finds them.
  let status = 'to_install';
  installSetup({ apps, modules: [{ id: 'apps.reader', name: 'Reader', owners: ['reader'] }] }, {
    capabilities: fedora,
    before: () => {
      apps[0] = row('reader', 'Reader', { status } as Partial<ApplyAction>);
      const choices = engine.saved[engine.saved.length - 1] as Record<string, { alternative?: string }> | undefined;
      if (choices?.['windows:winget:writer']?.alternative) apps[2] = row('writer', 'Cog', { status, ref: 'org.example.cog', mapping: { sourceId: 'windows:winget:writer', class: 'lossy', outcome: 'stand_in', alternative: 'cog', suggestions } } as Partial<ApplyAction>);
    },
    alter: (command, args, data) => {
      if (command !== 'apply' || args.includes('--dry-run')) return data;
      status = 'present';
      return { ...data, stateRunId: NEW_RUN };
    },
  });
  const session = sessionOf();
  renderWithProviders(<App />);
  await screens.pressTestId(session, 'intent-setup');

  const card = await screens.openSave(session, 'profile-card-fresh-pc');
  const before = await screens.readList(session, 'In this setup');
  expect(groupProblems(before)).toEqual([]);
  expect(rowsOf(before.groups).map(({ name, group }: { name: string; group: string }) => `${name}: ${group}`).sort())
    .toEqual(['Clock: Already here', 'Reader: Ready to install', 'Service Tool: These stay behind', 'Terminal: Get these yourself', 'Writer: Need a replacement']);
  const terminal = [{ winget: 'terminal', name: '^Terminal$', says: ['administrator password', 'sudo dnf install terminal'] }];
  expect(wordProblems(rowsOf(before.groups), terminal, 'says')).toEqual([]);
  expect(await screens.isOn(session, /^Bring back /)).toBe(false);

  const writer = { winget: 'writer', name: '^Writer$', choose: '^Cog$', optionSays: ['It writes text too'] };
  expect(questionProblems(await screens.answerQuestions(session, /^Choose \d+ replacements?$/, () => /^Cog$/), [writer])).toEqual([]);
  await screens.lookedAgain(session, () => screens.press(session, /^Bring back /, { selector: '[role=switch]' }));
  expect(await screens.isOn(session, /^Bring back /)).toBe(true);
  expect(settingProblems(await screens.readSettings(session), [{ name: '^Reader$', linux: '~/.readerrc', says: '' }])).toEqual([]);

  await screens.runSetup(session);
  const result = await screens.readList(session, 'The result');
  expect(resultProblems(await screens.titleOf(session))).toEqual([]);
  expect(groupProblems(result)).toEqual([]);
  expect(rowsOf(result.groups).filter(({ group }: { group: string }) => group === 'Installed')).toHaveLength(2);
  expect(wordProblems(rowsOf(result.groups), terminal, 'says')).toEqual([]);
  expect(result.groups.find(({ title }: { title: string }) => title === 'Get these yourself')?.rows.map(({ name }: { name: string }) => name)).toEqual(['Terminal']);

  await screens.press(session, 'Done');
  await screens.pressTestId(session, 'intent-setup');
  expect(await screens.openSave(session, card)).toBe(card);
  expect(againProblems(rowsOf(result.groups), rowsOf((await screens.readList(session, 'In this setup')).groups))).toEqual([]);
  await screens.pressTestId(session, 'setup-flow-back');
  expect(await screens.undo(session, 'Undo changes')).toBe('The apps are back to how they were');
}, TIME);

it('says yes to the one-time setup once, before it answers the other questions', async () => {
  const editor = row('editor', 'Editor', { ref: 'nixpkgs#editor', driver: 'nix', status: 'skipped', reason: 'backend_unavailable' } as Partial<ApplyAction>);
  const writer = left('writer', 'Writer', 'unsupported_on_linux', 'stand_in', { suggestions });
  const apps = [editor, row('reader', 'Reader'), writer];
  installSetup({ apps, oneTime: 'works', modules: [{ id: 'apps.editor', name: 'Editor', owners: ['editor'] }] }, {
    capabilities: fedora,
    // What the person takes instead comes from the same package manager.
    before: () => { if (engine.saved.length > 0) apps[2] = { ...editor, id: 'writer', name: 'Cog', ref: 'nixpkgs#cog', mapping: { sourceId: 'windows:winget:writer', class: 'lossy', outcome: 'stand_in', alternative: 'cog', suggestions } } as ApplyAction; },
  });
  const session = sessionOf();
  renderWithProviders(<App />);
  await screens.pressTestId(session, 'intent-setup');
  await screens.openSave(session, 'profile-card-fresh-pc');
  const { groups } = await screens.readList(session, 'In this setup');
  expect(rowsOf(groups).find(({ name }: { name: string }) => name === 'Editor')).toMatchObject({ group: 'Need the one-time setup' });
  const question = await screens.oneTimeQuestion(session);
  expect(oneTimeProblems({ question, agreed: await screens.agreeToOneTime(session), rows: rowsOf(groups) })).toEqual([]);
  expect(await screens.isOn(session, /^Bring back /)).toBe(false);

  await screens.answerQuestions(session, /^Choose \d+ replacements?$/, () => /^Cog$/);
  const chosen = await screens.readList(session, 'In this setup');
  expect(askedAgainProblems(await screens.oneTimeQuestion(session), rowsOf(chosen.groups))).toEqual([]);
  expect(await screens.installLabel(session)).toBe('Install 3 apps');
  await screens.runSetup(session);
  expect(engine.runs[engine.runs.length - 1]).toContain('--bootstrap-backends');
  expect(rowsOf((await screens.readList(session, 'The result')).groups).map(({ group }: { group: string }) => group)).toEqual(['Installed', 'Installed', 'Installed']);
}, TIME);

it('tells the settings that come from those that stay, in what the engine said of a save from Windows', async () => {
  const { data, events } = windowsSave.look;
  installSetup({ apps: [] }, {
    recorded: (command) => (command === 'apply' ? { data, events, error: null } as never : undefined),
    alter: (command, _args, said) => (command === 'plan' ? { ...said, ...windowsSave.plan } : said),
  });
  const session = sessionOf();
  renderWithProviders(<App />);
  await screens.pressTestId(session, 'intent-setup');
  await screens.openSave(session, 'profile-card-fresh-pc');
  await screens.lookedAgain(session, () => screens.press(session, /^Bring back /, { selector: '[role=switch]' }));

  const rows = await screens.readSettings(session);
  expect(settingProblems(rows, plan.settings)).toEqual([]);
  const [comes, stays] = plan.settings;
  expect(settingProblems(rows, [{ ...comes, linux: undefined }, { ...stays, linux: '~/.config/notes' }])).toHaveLength(2);
}, TIME);

it('checks and undoes a setup of one app from its own result', async () => {
  host.undo = new UndoEngine([{ id: NEW_RUN, apps: ['org.example.reader'] }]);
  installSetup({ apps: [row('reader', 'Reader')] }, {
    capabilities: fedora,
    alter: (command, args, data) => (command === 'apply' && !args.includes('--dry-run') ? { ...data, stateRunId: NEW_RUN } : data),
  });
  const session = sessionOf();
  renderWithProviders(<App />);
  await screens.pressTestId(session, 'intent-setup');
  await screens.openSave(session, 'profile-card-fresh-pc');
  expect(groupProblems(await screens.readList(session, 'In this setup'))).toEqual([]);

  await screens.runSetup(session);
  expect(rowsOf((await screens.readList(session, 'The result')).groups)).toMatchObject([{ name: 'Reader', group: 'Installed' }]);
  expect(await screens.checkSetup(session)).toContain('Everything that was checked is here');
  expect(await screens.undo(session, 'Undo this setup')).toBe('The apps are back to how they were');
}, TIME);

it('saves only the apps that it names', async () => {
  installSetup({ apps: [] }, { computer: { system: 'windows', winget: [['Example.Editor', 'Example Editor'], ['Example.Notes', 'Example Notes'], ['Example.Paint', 'Example Paint']], settings: {} } });
  const session = sessionOf();
  renderWithProviders(<App />);
  await screens.pressTestId(session, 'intent-save');
  await screens.waitForHeading(session, /^Save \d/, { timeoutMs: 10_000 });

  expect(await screens.takeOnly(session, ['^Example Editor\\b', '^Example Paint\\b', '^Nobody'])).toEqual([['Save Example Editor'], ['Save Example Paint'], []]);
  expect(await screens.headingOf(session)).toMatch(/^Save 2 apps/);
}, TIME);
