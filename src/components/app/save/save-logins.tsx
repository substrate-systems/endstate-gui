import { useRef, useState, type ReactNode } from 'react';
import { KeyRound } from 'lucide-react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { LoginIn, LoginsIn } from '@/lib/save-logins';
import { withoutStop } from '@/lib/setup-text';
import { joinPhrases } from '@/lib/settings-kind';
import { FactButton } from '../board/fact-line';
import { LeftRows, type LeftThing } from '../board/left-for-you';
import { ARRIVES, LowButton, WorkingButton } from '../board/parts';
import { Picture } from '../board/picture';

interface LoginBoxProps {
  title: string;
  things: readonly LeftThing[];
  className?: string;
}

/** What can hurt the person when the file goes to somebody else. It stands open above the file: the first app, and how many more. */
export function LoginBox({ title, things, className }: LoginBoxProps) {
  const [isAll, setAll] = useState(false);
  const rest = things.length - 1;
  if (things.length === 0) return null;
  return (
    <section aria-label={title} className={cn('mx-auto w-full max-w-[600px] rounded-[16px] border-[1.5px] border-status-warning bg-status-warning/[0.06] px-[18px] pb-1 pt-3', ARRIVES, className)}>
      <h2 className="border-b border-foreground/10 pb-0.5 text-[15px] font-semibold leading-snug">{title}</h2>
      <LeftRows things={isAll ? things : things.slice(0, 1)} className="[&>li:last-child]:border-b-0 [&>li]:border-foreground/10 [&>li]:py-2.5" />
      {rest > 0 && <LowButton aria-expanded={isAll} onClick={() => setAll(!isAll)} className="mb-1 h-8 lg:h-8">{isAll ? 'Show fewer' : `Show ${rest} more`}</LowButton>}
    </section>
  );
}

export const foundTitle = (count: number): string => (count === 1 ? 'Endstate found a login' : `Endstate found logins in ${count} apps`);
export const foundInFileTitle = (count: number): string => (count === 1 ? 'A login is in this file' : `Logins of ${count} apps are in this file`);
export const UNCHECKED_TITLE = 'Endstate could not look for logins';
export const EARLIER_TITLE = 'Earlier settings are still in this file';

const pictureOf = (name: string, row: LoginIn['row']) => <Picture item={{ name, letters: row?.letters, icon: row?.icon, look: 'plain' }} size={36} marks={false} />;

/** One button of a row. Its name says the app, because several rows can have the same words on it. */
const rowButton = (label: string, name: string, onPress: () => void, working = false) => (
  <WorkingButton working={working} aria-label={`${label}: ${name}`} onClick={onPress}>{label}</WorkingButton>
);

interface FoundActs {
  onLeaveOut?: (login: LoginIn) => void;
  /** The settings of this app are on their way out. */
  leaving?: string | null;
  /** When the settings cannot be left out. */
  otherwise?: { label: string; run: () => void };
  /** What to call a file of no app. */
  fileName: string;
}

export function foundThings(found: readonly LoginIn[], { onLeaveOut, leaving = null, otherwise, fileName }: FoundActs): LeftThing[] {
  return found.map((login) => {
    const name = login.name ?? fileName;
    // What is left out already, and is in the file all the same, came with another app.
    const leaves = onLeaveOut && login.row?.settingsLeavable && login.row.settings !== 'out';
    return {
      key: login.key, name, picture: pictureOf(name, login.row), isWorking: leaving === login.key, mustRead: true,
      says: 'A web address with a login in it',
      // Without the button, the person has to take the login out of the file, and the engine says which one it is.
      below: !leaves && login.note && <span className="mt-0.5 block text-[13px] font-normal text-foreground/85 [overflow-wrap:anywhere]">{withoutStop(login.note.warning?.message ?? login.note.text)}</span>,
      act: leaves ? rowButton('Leave its settings out', name, () => onLeaveOut(login), leaving === login.key) : otherwise && rowButton(otherwise.label, name, otherwise.run),
    };
  });
}

export const uncheckedThings = (unchecked: readonly LoginIn[], fileName: string, onShow?: () => void): LeftThing[] => unchecked.map((login) => {
  const name = login.name ?? fileName;
  return {
    key: login.key, name, picture: pictureOf(name, login.row), mustRead: true,
    says: withoutStop(login.note?.warning?.message ?? login.note?.text ?? '') || 'Look at its settings first',
    act: onShow && rowButton('Show them', name, onShow),
  };
});

export const earlierThings = (earlier: readonly LoginIn[], fileName: string, onSaveAgain: () => void): LeftThing[] => earlier.map((login) => {
  const name = login.name ?? fileName;
  return { key: login.key, name, picture: pictureOf(name, login.row), mustRead: true, says: 'Endstate cannot tell whether a login is in them', act: rowButton('Save again', name, onSaveAgain) };
});

const Group = ({ title, children }: { title: string; children?: ReactNode }) => (
  <li className="break-words border-b border-foreground/10 py-[9px] text-[15px] leading-tight last:border-b-0">
    <span className="font-semibold">{title}</span>
    {children && <span className="block text-[13.5px] text-muted-foreground">{children}</span>}
  </li>
);

/** What Endstate knows of a login in the settings. It never says that there is none. */
export function IsALoginInIt({ logins: { found, possible, others } }: { logins: LoginsIn }) {
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  const names = found.flatMap(({ name }) => (name ? [name] : []));
  const isFirst = found.length + possible.length === 0;
  return (
    <>
      <FactButton ref={button} aria-haspopup="dialog" onClick={() => setOpen(true)}>Is a login in it?</FactButton>
      <AnchoredDialog open={isOpen} onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="tone-save w-[372px] p-5">
        <div className="flex items-center gap-4 pr-8">
          <span className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-2xl bg-tone/25"><KeyRound className="h-8 w-8" aria-hidden="true" /></span>
          <DialogTitle className="text-xl font-semibold leading-tight tracking-normal">Is a login in it?</DialogTitle>
        </div>
        <DialogDescription className="sr-only">What Endstate knows of logins in the settings</DialogDescription>
        <ul className="mt-3.5">
          {found.length > 0 && <Group title={found.length === 1 ? 'Endstate found one' : `Endstate found one in ${found.length} apps`}>{joinPhrases(names)}</Group>}
          {possible.length > 0 && <Group title={`Endstate cannot tell for ${possible.length} ${possible.length === 1 ? 'app' : 'apps'}`}>{joinPhrases(possible)}. People often type a login into {possible.length === 1 ? 'it' : 'these'}</Group>}
          {others > 0 && <Group title={`None found in ${isFirst ? '' : 'the other '}${others}${isFirst ? (others === 1 ? ' app' : ' apps') : ''}`}>Endstate looked, but cannot find every kind</Group>}
        </ul>
      </AnchoredDialog>
    </>
  );
}
