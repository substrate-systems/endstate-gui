import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Button } from '@/components/ui/button';
import { fly, MS, slideFrom, type Box } from '@/lib/motion';
import { quotedName } from '@/lib/setup-text';
import { cn } from '@/lib/utils';
import { GoButton, LowButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Picture } from '../board/picture';
import { Column, useRoom } from '../board/room';
import { leaveSeats, leftSeats } from '../board/seats';
import { Slide } from '../board/slide';
import { FOCUS } from '../board/tray';
import { once } from './press';
import { isOpen, LEAVE_OUT, seatOf, type SetupOption, type SetupRow } from './rows';
import { doubtOf, noteOf, OptionFacts } from './setup-option';

const headingFor = (row: SetupRow, options: SetupOption[]): string => {
  if (options.length === 1 && options[0].byName) return `Is this the ${row.name} that you had?`;
  if (options.length === 1 && options[0].part) return `Install part of ${row.name}?`;
  if (options.every((option) => option.licence || option.same)) return `Install ${row.name}?`;
  if (options.length === 1) return `Use ${options[0].name} instead of ${row.name}?`;
  return `What should replace ${row.name}?`;
};

/** The apps of the walk, so that a person sees where they are. The words "3 of 27" say the same. */
function Strip({ rows, at }: { rows: SetupRow[]; at: number }) {
  const { small } = useRoom();
  const most = small ? 21 : 27;
  const from = Math.max(0, Math.min(at - Math.floor(most / 2), rows.length - most));
  const were = useRef(new Map(rows.map(({ key, choice }) => [key, choice?.chosen]))).current;
  return (
    <div aria-hidden="true" className="flex h-8 items-center justify-center gap-1.5 lg:h-10">
      {rows.slice(from, from + most).map((row, index) => {
        const chosen = row.choice?.chosen;
        const { name, icon } = row.choice?.options.find(({ id }) => id === chosen) ?? row;
        return (
          <span key={row.key} data-strip={row.key} data-seat={seatOf(row)} className={cn('transition-[opacity,transform,margin] duration-state ease-soft motion-reduce:transition-none', from + index === at ? 'mx-[5px] scale-150' : isOpen(row) ? 'opacity-[.28]' : 'opacity-70')}>
            {/* What a person has just chosen comes when its picture has flown here. */}
            <span key={chosen ?? ''} className={cn('block', chosen !== were.get(row.key) && 'animate-mark motion-reduce:animate-none')} style={{ '--late': `${MS.fly - 40}ms` } as CSSProperties}>
              <Picture item={{ name, icon, look: 'plain' }} size={small ? 17 : 21} />
            </span>
          </span>
        );
      })}
    </div>
  );
}

function Subject({ row }: { row: SetupRow }) {
  const { small } = useRoom();
  const picture = useRef<HTMLSpanElement>(null);
  const seat = seatOf(row);
  // From the board it comes out of its tile. It does not do so from the card before it, which leaves to the side.
  useLayoutEffect(() => {
    const from = leftSeats()?.seats.get(seat);
    if (from && picture.current) slideFrom(picture.current, from, { ms: MS.seat });
  }, [seat]);
  return <div className="mb-2.5 mt-2.5 flex justify-center lg:mb-3.5 lg:mt-4"><span ref={picture} data-subject className="relative z-10 block"><Picture item={{ name: row.name, icon: row.icon, look: 'plain' }} size={small ? 50 : 76} /></span></div>;
}

/** The options. A press on one takes it, and the next app comes. */
function OptionCards({ row, options, chosen, onChoose }: { row: SetupRow; options: SetupOption[]; chosen: string | null; onChoose: (id: string) => (event: MouseEvent) => void }) {
  const { small } = useRoom();
  return (
    <div role="group" aria-label={`Options for ${quotedName(row.name)}`} className="flex flex-wrap items-stretch justify-center gap-3">
      {options.map((option, index) => (
        // eslint-disable-next-line react/forbid-elements -- a card with a picture and its facts that is one button; no primitive has this shape
        <button
          key={option.id}
          type="button"
          data-option={option.id}
          aria-labelledby={`option-${index}`}
          aria-describedby={`option-${index}-more`}
          aria-pressed={chosen === option.id}
          onClick={onChoose(option.id)}
          className={cn(
            'flex w-[236px] flex-col items-center rounded-[22px] border-2 border-foreground/15 bg-card px-[18px] pb-4 pt-3 text-center transition-colors hover:border-tone/60 hover:bg-tone/10 motion-reduce:transition-none lg:min-h-[214px] lg:pb-[18px]',
            FOCUS, chosen === option.id && 'border-tone bg-tone/10',
          )}
        >
          <span className="mb-1 h-5 text-[13px] font-semibold text-tone">{index === 0 && !option.licence && !option.administrator ? 'Suggested' : ''}</span>
          <span data-option-picture><Picture item={{ name: option.name, icon: option.icon, look: 'plain' }} size={small ? 48 : 64} /></span>
          <span id={`option-${index}`} className="mt-2.5 w-full break-words text-[17px] font-semibold leading-tight lg:mt-3.5">{option.name}</span>
          <span id={`option-${index}-more`} className="mt-1.5 block w-full space-y-1.5 text-[14px] leading-snug text-muted-foreground"><OptionFacts option={option} withDoubt={options.length > 1} /></span>
        </button>
      ))}
    </div>
  );
}

