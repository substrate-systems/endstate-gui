import { expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '../../../test/test-utils';
import { answerOf, app, module } from '../../../test/save-answer';
import { capture, openSave } from '../../../test/save-flow';

it('lists captured Windows settings under their own heading, not as settings without an app installer', async () => {
  await openSave({
    onStartCapture: vi.fn().mockResolvedValue(capture(answerOf([app('Editor')], [
      module('Shell dotfiles'), module('Windows taskbar: alignment', { id: 'windows-settings.taskbar' }),
    ]))),
  });
  fireEvent.click(screen.getByRole('button', { name: 'List' }));
  const settingsOnly = within(screen.getByRole('region', { name: 'Settings on their own, 1 of 1' }));
  expect(settingsOnly.getByText('Settings of Shell dotfiles')).toBeVisible();
  expect(settingsOnly.queryByText('Windows taskbar: alignment')).toBeNull();
  expect(within(screen.getByRole('region', { name: 'Windows settings, 1 of 1' })).getByText('Windows taskbar: alignment')).toBeVisible();
});
