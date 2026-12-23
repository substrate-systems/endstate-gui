import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, screen } from '../../../test/test-utils';
import { DestinationSetupDetails, SetupSettingResults } from './destination-setup-details';

// What the engine sends for a Windows profile previewed on Linux.
const crossOsAction = {
  id: 'vscodium-vscodium',
  ref: 'com.vscodium.codium',
  driver: 'flatpak',
  name: 'VSCodium',
  status: 'to_install',
  reason: 'missing',
  mapping: { sourceId: 'winget:VSCodium.VSCodium', class: 'exact', moduleId: 'apps.vscodium' },
};

describe('DestinationSetupDetails on a cross-OS preview', () => {
  it('names the app and the package it matched, in plain words', () => {
    renderWithProviders(
      <DestinationSetupDetails actions={[crossOsAction]} choices={{}} onChange={vi.fn()} />,
    );
    expect(screen.getByText('Not installed on this computer yet.')).toBeInTheDocument();
    expect(screen.getByText('Matched package · com.vscodium.codium')).toBeInTheDocument();
    expect(screen.queryByText('missing')).toBeNull();
  });

  it('labels the choice by the app name, not the profile package id', () => {
    renderWithProviders(
      <DestinationSetupDetails actions={[crossOsAction]} choices={{}} onChange={vi.fn()} />,
    );
    expect(screen.getByRole('combobox', { name: 'Destination choice for VSCodium' })).toBeInTheDocument();
  });
});

