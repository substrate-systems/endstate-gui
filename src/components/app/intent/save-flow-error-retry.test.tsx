import { expect, it, vi } from 'vitest';
import { fireEvent, screen } from '../../../test/test-utils';
import { capture, openSave, saveButton, saveNow } from '../../../test/save-flow';

it('retries save with the retained capture result without rescanning', async () => {
  const onSaveToFile = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce({ saved: true });
  const { props } = await openSave({ onSaveToFile });
  fireEvent.click(saveButton());
  expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. disk full');
  expect(screen.queryByText(/couldn't look/)).toBeNull();

  await saveNow();
  expect(onSaveToFile).toHaveBeenCalledTimes(2);
  expect(onSaveToFile.mock.calls[1][0]).toEqual(capture());
  expect(props.onStartCapture).toHaveBeenCalledTimes(1);
});