interface SetupWalkProps {
  /** The apps with a question, in an order that stays the same. */
  rows: SetupRow[];
  system: string;
  onChoose: (row: SetupRow, id: string) => void;
  /** After the last app, or before it. What the person chose stands. */
  onDone: () => void;
  /** To the list of all suggestions. */
  onChoices?: () => void;
}

/** The choices one app at a time. Leaving keeps every choice, and it starts at the first app without one. */
export function SetupWalk({ rows, system, onChoose, onDone, onChoices }: SetupWalkProps) {
  const [at, setAt] = useState(() => Math.max(0, rows.findIndex(isOpen)));
  const [way, setWay] = useState<1 | -1>(1);
  const card = useRef<HTMLDivElement>(null);
  const last = useRef<{ seat: string; from: Box } | null>(null);
  // The board takes the apps from the row at the top.
  useLayoutEffect(() => () => {
    const seats = new Map(Array.from(document.querySelectorAll<HTMLElement>('[data-strip]')).map((picture): [string, Box] => [picture.dataset.seat!, picture.getBoundingClientRect()]));
    if (last.current) seats.set(last.current.seat, last.current.from);
    if (seats.size > 0) leaveSeats(seats);
  }, []);
  const row = rows[Math.min(at, rows.length - 1)];
  if (!row?.choice) return null;

  const { options, chosen, title } = row.choice;
  const [only] = options;
  const isSingle = options.length === 1;
  const open = rows.filter(isOpen).length;
  const isLicence = options.every(({ licence }) => licence);
  const go = (to: number, by: 1 | -1) => { setWay(by); setAt(to); };
  const next = () => (at + 1 < rows.length ? go(at + 1, 1) : onDone());
  const choose = (id: string) => once(() => {
    // Its picture flies up to its place in the row above. After the last one the board comes, and has it from here.
    const picture = card.current?.querySelector(id === LEAVE_OUT ? '[data-subject]' : `[data-option="${CSS.escape(id)}"] [data-option-picture]`);
    if (picture && at + 1 < rows.length) fly(picture, () => document.querySelector<HTMLElement>(`[data-strip="${CSS.escape(row.key)}"]`));
    else if (picture) last.current = { seat: seatOf(row), from: picture.getBoundingClientRect() };
    onChoose(row, id);
    next();
  });

  return (
    <Column>
      <Strip rows={rows} at={at} />
      <p className="mt-1.5 text-center text-[13.5px] tabular-nums text-muted-foreground lg:mt-2">{at + 1} of {rows.length}</p>
      {/* A new card for each app. The focus goes to its question, so that a second press of Enter chooses nothing. */}
      <Slide id={row.key} way={way}>
        <div ref={card}>
          <Subject row={row} />
          <StepHeading question step={row.key} sub={isLicence ? `It runs on ${system}` : isSingle && only.byName ? undefined : title}>{headingFor(row, options)}</StepHeading>
          <div className="mt-3.5 lg:mt-7"><OptionCards row={row} options={options} chosen={chosen} onChoose={choose} /></div>
          {isSingle && (doubtOf(options) ?? noteOf(only)) && <p className="mx-auto mt-3 max-w-[560px] whitespace-pre-line break-words text-center text-[13px] text-muted-foreground">{doubtOf(options) ?? noteOf(only)}</p>}
          <StepButtons className="lg:mt-7 lg:[&>[data-row]]:gap-x-[22px]" low={!isLicence && open > 1 && onChoices && <LowButton onClick={onChoices}>Let Endstate choose the last {open}</LowButton>}>
            <Button variant="ghost" onClick={once(() => (at > 0 ? go(at - 1, -1) : onDone()))} className="rounded-full text-[15px] font-medium text-foreground/85">{at > 0 ? 'Previous' : 'Overview'}</Button>
            <SideButton onClick={choose(LEAVE_OUT)}>Don’t install</SideButton>
            {isSingle && (
              <GoButton onClick={choose(only.id)}>
                {/* The card above has the whole name. */}
                <span className="max-w-[340px] truncate">{only.licence ? 'Accept and install' : `Use ${only.name}`}</span>
              </GoButton>
            )}
          </StepButtons>
        </div>
      </Slide>
    </Column>
  );
}
