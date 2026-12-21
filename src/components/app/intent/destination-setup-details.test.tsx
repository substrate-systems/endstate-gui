import { describe, it, expect, vi } from 'vitest';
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
