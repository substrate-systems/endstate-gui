/** Settings that are not in after a run, one row for each app, with what the person does next. */
import { asLine } from '@/lib/setup-text';
import { entriesOf } from '@/lib/join-apps';
import type { AppRow } from './app-rows';
import { TRY_AGAIN_ENDS, type StayedOut } from './run-rows';

export interface SettingsRowLeft {
  /** Its settings, as the engine names them. */
  module: string;
  name: string;
  /** The row of its app, when the setup has it. */
  app?: AppRow;
  says: string;
  /** It failed, or the person must change something. What only waits is no warning. */
  warns: boolean;
  /** The button that puts them in. Absent when the same again cannot help. */
  press?: string;
  /** Something to know. The person can do nothing about it here. */
  isFact?: boolean;
}

/** The parts of a sentence that say to run the whole setup again. The button of the row does it for these settings alone. */
const withoutRunAgain = (text: string): string => TRY_AGAIN_ENDS.reduce((rest, end) => rest.replace(end, ''), text).trim();

function rowOf({ waits, isPart, why = '' }: StayedOut): Pick<SettingsRowLeft, 'says' | 'warns' | 'press'> {
  const its = isPart ? 'some of its settings' : 'its settings';
  if (waits === 'start') return { says: `Open it once and close it. Then put ${its} in`, warns: false, press: 'Put settings in' };
  if (waits === 'close') return { says: `It was open, so ${its} did not come back. Close it first`, warns: true, press: 'Try again' };
  const reason = withoutRunAgain(why);
  return { says: asLine([`${its.charAt(0).toUpperCase()}${its.slice(1)} are not in`, reason].filter(Boolean).join('. ')), warns: true, press: reason === why.trim() ? undefined : 'Try again' };
}

/**
 * `own`: a row of its own, because the reason fits in a line and the person can act on it there.
 * `rest`: everything else, for the lines below the apps. What did not come because its app did not install is in
 * neither: the row of that app says it, and brings both.
 */
export function settingsLeft(left: readonly StayedOut[], rows: readonly AppRow[]): { own: SettingsRowLeft[]; rest: StayedOut[] } {
  const own: SettingsRowLeft[] = [];
  const rest: StayedOut[] = [];
  const failed = new Set(rows.filter(({ group }) => group === 'failed' || group === 'noyes').flatMap(({ action }) => entriesOf(action).map(({ id }) => id)));
  for (const some of left) {
    const { names, of = [], says = [], files, misses } = some;
    const isTold = misses === 'install' && of.length === names.length && of.every(({ owners }) => owners.some((id) => failed.has(id)));
    if (isTold) continue;
    // More than one thing to read about an app needs the list.
    const fits = (some.waits || some.failed) && !files && of.length === names.length && says.every((lines) => lines.length <= 1);
    if (!fits) {
      rest.push(some);
      continue;
    }
    names.forEach((name, at) => {
      const app = rows.find(({ action }) => entriesOf(action).some(({ id }) => of[at].owners.includes(id)));
      const why = [some.why, ...(says[at] ?? [])].filter(Boolean).join(' ');
      own.push({ module: of[at].module, name: app?.name ?? name, app, ...rowOf({ ...some, why }) });
    });
  }
  return { own, rest };
}
