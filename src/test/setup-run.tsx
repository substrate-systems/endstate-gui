import { HostOsContext, type HostOs } from '../lib/host-os';
import type { ComponentProps } from 'react';
import { vi } from 'vitest';
import { SetupRunUndo } from '../components/app/setup/setup-run-undo';
import { useSetupCheck } from '../components/app/setup/setup-check';
import { asked } from '../lib/run-undo';
import { renderWithProviders, screen, userEvent } from './test-utils';

type UndoProps = ComponentProps<typeof SetupRunUndo>;

/** The undo of one setup, as the flow opens it: after a preview of each part. */
export async function openRunUndo({ onRollback, onRevert, hostOs = null, ...more }: Pick<UndoProps, 'onRollback'> & Partial<UndoProps> & { hostOs?: HostOs | null }) {
  const initialRollback = await asked(() => onRollback(true));
  const initialRevert = onRevert && await asked(() => onRevert(true));
  return renderWithProviders(
    <HostOsContext.Provider value={hostOs}><SetupRunUndo setup="this setup" onLeave={vi.fn()} {...more} onRollback={onRollback} onRevert={onRevert} initialRollback={initialRollback} initialRevert={initialRevert} /></HostOsContext.Provider>,
  );
}

const CONFIRM = { name: /^Undo (this setup|the settings|\d+ apps?)$/ };
export const confirmButton = () => screen.queryByRole('button', CONFIRM);
export const confirmUndo = async () => userEvent.click(await screen.findByRole('button', CONFIRM));
/** Another preview after an undo that left something. */
export const lookAgainButton = () => screen.queryByRole('button', { name: /^(Check|Try) again$/ });

type CheckProps = Parameters<typeof useSetupCheck>[0];
function Check(props: CheckProps) {
  const { button, result } = useSetupCheck(props);
  return <>{button}{result}</>;
}

/** Presses "Check it" of a finished setup. */
export async function checkSetup(props: CheckProps) {
  renderWithProviders(<Check {...props} />);
  await userEvent.click(screen.getByRole('button', { name: 'Check it' }));
}
