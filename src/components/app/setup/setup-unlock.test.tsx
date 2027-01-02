import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { failureOf, type LockFailure, type LockFailureKind } from '@/lib/locked-save';
import type { LockedWork } from '@/lib/use-locked-save';
import { act, renderWithProviders, screen } from '@/test/test-utils';
import { SetupUnlock } from './setup-unlock';

const FILE = { path: '/stick/work (locked).endstate', name: 'work (locked).endstate' };
const PASSWORD = 'seven quiet lamps, invented';
const calls = { onOpen: vi.fn(), onLeave: vi.fn(), onBrowse: vi.fn(), onShowFile: vi.fn() };
let become: (work: LockedWork<unknown>) => void;
function Page({ hasCloud = true }: { hasCloud?: boolean }) {
  const [work, setWork] = useState<LockedWork<unknown>>({ phase: 'asks' });
  become = (next) => act(() => setWork(next));
  return <SetupUnlock file={FILE} work={work} {...calls} hasCloud={hasCloud} />;
}
const fail = (kind: LockFailureKind, more: Partial<LockFailure> = {}) => become({ phase: 'failed', failure: failureOf(kind, 'Said', more) });
const field = () => screen.getByLabelText<HTMLInputElement>('Password');
const type = async () => { await userEvent.type(field(), PASSWORD); await userEvent.click(screen.getByRole('button', { name: 'Open' })); };
const title = () => screen.getByRole('heading', { level: 1 }).textContent;

beforeEach(() => { Object.values(calls).forEach((call) => call.mockReset()); });

describe('the password of a save', () => {
  it('gives the field the focus, and opens nothing without a password', async () => {
    renderWithProviders(<Page />);
    expect(field()).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(calls.onOpen).not.toHaveBeenCalled();
    expect(field()).toHaveFocus();
    await userEvent.type(field(), `${PASSWORD}{Enter}`);
    expect(calls.onOpen).toHaveBeenCalledWith(PASSWORD);
    // The page itself does not hold it, so no picture of its text does.
    expect(document.documentElement.outerHTML).not.toContain('quiet lamps');
  });

  it('selects a wrong password, says no more than is known, and takes it back while the person types', async () => {
    renderWithProviders(<Page />);
    await type();
    become({ phase: 'working' });
    expect(screen.getByRole('status')).toHaveTextContent('Opening it. This takes a few seconds');
    expect(field()).toHaveAttribute('readonly');
    fail('wrong-password');
    expect(field()).toHaveFocus();
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, PASSWORD.length]);
    expect(field()).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent('This password does not open the save');
    expect(screen.getByText(/it may be damaged/)).toBeVisible();
    await userEvent.type(field(), 'x');
    expect(field()).toBeValid();
    expect(screen.queryByText('This password does not open the save')).toBeNull();
  });

  it('says whether the password is in sight', async () => {
    renderWithProviders(<Page />);
    const show = screen.getByRole('button', { name: 'Show the password' });
    expect(show).toHaveAttribute('aria-pressed', 'false');
    expect(field().type).toBe('password');
    await userEvent.click(show);
    expect(show).toHaveAttribute('aria-pressed', 'true');
    expect(field().type).toBe('text');
  });

  it('keeps the password after too little memory', async () => {
    renderWithProviders(<Page />);
    await type();
    fail('no-answer');
    expect(screen.getByRole('alert')).toHaveTextContent('It stopped before the save was open. Often there was too little free memory. Close other programs and try again.');
    expect(field()).toBeValid();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(calls.onOpen).toHaveBeenLastCalledWith(PASSWORD);
  });

  it('never blames the password for a damaged file', async () => {
    renderWithProviders(<Page />);
    await type();
    fail('damaged');
    expect(title()).toBe('This file is damaged or incomplete');
    expect(screen.queryByText(/password/i)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Open another file' }));
    expect(calls.onBrowse).toHaveBeenCalled();
  });

  it('names each unfinished copy with the reason, and tries again with the same password', async () => {
    renderWithProviders(<Page />);
    await type();
    fail('readable-copy-left', { places: ['/other/a.tmp', '/other/b.tmp'], because: failureOf('no-space', '') });
    expect(title()).toBe('The save did not open');
    expect(screen.getByRole('alert')).toHaveTextContent('The disk is full. Your locked file is as it was');
    expect(screen.getAllByText('An unfinished copy, without a password')).toHaveLength(2);
    await userEvent.click(screen.getAllByRole('button', { name: 'Show the file' })[1]);
    expect(calls.onShowFile).toHaveBeenCalledWith('/other/b.tmp');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(calls.onOpen).toHaveBeenCalledTimes(2);
    expect(calls.onOpen).toHaveBeenLastCalledWith(PASSWORD);
    become({ phase: 'working' });
    expect(field()).toHaveValue(PASSWORD);
  });

  it.each<[LockFailureKind, string]>([
    ['locked-with-key', 'It is locked with a key and not with a password. Your locked file is as it was'],
    ['not-a-save', 'What is in it is not a save of Endstate. Your locked file is as it was'],
    ['too-costly', 'It asks for more memory than Endstate allows. Your locked file is as it was'],
    ['not-found', 'The file is not there any more'],
    ['other', 'The engine said this. Your locked file is as it was'],
  ])('gives the reason for %s without a row', (kind, text) => {
    renderWithProviders(<Page />);
    fail(kind, { said: 'The engine said this.' });
    expect(screen.getByRole('alert').textContent).toBe(text);
    expect(screen.queryByText(/unfinished copy/)).toBeNull();
  });

  it('shows what helps without the password, and forgets what was typed', async () => {
    renderWithProviders(<Page />);
    await type();
    fail('wrong-password');
    await userEvent.click(screen.getByRole('button', { name: 'I forgot it' }));
    expect(title()).toBe('This file stays locked');
    await userEvent.click(screen.getByRole('button', { name: 'Type the password again' }));
    expect(field()).toHaveValue('');
    expect(field()).toBeValid();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field()).toHaveFocus();
  });
});
