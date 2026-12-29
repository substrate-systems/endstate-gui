import { memo, useId, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { quotedName } from '@/lib/setup-text';
import { Picture } from '../board/picture';
import { useRoom } from '../board/room';
import { AppArea, FOCUS } from '../board/tray';
import { CommandToCopy } from './command-to-copy';
import { once } from './press';
import { answerOf, boardItem, isOpen, LEAVE_OUT, replacementText, type SetupRow } from './rows';
import { WithCommands } from './with-commands';

/** What a person can do in the list. Without one of these the list has no button for it. */
export interface RowActions {
  onTick?: (row: SetupRow, on: boolean) => void;
  onChoose?: (row: SetupRow, id: string) => void;
  onOpenLink?: (link: string) => void;
  onCheckAgain?: (row: SetupRow) => void;
}

interface RowProps extends RowActions {
  row: SetupRow;
  stop: boolean;
  busy?: boolean;
  onOpen: (key: string) => void;
}

const RowButton = ({ first, ...props }: { first?: boolean; children: ReactNode; label: string; tab: number; busy?: boolean; onClick: () => void }) => (
  <Button
    variant="secondary" size="sm" tabIndex={props.tab} aria-label={props.label} aria-disabled={props.busy || undefined} onClick={once(() => { if (!props.busy) props.onClick(); })}
    // Above the button that covers the row.
    className={cn('relative z-10 h-[38px] shrink-0 rounded-full border px-4 text-[14px] font-semibold aria-disabled:opacity-50', first ? 'border-tone/60 bg-tone/[0.16] hover:bg-tone/30' : 'border-foreground/15')}
  >
    <span className="max-w-[200px] truncate">{props.children}</span>
  </Button>
);

const Row = memo(function Row({ row, stop, busy, onOpen, onTick, onChoose, onOpenLink, onCheckAgain }: RowProps) {
  const id = useId();
  const item = boardItem(row);
  const answer = answerOf(row);
  const about = row.description ?? row.maker;
  const packages = row.lines.filter(({ label }) => label === 'Package');
  const lines = row.lines.filter((line) => !packages.includes(line));
  const tab = stop ? 0 : -1;
  const name = quotedName(row.name);
  const [option, ...others] = row.choice?.options ?? [];
  const asks = !!onChoose && !!option && isOpen(row);
  return (
    <li className="relative flex items-center gap-3 border-t border-border px-2 py-2.5 first:border-t-0 hover:bg-foreground/[0.04]">
      {row.ticked !== undefined && onTick && (
        <Checkbox
          checked={row.ticked}
          onCheckedChange={(on) => onTick(row, on === true)}
          aria-label={item.tick!.label}
          aria-disabled={busy || undefined}
          aria-describedby={[lines.length > 0 && id, packages.length > 0 && `${id}-package`].filter(Boolean).join(' ') || undefined}
          data-tick={row.key}
          tabIndex={tab}
          className="z-10 h-[22px] w-[22px] shrink-0 rounded-full border-2 aria-disabled:opacity-50 border-muted-foreground data-[state=checked]:border-tone-solid data-[state=checked]:bg-tone-solid data-[state=checked]:text-white"
        />
      )}
      {/* The title of the list says what is the matter with all of them, so each keeps its colours. */}
      <Picture item={item.look === 'out' ? { ...item, look: 'plain' } : item} size={40} />
      <span className="min-w-0 flex-1 text-[13.5px] leading-snug">
        {/* eslint-disable-next-line react/forbid-elements -- the name of a row opens its card and covers the row; no primitive has this shape */}
        <button
          type="button"
          data-app={row.key}
          data-look={item.look}
          aria-label={item.spoken}
          aria-haspopup="dialog"
          tabIndex={tab}
          onClick={() => onOpen(row.key)}
          className={cn('block max-w-full break-words rounded text-left text-[15px] font-semibold leading-snug before:absolute before:inset-0', FOCUS)}
        >
          {row.name}
        </button>
        {row.note ? <span className="block whitespace-pre-line break-words text-muted-foreground"><WithCommands text={row.note} /></span>
          : about && <span className="block break-words text-muted-foreground">{about}</span>}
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
        {row.command && <CommandToCopy command={row.command} tabIndex={tab} className="relative z-10" />}
      </span>
      {((answer && !row.replacement && !asks) || packages.length > 0) && (
        <span className="max-w-[34%] shrink-0 text-right text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
          {answer && !row.replacement && !asks && <span className="block text-foreground/85">{answer}</span>}
          {packages.length > 0 && <span id={`${id}-package`} className="block">{packages.map(({ text }) => <span key={text} className="block"><span className="sr-only">Package: </span>{text}</span>)}</span>}
        </span>
      )}
      {asks && (others.length > 0
        ? <RowButton tab={tab} busy={busy} label={`See all options for ${name}`} onClick={() => onOpen(row.key)}>See all</RowButton>
        : <RowButton tab={tab} busy={busy} label={`Don’t install ${name}`} onClick={() => onChoose(row, LEAVE_OUT)}>Don’t install</RowButton>)}
      {asks && <RowButton first tab={tab} busy={busy} label={option.licence ? `Accept the licence of ${name}` : `Use ${option.name} for ${name}`} onClick={() => onChoose(row, option.id)}>{option.licence ? 'Accept' : `Use ${option.name}`}</RowButton>}
      {!asks && row.link && onOpenLink && <RowButton first tab={tab} label={`Open the website of ${name}`} onClick={() => onOpenLink(row.link!)}>Open its website</RowButton>}
      {(row.group === 'unchecked' || row.checksAgain) && onCheckAgain && <RowButton tab={tab} busy={busy} label={`Check ${name} again`} onClick={() => onCheckAgain(row)}>Check again</RowButton>}
    </li>
  );
});

export interface SetupListGroup {
  id: string;
  title: string;
  rows: SetupRow[];
}

/** Each app on its own row, with every fact and what a person can do about it. Nothing here is cut. */
export function SetupList({ groups, openKey, busy, onOpen, ...actions }: RowActions & { groups: SetupListGroup[]; openKey: string | null; busy?: boolean; onOpen: (key: string) => void }) {
  const { height } = useRoom();
  return (
    <AppArea reachable={groups.flatMap((group) => group.rows.map(boardItem))} openKey={openKey} atMost={height - 4}>
      {({ stop }) => (
        <div className="space-y-3 px-3 py-3 lg:px-[18px]">
          {groups.map((group) => (
            <section key={group.id} aria-label={group.title || 'Apps'}>
              {group.title && <h2 className="flex min-h-9 items-end px-2 pb-1 text-[14px] font-semibold">{group.title}</h2>}
              <ul>{group.rows.map((row) => <Row key={row.key} row={row} stop={row.key === stop} busy={busy} onOpen={onOpen} {...actions} />)}</ul>
            </section>
          ))}
        </div>
      )}
    </AppArea>
  );
}
