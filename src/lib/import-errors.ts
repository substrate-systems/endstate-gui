/**
 * Friendly, jargon-free copy for profile-import failures.
 *
 * The import path (drop / browse in the Set up flow) reaches the backend either
 * through the Tauri IPC bridge or the dev HTTP bridge. When that transport
 * rejects a request the raw error speaks in transport jargon — e.g.
 * "HTTP bridge error: 413 Payload Too Large", "Failed to buffer the request
 * body: length limit exceeded", or "Tauri invoke failed for 'stage_save_bytes'".
 * Surfacing that verbatim in a toast leaks CLI/HTTP internals to the user
 * (violates the friendly-error UX rule). This maps the known failure shapes to
 * plain-language copy and, for everything else, returns a safe generic line
 * that never echoes the raw transport message.
 */

import { EngineTooOld, SaveRefused } from './dropped-profile-import';
import { PROFILE_EXTENSIONS, extensionListPhrase } from './profile-extensions';
import { oneLine, quotedName } from './setup-text';

/** ".endstate, .zip, .json, .jsonc or .json5", from the one extension list. */
function acceptedProfileTypes(): string {
  return extensionListPhrase(PROFILE_EXTENSIONS);
}

/**
 * Message for a drop or pick that holds no file Endstate can open, naming
 * the files it refused and the types it accepts.
 */
export function unsupportedProfileFilesMessage(fileNames: readonly string[]): string {
  const accepted = `Pick one that ends in ${acceptedProfileTypes()}.`;
  if (fileNames.length === 0) return `There is no setup file in that. ${accepted}`;
  return `${fileNames.map((name) => quotedName(name)).join(', ')} ${fileNames.length === 1 ? 'is not a setup file' : 'are no setup files'}. ${accepted}`;
}

/** Message for saves that a file manager handed over by an address, such as `smb://server/work.endstate`. */
export function savesElsewhereMessage(names: readonly string[]): string {
  const [are, it] = names.length === 1 ? ['is', 'it'] : ['are', 'them'];
  return `${names.map((name) => quotedName(name)).join(', ')} ${are} in a place that Endstate cannot open. Copy ${it} to a folder on this computer, then open ${it}.`;
}

/** Substrings that indicate the bundle was rejected for being too large. */
const OVERSIZE_PATTERNS: readonly RegExp[] = [
  /payload too large/i,
  /length limit exceeded/i,
  /buffer the request body/i,
  /request entity too large/i,
  /\b413\b/,
];

/** Transport/plumbing prefixes we must never surface to the user. */
const JARGON_PATTERNS: readonly RegExp[] = [
  /http bridge error/i,
  /tauri invoke failed/i,
  /tauri listen failed/i,
  /failed to buffer the request body/i,
];

/**
 * Transport wrappers the bridge adds around a backend error.
 *
 * `tauri-bridge.ts` rethrows every failed command as
 * `Tauri invoke failed for '<cmd>': <backend message>`. Treating that whole
 * string as jargon discarded the backend's own message along with it — and that
 * message is usually the precise reason, naming the offending field. When a
 * stale payloadRoot rule rejected every bundle captured by engine 2.27.5, all
 * the user ever saw was "Please try again". Peel the wrapper off and judge what
 * it wrapped on its own merits.
 */
const TRANSPORT_WRAPPERS: readonly RegExp[] = [
  /^\s*tauri invoke failed for '[^']*':\s*/i,
  /^\s*http bridge error(?:\s*\(\d+\))?:\s*/i,
];

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return String(err ?? '');
}

/** Strip any stacked transport prefixes, leaving the backend's own message. */
function unwrapTransport(raw: string): string {
  let message = raw.trim();
  // Bounded on purpose: a bridge error is wrapped at most a couple of layers
  // deep, and an unbounded loop over adversarial input earns nothing.
  for (let depth = 0; depth < 4; depth += 1) {
    const before = message;
    for (const wrapper of TRANSPORT_WRAPPERS) {
      message = message.replace(wrapper, '').trim();
    }
    if (message === before) break;
  }
  return message;
}

/**
 * The backend's own message for a failed bridge command, without the transport
 * prefix (`Tauri invoke failed for '<cmd>': …`). Use it to show the real reason.
 */
export function backendErrorMessage(err: unknown): string {
  return unwrapTransport(messageOf(err));
}

/**
 * Build a friendly, jargon-free toast message for a failed profile import.
 *
 * @param fileName - The name of the file the user tried to import.
 * @param err - The thrown error (Error, string, or anything).
 * @returns A single user-facing sentence with no transport/CLI jargon.
 */
export function friendlyImportError(fileName: string, err: unknown): string {
  const raw = messageOf(err);
  const file = quotedName(fileName);

  // This sentence names what to update, and nothing was written for the file.
  if (err instanceof EngineTooOld) return err.message;
  // The engine's message and its advice for a save file that it does not take, both whole: they are written for a
  // person, and the limit of length below is for the words of anything else.
  if (err instanceof SaveRefused) {
    return `${file} can’t be opened: ${[oneLine(err.message), oneLine(err.advice)].filter(Boolean).join(' ')}`;
  }

  if (OVERSIZE_PATTERNS.some((re) => re.test(raw))) {
    return `${file} is too large to open here. Open the folder of your saves, and put it in there.`;
  }

  // The transport prefix is noise; what it wraps may be the actual reason.
  // "(os error 28)" after the words of the system says nothing to a person.
  const clean = unwrapTransport(raw).replace(/ \(os error \d+\)/g, '');

  // Nothing survived the unwrap, or what did is still transport plumbing →
  // generic, safe copy (never echo it).
  if (!clean || JARGON_PATTERNS.some((re) => re.test(clean))) {
    return `${file} can’t be opened. Please try again.`;
  }

  // A single-line engine/CLI message can be shown. The cap admits a full
  // validation sentence (which names a field and a path) while still rejecting
  // multi-line blobs and stack traces that read as raw output.
  if (clean.length <= 200 && !clean.includes('\n')) {
    return `${file} can’t be opened: ${clean}`;
  }

  return `${file} can’t be opened. It may be damaged. Pick another copy of it.`;
}
