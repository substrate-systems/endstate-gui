import { describe, it, expect, vi } from 'vitest';
import { renderWithProviders, screen, userEvent, fireEvent } from '@/test/test-utils';
import { CompareRows, SaveChangesRow } from './daily-check-rows';

const noop = vi.fn();
const check = () => screen.getByRole('switch', { name: 'Check once a day' });
const time = () => screen.getByLabelText('Time of the daily check');
const copy = () => screen.getByRole('switch', { name: 'Then copy what changed to Endstate Cloud' });

function renderRows(overrides: Partial<React.ComponentProps<typeof CompareRows>> = {}) {
  return renderWithProviders(
    <CompareRows enabled={false} time="09:00" autoPush={false} autoPushAvailable={false} manifestAvailable onToggle={noop} onTimeChange={noop} onAutoPushToggle={noop} {...overrides} />,
  );
}

describe('the daily comparison in the settings', () => {
  it('shows whether it is on', () => {
    renderRows({ enabled: true });
    expect(check()).toBeChecked();
  });

  it('turns on with one press, because the switch is the consent', async () => {
    const onToggle = vi.fn();
    renderRows({ onToggle });
    await userEvent.click(check());
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('cannot be turned on before there is a save, and says what to do first', () => {
    renderRows({ manifestAvailable: false });
    expect(check()).toBeDisabled();
    expect(check()).toHaveAccessibleDescription('Save this computer first');
  });

  it('can still be turned off when the save is gone', () => {
    renderRows({ enabled: true, manifestAvailable: false });
    expect(check()).toBeEnabled();
  });

  it('says before it is turned on why it cannot run here, and what helps', () => {
    renderRows({ registrationBlock: { reason: 'EPHEMERAL_EXECUTABLE', remedy: 'Install the deb package, then try again.' } });
    expect(check()).toBeDisabled();
    expect(check()).toHaveAccessibleDescription('It cannot run from an AppImage. Install Endstate from a system package or install the command-line tool, then turn this on');
  });

  it('does not tell the person to save this computer when something else stands in the way', () => {
    renderRows({ manifestAvailable: false, registrationBlock: { reason: 'EPHEMERAL_EXECUTABLE' } });
    expect(screen.getByText(/cannot run from an AppImage/)).toBeInTheDocument();
    expect(screen.queryByText('Save this computer first')).toBeNull();
  });

  it.each([undefined, 'Install the Endstate deb package or the Endstate CLI, then register the schedule again from the installed copy.'])(
    'names no one package format as the help for an AppImage, whatever the engine sent (%s)', (remedy) => {
      renderRows({ registrationBlock: { reason: 'EPHEMERAL_EXECUTABLE', remedy } });
      expect(check()).not.toHaveAccessibleDescription(/\bdeb\b|\brpm\b/i);
    });

  it('shows the help of the engine for a reason it has no words for, and can still be turned off', () => {
    renderRows({ enabled: true, registrationBlock: { reason: 'SOMETHING_NEW', remedy: 'Do the engine thing.' } });
    expect(check()).toHaveAccessibleDescription('It cannot run on this computer. Do the engine thing.');
    expect(check()).toBeEnabled();
  });

  it('has its time beside the switch, and hands on a new one', () => {
    const onTimeChange = vi.fn();
    renderRows({ onTimeChange });
    expect(time()).toBeEnabled();
    expect(time()).toHaveValue('09:00');
    fireEvent.change(time(), { target: { value: '21:30' } });
    expect(onTimeChange).toHaveBeenCalledWith('21:30');
  });

  it('keeps the time still where the check cannot run', () => {
    renderRows({ registrationBlock: { reason: 'EPHEMERAL_EXECUTABLE' } });
    expect(time()).toBeDisabled();
  });

  it('offers the copy online only where there is a place for it', async () => {
    const { unmount } = renderRows();
    expect(screen.queryByRole('switch', { name: /^Then copy/ })).toBeNull();
    unmount();

    const onAutoPushToggle = vi.fn();
    renderRows({ autoPushAvailable: true, onAutoPushToggle });
    expect(copy()).not.toBeChecked();
    expect(copy()).toHaveAccessibleDescription('Makes a new save when something changed, and copies it there');
    await userEvent.click(copy());
    expect(onAutoPushToggle).toHaveBeenCalledWith(true);
  });

  it('gives a service with another name no name of Endstate', () => {
    renderRows({ autoPushAvailable: true, providerKind: 'self-hosted' });
    expect(screen.getByRole('switch', { name: 'Then copy what changed to your self-hosted backup' })).toBeInTheDocument();
    expect(screen.queryByText(/Endstate Cloud/)).toBeNull();
  });

  it('takes no press while the engine works on it', () => {
    renderRows({ busy: true, autoPushAvailable: true });
    expect(check()).toBeDisabled();
    expect(copy()).toBeDisabled();
  });

  it('asks before it forgets a copy that may be there already', async () => {
    const onDiscardAmbiguousUpload = vi.fn();
    renderRows({ uploadUncertainArtifactSha256: 'sha256:ambiguous', onDiscardAmbiguousUpload });

    await userEvent.click(screen.getByRole('button', { name: 'Forget this copy' }));
    expect(screen.getByRole('dialog', { name: 'Forget this copy?' })).toHaveTextContent('Your save on this computer stays.');
    // Enter keeps it.
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onDiscardAmbiguousUpload).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Forget this copy' }));
    await userEvent.click(screen.getByRole('button', { name: 'Forget it' }));
    expect(onDiscardAmbiguousUpload).toHaveBeenCalledOnce();
  });
});

describe('saving what changed, in the settings', () => {
  const row = () => screen.getByRole('switch', { name: 'Keep it up to date' });

  it('has the switch of the page Manage, and asks once for what nobody knew', async () => {
    const onChange = vi.fn();
    const onLook = vi.fn();
    renderWithProviders(<SaveChangesRow on={false} busy={false} onChange={onChange} onLook={onLook} />);
    expect(onLook).toHaveBeenCalledOnce();
    expect(row()).not.toBeChecked();
    expect(row()).toHaveAccessibleDescription('Once a day, in the copy on this computer. Settings only when you save');
    await userEvent.click(row());
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('claims neither on nor off while the engine has not said it', () => {
    renderWithProviders(<SaveChangesRow on={null} busy={false} onChange={noop} />);
    expect(row()).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Endstate could not read whether this is on');
  });
});
