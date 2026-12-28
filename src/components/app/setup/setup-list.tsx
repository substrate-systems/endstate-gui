import { memo, useId } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { Picture } from '../board/picture';
import { useRoom } from '../board/room';
import { AppArea, FOCUS } from '../board/tray';
import { CommandToCopy } from './command-to-copy';
import { once } from './press';
import { boardItem, groupTitle, LEAVE_OUT, replacementText, type SetupRow } from './rows';
import { WithCommands } from './with-commands';

/** What the person chose for an app, or how much there is to choose. */
function answerOf({ choice }: SetupRow): string | null {
  if (!choice) return null;
  if (choice.chosen === LEAVE_OUT) return 'You leave it out';
  const picked = choice.options.find((option) => option.id === choice.chosen);
  if (picked) return picked.licence ? 'You accept the licence' : picked.part ? 'You take a part of it' : `${picked.name} instead`;
  return choice.options.length === 1 ? '1 option' : `${choice.options.length} options`;
}

interface RowProps {
  row: SetupRow;
  stop: boolean;
  /** The title of its group says nothing of its state. */
  isMixed?: boolean;
  busy?: boolean;
  onOpen: (key: string) => void;
  onTick?: (row: SetupRow, on: boolean) => void;
}

const Row = memo(function Row({ row, stop, isMixed, busy, onOpen, onTick }: RowProps) {
  const id = useId();
  const item = boardItem(row);
  const answer = answerOf(row) ?? (isMixed || row.group === 'out' ? groupTitle(row.group) : null);
  const about = row.description ?? row.maker;
  // The package stands at the end of the row, where it does not come before what the app is.
  const packages = row.lines.filter(({ label }) => label === 'Package');
  const lines = row.lines.filter((line) => !packages.includes(line));
  const tab = stop ? 0 : -1;
  return (
    <li className="relative flex items-start gap-3 rounded-xl px-2.5 py-2 hover:bg-foreground/[0.05]">
      <span className="flex h-9 w-6 shrink-0 items-center justify-center">
        {row.ticked !== undefined && onTick && (
          <Checkbox
            checked={row.ticked}
            onCheckedChange={(on) => onTick(row, on === true)}
            aria-label={item.tick!.label}
            aria-disabled={busy || undefined}
            aria-describedby={[lines.length > 0 && id, packages.length > 0 && `${id}-package`].filter(Boolean).join(' ') || undefined}
            data-tick={row.key}
            tabIndex={tab}
            className="z-10 h-[18px] w-[18px] aria-disabled:opacity-50 border-muted-foreground data-[state=checked]:border-tone-solid data-[state=checked]:bg-tone-solid data-[state=checked]:text-white"
          />
        )}
      </span>
      <Picture item={item} size={36} />
      <span className="min-w-0 flex-1 pt-px text-[13px] leading-snug">
        {/* eslint-disable-next-line react/forbid-elements -- the name of a row opens its card and covers the row; no primitive has this shape */}
        <button
          type="button"
          data-app={row.key}
          data-look={item.look}
          aria-label={item.spoken}
          aria-haspopup="dialog"
          tabIndex={tab}
          onClick={() => onOpen(row.key)}
          className={cn('block max-w-full break-words rounded text-left text-[15px] font-medium leading-snug before:absolute before:inset-0 before:rounded-xl', FOCUS, item.look === 'out' && 'text-foreground/70')}
        >
          {row.name}
        </button>
        {about && <span className="block break-words text-muted-foreground">{about}</span>}
        {row.replacement && <span className="block [overflow-wrap:anywhere]">{replacementText(row)}</span>}
        {row.less && <span className="block">{row.less.text}</span>}
        {row.word && <span className="block break-words">{row.word}</span>}
        <span id={id} className="block">
          {lines.map((line) => (
            <span key={`${line.label}-${line.text}`} className="block text-muted-foreground [overflow-wrap:anywhere]">
              {line.label}: <span className={cn(line.notable && 'text-status-warning')}>{line.text}</span>
            </span>
          ))}
        </span>
        {row.note && <span className="block whitespace-pre-line break-words text-muted-foreground"><WithCommands text={row.note} /></span>}
        {/* Above the button that covers the row. */}
        {row.command && <CommandToCopy command={row.command} tabIndex={tab} className="relative z-10" />}
      </span>
      {((answer && !row.replacement) || packages.length > 0) && (
        <span className="max-w-[40%] shrink-0 pt-px text-right text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
          {answer && !row.replacement && <span className="block text-foreground/85">{answer}</span>}
          {packages.length > 0 && <span id={`${id}-package`} className="block">{packages.map(({ text }) => <span key={text} className="block"><span className="sr-only">Package: </span>{text}</span>)}</span>}
        </span>
      )}
    </li>
  );
});

export interface SetupListGroup {
  id: string;
  title: string;
  rows: SetupRow[];
  /** Its apps are in several states, so each says its own. */
  isMixed?: boolean;
  all?: { label: string; onPress: () => void };
}

/** Each app on its own row, with every fact beside its tick. Nothing here is cut. */
export function SetupList({ groups, openKey, busy, onOpen, onTick }: { groups: SetupListGroup[]; openKey: string | null; busy?: boolean; onOpen: (key: string) => void; onTick?: (row: SetupRow, on: boolean) => void }) {
  const { height } = useRoom();
  return (
    <AppArea reachable={groups.flatMap((group) => group.rows.map(boardItem))} openKey={openKey} atMost={height - 4}>
      {({ stop }) => (
        <div className="space-y-3 px-2 py-3 lg:px-3.5">
          {groups.map((group) => (
            <section key={group.id} aria-label={group.title}>
              <div className="flex min-h-8 items-center justify-between gap-3 px-2.5">
                <h2 className="text-[15px] font-semibold tabular-nums">{group.title}</h2>
                {group.all && <Button variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={once(group.all.onPress)}>{group.all.label}</Button>}
              </div>
              <ul>{group.rows.map((row) => <Row key={row.key} row={row} isMixed={group.isMixed} stop={row.key === stop} busy={busy} onOpen={onOpen} onTick={onTick} />)}</ul>
            </section>
          ))}
        </div>
      )}
    </AppArea>
  );
}
