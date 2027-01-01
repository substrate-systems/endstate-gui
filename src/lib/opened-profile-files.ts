/**
 * Opening a capture bundle from outside the app — the Windows file association.
 *
 * `bundle.fileAssociations` in `tauri.conf.json` makes the installer register
 * `endstate.exe "%1"` as the handler for `.endstate`, so double-clicking a
 * bundle hands us its path on the command line. Two arrival routes, one
 * destination:
 *
 *  - **Cold start** — the app was not running. Rust parks `argv` at process
 *    start and the frontend drains it once on mount (`take_opened_file_args`),
 *    because at launch there is no webview to receive an event.
 *  - **Warm start** — the app was already running. The single-instance plugin
 *    hands the second process's `argv` to the first, which focuses its window
 *    and emits `endstate://opened-files`.
 *
 * On a Mac no file comes on the command line. The system sends it in a message, and Rust
 * parks it or emits it in the same way.
 *
 * Both routes end in {@link beginProfileImport} — the same funnel the native
 * drag-drop handler uses — so an opened file and a dropped file are
 * indistinguishable from there on, including the busy-state refusal.
 */

import { beginProfileImport, type ProfileImportDependencies } from './native-profile-drop';
import { isSupportedProfilePath } from './profile-extensions';

/** A launch can also carry an address to open, such as the `endstate://claim` sign-in link. */
const ADDRESS = /^[a-z][a-z0-9+.-]+:/i; // two letters at least, because `C:` begins a path

/** Event name the Rust single-instance callback emits on a warm start. */
export const OPENED_FILES_EVENT = 'endstate://opened-files';

/**
 * True for an argument that is an option rather than a file operand.
 *
 * We are handed raw `argv`, which in practice carries more than the file the
 * user opened: the updater relaunches with `--updated`, and dev and webview
 * flags come through too. Screening options out first matters because an option
 * can carry a value that ends in a profile extension (`--config=x.json`), which
 * the extension predicate alone would happily accept.
 */
function isOptionArgument(argument: string): boolean {
  return argument.trim().startsWith('-');
}

/**
 * Decide which launch arguments name a profile the app should import.
 *
 * Pure, and deliberately the only place the decision lives. Extension
 * membership comes from the shared predicate in `./profile-extensions`, so this
 * accepts exactly what every other import surface accepts — bundles and bare
 * manifests alike. Options and empty argv yield no paths.
 */
export function selectProfilePathsFromArgv(argv: readonly string[]): string[] {
  return argv.filter(
    argument => !isOptionArgument(argument) && !ADDRESS.test(argument.trim()) && isSupportedProfilePath(argument),
  );
}

/**
 * The file names among the launch arguments that are not a profile, so the
 * person who opened one is told instead of seeing nothing happen. Options and
 * addresses (a deep link is handled elsewhere) are not files and are skipped.
 */
export function unsupportedFileNamesFromArgv(argv: readonly string[]): string[] {
  return argv
    .filter(argument => argument.trim() !== '' && !isOptionArgument(argument)
      && !ADDRESS.test(argument.trim()) && !isSupportedProfilePath(argument))
    .map(argument => argument.split(/[/\\]/).pop() || argument);
}

/**
 * The names of the saves that a file manager handed over by an address, such as
 * `smb://server/my%20work.endstate`. The app cannot open those.
 */
export function savesElsewhereFromArgv(argv: readonly string[]): string[] {
  return argv
    .map(argument => argument.trim())
    .filter(argument => ADDRESS.test(argument) && !/^endstate:/i.test(argument) && isSupportedProfilePath(argument))
    .map(address => {
      const name = address.split(/[/\\]/).pop() || address;
      try {
        return decodeURIComponent(name);
      } catch {
        return name;
      }
    });
}

export interface OpenedFilesDependencies extends ProfileImportDependencies {
  /** Called with the names of saves that came as an address. */
  onSavesElsewhere: (names: string[]) => void;
  /** Called with the names of opened files that are not an Endstate profile. */
  onUnsupportedFiles: (fileNames: string[]) => void;
}

/**
 * Build the handler for launch arguments, for both the cold-start drain and the
 * warm-start event. A file that is not a profile is reported, never ignored.
 */
export function createOpenedFilesHandler(
  dependencies: OpenedFilesDependencies,
): (argv: readonly string[] | null | undefined) => void {
  return argv => {
    if (!argv) return;
    const unsupported = unsupportedFileNamesFromArgv(argv);
    if (unsupported.length > 0) dependencies.onUnsupportedFiles(unsupported);
    const elsewhere = savesElsewhereFromArgv(argv);
    if (elsewhere.length > 0) dependencies.onSavesElsewhere(elsewhere);
    beginProfileImport(dependencies, selectProfilePathsFromArgv(argv));
  };
}
