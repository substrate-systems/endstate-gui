import type { ReactNode } from 'react';
import { Pill } from '@/components/ui/pill';
import { cn } from '@/lib/utils';
import { GoButton, ListHeading } from '../board/parts';
import { Column } from '../board/room';
import { legendOf, listOrder, type SetupRow } from './rows';
import { OpenCard, type AppsView, type Topic } from './setup-apps';
import type { CardSwitch } from './setup-card';
import { SetupList, type RowActions, type SetupListGroup } from './setup-list';

const TITLES: Partial<Record<Topic, string>> = {
  ready: 'Ready to install', here: 'Already here', unchecked: 'Not checked', look: 'Look at these first', replace: 'Need a replacement', licence: 'Licences to accept', setup: 'Need the one-time setup',
  self: 'Get these yourself', behind: 'These stay behind', absent: 'These stay behind', unknown: 'Not known yet', out: 'Turned off', installed: 'Installed', failed: 'Didn’t install',
  noyes: 'Did not get your yes', unclear: 'Without an answer', restart: 'Need a restart', flawed: 'Installed with a problem', left: 'Left for you',
};

/** What a person can do about every app of the list at once stands beside its heading. */
interface SetupTopicProps extends Omit<RowActions, 'onTick'> {
  apps: AppsView;
  topic: Topic;
  rows: SetupRow[];
  system: string;
  busy?: boolean;
  onTick?: (rows: SetupRow[], on: boolean) => void;
  bringOf?: (row: SetupRow) => CardSwitch[];
  /** To the list of all suggestions. */
  onChoices?: () => void;
  /** What is left for the person, each with its button. */
  left?: ReactNode;
  leftCount?: number;
  /** Beside "Done": what a person can do about the whole list. */
  besides?: ReactNode;
}

/** What stays behind says why above its apps. The other lists say it in their title. */
const groupsOf = (topic: Topic, rows: SetupRow[], system: string): SetupListGroup[] => {
  const all = listOrder(rows.filter(({ group }) => group === topic));
  if (topic !== 'behind' && topic !== 'absent') return [{ id: topic, title: '', rows: all }];
  return [
    { id: 'unmade', title: `Nobody makes these for ${system}`, rows: all.filter((row) => row.unmade) },
    { id: 'no-match', title: 'No match', rows: all.filter((row) => !row.unmade && !row.needless).map((row) => (row.note || row.word ? row : { ...row, note: `Endstate found nothing for it on ${system}` })) },
    { id: 'needless', title: `${system} doesn’t need these`, rows: all.filter((row) => row.needless) },
  ].filter((group) => group.rows.length > 0);
};

/** One count of the setup as a page of its own: every app of it with the reason, and what the person can do. */
export function SetupTopic({ apps, topic, rows, system, busy, onTick, onChoose, onOpenLink, onCheckAgain, onChoices, left, leftCount = 0, besides, bringOf }: SetupTopicProps) {
  const chips: Array<{ id: string; count: number | null; label: string }> = [...(left ? [{ id: 'left', count: leftCount, label: 'left for you' }] : []), ...legendOf(rows, topic === 'left' ? null : topic).map((entry) => (entry.id === 'licence' ? { ...entry, label: entry.count === 1 ? 'licence' : 'licences' } : entry))];
  const isEmpty = topic !== 'left' && !rows.some(({ group }) => group === topic);
  return (
    <Column top onKeyDown={apps.onKeyDown} data-testid="setup-topic">
      <ListHeading step={`topic-${topic}`} title={TITLES[topic] ?? ''}>
        {topic === 'replace' && onChoices && rows.filter(({ group }) => group === topic).length > 1 && <GoButton variant="secondary" className="h-10 border border-foreground/15 bg-secondary px-5 text-[14.5px] text-foreground hover:bg-secondary/80 lg:h-10" disabled={busy} onClick={onChoices}>Let Endstate choose</GoButton>}
        {besides}
        <GoButton className="h-10 px-5 text-[14.5px] lg:h-10" onClick={() => apps.set({ topic: null, filter: null })}>Done</GoButton>
      </ListHeading>
      <div role="group" aria-label="What to show" className="mt-3 flex flex-wrap gap-1.5">
        {chips.map(({ id, count, label }) => (
          <Pill key={id} aria-pressed={id === topic} onClick={() => apps.set({ topic: id as Topic })} className={cn('h-8 whitespace-nowrap border-foreground/15 px-3.5 text-[13.5px] tabular-nums', id === topic ? 'border-tone bg-tone/20 font-semibold text-foreground' : 'text-foreground/75 hover:bg-foreground/[0.07]')}>{count} {label}</Pill>
        ))}
      </div>
      <div data-tray className="mt-3">
        {topic === 'left' ? left
          : isEmpty ? <p className="rounded-[20px] border-2 border-tone/30 px-5 py-8 text-center text-[14px] text-muted-foreground">Nothing is left in this list</p>
            : <SetupList groups={groupsOf(topic, rows, system)} openKey={apps.open?.key ?? null} busy={busy} onOpen={(key) => apps.set({ open: { key, at: 'app' } })} onTick={onTick && ((row, on) => onTick([row], on))} onChoose={onChoose} onOpenLink={onOpenLink} onCheckAgain={onCheckAgain} />}
      </div>
      <OpenCard rows={rows} apps={apps} busy={busy} onTick={onTick} onChoose={onChoose} onOpenLink={onOpenLink} onCheckAgain={onCheckAgain} bringOf={bringOf} />
    </Column>
  );
}
