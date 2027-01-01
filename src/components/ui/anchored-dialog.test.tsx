import { describe, expect, it, vi } from 'vitest';
import { render, screen, userEvent } from '@/test/test-utils';
import { AnchoredDialog, placeAbove, placeBeside, placeOver } from './anchored-dialog';
import { DialogDescription, DialogTitle } from './dialog';
import { Button } from './button';

const view = { width: 800, height: 600 };
const card = { width: 340, height: 200 };

describe('a dialog that stands beside its control', () => {
  it('stands on the right when there is room, else on the left, else over it', () => {
    expect(placeBeside({ left: 40, right: 80, top: 100 }, card, view)).toEqual({ left: 92, top: 76 });
    expect(placeBeside({ left: 700, right: 740, top: 100 }, card, view)).toEqual({ left: 348, top: 76 });
    expect(placeBeside({ left: 200, right: 640, top: 100 }, card, view).left).toBe(200);
  });

  it('stays inside the window at the lower edge', () => {
    expect(placeBeside({ left: 40, right: 80, top: 580 }, card, view).top).toBe(388);
  });
});

describe('a menu above its button', () => {
  it('stands above it with the same left edge, inside the window', () => {
    expect(placeAbove({ left: 100, top: 520, bottom: 564 }, card, view)).toEqual({ left: 100, top: 308 });
    expect(placeAbove({ left: 700, top: 520, bottom: 564 }, card, view).left).toBe(448);
  });

  it('stands below it when there is no room above', () => {
    expect(placeAbove({ left: 100, top: 60, bottom: 104 }, card, view).top).toBe(116);
  });
});

describe('a list above a control in the middle', () => {
  it('has its middle over the middle of the control, inside the window', () => {
    expect(placeOver({ left: 300, right: 500, top: 520, bottom: 564 }, card, view)).toEqual({ left: 230, top: 308 });
    expect(placeOver({ left: 0, right: 100, top: 520, bottom: 564 }, card, view).left).toBe(12);
  });

  it('reads the rectangle of an element, which has no values of its own', () => {
    const rect = Object.create({ left: 300, right: 500, top: 520, bottom: 564 });
    expect(placeOver(rect, card, view)).toEqual({ left: 230, top: 308 });
  });
});

describe('a dialog of a control in a box', () => {
  const boxOf = (right: number) => {
    const box = document.createElement('div');
    box.setAttribute('data-beside', '');
    const button = box.appendChild(document.createElement('button'));
    box.getBoundingClientRect = () => ({ left: 20, right, top: 80, bottom: 300 }) as DOMRect;
    button.getBoundingClientRect = () => ({ left: 100, right: 160, top: 100, bottom: 130 }) as DOMRect;
    return button;
  };

  it.each([[300, '312px'], [window.innerWidth - 10, '172px']])('stands beside the whole box while there is room, else beside the control (box ends at %i)', (right, left) => {
    const button = boxOf(right);
    render(<AnchoredDialog open onClose={() => {}} anchor={() => button}><DialogTitle>Notes</DialogTitle><DialogDescription>A save</DialogDescription></AnchoredDialog>);
    expect(screen.getByRole('dialog').style.left).toBe(left);
  });
});

describe('the focus of a dialog that opens', () => {
  it('is on the close button, so a second press changes nothing', async () => {
    const [onClose, onChange] = [vi.fn(), vi.fn()];
    render(
      <AnchoredDialog open onClose={onClose} anchor={() => null}>
        <DialogTitle>Notes</DialogTitle>
        <DialogDescription>An app</DialogDescription>
        <Button onClick={onChange}>Leave it out</Button>
      </AnchoredDialog>,
    );
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
