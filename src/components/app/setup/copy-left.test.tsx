import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import type { ReadableCopy } from '@/lib/opened-saves';
import { renderWithProviders, screen } from '@/test/test-utils';

const saves = vi.hoisted(() => ({ copies: [] as unknown[] }));
vi.mock('@/lib/opened-saves', async (load) => ({ ...(await load<object>()), useReadableCopies: () => saves.copies }));
import { CopyLeft, CopySettings } from './copy-left';

const FOLDER = '/data/opened-saves/opened-1';
const copy = (isStuck = false): ReadableCopy => ({ folder: FOLDER, isStuck });
const actions = { onRemove: vi.fn(), isNeeded: vi.fn(), onShowFile: vi.fn() };
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
beforeEach(() => {
  saves.copies = [copy()];
  actions.onRemove.mockReset().mockResolvedValue(undefined);
  actions.isNeeded.mockReset().mockResolvedValue(false);
  actions.onShowFile.mockReset();
});

describe('the readable copy after a setup', () => {
  it('is named until it is removed, and then says so', async () => {
    renderWithProviders(<CopyLeft folder={FOLDER} {...actions} />);
    expect(screen.getByText('A copy of your save, without a password')).toBeVisible();
    await press('Remove the copy');
    expect(actions.onRemove).toHaveBeenCalledWith(FOLDER);
    expect(await screen.findByText('Removed')).toBeVisible();
  });

  it('is not there for another setup', () => {
    renderWithProviders(<CopyLeft folder="/data/opened-saves/opened-2" {...actions} />);
    expect(screen.queryByText(/A copy of your save/)).toBeNull();
  });

  it('stays and says where it is when it could not be removed', async () => {
    actions.onRemove.mockRejectedValue(new Error('in use'));
    renderWithProviders(<CopyLeft folder={FOLDER} {...actions} />);
    await press('Remove the copy');
    expect(await screen.findByText('It could not be removed. Delete it yourself')).toBeVisible();
    await press('Show the file');
    expect(actions.onShowFile).toHaveBeenCalledWith(FOLDER);
  });

  it('asks first when a later save can need it, and “Keep it” removes nothing', async () => {
    actions.isNeeded.mockResolvedValue(true);
    renderWithProviders(<CopyLeft folder={FOLDER} {...actions} />);
    await press('Remove the copy');
    expect(await screen.findByRole('dialog', { name: 'Remove the copy?' })).toBeVisible();
    await press('Keep it');
    expect(actions.onRemove).not.toHaveBeenCalled();
    await press('Remove the copy');
    await userEvent.click(await screen.findByRole('button', { name: 'Remove it' }));
    expect(actions.onRemove).toHaveBeenCalledTimes(1);
  });

  it('stands in the settings too, also one that Endstate could not remove by itself', () => {
    saves.copies = [copy(true)];
    renderWithProviders(<CopySettings {...actions} />);
    expect(screen.getByText('It could not be removed. Delete it yourself')).toBeVisible();
  });
});
