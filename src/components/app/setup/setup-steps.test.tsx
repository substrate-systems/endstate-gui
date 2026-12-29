import { afterEach, expect, it, vi } from 'vitest';
import { useShowDetails } from '@/lib/use-show-details';
import { cleanup, render, screen, userEvent } from '@/test/test-utils';
import type { AppEvent } from '@/lib/apply-utils';
import { SetupSteps } from './setup-steps';

vi.mock('@/lib/use-show-details', () => ({ useShowDetails: vi.fn(() => false) }));
afterEach(() => { cleanup(); vi.mocked(useShowDetails).mockReturnValue(false); });

const SAID = 'open /home/example/.editorrc: permission denied';
const row = (restoreStatus: AppEvent['restoreStatus']): AppEvent =>
  ({ app: 'editor', action: 'restore', kind: 'restore', restoreStatus, name: 'Editor', secondary: '.editorrc', title: `Editor · .editorrc\n${SAID}` });

it('has the words of the engine on a failure only behind the details', async () => {
  const { rerender } = render(<SetupSteps events={[row('failed')]} />);
  expect(screen.getByRole('listitem')).toHaveTextContent(/^Editor.* · \.editorrc/);
  expect(screen.queryByText(new RegExp(SAID))).toBeNull();
  expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();

  vi.mocked(useShowDetails).mockReturnValue(true);
  rerender(<SetupSteps events={[row('failed')]} />);
  expect(screen.queryByText(new RegExp(SAID))).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Details' }));
  expect(screen.getByText(new RegExp(SAID))).toBeVisible();
});

it('has no details on a setting that came back', () => {
  vi.mocked(useShowDetails).mockReturnValue(true);
  render(<SetupSteps events={[row('restored')]} />);
  expect(screen.queryByRole('button', { name: 'Details' })).toBeNull();
});
