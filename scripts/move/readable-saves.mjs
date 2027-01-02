// Finds what of a save can be read without its password: an unpacked folder, a save that is a plain archive, or a file with
// one of its settings. The check of a locked save looks for these where the app and the engine write.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MOST = 256 * 1024 * 1024;

// The files below `roots` that are newer than `since` and hold one of the `secrets`, or are an archive with the manifest
// of a save. No link is followed. What nobody here may open is no file of the app.
export function readableSaves(roots, { secrets, since = 0, except = [] }) {
  const found = new Set();
  const look = (path) => {
    if (except.includes(path)) return;
    let info;
    try { info = lstatSync(path); } catch { return; }
    if (info.isDirectory()) {
      let names = [];
      try { names = readdirSync(path); } catch { return; }
      names.forEach((name) => look(join(path, name)));
      return;
    }
    if (!info.isFile() || info.size < 2 || info.size > MOST || info.mtimeMs < since) return;
    let bytes;
    try { bytes = readFileSync(path); } catch { return; }
    const isSave = bytes.toString('latin1', 0, 2) === 'PK' && bytes.includes('manifest.jsonc');
    if (isSave || secrets.some((secret) => bytes.includes(secret))) found.add(path);
  };
  roots.forEach(look);
  return [...found].sort();
}

// A file with a password starts with this line, and with no other.
export const isLocked = (path) => readFileSync(path).toString('latin1', 0, 22) === 'age-encryption.org/v1\n';
