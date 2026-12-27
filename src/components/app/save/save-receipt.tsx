import type { ReactNode } from 'react';
import { Check, ChevronRight, HardDrive } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { openExternal } from '@/lib/tauri-bridge';
import { cn } from '@/lib/utils';
import { NOT_IN_A_SAVE, type KnownSave, type Loss } from '@/lib/save-known';
import { GoButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Picture } from '../board/picture';
import { useRoom } from '../board/room';
import { notesTitle, SaveNotes } from './save-notes';
import { SaveUnknown } from './save-unknown';

/** The engine's own list of the files that it saves as they are. */
const WHAT_CAN_HOLD_A_LOGIN = 'https://github.com/substrate-systems/endstate/blob/main/docs/what-a-save-holds.md#what-can-still-hold-a-login';

/** More icons than this say nothing more. */
const PICTURES = 108;

/** A line that opens a list. Built on `details`, so it works with a keyboard and a screen reader as it is. */
function More({ label, children, open }: { label: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-t border-border first:border-t-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
        {label}
      </summary>
      <div className="max-h-48 overflow-y-auto pb-3 pl-6">{children}</div>
    </details>
  );
}

function missingLabel({ missing, rows }: KnownSave): string {
  const them = missing.map((loss) => rows.find((row) => row.key === loss.key));
  if (them.some((row) => row?.kind !== 'app')) return `Settings are missing in ${missing.length} ${missing.length === 1 ? 'place' : 'places'}`;
  return `${them.some((row) => row?.settings === 'part') ? 'Some settings' : 'Settings'} of ${missing.length} ${missing.length === 1 ? 'app' : 'apps'} are missing`;
}

interface SaveReceiptProps {
  /** With its ending. */
  fileName: string;
  /** What the file holds, and what it does not. */
  known: KnownSave;
  /** What failed after the file was saved, in one sentence. */
  problem?: string;
  onLookAgain: () => void;
  /** The state of the automatic backup. */
  backup: string | null;
  onShowFile?: () => void;
  /** The name of the online backup, and the push. */
  copyTo?: { name: string; onCopy: () => void };
  onSaveAnother: () => void;
  onDone: () => void;
  children?: ReactNode;
}

function Losses({ losses }: { losses: readonly Loss[] }) {
  return (
    <dl className="space-y-1.5">
      {losses.map((loss) => (
        <div key={loss.key} className="break-words"><dt className="inline font-medium">{loss.name}: </dt><dd className="inline text-muted-foreground">{loss.why}</dd></div>
      ))}
    </dl>
  );
}

const things = (count: number) => `${count} ${count === 1 ? 'thing' : 'things'}`;

