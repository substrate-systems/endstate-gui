import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Cloud, Folder, FolderSearch } from 'lucide-react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { ARRIVES, GoButton, SideButton } from '../board/parts';

export type SavePlace = 'folder' | 'elsewhere' | 'cloud';

/** The online backup as a place. */
export interface CloudPlace {
  name: string;
  /** What is missing before it can be a place, in one or two words. */
  missing: string | null;
  /** Opens the page of the backup. */
  onOpen: () => void;
}

interface SavePlaceProps {
  name: string;
  /** The ending of the file, which the person cannot change. */
  ending: string;
  onName: (name: string) => void;
  /** Why this cannot be saved, in one line. */
  problem: string | null;
  place: SavePlace;
  onPlace: (place: SavePlace) => void;
  /** False in a browser, which decides the folder itself. */
  choosesFolder: boolean;
  folder: string | null;
  cloud: CloudPlace | null;
  /** Something is left out, and the online backup holds the whole computer. */
  partial: boolean;
  /** A file with this name is in the folder: the person decides. */
  taken: boolean;
  onReplace: () => void;
  onKeepBoth: () => void;
  onSave: () => void;
  disabled: boolean;
}

/** The name of the file, its place, and the button that saves. */
export function SavePlaceRow({
  name, ending, onName, problem, place, onPlace, choosesFolder, folder, cloud, partial, taken, onReplace, onKeepBoth, onSave, disabled,
}: SavePlaceProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const keepBoth = useRef<HTMLButtonElement>(null);
  // The question takes the place of Save, which had the focus. This answer never writes over a file.
  useEffect(() => { if (taken) keepBoth.current?.focus(); }, [taken]);
  const chosen = place === 'cloud' ? cloud?.name ?? 'The online backup' : place === 'elsewhere' ? 'Another folder' : 'This computer';

  const option = (id: SavePlace, title: string, note: string, Icon: typeof Cloud, missing?: string | null) => (
    <Button
      key={id}
      variant="ghost"
      aria-pressed={missing ? undefined : place === id}
      disabled={id === 'cloud' && !missing && partial}
      onClick={() => {
        setOpen(false);
        if (missing) cloud?.onOpen();
        else onPlace(id);
      }}
      className={cn('h-auto w-full justify-start gap-3.5 whitespace-normal rounded-xl px-3 py-2.5 text-left', !missing && place === id && 'bg-tone/15 ring-1 ring-tone')}
    >
      <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block break-words text-[15px] font-semibold">{title}</span>
        <span className="block break-words text-[13px] font-normal text-muted-foreground">{note}</span>
      </span>
    </Button>
  );

  return (
    <div className={`relative mt-6 lg:mt-7 ${ARRIVES}`}>
      {/* It stands in the space above the row, so that nothing moves when it comes and goes. */}
      <p role="status" className="absolute inset-x-0 bottom-full mb-1 truncate text-center text-[13px] text-status-warning">
        {problem ?? (taken ? `${name}${ending} is already there` : '')}
      </p>
      <form
        className="flex flex-wrap items-center justify-center gap-2.5"
        onSubmit={(event) => { event.preventDefault(); if (!disabled && !taken) onSave(); }}
      >
        {place !== 'cloud' && <div className="relative w-[286px]">
          <Input
            aria-label="Name of the file"
            aria-invalid={!!problem || undefined}
            autoComplete="off"
            spellCheck={false}
            value={name}
            onChange={(event) => onName(event.target.value)}
            className="h-11 rounded-full pl-5 pr-[92px] text-[15px] lg:h-12"
          />
          <span aria-hidden="true" className="pointer-events-none absolute right-5 top-1/2 -translate-y-1/2 text-[15px] text-muted-foreground">{ending}</span>
        </div>}
        {taken ? (
          <>
            <GoButton ref={keepBoth} type="button" onClick={onKeepBoth}>Keep both</GoButton>
            <SideButton type="button" onClick={onReplace}>Replace it</SideButton>
          </>
        ) : (
          <>
            {(choosesFolder || cloud) && (
              <SideButton
                ref={button}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen(true)}
                className="max-w-[240px] gap-1.5 bg-card"
              >
                <span className="font-normal text-muted-foreground">to</span>{' '}
                <span className="truncate">{chosen}</span>
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              </SideButton>
            )}
            <GoButton type="submit" disabled={disabled}>Save</GoButton>
          </>
        )}
      </form>
      {open && (
        <AnchoredDialog open onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="tone-save w-[340px] p-4">
          <DialogTitle className="px-1 text-[17px] font-semibold">Where should it go?</DialogTitle>
          <DialogDescription className="sr-only">The place for the file</DialogDescription>
          <div role="group" aria-label="Place" className="mt-3 space-y-1.5">
            {choosesFolder && option('folder', 'This computer', folder ? `In ${folder}` : 'In the folder of Endstate', Folder)}
            {choosesFolder && option('elsewhere', 'Another folder', 'You choose it when you save', FolderSearch)}
            {cloud && option('cloud', cloud.name, cloud.missing ?? (partial ? 'Holds the whole computer. Bring back what you left out first.' : 'There on any computer where you sign in'), Cloud, cloud.missing)}
          </div>
        </AnchoredDialog>
      )}
    </div>
  );
}
