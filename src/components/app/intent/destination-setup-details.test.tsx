import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders, screen } from '../../../test/test-utils';
import { SetupSettingResults } from './destination-setup-details';
import type { PortableSettingResult } from '@/types';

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

describe('names that a setup brings', () => {
  const odd = { ...crossOsAction, name: 'Photo\n\u202Eeditor', ref: 'photo\u202E-editor' };

  it('shows them in plain characters on one line', () => {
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
    expect(screen.getByRole('combobox', { name: 'Playback device for “Player”' })).toBeInTheDocument();
  });

  it('names the app from the setting row when the run carries no matching action', () => {
    renderWithProviders(<SetupSettingResults items={[{ ...setting, name: 'Player' }]} choices={{}} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Playback device for “Player”' })).toBeInTheDocument();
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
  ])('reads %s in plain words on its settings row', (reason, text) => {
    renderWithProviders(<SetupSettingResults items={[{ id: 'editor.fontSize', appId: 'vscodium-vscodium', status: 'skipped', reason }]} actions={[action(reason)]} />);
    expect(screen.getByRole('region', { name: 'Settings outcomes' })).toHaveTextContent(text);
    expect(screen.queryByText(new RegExp(reason))).toBeNull();
  });
});

it('says of a look what a setting will do, and not that something happened', () => {
  const rows = ['planned', 'skipped', 'failed'].map((status) => ({ id: `editor.${status}`, status }) as PortableSettingResult);
  renderWithProviders(<SetupSettingResults isLook items={rows} />);
  expect(screen.getAllByRole('listitem').map((row) => row.textContent!.split(' · ')[1])).toEqual(['To restore', 'Stays as it is', 'Does not come along']);
});

describe('reasons on settings rows', () => {
  const row = (reason: string, extra: object = {}) =>
    ({ appId: 'vscodium-1', moduleId: 'apps.vscodium', id: 'editor.fontSize', status: 'skipped', reason, ...extra });

  it.each([
    ['setting_target_changed', 'The setting has moved since setup, so its value stays.'],
    ['settings_file_moved', 'The settings folder is not the one setup used.'],
    ['app_version_unsupported', 'The installed version is too old. Update the app, then try again.'],
    ['process_observation_failed', 'Endstate could not check whether the app is open. Restart the computer and leave the app closed, then try again.'],
    ['recovery_required', 'An interrupted restore has to be finished first.'],
    ['desktop_change_refused', 'The desktop refused this change.'],
  ])('says %s in plain words', (reason, text) => {
    renderWithProviders(<SetupSettingResults items={[row(reason)]} />);
    expect(screen.getByRole('listitem')).toHaveTextContent(text);
    expect(screen.queryByText(new RegExp(reason))).toBeNull();
  });

  it('has the sentence of the engine for an unknown code, and never prints the code', () => {
    const { unmount } = renderWithProviders(<SetupSettingResults items={[row('invented_future_reason', { message: 'The blue lamp is still warm.' })]} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('The blue lamp is still warm.');
    unmount();
    renderWithProviders(<SetupSettingResults items={[row('invented_future_reason')]} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('Endstate gave no reason.');
    expect(screen.queryByText(/invented_future_reason/)).toBeNull();
  });
});
