import type { ApplyAction, CommandWarning } from '@/types';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { isCountedHere, warningWords } from '@/lib/engine-warnings';
import { moduleNamesFromActions, nameModulesInText, namesModule } from '@/lib/module-names';
import { joinPhrases, qualifiedModuleId } from '@/lib/settings-kind';
import { asLine, countsIn, oneLine, quotedName, withoutCommands } from '@/lib/setup-text';

interface CommandWarningListProps {
  warnings?: readonly CommandWarning[];
  /** The run's actions: a module id in a message shows as the app's name when an action names it. */
  actions?: readonly ApplyAction[];
  /** The names of the settings in the file, by module key, for the modules that no action names. */
  moduleNames?: Readonly<Record<string, string>>;
}

/**
 * A warning's technical fields, each on one line and otherwise as sent, behind the Details disclosure
 * (shown only when the "show details" setting is on). Absent fields are left out, and so are the
 * sentences of the engine that name a command.
 */
export function CommandWarningDetails({ warning, shown, className = 'mt-1' }: { warning: CommandWarning; /** The line above, when it is not the sentence of the engine. */ shown?: string; className?: string }) {
  const said = withoutCommands(warning.message) || oneLine(warning.message);
  const fields = [
    ['Endstate', shown === undefined || shown.startsWith(asLine(said)) || (isCountedHere(warning) && countsIn(said).length > 0) ? '' : said],
    ['Code', warning.code],
    ['Driver', warning.driver],
    ['Source', warning.source],
    ['Ref', warning.ref],
    ['Module', warning.moduleId],
  ].filter((field): field is [string, string] => !!field[1]);

  return (
    <DetailsDisclosure className={className}>
      <p className="text-xs text-muted-foreground">
        {fields.map(([label, value], index) => (
          <span key={label}>
            {index > 0 && <span aria-hidden="true"> · </span>}
            <span>{label}: {oneLine(value)}</span>
          </span>
        ))}
      </p>
    </DetailsDisclosure>
  );
}

/** What each warning says to a person, with the names of the settings instead of their ids, and with the stops of every other line. */
export function warningTexts({ warnings = [], actions, moduleNames = {} }: CommandWarningListProps): string[] {
  const names = new Map([
    ...Object.entries(moduleNames).map(([key, name]) => [qualifiedModuleId(key), name] as const),
    ...moduleNamesFromActions(actions),
  ]);
  const nameOf = ({ code, moduleId, ref, driver, message }: CommandWarning): string | undefined => {
    if (code === 'possible_duplicate') return quotedName(actions?.find((action) => !!ref && action.ref === ref && (!driver || action.driver === driver))?.name) || undefined;
    // Engines up to now name the modules of this one in no field.
    const ids = moduleId ? [qualifiedModuleId(moduleId)] : code === 'config_not_carried' ? [...names.keys()].filter((id) => namesModule(message, id)) : [];
    return joinPhrases(ids.map((id) => quotedName(names.get(id))).filter(Boolean)) || undefined;
  };
  return warnings.map((warning) => asLine(warningWords({ ...warning, message: nameModulesInText(warning.message, names) }, () => nameOf(warning))));
}

/**
 * Engine warnings, in the words of `lib/engine-warnings`. The sentence of the engine, where the line has other words, and
 * the code, driver, source, package reference and module are technical detail and appear only behind the Details disclosure.
 * Text uses theme tokens: the app's default theme is dark without a `dark`
 * class, so `dark:` variants never apply and amber-950 text was unreadable.
 */
export function CommandWarningList({ warnings, actions, moduleNames }: CommandWarningListProps) {
  if (!warnings?.length) return null;
  const texts = warningTexts({ warnings, actions, moduleNames });

  return (
    <section
      aria-label="Command warnings"
      className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3"
    >
      <ul className="space-y-2">
        {warnings.map((warning, index) => (
          <li key={`${warning.code}-${index}`} className="text-sm text-foreground">
            <p>{texts[index]}</p>
            <CommandWarningDetails warning={warning} shown={texts[index]} />
          </li>
        ))}
      </ul>
    </section>
  );
}
