import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderWithProviders, screen, userEvent } from '@/test/test-utils';
import { bringSettings, inSettings, install, openPart, openSetup, pageStands, settingTicks, SETTINGS_LINE } from '@/test/setup-flow';
import { brokenRules } from '@/test/answer-rules';
import { looks } from '@/test/fake-look';
import { moduleName } from '@/lib/module-names';
import { entryText, ownEntries } from '@/lib/restore-entries';
import { NO_CHOICES } from '@/lib/setup-choices';
import { answerOf, setupScreen, type SetupAnswer } from '@/lib/setup-look';
import { moduleNamesOf } from '@/lib/setup-settings';
import { appModuleKey } from '@/lib/settings-kind';
import { asLine } from '@/lib/setup-text';
import type { ApplyAction, ConfigResolution, EndstateApplyData, RestoreEntryRow } from '@/types';
import recordedLists from '@/test/engine-answers/lists.json';
import savedSets from '@/test/engine-answers/linux-settings-by-version/answers.json';
import plainFiles from '@/test/engine-answers/linux-settings/answers.json';
import olderSave from '@/test/engine-answers/windows-settings-older/answers.json';
import kinds from '../../../../tests/fixtures/setup-answers.engine-2.39.json';
import finishedRuns from '../../../../tests/fixtures/setup-results.engine-2.39.json';
import { SetupFlow } from './setup-flow';

vi.mock('@/lib/engine-exec', () => ({ runEndstateOnce: vi.fn() }));

type Answer = Pick<EndstateApplyData, 'actions' | 'restoreEntries' | 'configResolutions' | 'restoreModulesAvailable' | 'settings'>;

/**
 * A dry run without settings, as the look at the same setup says it. That look marks what the command acts on, which is
 * the apps alone. Instead of "restore_not_enabled" it says what a run would make of the settings: it finds no app for
 * those that it could not compare, as the look of `unknown-set` and the finished runs have it.
 */
const asLook = (answer: Answer): Answer => ({
  ...answer,
  actions: answer.actions?.map((row): ApplyAction => ({ ...row, selected: true })),
  restoreEntries: answer.restoreEntries?.map((row): RestoreEntryRow => ({ ...row, selected: false })),
  configResolutions: answer.configResolutions?.map((row): ConfigResolution => ({ ...row, selected: false, ...(row.reason !== 'restore_not_enabled' ? {} : row.resolution === 'unknown' ? { reason: 'target_not_detected' } : { status: 'planned', reason: null }) })),
});

/** Every look at a whole setup that a real engine gave, and eight kinds of setup from a dry run of it. */
const LOOKS: Array<[string, Answer]> = [
  ...Object.entries(kinds as unknown as Record<string, Answer>).map(([kind, answer]): [string, Answer] => [kind, asLook(answer)]),
  ...Object.entries(recordedLists as unknown as Record<string, Array<{ look: Answer }>>).map(([name, [{ look }]]): [string, Answer] => [`recorded, ${name}`, look]),
  ...Object.entries({ savedSets, plainFiles, olderSave }).map(([name, { look }]): [string, Answer] => [`recorded, ${name}`, look.data as unknown as Answer]),
];

const readLook = (answer: Answer): SetupAnswer => answerOf(answer as EndstateApplyData, {
  manifestHash: 'the-file', networkPaths: [], ownWord: '_manifest', moduleNames: moduleNamesOf(answer), runningOnUnix: false,
});

/** Where the screen has a row of the setup: beside a tick, beside a sentence that says why there is none, or in the list of its own files. */
function placesOf(row: RestoreEntryRow, answer: SetupAnswer): string[] {
  const { settings } = setupScreen({ answer }, { ...NO_CHOICES, restores: true });
  const id = row.module ?? row.claimedModule;
  return [
    ...settings.filter((one) => !!id && appModuleKey(one.id) === appModuleKey(id)).filter(() => !ownEntries([row]).length).map(({ why }) => (why ? 'sentence' : 'tick')),
    ...ownEntries(answer.restoreEntries ?? []).filter((one) => one === row).map(() => 'own files'),
  ];
}

describe('what a real engine says of a setup', () => {
  it('follows the rules that the stand-ins are held to', () => {
    for (const [name, answer] of LOOKS) expect(brokenRules(answer, { isLook: true, isWhole: true }), name).toEqual([]);
    for (const [name, answer] of Object.entries({ ...kinds, ...finishedRuns })) expect(brokenRules(answer, { isWhole: true }), name).toEqual([]);
  });

  it.each(LOOKS)('has one place on the screen for each row: %s', (_, look) => {
    const answer = readLook(look);
    for (const row of answer.restoreEntries ?? []) expect([row, placesOf(row, answer)]).toEqual([row, [expect.stringMatching(/^(tick|sentence|own files)$/)]]);
    const { own } = setupScreen({ answer }, NO_CHOICES);
    expect(own?.rows ?? []).toHaveLength(ownEntries(answer.restoreEntries ?? []).length);
  });

  it('puts the kinds of row where they belong', () => {
    const placeIn = (kind: string) => {
      const answer = readLook(LOOKS.find(([name]) => name === kind)![1]);
      return [...new Set((answer.restoreEntries ?? []).map((row) => `${row.type} ${row.module ?? (row.claimedModule ? `claims ${row.claimedModule}` : 'of nobody')}: ${placesOf(row, answer).join()}`))];
    };
    expect(Object.fromEntries(Object.keys(kinds).map((kind) => [kind, placeIn(kind)]))).toEqual({
      // No app of these settings is here, and the setup brings none. A run would leave them out, as the finished ones did.
      'plain-only': ['copy apps.vscode: sentence'],
      'sets-only': ['config-set apps.fixture-stable: sentence'],
      'sets-and-plain': ['copy apps.vscode: sentence', 'config-set apps.fixture-stable: sentence'],
      'own-only': ['copy of nobody: own files'],
      'own-and-plain': ['copy of nobody: own files', 'copy apps.vscode: sentence'],
      // The catalogue does not confirm that this file is a file of that app, so it is the setup's own.
      'claimed-only': ['copy claims apps.not-there: own files'],
      // Nobody knows the app of this set. It is no file of the setup either, so the screen says why it cannot come.
      'claimed-set-only': ['config-set claims apps.fixture-stable: sentence'],
      nothing: [],
    });
    expect(placeIn('recorded, unknown-set')).toEqual(['config-set claims apps.fixture-stable: sentence']);
    // Their apps come with the setup. The engine has not looked at the version of one of them yet.
    expect(placeIn('recorded, saved-sets')).toEqual(['config-set apps.ripgrep: tick', 'config-set apps.poetry: tick']);
    expect(placeIn('recorded, settings-of-apps')).toEqual(['copy apps.tmux: tick', 'copy apps.wezterm: tick']);
    expect(placeIn('recorded, claimed-files')).toEqual(['copy apps.tmux: tick', 'copy claims apps.wezterm: own files']);
  });
});

