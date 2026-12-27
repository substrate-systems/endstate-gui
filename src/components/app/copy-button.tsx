import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { InlineFeedbackPopover } from '@/components/ui/inline-feedback-popover';
import { copyText } from '@/lib/clipboard';
import { useMicroFeedback } from '@/lib/micro-feedback';

interface CopyButtonProps {
  /** Reads the text to copy when the button is pressed. */
  read: () => Promise<string> | string;
  children: ReactNode;
  /** For a list where the arrow keys move from row to row. */
  tabIndex?: number;
}

/** A small button that copies text and says "Copied" or "Copy failed" over itself. One per row: each owns its feedback. */
export function CopyButton({ read, children, tabIndex }: CopyButtonProps) {
  const feedback = useMicroFeedback();
  return (
    <Button
      ref={feedback.buttonRef}
      variant="ghost"
      size="sm"
      tabIndex={tabIndex}
      className="h-7 text-xs gap-1 relative"
      onClick={() => feedback.triggerAsync(async () => copyText(await read()), 'Copied', 'Copy failed')}
    >
      {children}
      <InlineFeedbackPopover feedback={feedback.feedback} />
    </Button>
  );
}
