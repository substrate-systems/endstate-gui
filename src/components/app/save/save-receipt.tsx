import type { ReactNode } from 'react';
import { Check, ChevronRight, Cloud } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { Switch } from '@/components/ui/switch';
import { SAVE_CHANGES_SWITCH } from '@/lib/manage-names';
import { openExternal } from '@/lib/tauri-bridge';
import { cn } from '@/lib/utils';
import { NOT_IN_A_SAVE, type KnownSave, type Loss } from '@/lib/save-known';
import type { SaveSwitch } from '../manage/daily-panel';
import { ARRIVES_LATE, GoButton, LowButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Picture } from '../board/picture';
import { holdsOf, isPacked } from './save-board';
import { SaveBox } from './save-box';
import { notesTitle, SaveNotes } from './save-notes';
import { SaveUnknown } from './save-unknown';

/** The engine's own list of the files that it saves as they are. */
const WHAT_CAN_HOLD_A_LOGIN = 'https://github.com/substrate-systems/endstate/blob/main/docs/what-a-save-holds.md#what-can-still-hold-a-login';

/** A line that opens a list. Built on `details`, so it works with a keyboard and a screen reader as it is. */
function More({ label, children, open }: { label: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-t border-border first:border-t-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
        {label}
      </summary>
      {/* As long as it is: the page scrolls, and no list scrolls inside of it. */}
      <div className="pb-3 pl-6">{children}</div>
    </details>
  );
}

function missingLabel({ missing, rows }: Pick<KnownSave, 'missing' | 'rows'>): string {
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
  /** The daily check that adds to this save, when the engine has one. */
  dailySave?: SaveSwitch | null;
  /** How far the automatic copy of this save is. */
  backup: OnlineCopy | null;
  onShowFile?: () => void;
  /** The name of the online backup, and the push. */
  copyTo?: { name: string; onCopy: () => void };
  onSaveAnother: () => void;
  onDone: () => void;
  children?: ReactNode;
}

export interface OnlineCopy {
  /** The name of the service. */
  name: string;
  state: 'backing-up' | 'backed-up' | 'paused';
  /** Where the person signs in again. */
  onSignIn?: () => void;
}

const COPY_WORDS = {
  'backing-up': 'Copying this save',
  'backed-up': 'This save is there on any computer where you sign in',
  paused: 'The automatic backup is paused until you sign in again',
};

