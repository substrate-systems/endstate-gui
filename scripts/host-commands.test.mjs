import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

/**
 * Every host command the frontend calls must exist in the desktop host (`generate_handler!` in
 * src-tauri/src/lib.rs) and in the dev bridge (src-tauri/engine-core/src/bridge.rs). A mocked host
 * answers any name, so only this check notices a call the real host does not have.
 */

// Commands that read Tauri state the dev bridge does not have. Each entry must stay a host command
// and stay absent from the bridge; the test fails when an entry goes stale.
const HOST_ONLY = {
  can_replace_appimage: 'asks Tauri which AppImage is running, and the dev bridge is not an installed app',
  clean_opened_saves: "works in the app's own local data folder, which only Tauri resolves",
  keep_opened_save_folder: "works in the app's own local data folder, which only Tauri resolves",
  make_opened_save_folder: "works in the app's own local data folder, which only Tauri resolves",
  remove_opened_save_folder: "works in the app's own local data folder, which only Tauri resolves",
  setup_destination_choices: "stores choices under the app's own data folder, which only Tauri resolves",
  take_opened_file_args: 'drains the launch arguments that the Tauri host parks before the window exists',
};

// The one place that forwards a name it did not write: it receives the command name as a parameter.
const FORWARDER = 'src/lib/tauri-bridge.ts';
// `httpInvoke` is the dev bridge's own transport: a literal name passed to it is a command too.
const INVOKERS = new Set(['invoke', 'safeInvoke', 'httpInvoke']);

/** A frontend source file: not a test file, and not under the test-helper folder `src/test/` (a sibling such as `src/test-utils.ts` is source). */
function isFrontendSource(path) {
  return /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path) && !path.startsWith(`${join('src', 'test')}${sep}`);
}

function sourceFiles(directory) {
  return readdirSync(directory, { recursive: true }).map((name) => join(directory, name)).filter(isFrontendSource);
}

