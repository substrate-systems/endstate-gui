import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { CommandWarningDetails } from '@/components/app/command-warning-list';
import { CopyButton } from '@/components/app/copy-button';
import { messageParts, setupMessage, waitingPrograms, type BackendSetup } from '@/lib/backend-setup';
import { cn } from '@/lib/utils';
import { SeeThem, type SetupPartInfo } from './setup/setup-part';

type Shown = Parameters<typeof waitingPrograms>[0];

const WAITING = 'Programs that wait for the setup';

function WaitingPrograms({ shown }: { shown: Shown }) {
  const { names, more } = waitingPrograms(shown);
  return (
    <ul aria-label={WAITING} className="list-disc break-words pl-5 text-[14px]">
      {names.map((name, index) => <li key={index}>{name}</li>)}
      {more > 0 && <li className="list-none text-muted-foreground">and {more} more</li>}
    </ul>
  );
}

function MessageWords({ parts }: { parts: ReturnType<typeof messageParts> }) {
  return parts.map((part, index) => part.command ? (
    <span key={index} className="my-1 flex flex-wrap items-center gap-2">
      <code className="break-all font-mono text-xs">{part.text}</code>
      <CopyButton read={() => part.text}>Copy command</CopyButton>
    </span>
  ) : (
    <span key={index}>{part.text}</span>
  ));
}

/** The one-time setup as one line of the page, for a run that does it after the password. Chocolatey is a question of its own. */
export function passwordPart(setup: BackendSetup, shown: Shown): SetupPartInfo | null {
  if (setup.state !== 'can-set-up' || setup.warning.driver === 'chocolatey') return null;
  const count = shown.length;
  const message = setupMessage(setup, shown);
  // The first sentence is this line in other words. What a yes means beyond it, such as a lasting right, stays in sight.
  const [, ...more] = message.split(/(?<=\.) /);
  return {
    id: 'password', place: 'One-time setup', isLock: true, label: 'Your password, once', text: 'Your password, once',
    note: `At the start. ${count === 0 ? 'Some settings need it' : count === 1 ? '1 of these apps needs it' : `${count} of these apps need it`}${more.length > 0 ? `. ${more.join(' ')}` : ''}`,
    details: { title: WAITING, content: <><p className="break-words text-[14px]">{message}</p>{count > 0 && <WaitingPrograms shown={shown} />}</> },
  };
}

/**
 * What the engine says about the one-time setup, with each command it quotes ready to copy, and behind a button the
 * apps that wait. `shown` are the apps that the screen counts as waiting, so that one thing never has two numbers.
 * `children` are the buttons of the next step.
 */
export function BackendSetupNotice({ setup, shown, brief, children }: {
  setup: BackendSetup;
  shown: Shown;
  /** A line of what is left, not a box: the button in it does what the message asks for, so its first sentence is enough. The rest stands behind "See them". */
  brief?: boolean;
  children?: ReactNode;
}) {
  if (setup.state === 'none') return null;
  const parts = messageParts(setupMessage(setup, shown));
  const end = brief && shown.length > 0 ? parts[0].text.indexOf('. ') : -1;

  return (
    <section aria-label="One-time setup" className={cn('text-[14px] leading-snug text-foreground', !brief && 'mx-auto max-w-[760px] rounded-2xl border border-warning/40 bg-warning/10 px-4 py-1.5')}>
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
        {brief && <span className="grid h-[34px] w-[34px] shrink-0 place-items-center"><Lock className="h-[18px] w-[18px] text-muted-foreground" aria-hidden="true" /></span>}
        <div className={cn('min-w-0 flex-1 break-words', brief ? 'basis-[240px]' : 'basis-[320px]')}>
          {end < 0 ? <MessageWords parts={parts} /> : parts[0].text.slice(0, end + 1)}
        </div>
        {shown.length > 0 && (
          <SeeThem about={parts.map(({ text }) => text).join('')} title={WAITING}>
            {end >= 0 && parts.some(({ command }) => command) && <div className="break-words text-[14px]"><MessageWords parts={parts} /></div>}
            <WaitingPrograms shown={shown} />
          </SeeThem>
        )}
        {children}
      </div>
      <CommandWarningDetails warning={setup.warning} />
    </section>
  );
}
