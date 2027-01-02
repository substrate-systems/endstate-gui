/** Opening a save with a password: the question, and why the save did not open. The password is kept here alone, and goes with the page. */

import { useId, useLayoutEffect, useRef, useState, type FormEvent, type MutableRefObject, type ReactNode } from 'react';
import { CircleAlert, Cloud, File, Lock, Monitor, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { LockFailure } from '@/lib/locked-save';
import { openedFolderOf } from '@/lib/opened-saves';
import { oneLine, withoutStop } from '@/lib/setup-text';
import type { LockedFile, LockedWork } from '@/lib/use-locked-save';
import { cn } from '@/lib/utils';
import { LeftRows, type LeftThing } from '../board/left-for-you';
import { ARRIVES, GoButton, SideButton, StepButtons, StepHeading, WorkingButton } from '../board/parts';
import { Column } from '../board/room';
import { WorkRing } from '../board/work-ring';

/** The icon of a row that is about a file or a place. */
export const Glyph = ({ icon: Icon }: { icon: LucideIcon }) => (
  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[hsl(217_32%_24%)] text-[hsl(217_80%_86%)]"><Icon className="h-[22px] w-[22px]" aria-hidden="true" /></span>
);

/** The rows of a page without apps, or below them. */
export const Rows = ({ label, things, className }: { label: string; things: readonly LeftThing[]; className?: string }) => (
  <section data-asks aria-label={label} className={cn('mx-auto w-full max-w-[600px] border-t border-border', ARRIVES, className)}><LeftRows things={things} /></section>
);

/** A page without apps has more room for its rows. */
const ALONE = 'mt-5 lg:mt-[34px] [&>ul>li]:min-h-[58px]';

/** None of these passwords can open the save. */
const isWrong = (failure: Pick<LockFailure, 'kind'> | null) => !!failure && ['wrong-password', 'password-too-short', 'password-not-text'].includes(failure.kind);

const IS_THERE = 'Your locked file is as it was';

/** Why the save did not open, when neither the password nor damage is the reason. */
function reasonOf({ kind, said, text }: LockFailure): string {
  if (kind === 'not-found') return 'The file is not there any more';
  const why = kind === 'no-space' ? 'The disk is full'
    : kind === 'no-answer' ? 'It stopped before it was done. Often there was too little free memory'
      : kind === 'damaged' ? 'The file is damaged or incomplete'
        : isWrong({ kind }) ? 'This password does not open the save'
          : kind === 'locked-with-key' ? 'It is locked with a key and not with a password'
            : kind === 'not-a-save' ? 'What is in it is not a save of Endstate'
              : kind === 'too-costly' ? 'It asks for more memory than Endstate allows'
                : withoutStop(said || text);
  return `${why}. ${IS_THERE}`;
}

interface SetupUnlockProps {
  file: LockedFile;
  work: LockedWork<unknown>;
  onOpen: (password: string) => void;
  /** Back to the list of saves. */
  onLeave: () => void;
  /** Chooses another file. */
  onBrowse?: () => void;
  /** Opens the folder with the file. */
  onShowFile?: (path: string) => void;
  /** Saves can be online. */
  hasCloud?: boolean;
}

export function SetupUnlock({ file, work, onOpen, onLeave, onBrowse, onShowFile, hasCloud }: SetupUnlockProps) {
  // In no state and no attribute of the page, so a picture of the page does not hold it.
  const password = useRef('');
  /** The failure that the person already answered. */
  const [answered, setAnswered] = useState<LockFailure | null>(null);
  const [isForgotten, setForgotten] = useState(false);
  const failure = work.phase === 'failed' ? work.failure : null;

  if (isForgotten) {
    return (
      <Column>
        <StepHeading step="unlock-forgot" sub="Another save can still help">This file stays locked</StepHeading>
        <Rows
          label="Other saves"
          className={ALONE}
          things={[
            { key: 'here', name: 'From the old computer', says: 'Make a new save there, or take one that Endstate kept there', picture: <Glyph icon={Monitor} /> },
            ...(hasCloud ? [{ key: 'cloud', name: 'From Endstate Cloud', says: 'A save there opens when you sign in', picture: <Glyph icon={Cloud} />, act: <WorkingButton working={false} onClick={onLeave}>See your saves</WorkingButton> }] : []),
          ]}
        />
        <StepButtons className="lg:mt-6"><SideButton onClick={() => setForgotten(false)}>Type the password again</SideButton></StepButtons>
      </Column>
    );
  }
  if (failure?.kind === 'damaged') {
    return (
      <Column>
        <StepHeading step="unlock-damaged" sub={<Warns>Copy it again from where it came</Warns>}>This file is damaged or incomplete</StepHeading>
        <StepButtons className="mt-5 lg:mt-[34px]"><GoButton onClick={onBrowse ?? onLeave}>{onBrowse ? 'Open another file' : 'Open another save'}</GoButton></StepButtons>
      </Column>
    );
  }
  if (failure && !isWrong(failure) && failure.kind !== 'no-answer') {
    const places = failure.places ?? [];
    return (
      <Column>
        <StepHeading step="unlock-stuck" sub={<Warns>{reasonOf(failure.because ?? failure)}</Warns>}>The save did not open</StepHeading>
        {places.length > 0 && (
          <Rows
            label="What is left"
            className={ALONE}
            things={places.map((place): LeftThing => ({
              key: place,
              name: 'An unfinished copy, without a password',
              picture: <Glyph icon={File} />,
              says: openedFolderOf(place) ? 'In Endstate’s own folder on this computer. Endstate could not delete it, so delete it yourself' : `${oneLine(place)}. Connect the disk again and delete this file`,
              act: onShowFile && <WorkingButton working={false} onClick={() => onShowFile(place)}>Show the file</WorkingButton>,
            }))}
          />
        )}
        <StepButtons className={places.length > 0 ? 'lg:mt-6' : 'mt-5 lg:mt-[34px]'}>
          <GoButton onClick={() => onOpen(password.current)}>Try again</GoButton>
          <SideButton onClick={onLeave}>Open another save</SideButton>
        </StepButtons>
      </Column>
    );
  }
  return (
    <Column>
      <StepHeading step="unlock">This save is locked</StepHeading>
      <PasswordForm file={file} password={password} work={work} failure={failure} isAnswered={failure === answered} onAnswer={() => setAnswered(failure)} onOpen={onOpen} onForgot={() => { password.current = ''; setAnswered(failure); setForgotten(true); }} />
    </Column>
  );
}

const Warns = ({ children }: { children: ReactNode }) => <span role="alert" className="text-status-warning [overflow-wrap:anywhere]">{children}</span>;

interface PasswordFormProps {
  file: LockedFile;
  password: MutableRefObject<string>;
  work: LockedWork<unknown>;
  failure: LockFailure | null;
  /** The person typed since, or looked for another way. */
  isAnswered: boolean;
  onAnswer: () => void;
  onOpen: (password: string) => void;
  onForgot: () => void;
}

function PasswordForm({ file, password, work, failure, isAnswered, onAnswer, onOpen, onForgot }: PasswordFormProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const [isShown, setShown] = useState(false);
  const isWorking = work.phase === 'working';
  const now = isAnswered ? null : failure;
  const isBad = isWrong(now);
  const hasNoAnswer = now?.kind === 'no-answer';

  useLayoutEffect(() => {
    // Typed before, and the page was away since.
    field.current!.value = password.current;
    field.current!.focus({ preventScroll: true });
  }, [password]);
  // The button was away while Endstate worked. After a wrong password the person types it once more.
  useLayoutEffect(() => {
    if (!failure) return;
    field.current?.focus({ preventScroll: true });
    if (isWrong(failure)) field.current?.select();
  }, [failure]);

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (isWorking) return;
    if (password.current === '') return field.current?.focus();
    onOpen(password.current);
  };
  return (
    <form onSubmit={send} className={cn('flex w-full flex-col items-center', ARRIVES)}>
      <section aria-label={file.name} className="mt-[50px] w-[480px] max-w-full rounded-[18px] border-2 border-tone bg-tone/[0.07] text-left lg:mt-[65px] lg:w-[508px]">
        <div className="flex min-h-[44px] items-center gap-2.5 border-b border-tone/25 px-4 py-2 text-[15px] font-semibold">
          <Lock className="h-[18px] w-[18px] shrink-0 text-tone" aria-hidden="true" />
          <span className="min-w-0 leading-snug [overflow-wrap:anywhere]">{file.name}</span>
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-x-[26px] px-4 pb-2 pt-3 lg:px-[18px] lg:pb-3 lg:pt-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={id} className="text-[14px] font-semibold leading-[1.2]">Password</label>
            <Input
              ref={field}
              id={id}
              type={isShown ? 'text' : 'password'}
              onChange={(event) => { password.current = event.target.value; onAnswer(); }}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              readOnly={isWorking}
              aria-describedby={`${id}-note${now ? ` ${id}-help` : ''}`}
              aria-invalid={isBad}
              className={cn('h-[46px] rounded-xl border-foreground/[0.34] px-3.5 text-[16px] focus-visible:ring-tone focus-visible:ring-offset-2', isBad && 'border-status-warning')}
            />
            <span id={`${id}-note`} role={isBad ? 'alert' : undefined} className="min-h-[18px] text-[13.5px] leading-[18px] text-status-warning">{isBad && 'This password does not open the save'}</span>
          </div>
          <Button variant="ghost" aria-label="Show the password" aria-pressed={isShown} onClick={() => setShown(!isShown)} className="-mr-1.5 mt-[30px] h-8 rounded-full px-3 text-[14px] font-normal aria-pressed:bg-tone/25">{isShown ? 'Hide' : 'Show'}</Button>
        </div>
        {now && (
          <p id={`${id}-help`} role={hasNoAnswer ? 'alert' : undefined} className={cn('flex items-start gap-3 border-t border-tone/25 px-4 pb-[11px] pt-2.5 text-[13.5px] leading-[1.45] lg:px-[18px] lg:pb-3.5 lg:pt-[13px] lg:text-[14px]', hasNoAnswer ? 'text-status-warning' : 'text-foreground/85')}>
            <CircleAlert className="mt-px h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <span>{hasNoAnswer
              ? <><b>It stopped before the save was open.</b> Often there was too little free memory. Close other programs and try again.</>
              : <><b className="text-foreground">Check capital letters and the keyboard language.</b> If you are sure, copy the file again: it may be damaged.</>}</span>
          </p>
        )}
      </section>
      <div className="mt-3.5 flex min-h-11 flex-wrap items-center justify-center gap-2.5 lg:mt-5 lg:min-h-12">
        {isWorking
          ? <p role="status" className="flex items-center gap-3 text-[15px]"><WorkRing />Opening it. This takes a few seconds</p>
          : <><GoButton type="submit">{hasNoAnswer ? 'Try again' : 'Open'}</GoButton><SideButton type="button" onClick={onForgot}>I forgot it</SideButton></>}
      </div>
    </form>
  );
}
