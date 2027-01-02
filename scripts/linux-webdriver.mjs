// A small W3C WebDriver client for the installed Linux app, plus the process helpers the install checks share.
//
// WebKitWebDriver (Ubuntu package webkit2gtk-driver) launches the app binary and talks to WebKitGTK. Tauri
// opens its automation hook when TAURI_WEBVIEW_AUTOMATION is "true", which release builds honour, so the
// app under test is the shipped binary with no test-only code. This module uses Node's own fetch: it adds
// no dependency, and tauri-driver would only proxy these same calls. On Windows the same client talks to
// msedgedriver, which drives WebView2; `windowsApp` below asks for the app as tauri-driver does.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf';

export const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

// Polls `check` until it returns something truthy and returns that value. The last error it threw
// goes into the timeout message, because a check that never succeeds usually names why. An error that
// `stopOn` accepts ends the wait at once.
export async function waitUntil(what, check, { timeoutMs = 60_000, intervalMs = 500, stopOn = () => false } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
      lastError = undefined;
    } catch (error) {
      if (stopOn(error)) throw error;
      lastError = error;
    }
    if (Date.now() >= deadline) {
      throw new Error(`Timed out after ${timeoutMs} ms waiting for ${what}${lastError ? `: ${lastError.message}` : ''}`);
    }
    await sleep(intervalMs);
  }
}

async function w3c(port, method, path, body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`WebDriver ${method} ${path} answered ${response.status} with no JSON: ${text.slice(0, 300)}`);
  }
  if (!response.ok || parsed.value?.error) {
    throw new Error(`WebDriver ${method} ${path} failed: ${parsed.value?.error ?? response.status} ${parsed.value?.message ?? ''}`.trim());
  }
  return parsed.value;
}

// A throwaway home for the app under test, so a run reads and writes none of the runner's own state. Returns the
// directory and the environment that points the app at it. An AppImage mounts itself through FUSE; where the
// runner has none, extract-and-run keeps the same AppImage environment without the mount.
export function hermeticHome() {
  const home = mkdtempSync(join(tmpdir(), 'app-home-'));
  const env = { HOME: home, NO_AT_BRIDGE: '1' };
  for (const [name, folder] of [['XDG_CONFIG_HOME', '.config'], ['XDG_DATA_HOME', '.local/share'], ['XDG_STATE_HOME', '.local/state'], ['XDG_CACHE_HOME', '.cache']]) {
    env[name] = join(home, folder);
    mkdirSync(env[name], { recursive: true });
  }
  if (!existsSync('/dev/fuse')) env.APPIMAGE_EXTRACT_AND_RUN = '1';
  return { home, env };
}

