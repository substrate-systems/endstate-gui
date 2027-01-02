/** The page that asks for a password before a file is written. What is typed here goes to the caller, and nowhere else. */
import { useId, useRef, useState, type FormEvent, type MutableRefObject, type ReactNode, type RefObject } from 'react';
import { CircleAlert, LockOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MIN_PASSWORD_LENGTH, passwordChecks } from '@/lib/locked-save';
import type { LoginIn, LoginsIn } from '@/lib/save-logins';
import { cn } from '@/lib/utils';
import { ARRIVES, GoButton, SideButton, StepHeading } from '../board/parts';
import { BoxName, useBoxOnItsWay } from './save-box';
import { useRoom } from '../board/room';
import { foundThings, foundTitle, IsALoginInIt, LoginBox, UNCHECKED_TITLE, uncheckedThings } from './save-logins';

/** What stands in the two fields. It outlives the page only while the name of the file is asked, or a window of the system. */
export interface Typed { first: string; second: string }
export const NOTHING_TYPED: Typed = { first: '', second: '' };

interface Says { text: string; isBad?: boolean; isOk?: boolean }

interface SaveLockProps {
  /** With its ending, and without a word about a lock: none is chosen yet. */
  name: string;
  /** "108 apps" */
  contents: string;
  /** What somebody without a password could read, for example "the settings of 39 apps". */
  readable: string;
  /** That takes a second line. */
  isLong?: boolean;
  logins: LoginsIn;
  /** The settings of the save, or none of its apps has any. */
  hasSettings: boolean;
  /** The app whose settings are on their way out, by the key of its login. Nothing is saved until then. */
  leaving: string | null;
  onLeaveOut: (login: LoginIn) => void;
  onShowFiles?: () => void;
  typed: MutableRefObject<Typed>;
  onLock: () => void;
  onWithout: () => void;
}

interface FieldProps {
  label: string;
  value: string;
  isShown: boolean;
  says: Says;
  field: RefObject<HTMLInputElement>;
  onChange: (value: string) => void;
}

function PasswordField({ label, value, isShown, says, field, onChange }: FieldProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[14px] font-semibold">{label}</label>
      <Input
        ref={field} id={id} type={isShown ? 'text' : 'password'} value={value} onChange={(event) => onChange(event.target.value)}
        autoComplete="new-password" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        aria-invalid={says.isBad || undefined} aria-describedby={says.text ? `${id}-says` : undefined}
        className={cn('h-[46px] rounded-xl px-3.5 text-[16px] focus-visible:ring-tone focus-visible:ring-offset-2', says.isBad ? 'border-status-warning' : 'border-foreground/[0.34]')}
      />
      {/* A reason that is new is a new element, so that a screen reader says it once. */}
      <p key={says.isBad ? 'bad' : 'plain'} id={`${id}-says`} role={says.isBad ? 'alert' : undefined} aria-live={says.isBad ? undefined : says.isOk ? 'polite' : 'off'} className={cn('min-h-[18px] text-[13.5px] leading-[18px]', says.isBad ? 'text-status-warning' : says.isOk ? 'text-foreground/[0.82]' : 'text-muted-foreground')}>{says.text}</p>
    </div>
  );
}

/** What stands below the two fields. `pressed`: the person wanted to save already. */
function wordsFor({ first, second }: Typed, pressed: boolean): { first: Says; second: Says } {
  const checks = passwordChecks(first, second);
  const missing = MIN_PASSWORD_LENGTH - [...first.normalize('NFC')].length;
  const isGood = checks.longEnough && checks.isText && checks.fits;
  const differs = second !== '' && !checks.same && [...second].length >= [...first].length && first !== '';
  return {
    first: !checks.isText ? { text: 'A tab or a line break cannot be in it', isBad: true }
      : !checks.fits ? { text: 'This is too long', isBad: true }
        : checks.longEnough ? { text: 'Long enough', isOk: true }
          : first === '' ? { text: pressed ? `Type at least ${MIN_PASSWORD_LENGTH} characters` : `${MIN_PASSWORD_LENGTH} characters or more`, isBad: pressed }
            : { text: `${missing} more ${missing === 1 ? 'character' : 'characters'} needed`, isBad: pressed },
    second: checks.same && isGood ? { text: 'The same', isOk: true }
      : isGood && (differs || pressed) ? { text: 'Not the same as the first one', isBad: true } : { text: '' },
  };
}

