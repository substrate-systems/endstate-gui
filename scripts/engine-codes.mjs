/**
 * The codes that an engine can give for a reason or a warning, and the sentences that it sends with each, read from its
 * source: from constants and from literals.
 *
 *   node scripts/engine-codes.mjs ENGINE_TREE            lists them
 *   node scripts/engine-codes.mjs ENGINE_TREE --write    writes src/test/engine-codes.json, which the tests read,
 *                                                         with the version of that engine
 *   node scripts/engine-codes.mjs --read CODE ...        says that somebody held the words of this app beside the sentences
 *                                                         that the list has for these codes (src/test/engine-codes-read.json)
 *
 * A text with an underscore is taken wherever it stands, because the engine also returns codes and hands them on. One
 * without is taken where a reason or a code gets its value. The list is generous: a status or the name of a field can be
 * in it too. Such a word does no harm, because the screens keep the same rule for a code that no engine has.
 *
 * A sentence that the engine puts together stands as its format, and one that comes from somewhere else as `= ` and the
 * expression. A new cause for a code is a new line in the list when the code and its sentence, or the call that makes it,
 * stand together in one of the forms below. What the list does not see is in docs/ux-engine-contract.md.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE = String.raw`"([a-z][a-z0-9]*(?:_[a-z0-9]+)*)"`;
const PATTERNS = [
  /"([a-z][a-z0-9]*(?:_[a-z0-9]+)+)"/g,
  // const ReasonFiltered = "filtered", also with a type and inside of a group
  new RegExp(String.raw`^\s*(?:const\s+|var\s+)?\w*(?:[rR]eason|[wW]arning|[cC]ode|GenerationMatch|Generation[A-Z])\w*(?:\s+[\w.]+)?\s*=\s*${CODE}`, 'gm'),
  // const x ResolutionReason = "…", whatever its name is
  new RegExp(String.raw`^\s*(?:const\s+)?\w+\s+[\w.]*(?:Reason|Code)\w*\s*=\s*${CODE}`, 'gm'),
  // Reason: "…", Code: "…"
  new RegExp(String.raw`\b(?:Reason|Code|reason|code):\s*${CODE}`, 'g'),
  // reason := "…", w.Code = "…"
  new RegExp(String.raw`\b(?:reason|Reason|code|Code|warning)\s*:?=\s*${CODE}`, 'g'),
  // The answer of an expression that the engine gives to another program.
  new RegExp(String.raw`\b(?:then|else)\s+${CODE}`, 'g'),
];
/** `item.Status, item.Reason, item.Message = "fail", "missing", "…"`: the value in the place of the reason. */
const TOGETHER = /^\s*((?:[\w.[\]]+\s*,\s*)+[\w.[\]]+)\s*:?=\s*(.+)$/gm;
/** A row is told with its status, and then its reason. */
const TOLD = /\.Emit(?:Item|Package)\((.+)$/gm;

/** The parts between the commas that stand in no string and in no brackets. */
function partsOf(text) {
  const parts = [''];
  let depth = 0;
  for (const [piece] of text.matchAll(/"(?:\\.|[^"\\])*"|`[^`]*`|[^]/g)) {
    if (piece.length === 1 && '([{'.includes(piece)) depth += 1;
    if (piece.length === 1 && ')]}'.includes(piece)) depth -= 1;
    if (depth < 0) break;
    if (piece === ',' && depth === 0) parts.push('');
    else parts[parts.length - 1] += piece;
  }
  return parts.map((part) => part.trim());
}
const codeIn = (part = '') => part.match(new RegExp(`^${CODE}$`))?.[1];

/** The source files that belong to the engine itself: no tests, and not the programs that test it in the open. */
function sourcesOf(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const place = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'testdata' || entry.name.startsWith('validation') ? [] : sourcesOf(place);
    return entry.name.endsWith('.go') && !entry.name.endsWith('_test.go') ? [readFileSync(place, 'utf8')] : [];
  });
}

/** Every text of the engine's own source, for a test that looks for a sentence in it. */
export const engineSource = (tree) => sourcesOf(path.join(tree, 'go-engine', 'internal')).join('\n');

/** Every code, in the order of the letters. */
export function engineCodes(tree) {
  const text = engineSource(tree).replace(/^\s*\/\/.*$/gm, '');
  const found = new Set(PATTERNS.flatMap((pattern) => [...text.matchAll(pattern)].map(([, code]) => code)));
  for (const [, names, values] of text.matchAll(TOGETHER)) {
    const at = partsOf(names).findIndex((name) => /(?:^|\.)(?:[rR]eason|[cC]ode)$/.test(name));
    const code = at < 0 ? undefined : codeIn(partsOf(values)[at]);
    if (code) found.add(code);
  }
  for (const [, call] of text.matchAll(TOLD)) {
    const code = codeIn(partsOf(call)[3]);
    if (code) found.add(code);
  }
  return [...found].sort();
}

