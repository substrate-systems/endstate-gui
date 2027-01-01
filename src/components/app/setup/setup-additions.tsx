import { ConfigModuleSelector } from '../overview/components/config-module-selector';
import { additionId, additionName, countAdditions, listsOf, placeNote, programOf, type AdditionGroup, type AdditionsView } from '@/lib/additions';
import { plainName } from '@/lib/setup-text';
import type { AdditionRow } from '@/types';
import { CommandToCopy } from './command-to-copy';
import type { SetupPartInfo } from './setup-part';
import { WithCommands } from './with-commands';

const FROM_THEIR_MAKERS = 'They come from their makers, not from Endstate, and can do whatever you can do on this computer. Each comes in its newest version.';
const ASKED_SHOPS = 'To find out what it can install, Endstate asked the public shops of npm and Python for some of these names.';

/** The names of some extensions and tools, each with the line for a terminal that the engine gives. */
export function AdditionNames({ rows }: { rows: readonly AdditionRow[] }) {
  return (
    <ul className="space-y-2 text-[13.5px]">
      {rows.map((row) => {
        const place = placeNote(row);
        return (
          <li key={additionId(row)} className="[overflow-wrap:anywhere]">
            {additionName(row)} <span className="text-muted-foreground">{programOf(row)}</span>
            {place && <span className="block text-[13px] text-muted-foreground">{place}</span>}
            {row.command && <CommandToCopy command={row.command} />}
          </li>
        );
      })}
    </ul>
  );
}

/** The names behind each reason. */
const LeftGroups = ({ groups }: { groups: readonly AdditionGroup[] }) => groups.map(({ key, rows, says }) => (
  <section key={key} aria-label={countAdditions(rows)} className="space-y-1.5">
    <h3 className="text-[14px] font-medium">{countAdditions(rows)}</h3>
    <p className="text-[13px] text-muted-foreground"><WithCommands text={says} /></p>
    <AdditionNames rows={rows} />
  </section>
));

interface AdditionsListProps {
  view: AdditionsView;
  asksShops?: boolean;
  busy?: boolean;
  onTick: (ids: string[], ticked: boolean) => void;
}

/** A tick for each that Endstate can install, and below them what it leaves to the person. */
function AdditionsList({ view, asksShops, busy, onTick }: AdditionsListProps) {
  return (
    <div className="space-y-3">
      {view.offered.length > 0 && <p className="text-[13.5px]">{FROM_THEIR_MAKERS}</p>}
      {listsOf(view.offered).map(({ key, title, rows }) => {
        const shown = rows.map((row) => ({ id: row.id, displayName: plainName(row.name), entries: 0, ticked: view.on && row.ticked }));
        return (
          <ConfigModuleSelector
            key={key}
            title={title}
            rows={shown}
            testId={`additions-${key}`}
            onChange={(ids) => {
              if (busy) return;
              const added = ids.filter((id) => !shown.some((row) => row.id === id && row.ticked));
              if (added.length > 0) onTick(added, true);
              else onTick(shown.filter(({ id, ticked }) => ticked && !ids.includes(id)).map(({ id }) => id), false);
            }}
          />
        );
      })}
      {view.present.length > 0 && <p className="text-[13px] text-muted-foreground">{`${countAdditions(view.present)} ${view.present.length === 1 ? 'is' : 'are'} here already.`}</p>}
      <LeftGroups groups={view.rest} />
      {asksShops && <p className="text-[13px] text-muted-foreground">{ASKED_SHOPS}</p>}
    </div>
  );
}

/** "extensions and tools", or the one word when there is only one kind. */
const wordFor = (rows: Parameters<typeof countAdditions>[0]): string => countAdditions([...rows, ...rows]).replace(/^\d+ /, '');

/** The line of the set-up page. Without anything to install or to leave, there is none. */
export function additionsPart({ view, onSwitch, ...list }: AdditionsListProps & { onSwitch: (on: boolean) => void }): SetupPartInfo | null {
  const { offered, chosen, on, rest } = view;
  const left = rest.flatMap(({ rows }) => rows);
  const isLeft = `${left.length === 1 ? 'is' : 'are'} left for you`;
  if (offered.length === 0) {
    return left.length === 0 ? null : {
      id: 'additions', label: 'Extensions and tools', text: `${countAdditions(left)} ${isLeft}`,
      details: { title: 'Extensions and tools', content: <AdditionsList view={view} {...list} /> },
    };
  }
  const text = `Install ${countAdditions(on ? chosen : offered)}`;
  const out = offered.length - chosen.length;
  return {
    id: 'additions', label: text, text, on, onChange: onSwitch,
    note: on && out > 0 ? `${out} ${out === 1 ? 'is' : 'are'} left out` : left.length > 0 ? `${left.length} more ${isLeft}` : undefined,
    details: { title: 'Extensions and tools', see: `See the ${wordFor([...offered, ...left])}`, content: <AdditionsList view={view} {...list} /> },
  };
}
