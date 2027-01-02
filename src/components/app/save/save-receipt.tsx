import { useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { Check, ChevronRight, Cloud, X } from 'lucide-react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { KEEP_SAVE_SWITCH } from '@/lib/manage-names';
import { keepsWhat } from '@/lib/save-words';
import { openExternal } from '@/lib/tauri-bridge';
import { joinPhrases } from '@/lib/settings-kind';
import { cn } from '@/lib/utils';
import { withoutStop } from '@/lib/setup-text';
import { isLack, loginKind, NOT_IN_A_SAVE, type KnownRow, type KnownSave, type Loss } from '@/lib/save-known';
import { NOT_READABLE } from '@/lib/save-model';
import type { SaveSwitch } from '../manage/daily-panel';
import { FactButton, FactLine, type Fact } from '../board/fact-line';
import { LeftForYou, LeftRows, MoreForYou, ROWS_IN_SIGHT, type LeftThing } from '../board/left-for-you';
import { useRoom } from '../board/room';
import { ARRIVES_LATE, GoButton, LowButton, SideButton, StepButtons, StepHeading, WorkingButton } from '../board/parts';
import { Picture } from '../board/picture';
import { SwitchBox } from '../board/switch-box';
import { WorkRing } from '../board/work-ring';
import { isPacked } from './save-board';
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

function missingLabel({ missing, rows }: { missing: readonly Loss[]; rows: KnownSave['rows'] }): string {
  const them = missing.map((loss) => rows.find((row) => row.key === loss.key));
  if (them.some((row) => row?.kind !== 'app')) return `Settings are missing in ${missing.length} ${missing.length === 1 ? 'place' : 'places'}`;
  return `${them.some((row) => row?.settings === 'part') ? 'Some settings' : 'Settings'} of ${missing.length} ${missing.length === 1 ? 'app' : 'apps'} are missing`;
}

interface SaveReceiptProps {
  /** With its ending. */
  fileName: string;
  /** What the file holds, and what it does not. */
  known: KnownSave;
  /** What failed after the file was saved. It takes the place of the line that says where the file is. */
  problem?: Fact | null;
  onLookAgain: () => void;
  /** Leaves the settings of an app out, and leads to the save without them. */
  onLeaveOut?: (row: KnownRow) => void;
  /** What the engine says of its own copy of this save. `cause` is in the words of the system. */
  note?: { lines: string[]; cause?: string } | null;
  /** The daily check that adds to this save, when the engine has one. */
  dailySave?: SaveSwitch | null;
  /** How far the automatic copy of this save is. */
  backup: OnlineCopy | null;
  /** Shown once, to a person who has no account yet. */
  invitation?: { onOpen: () => void; onClose: () => void } | null;
  onShowFile?: () => void;
  /** The name of the online backup, and the push. */
  copyTo?: { name: string; onCopy: () => void };
  onSaveAnother: () => void;
  onDone: () => void;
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

/** One quiet row about the online copy, below the file. */
function CloudRow({ name, says, children, ...props }: { name: string; says: ReactNode; children?: ReactNode } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={cn('mx-auto mt-3 flex min-h-[54px] w-full max-w-[600px] items-center gap-3.5 border-y border-border py-1.5', ARRIVES_LATE)}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-tone/25"><Cloud className="h-[18px] w-[18px]" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1 break-words leading-snug">
        <p className="text-[15px] font-semibold">{name}</p>
        <p className="text-[13px] text-muted-foreground">{says}</p>
      </div>
      {children}
    </div>
  );
}

/** The copy that goes online by itself. */
const OnlineCopyRow = ({ copy }: { copy: OnlineCopy }) => (
  <CloudRow data-testid="save-online-copy" name={copy.name} says={<span role="status">{COPY_WORDS[copy.state]}</span>}>
    {copy.state === 'backing-up' && <WorkRing />}
    {copy.state === 'backed-up' && <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-tone" />}
    {copy.state === 'paused' && copy.onSignIn && <WorkingButton working={false} onClick={copy.onSignIn}>Sign in</WorkingButton>}
  </CloudRow>
);

const Invitation = ({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) => (
  <CloudRow role="status" aria-live="polite" data-testid="save-flow-cloud-invitation" name="Keep an encrypted copy in Endstate Cloud" says="With an account, it is on any computer where you sign in">
    <WorkingButton working={false} onClick={onOpen}>Open Endstate Cloud</WorkingButton>
    <Button variant="ghost" size="icon" aria-label="Dismiss Endstate Cloud invitation" className="h-9 w-9 shrink-0 rounded-full text-muted-foreground" onClick={onClose}><X className="h-4 w-4" aria-hidden="true" /></Button>
  </CloudRow>
);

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

/** What the person did not ask about. It stands in a card, behind the line that says what no save holds. */
function WhatElse({ known: { stays, leftOut, notes: all, problems } }: { known: KnownSave }) {
  const notes = all.filter((note) => !isLack(note));
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  if ([stays, leftOut, notes, problems].every((list) => list.length === 0)) return null;
  return (
    <>
      <FactButton ref={button} aria-haspopup="dialog" className="text-[13px]" onClick={() => setOpen(true)}>What else?</FactButton>
      <AnchoredDialog open={isOpen} onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="tone-save w-[480px] px-5 pb-3 pt-4 text-[14px]">
        <DialogTitle className="mb-2 pr-8 text-[16px] font-semibold tracking-normal">Not in this file</DialogTitle>
        <DialogDescription className="sr-only">What stays on this computer, and what you left out</DialogDescription>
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
      </AnchoredDialog>
    </>
  );
}

/** What was saved, where it is, what is not in it, and the next step. */
export function SaveReceipt({ fileName, known, problem, onLookAgain, onLeaveOut, note, dailySave, backup, invitation, onShowFile, copyTo, onSaveAnother, onDone }: SaveReceiptProps) {
  const { gone, stillIn, stays } = known;
  /** What can hurt the person when the file goes to somebody else, one row for each app. */
  const logins = known.logins.map((login, at): LeftThing => {
    const row = known.rows.find((one) => one.key === login.key);
    const name = row?.name ?? login.name ?? fileName;
    const kind = loginKind(login);
    const leaves = kind === 'found' && row?.settingsLeavable && onLeaveOut;
    const button = (label: string, onClick: () => void) => <WorkingButton working={false} aria-label={`${label}: ${name}`} onClick={onClick}>{label}</WorkingButton>;
    const ownText = login.text.replace(`${name}: `, '');
    const says = kind === 'earlier' ? `It still has earlier settings of ${name}, and they can hold a login`
      : kind === 'unchecked' ? 'Endstate could not check its settings for logins. Look at them first'
        : leaves ? 'Its settings have an address with a login in it. You can leave them out and save again' : withoutStop(ownText);
    // The engine says which file it is. The person must see that without a press, before they give the file to anyone.
    const engineSays = withoutStop(login.warning?.message ?? ownText);
    return {
      key: `${kind} ${login.key ?? at}`, name, picture: <Picture item={{ name, letters: row?.letters, icon: row?.icon, look: 'plain' }} size={36} marks={false} />,
      says, below: !says.includes(engineSays) && <span className="mt-0.5 block text-[13px] font-normal text-foreground/85 [overflow-wrap:anywhere]">{engineSays}</span>,
      act: leaves ? button('Leave them out', () => leaves(row)) : kind === 'earlier' || (kind === 'found' && row) ? button('Save again', onLookAgain) : onShowFile && button('Show them', onShowFile),
    };
  });
  // An app that can bring its settings the next time stands under the file with its picture, and in no list again.
  const again = known.missing.flatMap((loss): LeftThing[] => {
    const row = loss.broke && known.rows.find((one) => one.key === loss.key && one.kind === 'app');
    return !row ? [] : [{
      key: loss.key, name: row.name, picture: <Picture item={{ name: row.name, letters: row.letters, icon: row.icon, look: 'plain' }} size={36} marks={false} />, warns: true,
      says: row.settings === 'missing' ? loss.why.replace(NOT_READABLE, 'Its settings could not be read, so only the app is saved') : loss.why,
      act: <WorkingButton working={false} aria-label={`Try again: ${row.name}`} onClick={onLookAgain}>Try again</WorkingButton>,
    }];
  });
  const missing = known.missing.filter((loss) => !again.some(({ key }) => key === loss.key));
  const unsure = [...known.unsure, ...known.notes.filter(isLack)];
  // A small window has room for one, so that the last lines are not cut.
  const inSight = useRoom().small ? 1 : ROWS_IN_SIGHT;
  // With the logins on the page all buttons share one row, so that the last lines stay in sight.
  const isFull = logins.length > 0;
  const another = <LowButton onClick={onSaveAnother}>Save another copy</LowButton>;

  const whyPrivate = [
    known.addedKinds.length > 0 && `it names your ${joinPhrases(known.addedKinds)}`,
    known.holdsFiles && 'a password or key in your settings can be in it',
  ].filter((why): why is string => !!why);
  return (
    <div data-testid="save-receipt">
      <StepHeading step="saved" sub={problem ? <span role="status" data-testid="save-problem"><FactLine {...problem} /></span> : known.where}>{known.title}</StepHeading>
      <div className={cn('mt-4', again.length < 2 && 'lg:mt-7')}><SaveBox name={fileName} contents={known.inBox} items={known.rows.filter(isPacked)} whole={known.whole} low={again.length > 1} /></div>

      <LeftForYou title="Apps without all of their settings" isBare things={again.slice(0, inSight)} />

      {(!!known.unreadWords || unsure.length + gone.length + missing.length > 0) && <section aria-label="What this save may lack" className={cn('mx-auto mt-3 max-w-[508px] rounded-[14px] border border-border px-4 text-[14px]', ARRIVES_LATE)}>
        <SaveUnknown known={{ ...known, unsure }}><FactButton className="ml-0" onClick={onLookAgain}>Look again</FactButton></SaveUnknown>
        {gone.length > 0 && <More label={`${things(gone.length)} that Endstate found before ${gone.length === 1 ? 'is' : 'are'} not in it`} open><Losses losses={gone} /></More>}
        {missing.length > 0 && <More label={missingLabel({ missing, rows: known.rows })} open={missing.some((loss) => loss.broke)}><Losses losses={missing} /></More>}
      </section>}
      {logins.length > 0 && (
        <section aria-label="Logins in this file" className={cn('mx-auto mt-3 w-full max-w-[600px] rounded-[18px] border border-warning bg-warning/[0.06] px-[18px] pb-1 pt-2.5', ARRIVES_LATE)}>
          <h2 className="border-b border-border pb-1.5 text-[15px] font-semibold leading-snug">Look at this before you give the file to anyone</h2>
          <LeftRows things={logins} className="[&>li:last-child]:border-b-0" />
        </section>
      )}
      {stillIn.length > 0 && (
        <section aria-label="Left out, and still in the file" className={cn('mx-auto mt-3 max-w-[508px] rounded-[14px] border border-warning/60 px-4 text-[14px]', ARRIVES_LATE)}>
          <More label={`${things(stillIn.length)} that you left out ${stillIn.length === 1 ? 'is' : 'are'} still in the file`} open><Losses losses={stillIn} /></More>
        </section>
      )}

      {note && (
        <section role="status" aria-label="About “Manage this computer”" className={cn('mx-auto mt-3 max-w-[508px] rounded-[14px] border border-border px-4 text-[14px]', ARRIVES_LATE)}>
          <More open label="Something to know about “Manage this computer”">
            <div className="space-y-1.5 break-words text-muted-foreground">{note.lines.map((line) => <p key={line}>{line}</p>)}</div>
            {note.cause && <DetailsDisclosure className="mt-1.5"><p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{note.cause}</p></DetailsDisclosure>}
          </More>
        </section>
      )}
      {backup && <OnlineCopyRow copy={backup} />}
      {invitation && <Invitation {...invitation} />}
      {dailySave && dailySave.on !== null && (
        <SwitchBox title={KEEP_SAVE_SWITCH} says={keepsWhat(dailySave, 'file')} on={dailySave.on} busy={dailySave.busy} onChange={dailySave.onChange} className={ARRIVES_LATE} />
      )}
      <StepButtons
        low={<>
          <MoreForYou things={again.slice(inSight)} title="Apps without all of their settings" tone="tone-save" />
          {!isFull && another}
          {!isFull && onShowFile && <LowButton onClick={onDone}>Done</LowButton>}
        </>}
      >
        {onShowFile ? <GoButton onClick={onShowFile}>Show the file</GoButton> : <GoButton onClick={onDone}>Done</GoButton>}
        {copyTo && <SideButton onClick={copyTo.onCopy}>Copy to {copyTo.name}</SideButton>}
        {isFull && onShowFile && <SideButton onClick={onDone}>Done</SideButton>}
        {isFull && another}
      </StepButtons>
      {/* Above the empty edge of the buttons, which covers what goes under them. */}
      <div className="relative z-10 mt-2 space-y-1.5 text-balance text-center text-[13px] leading-snug text-muted-foreground lg:mt-3">
        <section aria-label="Not in this file" data-testid="save-never-in">Not in this file: {stays.length > 0 ? NOT_IN_A_SAVE.replace(' and ', ', ') : NOT_IN_A_SAVE}{stays.length > 0 && `, and settings of ${stays.length} ${stays.length === 1 ? 'app' : 'apps'} that stay on this computer`} <WhatElse known={known} /></section>
        {whyPrivate.length > 0 && (
          <p data-testid="save-typed-logins">
            Keep the file private: {whyPrivate.join(', and ')}{' '}
            {known.holdsFiles && <FactButton className="text-[13px]" onClick={() => void openExternal(WHAT_CAN_HOLD_A_LOGIN)}>Which apps?</FactButton>}
          </p>
        )}
      </div>
    </div>
  );
}
