import { describe, expect, it, vi } from 'vitest';
import { screen } from '../../../test/test-utils';
import { answerOf } from '../../../test/save-answer';
import { capture, openSave, saveNow } from '../../../test/save-flow';

// A capture of a Linux machine can hold native packages and no app the catalogue knows.
const packagesOnly = capture({ draftText: '', ...answerOf([]), sourceInventoryCounts: { apt: 12 } });
const scan = (result: unknown) => openSave({ onStartCapture: vi.fn().mockResolvedValue(result) });
const counts = () => screen.getByRole('group', { name: 'In this save' });

describe('a capture that holds packages', () => {
  it('names the packages per manager instead of "0 apps", and saves them', async () => {
    await scan(packagesOnly);
    expect(screen.getByRole('heading', { name: 'Save 12 apt packages' })).toBeVisible();
    expect(screen.queryByText(/0 apps/)).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    await saveNow();
    expect(screen.getByTestId('save-receipt-contents')).toHaveTextContent('12 apt packages');
  });

  it('keeps the app count beside the packages', async () => {
    await scan(capture({ sourceInventoryCounts: { apt: 12, dnf: 1 } }));
    expect(screen.getByRole('heading', { name: 'Save 3 apps' })).toBeVisible();
    expect(counts()).toHaveTextContent('12 apt packages');
    expect(counts()).toHaveTextContent('1 dnf package');
  });

  it('claims no packages when the engine reported none', async () => {
    await scan(capture());
    expect(counts()).not.toHaveTextContent(/package/);
  });
});
