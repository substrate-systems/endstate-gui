import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { MS, play } from '@/lib/motion';
import { cn } from '@/lib/utils';

const EDGE = 12;

/** The place beside the anchor: right of it, else left, else over it. Always inside the window. */
export function placeBeside(
  anchor: { left: number; right: number; top: number }, card: { width: number; height: number }, view: { width: number; height: number },
): { left: number; top: number } {
  const right = anchor.right + EDGE;
  const left = anchor.left - EDGE - card.width;
  const inside = (value: number, size: number, limit: number) => Math.max(EDGE, Math.min(value, limit - size - EDGE));
  return {
    left: right + card.width + EDGE <= view.width ? right : left >= EDGE ? left : inside(anchor.left, card.width, view.width),
    top: inside(anchor.top - 2 * EDGE, card.height, view.height),
  };
}

/** The place above the anchor, with the same left edge, else below it. Always inside the window. */
export function placeAbove(
  anchor: { left: number; top: number; bottom: number }, card: { width: number; height: number }, view: { width: number; height: number },
): { left: number; top: number } {
  const above = anchor.top - EDGE - card.height;
  return {
    left: Math.max(EDGE, Math.min(anchor.left, view.width - card.width - EDGE)),
    top: above >= EDGE ? above : Math.max(EDGE, Math.min(anchor.bottom + EDGE, view.height - card.height - EDGE)),
  };
}

/** The same, with the middle of the card over the middle of the anchor. */
export function placeOver(anchor: { left: number; right: number; top: number; bottom: number }, card: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  // The rectangle of an element has no values of its own, so a spread would copy none.
  const { left, right, top, bottom } = anchor;
  return placeAbove({ left: (left + right - card.width) / 2, top, bottom }, card, view);
}

const PLACES = { beside: placeBeside, above: placeAbove, over: placeOver };

export interface AnchoredDialogProps {
  open: boolean;
  onClose: () => void;
  /** The element that the dialog belongs to. It gets the focus back. */
  anchor: () => HTMLElement | null;
  /** Beside the anchor by default. A menu of a button stands above it, and `over` puts it in the middle there. */
  side?: keyof typeof PLACES;
  className?: string;
  children: React.ReactNode;
}

/**
 * A modal dialog that stands beside the control that opened it, without a dark layer over the page.
 * `Dialog` always stands in the middle. Use `DialogTitle` and `DialogDescription` inside, as there.
 * Escape, the close button and a click outside close it. The close button has the focus first.
 */
export function AnchoredDialog({ open, onClose, anchor, side = 'beside', className, children }: AnchoredDialogProps) {
  const [content, setContent] = React.useState<HTMLDivElement | null>(null);
  const [place, setPlace] = React.useState<{ left: number; top: number } | null>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const anchorRef = React.useRef(anchor);
  anchorRef.current = anchor;

  React.useLayoutEffect(() => {
    if (!content) return;
    const put = () => {
      const control = anchorRef.current();
      const { left, right, top, bottom } = control?.getBoundingClientRect() ?? { left: 0, right: 0, top: 0, bottom: 0 };
      // offsetWidth, not the rectangle: the opening animation scales the latter.
      const card = { width: content.offsetWidth, height: content.offsetHeight };
      // Right of the whole box of the control when there is room, so that the box stays in sight.
      const edge = control?.closest('[data-beside]')?.getBoundingClientRect().right ?? right;
      const rect = { left, right: edge + card.width + 2 * EDGE <= window.innerWidth ? edge : right, top, bottom };
      setPlace(PLACES[side](rect, card, { width: window.innerWidth, height: window.innerHeight }));
    };
    put();
    window.addEventListener('resize', put);
    // The text of the card can change while it is open.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(put);
    observer?.observe(content);
    return () => {
      window.removeEventListener('resize', put);
      observer?.disconnect();
    };
  }, [content, side]);

  // It grows out of what opened it.
  const grown = React.useRef<HTMLDivElement | null>(null);
  React.useLayoutEffect(() => {
    if (!content || !place || grown.current === content) return;
    grown.current = content;
    const rect = anchorRef.current()?.getBoundingClientRect();
    if (!rect) return;
    const transformOrigin = `${(rect.left + rect.right) / 2 - place.left}px ${(rect.top + rect.bottom) / 2 - place.top}px`;
    play(content, [{ opacity: 0, transform: 'scale(.86)', transformOrigin }, { opacity: 1, transform: 'none', transformOrigin }], { ms: MS.peek });
  }, [content, place]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50" />
        <DialogPrimitive.Content
          ref={setContent}
          // Not `visibility`: Radix gives the focus to the dialog before it has its place.
          style={place ?? { left: 0, top: 0, opacity: 0 }}
          // Not on the first control: that one can change a choice, and a second press of Enter would do so.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            closeRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            anchorRef.current()?.focus();
          }}
          className={cn(
            'fixed z-50 max-h-[calc(100vh-24px)] max-w-[calc(100vw-24px)] overflow-y-auto rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl outline-none',
            className,
          )}
        >
          {children}
          <DialogPrimitive.Close ref={closeRef} className="absolute right-3.5 top-3.5 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