function parse(path) {
  return ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

function calleeName(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return '';
}

/** The command names the frontend passes to `invoke`/`safeInvoke`, and the calls that pass a name it cannot read. */
function frontendCommands() {
  const names = new Map();
  const unreadable = [];
  for (const path of sourceFiles('src')) {
    const file = parse(path);
    const visit = (node) => {
      if (ts.isCallExpression(node) && INVOKERS.has(calleeName(node))) {
        const [name] = node.arguments;
        if (name && (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name))) {
          names.set(name.text, [...(names.get(name.text) ?? []), path]);
        } else if (path.replaceAll('\\', '/') !== FORWARDER) {
          const { line } = file.getLineAndCharacterOfPosition(node.getStart());
          unreadable.push(`${path}:${line + 1}`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return { names, unreadable };
}

/** The keys of the table of commands that have a web fallback. */
function webFallbackCommands() {
  const file = parse(FORWARDER);
  const keys = [];
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText() === 'WEB_FALLBACK_COMMANDS' && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      for (const property of node.initializer.properties) {
        if (ts.isPropertyAssignment(property) && (ts.isStringLiteral(property.name) || ts.isIdentifier(property.name))) keys.push(property.name.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return keys;
}

/** The names in `tauri::generate_handler![ a, b, c ]`: a plain list of function names. */
// Text slicing, not a Rust parser: no Rust parser runs in this Node test, and the self-check
// "the readers find the lists they read" fails loudly if lib.rs or bridge.rs change shape.
function hostCommands() {
  const source = readFileSync('src-tauri/src/lib.rs', 'utf8');
  const start = source.indexOf('generate_handler![');
  assert.ok(start >= 0, 'lib.rs has no generate_handler! list');
  const list = source.slice(start + 'generate_handler!['.length, source.indexOf(']', start));
  return list.split(',').map((name) => name.trim()).filter(Boolean);
}

/** The command names the dev bridge answers: the string literals that start each arm of its dispatch (`"a" | "b" =>`). */
function bridgeCommands() {
  const source = readFileSync('src-tauri/engine-core/src/bridge.rs', 'utf8');
  return [...source.matchAll(/^ {8}("[a-z0-9_]+"(?: \| "[a-z0-9_]+")*) =>/gm)].flatMap((match) => match[1].split(' | ').map((name) => name.slice(1, -1)));
}

test('only the test-helper folder and test files are left out of the scan', () => {
  assert.equal(isFrontendSource(join('src', 'test', 'test-utils.tsx')), false);
  assert.equal(isFrontendSource(join('src', 'lib', 'run-artifacts.test.ts')), false);
  assert.equal(isFrontendSource(join('src', 'test-commands.ts')), true);
  assert.equal(isFrontendSource(join('src', 'testing', 'host.ts')), true);
});

test('the readers find the lists they read', () => {
  const { names, unreadable } = frontendCommands();
  assert.ok(names.has('endstate_exec'), 'the frontend scan did not reach src/lib/engine-exec.ts');
  assert.ok(names.get('engine_is_running')?.some((path) => path.endsWith('http-bridge.ts')), 'the frontend scan did not read the httpInvoke call in src/lib/http-bridge.ts');
  assert.ok(hostCommands().includes('endstate_exec'), 'the host list was not read');
  assert.ok(bridgeCommands().includes('endstate_exec'), 'the bridge arms were not read');
  assert.ok(webFallbackCommands().includes('ensure_dir'), 'the web fallback table was not read');
  assert.deepEqual(unreadable, [], 'a command name that is not a string literal cannot be checked');
});

/** Each host command with its signature and its body: from its attribute to the end of the function at the start of a line. */
function hostCommandSources() {
  const source = readFileSync('src-tauri/src/lib.rs', 'utf8');
  return [...source.matchAll(/^#\[tauri::command(\(async\))?\]\n((?:pub )?(?:async )?fn (\w+)[\s\S]*?\n\})/gm)].map(([, isAsync, body, name]) => ({ name, body, isAsync: !!isAsync || /^(pub )?async fn/.test(body) }));
}

test('no host command waits for the engine on the thread of the window', () => {
  const commands = hostCommandSources();
  assert.deepEqual(commands.map(({ name }) => name).sort(), hostCommands().sort(), 'not every host command was read');
  // A plain command runs on the thread that also draws the window. An async one that waits by itself holds a thread that the others share.
  const waits = /run_engine_once\(|build_(bundled|engine)_command\(|Command::new\(|\.(output|status|wait|wait_with_output)\(\)/;
  const starting = commands.filter(({ body }) => waits.test(body));
  assert.ok(starting.some(({ name }) => name === 'endstate_exec') && starting.some(({ name }) => name === 'run_endstate_streaming'), 'the commands that start the engine were not found');
  assert.deepEqual(starting.filter(({ body, isAsync }) => !isAsync || !body.includes('spawn_blocking(')).map(({ name }) => name), []);
});

test('every host command the frontend calls exists in the desktop host', () => {
  const host = new Set(hostCommands());
  const { names } = frontendCommands();
  const missing = [...names].filter(([name]) => !host.has(name)).map(([name, files]) => `${name} (called in ${[...new Set(files)].join(', ')})`);
  assert.deepEqual(missing, [], 'the frontend calls commands the desktop host does not register');
});

test('every host command the frontend calls exists in the dev bridge, except those that need Tauri state', () => {
  const bridge = new Set(bridgeCommands());
  const { names } = frontendCommands();
  const missing = [...names.keys()].filter((name) => !bridge.has(name) && !(name in HOST_ONLY));
  assert.deepEqual(missing, [], 'the dev bridge cannot answer these calls');
});

test('every command with a web fallback is a host command', () => {
  const host = new Set(hostCommands());
  assert.deepEqual(webFallbackCommands().filter((name) => !host.has(name)), []);
});

test('the dev bridge answers only host commands, and a host-only exemption is still true', () => {
  const host = new Set(hostCommands());
  const bridge = new Set(bridgeCommands());
  assert.deepEqual([...bridge].filter((name) => !host.has(name)), [], 'the bridge answers commands the host does not have');
  for (const name of Object.keys(HOST_ONLY)) {
    assert.ok(host.has(name), `${name} is exempt from the bridge but is not a host command`);
    assert.ok(!bridge.has(name), `${name} is now in the bridge; remove its exemption`);
  }
});