/** Each name of a constant or a variable with the codes that it stands for. */
function namesOf(text) {
  const names = new Map();
  for (const [, name, code] of text.matchAll(new RegExp(String.raw`^\s*(?:const\s+|var\s+)?(\w+)(?:\s+[\w.]+)?\s*=\s*${CODE}\s*$`, 'gm'))) if (!/^(?:reason|code|status|result|kind|warning)$/i.test(name)) names.set(name, [...names.get(name) ?? [], code]);
  // const WarningX = other.ReasonX: a second name for the same code.
  for (const [, name, other] of text.matchAll(/^\s*(?:const\s+|var\s+)?(\w+)(?:\s+[\w.]+)?\s*=\s*(?:string\()?(?:\w+\.)?(\w+)\)?\s*$/gm)) if (names.has(other) && !names.has(name) && /reason|warning|code|unknown|running/i.test(name) && !/^(?:reason|code|status|result|kind|warning)$/i.test(name)) names.set(name, names.get(other));
  return names;
}
/** The text between the brackets that hold the place `at`. */
function aroundOf(text, at) {
  let depth = 0;
  for (let i = at - 1; i >= 0; i -= 1) {
    if ('})]'.includes(text[i])) depth += 1;
    if ('{(['.includes(text[i]) && --depth < 0) return text.slice(i + 1, i + 4000);
  }
  return '';
}
/** What the engine writes there: its text, or the expression that gives it. */
function sentenceOf(value = '') {
  const text = value.match(/^(?:fmt\.(?:Sprintf|Errorf)\(\s*|errors\.New\(\s*)?("(?:\\.|[^"\\])*")/)?.[1];
  return text && !/^"[^"]*"\s*\+/.test(value) ? JSON.parse(text.replace(/\\([^"\\nt])/g, '$1')) : `= ${value.split('\n')[0].trim()}`;
}

