import type { ApplyAction, CommandWarning } from '@/types';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { moduleNamesFromActions, nameModulesInText } from '@/lib/module-names';
import { qualifiedModuleId } from '@/lib/settings-kind';
import { oneLine } from '@/lib/setup-text';

interface CommandWarningListProps {
  warnings?: readonly CommandWarning[];
  /** The run's actions: a module id in a message shows as the app's name when an action names it. */
  actions?: readonly ApplyAction[];
  /** The names of the settings in the file, by module key, for the modules that no action names. */
  moduleNames?: Readonly<Record<string, string>>;
}

/**
 * A warning's technical fields, each on one line and otherwise as sent, behind the Details disclosure
 * (shown only when the "show details" setting is on). Absent fields are left out.
 */
export function CommandWarningDetails({ warning, className = 'mt-1' }: { warning: CommandWarning; className?: string }) {
  const fields = [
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

/**
 * Engine warnings. The engine message is the visible line, word for word except that a module
 * id with a known name shows as that name; the code, driver, source, package
 * reference and module are technical detail and appear only behind the Details disclosure.
 * Text uses theme tokens: the app's default theme is dark without a `dark`
 * class, so `dark:` variants never apply and amber-950 text was unreadable.
 */
export function CommandWarningList({ warnings, actions, moduleNames = {} }: CommandWarningListProps) {
  if (!warnings?.length) return null;
  const names = new Map([
    ...Object.entries(moduleNames).map(([key, name]) => [qualifiedModuleId(key), name] as const),
    ...moduleNamesFromActions(actions),
  ]);

  return (
    <section
      aria-label="Command warnings"
      className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-3"
    >
      <ul className="space-y-2">
        {warnings.map((warning, index) => (
          <li key={`${warning.code}-${index}`} className="text-sm text-foreground">
            <p>{oneLine(nameModulesInText(warning.message, names))}</p>
            <CommandWarningDetails warning={warning} />
          </li>
        ))}
      </ul>
    </section>
  );
}
