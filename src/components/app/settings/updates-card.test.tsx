import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { UpdatesCard } from './updates-card';
import { HostOsContext, type HostOs } from '@/lib/host-os';

vi.mock('@/components/UpdatePrompt', () => ({ runUpdateCheck: vi.fn() }));
vi.mock('@/lib/tauri-bridge', () => ({ isTauriRuntime: () => true }));

const renderOn = (os: HostOs | null) => render(<HostOsContext.Provider value={os}><UpdatesCard /></HostOsContext.Provider>);

describe('Updates card', () => {
  it('offers no check on Linux, where no update is published', () => {
    renderOn('linux');
    expect(screen.getByText('Updates for Linux are not published yet.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Check for updates' })).toBeNull();
  });
  it.each(['windows', 'darwin', null] as const)('keeps the check on %s', (os) => {
    renderOn(os);
    expect(screen.getByRole('button', { name: 'Check for updates' })).toBeEnabled();
  });
});