/** Every code with the sentences that the engine sends with it. */
export function engineSentences(tree) {
  const text = engineSource(tree).replace(/^\s*\/\/.*$/gm, '');
  const sentences = new Map(engineCodes(tree).map((code) => [code, new Set()]));
  const names = namesOf(text);
  const put = (code, value) => {
    const last = code?.trim().match(/^(?:\w+\()?(?:\w+\.)?(\w+)(?:\.String\(\))?\)?$/)?.[1];
    for (const one of codeIn(code?.trim()) ? [codeIn(code.trim())] : names.get(last) ?? []) {
      const said = value ? sentenceOf(value.trim()) : '';
      // A single word is a status or another code.
      if (said.includes(' ')) sentences.get(one)?.add(said);
    }
  };
  // Item{Reason: …, Message: …}
  for (const found of text.matchAll(/\b(?:Reason|Code):\s/g)) {
    const fields = Object.fromEntries(partsOf(aroundOf(text, found.index)).map((part) => [part.match(/^(\w+):/)?.[1], part.replace(/^\w+:\s*/, '')]));
    put(fields.Reason ?? fields.Code, fields.Message);
  }
  // item.Reason, item.Message = …, …
  for (const [, left, right] of text.matchAll(TOGETHER)) {
    const [to, from] = [partsOf(left), partsOf(right)];
    const at = (what) => to.findIndex((name) => what.test(name));
    put(from[at(/(?:^|\.)(?:[rR]eason|[cC]ode)$/)], from[at(/(?:^|\.)[mM]essage$/)]);
  }
  // item.Reason = …, and item.Message = … near it
  for (const { 1: item, 2: code, index, 0: { length } } of text.matchAll(/^\s*(\w+(?:\.\w+)*)\.(?:Reason|Code)\s*=\s*([^\n]+)$/gm)) {
    const near = text.slice(index + length).split(/\n\s*(?:case |default:)/)[0].split('\n').slice(0, 14).join('\n');
    const at = near.indexOf(`${item}.Message = `);
    if (at >= 0) put(code, partsOf(near.slice(at + item.length + 11).split('\n')[0])[0]);
  }
  // emit(…, reason, message, …), return reason, message, and every other call that gets a code and then its sentence
  for (const { 1: code, index } of text.matchAll(/(?<=[(,]\s*|\breturn )((?:\w+\.)?[A-Za-z]\w*|"[a-z][a-z0-9_]*")(?=,\s*(?:"|fmt\.|\w+\.(?:Message|Error)\b|message\b))/g)) {
    put(code, partsOf(text.slice(index, index + 4000))[1]);
  }
  // return reason, sentenceFor(…): another function makes the sentence
  for (const { 1: code, index } of text.matchAll(/(?<=\breturn )((?:\w+\.)?\w*(?:Reason|Warning|Code)\w*|"[a-z][a-z0-9]*_[a-z0-9_]*")(?=,\s*(?!fmt\.)[\w.]+\()/g)) {
    put(code, partsOf(text.slice(index, index + 4000).split('\n')[0])[1]);
  }
  // x.warn(code, app, sentence): the sentence is the last value
  for (const { 0: call, index } of text.matchAll(/\.warn\w*\((?=[\w".]+, )/g)) {
    const values = partsOf(text.slice(index + call.length, index + 4000));
    if (/^(?:"|fmt\.)/.test(values[values.length - 1])) put(values[0], values[values.length - 1]);
  }
  // code = …, and message = … in the next line
  for (const [, code, sentence] of text.matchAll(/^\s*(?:code|reason) :?= ([^\n]+)\n\s*(?:message|msg) :?= ([^\n]+)$/gm)) put(code, sentence);
  // if reason == … { message = … }
  for (const [, code, sentence] of text.matchAll(/\bif (?:\w+\.)*[rR]eason == (["\w.]+) \{\n\s*(?:message|msg) = ([^\n]+)$/gm)) put(code, sentence);
  // case Reason…: message = …, case x.Reason == Reason…: w.Message = …, and case Reason…: return …
  // A case ends at the next one of the same switch, so a block inside of it belongs to it.
  for (const [, , cases, body] of text.matchAll(/^([\t ]*)case ([^:\n]+(?:,\n[^:\n]+)*):\n(?=([^]*?)^\1(?:case |default:|\}))/gm)) {
    const own = body.split(/^\s*switch /m)[0];
    const told = [...own.matchAll(/\b(?:message|\w+\.Message) = ([^\n]+)/g)];
    const said = (told.length > 0 ? told : [...own.matchAll(/^\s*return ((?:[\w.()]+ \+ )?"[A-Z ][^"]* [^\n]*)$/gm)]).map(([, value]) => value);
    // The case can give the row another code than the one that it looks for.
    const other = own.match(/\b\w+\.Code = ([^\n]+)/)?.[1];
    for (const code of other && !/\.Reason$/.test(other) ? [other] : partsOf(cases)) {
      for (const value of said) put(code.replace(/^(?:\w+\.)*Reason == (["\w.]+)(?: && [^]*)?$/, '$1'), partsOf(value)[0]);
    }
  }
  for (const body of text.split(/^func /m)) {
    // reason = …, in one of the cases, and one call for all of them behind it
    for (const [, sentence] of body.matchAll(/\.Emit\w+\([^\n]*\breason, ([\w.]+)/g)) {
      for (const [, code] of body.matchAll(/\breason = ([\w."]+)$/gm)) put(code, sentence);
    }
    // warning := Warning{Code: …}, and the sentence in a case that gives it no other code
    for (const [, name, fields] of body.matchAll(/^\s*(\w+) := \w+\{([^\n]*\bCode: [^\n]*)\}$/gm)) {
      const code = fields.match(/\bCode: ([\w."]+)/)?.[1];
      if (/\bMessage: /.test(fields)) continue;
      for (const part of body.split(/^\s*(?:case [^\n]*|default):$/m)) {
        if (!part.includes(`${name}.Code = `)) for (const [, sentence] of part.matchAll(new RegExp(String.raw`\b${name}\.Message = ([^\n]+)`, 'g'))) put(code, sentence);
      }
    }
  }
  return Object.fromEntries([...sentences].map(([code, said]) => [code, [...said].sort()]));
}

/** The version that the tree of the engine names. The source can be ahead of it. */
const versionOf = (tree) => JSON.parse(readFileSync(path.join(tree, '.release-please-manifest.json'), 'utf8'))['.'];

/** The whole list, as the tests have it. */
export const engineList = (tree) => ({ engine: versionOf(tree), codes: engineSentences(tree) });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tree, option, ...codes] = process.argv.slice(2);
  if (tree === '--read') {
    const [list, read] = ['engine-codes.json', 'engine-codes-read.json'].map((name) => new URL(`../src/test/${name}`, import.meta.url));
    const [{ codes: sentences }, was] = [list, read].map((file) => JSON.parse(readFileSync(file, 'utf8')));
    for (const code of [option, ...codes]) if (sentences[code]) was[code] = sentences[code]; else delete was[code];
    writeFileSync(read, `${JSON.stringify(Object.fromEntries(Object.entries(was).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1)}\n`);
    process.exit();
  }
  if (!tree) throw new Error('Name the folder of the engine');
  if (option === '--write') writeFileSync(new URL('../src/test/engine-codes.json', import.meta.url), `${JSON.stringify(engineList(tree), null, 1)}\n`);
  else console.log(engineCodes(tree).join('\n'));
}
