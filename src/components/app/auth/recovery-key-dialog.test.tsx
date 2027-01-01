/**
 * Recovery-key dialog — load-bearing contract §1 tests.
 *
 * What we pin here:
 *   - The Continue button is disabled until ≥ 2 save methods have been used.
 *   - The Copy save method counts.
 *   - The "Save to file" save method counts.
 *   - The temp file at `recoveryKeySavedTo` is removed on continue.
 *   - Pressing Escape does NOT close the dialog (no-escape-hatch invariant).
 *
 * The PDF path is exercised in a separate, narrower assertion to avoid
 * dragging a full jspdf dependency into the smoke tests.
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderWithProviders, screen, waitFor } from '@/test/test-utils';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from '@/components/ui/toast';
import { isPageHeld } from '@/lib/page-hold';
import { KEY_WORDS } from '@/test/recovery-key';
import { RecoveryKeyDialog } from './recovery-key-dialog';

const TWENTY_FOUR_WORDS = KEY_WORDS.join(' ');

const invokeMock = vi.fn();
const saveDialogMock = vi.hoisted(() => vi.fn());
const pdfTexts = vi.hoisted((): string[] => []);
const openFolderMock = vi.hoisted(() => vi.fn().mockResolvedValue({ ok: true }));

vi.mock('@/lib/tauri-bridge', () => ({
  invoke: (cmd: string, args?: Record<string, unknown>) => invokeMock(cmd, args),
  // Tests exercise the Tauri-runtime path (plugin-dialog + invoke). The
  // dialog has a separate browser-bridge fallback that uses Blob downloads;
  // not asserted here.
  isTauriRuntime: () => true,
  openFolder: openFolderMock,
}));

vi.mock('@tauri-apps/plugin-dialog', () => ({
  save: saveDialogMock,
}));

// jsPDF is invoked via `new jsPDF(...)`, so the mock has to be a real
// constructor. vi.fn() does not satisfy `new`. Class works.
vi.mock('jspdf', () => {
  return {
    default: class FakeJsPDF {
      internal = { pageSize: { getWidth: () => 612 } };
      setFont() {}
      setFontSize() {}
      text(text: string) { pdfTexts.push(text); }
      output() {
        return 'data:application/pdf;base64,SGVsbG8gV29ybGQ=';
      }
    },
  };
});

beforeEach(() => {
  pdfTexts.length = 0;
  openFolderMock.mockClear();
  saveDialogMock.mockReset();
  saveDialogMock.mockResolvedValue('C:\\Users\\test\\Downloads\\recovery.txt');
  invokeMock.mockReset();
  invokeMock.mockImplementation((cmd: string) => {
    if (cmd === 'read_text_file') return Promise.resolve(TWENTY_FOUR_WORDS);
    if (cmd === 'delete_file_silent') return Promise.resolve();
    if (cmd === 'write_text_file') return Promise.resolve();
    if (cmd === 'write_file_base64') return Promise.resolve();
    return Promise.resolve();
  });
  // jsdom doesn't ship a clipboard mock by default
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

describe('RecoveryKeyDialog (load-bearing)', () => {
  it('reads the 24 words and renders them in a numbered grid', async () => {
    renderWithProviders(
      <RecoveryKeyDialog
        open
        recoveryKeySavedTo="C:\\Users\\test\\AppData\\Local\\Endstate\\cache\\captures\\recovery-1.txt"
        email="user@example.com"
        onContinue={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('recovery-key-grid')).toBeInTheDocument(),
    );
    expect(screen.getByTestId('recovery-key-grid')).toHaveTextContent('worda');
    expect(screen.getByTestId('recovery-key-grid')).toHaveTextContent('wordx');
    expect(screen.getByTestId('saves-progress')).toHaveTextContent('0 of 2');
  });

  it('disables the Continue button until two save methods are used', async () => {
    const onContinue = vi.fn();
    renderWithProviders(
      <RecoveryKeyDialog
        open
        recoveryKeySavedTo="C:\\Users\\test\\recovery.txt"
        email="user@example.com"
        onContinue={onContinue}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('recovery-key-grid')).toBeInTheDocument(),
    );
    const continueBtn = screen.getByTestId('recovery-key-continue');
    expect(continueBtn).toBeDisabled();

    // First save method — Copy
    await userEvent.click(screen.getByTestId('save-method-copy'));
    await waitFor(() =>
      expect(screen.getByTestId('save-method-copy')).toHaveAttribute('data-saved', 'true'),
    );
    expect(continueBtn).toBeDisabled();
    expect(screen.getByTestId('saves-progress')).toHaveTextContent('1 of 2');

    // Second save method — Save to file
    await userEvent.click(screen.getByTestId('save-method-save-to-file'));
    await waitFor(() =>
      expect(screen.getByTestId('save-method-save-to-file')).toHaveAttribute(
        'data-saved',
        'true',
      ),
    );
    expect(continueBtn).toBeEnabled();

    // Continue — temp file is cleaned up. Use a relaxed check on the
    // invoke call: the engine path may be normalised differently across
    // jsdom and Node, so just match the command name + path field.
    await userEvent.click(continueBtn);
    await waitFor(() => expect(onContinue).toHaveBeenCalledTimes(1));
    const deleteCalls = invokeMock.mock.calls.filter(
      ([cmd]) => cmd === 'delete_file_silent',
    );
    expect(deleteCalls).toHaveLength(1);
    expect(deleteCalls[0][1]).toMatchObject({
      path: expect.stringMatching(/recovery\.txt$/),
    });
  });

  it('names its own copy of the key when it cannot delete it', async () => {
    invokeMock.mockImplementation((cmd: string) => cmd === 'read_text_file' ? Promise.resolve(TWENTY_FOUR_WORDS)
      : cmd === 'delete_file_silent' ? Promise.reject(new Error('in use')) : Promise.resolve());
    // The page is held until now, and free when the next one comes.
    const onContinue = vi.fn(() => expect(isPageHeld()).toBe(false));
    const page = (open: boolean) => <ToastProvider><RecoveryKeyDialog open={open} recoveryKeySavedTo="/cache/recovery-1.txt" email="user@example.com" onContinue={onContinue} /></ToastProvider>;
    const { rerender } = renderWithProviders(page(true));
    expect(isPageHeld()).toBe(true);
    await screen.findByTestId('recovery-key-grid');
    await userEvent.click(screen.getByTestId('save-method-copy'));
    await userEvent.click(screen.getByTestId('save-method-save-to-file'));
    await waitFor(() => expect(screen.getByTestId('recovery-key-continue')).toBeEnabled());
    await userEvent.click(screen.getByTestId('recovery-key-continue'));
    await waitFor(() => expect(onContinue).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Endstate could not delete its own copy of your recovery key. Delete the file recovery-1.txt in Endstate’s own folder')).toBeVisible();
    rerender(page(false));
    await userEvent.click(screen.getByRole('button', { name: 'Show the file' }));
    expect(openFolderMock).toHaveBeenCalledWith('/cache');
  });

  const noKey = (error: string, accountMade = true) => {
    invokeMock.mockImplementation((cmd: string) => cmd === 'read_text_file' ? Promise.reject(error) : Promise.resolve());
    const onContinue = vi.fn();
    renderWithProviders(<ToastProvider><RecoveryKeyDialog open accountMade={accountMade} recoveryKeySavedTo="/cache/recovery-1.txt" email="user@example.com" onContinue={onContinue} /></ToastProvider>);
    return onContinue;
  };

  it('leads on from a key that cannot be opened now, and reads it again (key-not-read)', async () => {
    const onContinue = noKey('Failed to read file: in use');
    expect(isPageHeld()).toBe(true);
    expect(await screen.findByRole('heading', { name: 'Endstate could not open your recovery key' })).toBeVisible();
    expect(screen.getByText('Your account works, and your password opens your saves')).toBeVisible();
    expect(screen.getByText('recovery-1.txt')).toBeVisible();
    expect(isPageHeld()).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Show the file' }));
    expect(openFolderMock).toHaveBeenCalledWith('/cache');
    await userEvent.click(screen.getByRole('button', { name: 'Go on for now' }));
    expect(onContinue).toHaveBeenCalledWith(true);
    expect(invokeMock).not.toHaveBeenCalledWith('delete_file_silent', expect.anything());

    invokeMock.mockImplementation(() => Promise.resolve(TWENTY_FOUR_WORDS));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('recovery-key-grid')).toBeVisible();
    expect(isPageHeld()).toBe(true);
  });

  it('says whose key a file from an earlier start holds, and puts that in each copy (key)', async () => {
    invokeMock.mockImplementation((cmd: string) => Promise.resolve(cmd === 'read_text_file'
      ? `# Endstate Cloud recovery key\n# Made on 2026-03-09 14:05 for first@example.com\n# A remark.\n\n${TWENTY_FOUR_WORDS}\n` : undefined));
    renderWithProviders(<RecoveryKeyDialog open recoveryKeySavedTo="/cache/recovery-1730000000000-a1b2c3.txt" onContinue={vi.fn()} />);
    expect(await screen.findByText('For first@example.com, made on 9 March 2026')).toBeVisible();

    await userEvent.click(screen.getByTestId('save-method-save-to-file'));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('write_text_file', expect.objectContaining({
      content: `# Endstate recovery key\n# Account: first@example.com\n# Made on: 9 March 2026\n# Anyone with this phrase can reset your passphrase and decrypt your data.\n\n${TWENTY_FOUR_WORDS}\n`,
    })));
    await userEvent.click(screen.getByTestId('save-method-save-as-pdf'));
    await waitFor(() => expect(pdfTexts).toEqual(expect.arrayContaining(['Account: first@example.com', 'Made on: 9 March 2026'])));
    expect(saveDialogMock.mock.calls.map(([options]) => options.defaultPath)).toEqual([
      'endstate-recovery-key-first@example.com-2026-03-09-a1b2c3.txt', 'endstate-recovery-key-first@example.com-2026-03-09-a1b2c3.pdf',
    ]);
  });

  it('takes the day of a key that was made just now from the clock of the person (key)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // One of these two is another day in UTC, unless the clock of the computer is UTC.
      for (const hour of [0, 23]) {
        vi.setSystemTime(new Date(2031, 2, 9, hour, 30));
        const { unmount } = renderWithProviders(<RecoveryKeyDialog open accountMade recoveryKeySavedTo="/cache/recovery-1.txt" email="user@example.com" onContinue={vi.fn()} />);
        expect(await screen.findByText('For user@example.com, made on 9 March 2031')).toBeVisible();
        unmount();
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads the account and the day behind a byte-order mark', async () => {
    invokeMock.mockResolvedValue(`\uFEFF# Made on 2026-03-09 14:05 for first@example.com\n\n${TWENTY_FOUR_WORDS}\n`);
    renderWithProviders(<RecoveryKeyDialog open recoveryKeySavedTo="/cache/recovery-1.txt" onContinue={vi.fn()} />);
    expect(await screen.findByText('For first@example.com, made on 9 March 2026')).toBeVisible();
  });

  it.each(['save-method-save-to-file', 'save-method-save-as-pdf'])('says why a copy cannot go into the folder that each start empties: %s', async (method) => {
    invokeMock.mockImplementation((cmd: string) => cmd === 'read_text_file' ? Promise.resolve(TWENTY_FOUR_WORDS)
      : Promise.reject(new Error(`Tauri invoke failed for '${cmd}': Endstate empties this folder when it starts. Choose another folder for your copy`)));
    renderWithProviders(<ToastProvider><RecoveryKeyDialog open recoveryKeySavedTo="/cache/recovery-1.txt" onContinue={vi.fn()} /></ToastProvider>);
    await screen.findByTestId('recovery-key-grid');
    await userEvent.click(screen.getByTestId(method));
    expect(await screen.findByText('Save failed: Endstate empties this folder when it starts. Choose another folder for your copy')).toBeVisible();
    expect(screen.getByTestId('saves-progress')).toHaveTextContent('0 of 2');
    if (method === 'save-method-save-to-file') expect(invokeMock).toHaveBeenCalledWith('write_text_file', expect.objectContaining({ isCopy: true }));
  });

  it('gives no day to a key of which nobody knows the day', async () => {
    renderWithProviders(<RecoveryKeyDialog open recoveryKeySavedTo="/cache/recovery-1730000000000-a1b2c3.txt" onContinue={vi.fn()} />);
    await screen.findByTestId('recovery-key-grid');
    await userEvent.click(screen.getByTestId('save-method-save-as-pdf'));
    await waitFor(() => expect(pdfTexts).toContain('Endstate recovery key'));
    expect(pdfTexts.join()).not.toMatch(/Made on|Account/);
  });

  it.each([true, false])('does not call a key lost when its file is only gone; account made: %s', async (accountMade) => {
    const onContinue = noKey('File does not exist', accountMade);
    expect(await screen.findByRole('heading', { name: 'The file with your recovery key is not there any more' })).toBeVisible();
    expect(screen.getByText(/If you moved the file, the key in it still works/)).toBeVisible();
    expect(screen.queryAllByText(/Your account works/)).toHaveLength(accountMade ? 1 : 0);
    expect(screen.queryByText(/lost$/)).toBe(accountMade ? null : screen.getByText(/if its password is lost$/));
    expect(screen.getByText('Not there any more')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Try again|Show the file/ })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Go on' }));
    expect(onContinue).toHaveBeenCalledWith(false);
  });

  it('says that the key is lost when its file is damaged, and leaves the file (key-not-read)', async () => {
    const onContinue = noKey('File is not text');
    expect(await screen.findByRole('heading', { name: 'Your recovery key is lost' })).toBeVisible();
    expect(screen.getByText('Your account works. Your password is now the only way to your saves')).toBeVisible();
    expect(screen.getByText('Damaged')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show the file' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Go on' }));
    expect(onContinue).toHaveBeenCalledWith(false);
    expect(invokeMock).not.toHaveBeenCalledWith('delete_file_silent', expect.anything());
  });

  it('counts the PDF save method', async () => {
    const onContinue = vi.fn();
    renderWithProviders(
      <RecoveryKeyDialog
        open
        recoveryKeySavedTo="C:\\Users\\test\\recovery.txt"
        email="user@example.com"
        onContinue={onContinue}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('recovery-key-grid')).toBeInTheDocument(),
    );

    await userEvent.click(screen.getByTestId('save-method-save-as-pdf'));
    await waitFor(() =>
      expect(screen.getByTestId('save-method-save-as-pdf')).toHaveAttribute(
        'data-saved',
        'true',
      ),
    );
    // Verify the PDF write went through write_file_base64 (binary-safe path)
    expect(invokeMock).toHaveBeenCalledWith(
      'write_file_base64',
      expect.objectContaining({ dataBase64: expect.any(String) }),
    );
  });

  it('shows the pending native dialog and blocks duplicate export attempts', async () => {
    let finishDialog: (path: string | null) => void = () => {};
    saveDialogMock.mockImplementationOnce(
      () => new Promise<string | null>((resolve) => {
        finishDialog = resolve;
      }),
    );

    renderWithProviders(
      <RecoveryKeyDialog
        open
        recoveryKeySavedTo="C:\\Users\\test\\recovery.txt"
        email="user@example.com"
        onContinue={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('recovery-key-grid')).toBeInTheDocument(),
    );

    const fileButton = screen.getByTestId('save-method-save-to-file');
    const pdfButton = screen.getByTestId('save-method-save-as-pdf');
    await userEvent.click(fileButton);

    expect(fileButton).toHaveAttribute('aria-busy', 'true');
    expect(fileButton).toBeDisabled();
    expect(pdfButton).toBeDisabled();

    await userEvent.click(pdfButton);
    expect(saveDialogMock).toHaveBeenCalledTimes(1);

    finishDialog(null);
    await waitFor(() => expect(fileButton).not.toHaveAttribute('aria-busy'));
    expect(fileButton).toBeEnabled();
    expect(pdfButton).toBeEnabled();
  });

  it('does not close on Escape (no-close-path invariant)', async () => {
    const onContinue = vi.fn();
    renderWithProviders(
      <RecoveryKeyDialog
        open
        recoveryKeySavedTo="C:\\Users\\test\\recovery.txt"
        email="user@example.com"
        onContinue={onContinue}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('recovery-key-grid')).toBeInTheDocument(),
    );
    await userEvent.keyboard('{Escape}');
    // Dialog content remains in the DOM and onContinue is not invoked.
    expect(screen.getByTestId('recovery-key-grid')).toBeInTheDocument();
    expect(onContinue).not.toHaveBeenCalled();
  });
});
