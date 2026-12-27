// Write THIRD-PARTY-NOTICES: the licences of the crates and npm packages that the
// Windows and Linux apps are built from. `--check` fails when the file is not current.
// It needs `npm ci` and `cargo`, and stops at a package without a licence it knows.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isMainModule } from './packaged-engine-checks.mjs';

const guiRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outputPath = join(guiRoot, 'THIRD-PARTY-NOTICES');
const textsDirectory = join(guiRoot, 'scripts', 'licence-texts');
const TARGETS = ['x86_64-pc-windows-msvc', 'x86_64-unknown-linux-gnu'];

// In the order in which the app chooses when a package offers several.
// `text` is a part of the licence that has to stand in one of the package's files.
const LICENCES = [
  { id: 'MIT', text: /permission is hereby granted, free of charge/i, file: /mit(?!-?0)/i },
  { id: 'ISC', text: /permission to use, copy, modify, and(\/or)? distribute this software/i, file: /isc/i },
  { id: 'Apache-2.0', text: /apache license/i, file: /apache/i },
  { id: 'BSD-3-Clause', text: /redistribution and use in source and binary forms/i, file: /bsd-3/i },
  { id: 'Zlib', text: /altered source versions must be plainly marked/i, file: /zlib/i },
  { id: '0BSD', text: /permission to use, copy, modify, and\/or distribute this software/i, file: /0bsd/i },
  { id: 'Unicode-3.0', text: /unicode license|copyright and permission notice/i, file: /unicode/i },
  { id: 'MPL-2.0', text: /mozilla public license/i, file: /mpl/i },
  { id: 'CC0-1.0', text: /creative commons/i, file: /cc0/i },
];
// Offered beside a licence above, and never chosen.
const OTHER_FILES = [/boost/i, /unlicense/i, /mit-?0/i];
const LICENCE_FILE = /^(licen[cs]e|copying|copyright|notice|unlicense)/i;
// `vendor` holds sources that only an unused feature builds: the app links the system's libdbus.
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'vendor', 'tests', 'examples']);

// Packages that were published without their licence file.
const fromPackage = name => ({ samePackageAs: name });
const fromText = (file, copyright) => ({ file, copyright });
const RUST_MIT = 'rust-standard-library.txt';
const WITHOUT_FILE = {
  'alloc-stdlib (Rust)': fromPackage('alloc-no-stdlib (Rust)'),
  'dlopen2 (Rust)': fromText('dlopen2.txt'),
  'fxhash (Rust)': fromText(RUST_MIT, 'Copyright 2015 The Rust Project Developers'),
  'libappindicator-sys (Rust)': fromPackage('libappindicator (Rust)'),
  'mac (Rust)': fromText(RUST_MIT, 'Copyright (c) Jonathan Reem'),
  'phf (Rust)': fromPackage('phf_shared (Rust)'),
  'phf_shared (Rust)': fromPackage('phf_shared (Rust)'),
  'react-remove-scroll-bar (npm)': fromPackage('react-remove-scroll (npm)'),
  'selectors (Rust)': fromPackage('cssparser (Rust)'),
  'webview2-com (Rust)': fromText('webview2-rs.txt'),
  'webview2-com-sys (Rust)': fromText('webview2-rs.txt'),
};
// Stands only at the top of its source files.
const IN_SOURCE_ONLY = { 'pako (npm)': 'pako-zlib.txt' };
const withoutFile = name => {
  if (WITHOUT_FILE[name]) return WITHOUT_FILE[name];
  if (name.startsWith('@radix-ui/')) return fromPackage('@radix-ui/primitive (npm)');
  if (name.startsWith('@tauri-apps/')) return fromPackage('tauri (Rust)');
  if (name.startsWith('unic-')) return fromText(RUST_MIT, 'Copyright 2017 The UNIC Project Developers');
  return undefined;
};

// Parts of the app that neither lock file names as a package of the app.
const BY_HAND = [
  { name: 'Rust standard library', licence: 'MIT', file: RUST_MIT },
  { name: 'Microsoft WebView2 loader (Windows)', licence: 'BSD-3-Clause', file: 'microsoft-webview2-sdk.txt' },
];
// A development dependency whose base styles are written into the app's style sheet.
const PACKED_DEVELOPMENT_PACKAGES = ['tailwindcss'];

