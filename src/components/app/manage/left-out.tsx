import { useRef, useState } from 'react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { LeftOut } from '@/lib/manage-model';
import { formatCount } from '@/lib/pluralize';
import { quotedName } from '@/lib/setup-text';

/** How many apps the line names. A button opens the names of all. */
const NAMED = 3;

/** The apps that "Update all" leaves out, and why. */
export function LeftOutLine({ groups }: { groups: LeftOut[] }) {
  return (
    <p data-testid="manage-left-out" className="-my-1 max-w-[720px] break-words text-center text-[13px] leading-4 lg:my-0 text-muted-foreground">
      {groups.map((group) => <Group key={group.why} {...group} />)}
    </p>
  );
}

function Group({ names, why }: LeftOut) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const rest = names.length - NAMED;
  return (
    <>
      {`Left out: ${names.slice(0, NAMED).map((name) => quotedName(name)).join(', ')}`}
      {rest > 0 && (
        <>
          {' '}
          <Button ref={button} variant="link" size="inline" aria-haspopup="dialog" className="text-[13px] leading-4 text-foreground underline" onClick={() => setOpen(true)}>{`and ${rest} more`}</Button>
          <AnchoredDialog open={open} onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="w-[340px] p-5">
            <DialogTitle className="pr-8 text-base font-semibold leading-tight tracking-normal">{formatCount(names.length, 'app')} left out</DialogTitle>
            <DialogDescription className="mt-1 text-[13px] text-muted-foreground">{why}</DialogDescription>
            {/* The keyboard has to reach a list that scrolls. */}
            <ul tabIndex={0} aria-label="Apps left out" className="mt-3 max-h-[240px] space-y-1.5 overflow-y-auto rounded-md text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {names.map((name, i) => <li key={i} className="break-words">{name}</li>)}
            </ul>
          </AnchoredDialog>
        </>
      )}
      {`. ${why}. `}
    </>
  );
}
