/**
 * The programs that Windows names while the engine still looks. The answer can lack one, for example when no package
 * manager knows it. A person has seen it by then, so it stays on the screen. It counts as an app on
 * this computer, and in nothing else, because the engine says nothing else about it.
 */

import type { ScanAnswer, ScannedApp } from './manage-answer';

export interface Program {
  name: string;
  icon?: string;
  maker?: string;
  version?: string;
}

const lower = (text: string) => text.toLowerCase();

const plains = new Map<string, string>();

/** A name without what stands in brackets, its version and the words for a processor. "Example Mixer 2.1 (x64)" is "example mixer". */
function plain(name: string): string {
  let text = plains.get(name);
  if (text === undefined) {
    // Each name is compared with some hundred others, and more names than this are of older looks.
    if (plains.size > 5000) plains.clear();
    plains.set(name, text = plainOf(name));
  }
  return text;
}

const plainOf = (name: string) => lower(name)
  .replace(/\([^)]*\)/g, ' ')
  .replace(/(?<![\p{L}\p{N}])(v?\d+(\.\d+)+|x64|x86|arm64|(32|64)[- ]bit)(?![\p{L}\p{N}])/gu, ' ')
  .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
  .trim();

/** The words of one name stand in the other one. */
const isWithin = (one: string, other: string) => !!one && !!other && (` ${one} `.includes(` ${other} `) || ` ${other} `.includes(` ${one} `));

/** Whether a program is an app of the answer under another name, the most certain sign first. */
const SIGNS: Array<(app: ScannedApp, program: Program) => boolean> = [
  (app, program) => lower(app.name) === lower(program.name),
  (app, program) => !!plain(app.name) && plain(app.name) === plain(program.name),
  (app, program) => !!app.version && app.version === program.version && isWithin(plain(app.name), plain(program.name)),
];

export const isProgramOf = (app: ScannedApp, program: Program): boolean => SIGNS.some((isOne) => isOne(app, program));

/**
 * The answer with an icon for each app whose program had one, and with the programs that it lacks.
 * `iconBefore`: the icon that an app had on the screen before this look.
 */
export function withPrograms(answer: ScanAnswer, seen: Iterable<Program>, iconBefore: (app: ScannedApp) => string | undefined = () => undefined): ScanAnswer {
  const left = new Set(seen);
  const programOf = new Map<ScannedApp, Program>();
  for (const isOne of SIGNS) {
    for (const app of answer.apps) {
      if (app.change === 'gone' || programOf.has(app)) continue;
      const program = [...left].find((program) => isOne(app, program));
      if (!program) continue;
      programOf.set(app, program);
      left.delete(program);
    }
  }
  return {
    ...answer,
    apps: answer.apps.map((app) => {
      const icon = app.icon ?? programOf.get(app)?.icon ?? iconBefore(app);
      return icon ? { ...app, icon } : app;
    }),
    programs: [...left],
  };
}
