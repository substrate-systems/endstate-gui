/**
 * Every row that the engine names has a place on the screen: a tick, the list of other files, or a sentence.
 * The answers are those of the published engine 2.39.0 for one invented setup of each kind, cut to what the
 * screen reads. Take new ones from a real engine; do not write them by hand.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import answers from '../../../../tests/fixtures/setup-answers.engine-2.39.json';
import results from '../../../../tests/fixtures/setup-results.engine-2.39.json';
import { offeredModules, rowsOutsideAppSettings, unknownSetNames } from '../../../lib/restore-entries';
import { renderWithProviders, screen } from '../../../test/test-utils';
import type { ApplyRestoreOptions, EndstateApplyData } from '../../../types';
import { SetupFlow } from './setup-flow';

type Kind = keyof typeof answers;
const answer = (kind: Kind) => answers[kind] as unknown as EndstateApplyData;
const profile = { name: 'save', path: 'C:\\profiles\\save.zip', displayName: 'save', extension: '.zip' as const, isBundle: true };
const props = {
  profiles: [profile], onBack: vi.fn(), onOpenProfilesFolder: vi.fn(), onRefreshProfiles: vi.fn().mockResolvedValue(undefined),
  onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn(), onDeleteProfile: vi.fn(), isRunning: false, setupProgress: null, liveAppEvents: [],
  onPreview: vi.fn(), onApply: vi.fn(), manifestEntriesWord: '_manifest',
};

async function open(kind: Kind) {
  const data = answer(kind);
  props.onPreview.mockResolvedValue({
    ...data, installed: 1, alreadyPresent: 0, appEvents: [{ app: 'vscode', action: 'To install', name: 'Demo', timestamp: 1 }], restoreModulesAvailable: offeredModules(data),
  });
  renderWithProviders(<SetupFlow {...props} />);
  await userEvent.click(screen.getByText('save'));
  await screen.findByText('Preview complete');
}
const chooseSettings = () => userEvent.click(screen.getByRole('radio', { name: /restore settings/i }));
const apply = () => userEvent.click(screen.getByRole('button', { name: 'Apply changes' }));
const sent = () => props.onApply.mock.calls[0][1] as ApplyRestoreOptions;

describe('SetupFlow — real answers of the engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    props.onApply.mockResolvedValue({ success: true, outcome: 'complete', dryRun: false, installed: 1, alreadyPresent: 0, skipped: 0, failed: 0, appEvents: [] });
  });

  it.each(Object.keys(answers) as Kind[])('gives every row of "%s" one place', (kind) => {
    const data = answer(kind);
    const offered = new Set(offeredModules(data)?.map(({ id }) => id));
    const other = new Set(rowsOutsideAppSettings(data.restoreEntries));
    for (const row of data.restoreEntries ?? []) {
      const places = [!!row.module && offered.has(row.module), other.has(row), unknownSetNames([row], {}).length > 0];
      expect(places.filter(Boolean), JSON.stringify(row)).toHaveLength(1);
    }
  });

  it.each([['sets-only', ['apps.fixture-stable']], ['sets-and-plain', ['apps.vscode', 'apps.fixture-stable']], ['plain-only', ['apps.vscode']]] as const)(
    'offers and sends the settings of "%s"', async (kind, modules) => {
      await open(kind);
      await chooseSettings();
      const selector = await screen.findByTestId('config-module-selector');
      for (const box of selector.querySelectorAll<HTMLElement>('[role="checkbox"]')) if (box.getAttribute('aria-checked') !== 'true') await userEvent.click(box);
      await apply();
      expect([...sent().selectedModules!].sort()).toEqual([...modules].sort());
    },
  );

  it.each([['sets-only', 'Fixture Stable'], ['sets-and-plain', 'Visual Studio Code and Fixture Stable'], ['plain-only', 'Visual Studio Code']] as const)(
    'says after the run of "%s" that settings without their app stayed out', async (kind, names) => {
      const data = results[kind] as unknown as EndstateApplyData;
      props.onApply.mockResolvedValue({ ...data, success: true, installed: 0, alreadyPresent: 0, skipped: 0, failed: 0, appEvents: [], restoreModulesAvailable: offeredModules(data) });
      await open(kind);
      await chooseSettings();
      const selector = await screen.findByTestId('config-module-selector');
      for (const box of selector.querySelectorAll<HTMLElement>('[role="checkbox"]')) if (box.getAttribute('aria-checked') !== 'true') await userEvent.click(box);
      await apply();
      const several = names.includes(' and ');
      expect(await screen.findByText(`The settings of ${names} were not restored, because Endstate did not find ${several ? 'these apps' : 'this app'} on this computer. Install ${several ? 'them, start them' : 'it, start it'} once, and set up again.`)).toBeInTheDocument();
    },
  );

  it('offers the files of a setup without settings of an app', async () => {
    await open('own-only');
    expect(screen.getByText('This profile includes files that belong to no app settings')).toBeInTheDocument();
    await chooseSettings();
    expect(screen.getByTestId('no-settings-selected-notice')).toBeInTheDocument();
    expect(screen.queryByText(/The settings above/)).toBeNull();
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Restore these too' }));
    await apply();
    expect(sent()).toMatchObject({ restoreIntent: 'apps-and-settings', selectedModules: [], manifestEntries: '_manifest' });
  });

  it('names the settings that this engine does not know', async () => {
    await open('claimed-set-only');
    expect(screen.getByTestId('unknown-settings-notice')).toHaveTextContent('does not know the settings of fixture-stable in this setup');
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('shows no choice when there is nothing to restore', async () => {
    await open('nothing');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByTestId('unknown-settings-notice')).toBeNull();
  });
});
