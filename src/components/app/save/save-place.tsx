import { useId, useRef, useState } from 'react';
import { ArrowDownToLine, ChevronDown, Cloud, FolderSearch, Monitor, type LucideIcon } from 'lucide-react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { momentOf } from '@/lib/manage-model';
import { ARRIVES, GoButton, LowButton, SideButton } from '../board/parts';
import { Question } from '../board/question';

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
  /** A question about the name stands over the page. */
  taken: boolean;
  /** What goes into the file, in a few words. */
  holds: string;
  onSave: () => void;
  disabled: boolean;
  /** The menu with the places is open when the row comes. */
  startOpen?: boolean;
}

/** One place of the menu, with its picture. `chosen` is absent for one that needs something first. */
function Option({ Icon, title, note, chosen, disabled, onPress }: { Icon: LucideIcon; title: string; note: string; chosen?: boolean; disabled?: boolean; onPress: () => void }) {
  const id = useId();
  return (
    <Button
      variant="ghost" aria-labelledby={`${id}-title`} aria-describedby={`${id}-note`} aria-pressed={chosen} disabled={disabled} onClick={onPress}
      className={cn('h-auto w-full justify-start gap-3 whitespace-normal rounded-xl border px-3 py-2.5 text-left', chosen ? 'border-tone bg-tone/[0.16] hover:bg-tone/[0.22]' : 'border-foreground/15')}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-tone/25"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span id={`${id}-title`} className="block break-words text-[15px] font-semibold">{title}</span>
        <span id={`${id}-note`} className="block break-words text-[13px] font-normal text-muted-foreground">{note}</span>
      </span>
      {chosen !== undefined && <span aria-hidden="true" className={cn('h-[18px] w-[18px] shrink-0 rounded-full', chosen ? 'border-[5px] border-tone bg-foreground' : 'border-2 border-foreground/40')} />}
    </Button>
  );
}

const MenuHead = ({ Icon, title, sub }: { Icon: LucideIcon; title: string; sub: string }) => (
  <div className="flex items-center gap-4 pr-8">
    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-tone/25"><Icon className="h-7 w-7" aria-hidden="true" /></span>
    <div className="min-w-0 break-words">
      <DialogTitle className="text-xl font-semibold leading-tight tracking-normal">{title}</DialogTitle>
      <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">{sub}</DialogDescription>
    </div>
  </div>
);

/** The name of the file, its place, and the button that saves. */
export function SavePlaceRow({
  name, ending, onName, problem, place, onPlace, choosesFolder, folder, cloud, partial, taken, holds, onSave, disabled, startOpen = false,
}: SavePlaceProps) {
  const [open, setOpen] = useState(startOpen);
  const button = useRef<HTMLButtonElement>(null);
  const chosen = place === 'cloud' ? cloud?.name ?? 'The online backup' : place === 'elsewhere' ? 'Another folder' : 'This computer';

  const option = (id: SavePlace, title: string, note: string, Icon: LucideIcon, missing?: string | null) => (
    <Option
      key={id} Icon={Icon} title={title} note={note} chosen={missing ? undefined : place === id} disabled={id === 'cloud' && !missing && partial}
      onPress={() => {
        setOpen(false);
        if (missing) cloud?.onOpen();
        else onPlace(id);
      }}
    />
  );

  return (
    <div className={`relative mt-6 ${ARRIVES}`}>
      {/* It stands in the space above the row, so that nothing moves when it comes and goes. */}
      <p role="status" className="absolute inset-x-0 bottom-full mb-1 truncate text-center text-[13px] text-status-warning">
        {problem}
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
      </form>
      {open && (
        <AnchoredDialog open onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="tone-save w-[372px] p-5">
          <MenuHead Icon={ArrowDownToLine} title="Where should it go?" sub={holds} />
          <div role="group" aria-label="Place" className="mt-4 space-y-2">
            {choosesFolder && option('folder', 'This computer', folder ? `In ${folder}` : 'In the folder of Endstate', Monitor)}
            {choosesFolder && option('elsewhere', 'Another folder', 'You choose it when you save, for example on a drive', FolderSearch)}
            {cloud && option('cloud', cloud.name, cloud.missing ?? (partial ? 'Holds the whole computer. Bring back what you left out first' : 'There on any computer where you sign in'), Cloud, cloud.missing)}
          </div>
        </AnchoredDialog>
      )}
    </div>
  );
}

interface NameTakenProps {
  /** Without its ending. */
  name: string;
  /** When that file was written last, when the system says it. */
  at: string | null;
  onKeepBoth: () => void;
  onReplace: () => void;
  onClose: () => void;
  /** The button that began it. */
  from: () => HTMLElement | null;
}

/** A file with this name is in the folder: the person decides. It stands over the page that asked for the save. */
export const NameTaken = ({ name, at, onKeepBoth, onReplace, onClose, from }: NameTakenProps) => (
  <Question
    open
    title={`${name} is already there`}
    text={`${at ? `It was saved ${momentOf(at, new Date())}.` : 'A file with this name is in the folder.'} If you replace it, that file is gone.`}
    className="tone-save"
    onClose={onClose}
    from={from}
  >
    {/* The first answer never writes over a file. */}
    <GoButton onClick={onKeepBoth}>Keep both</GoButton>
    <SideButton onClick={onReplace}>Replace it</SideButton>
    <LowButton onClick={onClose}>Cancel</LowButton>
  </Question>
);