// Starts the driver on `port` with `env` on top of this process's environment. The driver starts the app,
// so the app inherits that environment, and HOME and the XDG paths in it decide where the app keeps its state.
export async function startDriver({ port, env = {}, command = 'WebKitWebDriver' }) {
  const child = spawn(command, [`--port=${port}`], {
    env: { ...process.env, TAURI_WEBVIEW_AUTOMATION: 'true', ...env },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const exited = new Promise(resolve => child.once('exit', resolve));
  await waitUntil(`${command} to answer /status`, async () => (await w3c(port, 'GET', '/status')).ready !== undefined, { timeoutMs: 30_000 });
  return {
    port,
    async stop() {
      child.kill('SIGTERM');
      await Promise.race([exited, sleep(5_000)]);
    },
  };
}

const linuxApp = (binary, args) => ({ browserName: 'wry', 'webkitgtk:browserOptions': { binary, args } });
export const windowsApp = (binary, args) => ({ browserName: 'webview2', 'ms:edgeChromium': true, 'ms:edgeOptions': { binary, args } });

export class AppSession {
  #port;
  #id;

  constructor(port, id) {
    this.#port = port;
    this.#id = id;
  }

  // `binary` is the installed app or the AppImage. `browserName` only has to be a name the driver accepts.
  static async launch(driver, { binary, args = [], capabilities = linuxApp }) {
    const created = await w3c(driver.port, 'POST', '/session', { capabilities: { alwaysMatch: capabilities(binary, args) } });
    return new AppSession(driver.port, created.sessionId);
  }

  #call(method, path, body) {
    return w3c(this.#port, method, `/session/${this.#id}${path}`, body);
  }

  // The first element for a CSS selector or XPath expression, or null.
  async find(using, value) {
    const found = await this.#call('POST', '/elements', { using, value });
    return found.length > 0 ? found[0][ELEMENT_KEY] : null;
  }

  testId(id) {
    return this.find('css selector', `[data-testid="${id}"]`);
  }

  button(label) {
    return this.find('xpath', `//button[normalize-space(.)="${label}"]`);
  }

  click(element) {
    return this.#call('POST', `/element/${element}/click`, {});
  }

  // Types into a field, key by key.
  type(element, text) {
    return this.#call('POST', `/element/${element}/value`, { text });
  }

  text(element) {
    return this.#call('GET', `/element/${element}/text`);
  }

  // Runs a script in the page and returns its result. Use it to read a screen, never to press something.
  read(script, ...args) {
    return this.#call('POST', '/execute/sync', { script, args });
  }

  // The first element that a script in the page returns, or null.
  async findBy(script, ...args) {
    return (await this.read(script, ...args))?.[ELEMENT_KEY] ?? null;
  }

  // The visible text of the whole page, for assertions that name no element.
  pageText() {
    return this.read('return document.body.innerText;');
  }

  // The keys go to what has the focus, as those of a person do.
  async press(key) {
    const actions = [{ type: 'keyDown', value: key }, { type: 'keyUp', value: key }];
    await this.#call('POST', '/actions', { actions: [{ type: 'key', id: 'keyboard', actions }] });
  }

  // A picture of the window as PNG bytes.
  async screenshot() {
    return Buffer.from(await this.#call('GET', '/screenshot'), 'base64');
  }

  // Waits until the page shows one of the `done` texts and returns it. A `failed` text ends the wait at once, so a
  // screen that reports a failure does not run to the timeout. Each text is a string or a RegExp.
  async waitForText(what, { done, failed = [], timeoutMs = 60_000 }) {
    const shows = (page, wanted) => wanted.find(text => (typeof text === 'string' ? page.includes(text) : text.test(page)));
    let page = '';
    const matched = await waitUntil(what, async () => {
      page = await this.pageText();
      const failure = shows(page, failed);
      if (failure) throw Object.assign(new Error(`the page reports "${failure}" while waiting for ${what}`), { final: true });
      return shows(page, done);
    }, { timeoutMs, intervalMs: 1_000, stopOn: error => error.final === true }).catch(error => {
      throw new Error(`${error.message}\npage text:\n${page.slice(0, 1500)}`);
    });
    return matched;
  }

  // Runs one of the app's own IPC commands, the way its screens do, and returns the command's result.
  async invoke(command, args = {}) {
    const answer = await this.#call('POST', '/execute/async', {
      script: 'const [command, args, done] = arguments;'
        + 'window.__TAURI_INTERNALS__.invoke(command, args).then(value => done({ ok: true, value }), error => done({ ok: false, error: String(error) }));',
      args: [command, args],
    });
    if (!answer.ok) throw new Error(`${command} failed: ${answer.error}`);
    return answer.value;
  }

  async quit() {
    await this.#call('DELETE', '').catch(() => {});
  }
}

export async function sha256File(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

// Whether the process is alive. A zombie has ended and keeps only its table entry, so it does not count.
export function isRunning(pid) {
  try {
    return readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '')[0] !== 'Z';
  } catch {
    return false;
  }
}

// Every live process whose kernel name is `name`. The kernel truncates a name to 15 characters.
export function processesNamed(name) {
  const found = [];
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      if (isRunning(entry) && readFileSync(`/proc/${entry}/comm`, 'utf8').trim() === name) found.push(Number(entry));
    } catch {
      // The process ended while this scan ran.
    }
  }
  return found;
}

// What a running process runs: a hash of the executable the kernel mapped, and the path it came from.
// A package upgrade replaces the file, so the running image and the file on disk can differ.
export async function runningImage(pid) {
  return { path: readlinkSync(`/proc/${pid}/exe`), sha256: await sha256File(`/proc/${pid}/exe`) };
}
