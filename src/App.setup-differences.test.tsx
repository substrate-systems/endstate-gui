import { afterEach, expect, it, vi } from 'vitest';
import { capabilitiesOf, OWN_WORD } from './test/fake-setup-engine';
import { engine, finished, installSetup, isRun, openSetup, PROFILE, removeSetup, startButton, tick } from './test/setup-app';
import { screen, within } from './test/test-utils';
import type { ApplyAction, ProfileInspectionData } from './types';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

afterEach(removeSetup);

const app = (id: string, name: string): ApplyAction => ({ id, name, ref: `org.example.${name.replace(/ /g, '')}`, driver: 'flatpak', status: 'to_install' });
const SOURCE = 'winget:Example.Writer';
const SAVED_NAME = 'Letter Writer';
const CAPABILITIES = capabilitiesOf({ os: 'linux', features: { profileInspection: true, restoreFilter: { manifestEntries: OWN_WORD } } });
const inspection: ProfileInspectionData = {
  profile: { name: 'Change of computer', capturedAt: null, manifestVersion: 1, manifestPath: PROFILE },
  summary: { appCount: 3, settingsRowCount: 0, verifiedSettingsAppCount: 0, unidentifiedSettingsRowCount: 0 },
  apps: [
    { id: 'writer', manifestAppId: 'writer', displayName: SAVED_NAME, packageRefs: ['Example.Writer'], hasSettings: false },
    { id: 'studio', manifestAppId: 'studio', displayName: 'Image Studio', packageRefs: ['Example.Studio'], hasSettings: false },
    { id: 'reader', manifestAppId: 'reader', displayName: 'Reader', packageRefs: ['Example.Reader'], hasSettings: false },
  ],
  settingsApps: [], warnings: [],
};
const moveReminder = /Move your documents, photos, mail, browser bookmarks, browser passwords and app licences yourself/;

it('keeps the name from the save when another replacement is picked, and checks its new loss before running', async () => {
  const original = 'Copper Editor';
  const chosen = 'Maple Editor';
  const newLoss = 'Templates made with `letter new` stay behind.';
  const apps = (scoped = false): ApplyAction[] => {
    const saved = engine.saved[engine.saved.length - 1]?.[SOURCE] as { alternative?: string } | undefined;
    const alternative = saved?.alternative ?? 'copper';
    const suggestions = [
      { id: 'copper', name: original, note: 'An editor', facts: { lose: 'Letter Writer macros stay behind.' } },
      { id: 'maple', name: chosen, note: 'Another editor', facts: { lose: scoped ? newLoss : 'Letter Writer macros stay behind.' } },
    ];
    return [
      { ...app('writer', alternative === 'maple' ? chosen : original), mapping: { class: 'lossy', sourceId: SOURCE, outcome: 'stand_in', alternative, suggestions } },
      { ...app('studio', 'Image Desk'), mapping: { class: 'lossy', sourceId: 'winget:Example.Studio', outcome: 'stand_in', alternative: 'image-desk',
        suggestions: [{ id: 'image-desk', name: 'Image Desk', note: '', facts: { lose: 'Some brushes stay behind.' } }] } },
      app('reader', 'Reader'),
    ];
  };
  installSetup({ apps: [], file: 'same file while the destination changes', ends: { studio: { gone: true } } }, {
    choicesPath: '/test/choices.json',
    capabilities: CAPABILITIES,
    before: (_command, args) => { engine.setup.apps = apps(args.includes('--only')); },
    recorded: (command, args) => command === 'profile' && args[0] === 'inspect'
      ? { data: { ...inspection }, events: [], error: null } : undefined,
  });
  engine.saved.push({ [SOURCE]: { alternative: 'copper' } });

  const tile = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}, `) });
  const originalLabel = `In place of “${SAVED_NAME}”`;
  const user = await openSetup(App);
  expect(within(tile(original)).getByText(originalLabel)).toBeVisible();
  await user.click(tile(original));
  await user.click(screen.getByRole('radio', { name: chosen }));
  await user.keyboard('{Escape}');
  expect(within(await screen.findByRole('button', { name: /^Maple Editor, / })).getByText(originalLabel)).toBeVisible();

  await tick(user, 'Reader');
  await user.click(startButton());
  expect(await screen.findByText('What this setup will do has changed. Look at it, then install.')).toBeVisible();
  expect(engine.runs.filter(isRun)).toHaveLength(0);
  expect(tile(chosen)).toHaveAccessibleName(new RegExp(`in place of “${SAVED_NAME}”`));
  await user.click(tile(chosen));
  const card = screen.getByRole('dialog');
  expect(card).toHaveTextContent('Templates made with letter new stay behind.');
  expect(within(card).getByText('letter new').tagName).toBe('CODE');
  await user.keyboard('{Escape}');
  await user.click(startButton());
  await finished();
  expect(within(tile(chosen)).getByText(originalLabel)).toBeVisible();
  expect(screen.getByText('1 replacement · 1 came with less')).toBeVisible();
  expect(tile('Image Desk')).not.toHaveAccessibleName(/in place of|with less/i);
}, 15_000);

it.each([
  ['preview', { class: 'lossy', suggestions: {} }],
  ['result', { class: 'lossy', outcome: 'partial', facts: { lose: true } }],
])('uses the unreadable-answer message for malformed replacement data on the %s', async (when, mapping) => {
  installSetup({ apps: [app('writer', 'Writer')] }, {
    capabilities: CAPABILITIES,
    alter: (command, args, data) => command === 'apply' && (when === 'preview') === args.includes('--dry-run')
      ? { ...data, actions: [{ ...app('writer', 'Writer'), selected: true, mapping }] } : data,
  });
  const user = await openSetup(App, { looks: when === 'result' });
  if (when === 'result') await user.click(startButton());
  expect(await screen.findByText('The engine gave an answer that this app cannot read. Update the app, then try again.')).toBeVisible();
  expect(engine.runs.filter(isRun)).toHaveLength(when === 'result' ? 1 : 0);
});

it.each([
  { own: true, count: 2, dryRun: false, shows: true },
  { own: false, count: 2, dryRun: false, shows: false },
  { own: true, count: 1, dryRun: false, shows: false },
  { own: true, count: 2, dryRun: true, shows: false },
])('gives the moving reminder only for a real setup of multiple apps from your own save ($own, $count apps, try $dryRun)', async ({ own, count, dryRun, shows }) => {
  const capabilities = capabilitiesOf({ os: 'linux' });
  Object.assign(capabilities.commands!, { saves: { supported: true, flags: [] } });
  if (dryRun) localStorage.setItem('tauri:endstate-gui-settings', JSON.stringify({ dryRunEnabled: true, dryRunDefaultCorrected: true }));
  installSetup({ apps: [app('writer', 'Writer'), app('reader', 'Reader')].slice(0, count) }, {
    capabilities,
    recorded: (command, args) => command === 'saves' && args[0] === 'list'
      ? { data: { history: [{ id: 'test-save', kind: 'by_hand', places: [{ place: 'file', file: own ? PROFILE : '/test/profiles/another.jsonc' }] }] }, events: [], error: null } : undefined,
  });
  const user = await openSetup(App);
  expect(screen.queryByText(moveReminder)).toBeNull();
  await user.click(startButton());
  await finished();
  expect(screen.queryAllByText(moveReminder)).toHaveLength(shows ? 1 : 0);
});
