// What the rehearsal of a move decides from what it saw. Nothing here talks to the app or to the disk.
//
// Every check gives a list of what is wrong. An empty list says that it looked at something and all of it was right, so a
// check that has nothing to look at gives a problem. `checks.test.mjs` feeds each of them an empty screen.

// Collects every check. A failed one does not stop the run, so that one hosted run names all that is wrong;
// the first one that failed is the one that the gate reports.
export class Checks {
  #step = 'start';
  failed = [];
  passed = 0;

  step(name) {
    this.#step = name;
    console.log(`==> ${name}`);
  }

  // Without a list nobody knows whether the check looked at anything.
  report(what, problems) {
    const list = Array.isArray(problems) ? problems : [`"${what}" gave no answer`];
    if (list.length === 0) {
      this.passed += 1;
      console.log(`    ok: ${what}`);
    }
    for (const problem of list) {
      this.failed.push({ step: this.#step, problem });
      console.log(`    WRONG: ${problem}`);
    }
  }

  // Something that this save or this computer does not have. It counts as no check that passed.
  skip(what, why) {
    console.log(`    NOT LOOKED AT: ${what}, because ${why}`);
  }

  stop(error) {
    this.failed.push({ step: this.#step, problem: error.message });
    console.log(`    STOPPED: ${error.message}`);
  }

  // Ends the run in the log. The exit code is 1 when something was wrong, and when nothing was checked.
  finish(what) {
    if (this.failed.length + this.passed === 0) this.stop(new Error('nothing was checked'));
    if (this.failed.length === 0) {
      console.log(`==> ${what}: ${this.passed} checks passed`);
      return 0;
    }
    const [first] = this.failed;
    console.log(`==> ${what}: ${this.failed.length} wrong, ${this.passed} checks passed`);
    for (const { step, problem } of this.failed) console.log(`    ${step}: ${problem}`);
    console.log(`::error::The first step that failed is "${first.step}": ${first.problem.split('\n')[0]}`);
    return 1;
  }
}

// ── The plan ───────────────────────────────────────────────────────────────────────────────────────────────────

const REPLACE = 'Need a replacement';
const YOURSELF = 'Get these yourself';
const ONE_TIME = 'Need the one-time setup';

// The groups in which a program needs no words of its own: the title says all.
const NEEDS_NO_WORDS = new Set(['Ready to install', ONE_TIME, 'Already here', 'Installed', 'Turned off']);

// Reads a plan, and stops at one with a gap. A field that is not there would switch its check off without a word.
export function readPlan(text) {
  const plan = JSON.parse(text);
  const gaps = [];
  const needs = (one, who, ...fields) => fields.forEach((field) => { if (!one[field] || one[field].length === 0) gaps.push(`${who} has no "${field}"`); });
  needs(plan, 'the plan', 'programs', 'settings');
  for (const program of plan.programs ?? []) {
    const who = program.winget ?? JSON.stringify(program);
    needs(program, who, 'kind', 'winget', 'name', 'before', 'after');
    if (program.before === REPLACE) needs(program, who, 'choose');
    else if (!NEEDS_NO_WORDS.has(program.before)) needs(program, who, 'says');
    if (program.choose && program.after === YOURSELF) needs(program, who, 'optionSays', 'saysAfterChoice');
    if (program.after === 'Installed') needs(program, who, 'installs');
    if (program.installs && !program.installs.flatpak) {
      needs(program.installs, `${who}, installs,`, 'command');
      needs(program, who, 'start');
      if (program.start && !program.start.prints && !program.start.makes) gaps.push(`${who}, start, has no "prints" and no "makes", so nothing shows that it worked`);
    }
  }
  for (const setting of plan.settings ?? []) {
    const who = `the settings of ${setting.name}`;
    needs(setting, who, 'name', 'windows', 'saved', 'says');
    if (setting.linux) needs(setting, who, 'earlier');
    if (setting.earlier === setting.saved) gaps.push(`${who}: "earlier" is the same as "saved", so nothing would show that they came`);
  }
  for (const [what, found] of [['program that comes from the save', (plan.programs ?? []).some(({ installs }) => installs)],
    ['settings that cross', (plan.settings ?? []).some(({ linux }) => linux)], ['settings that stay', (plan.settings ?? []).some(({ linux }) => !linux)]]) {
    if (!found) gaps.push(`the plan has no ${what}`);
  }
  if (gaps.length > 0) throw new Error(`the plan has gaps:\n${gaps.join('\n')}`);
  return plan;
}

// ── The screens ────────────────────────────────────────────────────────────────────────────────────────────────

const fits = ({ name }, text) => new RegExp(name).test(text);
const timesProblem = (winget, count) => `${winget} stands on the screen ${count} times`;

// The groups of a screen as one list, each row with the title of its group.
export const rowsOf = (groups) => groups.flatMap(({ title, rows }) => rows.map((row) => ({ ...row, group: title })));

// `counts`: the numbers below the apps. `programs`: what the save holds, when the rehearsal knows it.
// `at`: the field of the plan that names the group.
export function groupProblems({ groups, counts, programs, at }) {
  const rows = rowsOf(groups);
  const problems = [];
  if (rows.length === 0) problems.push('the screen shows no program');
  const places = new Map();
  for (const { key, name, group } of rows) places.set(key, [...(places.get(key) ?? []), `${name} in "${group}"`]);
  for (const list of places.values()) if (list.length > 1) problems.push(`a program stands more than once: ${list.join(', ')}`);
  const counted = counts.reduce((sum, count) => sum + count, 0);
  if (counted !== rows.length) problems.push(`the numbers below the apps make ${counted}, and the list has ${rows.length}`);
  for (const { name, group, says } of rows) {
    if (!NEEDS_NO_WORDS.has(group) && !says) problems.push(`${name} stands in "${group}", and nothing says why`);
  }
  if (!programs) return problems;

  for (const program of programs) {
    const own = rows.filter(({ name }) => fits(program, name));
    if (own.length !== 1) problems.push(timesProblem(program.winget, own.length));
    else if (!program[at]) problems.push(`the plan has no group "${at}" for ${program.winget}`);
    else if (own[0].group !== program[at]) problems.push(`${own[0].name} stands in "${own[0].group}", not in "${program[at]}"`);
  }
  for (const { name } of rows) if (!programs.some((program) => fits(program, name))) problems.push(`${name} is on the screen, and nobody saved it`);
  return problems;
}

// The words that a person has to find in the row of a program. `at`: the field of the plan that has them.
export function wordProblems(rows, programs, at) {
  const asked = programs.filter((program) => program[at]?.length > 0);
  if (asked.length === 0) return [`no program of the plan has "${at}", so no row was read for it`];
  return asked.flatMap((program) => {
    const row = rows.find(({ name }) => fits(program, name));
    return program[at].filter((words) => !row || !new RegExp(words, 'i').test(row.says))
      .map((words) => `the row of ${program.winget} does not say "${words}". It says: ${row ? row.says || 'nothing' : 'no such row'}`);
  });
}

// `question`: what the app asks before the one-time setup of a package manager, as `{ says, ways }`, or null. `agreed`: what
// it says after the yes. `rows`: the list before the yes.
export function oneTimeProblems({ question, agreed, rows }) {
  const count = rows.filter(({ group }) => group === ONE_TIME).length;
  if (count === 0) return ['no program waits for the one-time setup'];
  if (!question) return [`${count} need the one-time setup, and the app does not ask for it`];
  const [comes, needs, leave] = count === 1 ? ['1 app comes from it', '1 of these apps needs it', 'Leave that app out'] : [`${count} apps come from it`, `${count} of these apps need it`, 'Leave these apps out'];
  return [
    ...[comes, 'password'].filter((words) => !question.says.includes(words)).map((words) => `the question about the one-time setup does not say "${words}". It says: ${question.says}`),
    ...(question.ways.includes(leave) ? [] : [`the question about the one-time setup has no "${leave}". It has: ${question.ways.join(', ')}`]),
    ...[needs, 'password'].filter((words) => !agreed?.includes(words)).map((words) => `after the yes to the one-time setup the page does not say "${words}". It says: ${agreed || 'nothing'}`),
  ];
}

// `rows`: the list after the yes and after every choice. The person answers it once for all of them.
export const askedAgainProblems = (question, rows) => [
  ...(rows.length === 0 ? ['the screen shows no program'] : []),
  ...(question ? ['the app asks for the one-time setup again'] : []),
  ...rows.filter(({ group }) => group === ONE_TIME).map(({ name }) => `${name} waits for the one-time setup after the yes to it`),
];

// `asked`: every question that the app put, as `{ name, licence, marked, says }`: the program, whether it was about its
// licence, what was marked before the person did anything, and the words of the option that the person took.
export function questionProblems(asked, programs) {
  const problems = asked.flatMap(({ name, marked }) => marked.map((option) => `${option} is marked for ${name} before the person chose`));
  if (!programs) return problems.concat(asked.length === 0 ? ['the app put no question'] : []);
  const expected = programs.flatMap((program) => [...(program.choose ? [[program, false]] : []), ...(program.acceptLicence ? [[program, true]] : [])]);
  if (expected.length === 0) problems.push('the plan answers no question');
  for (const [program, isLicence] of expected) {
    const question = asked.find(({ name, licence }) => licence === isLicence && fits(program, name));
    if (!question) problems.push(`the app did not ask ${isLicence ? 'about the licence of' : 'what comes for'} ${program.winget}`);
    else if (!isLicence) problems.push(...(program.optionSays ?? []).filter((words) => !new RegExp(words, 'i').test(question.says)).map((words) => `the option for ${program.winget} does not say "${words}" before the choice. It says: ${question.says || 'nothing'}`));
  }
  return problems;
}

// `rows`: what stands behind "See them" of the settings, as `{ name, ticked, says }`. A row that cannot come has no tick.
export function settingProblems(rows, settings = []) {
  if (rows.length === 0) return ['the list of the settings is empty'];
  return settings.flatMap((setting) => {
    const { linux, says } = setting;
    const row = rows.find(({ name }) => fits(setting, name));
    if (!row) return [`the list of the settings has no row for ${setting.name}. It has: ${rows.map(({ name }) => name).join(', ')}`];
    return [
      linux && row.ticked !== true && `the settings of ${row.name} are not ticked, and they have to come along`,
      !linux && row.ticked !== null && `the settings of ${row.name} can be ticked, and they have to stay`,
      !new RegExp(says, 'i').test(row.says) && `the settings of ${row.name} do not say "${says}". They say: ${row.says || 'nothing'}`,
    ].filter(Boolean);
  });
}

export const headingProblems = (heading, wanted) => (heading && wanted.test(heading) ? [] : [`the screen is called "${heading ?? ''}", and not ${wanted}`]);

// What the line below the heading of a result says when nothing went wrong. Any other sentence is some trouble. What is left
// for the person can be an app that failed: its group says so, and `failedProblems` reads that.
const NO_TROUBLE = /^(The setup did all that you asked|You can undo this at any time|\d+ (thing is|things are|other is|others are) left for you|The other (one waits|\d+ wait) here until you choose|\d+ apps? did not come|\d+ (is|are) another app than before(, \d+ lacks? something that the old one had)?|\d+ lacks? something that the old one had)$/;

// After a run, `{ heading, line }`: the heading counts what came and what was here already, and the line has the rest.
export function resultProblems({ heading, line }, programs) {
  const usable = programs ? programs.filter(({ after }) => after === 'Installed' || after === 'Already here').length : '\\d+';
  if (usable === 0) return ['the plan brings no program'];
  return [
    ...headingProblems(heading, new RegExp(`^${usable} apps? (is|are) ready to use$`)),
    ...(line ?? '').replace(/\.$/, '').split('. ').filter((said) => !NO_TROUBLE.test(said)).map((said) => `below the heading the screen says "${said}"`),
  ];
}

// `label`: the button that installs.
export function labelProblems(label, programs) {
  const count = programs.filter(({ installs }) => installs).length;
  return count > 0 && new RegExp(`\\b${count} apps?$`).test(label ?? '') ? [] : [`the button says "${label ?? ''}", and the person said yes to ${count}`];
}

const FAILED = /problem|Didn.t install|Without an answer|Did not get|Not checked/;
export function failedProblems(rows) {
  if (!rows.some(({ group }) => group === 'Installed')) return ['the screen shows no installed program'];
  return rows.filter(({ group }) => FAILED.test(group)).map(({ name, group, says }) => `${name}: ${group}. ${says}`);
}

// After the second look at the same save: what the first run installed is here.
export function againProblems(first, again) {
  const installed = first.filter(({ group }) => group === 'Installed');
  if (installed.length === 0) return ['the first run installed nothing, so the second one shows nothing'];
  return installed.filter(({ key }) => !again.some((row) => row.key === key && /, already here\b/.test(row.spoken))).map(({ name }) => `${name} was installed, and the app does not find it`);
}

// After a second run.
export const installedTwice = (rows) => (rows.length === 0 ? ['the result shows no program'] : rows.filter(({ group }) => group === 'Installed').map(({ name }) => `${name} was installed once more`));

// ── The disk ───────────────────────────────────────────────────────────────────────────────────────────────────

// What is on the disk of one computer before and after something: `{ flatpaks, commands, menu, files }`, where the first
// three are lists and `files` has the text of a file, or null for one that is not there.
export function whatChanged(before, after) {
  const changes = [];
  for (const kind of ['flatpaks', 'commands', 'menu']) {
    changes.push(...after[kind].filter((one) => !before[kind].includes(one)).map((one) => `${one} came`));
    changes.push(...before[kind].filter((one) => !after[kind].includes(one)).map((one) => `${one} went`));
  }
  for (const file of new Set([...Object.keys(before.files), ...Object.keys(after.files)])) {
    const [then, now] = [before.files[file] ?? null, after.files[file] ?? null];
    if (then !== now) changes.push(then === null ? `${file} came` : now === null ? `${file} went` : `${file} is another one`);
  }
  return changes;
}

// The programs of the plan are on the disk. Without a plan the disk has at least something new.
export function installProblems(fresh, after, programs) {
  if (whatChanged(fresh, after).length === 0) return ['nothing came to the disk'];
  const wanted = programs?.filter(({ installs }) => installs) ?? [];
  if (programs && wanted.length === 0) return ['the plan installs nothing'];
  return wanted.map(({ installs }) => installs.flatpak ?? installs.command).filter((one) => ![...after.flatpaks, ...after.commands].includes(one)).map((one) => `${one} is not on the disk`);
}

// `which`: the field of the plan with the bytes that the file has to have now, "saved" or "earlier".
export function fileProblems(files, settings, which) {
  const crossing = settings.filter(({ linux }) => linux);
  if (crossing.length === 0) return ['the plan has no settings that cross'];
  return crossing.filter((setting) => typeof setting[which] !== 'string' || files[setting.linux] !== setting[which])
    .map(({ linux }) => `${linux} ${files[linux] === null || files[linux] === undefined ? 'is not there' : `has other bytes than "${which}": ${files[linux].slice(0, 300)}`}`);
}

// Between the first and the second run, and between the start and the end of an undo, nothing may differ. That says
// something only when the first run brought something.
export function sameProblems({ fresh, after, before, now, when }) {
  if (whatChanged(fresh, after).length === 0) return [`the setup brought nothing, so ${when} there is nothing to compare`];
  return whatChanged(before, now).map((change) => `${when}, ${change}`);
}

// `ends`: the title of the end of each undo. A setup of apps alone brought no settings that could go back.
export function undoProblems(ends) {
  if (ends.length === 0) return ['nothing was undone'];
  return ends.flatMap((end) => headingProblems(end, /^(Back to how it was|The apps are back to how they were)$/));
}

// ── The start of a program ─────────────────────────────────────────────────────────────────────────────────────

const CRASHES = new Set(['SIGSEGV', 'SIGABRT', 'SIGBUS', 'SIGILL', 'SIGFPE', 'SIGTRAP', 'SIGSYS']);
// A shell and a sandbox say 128 and the number of the signal.
const CRASH_CODES = new Set([132, 133, 134, 135, 136, 139, 159]);

// A program with a window has to live until it is asked to end, and then end without a crash.
// `asked`: it was still alive after the seconds that it had to live. `ended`: it ended when it was asked.
export function startProblems({ name, asked, ended, code, signal, says = '' }) {
  const how = signal ?? `code ${code}`;
  const tail = says.trim().split('\n').slice(-3).join(' | ');
  if (CRASHES.has(signal) || CRASH_CODES.has(code)) return [`${name} crashed (${how}). ${tail}`];
  if (!asked) return [`${name} ended by itself too early (${how}). ${tail}`];
  return ended ? [] : [`${name} did not end when it was asked to`];
}

// The processes that a starter opened and left: new ones whose program has the last part of its name in its file name.
export function openedBy(id, before, now) {
  const name = id.split('.').pop().toLowerCase();
  return now.filter(({ pid, says }) => !before.includes(pid) && says.split('\0')[0].split('/').pop().toLowerCase().startsWith(name)).map(({ pid }) => pid);
}

// `flatpaks`: what the setup brought. `entries`: the new ones of the menu, as `{ id, command }`.
export function menuProblems(flatpaks, entries) {
  const opens = entries.filter(({ command }) => command).map(({ id }) => id);
  if (opens.length === 0) return ['the menu has nothing new that a person can start'];
  return flatpaks.filter((id) => !opens.includes(id)).map((id) => `${id} is installed, and the menu has no entry that starts it`);
}

// The command of a menu entry, without the places for files. Null for an entry that a person does not see or that needs a terminal.
export function menuCommand(entry) {
  const main = entry.split(/^\[(?!Desktop Entry\])/m)[0];
  const value = (key) => new RegExp(`^${key}=(.*)$`, 'm').exec(main)?.[1].trim();
  if (['NoDisplay', 'Hidden', 'Terminal'].some((key) => value(key) === 'true')) return null;
  return value('Exec')?.replace(/%%|%[a-zA-Z]/g, (code) => (code === '%%' ? '%' : '')).trim() || null;
}

// ── The save ───────────────────────────────────────────────────────────────────────────────────────────────────

// `found`: for each program the names on the screen that fit it.
export const foundProblems = (programs, found) => (programs.length === 0 ? ['the plan has no program'] : programs.flatMap(({ winget }, at) => (found[at]?.length === 1 ? [] : [timesProblem(winget, found[at]?.length ?? 0)])));

// `contents`: the line below the name of the file. `sections`: the titles on the same page, and the names of the facts about the file.
export function receiptProblems(contents, sections, count) {
  return [
    (count === 0 || !contents?.startsWith(`${count} apps`)) && `the receipt says "${contents ?? ''}", and ${count} programs were ticked`,
    !sections.includes('Not in it') && 'the page has no "Not in it", so nothing shows that its sections were read',
    sections.includes('Left out, and still in the file') && 'the receipt names things that were left out and are still in the file',
  ].filter(Boolean);
}
