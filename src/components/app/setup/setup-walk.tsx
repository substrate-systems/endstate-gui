import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { quotedName } from '@/lib/setup-text';
import { cn } from '@/lib/utils';
import { GoButton, SideButton, StepButtons, StepHeading } from '../board/parts';
import { Picture } from '../board/picture';
import { Column, useRoom } from '../board/room';
import { once } from './press';
import { isOpen, LEAVE_OUT, type SetupOption, type SetupRow } from './rows';
import { noteOf, OptionFacts, optionTitle } from './setup-option';

const headingFor = (row: SetupRow, options: SetupOption[]): string => {
  if (options.every((option) => option.licence)) return `Accept the licence of ${quotedName(row.name)}?`;
  if (options.length === 1 && options[0].part) return `Install part of ${quotedName(row.name)}?`;
  if (options.every((option) => option.same)) return `Install ${quotedName(row.name)}?`;
  return `What replaces ${quotedName(row.name)}?`;
};

/** The apps of the walk, so that a person sees where they are. The words "3 of 27" say the same. */
function Strip({ rows, at }: { rows: SetupRow[]; at: number }) {
  const { small } = useRoom();
  const most = small ? 21 : 27;
  const from = Math.max(0, Math.min(at - Math.floor(most / 2), rows.length - most));
  return (
    <div aria-hidden="true" className="flex justify-center gap-2">
      {rows.slice(from, from + most).map((row, index) => (
        <span key={row.key} className={cn('transition-opacity motion-reduce:transition-none', from + index !== at && (isOpen(row) ? 'opacity-30' : 'opacity-70'))}>
          <Picture item={{ name: row.name, icon: row.icon, look: 'plain' }} size={small ? 18 : 24} />
        </span>
      ))}
    </div>
  );
}

function Subject({ row }: { row: SetupRow }) {
  const { small } = useRoom();
  return <div className="mb-2.5 mt-3 flex justify-center lg:mb-5 lg:mt-5"><Picture item={{ name: row.name, icon: row.icon, look: 'plain' }} size={small ? 56 : 72} /></div>;
}

function OptionCards({ row, options, marked, onMark }: { row: SetupRow; options: SetupOption[]; marked: string | null; onMark: (id: string) => void }) {
  const { small } = useRoom();
  return (
    <RadioGroup aria-label={`Options for ${quotedName(row.name)}`} value={marked === null ? undefined : `=${marked}`} onValueChange={(value) => onMark(value.slice(1))} className="flex flex-wrap items-stretch justify-center gap-3">
      {options.map((option, index) => (
        <label
          key={option.id}
          className={cn(
            'relative flex w-[232px] cursor-pointer flex-col items-center rounded-[20px] border-2 border-border px-4 pb-3 pt-4 text-center lg:pb-4 lg:pt-5 transition-colors hover:bg-foreground/[0.05] motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-foreground has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background',
            marked === option.id && 'border-tone bg-tone/10',
          )}
        >
          <RadioGroupItem value={`=${option.id}`} aria-labelledby={`option-${index}`} aria-describedby={`option-${index}-more`} className="absolute right-3.5 top-3.5 h-[18px] w-[18px] border-muted-foreground text-tone focus-visible:ring-0 focus-visible:ring-offset-0 data-[state=checked]:border-tone" />
          <Picture item={{ name: option.name, icon: option.icon, look: 'plain' }} size={small ? 40 : 52} />
          <span id={`option-${index}`} className="mt-2.5 w-full break-words text-[16px] lg:mt-3.5 font-semibold leading-tight">{option.name}</span>
          <span id={`option-${index}-more`} className="mt-1.5 block w-full space-y-1 text-[13px] leading-snug text-foreground/75"><OptionFacts option={option} /></span>
        </label>
      ))}
    </RadioGroup>
  );
}

interface SetupWalkProps {
  /** The apps with a question, in an order that stays the same. */
  rows: SetupRow[];
  onChoose: (row: SetupRow, id: string) => void;
  /** After the last app. What the person chose stands. */
  onDone: () => void;
}

/** The choices one app at a time. Leaving keeps every choice, and it starts at the first app without one. */
export function SetupWalk({ rows, onChoose, onDone }: SetupWalkProps) {
  const [at, setAt] = useState(() => Math.max(0, rows.findIndex(isOpen)));
  const [mark, setMark] = useState<{ key: string; id: string } | null>(null);
  const row = rows[Math.min(at, rows.length - 1)];
  if (!row?.choice) return null;

  const { options, chosen, title } = row.choice;
  const marked = mark?.key === row.key ? mark.id : chosen === LEAVE_OUT ? null : chosen;
  const option = options.find(({ id }) => id === marked);
  const next = () => (at + 1 < rows.length ? setAt(at + 1) : onDone());
  const choose = (id: string) => once(() => { onChoose(row, id); next(); });

  return (
    // A new page for each app. The focus goes to its question, so that a second press of Enter chooses nothing.
    <Column key={row.key}>
      <Strip rows={rows} at={at} />
      <p className="mt-2 text-center text-[14px] tabular-nums text-muted-foreground lg:mt-4">{at + 1} of {rows.length}</p>
      <Subject row={row} />
      <StepHeading step={row.key} sub={title}>{headingFor(row, options)}</StepHeading>
      <div className="mt-3.5 lg:mt-7"><OptionCards row={row} options={options} marked={marked} onMark={(id) => setMark({ key: row.key, id })} /></div>
      {noteOf(option) && <p className="mx-auto mt-3 max-w-[560px] whitespace-pre-line break-words text-center text-[13px] text-muted-foreground">{noteOf(option)}</p>}
      <StepButtons>
        {at > 0 && <Button variant="ghost" onClick={() => setAt(at - 1)} className="rounded-full text-muted-foreground">Previous</Button>}
        <SideButton onClick={choose(LEAVE_OUT)}>Leave it out</SideButton>
        <GoButton disabled={!option} onClick={option && choose(option.id)}>
          {/* The marked option above has the whole name. */}
          <span className="max-w-[340px] truncate">{!option ? 'Choose one first' : option.licence ? optionTitle(option) : `Use ${option.name}`}</span>
        </GoButton>
        <Button variant="ghost" onClick={once(next)} className="rounded-full text-muted-foreground">Decide later</Button>
      </StepButtons>
    </Column>
  );
}
