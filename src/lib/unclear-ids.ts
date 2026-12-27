/** A setup with an id that `--only` cannot name. The engine takes no choice of apps from it, so it runs only as a whole. */
import { joinPhrases } from './settings-kind';
import { quotedId, quotedName } from './setup-text';

/** An app of the setup: its id exactly as the setup has it, and what the app list shows for it. */
export interface SetupApp {
  id: string | null;
  name?: string;
  ref?: string | null;
}

/** `--only` separates its ids with commas, and the engine takes no id that is empty or has spaces around it. */
export function canSelectById(id: string | null): boolean {
  return !!id && id.trim() === id && !id.includes(',');
}

/** The most apps that the message names. */
const MOST_NAMED = 3;

/** The apps with an unclear id, as the message names them: with their id too when another app has the same name. */
function unclearApps(apps: readonly SetupApp[]): string[] {
  const label = ({ id, name, ref }: SetupApp) => {
    const quoted = quotedName(name);
    if (!quoted) return quotedId(id) || quotedName(ref) || 'an app without a name';
    const isShared = apps.some((other) => other.id !== id && quotedName(other.name) === quoted);
    return isShared ? `${quoted} (${quotedId(id) || 'empty “id”'})` : quoted;
  };
  return [...new Set(apps.filter(({ id }) => !canSelectById(id)).map(label))];
}

/** What an app waits for that nobody ticked yet. */
const WAITS_FOR = {
  source: 'an app comes from another source than usual',
  network: 'an app has its place on a network',
};

/**
 * Why the setup cannot run as it is, and what a person can do, with and without the setup file at hand. With an app
 * that `waits` for a yes it does not say "Select all apps": that would ask the person to accept that app.
 */
export function unclearIdMessage(apps: readonly SetupApp[], waits: keyof typeof WAITS_FOR | undefined): string {
  const names = unclearApps(apps);
  const more = names.length - MOST_NAMED;
  const shown = joinPhrases(more > 0 ? [...names.slice(0, MOST_NAMED), `${more} more`] : names);
  const unclear = `${shown} ${names.length > 1 ? 'have' : 'has'} an unclear “id” in the setup file`;
  const correct = `${names.length > 1 ? 'each' : 'that'} “id”: it must not be empty, contain a comma, or start or end with a space.`;
  return waits
    ? `Endstate cannot run this setup, because ${WAITS_FOR[waits]} and ${unclear}. Correct ${correct}`
    : `Endstate cannot leave out apps of this setup, because ${unclear}. Select all apps, or correct ${correct}`;
}