/** The copy that goes online by itself, below the file. */
function OnlineCopyRow({ copy }: { copy: OnlineCopy }) {
  return (
    <div data-testid="save-online-copy" className={cn('mx-auto mt-3 flex max-w-[640px] items-center gap-4 border-y border-border py-2.5', ARRIVES_LATE)}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tone/25"><Cloud className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 break-words">
        <p className="text-[15px] font-semibold leading-snug">{copy.name}</p>
        <p role="status" className="text-[13px] leading-snug text-muted-foreground">{COPY_WORDS[copy.state]}</p>
      </div>
      {copy.state === 'backing-up' && <span aria-hidden="true" className="h-5 w-5 shrink-0 animate-[spin_.8s_linear_infinite] rounded-full border-2 border-tone/30 border-t-tone motion-reduce:animate-[spin_2.4s_linear_infinite]" />}
      {copy.state === 'backed-up' && <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-tone" />}
      {copy.state === 'paused' && copy.onSignIn && <Button variant="secondary" size="sm" className="shrink-0 rounded-full border border-foreground/15" onClick={copy.onSignIn}>Sign in</Button>}
    </div>
  );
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

/** So many apps have room below the file. The others stand in the list. */
const MOST_ROWS = 3;

const things = (count: number) => `${count} ${count === 1 ? 'thing' : 'things'}`;

/** What was saved, where it is, what is not in it, and the next step. */
export function SaveReceipt({ fileName, known, problem, onLookAgain, dailySave, backup, onShowFile, copyTo, onSaveAnother, onDone, children }: SaveReceiptProps) {
  const { gone, stays, stillIn, leftOut, notes, problems } = known;
  // An app that can bring its settings the next time stands under the file with its picture, and in no list again.
  const again = known.missing.filter((loss) => loss.broke).flatMap((loss) => known.rows.filter((row) => row.key === loss.key && row.kind === 'app').map((row) => ({ row, why: loss.why }))).slice(0, MOST_ROWS);
  const missing = known.missing.filter((loss) => !again.some(({ row }) => row.key === loss.key));
  const hasMore = !!known.unreadWords || known.unsure.length > 0 || [gone, missing, stays, leftOut, notes, problems].some((list) => list.length > 0);

  return (
    <div data-testid="save-receipt">
      <StepHeading step="saved" sub={known.where}>{known.title}</StepHeading>
      {problem && <p role="status" className="mx-auto mt-2 max-w-[508px] break-words text-center text-[14px] text-status-warning" data-testid="save-problem">{problem}</p>}
      <div className={cn('mt-4', again.length === 0 && 'lg:mt-8')}><SaveBox name={fileName} contents={holdsOf(known)} items={known.rows.filter(isPacked)} whole={known.whole} low={again.length > 0} foot={<><span className="font-semibold text-foreground">Not in this file:</span> {NOT_IN_A_SAVE}</>} /></div>

      {backup && <OnlineCopyRow copy={backup} />}

      {again.length > 0 && (
        <ul aria-label="Apps without all of their settings" className={cn('mx-auto mt-3 max-w-[640px] divide-y divide-border border-y border-border', ARRIVES_LATE)}>
          {again.map(({ row, why }) => (
            <li key={row.key} data-key={row.key} className="flex items-center gap-4 py-2.5">
              <Picture item={{ name: row.name, letters: row.letters, icon: row.icon, look: 'plain' }} size={40} marks={false} />
              <div className="min-w-0 break-words">
                <p className="text-[15px] font-semibold leading-snug">{row.name}</p>
                <p className="text-[13px] leading-snug text-status-warning">{why}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {hasMore && <section aria-label="Not in this file" className={cn('mx-auto mt-3 max-w-[508px] rounded-2xl border border-border px-4 text-[14px]', ARRIVES_LATE)}>
        <SaveUnknown known={known}>
          <Button variant="secondary" size="sm" className="rounded-full border border-foreground/15" onClick={onLookAgain}>Look again</Button>
        </SaveUnknown>
        {gone.length > 0 && <More label={`${things(gone.length)} that Endstate found before ${gone.length === 1 ? 'is' : 'are'} not in it`} open><Losses losses={gone} /></More>}
        {missing.length > 0 && <More label={missingLabel({ missing, rows: known.rows })} open={missing.some((loss) => loss.broke)}><Losses losses={missing} /></More>}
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
      </section>}
      {stillIn.length > 0 && (
        <section aria-label="Left out, and still in the file" className={cn('mx-auto mt-3 max-w-[508px] rounded-2xl border border-warning/60 px-4 text-[14px]', ARRIVES_LATE)}>
          <More label={`${things(stillIn.length)} that you left out ${stillIn.length === 1 ? 'is' : 'are'} still in the file`} open><Losses losses={stillIn} /></More>
        </section>
      )}

      {known.holdsFiles && (
        <p data-testid="save-typed-logins" className={cn('mx-auto mt-3 max-w-[508px] text-balance text-center text-[13px] text-muted-foreground', ARRIVES_LATE)}>
          Keep the file private: a password or key in your settings can be in it.{' '}
          <Button variant="link" size="inline" className="text-[13px] text-foreground underline" onClick={() => void openExternal(WHAT_CAN_HOLD_A_LOGIN)}>Which apps?</Button>
        </p>
      )}
      {dailySave && dailySave.on !== null && again.length === 0 && (
        <label className={cn('mx-auto mt-3 flex max-w-[508px] cursor-pointer items-center justify-between gap-4 rounded-2xl border border-border px-4 py-2.5', ARRIVES_LATE)}>
          <span className="min-w-0 text-[14px] font-medium">
            {SAVE_CHANGES_SWITCH}
            <span className="block text-[13px] font-normal text-muted-foreground">Once a day, to the save on this computer. Settings are saved when you save by hand</span>
          </span>
          <Switch checked={dailySave.on} disabled={dailySave.busy} onCheckedChange={dailySave.onChange} className="data-[state=checked]:bg-tone-solid" />
        </label>
      )}
      <StepButtons
        low={<>
          {copyTo && again.length > 0 && <LowButton onClick={copyTo.onCopy}>Copy to {copyTo.name}</LowButton>}
          <LowButton onClick={onSaveAnother}>Save another copy</LowButton>
          {(onShowFile || again.length > 0) && <LowButton onClick={onDone}>Done</LowButton>}
        </>}
      >
        {again.length > 0 && <GoButton onClick={onLookAgain}>Save again</GoButton>}
        {onShowFile ? again.length > 0 ? <SideButton onClick={onShowFile}>Show the file</SideButton> : <GoButton onClick={onShowFile}>Show the file</GoButton> : again.length === 0 && <GoButton onClick={onDone}>Done</GoButton>}
        {copyTo && again.length === 0 && <SideButton onClick={copyTo.onCopy}>Copy to {copyTo.name}</SideButton>}
      </StepButtons>
      {children}
    </div>
  );
}
