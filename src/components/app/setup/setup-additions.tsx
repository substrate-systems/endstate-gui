import { ConfigModuleSelector } from '../overview/components/config-module-selector';
import { additionId, additionName, asksShop, countAdditions, kindsOf, listsOf, nameOrCount, needsLine, placeNote, programOf, stayedOff, type AdditionGroup, type AdditionList, type AdditionsView, type OfferedAddition } from '@/lib/additions';
import { joinPhrases } from '@/lib/settings-kind';
import { plainName } from '@/lib/setup-text';
import type { AdditionRow } from '@/types';
import { CommandToCopy } from './command-to-copy';
import type { SetupPartInfo } from './setup-part';
import { WithCommands } from './with-commands';

const FROM_THEIR_MAKERS = 'They come from their makers, not from Endstate, and can do whatever you can do on this computer. Each comes in its newest version.';
const namesGoOut = (count: number) => (count === 1 ? 'Its name goes to the public shop (npm or PyPI), and it can be a private one.' : 'Their names go to the public shop (npm or PyPI), and one of them can be private.');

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
export const LeftGroups = ({ groups }: { groups: readonly AdditionGroup[] }) => groups.map(({ key, rows, says }) => (
  <section key={key} aria-label={countAdditions(rows)} className="space-y-1.5">
    <h3 className="text-[14px] font-medium">{countAdditions(rows)}</h3>
    <p className="text-[13px] text-muted-foreground"><WithCommands text={says} /></p>
    <AdditionNames rows={rows} />
  </section>
));

interface AdditionsListProps {
  view: AdditionsView;
  busy?: boolean;
  onTick: (ids: string[], ticked: boolean) => void;
}

/** Each list with its ticks. The tools whose names go to a public shop stand together, so that one button takes all of them. */
const tickLists = (offered: readonly OfferedAddition[]): Array<AdditionList<OfferedAddition> & { says?: string }> => [
  ...listsOf(offered.filter((row) => !asksShop(row))),
  ...listsOf(offered.filter(asksShop)).map((list) => ({ ...list, key: `shop-${list.key}`, says: namesGoOut(list.rows.length) })),
];

/** A tick for each that Endstate can install, and below them what it leaves to the person. */
function AdditionsList({ view, busy, onTick }: AdditionsListProps) {
  return (
    <div className="space-y-3">
      {view.offered.length > 0 && <p className="text-[13.5px]">{FROM_THEIR_MAKERS}</p>}
      {tickLists(view.offered).map(({ key, title, rows, says }) => {
        const shown = rows.map((row) => ({ id: row.id, displayName: plainName(row.name), entries: 0, ticked: view.on && row.ticked }));
        return (
          <ConfigModuleSelector
            key={key}
            title={title}
            description={says}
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
      <LeftGroups groups={[...stayedOff(view.needs), ...view.rest]} />
    </div>
  );
}

/** They are programs, and the app cannot tell whose save it is. So this stands where the person decides, and not only in the list. */
const onlyTrusted = (count: number) => `Take ${count === 1 ? 'it' : 'them'} only from a save you trust`;

/** The line of the set-up page. Without anything to install or to leave, there is none. `undo`: what an undo leaves here, when no other line says it. */
export function additionsPart({ view, undo, onSwitch, ...list }: AdditionsListProps & { undo?: string; onSwitch: (on: boolean) => void }): SetupPartInfo | null {
  const { offered, chosen, on, canSwitch, rest, needs } = view;
  const left = rest.flatMap(({ rows }) => rows);
  const isLeft = `${left.length === 1 ? 'is' : 'are'} left for you`;
  const needsApp = needsLine(needs);
  if (offered.length === 0) {
    const [text, note] = [left.length > 0 && `${nameOrCount(left)} ${isLeft}`, needsApp].filter(Boolean) as string[];
    return !text ? null : {
      id: 'additions', label: 'Extensions and tools', text, note,
      details: { title: 'Extensions and tools', isOne: left.length + needs.length === 1, content: <AdditionsList view={view} {...list} /> },
    };
  }
  const open = offered.filter((row) => asksShop(row) && !row.ticked);
  const out = offered.length - chosen.length - open.length;
  const staysOff = `${open.length === 1 ? 'stays' : 'stay'} off until you choose ${open.length === 1 ? 'it' : 'them'}`;
  const more = left.length > 0 && `${left.length} more ${isLeft}`;
  // The switch speaks of what it turns on, and that is never a tool that the person did not take.
  const ticked = offered.filter((row) => row.ticked);
  const named = !canSwitch ? open : ticked.length > 0 ? ticked : offered.filter((row) => !asksShop(row));
  const text = canSwitch ? `Install ${countAdditions(named)}` : `${nameOrCount(open)} ${staysOff}`;
  return {
    id: 'additions', label: canSwitch ? text : 'Extensions and tools', text,
    ...(canSwitch ? { on, onChange: onSwitch } : {}),
    note: [
      onlyTrusted(named.length),
      on && out > 0 && `${out} ${out === 1 ? 'is' : 'are'} left out`,
      canSwitch && open.length > 0 && `${nameOrCount(open)} ${staysOff}`,
      (!on || out === 0) && open.length === 0 && more,
      needsApp,
      undo,
    ].filter(Boolean).join('. '),
    details: { title: 'Extensions and tools', isOne: offered.length + left.length + needs.length === 1, see: `See the ${joinPhrases(kindsOf([...offered, ...left, ...needs]))}`, content: <AdditionsList view={view} {...list} /> },
  };
}
