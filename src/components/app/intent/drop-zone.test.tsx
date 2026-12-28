import { describe, it, expect, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { createEvent, renderWithProviders, screen, fireEvent } from '../../../test/test-utils';
import { DropArea, NativeProfileDropFeedback } from './drop-zone';

function createFile(name: string): File {
  return new File(['content'], name, { type: 'application/octet-stream' });
}
const holding = (...names: string[]) => ({ dataTransfer: { files: names.map(createFile) } });

function page(more: Partial<Parameters<typeof DropArea>[0]> = {}) {
  const props = { onFileDrop: vi.fn(), onUnsupportedFiles: vi.fn() };
  renderWithProviders(<DropArea {...props} {...more}>{(choose) => <Button onClick={choose}>Open another file</Button>}</DropArea>);
  return { ...props, area: screen.getByTestId('drop-zone') };
}
const saysDrop = () => screen.queryByText('Drop to open it') !== null;

describe('a page that takes a file anywhere', () => {
  it('says so while a file that it takes is over it, and not before or after', () => {
    const { area } = page();
    expect(saysDrop()).toBe(false);
    fireEvent.dragEnter(area, holding('profile.json5'));
    fireEvent.dragOver(area, holding('profile.json5'));
    expect(saysDrop()).toBe(true);
    // From one part of the page to another, the file is still over it.
    // The drag events of the test browser have no `relatedTarget` of their own.
    fireEvent(area, Object.defineProperty(createEvent.dragLeave(area), 'relatedTarget', { value: screen.getByRole('button') }));
    expect(saysDrop()).toBe(true);
    fireEvent.dragLeave(area, holding('profile.json5'));
    expect(saysDrop()).toBe(false);
  });

  it('never says it for a file that it does not take', () => {
    const { area } = page();
    fireEvent.dragEnter(area, holding('notes.txt'));
    fireEvent.dragOver(area, holding('notes.txt'));
    expect(saysDrop()).toBe(false);
  });

  it('opens what was dropped, with every ending of a save', () => {
    const { area, onFileDrop, onUnsupportedFiles } = page();
    const names = ['a.json', 'b.jsonc', 'c.json5', 'd.zip', 'e.endstate', 'f.ENDSTATE'];
    fireEvent.dragOver(area, holding(...names));
    fireEvent.drop(area, holding(...names));
    expect(onFileDrop).toHaveBeenCalledTimes(1);
    expect(onFileDrop.mock.calls[0][0].map(({ name }: File) => name)).toEqual(names);
    expect(onUnsupportedFiles).not.toHaveBeenCalled();
    expect(saysDrop()).toBe(false);
  });

  // A drop of only unsupported files used to do nothing at all, so the user
  // could not tell whether Endstate had seen the file.
  it('names the files that it does not take, and opens the others', () => {
    const { area, onFileDrop, onUnsupportedFiles } = page();
    fireEvent.drop(area, holding('readme.txt'));
    expect(onFileDrop).not.toHaveBeenCalled();
    expect(onUnsupportedFiles).toHaveBeenLastCalledWith(['readme.txt']);
    fireEvent.drop(area, holding('readme.txt', 'profile.jsonc'));
    expect(onFileDrop.mock.calls[0][0].map(({ name }: File) => name)).toEqual(['profile.jsonc']);
  });

  it('takes nothing while something runs', () => {
    const onBrowse = vi.fn();
    const { area, onFileDrop } = page({ disabled: true, onBrowse });
    fireEvent.dragOver(area, holding('profile.zip'));
    expect(saysDrop()).toBe(false);
    fireEvent.drop(area, holding('profile.zip'));
    fireEvent.click(screen.getByRole('button', { name: 'Open another file' }));
    expect(onFileDrop).not.toHaveBeenCalled();
    expect(onBrowse).not.toHaveBeenCalled();
  });

  it('opens the dialog of the system on a press, and nothing on a click beside it', () => {
    const onBrowse = vi.fn();
    const { area } = page({ onBrowse });
    fireEvent.click(area);
    expect(onBrowse).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open another file' }));
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it('offers the files of saves in the dialog of a browser', () => {
    page();
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.accept).toBe('.endstate,.zip,.json,.jsonc,.json5');
    expect(input).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('NativeProfileDropFeedback', () => {
  it('shows App-level landing feedback and clears with controlled state', () => {
    const { rerender } = renderWithProviders(<NativeProfileDropFeedback visible />);
    expect(screen.getByRole('status')).toHaveTextContent('Drop to open it');
    rerender(<NativeProfileDropFeedback visible={false} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
