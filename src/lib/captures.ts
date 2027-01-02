/**
 * The captures: readable saves in a folder of the app, from which the files of the person are made. The page that holds
 * one decides how long it stays. What the app still has when it ends goes then (ending.rs), and after a crash at the
 * next start.
 */

import { invoke } from './tauri-bridge';

interface Capture {
  path: string;
  /** How the engine names the same file in its answer. */
  said?: string;
  /** How many runs write or read it now. */
  uses: number;
  /** The page said that it does not hold this one. Until then it stays, also when a run that read it has ended. */
  isLeft: boolean;
}

let captures: Capture[] = [];

const captureAt = (path: string) => captures.find((one) => one.path === path || one.said === path);

/** Runs a capture. `run` says where the file comes before the engine starts. After a failure none of it stays. */
export async function makeCapture<T extends { outputPath?: string }>(run: (at: (path: string) => void) => Promise<T>): Promise<T> {
  let mine: Capture | undefined;
  try {
    const answer = await run((path) => { mine = { path, uses: 1, isLeft: false }; captures.push(mine); });
    // The page that asked for it says next whether it holds it. What it said before did not know this one.
    if (mine) Object.assign(mine, { said: answer.outputPath, uses: mine.uses - 1, isLeft: false });
    return answer;
  } catch (error) {
    if (mine) {
      mine.uses -= 1;
      await remove(mine);
    }
    throw error;
  }
}

/** Runs something that reads this file, which stays for that time. Any other file is not looked after here. */
export async function readCapture<T>(path: string | undefined, run: () => Promise<T>): Promise<T> {
  const mine = path === undefined ? undefined : captureAt(path);
  if (!mine) return run();
  mine.uses += 1;
  try {
    return await run();
  } finally {
    mine.uses -= 1;
    await letGo(mine);
  }
}

/** The page holds these captures and no other. The others go, each at the end of the runs that use it. */
export async function holdCaptures(paths: readonly (string | undefined)[]): Promise<void> {
  for (const one of captures) one.isLeft = !paths.includes(one.path) && !(one.said !== undefined && paths.includes(one.said));
  await Promise.all(captures.map(letGo));
}

const letGo = async (one: Capture) => {
  if (one.uses === 0 && one.isLeft) await remove(one);
};

async function remove(one: Capture) {
  try {
    await invoke('delete_file_silent', { path: one.path });
    captures = captures.filter((other) => other !== one);
  } catch (error) {
    // It is asked again with the next one, and at the end of the app.
    console.warn('[captures] A capture stays for now:', error);
  }
}
