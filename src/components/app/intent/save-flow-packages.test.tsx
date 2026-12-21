import { describe, expect, it, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen } from '../../../test/test-utils';
import { SaveFlow } from './save-flow';

// A capture of a Linux machine can hold native packages and no app the catalogue knows.
const packageOnlyCapture = {
  count: 0,
  draftText: '',
  apps: [],
  outputPath: '/cache/capture.zip',
  outputFormat: 'zip' as const,
  sourceInventoryCounts: { apt: 12 },
};

async function scan(result: unknown) {
  renderWithProviders(
    <SaveFlow
      onBack={vi.fn()}
      engineConnected={true}
      isRunning={false}
      captureStage={null}
      liveAppEvents={[]}
      onStartCapture={vi.fn().mockResolvedValue(result)}
      onSaveToFile={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /start scan/i }));
  await screen.findByText('Scan complete');
}

describe('scan result of a capture that holds packages', () => {
  it('names the packages per manager instead of "Found 0 apps"', async () => {
    await scan(packageOnlyCapture);

    expect(screen.getByText('Found 12 apt packages')).toBeVisible();
    expect(screen.queryByText(/0 apps/)).not.toBeInTheDocument();
  });

  it('keeps the app count beside the packages', async () => {
    await scan({
      ...packageOnlyCapture,
      count: 3,
      apps: [{ id: 'VideoLAN.VLC', name: 'VLC media player' }],
      sourceInventoryCounts: { apt: 12, dnf: 1 },
    });

    expect(screen.getByText('Found 3 apps, 12 apt packages and 1 dnf package')).toBeVisible();
  });

  it('claims no packages when the engine reported none', async () => {
    await scan({
      count: 2,
      draftText: '{"version":2,"apps":[]}',
      apps: [{ id: 'VideoLAN.VLC', name: 'VLC media player' }],
      outputPath: '/cache/capture.zip',
      outputFormat: 'zip' as const,
    });

    expect(screen.getByText('Found 2 apps')).toBeVisible();
    expect(screen.queryByText(/package/)).not.toBeInTheDocument();
  });
});