const normalized = text => text.replace(/\s+/g, ' ').trim();
const cleaned = text => text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/^\n+|\n+$/g, '');

// The licences that apply, in order of preference, for each part of an SPDX expression.
export function licenceChoices(expression) {
  const text = String(expression ?? '').trim().replace(/^\(([^()]*)\)$/, '$1');
  const parts = text.split(/\s+AND\s+(?![^(]*\))/);
  return parts.map(part => {
    const inner = part.replace(/^\((.*)\)$/, '$1');
    if (/[()]/.test(inner) || /\sAND\s/.test(inner) || (parts.length > 1 && inner === part && /\sOR\s|\//.test(part))) {
      throw new Error(`cannot read the licence "${expression}"`);
    }
    const offered = inner.split(/\s+OR\s+|\s*\/\s*/);
    const known = LICENCES.filter(licence => offered.includes(licence.id));
    if (known.length === 0) throw new Error(`the licence "${expression}" is not one that this file knows`);
    return known;
  });
}

export function selectLicence(expression, files) {
  const chosen = licenceChoices(expression).map(choices => {
    const licence = choices.find(choice => files.some(file => choice.text.test(normalized(file.text))));
    if (!licence) throw new Error(`no file holds the text of "${expression}"`);
    return licence;
  });
  const refused = [...LICENCES.filter(licence => !chosen.includes(licence)).map(licence => licence.file), ...OTHER_FILES];
  const kept = files.filter(file => chosen.some(licence => licence.file.test(file.name)) || !refused.some(name => name.test(file.name)));
  for (const licence of chosen) {
    if (!kept.some(file => licence.text.test(normalized(file.text)))) throw new Error(`the text of ${licence.id} was left out`);
  }
  return { licence: chosen.map(licence => licence.id).join(' AND '), texts: kept.map(file => file.text) };
}

function licenceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap(entry => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : licenceFiles(path);
      // An .spdx file only repeats who made the package. A source file is no licence.
      if (!LICENCE_FILE.test(entry.name) || /\.(spdx|rs|[cm]?[jt]s)$/.test(entry.name)) return [];
      return [{ name: entry.name, text: cleaned(readFileSync(path, 'utf8')) }];
    });
}

function rustPackages() {
  const found = new Map();
  for (const target of TARGETS) {
    const metadata = JSON.parse(execFileSync('cargo', [
      'metadata', '--locked', '--format-version', '1', '--filter-platform', target,
    ], { cwd: join(guiRoot, 'src-tauri'), encoding: 'utf8', maxBuffer: 2 ** 28 }));
    const packages = new Map(metadata.packages.map(item => [item.id, item]));
    const nodes = new Map(metadata.resolve.nodes.map(node => [node.id, node]));
    const seen = new Set();
    const waiting = [metadata.resolve.root];
    while (waiting.length > 0) {
      const id = waiting.pop();
      const item = packages.get(id);
      // A procedural macro and what it needs run in the compiler, not in the app.
      if (seen.has(id) || item.targets.some(part => part.kind.includes('proc-macro'))) continue;
      seen.add(id);
      if (item.source) found.set(id, item);
      for (const dependency of nodes.get(id).deps) {
        if (dependency.dep_kinds.some(({ kind }) => kind === null)) waiting.push(dependency.pkg);
      }
    }
  }
  return [...found.values()].map(item => ({
    name: `${item.name} (Rust)`,
    expression: item.license,
    directory: dirname(item.manifest_path),
    source: `${item.name} ${item.version}: https://static.crates.io/crates/${item.name}/${item.name}-${item.version}.crate`,
  }));
}

function npmPackages() {
  const { packages } = JSON.parse(readFileSync(join(guiRoot, 'package-lock.json'), 'utf8'));
  return Object.entries(packages).flatMap(([path, item]) => {
    const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    if (!path || (item.dev && !PACKED_DEVELOPMENT_PACKAGES.includes(name))) return [];
    return [{
      name: `${name} (npm)`,
      expression: item.license,
      directory: join(guiRoot, path),
      source: `${name} ${item.version}: ${item.resolved}`,
    }];
  });
}