/** A strong suggestion, and one press goes on without it. */
export function SaveLock({ name, contents, readable, isLong = false, logins, hasSettings, leaving, onLeaveOut, onShowFiles, typed, onLock, onWithout }: SaveLockProps) {
  const [fields, setFields] = useState<Typed>(typed.current);
  const [pressed, setPressed] = useState(false);
  const [isShown, setShown] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const second = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useBoxOnItsWay(box, true);

  const type = (next: Partial<Typed>) => {
    const all = { ...fields, ...next };
    typed.current = all;
    setFields(all);
    // The reason of the last press is over. A new press gives a new one.
    setPressed(false);
  };
  const isBusy = leaving !== null;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    const checks = passwordChecks(fields.first, fields.second);
    if (checks.ready) return onLock();
    setPressed(true);
    (checks.longEnough && checks.isText && checks.fits ? second : first).current?.focus();
  };
  const says = wordsFor(fields, pressed);
  // In the smallest window the second line and a found login take the room of the buttons.
  const isLow = useRoom().small && isLong && logins.found.length + logins.unchecked.length > 0;
  const isAsked: ReactNode = (hasSettings || logins.found.length + logins.possible.length > 0) && <>{' '}<span className={cn(isLong && '[&>button]:!mt-0.5')}><IsALoginInIt logins={logins} /></span></>;
  // They stay where they are and keep the focus, so this is not `disabled`.
  const waits = { 'aria-disabled': isBusy || undefined, className: cn(isBusy && 'opacity-50') };

  return (
    <div data-testid="save-lock">
      <StepHeading step="lock" small={isLow} sub={<>Without one, anyone who gets the file can read {readable}{isAsked}</>}>Lock the file with a password</StepHeading>
      <LoginBox title={foundTitle(logins.found.length)} things={foundThings(logins.found, { fileName: name, onLeaveOut, leaving })} className={isLow ? 'mt-2' : 'mt-3.5'} />
      <LoginBox title={UNCHECKED_TITLE} things={uncheckedThings(logins.unchecked, name, onShowFiles)} className={isLow ? 'mt-2' : 'mt-3.5'} />
      <form onSubmit={send} noValidate aria-label="Password for the file">
        <div ref={box} className={cn('relative z-20 mx-auto w-full max-w-[480px] rounded-[18px] bg-background lg:mt-[22px] lg:max-w-[508px]', isLow ? 'mt-2' : 'mt-3', ARRIVES)}>
          <div className="rounded-[18px] border-2 border-dashed border-tone/60 bg-tone/[0.06]">
            <div className="flex min-h-[44px] items-center gap-2.5 px-3.5 py-2">
              <LockOpen className="h-[18px] w-[18px] shrink-0 text-tone" aria-hidden="true" />
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 leading-tight">
                <BoxName name={name} />
                <p className="break-words text-[13.5px] text-muted-foreground">{contents}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-1 border-t border-tone/25 px-4 pb-2 pt-3 lg:px-[18px] lg:pb-3 lg:pt-4">
              <PasswordField label="Password" value={fields.first} isShown={isShown} says={says.first} field={first} onChange={(value) => type({ first: value })} />
              <PasswordField label="Type it again" value={fields.second} isShown={isShown} says={says.second} field={second} onChange={(value) => type({ second: value })} />
              <div className="col-span-2 flex min-h-[34px] items-center gap-3 text-[13.5px] text-foreground/80">
                <span className="flex-1">Four unrelated words are good. Spaces count</span>
                <Button type="button" variant="ghost" aria-label="Show the password" aria-pressed={isShown} onClick={() => setShown(!isShown)} className={cn('-mr-2 h-8 rounded-full px-3 text-[14px] font-medium', isShown && 'bg-tone/25 hover:bg-tone/[0.32]')}>Show</Button>
              </div>
            </div>
            <p className="flex items-start gap-3 border-t border-tone/25 px-4 pb-[11px] pt-2.5 text-[13.5px] leading-[1.45] text-foreground/[0.86] lg:px-[18px] lg:pb-3.5 lg:pt-[13px] lg:text-[14px]">
              <CircleAlert className="mt-px h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              <span><b className="font-semibold text-foreground">Write it down.</b> Nobody can open this file without the password. Endstate cannot reset it or look it up.</span>
            </p>
          </div>
        </div>
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2.5 lg:mt-5">
          <GoButton type="submit" {...waits}>Lock and save</GoButton>
          <SideButton type="button" onClick={() => { if (!isBusy) onWithout(); }} {...waits}>Save without a password</SideButton>
        </div>
      </form>
    </div>
  );
}
