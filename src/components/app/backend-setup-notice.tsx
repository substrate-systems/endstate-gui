import type { ReactNode } from 'react';
import { CommandWarningDetails } from '@/components/app/command-warning-list';
import { CopyButton } from '@/components/app/copy-button';
import { messageParts, setupMessage, waitingPrograms, type BackendSetup } from '@/lib/backend-setup';
import { SeeThem } from './setup/setup-part';

/**
 * What the engine says about the one-time setup, with each command it quotes ready to copy, and behind a button the
 * apps that wait. `shown` are the apps that the screen counts as waiting, so that one thing never has two numbers.
 * `children` are the buttons of the next step.
 */
export function BackendSetupNotice({ setup, shown, children }: {
  setup: BackendSetup;
  shown: Parameters<typeof waitingPrograms>[0];
  children?: ReactNode;
}) {
  if (setup.state === 'none') return null;
  const { names, more } = waitingPrograms(shown);
  const parts = messageParts(setupMessage(setup, shown));

  return (
    <section aria-label="One-time setup" className="mx-auto max-w-[760px] rounded-2xl border border-warning/40 bg-warning/10 px-4 py-1.5 text-[14px] leading-snug text-foreground">
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-[320px] break-words">
          {parts.map((part, index) => part.command ? (
            <span key={index} className="my-1 flex flex-wrap items-center gap-2">
              <code className="break-all font-mono text-xs">{part.text}</code>
              <CopyButton read={() => part.text}>Copy command</CopyButton>
            </span>
          ) : (
            <span key={index}>{part.text}</span>
          ))}
        </div>
        {names.length > 0 && (
          <SeeThem about={parts.map(({ text }) => text).join('')} title="Programs that wait for the setup">
            <ul aria-label="Programs that wait for the setup" className="list-disc break-words pl-5 text-[14px]">
              {names.map((name, index) => <li key={index}>{name}</li>)}
              {more > 0 && <li className="list-none text-muted-foreground">and {more} more</li>}
            </ul>
          </SeeThem>
        )}
        {children}
      </div>
      <CommandWarningDetails warning={setup.warning} />
    </section>
  );
}
