import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders, screen } from '../../../test/test-utils';
import { DestinationSetupDetails } from './destination-setup-details';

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