describe('names that a setup brings', () => {
  const odd = { ...crossOsAction, name: 'Photo\n\u202Eeditor', ref: 'photo\u202E-editor' };

  it('shows them in plain characters on one line', () => {
    renderWithProviders(<DestinationSetupDetails actions={[odd]} choices={{}} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Destination choice for Photo editor' })).toBeInTheDocument();
    expect(screen.getByText('Matched package · photo-editor')).toBeInTheDocument();
  });

  it('names the app of a setting in the same way', () => {
    renderWithProviders(<SetupSettingResults actions={[odd]} items={[{ appId: odd.id, id: 'font\nsize', status: 'applied' }]} />);
    expect(screen.getByText('Photo editor · font size')).toBeInTheDocument();
  });
});

describe('SetupSettingResults playback device choice', () => {
  // The setting names its app by `appId`, the id of the run's action; the action's own source id may differ.
  const player = { ...crossOsAction, id: 'player', name: 'Player', ref: 'org.example.Player', mapping: { sourceId: 'linux:flatpak:other.Player', class: 'exact', moduleId: 'apps.player' } };
  const setting = { appId: 'player', moduleId: 'apps.player', id: 'output', status: 'skipped', reason: 'choose_playback_device', sourceId: 'linux:flatpak:org.example.Player', playbackDevices: ['hw:Interface,0'] };

  it('labels the output choice by the name of the action that has the setting\'s appId', () => {
    renderWithProviders(<SetupSettingResults items={[setting]} actions={[player]} choices={{}} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Playback device for Player' })).toBeInTheDocument();
  });

  it('names the app from the setting row when the run carries no matching action', () => {
    renderWithProviders(<SetupSettingResults items={[{ ...setting, name: 'Player' }]} choices={{}} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Playback device for Player' })).toBeInTheDocument();
  });
});

describe('SetupSettingResults row names', () => {
  const restored = { appId: 'vscodium-1', moduleId: 'apps.vscodium', id: 'editor.fontSize', class: 'exact', status: 'applied' };

  it('names the setting by its app, not by the module id', () => {
    renderWithProviders(<SetupSettingResults items={[restored]} actions={[{ ...crossOsAction, id: 'vscodium-1' }]} />);
    expect(screen.getByText('VSCodium · editor.fontSize')).toBeInTheDocument();
    expect(screen.queryByText(/apps\.vscodium/)).toBeNull();
  });

  it('falls back to the ids only when the run names nothing', () => {
    renderWithProviders(<SetupSettingResults items={[restored]} />);
    expect(screen.getByText('vscodium-1 · editor.fontSize')).toBeInTheDocument();
  });
});

// Rows as the engine reports them for a Windows profile previewed on Linux. The message
// repeats the module id and the note, which the row shows in its own places.
const skippedNote = 'Not installed. It ships with the desktop app and cannot be installed from here.';
const skippedCatalogRow = {
  id: 'example-tool',
  ref: null,
  driver: 'catalog',
  name: 'Example Tool',
  status: 'skipped',
  reason: 'unsupported_on_linux',
  message: `No linux install in the catalogue (module apps.example-tool): ${skippedNote}`,
  mapping: { sourceId: 'winget:Example.Tool', reason: 'unsupported_on_linux', class: 'unsupported', moduleId: 'apps.example-tool', note: skippedNote },
};

describe('DestinationSetupDetails on a skipped row', () => {
  it('gives the reason once, then the note once, and no module id', () => {
    renderWithProviders(<DestinationSetupDetails actions={[skippedCatalogRow]} />);

    expect(screen.getAllByText('This app is unavailable on Linux.')).toHaveLength(1);
    expect(screen.getAllByText(skippedNote)).toHaveLength(1);
    expect(screen.queryByText(/apps\.example-tool|module/)).toBeNull();
  });

  it('shows the engine sentence for a reason code it does not know, without the module id or the note repeated', () => {
    const action = { ...skippedCatalogRow, reason: 'held_back', mapping: { ...skippedCatalogRow.mapping, reason: 'held_back' }, message: `Held back by the catalogue (module apps.example-tool): ${skippedNote}` };
    renderWithProviders(<DestinationSetupDetails actions={[action]} />);

    expect(screen.getByText('Held back by the catalogue')).toBeInTheDocument();
    expect(screen.getAllByText(skippedNote)).toHaveLength(1);
    expect(screen.queryByText(/held_back|apps\.example-tool/)).toBeNull();
  });
});

describe('DestinationSetupDetails on text written for the command line', () => {
  const noted = (note: string) => ({ ...skippedCatalogRow, mapping: { ...skippedCatalogRow.mapping, note } });

  it.each([
    ['Not installed. You can choose a counterpart instead: name one of the suggestions in your choices file, or leave it out.', 'Not installed. You can choose a counterpart instead.'],
    ['Not installed. You can choose a counterpart instead: name one in your choices file. Example Disc needs an administrator step.', 'Not installed. You can choose a counterpart instead. Example Disc needs an administrator step.'],
    ['Not installed. Name one in your choices file.', 'Not installed.'],
    ['Not installed. Start it yourself: run `example-tool --login`.', 'Not installed. Start it yourself: run `example-tool --login`.'],
  ])('leaves out the choices file and nothing else: %s', (note, shown) => {
    renderWithProviders(<DestinationSetupDetails actions={[noted(note)]} />);
    expect(screen.getByText(shown)).toBeInTheDocument();
  });
});

describe('DestinationSetupDetails on a package left to the user', () => {
  // The engine names such a row by its `<manager>:<name>` identity, id, name and sourceId alike.
  const packageRow = {
    id: 'xbps:example-container-toolkit',
    ref: null,
    driver: 'catalog',
    name: 'xbps:example-container-toolkit',
    status: 'skipped',
    reason: 'unsupported_on_linux',
    mapping: { sourceId: 'xbps:example-container-toolkit', reason: 'unsupported_on_linux', class: 'unsupported', moduleId: '' },
  };

  it('titles the row by the package, with its manager beside it, and speaks of a package', async () => {
    renderWithProviders(<DestinationSetupDetails actions={[packageRow]} choices={{}} onChange={vi.fn()} />);

    expect(screen.getByText('example-container-toolkit')).toBeInTheDocument();
    expect(screen.getByText(/· xbps$/)).toBeInTheDocument();
    expect(screen.getByText('This package is unavailable on Linux.')).toBeInTheDocument();
    expect(screen.queryByText(/xbps:example-container-toolkit/)).toBeNull();
    await userEvent.click(screen.getByRole('combobox', { name: 'Destination choice for example-container-toolkit' }));
    expect(await screen.findByRole('option', { name: 'Skip this package' })).toBeInTheDocument();
  });

  it('says a skipped package was skipped by choice in the words of a package', () => {
    const action = { ...packageRow, reason: 'excluded_by_profile', mapping: { ...packageRow.mapping, reason: 'excluded_by_profile' } };
    renderWithProviders(<DestinationSetupDetails actions={[action]} />);

    expect(screen.getByText('You chose to skip this package.')).toBeInTheDocument();
  });

  it('names an app the engine sent no name for by its id, not by its source package', () => {
    const action = { ...packageRow, id: 'tool', name: undefined, mapping: { ...packageRow.mapping, sourceId: 'winget:Example.ObscureTool' } };
    renderWithProviders(<DestinationSetupDetails actions={[action]} />);

    expect(screen.getByText('tool')).toBeInTheDocument();
    expect(screen.queryByText(/winget:/)).toBeNull();
  });
});

describe('SetupSettingResults for a setting that names only its module', () => {
  it('names the app that owns the module in this run, not the module id', () => {
    const setting = { moduleId: 'apps.example-tool', id: 'editor.fontSize', status: 'applied' };
    renderWithProviders(<SetupSettingResults items={[setting]} actions={[skippedCatalogRow]} />);

    expect(screen.getByText('Example Tool · editor.fontSize')).toBeInTheDocument();
    expect(screen.queryByText(/apps\.example-tool/)).toBeNull();
  });
});

describe('reasons of a program that was skipped or failed', () => {
  const action = (reason: string) => ({ ...crossOsAction, status: 'skipped', reason });

  it.each([
    ['backend_unavailable', 'This computer is not set up for it yet.'],
    ['build_failed', "Couldn't download or build this app."],
    ['file_conflict', 'Another app already provides one of its files.'],
  ])('reads %s in plain words on its card and its settings row', (reason, text) => {
    renderWithProviders(
      <>
        <DestinationSetupDetails actions={[action(reason)]} />
        <SetupSettingResults items={[{ id: 'editor.fontSize', appId: 'vscodium-vscodium', status: 'skipped', reason }]} actions={[action(reason)]} />
      </>,
    );
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Settings outcomes' })).toHaveTextContent(text);
    expect(screen.queryByText(new RegExp(reason))).toBeNull();
  });
});

describe('reasons on settings rows', () => {
  const row = (reason: string, extra: object = {}) =>
    ({ appId: 'vscodium-1', moduleId: 'apps.vscodium', id: 'editor.fontSize', status: 'skipped', reason, ...extra });

  it.each([
    ['setting_target_changed', 'The setting has moved since setup, so its value stays.'],
    ['settings_file_moved', 'The settings folder is not the one setup used.'],
    ['app_version_unsupported', 'The installed version is too old. Update the app, then try again.'],
    ['process_observation_failed', 'Endstate could not check whether the app is open. Close it, then try again.'],
    ['recovery_required', 'An interrupted restore has to be finished first.'],
    ['desktop_change_refused', 'The desktop refused this change.'],
  ])('says %s in plain words', (reason, text) => {
    renderWithProviders(<SetupSettingResults items={[row(reason)]} />);
    expect(screen.getByRole('listitem')).toHaveTextContent(text);
    expect(screen.queryByText(new RegExp(reason))).toBeNull();
  });

  it('shows the engine\'s warning message for a code it does not know', () => {
    renderWithProviders(
      <SetupSettingResults
        items={[row('invented_future_reason')]}
        warnings={[
          { code: 'invented_future_reason', message: 'Another app holds this setting.', moduleId: 'apps.other' },
          { code: 'invented_future_reason', message: 'Sign out, then try again.', moduleId: 'apps.vscodium' },
        ]}
      />,
    );
    expect(screen.getByRole('listitem')).toHaveTextContent('Sign out, then try again.');
    expect(screen.queryByText(/invented_future_reason|Another app holds/)).toBeNull();
  });

  it('says that it cannot explain an unknown code that came without a message, and never prints the code', () => {
    renderWithProviders(<SetupSettingResults items={[row('invented_future_reason')]} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('This version of Endstate cannot explain why. Update the app.');
    expect(screen.queryByText(/invented_future_reason/)).toBeNull();
  });
});
