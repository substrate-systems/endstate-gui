import { expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '../../../test/test-utils';
import { capture, openSave, saveButton } from '../../../test/save-flow';

it('retries save with the retained capture result without rescanning', async () => {
  const onSaveToFile = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce({ saved: true });
  const { props } = await openSave({ onSaveToFile });
  fireEvent.click(saveButton());
  expect(await screen.findByRole('heading', { name: 'Not saved' })).toHaveFocus();
  expect(screen.getByRole('alert')).toHaveTextContent('disk full');
  expect(screen.queryByText(/couldn't look/)).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByTestId('save-receipt')).toBeVisible();
  expect(onSaveToFile).toHaveBeenCalledTimes(2);
  expect(onSaveToFile.mock.calls[1][0]).toEqual(capture());
  expect(props.onStartCapture).toHaveBeenCalledTimes(1);
});

it('leads from a save that failed to the places, with all that the person chose', async () => {
  const onSaveToFile = vi.fn().mockRejectedValueOnce(new Error('Endstate can’t write to this folder')).mockResolvedValueOnce({ saved: true });
  await openSave({ onSaveToFile });
  fireEvent.click(saveButton());
  fireEvent.click(await screen.findByRole('button', { name: 'Choose another place' }));
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Where should it go?' })).getByRole('button', { name: 'Another folder' }));
  fireEvent.click(saveButton());
  expect(await screen.findByTestId('save-receipt')).toBeVisible();
  expect(onSaveToFile.mock.calls[1][1]).toMatchObject({ place: 'elsewhere' });
});
