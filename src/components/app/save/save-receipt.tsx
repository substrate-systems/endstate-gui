import { useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { Check, ChevronRight, Cloud, FileX, X } from 'lucide-react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { Button } from '@/components/ui/button';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { KEEP_SAVE_SWITCH } from '@/lib/manage-names';
import { keepsWhat } from '@/lib/save-words';
import { OPENS_LOCKED_SINCE } from '@/lib/locked-save';
import { joinPhrases } from '@/lib/settings-kind';
import { cn } from '@/lib/utils';
import type { LoginsIn } from '@/lib/save-logins';
import { isLack, type KnownRow, type KnownSave, type Loss } from '@/lib/save-known';
import { NOT_READABLE } from '@/lib/save-model';
import type { SaveSwitch } from '../manage/daily-panel';
import { FactButton, FactLine, type Fact } from '../board/fact-line';
import { LeftForYou, MoreForYou, ROWS_IN_SIGHT, type LeftThing } from '../board/left-for-you';
import { useRoom } from '../board/room';
import { ARRIVES_LATE, GoButton, SideButton, StepButtons, StepHeading, WorkingButton } from '../board/parts';
import { Picture } from '../board/picture';
import { SwitchBox } from '../board/switch-box';
import { WorkRing } from '../board/work-ring';
import { isPacked } from './save-board';
import { SaveBox } from './save-box';
import { EARLIER_TITLE, earlierThings, foundInFileTitle, foundThings, LoginBox, UNCHECKED_TITLE, uncheckedThings } from './save-logins';
import { notesTitle, SaveNotes } from './save-notes';
import { SaveUnknown } from './save-unknown';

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
  /** What is known of logins in the file. Nobody has to hear of them when it is locked. */
  logins: LoginsIn;
  /** The file is locked. */
  lock?: {
    /** The scheduled checks are on, and they cannot open it. */
    checksSkipIt: boolean;
    /** A save without a password in the same folder, and how many more. */
    stillThere?: { name: string; more: number; onShow: () => void };
  } | null;
  /** Files from before that anyone can read, with a login in them. The person left it out of this one alone. */
  withLogin?: ReadonlyArray<{ path: string; name: string; act?: 'Delete it' | 'Show it'; onAct?: () => void }>;
  /** A file of a person, which the box says how to open. False for a save that is only online. */
  isFile: boolean;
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

/** What no save holds, for a person who erases this computer next. */
const NEVER_IN = ['Photos, documents, music and videos', 'Mail', 'Browser bookmarks and passwords', 'App licences'];
const BOUND = 'They belong to your account';

/** Settings that stay here by a rule: the apps of each rule by name. */
function StayRow({ stays }: { stays: readonly Loss[] }) {
  const whys = [...new Set(stays.map(({ why }) => why))];
  return (
    <li className="break-words border-b border-foreground/10 py-[9px] leading-tight last:border-b-0">
      <span className="font-semibold">Settings of {stays.length} {stays.length === 1 ? 'app' : 'apps'}</span>
      {whys.map((why) => <span key={why} className="block text-[13.5px] text-muted-foreground">{stays.filter((one) => one.why === why).map(({ name }) => name).join(', ')}. {why === BOUND ? 'These settings work only on this computer' : why}</span>)}
    </li>
  );
}

/** The whole list, in a card. What the person left out and the notes of the engine stand below what no save holds. */
function FullList({ known: { stays, leftOut, notes: all, problems } }: { known: KnownSave }) {
  const notes = all.filter((note) => !isLack(note));
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <FactButton ref={button} aria-haspopup="dialog" className="ml-0 shrink-0" onClick={() => setOpen(true)}>Full list</FactButton>
      <AnchoredDialog open={isOpen} onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="tone-save w-[372px] p-5 text-[15px]">
        <div className="flex items-center gap-4 pr-8">
          <span className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-2xl bg-tone/25"><FileX className="h-8 w-8" aria-hidden="true" /></span>
          <div>
            <DialogTitle className="text-xl font-semibold leading-tight tracking-normal">Not in the file</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">Copy these yourself</DialogDescription>
          </div>
        </div>
        <ul className="mt-3.5">
          {NEVER_IN.map((text) => <li key={text} className="border-b border-foreground/10 py-[9px] font-semibold leading-tight last:border-b-0">{text}</li>)}
          {stays.length > 0 && <StayRow stays={stays} />}
        </ul>
        {leftOut.length + notes.length + problems.length > 0 && <div className="border-t border-foreground/10 text-[14px]">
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
        </div>}
      </AnchoredDialog>
    </>
  );
}

/** One fact about the file, in its box. */
const BoxRow = ({ name, children, act }: { name: string; children: ReactNode; act?: ReactNode }) => (
  <div className="flex min-h-[38px] items-center gap-3.5 border-t border-foreground/10 py-1 first:border-t-0 lg:min-h-[44px]">
    <dt className="w-[76px] shrink-0 text-muted-foreground">{name}</dt>
    <dd className="min-w-0 flex-1 break-words leading-[1.35]">{children}</dd>
    {act && <dd className="shrink-0">{act}</dd>}
  </div>
);

