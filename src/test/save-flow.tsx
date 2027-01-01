import { expect, onTestFinished, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen, waitFor, within } from './test-utils';
import { answerOf, app, lost, module } from './save-answer';
import { SaveFlow, type CaptureResult, type SaveFlowProps } from '../components/app/intent/save-flow';

/** A capture of an invented computer: three apps, two with settings, one setting of Windows. */
export const capture = (more: Partial<CaptureResult> = {}): CaptureResult => ({
  draftText: '{"version":2,"apps":[]}',
  outputPath: 'C:\\cache\\capture.endstate',
  outputFormat: 'zip',
  ...answerOf(
    [app('Notes'), app('Paint', { source: 'msstore' }), app('Mail')],
    [
      module('Notes', { filesCaptured: 3 }), module('Mail', { filesCaptured: 1 }), module('Paint', lost('not_readable')),
      module('Taskbar', { id: 'windows-settings.taskbar', filesCaptured: 4 }),
    ],
  ),
  ...more,
});

/** The same computer with twenty more apps, for the search, which a page of few apps does not have. */
export const captureOfMany = (more: Partial<CaptureResult> = {}): CaptureResult => {
  const few = capture(more);
  return { ...few, appsIncluded: [...few.appsIncluded!, ...Array.from({ length: 20 }, (_, index) => app(`Other ${index + 1}`, { moduleIds: [] }))] };
};

export function saveProps(more: Partial<SaveFlowProps> = {}): SaveFlowProps {
  return {
    open: true,
    onBack: vi.fn(),
    engineConnected: true,
    isRunning: false,
    captureStage: null,
    liveAppEvents: [],
    onStartCapture: vi.fn().mockResolvedValue(capture()),
    onCaptureWithout: vi.fn().mockResolvedValue(capture({ partial: true })),
    onSaveToFile: vi.fn().mockResolvedValue({ saved: true, path: 'C:\\Users\\example\\Documents\\Endstate\\Profiles\\my-computer.endstate', onThisDisk: true }),
    onOpenSavedFolder: vi.fn(),
    folder: 'Documents, in the Endstate folder',
    ...more,
  };
}

export function renderSave(more: Partial<SaveFlowProps> = {}) {
  const props = saveProps(more);
  return { ...renderWithProviders(<SaveFlow {...props} />), props };
}

export const saveButton = () => screen.getByRole('button', { name: 'Save' });

/** Waits until the look is over. Save stands there before that, and cannot be pressed. */
export async function looked() {
  await screen.findByRole('button', { name: 'Save' });
  await waitFor(() => expect(screen.queryByRole('heading', { name: /^(Finding your apps|Looking at this computer|Waiting for another run of Endstate)$/ })).toBeNull());
}

/** Opens Save and waits until the scan is over. */
export async function openSave(more: Partial<SaveFlowProps> = {}) {
  const view = renderSave(more);
  await looked();
  return view;
}

export async function saveNow() {
  fireEvent.click(saveButton());
  await screen.findByRole('heading', { name: /^Saved/ });
}

/** The time after a look in which Save waits for the package manager is over. */
export function rested() {
  ahead += 6_000;
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => realNow() + ahead);
  onTestFinished(() => { ahead = 0; clock.mockRestore(); });
}
const realNow = Date.now.bind(Date);
let ahead = 0;

/** Settings without their app have only the name of it on their tile: "Settings of Notes" is the tile "Notes, settings only". */
export function openApp(name: string) {
  const alone = /^Settings of (.+)$/.exec(name)?.[1];
  fireEvent.click(screen.getByRole('button', { name: alone ? new RegExp(`^(${alone}, settings only|${name})(,|$)`) : new RegExp(`^${name}(,|$)`) }));
  return within(screen.getByRole('dialog'));
}
export const closeCard = () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
