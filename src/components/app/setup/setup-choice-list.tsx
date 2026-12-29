import { useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { quotedName } from '@/lib/setup-text';
import { cn } from '@/lib/utils';
import { GoButton, ListHeading, SideButton } from '../board/parts';
import { Picture } from '../board/picture';
import { Column, useRoom } from '../board/room';
import { willTurn } from '../board/seats';
import { askingRows, seatOf, type SetupOption, type SetupRow } from './rows';
import { lossOf, OptionFacts } from './setup-option';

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
  return on ? 0 : row.choice!.options[option].same && !row.choice!.options[option].byName ? 1 : 2;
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
  const loss = lossOf(option) ?? option.doubt;
  return (
    <li className="relative grid min-h-[58px] grid-cols-[22px_minmax(0,1fr)_16px_minmax(0,1.2fr)] items-center gap-x-3 gap-y-1 rounded-xl px-2.5 py-2 hover:bg-foreground/[0.05] lg:grid-cols-[22px_minmax(0,1fr)_16px_minmax(0,1.15fr)_minmax(0,1.35fr)] lg:gap-x-3.5">
      <Checkbox
        checked={on}
        onCheckedChange={(next) => onTick(next === true)}
        aria-label={`Use ${option.name} for ${quotedName(row.name)}`}
        aria-describedby={id}
        // The whole row takes the press.
        className="h-[22px] w-[22px] rounded-full border-2 border-muted-foreground before:absolute before:inset-0 data-[state=checked]:border-tone-solid data-[state=checked]:bg-tone-solid data-[state=checked]:text-white"
      />
      <span className="flex min-w-0 items-center gap-2.5">
        <Picture item={{ name: row.name, icon: row.icon, look: 'plain' }} size={34} />
        <span className="min-w-0 break-words text-[14.5px] font-semibold leading-tight">{row.name}</span>
      </span>
      <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      <span className="flex min-w-0 items-center gap-2.5">
        <span className={cn('transition-opacity motion-reduce:transition-none', !on && 'opacity-60')}><Picture item={{ name: option.name, icon: option.icon, look: 'plain' }} size={34} /></span>
        <span className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">
          <span className="block break-words text-[14.5px] font-semibold leading-tight text-foreground">{option.name}</span>
          <OptionFacts option={option} withLoss={false} withDoubt={loss !== option.doubt} />
          {twice && <span className="block text-foreground/80">Same app twice</span>}
        </span>
      </span>
      <span id={id} className="flex min-w-0 items-center gap-2 text-[13.5px] leading-snug text-foreground/85 max-lg:col-start-4">
        <span className="min-w-0 flex-1 break-words">{loss}</span>
        {onOther && <Button variant="ghost" size="sm" className="relative z-10 h-8 shrink-0 rounded-full text-foreground/75" aria-label={`Other option for ${quotedName(row.name)}`} onClick={onOther}>Other option</Button>}
      </span>
    </li>
  );
}

const apps = (count: number) => (count === 1 ? '1 app' : `${count} apps`);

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
  const isAll = ticked.length === listed.length;
  const seen = new Set<string>();
  const use = (choices: Array<[SetupRow, string | null]>) => {
    // The board turns these, so that a person sees what changed.
    willTurn(choices.filter(([row, id]) => id !== row.choice!.chosen).map(([row]) => seatOf(row)));
    onUse(choices);
  };
  const licenceNote = licences > 0 ? ` ${licences === 1 ? 'An app' : apps(licences)} with a licence ${licences === 1 ? 'is' : 'are'} not in this list. You accept ${licences === 1 ? 'it' : 'each one'} yourself.` : '';

  return (
    <Column top>
      <ListHeading step="choices" title="Endstate would choose these" sub={`Tick the ones you want. Without a tick, nothing is installed for that app.${licenceNote}`}>
        {listed.length > 1 && <SideButton className="h-10 px-5 text-[14.5px] lg:h-10" onClick={() => setPicks(new Map(listed.map(({ row }) => [row.key, { ...pickOf(row), on: !isAll }])))}>{isAll ? 'Tick none' : `Tick all ${listed.length}`}</SideButton>}
        <GoButton className="h-10 px-5 text-[14.5px] lg:h-10" disabled={ticked.length + takenBack.length === 0} onClick={() => use([...ticked.map(({ row, option }): [SetupRow, string] => [row, option.id]), ...takenBack.map(({ row }): [SetupRow, null] => [row, null])])}>
          {ticked.length > 0 ? `Use the ${ticked.length} ticked` : takenBack.length > 0 ? 'Use none of them' : 'Choose one first'}
        </GoButton>
      </ListHeading>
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
    </Column>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const { height } = useRoom();
  return (
    <div data-tray className="mt-3 lg:mt-4">
      <ul aria-label="Replacements" className="overflow-y-auto rounded-[20px] border-2 border-tone/30 bg-tone/[0.045] p-2 lg:rounded-[26px] lg:px-[18px] lg:py-3" style={{ maxHeight: height }}>{children}</ul>
    </div>
  );
}
