import type { ReactNode } from 'react';
import { CommandWarningDetails } from '@/components/app/command-warning-list';
import { CopyButton } from '@/components/app/copy-button';
import { messageParts, waitingPrograms, type BackendSetup } from '@/lib/backend-setup';

/**
 * What the engine says about the one-time setup, word for word, with each command it quotes
 * ready to copy, and under it a list of the programs that wait. `rows` are the actions or verify results of
 * the same run. `children` are the buttons of the next step.
 */
export function BackendSetupNotice({ setup, rows, children }: {
  setup: BackendSetup;
  rows?: Parameters<typeof waitingPrograms>[0];
  children?: ReactNode;
}) {
  if (setup.state === 'none') return null;
  const { names, more } = waitingPrograms(rows);

  return (
    <section
      aria-label="One-time setup"
      className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-foreground"
    >
      <div>
        {messageParts(setup.warning.message).map((part, index) => part.command ? (
          <span key={index} className="my-1 flex flex-wrap items-center gap-2">
            <code className="break-all font-mono text-xs">{part.text}</code>
            <CopyButton read={() => part.text}>Copy command</CopyButton>
          </span>
        ) : (
          <span key={index}>{part.text}</span>
        ))}
      </div>
      {names.length > 0 && (
        <ul aria-label="Programs that wait for the setup" className="mt-1 list-disc break-words pl-5 text-muted-foreground">
          {names.map((name, index) => <li key={index}>{name}</li>)}
          {more > 0 && <li className="list-none">and {more} more</li>}
        </ul>
      )}
      <CommandWarningDetails warning={setup.warning} />
      {children && <div className="mt-2 flex flex-wrap gap-2 empty:hidden">{children}</div>}
    </section>
  );
}
