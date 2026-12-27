import { expect, it, vi } from 'vitest';
import { screen } from '../../../test/test-utils';
import { renderSave } from '../../../test/save-flow';
import { SaveFlow } from './save-flow';

it('renders fallback feedback immediately and preserves an engine stage when items arrive', () => {
  const { props, rerender } = renderSave({ onStartCapture: vi.fn(() => new Promise<never>(() => {})) });
  expect(screen.getByText('Starting capture…')).toBeInTheDocument();

  rerender(
    <SaveFlow {...props} isRunning captureStage="settings" liveAppEvents={[{ app: 'Example.Notes', name: 'Notes', action: 'present', statusKey: 'present', reason: 'detected' }]} />,
  );

  expect(screen.getByText('Collecting settings…')).toBeInTheDocument();
  expect(screen.getByRole('group', { name: 'In this save' })).toHaveTextContent('1 found');
});
