import type { ReactNode } from 'react';
import { CommandWarningDetails } from '@/components/app/command-warning-list';
import type { KnownSave } from '@/lib/save-known';

export const Mark = () => <span aria-hidden="true" className="mr-2 inline-block h-3 w-3 rounded-[4px] bg-warning align-[-1px]" />;
export const INCOMPLETE_SAVE_NOTE = 'so some apps or settings may be missing';

/** On the receipt: places that Endstate could not read, and what it cannot say of this save. */
export function SaveUnknown({ known: { unreadWords, unsure }, children }: { known: Pick<KnownSave, 'unreadWords' | 'unsure'>; children: ReactNode }) {
  if (!unreadWords && unsure.length === 0) return null;
  return (
    <div role="note" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border py-2.5 first:border-t-0" data-testid="save-unread">
      <div className="max-h-24 min-w-0 overflow-y-auto">
        {unreadWords && <p className="break-words"><Mark />{unreadWords}, {INCOMPLETE_SAVE_NOTE}</p>}
        {unsure.map((note) => (
          <div key={note.text} className="break-words"><Mark />{note.text}{note.warning && <CommandWarningDetails warning={note.warning} />}</div>
        ))}
      </div>
      {children}
    </div>
  );
}