/** What was saved, where it is, what is not in it, and the next step. */
export function SaveReceipt({ fileName, known, logins, lock = null, isFile, problem, onLookAgain, onLeaveOut, withLogin = [], note, dailySave, backup, invitation, onShowFile, copyTo, onDone }: SaveReceiptProps) {
  const { gone, stillIn, stays } = known;
  // Nobody reads a locked file without its password, so a login in it can hurt nobody.
  const boxes = lock ? [] : [
    { title: foundInFileTitle(logins.found.length), things: foundThings(logins.found, {
      fileName, onLeaveOut: onLeaveOut && ((login) => { if (login.row) onLeaveOut(login.row); }),
      otherwise: onShowFile ? { label: 'Show them', run: onShowFile } : { label: 'Save again', run: onLookAgain },
    }) },
    { title: UNCHECKED_TITLE, things: uncheckedThings(logins.unchecked, fileName, onShowFile) },
    { title: EARLIER_TITLE, things: earlierThings(logins.earlier, fileName, onLookAgain) },
  ].filter(({ things }) => things.length > 0);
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
  const { small } = useRoom();
  const inSight = small ? 1 : ROWS_IN_SIGHT;
  return (
    <div data-testid="save-receipt">
      <StepHeading step="saved" sub={problem ? <span role="status" data-testid="save-problem"><FactLine {...problem} /></span> : known.where}>{known.title}</StepHeading>
      {boxes.map(({ title, things }) => <LoginBox key={title} title={title} things={things} className="mt-3.5 lg:mt-5" />)}
      <div className={cn(boxes.length > 0 ? 'mt-3 lg:mt-3.5' : 'mt-4', again.length + boxes.length < 2 && boxes.length === 0 && 'lg:mt-7')}>
        {/* In a small window the apps give way first, so that the buttons stay in sight below a login. */}
        <SaveBox name={fileName} contents={lock ? known.contents ?? '' : known.inBox} items={small && boxes.length > 0 ? [] : known.rows.filter(isPacked)} whole={known.whole} lock={lock ? 'done' : undefined} low={again.length + boxes.length > 1}>
          <dl data-testid="save-facts" className="border-t border-tone/25 px-4 py-0.5 text-[14px] lg:px-[18px]">
            {withLogin.map(({ path, name, act, onAct }) => (
              <BoxRow key={path} name="Still there" act={act && <FactButton className="ml-0" data-delete={path} aria-label={`${act}: ${name}`} onClick={onAct}>{act}</FactButton>}>{name}, with a login in it</BoxRow>
            ))}
            <BoxRow name="Not in it" act={<FullList known={known} />}>Photos, documents, mail{stays.length > 0 && `, settings of ${stays.length} ${stays.length === 1 ? 'app' : 'apps'}`}, and more</BoxRow>
            {isFile && <BoxRow name="To open it">{lock ? `The password, and Endstate ${OPENS_LOCKED_SINCE} or newer` : `No password. Anyone who has it can read it${known.addedKinds.length > 0 ? `. Keep it private: it names your ${joinPhrases(known.addedKinds)}` : ''}`}</BoxRow>}
            {lock?.checksSkipIt && <BoxRow name="Scheduled checks">They do not use this file</BoxRow>}
            {lock?.stillThere && <BoxRow name="Still there" act={<FactButton className="ml-0" onClick={lock.stillThere.onShow}>Show it</FactButton>}>{lock.stillThere.name}{lock.stillThere.more > 0 && ` and ${lock.stillThere.more} more`}, without a password</BoxRow>}
          </dl>
        </SaveBox>
      </div>

      <LeftForYou title="Apps without all of their settings" isBare things={again.slice(0, inSight)} />

      {(!!known.unreadWords || unsure.length + gone.length + missing.length > 0) && <section aria-label="What this save may lack" className={cn('mx-auto mt-3 max-w-[508px] rounded-[14px] border border-border px-4 text-[14px]', ARRIVES_LATE)}>
        <SaveUnknown known={{ ...known, unsure }}><FactButton className="ml-0" onClick={onLookAgain}>Look again</FactButton></SaveUnknown>
        {gone.length > 0 && <More label={`${things(gone.length)} that Endstate found before ${gone.length === 1 ? 'is' : 'are'} not in it`} open><Losses losses={gone} /></More>}
        {missing.length > 0 && <More label={missingLabel({ missing, rows: known.rows })} open={missing.some((loss) => loss.broke)}><Losses losses={missing} /></More>}
      </section>}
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
      <StepButtons low={<MoreForYou things={again.slice(inSight)} title="Apps without all of their settings" tone="tone-save" />}>
        {onShowFile ? <GoButton onClick={onShowFile}>Show the file</GoButton> : <GoButton onClick={onDone}>Done</GoButton>}
        {copyTo && <SideButton onClick={copyTo.onCopy}>Copy to {copyTo.name}</SideButton>}
        {onShowFile && <SideButton onClick={onDone}>Done</SideButton>}
      </StepButtons>
    </div>
  );
}
