/** The apps of a setup after its run stopped: what came is here, and what did not come waits for the same setup again. */
import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnchoredDialog } from '@/components/ui/anchored-dialog';
import { DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { withoutStop } from '@/lib/setup-text';
import { GoButton, LowButton, SideButton, StepButtons } from '../board/parts';
import { Column } from '../board/room';
import { needsSetup, type AppRow } from './app-rows';
import { appCount, isInRun } from './rows';
import { AppsHeading, SetupApps, useAppsView } from './setup-apps';
import type { RunRow } from './setup-progress';
import { SetupTopic } from './setup-topic';

/** Every app as the run left it. What it did not come to is as ready as before. */
function stoppedRows(rows: readonly AppRow[], ran: readonly RunRow[]): AppRow[] {
  const byKey = new Map(ran.map((row) => [row.key, row]));
  return rows.map((row): AppRow => {
    const own = byKey.get(row.key);
    if (own?.state === 'done') return { ...row, group: own.wasHere ? 'here' : 'installed', word: undefined, home: undefined, ticked: undefined };
    if (own?.state === 'failed') return { ...row, group: 'failed', word: own.word ?? 'It could not be installed', home: undefined, ticked: undefined };
    // After a no to the one-time setup the run did not have it.
    return !own && isInRun(row) && needsSetup(row) ? { ...row, group: 'setup', word: undefined, home: undefined } : row;
  });
}

/** How far the run came. Null when the engine said it of no app. */
function lineOf(ran: readonly RunRow[]): string | null {
  const [here, failed] = (['done', 'failed'] as const).map((state) => ran.filter((row) => row.state === state).length);
  const waiting = ran.length - here - failed;
  if (here + failed === 0) return null;
  return [
    here > 0 && (here < ran.length ? `${here} of ${appCount(ran.length)} ${here === 1 ? 'is' : 'are'} here` : here === 1 ? 'The app is here' : `All ${appCount(here)} are here`),
    failed > 0 && `${failed} didn’t install`,
    waiting > 0 && `The other ${waiting === 1 ? 'one is' : `${waiting} are`} waiting`,
  ].filter(Boolean).join('. ');
}

export interface SetupStoppedProps {
  title: string;
  /** Every app of the setup, as the screen had it before the run. */
  rows: readonly AppRow[];
  /** The apps of the run, as far as the engine told of them. */
  ran: readonly RunRow[];
  system: string;
  /** Why it stopped and what helps, in the words of the engine. */
  message?: string;
  remediation?: string;
  /** What can be undone, or where. */
  wayBack: string;
  /** What the engine said, line by line. */
  steps?: ReactNode;
  blocked?: boolean;
  /** The same setup again. What is here already is left alone. */
  onCarryOn: () => void;
  /** To the ticks, with a new look at the computer. */
  onChoices: () => void;
  onWithoutSettings?: () => void;
  onOther: () => void;
  onUndo?: { label: string; onPress: () => void };
  onOpenLink?: (link: string) => void;
  onTopic?: (leave: (() => void) | null) => void;
  /** The readable copy of a save with a password, which stays. */
  copy?: ReactNode;
}

/** The reason stands in a card, because the page has the apps, and the way on is the same for each reason. */
function WhatHappened({ message, remediation, wayBack, steps }: Pick<SetupStoppedProps, 'message' | 'remediation' | 'wayBack' | 'steps'>) {
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <SideButton ref={button} aria-haspopup="dialog" onClick={() => setOpen(true)}>See what happened</SideButton>
      <AnchoredDialog open={isOpen} onClose={() => setOpen(false)} anchor={() => button.current} side="above" className="tone-setup w-[560px] space-y-2.5 px-5 pb-4 pt-4 text-[14px] [overflow-wrap:anywhere]">
        <DialogTitle className="pr-8 text-[16px] font-semibold tracking-normal">What happened</DialogTitle>
        <DialogDescription className="text-foreground">{message ?? 'Endstate does not know why the setup stopped'}</DialogDescription>
        {remediation && <p className="text-muted-foreground">{remediation}</p>}
        <p data-testid="way-back" className="text-muted-foreground">{wayBack}</p>
        {steps && <div role="region" aria-label="Steps" tabIndex={0} className="max-h-[200px] overflow-y-auto border-t border-border pt-1.5 text-[13.5px]">{steps}</div>}
      </AnchoredDialog>
    </>
  );
}

export function SetupStopped({ title, rows: before, ran, system, message, remediation, wayBack, steps, blocked, onCarryOn, onChoices, onWithoutSettings, onOther, onUndo, onOpenLink, onTopic, copy }: SetupStoppedProps) {
  const rows = useMemo(() => stoppedRows(before, ran), [before, ran]);
  const apps = useAppsView(rows, onTopic);
  const rest = ran.filter(({ state }) => state !== 'done').length;
  const far = lineOf(ran);
  // Where apps still wait, the line is about them. Else no count says why the setup stopped, so the reason stands here too.
  const isPart = !!far && ran.some(({ state }) => state !== 'done' && state !== 'failed');
  const says = [far, ...(isPart ? [] : [message, remediation])].flatMap((text) => (text ? withoutStop(text) : []));
  if (apps.topic) return <SetupTopic apps={apps} topic={apps.topic} rows={rows} system={system} busy={blocked} onOpenLink={onOpenLink} />;
  return (
    <Column tight apps={rows.length} asList={apps.view === 'list'} onKeyDown={apps.onKeyDown} data-testid="setup-stopped">
      <AppsHeading apps={apps} rows={rows} sub={<span className="text-status-warning">{says.map((text, at) => <Fragment key={text}>{at > 0 && '. '}<span>{text}</span></Fragment>)}</span>} system={system} step="stopped">{title}</AppsHeading>
      <SetupApps rows={rows} apps={apps} label="What came before it stopped" onOpenLink={onOpenLink} />
      {copy}
      <StepButtons low={<>
        {onUndo && <LowButton onClick={onUndo.onPress} disabled={blocked}>{onUndo.label}</LowButton>}
        <LowButton onClick={onChoices} disabled={blocked}>Back to your choices</LowButton>
        {onWithoutSettings && <LowButton onClick={onWithoutSettings} disabled={blocked}>Go on without the settings</LowButton>}
        <LowButton onClick={onOther}>Choose another save</LowButton>
      </>}>
        <GoButton onClick={onCarryOn} disabled={blocked}>{rest > 0 ? `Carry on with ${appCount(rest)}` : 'Carry on'}</GoButton>
        <WhatHappened message={message} remediation={remediation} wayBack={wayBack} steps={steps} />
      </StepButtons>
    </Column>
  );
}
