import { isPart } from './app-part';
import { pngOnly } from './png-icon';
import { oneLine } from './setup-text';

/** What a screen shows of an app beside its name. Each part is there only when the engine sent it. */
export interface AppLook {
  icon?: string;
  maker?: string;
  /** What the app is, in one line. */
  description?: string;
  /** The description has the words of the maker or of the package, not of Endstate. */
  fromPackage?: boolean;
  /** No app of a person, see `app-part`. */
  part?: boolean;
}

/** Reads the fields that an engine sends beside a name. Older ones send none of them. */
export function lookOf(row: object): AppLook {
  const { icon, maker, description, descriptionBy, kind } = row as Record<string, unknown>;
  const line = (value: unknown) => (typeof value === 'string' && oneLine(value)) || undefined;
  return { icon: pngOnly(icon), maker: line(maker), description: line(description), ...(descriptionBy === 'package' ? { fromPackage: true } : {}), ...(isPart(kind) ? { part: true } : {}) };
}

/** The first description, together with whose words it has. */
export function descriptionOf(...looks: readonly (Pick<AppLook, 'description' | 'fromPackage'> | undefined)[]): Pick<AppLook, 'description' | 'fromPackage'> {
  const first = looks.find((look) => look?.description);
  return { description: first?.description, fromPackage: first?.fromPackage };
}
