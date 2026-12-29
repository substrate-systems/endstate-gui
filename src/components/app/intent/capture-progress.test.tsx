import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, screen } from '../../../test/test-utils';
import { CaptureProgress } from './capture-progress';

describe('CaptureProgress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows useful indeterminate feedback before the first engine stage', () => {
    renderWithProviders(<CaptureProgress stage={null} />);

    expect(screen.getByText('Starting…')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'At work' })).not.toHaveAttribute('aria-valuenow');
    expect(screen.queryByText(/\d+ s$/)).toBeNull();
  });

  it.each([
    ['inventory', 'Checking installed apps…'],
    ['settings', 'Collecting settings…'],
    ['packaging', 'Packing your save…'],
  ] as const)('maps %s to GUI-owned stage copy', (stage, copy) => {
    renderWithProviders(<CaptureProgress stage={stage} />);
    expect(screen.getByText(copy)).toHaveAttribute('aria-live', 'polite');
  });

  it('shows the app that came last in the place of the stage, which a screen reader still gets', () => {
    renderWithProviders(<CaptureProgress stage="inventory" note="Notes" />);
    expect(screen.getByText('Notes')).toBeVisible();
    expect(screen.getByText('Checking installed apps…')).toHaveClass('sr-only');
  });

  it('says that it waits, and not the stage of the look before', () => {
    renderWithProviders(<CaptureProgress stage="packaging" waiting />);
    expect(screen.getByText('Waiting a few seconds for the package manager…')).toBeInTheDocument();
    expect(screen.queryByText('Packing your save…')).toBeNull();
  });

  it('shows elapsed time and the exact reassurance at eight seconds without announcing the timer', () => {
    renderWithProviders(<CaptureProgress stage="inventory" />);

    act(() => vi.advanceTimersByTime(8_000));

    expect(screen.getByText('8 s')).not.toHaveAttribute('aria-live');
    expect(screen.getByText(/^Still looking\. With many apps this takes longer\./)).toBeInTheDocument();
  });

  it('clears its elapsed timer when unmounted', () => {
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
    const { unmount } = renderWithProviders(<CaptureProgress stage={null} />);

    unmount();

    expect(clearIntervalSpy).toHaveBeenCalled();
    clearIntervalSpy.mockRestore();
  });
});