function collectEntries(packages) {
  const withFiles = packages.map(item => ({ ...item, files: licenceFiles(item.directory) }));
  const extraText = ({ file, copyright }) => {
    const text = cleaned(readFileSync(join(textsDirectory, file), 'utf8'));
    return copyright ? text.replace(/^Copyright.*$/m, copyright) : text;
  };
  const filesOf = item => {
    if (IN_SOURCE_ONLY[item.name]) return [...item.files, { name: 'zlib', text: extraText({ file: IN_SOURCE_ONLY[item.name] }) }];
    if (item.files.length > 0) return item.files;
    const extra = withoutFile(item.name);
    if (!extra) throw new Error(`no licence file; add the package to WITHOUT_FILE`);
    if (extra.file) return [{ name: 'LICENSE', text: extraText(extra) }];
    const other = withFiles.find(candidate => candidate.name === extra.samePackageAs && candidate.files.length > 0);
    if (!other) throw new Error(`${item.name} takes its licence from ${extra.samePackageAs}, which has none`);
    return other.files;
  };
  return [
    ...withFiles.map(item => {
      try {
        const { licence, texts } = selectLicence(item.expression, filesOf(item));
        // The MPL asks for the way to the exact source, so these entries name their version.
        return { name: item.name, licence, texts, source: licence.includes('MPL') ? item.source : undefined };
      } catch (error) {
        throw new Error(`${item.name}: ${error.message}`);
      }
    }),
    ...BY_HAND.map(({ name, licence, file }) => ({ name, licence, texts: [extraText({ file })] })),
  ];
}

export function renderNotices(entries) {
  const groups = new Map();
  for (const { name, licence, texts, source } of entries) {
    for (const text of texts) {
      const key = `${licence}\n${normalized(text)}`;
      const group = groups.get(key) ?? { licence, text, names: new Set(), sources: new Set() };
      group.names.add(name);
      if (source) group.sources.add(source);
      groups.set(key, group);
    }
  }
  const byName = (a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : a < b ? -1 : 1);
  const sections = [...groups.values()]
    .map(group => ({ ...group, names: [...group.names].sort(byName), sources: [...group.sources].sort(byName) }))
    .sort((a, b) => byName(`${a.names[0]} ${a.licence} ${normalized(a.text)}`, `${b.names[0]} ${b.licence} ${normalized(b.text)}`));
  const line = '='.repeat(80);
  return [
    'Endstate contains the software below. Each entry names the software, its licence\n'
    + 'and the licence text. The engine that comes with the app has its own list.\n'
    + 'This file is generated: npm run notices:write',
    ...sections.map(({ names, licence, sources, text }) => [
      line, ...names, `Licence: ${licence}`,
      ...(sources.length > 0 ? ['Source code, used without changes:', ...sources.map(source => `  ${source}`)] : []),
      '', text,
    ].join('\n')),
  ].join('\n\n') + '\n';
}

function main() {
  const entries = collectEntries([...rustPackages(), ...npmPackages()]);
  const notices = renderNotices(entries);
  if (!process.argv.includes('--check')) {
    writeFileSync(outputPath, notices);
    const counts = {};
    for (const [name, licence] of new Map(entries.map(entry => [entry.name, entry.licence]))) (counts[licence] ??= []).push(name);
    console.log(`Wrote ${outputPath}`);
    for (const [licence, names] of Object.entries(counts).sort((a, b) => b[1].length - a[1].length)) {
      console.log(`  ${licence}: ${names.length}${names.length < 9 ? ` (${names.join(', ')})` : ''}`);
    }
    return;
  }
  const committed = existsSync(outputPath) ? readFileSync(outputPath, 'utf8').replaceAll('\r\n', '\n') : '';
  if (committed !== notices) throw new Error('THIRD-PARTY-NOTICES is not current. Run: npm run notices:write');
  console.log('THIRD-PARTY-NOTICES is current.');
}

if (isMainModule(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
