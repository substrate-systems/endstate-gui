import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The app gives a save to the engine as its file and has no reader of its own
 * for one, so no manifest of the app names a library that reads or writes an
 * archive or a compressed stream.
 */
const KNOWN = new Set(['pako', 'yauzl', 'yazl', 'piz', 'snap', 'ruzstd', 'miniz_oxide', 'libdeflater', 'zopfli', 'lzzzz', 'lzfse', 'ar', 'cab', 'cpio']);
const PARTS = /zip|flate|archiv|7z|sevenz|unrar|lzma|zstd|brotli|zlib|decompress|unpack/i;
const WORDS = new Set(['tar', 'untar', 'xz', 'xz2', 'lz4', 'lzo', 'bz2', 'rar', 'compress', 'compression', 'compressing']);

export function isArchiveLibrary(name: string): boolean {
  const plain = name.trim().toLowerCase();
  return KNOWN.has(plain) || PARTS.test(plain) || plain.split(/[^a-z0-9]+/).some((word) => WORDS.has(word));
}

const SKIPPED = new Set(['node_modules', 'target', 'dist', 'gen']);

/** Every Cargo.toml and package.json of the app, without what a build or an install puts there. */
function manifests(folder: string, depth = 0): string[] {
  if (depth > 4) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name.startsWith('.') || SKIPPED.has(entry.name) ? [] : manifests(path, depth + 1);
    return entry.name === 'Cargo.toml' || entry.name === 'package.json' ? [path] : [];
  });
}

/** The names that a Cargo.toml gives its dependencies, also the real name of a renamed one. */
export function cargoDependencies(text: string): string[] {
  const names: string[] = [];
  let inDependencies = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const table = /^\[+\s*([^\]]+?)\s*\]+$/.exec(line);
    if (table) {
      const [, own] = /(?:^|\.)(?:dev-|build-)?dependencies\.([^.]+)$/.exec(table[1]) ?? [];
      inDependencies = /(?:^|\.)(?:dev-|build-)?dependencies$/.test(table[1]);
      if (own) names.push(own.replace(/["']/g, ''));
      // The table of one dependency can rename it.
      if (own) inDependencies = true;
      continue;
    }
    if (!inDependencies) continue;
    const entry = /^["']?([A-Za-z0-9_.-]+)["']?\s*=\s*(.*)$/.exec(line);
    if (!entry) continue;
    const renamed = /\bpackage\s*=\s*["']([^"']+)["']/.exec(entry[2]);
    if (entry[1] === 'package') names.push(entry[2].replace(/["']/g, '').trim());
    else if (!['version', 'features', 'path', 'git', 'branch', 'tag', 'rev', 'optional', 'workspace', 'default-features', 'registry'].includes(entry[1])) names.push(entry[1]);
    if (renamed) names.push(renamed[1]);
  }
  return names;
}

/** The names that a package.json gives its dependencies, also the real name behind an alias. */
export function packageDependencies(text: string): string[] {
  const manifest = JSON.parse(text) as Record<string, unknown>;
  return ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'bundledDependencies', 'bundleDependencies', 'overrides', 'resolutions']
    .flatMap((key) => {
      const group = manifest[key];
      if (Array.isArray(group)) return group.map(String);
      if (!group || typeof group !== 'object') return [];
      return Object.entries(group as Record<string, unknown>).flatMap(([name, version]) => {
        const alias = typeof version === 'string' ? /^npm:((?:@[^/]+\/)?[^@]+)/.exec(version) : null;
        return alias ? [name, alias[1]] : [name];
      });
    });
}

describe('the dependencies of the app', () => {
  const found = manifests(process.cwd());

  it('are read from each manifest of the app', () => {
    expect(found.map((path) => relative(process.cwd(), path).replace(/\\/g, '/')).sort()).toEqual([
      'package.json',
      'src-tauri/Cargo.toml',
      'src-tauri/dev-bridge/Cargo.toml',
      'src-tauri/engine-core/Cargo.toml',
    ]);
  });

  it('name no archive library', () => {
    const named = found.flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      const names = path.endsWith('package.json') ? packageDependencies(text) : cargoDependencies(text);
      return names.filter(isArchiveLibrary).map((name) => `${relative(process.cwd(), path).replace(/\\/g, '/')}: ${name}`);
    });
    expect(named).toEqual([]);
  });

  it('has a list of some length to look through', () => {
    const count = (path: string, read: (text: string) => string[]) => read(readFileSync(path, 'utf8')).length;
    expect(count('package.json', packageDependencies)).toBeGreaterThan(10);
    expect(count('src-tauri/Cargo.toml', cargoDependencies)).toBeGreaterThan(5);
    expect(count('src-tauri/engine-core/Cargo.toml', cargoDependencies)).toBeGreaterThan(3);
  });
});

describe('the check itself', () => {
  it('knows an archive library by its name', () => {
    for (const name of ['zip', 'zip-extract', 'async_zip', 'rc-zip', 'tar', 'flate2', 'sevenz-rust', 'xz2', 'bzip2', 'zstd', 'jszip', 'adm-zip', 'yauzl', 'archiver', 'unzipper', 'tar-stream', 'fflate', 'pako', '@zip.js/zip.js', 'extract-zip', 'node-7z', 'libarchive.js']) {
      expect(isArchiveLibrary(name), name).toBe(true);
    }
  });

  it('lets other names be', () => {
    for (const name of ['tauri', 'tauri-plugin-dialog', 'serde', 'serde_json', 'tempfile', 'base64', 'react', 'vitest', 'start-server-and-test', '@tauri-apps/api', 'target-lexicon', 'guitar']) {
      expect(isArchiveLibrary(name), name).toBe(false);
    }
  });

  it('reads the names of a Cargo.toml, in each form', () => {
    expect(cargoDependencies([
      '[package]', 'name = "demo"', 'version = "1"',
      '[dependencies]', 'serde = "1" # zip', 'packer = { package = "zip", version = "2" }',
      '[dev-dependencies]', 'tempfile = "3"',
      "[target.'cfg(windows)'.dependencies]", 'windows-sys = { version = "0.61", features = ["Win32_Storage_FileSystem"] }',
      '[dependencies.tar]', 'version = "0.4"',
      '[dependencies.reader]', 'package = "flate2"',
      '[features]', 'zip = []',
    ].join('\n'))).toEqual(['serde', 'packer', 'zip', 'tempfile', 'windows-sys', 'tar', 'reader', 'flate2']);
  });

  it('reads the names of a package.json, also behind an alias', () => {
    expect(packageDependencies(JSON.stringify({
      name: 'zip', dependencies: { react: '^19', packer: 'npm:jszip@3' }, devDependencies: { vitest: '^3', scoped: 'npm:@zip.js/zip.js@2' },
    }))).toEqual(['react', 'packer', 'jszip', 'vitest', 'scoped', '@zip.js/zip.js']);
  });
});
