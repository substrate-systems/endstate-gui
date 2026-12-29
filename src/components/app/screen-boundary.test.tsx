import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderWithProviders, screen, userEvent } from '@/test/test-utils';
import { fileIsSaved, whileComputerChanges, whileWorkChanges } from '@/lib/computer-state';
import { Button } from '@/components/ui/button';
import { Page, ScreenBoundary } from './screen-boundary';

let isBroken = true;
function Screen() {
  if (isBroken) throw new Error('a fault in this screen');
  return <p>The screen</p>;
}

const NOTHING = 'Endstate changes nothing on this computer now.';
const MAY_GO_ON = 'What Endstate had started may still go on. Keep the computer on.';

describe('a screen that breaks', () => {
  beforeEach(() => {
    isBroken = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('screen-stopped: says that it stopped and that nothing changes, and leads back to the start', async () => {
    const onStart = vi.fn();
    renderWithProviders(<><ScreenBoundary onStart={onStart}><Screen /></ScreenBoundary><p>Another screen</p></>);

    expect(screen.getByRole('alert')).toHaveTextContent(NOTHING);
    expect(screen.getByRole('heading', { name: 'This screen stopped working' })).toHaveFocus();
    expect(screen.getByText('Another screen')).toBeInTheDocument();
    // The words of the fault mean nothing to a person. They are in the log.
    expect(screen.queryByText(/a fault in this screen/)).toBeNull();
    expect(console.error).toHaveBeenCalledWith('[screen]', expect.objectContaining({ message: 'a fault in this screen' }));

    isBroken = false;
    await userEvent.click(screen.getByRole('button', { name: 'Back to the start' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.getByText('The screen')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('screen-stopped: keeps the bar of the screen, and its Back leads to the start', async () => {
    const onStart = vi.fn();
    renderWithProviders(<ScreenBoundary onStart={onStart} bar={(leave) => <Button onClick={leave}>Back</Button>}><Screen /></ScreenBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent(`The rest of Endstate works. ${NOTHING}`);
    isBroken = false;
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.getByText('The screen')).toBeInTheDocument();
  });

  it('screen-stopped: copies what happened, and says whether it did', async () => {
    vi.stubGlobal('__APP_VERSION__', '9.9.9');
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('no'));
    renderWithProviders(<ScreenBoundary onStart={() => {}}><Screen /></ScreenBoundary>);
    await user.click(screen.getByRole('button', { name: 'Copy what happened' }));
    await user.click(await screen.findByRole('button', { name: 'It could not be copied' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    const text = writeText.mock.lastCall![0];
    expect(text).toMatch(/^Endstate 9\.9\.9\n/);
    expect(text).toContain('a fault in this screen');
    // Which part of the app it was.
    expect(text).toMatch(/at Screen\b/);
    vi.unstubAllGlobals();
  });

  it('says that a run may still go on for as long as one does', async () => {
    let end = () => {};
    const run = whileComputerChanges('apply', ['--enable-restore'], () => new Promise<void>((resolve) => { end = resolve; }));
    renderWithProviders(<ScreenBoundary><Screen /></ScreenBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent(MAY_GO_ON);
    expect(screen.queryByText(NOTHING)).toBeNull();

    await act(async () => { end(); await run; });
    expect(screen.getByRole('alert')).toHaveTextContent(NOTHING);
    expect(screen.queryByText(MAY_GO_ON)).toBeNull();

    // A look changes nothing.
    await act(async () => { await whileComputerChanges('apply', ['--dry-run'], async () => { expect(screen.getByRole('alert')).toHaveTextContent(NOTHING); }); });
  });

  /** Breaks a screen, and ends the command that runs meanwhile with this answer. */
  async function endsWith(command: string, answer: unknown) {
    let end = (_: unknown) => {};
    const run = whileComputerChanges(command, [], () => new Promise((resolve) => { end = resolve; }));
    renderWithProviders(<ScreenBoundary><Screen /></ScreenBoundary>);
    await act(async () => { end(answer); await run; });
  }

  it.each([
    ['apply', { envelope: { success: true, data: { outcome: 'complete' } } }, 'The setup finished. Open the same setup again to see what is here now.'],
    ['apply', { envelope: { success: true, data: { outcome: 'partial' } } }, 'The setup ended, but not all of it worked.'],
    ['apply', { envelope: { success: false, data: null } }, 'The setup did not finish.'],
    ['apply', {}, 'Endstate does not know how the setup ended.'],
    ['install-updates', { envelope: { success: true, data: { summary: { failed: 1 } } } }, 'The update ended, but not all of it worked. Look for updates again to see what is left.'],
    ['revert', { envelope: { success: true, data: { failCount: 0 } } }, 'The undo finished.'],
    ['capture', { envelope: { success: true, data: {} } }, 'If you had pressed Save, look for the file in your folder.'],
  ])('says how %s ended, because the screen for it is gone (%#)', async (command, answer, said) => {
    await endsWith(command, answer);
    expect(screen.getByRole('alert')).toHaveTextContent(said);
    expect(screen.getByRole('alert')).toHaveTextContent(NOTHING);
  });

  it.each([['worked', { success: true, data: {} }], ['failed', { success: false, data: null }]])('says where the save is once its file is written, also when the note about it %s', async (_how, envelope) => {
    const PLACE = '/home/example/Endstate/my-pc.endstate';
    let end = () => {};
    const run = whileWorkChanges('capture', async () => {
      await whileComputerChanges('capture', [], async () => ({ envelope: { success: true, data: {} } }));
      fileIsSaved(PLACE);
      void whileComputerChanges('saves', ['keep', '--from', PLACE], () => new Promise((resolve) => { end = () => resolve({ envelope }); }));
    });
    await act(async () => { await run; });
    renderWithProviders(<ScreenBoundary><Screen /></ScreenBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent(`Your save is written: ${PLACE} ${MAY_GO_ON}`);
    await act(async () => { end(); });
    expect(screen.getByRole('alert')).toHaveTextContent(`Your save is written: ${PLACE} ${NOTHING}`);
    expect(screen.queryByText(/change to your saves|did not finish|look for the file/)).toBeNull();

    // Another command is news, and the save is not.
    await act(async () => { await whileComputerChanges('revert', [], async () => ({ envelope: { success: true, data: {} } })); });
    expect(screen.getByRole('alert')).toHaveTextContent('The undo finished.');
    expect(screen.getByRole('alert')).not.toHaveTextContent(PLACE);
  });

  it('offers no start while a run goes on that no screen knows of', async () => {
    let end = () => {};
    const run = whileWorkChanges('apply', () => new Promise<void>((resolve) => { end = resolve; }));
    renderWithProviders(<ScreenBoundary><Screen /></ScreenBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent(MAY_GO_ON);
    expect(screen.queryByRole('button', { name: 'Back to the start' })).toBeNull();
    expect(screen.queryByText(/The rest of Endstate works/)).toBeNull();
    cleanup();

    // Beside a window that is still there, a screen may be left. The window starts nothing else meanwhile.
    renderWithProviders(<ScreenBoundary onStart={() => {}}><Screen /></ScreenBoundary>);
    expect(screen.getByRole('button', { name: 'Back to the start' })).toBeInTheDocument();
    cleanup();

    renderWithProviders(<ScreenBoundary><Screen /></ScreenBoundary>);
    await act(async () => { end(); await run; });
    expect(screen.getByRole('button', { name: 'Back to the start' })).toBeInTheDocument();
  });

  it('is also there for a page that breaks while it is built', () => {
    renderWithProviders(<ScreenBoundary><Page render={() => { throw new Error('a fault while it is built'); }} /></ScreenBoundary>);
    expect(screen.getByRole('heading', { name: 'This screen stopped working' })).toBeInTheDocument();
  });
});
