import { useLayoutEffect, useState, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { MS, play } from '@/lib/motion';
import { cn } from '@/lib/utils';

interface QuestionProps {
  open: boolean;
  /** Escape or a press beside the question. It is the same as the first button, which never loses anything. */
  onClose: () => void;
  title: string;
  /** What is lost with the other answer. */
  text: ReactNode;
  /** What the answer changes, one by one, when there is more than a sentence of it. */
  list?: ReactNode;
  /** The answer that loses nothing comes first, and it has the focus. */
  children: ReactNode;
  /** What asked the question, when it cannot keep the focus while Endstate looks. It gets the focus back. */
  from?: () => HTMLElement | null;
  className?: string;
}

/** A question in the middle of the window. It is only there when going on could lose something. */
export function Question({ open, onClose, title, text, list, children, from, className }: QuestionProps) {
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (content) play(content, [{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'none' }], { ms: MS.peek });
  }, [content]);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/[0.66]" />
        <DialogPrimitive.Content
          ref={setContent}
          onCloseAutoFocus={from && ((event) => { event.preventDefault(); from()?.focus(); })}
          className={cn('fixed inset-0 z-50 m-auto h-fit max-h-[calc(100vh-24px)] w-[460px] max-w-[calc(100vw-40px)] overflow-y-auto rounded-[18px] border border-foreground/[0.18] bg-card p-7 text-center text-foreground shadow-2xl outline-none', className)}
        >
          <DialogPrimitive.Title className="break-words text-[21px] font-semibold leading-tight tracking-[-0.02em]">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-2 text-balance text-[15px] leading-[1.45] text-foreground/80">{text}</DialogPrimitive.Description>
          {list}
          <div className="mt-[22px] flex flex-wrap justify-center gap-2.5 [&>button]:h-11 lg:[&>button]:h-11">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
