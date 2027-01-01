import { describe, expect, it, vi } from 'vitest';
import type { CaptureWarning } from '@/types';
import { fireEvent, screen, within } from '../../../test/test-utils';
import { answerOf, app } from '../../../test/save-answer';
import { capture, closeCard, looked, openApp, openSave, rested, saveNow } from '../../../test/save-flow';

const warnings: CaptureWarning[] = [
  { code: 'store_source_unavailable', message: 'store command failed', driver: 'winget', source: 'msstore' },
  { code: 'winget_source_unavailable', message: 'community source command failed', driver: 'winget', source: 'winget' },
  { code: 'store_version_unpinned', message: '2 Store apps captured without versions', driver: 'winget', source: 'msstore' },
];
const scan = (more: object) => openSave({ onStartCapture: vi.fn().mockResolvedValue(capture(more)) });
const notes = () => screen.getByRole('list', { name: 'Notes about this save' });
const whatElse = () => fireEvent.click(screen.getByRole('button', { name: 'What else?' }));

describe('SaveFlow Store capture results', () => {
  it('preserves engine-supplied msstore identity without inferring it from IDs', async () => {
    await scan(answerOf([app('Store App', { id: '9EXAMPLE0001', source: 'msstore' }), app('Winget App', { id: '9EXAMPLE0002' })]));
    expect(openApp('Store App').getByText(/Microsoft Store/)).toBeVisible();
    closeCard();
    expect(openApp('Winget App').queryByText(/Microsoft Store/)).toBeNull();
  });

  it('names the sources that could not be read, before the save and with it, each with a way to look again', async () => {
    const { props } = await scan({ warnings });
    const expectAll = () => {
      expect(screen.getByTestId('save-unread')).toHaveTextContent("Endstate couldn't read Microsoft Store and Winget, so some apps or settings may be missing");
      expect(within(screen.getByTestId('save-unread')).getByRole('button', { name: 'Look again' })).toBeVisible();
    };
    expectAll();
    await saveNow();
    expect(screen.getByRole('heading', { level: 1, name: 'Saved, but not everything' })).toBeVisible();
    expectAll();
    rested();
    fireEvent.click(within(screen.getByTestId('save-unread')).getByRole('button', { name: 'Look again' }));
    await looked();
    expect(props.onStartCapture).toHaveBeenCalledTimes(2);
  });

  it('shows a portability warning as a note, before the save and with it', async () => {
    await scan({ warnings });
    fireEvent.click(screen.getByRole('button', { name: '1 note' }));
    const text = 'Affected Microsoft Store apps will restore to the latest available version rather than the exact captured version';
    expect(within(notes()).getAllByRole('listitem').map((entry) => entry.textContent)).toEqual([text]);
    closeCard();
    await saveNow();
    whatElse();
    expect(notes()).toHaveTextContent(text);
  });

  it('names a login before the save, where the person can still leave the app out', async () => {
    await scan({ warnings: [{ code: 'earlier_settings_unchecked', message: 'Nobody checked token.json.' }] });
    fireEvent.click(screen.getByRole('button', { name: '1 note' }));
    expect(notes()).toHaveTextContent('Nobody checked token.json. Look at them before you give the save to anyone.');
  });

  it('says at the app that a part can hold private data, and keeps registry wording out of the default view', async () => {
    await scan({
      warnings: [{
        code: 'config_secret_scope_conflict',
        message: 'Some Notes settings were not captured because the module marks the same registry location as private. The rest of its settings were captured.',
        moduleId: 'apps.notes',
      }],
    });
    expect(screen.queryByRole('button', { name: /note$/ })).toBeNull();
    const card = openApp('Notes');
    expect(card.getByText('Saved in part. A part is left out, because it can hold private data.')).toBeVisible();
    expect(screen.getByRole('dialog')).not.toHaveTextContent(/registry|apps\.notes/);
  });

  it('says in a note that a package manager is not on this computer, and still says "Saved"', async () => {
    await scan(answerOf([app('Notes')], [], {
      warnings: [{ code: 'optional_driver_unavailable', message: 'Optional capture driver chocolatey is unavailable', driver: 'chocolatey' }],
    }));
    expect(screen.queryByTestId('save-unread')).toBeNull();
    expect(screen.getByRole('button', { name: '1 note' })).toBeVisible();
    await saveNow();
    expect(screen.getByRole('heading', { level: 1, name: 'Saved' })).toBeVisible();
    whatElse();
    expect(notes()).toHaveTextContent('Chocolatey is not on this computer');
  });
});
