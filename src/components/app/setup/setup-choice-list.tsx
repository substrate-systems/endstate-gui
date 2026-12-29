import { useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { quotedName } from '@/lib/setup-text';
import { cn } from '@/lib/utils';
import { GoButton, StepButtons, StepHeading } from '../board/parts';
import { Picture } from '../board/picture';
import { Column, useRoom } from '../board/room';
import { willTurn } from '../board/seats';
import { askingRows, seatOf, type SetupOption, type SetupRow } from './rows';
import { OptionFacts } from './setup-option';

interface Pick { option: number; on: boolean }

/** The option that is there first: the choice that stands, else the same app, else the first in the order of the engine. */
function firstPick({ choice }: SetupRow): Pick {
  const options = choice!.options;
  const chosen = options.findIndex(({ id }) => id === choice!.chosen);
  if (chosen >= 0) return { option: chosen, on: true };
  const same = options.findIndex((option) => option.same && !option.licence);
  return { option: Math.max(0, same), on: false };
}

/** First what the person chose, then the apps that are only called something else here. */
const orderOf = (row: SetupRow): number => {
  const { option, on } = firstPick(row);
  return on ? 0 : row.choice!.options[option].same ? 1 : 2;
};

interface ItemProps {
  row: SetupRow;
  option: SetupOption;
  on: boolean;
  /** Another row gets the same new app. */
  twice: boolean;
  onTick: (on: boolean) => void;
  onOther?: () => void;
}

function Item({ row, option, on, twice, onTick, onOther }: ItemProps) {
  const id = useId();
  return (
    <li className="grid grid-cols-[24px_minmax(0,1fr)_16px_minmax(0,1.5fr)] items-center gap-3 border-t border-border px-3 py-2.5 first:border-t-0">
      <Checkbox
        checked={on}
        onCheckedChange={(next) => onTick(next === true)}
        aria-label={`Use ${option.name} for ${quotedName(row.name)}`}
        aria-describedby={id}
        className="h-[18px] w-[18px] border-muted-foreground data-[state=checked]:border-tone-solid data-[state=checked]:bg-tone-solid data-[state=checked]:text-white"
      />
      <span className="flex min-w-0 items-center gap-2.5">
        <Picture item={{ name: row.name, icon: row.icon, look: 'plain' }} size={32} />
        <span className="min-w-0 break-words text-[14px] font-medium leading-tight">{row.name}</span>
      </span>
      <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <span className="flex min-w-0 items-center gap-2.5">
        <Picture item={{ name: option.name, icon: option.icon, look: on ? 'plain' : 'out' }} size={32} />
        <span className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">
          <span className={cn('block break-words text-[14px] font-medium leading-tight', on && 'text-foreground')}>{option.name}</span>
          <span id={id}><OptionFacts option={option} /></span>
          {twice && <span className="block text-foreground/80">Same app twice</span>}
        </span>
        {onOther && <Button variant="ghost" size="sm" className="h-8 shrink-0 text-muted-foreground" aria-label={`Other option for ${quotedName(row.name)}`} onClick={onOther}>Other option</Button>}
      </span>
    </li>
  );
}

/**
 * Every choice on one screen: the app of the save, what comes for it here and what is lost. Only the button takes them,
 * and only those with a tick. Each starts without one, and a licence is not here at all. A choice that
 * was made before and has no tick any more goes back: it has no option, and the app waits again.
 */
export function SetupChoiceList({ rows, onUse }: { rows: SetupRow[]; onUse: (choices: Array<[SetupRow, string | null]>) => void }) {
  const [picks, setPicks] = useState<ReadonlyMap<string, Pick>>(new Map());
  const pickOf = (row: SetupRow) => picks.get(row.key) ?? firstPick(row);
  const set = (row: SetupRow, pick: Pick) => setPicks((now) => new Map(now).set(row.key, pick));

  const licences = askingRows(rows, 'licence').length;
  const listed = askingRows(rows, 'replace')
    .map((row) => ({ row, option: row.choice!.options[pickOf(row).option], on: pickOf(row).on, order: orderOf(row) }))
    .sort((a, b) => a.order - b.order);
  const ticked = listed.filter(({ on }) => on);
  const takenBack = listed.filter(({ row, on }) => !on && row.choice!.options.some(({ id }) => id === row.choice!.chosen));
  const seen = new Set<string>();
  const use = (choices: Array<[SetupRow, string | null]>) => {
    // The board turns these, so that a person sees what changed.
    willTurn(choices.filter(([row, id]) => id !== row.choice!.chosen).map(([row]) => seatOf(row)));
    onUse(choices);
  };

  return (
    <Column>
      <StepHeading step="choices" sub="Tick what you want. Without a tick, nothing is installed for that app.">Your choices</StepHeading>
      <Frame>
        {listed.map(({ row, option, on }) => {
          const twice = seen.has(option.id);
          seen.add(option.id);
          const options = row.choice!.options;
          // A licence is the person's own yes on its own screen, so this list steps over it.
          const others = options.map((_, index) => index).filter((index) => !options[index].licence);
          const next = others[(others.indexOf(pickOf(row).option) + 1) % others.length];
          return <Item key={row.key} row={row} option={option} on={on} twice={twice} onTick={(tick) => set(row, { ...pickOf(row), on: tick })} onOther={others.length > 1 ? () => set(row, { option: next, on: false }) : undefined} />;
        })}
      </Frame>
      {licences > 0 && <p className="mt-2.5 text-center text-[14px] text-muted-foreground">{licences === 1 ? '1 licence is not in this list. You accept it yourself.' : `${licences} licences are not in this list. You accept each one yourself.`}</p>}
      <StepButtons>
        <GoButton disabled={ticked.length + takenBack.length === 0} onClick={() => use([...ticked.map(({ row, option }): [SetupRow, string] => [row, option.id]), ...takenBack.map(({ row }): [SetupRow, null] => [row, null])])}>
          {ticked.length === 1 ? 'Use 1 choice' : ticked.length > 0 ? `Use ${ticked.length} choices` : takenBack.length > 0 ? 'Use none of them' : 'Choose one first'}
        </GoButton>
      </StepButtons>
    </Column>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { height } = useRoom();
  return (
    <div data-tray className="mt-3 lg:mt-5">
      <ul aria-label="Replacements" className="overflow-y-auto rounded-[20px] border-2 border-tone/30 bg-tone/[0.045]" style={{ maxHeight: height }}>{children}</ul>
    </div>
  );
}