/** What was saved, where it is, what is not in it, and the next step. */
export function SaveReceipt({ fileName, known, problem, onLookAgain, backup, onShowFile, copyTo, onSaveAnother, onDone, children }: SaveReceiptProps) {
  const { small } = useRoom();
  const { gone, missing, stays, stillIn, leftOut, notes, problems } = known;
  const pictures = known.rows.filter((row) => row.state === 'in' && (row.kind === 'app' || row.kind === 'settings-only'));
  const contents = [known.contents, ...known.besides].filter(Boolean).join(', ');

  return (
    <div data-testid="save-receipt">
      <StepHeading step="saved" sub={known.where}>{known.title}</StepHeading>
      {problem && <p role="status" className="mx-auto mt-2 max-w-[508px] break-words text-center text-[14px] text-status-warning" data-testid="save-problem">{problem}</p>}
      <div className="mx-auto mt-4 max-w-[508px] overflow-hidden rounded-[20px] border-2 border-tone bg-tone/[0.06] lg:mt-8">
        <div className="flex items-center gap-3 px-4 py-2.5">
          <HardDrive className="h-[18px] w-[18px] shrink-0 text-tone" aria-hidden="true" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="break-words font-semibold" data-testid="save-receipt-name">{fileName}</p>
            <p className="mt-1 break-words text-[13px] text-muted-foreground" data-testid="save-receipt-contents">{contents}</p>
          </div>
          {known.whole && <span data-testid="save-whole" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tone-solid text-white"><Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /></span>}
        </div>
        {pictures.length > 0 && (
          <div aria-hidden="true" className="mx-auto flex max-w-[306px] flex-wrap justify-center gap-[3px] border-t border-tone/25 px-3 py-3 lg:max-w-[420px] lg:gap-1.5 lg:py-4">
            {pictures.slice(0, PICTURES).map((row) => <Picture key={row.key} item={{ name: row.name, letters: row.letters, icon: row.icon, look: 'plain' }} size={small ? 12 : 17} />)}
            {pictures.length > PICTURES && <span className="self-center text-[12px] text-muted-foreground">+{pictures.length - PICTURES}</span>}
          </div>
        )}
      </div>

      <section aria-label="Not in this file" className="mx-auto mt-3 max-w-[508px] rounded-2xl border border-border px-4 text-[14px]">
        <p className="flex flex-wrap justify-between gap-x-4 py-2.5"><span className="font-medium">Not in this file</span><span className="text-muted-foreground">{NOT_IN_A_SAVE[0].toUpperCase() + NOT_IN_A_SAVE.slice(1)}</span></p>
        <SaveUnknown known={known}>
          <Button variant="secondary" size="sm" className="rounded-full border border-foreground/15" onClick={onLookAgain}>Look again</Button>
        </SaveUnknown>
        {gone.length > 0 && <More label={`${things(gone.length)} that Endstate found before ${gone.length === 1 ? 'is' : 'are'} not in it`} open><Losses losses={gone} /></More>}
        {missing.length > 0 && <More label={missingLabel(known)} open={missing.some((loss) => loss.broke)}><Losses losses={missing} /></More>}
        {stays.length > 0 && <More label={`Settings of ${stays.length} ${stays.length === 1 ? 'app' : 'apps'} stay on this computer`}><Losses losses={stays} /></More>}
        {leftOut.length > 0 && (
          <More label={`You left out ${leftOut.length}`}>
            <ul className="space-y-1 break-words text-muted-foreground">{leftOut.map((name, index) => <li key={`${index}-${name}`}>{name}</li>)}</ul>
          </More>
        )}
        {notes.length > 0 && <More label={notesTitle(notes.length)} open><SaveNotes notes={notes} /></More>}
        {problems.length > 0 && (
          <DetailsDisclosure className="border-t border-border py-2.5">
            <ul className="space-y-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">{problems.map((text) => <li key={text}>{text}</li>)}</ul>
          </DetailsDisclosure>
        )}
      </section>
      {stillIn.length > 0 && (
        <section aria-label="Left out, and still in the file" className="mx-auto mt-3 max-w-[508px] rounded-2xl border border-warning/60 px-4 text-[14px]">
          <More label={`${things(stillIn.length)} that you left out ${stillIn.length === 1 ? 'is' : 'are'} still in the file`} open><Losses losses={stillIn} /></More>
        </section>
      )}

      {known.holdsFiles && (
        <p data-testid="save-typed-logins" className="mx-auto mt-3 max-w-[508px] text-balance text-center text-[13px] text-muted-foreground">
          Keep the file private: a password or key in your settings can be in it.{' '}
          <Button variant="link" size="inline" className="text-[13px] text-foreground underline" onClick={() => void openExternal(WHAT_CAN_HOLD_A_LOGIN)}>Which apps?</Button>
        </p>
      )}
      <p role="status" className={cn('text-center text-[13px] text-muted-foreground', backup && 'pt-3')}>{backup}</p>
      <StepButtons>
        {onShowFile ? <GoButton onClick={onShowFile}>Show the file</GoButton> : <GoButton onClick={onDone}>Done</GoButton>}
        {copyTo && <SideButton onClick={copyTo.onCopy}>Copy to {copyTo.name}</SideButton>}
        <div className="flex basis-full justify-center gap-2">
          <Button variant="ghost" onClick={onSaveAnother} className="text-muted-foreground">Save another copy</Button>
          {onShowFile && <Button variant="ghost" onClick={onDone}>Done</Button>}
        </div>
      </StepButtons>
      {children}
    </div>
  );
}
