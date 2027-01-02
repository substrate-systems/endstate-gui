/**
 * ConfigModuleSelector - Per-module checkboxes for selecting which settings to restore
 */

import { useId, type ReactNode } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import type { SettingsRow } from '@/lib/setup-settings';

type SelectorRow = Pick<SettingsRow, 'id' | 'displayName' | 'entries' | 'ticked' | 'why'> & { note?: string };

interface ConfigModuleSelectorProps<Row extends SelectorRow> {
  /** A row with a `why` has no box, and says it instead. */
  rows: readonly Row[];
  /** What a person chooses about a row beside its box. */
  below?: (row: Row) => ReactNode;
  /** Gets the ids of these rows that are ticked after the change. */
  onChange: (tickedIds: string[]) => void;
  title?: string;
  /** Muted line under the title. */
  description?: string;
  /** What one of a module's entries is, for its count. */
  entryNoun?: { singular: string; plural: string };
  testId?: string;
}

export function ConfigModuleSelector<Row extends SelectorRow>({
  rows,
  below,
  onChange,
  title = 'Settings to restore:',
  description,
  entryNoun = { singular: 'file', plural: 'files' },
  testId = 'config-module-selector',
}: ConfigModuleSelectorProps<Row>) {
  const id = useId();
  if (rows.length === 0) return null;

  const boxes = rows.filter(({ why }) => !why);
  const tickedIds = boxes.filter(({ ticked }) => ticked).map((row) => row.id);
  const allTicked = tickedIds.length === boxes.length;

  return (
    <div
      role="group"
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-says` : undefined}
      className="space-y-2 rounded-2xl border border-border p-4"
      data-testid={testId}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 pt-1.5">
          <p id={`${id}-title`} className="text-[14px] font-medium">
            {title}
          </p>
          {description && (
            <p id={`${id}-says`} className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>
          )}
        </div>
        {boxes.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="-mr-2 h-8 shrink-0 text-muted-foreground"
            onClick={() => onChange(allTicked ? [] : boxes.map((row) => row.id))}
            data-testid="config-module-toggle-all"
            // Two selectors can show at once; the name says which one it acts on.
            id={`${id}-toggle`}
            aria-labelledby={`${id}-toggle ${id}-title`}
          >
            {allTicked ? 'Leave all out' : 'Tick all'}
          </Button>
        )}
      </div>

      <div className="space-y-2">
        {rows.map((row) => {
          const boxId = `config-module-${row.id}`;
          const text = (
            <>
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {row.displayName}
                {(row.why ?? row.note) && <span className="block text-[13px] text-muted-foreground">{row.why ?? row.note}</span>}
              </span>
              {row.entries > 0 && (
                <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums">
                  {row.entries} {row.entries === 1 ? entryNoun.singular : entryNoun.plural}
                </span>
              )}
            </>
          );
          return (
            <div key={row.id}>
              <div className="flex items-baseline gap-2">
                <span className="w-[18px] shrink-0 self-start pt-0.5">
                  {!row.why && (
                    <Checkbox
                      id={boxId}
                      checked={row.ticked}
                      className="h-[18px] w-[18px] border-muted-foreground data-[state=checked]:border-tone-solid data-[state=checked]:bg-tone-solid data-[state=checked]:text-white"
                      onCheckedChange={() => onChange(row.ticked ? tickedIds.filter((other) => other !== row.id) : [...tickedIds, row.id])}
                    />
                  )}
                </span>
                {row.why ? <p className="flex min-w-0 flex-1 items-baseline justify-between gap-2 text-[14px]">{text}</p> : (
                  <label htmlFor={boxId} className="flex min-w-0 flex-1 cursor-pointer items-baseline justify-between gap-2 text-[14px]">{text}</label>
                )}
              </div>
              {below?.(row)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
