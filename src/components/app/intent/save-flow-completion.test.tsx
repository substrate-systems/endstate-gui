import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '../../../test/test-utils';
import { answerOf, app, module } from '../../../test/save-answer';
import { capture, closeCard, openApp, openSave, saveButton, saveNow } from '../../../test/save-flow';

it('counts an app with settings once, whatever module or preference brings them', async () => {
  const result = capture();
  const [notes, paint, mail] = result.appsIncluded!;
  result.appsIncluded = [
    { ...notes, settingIdsByModule: { 'apps.notes': ['editor.fontSize', 'editor.tabSize', 'editor.theme'] } },
    { ...paint, settingIdsByModule: { 'apps.paint': ['paint.grid'] } },
    mail,
  ];
  await openSave({ onStartCapture: vi.fn().mockResolvedValue(result) });
  expect(screen.getByRole('button', { name: /3\s*with settings/ })).toBeVisible();
  const card = openApp('Notes');
  expect(card.getByText('3 files and folders, 3 preferences')).toBeVisible();
  closeCard();
  expect(screen.queryByText('editor.fontSize')).toBeNull();
});

it('says that the engine names no app for some settings, and not that an app is missing', async () => {
  const result = capture(answerOf([], [module('Studio')]));
  await openSave({ onStartCapture: vi.fn().mockResolvedValue(result) });
  expect(screen.getByRole('button', { name: /1\s*group of settings/ })).toBeVisible();
  const card = openApp('Settings of Studio');
  expect(card.getByText('Not known. Endstate names no app of this list.')).toBeVisible();
  expect(card.getByText('2 files and folders')).toBeVisible();
});

describe('SaveFlow completion', () => {
  it('keeps a clear completion state with a primary path back home', async () => {
    const { props } = await openSave();
    await saveNow();
    expect(props.onBack).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });

  it('can reveal the saved file location and save another copy', async () => {
    const { props } = await openSave();
    await saveNow();
    fireEvent.click(screen.getByRole('button', { name: 'Show the file' }));
    expect(props.onOpenSavedFolder).toHaveBeenCalledWith('C:\\Users\\example\\Documents\\Endstate\\Profiles\\my-computer.endstate');

    fireEvent.click(screen.getByRole('button', { name: 'Save another copy' }));
    await saveNow();
    expect(props.onSaveToFile).toHaveBeenCalledTimes(2);
    expect(vi.mocked(props.onSaveToFile).mock.calls[1][0]).toBe(vi.mocked(props.onSaveToFile).mock.calls[0][0]);
    expect(props.onStartCapture).toHaveBeenCalledTimes(1);
  });

  it('saved-login: leaves the settings with the login out, and saves only when the person says so', async () => {
    const held = answerOf([app('Notes'), app('Mail')], [module('Notes', { warnings: ['The saved settings of Notes have an address with a login in one file, at Notes/feeds.ini.'] })]);
    const { props } = await openSave({ onStartCapture: vi.fn().mockResolvedValue(capture(held)) });
    await saveNow();
    fireEvent.click(screen.getByRole('button', { name: 'Leave them out: Notes' }));
    // Nothing is written yet, and the card of the app says what goes.
    expect(props.onSaveToFile).toHaveBeenCalledTimes(1);
    expect(openApp('Notes').getByRole('switch', { name: 'Save its settings' })).not.toBeChecked();
    closeCard();
    expect(saveButton()).toBeEnabled();
  });

  it('omits the way to the file when its place is not known', async () => {
    await openSave({ onSaveToFile: vi.fn().mockResolvedValue({ saved: true }) });
    await saveNow();
    expect(screen.queryByRole('button', { name: 'Show the file' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Done' })).toBeVisible();
  });

  it('keeps the saved completion state when a second save is cancelled', async () => {
    const onSaveToFile = vi.fn().mockResolvedValueOnce({ saved: true, path: 'C:\\saves\\first.endstate' }).mockResolvedValueOnce({ saved: false });
    await openSave({ onSaveToFile });
    await saveNow();
    fireEvent.click(screen.getByRole('button', { name: 'Save another copy' }));
    await saveNow();
    expect(onSaveToFile).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('save-receipt-name')).toHaveTextContent('first.endstate');
  });

  it('returns to the saved completion after a failed second save is retried and cancelled', async () => {
    const onSaveToFile = vi.fn()
      .mockResolvedValueOnce({ saved: true, path: 'C:\\saves\\first.endstate' })
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValueOnce({ saved: false });
    await openSave({ onSaveToFile });
    await saveNow();
    fireEvent.click(screen.getByRole('button', { name: 'Save another copy' }));
    fireEvent.click(saveButton());
    expect(await screen.findByText('disk full', { exact: false })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByTestId('save-receipt-name')).toHaveTextContent('first.endstate'));
  });

  it('goes back to the receipt from another copy', async () => {
    const { props } = await openSave();
    await saveNow();
    fireEvent.click(screen.getByRole('button', { name: 'Save another copy' }));
    fireEvent.click(screen.getByTestId('save-flow-back'));
    await waitFor(() => expect(screen.getByRole('heading', { name: /^Saved/ })).toBeVisible());
    expect(props.onBack).not.toHaveBeenCalled();
  });
});