const profile = { name: 'setup', path: 'C:\\saves\\setup.jsonc', displayName: 'setup', extension: '.jsonc' as const, isBundle: false };
const onApply = vi.fn();
const openWith = async (answer: Answer) => {
  renderWithProviders(
    <SetupFlow
      profiles={[profile]} onBack={vi.fn()} onOpenProfilesFolder={vi.fn()} onRefreshProfiles={vi.fn(async () => undefined)} onFileDrop={vi.fn()} onUnsupportedFiles={vi.fn()}
      onDeleteProfile={vi.fn()} isRunning={false} setupProgress={null} liveAppEvents={[]} onPreview={looks(async () => answer)} onApply={onApply}
    />,
  );
  await openSetup('setup');
};
beforeEach(() => { onApply.mockReset(); });

describe('the page of a setup', () => {
  it.each(LOOKS.filter(([, { restoreEntries }]) => restoreEntries?.length))('shows each row of the answer: %s', async (_, look) => {
    const answer = readLook(look);
    const rows = (look.restoreEntries ?? []).map((row) => ({ row, place: placesOf(row, { ...answer, restoreEntries: [row] })[0] }));
    const own = rows.filter(({ place }) => place === 'own files').map(({ row }) => row);
    const at = (place: string) => [...new Set(rows.filter((one) => one.place === place).map(({ row }) => moduleName((row.module ?? row.claimedModule)!)))];
    await openWith(look);
    await screen.findByTestId('step-buttons');
    await pageStands();
    // The files of the setup have a line of their own, and the list behind it has each of them.
    expect(!!screen.queryByRole('button', { name: /^See (?:them|the files): This setup writes / }), 'a line for the files of the setup').toBe(own.length > 0);
    if (own.length > 0) {
      await openPart(/This setup writes/);
      for (const row of own) expect(screen.getByRole('dialog').textContent).toContain(entryText(row).place);
      await userEvent.keyboard('{Escape}');
    }
    if (at('tick').length > 0) {
      await bringSettings();
      const ticks = Object.keys(await settingTicks());
      const named = setupScreen({ answer }, { ...NO_CHOICES, restores: true }).settings.filter(({ why }) => !why).map(({ displayName }) => displayName);
      expect(named).toHaveLength(at('tick').length);
      for (const name of named) expect(ticks.filter((text) => text.startsWith(name)), `${name} of ${ticks}`).toHaveLength(1);
    }
    if (at('sentence').length > 0) {
      const text = await inSettings(() => screen.getByRole('dialog').textContent);
      const without = setupScreen({ answer }, NO_CHOICES).settings.filter(({ why }) => why);
      expect(without).toHaveLength(at('sentence').length);
      for (const { displayName, why } of without) expect(text).toContain(`${displayName}${asLine(why!)}`);
    }
    expect(at('tick').length + at('sentence').length > 0).toBe(!!screen.queryByRole('button', { name: SETTINGS_LINE }));
  });
});

describe('a real run whose settings found no app', () => {
  it.each(Object.entries(finishedRuns as unknown as Record<string, EndstateApplyData>))('says for %s which did not come back, why, and what to do', async (kind, run) => {
    const answer = LOOKS.find(([name]) => name === kind)![1];
    onApply.mockResolvedValue({ success: true, installed: 0, alreadyPresent: 0, failed: 0, skipped: 0, appEvents: [], ...run, stateRunId: 'run-1' });
    // The look found the app, and it was gone when the run came to its settings. What is in a run depends on the ticks.
    await openWith({
      ...answer, restoreEntries: answer.restoreEntries?.map(({ selected: _, ...row }) => row),
      configResolutions: answer.configResolutions?.map(({ selected: _, ...row }) => ({ ...row, status: 'planned' as const, reason: null })),
    });
    await bringSettings();
    await install();
    const names = setupScreen({ answer: readLook(answer) }, NO_CHOICES).settings.map(({ displayName }) => displayName);
    expect(names.length).toBeGreaterThan(0);
    const those = names.length > 1 ? ['those apps', 'them'] : ['that app', 'it'];
    const sentence = (await screen.findByText(/did not come back, because/)).textContent!;
    for (const name of names) expect(sentence).toContain(name);
    expect(sentence).toContain(`because Endstate did not find ${those[0]} here. Install ${those[1]}, start ${those[1]} once, then set up again.`);
    expect(screen.getByText(/^Some settings did not come back/)).toBeVisible();
    expect(screen.queryByText(/did all that you asked/)).toBeNull();
    cleanup();
  });
});
