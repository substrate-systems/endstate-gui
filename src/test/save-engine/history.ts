/**
 * What happened on the way to a save, and nothing else: what the person pressed, what each look found, and
 * what the invented computer has. From these alone it works out what the file would hold before and after a
 * look, and it judges each line of the screen as true or false. It shares no code with the screen, and it
 * takes nothing from the screen but the words on the button that the person presses.
 */

import type { CapturedApp } from '@/types';
import { asLine } from '../../lib/setup-text';
import { readSave, type SaidOfSave } from '../save-sentences';
import type { Answer, Computer } from './stand-in';

// ── What an answer has ───────────────────────────────────────────────────

const SOURCES: Record<string, string> = { winget: 'Winget', msstore: 'Microsoft Store', chocolatey: 'Chocolatey', flatpak: 'Flatpak' };
export const packageOf = (app: CapturedApp) => app.excludeId!.replace(/^\w+:/, '');
/** An entry of the list of installed programs is no package, and only its name tells it apart. */
export const hasPackage = (app: CapturedApp) => !app.excludeId!.startsWith('uninstall_list:');
/** What the screen can call it. */
export const wordsOf = (app: CapturedApp): string[] => [`${app.name} (${packageOf(app)})`, ...(hasPackage(app) ? [`${app.name} from ${SOURCES[app.source!]}`] : []), app.name!];

export const filesOf = (answer: Answer, module: string) => answer.configModules?.find((one) => one.id === module)?.filesCaptured ?? 0;
export const preferencesIn = (answer: Answer, module: string) => [...answer.appsIncluded.flatMap((app) => app.settingIdsByModule?.[module] ?? []), ...(answer.modulesWithoutApp.find((one) => one.id === module)?.settingIds ?? [])];
/** The preferences that an app brings, also those of another app that stay with it. */
export const broughtBy = (app: CapturedApp, module: string) => [...(app.settingIdsByModule?.[module] ?? []), ...(app.keepsSettingIds?.[module] ?? [])];
export const holds = (answer: Answer, module: string) => filesOf(answer, module) + preferencesIn(answer, module).length;
export const cannotRead = (answer: Answer, module: string) => (answer.warnings ?? []).some((warning) => warning.moduleId === module && (warning.code === 'settings_not_saved' || warning.code === 'setting_unreadable'));
const hasNoFile = (answer: Answer, module: string) => !!answer.configModules?.some((one) => one.id === module && one.reason === 'not_found');
/** The group has no files, and a preference of it cannot be read. */
const isUnreadAlone = (answer: Answer, module: string) => cannotRead(answer, module) && hasNoFile(answer, module);
/** The answer says that the settings are on this computer. */
export const isHere = (answer: Answer, module: string) => holds(answer, module) > 0 || cannotRead(answer, module);
const groupsIn = (answer: Answer) => [...new Set([...answer.appsIncluded.flatMap((app) => app.moduleIds!), ...answer.modulesWithoutApp.map(({ id }) => id)])].filter((id) => isHere(answer, id));
const isAllRead = (answer: Answer) => !(answer.warnings ?? []).some(({ code }) => code === 'capture_source_unavailable') && !(answer.discovery?.unresolved ?? []).some((item) => !item.package);

/** Whether a package or an entry with one of these names is there, also when its list cannot be read. */
function isOnComputer({ winget = [], msstore = [], choco = [], list = [], flatpak = [], apt = [] }: Computer, names: Iterable<string>): boolean {
  const there = new Set([
    ...Object.entries({ winget, msstore, chocolatey: choco, uninstall_list: list, flatpak }).flatMap(([manager, all]) => all.map(([ref]) => `${manager}:${ref}`)),
    ...apt.map((name) => `apt:${name}`),
  ]);
  return [...names].some((name) => there.has(name));
}

// ── The things of the looks ──────────────────────────────────────────────

export interface App {
  ids: Set<string>;
  /** The id in the last look that had it. */
  last: string;
  names: Set<string>;
  words: Set<string>;
  /** Its words in the last look that had it. */
  lastWords: Set<string>;
  /** The person left it out. */
  isOut: boolean;
  isHere: boolean;
  /** It was in a look, and the person still expects a word about it when it is not in the next one. */
  isExpected: boolean;
  /** The screen said that it is no longer on the computer. */
  isTold: boolean;
  /** The groups of settings that it brought in the last look that had it. */
  brought: Set<string>;
}

/** The files or one preference of a group, as the last look that had it found it. */
interface Part { key: string; group: string; title: string; by: App[]; isAlone: boolean; /** What the save had of it since the person wants it. */ had: number; /** Of the group, only a preference could not be read. */ isUnread: boolean }
/** A part that a look put into the save or took out of it, with the left-out apps that brought it before. */
interface Move { part: Part; from: App[] }

const overlaps = (one: Set<string>, other: Iterable<string>) => [...other].some((name) => one.has(name));
const unique = <T>(all: readonly T[]) => [...new Set(all)];

export class History {
  apps: App[] = [];
  /** The groups of settings that the person switched off. */
  off = new Set<string>();
  look!: Answer;
  computer!: Computer;
  private parts = new Map<string, Part>();
  private ins: Move[] = [];
  private outs: Move[] = [];
  /** Left-out apps that are not here, with all that they became. */
  private became = new Map<App, Set<App>>();
  /** Apps that the last look had as others, which are left out. */
  private replaced: Array<{ app: App; heirs: App[] }> = [];
  /** Left-out apps that are a part of another one since the last look. */
  private inside: Array<{ app: App; others: App[] }> = [];
  private told = new Set<string>();
  /** What the screen called gone since the last look. */
  private saidGone = new Set<App | string>();

  // ── What the file holds ──

  /** One group is in the file when it is not switched off, and an app that has it is saved. */
  private isIn = ({ group, by, isAlone }: Part) => !this.off.has(group) && (isAlone || by.some((app) => !app.isOut));
  of = (app: CapturedApp) => this.apps.find((one) => one.isHere && one.last === app.excludeId)!;

  /** The file would have something of this group. */
  isSaved = (group: string) => [...this.parts.values()].some((part) => part.group === group && this.isIn(part) && this.amountIn(part, this.look) > 0);

  private partsOf(answer: Answer, of: (app: CapturedApp) => App): Map<string, Part> {
    const found = new Map<string, Part>();
    for (const group of groupsIn(answer)) {
      const rows = answer.appsIncluded.filter((app) => app.moduleIds!.includes(group));
      const isAlone = rows.length === 0;
      const title = [...answer.modulesWithoutApp, ...(answer.configModules ?? [])].find((one) => one.id === group)?.displayName ?? '';
      const add = (key: string, by: CapturedApp[], had: number) => found.set(`${group} ${key}`, { key: `${group} ${key}`, group, title, by: by.map(of), isAlone, had, isUnread: cannotRead(answer, group) && !(answer.warnings ?? []).some(({ moduleId, code }) => moduleId === group && code === 'settings_not_saved') });
      if (isUnreadAlone(answer, group)) add('preferences that cannot be read', rows, 0);
      else if (filesOf(answer, group) > 0 || cannotRead(answer, group)) add('files', rows, filesOf(answer, group));
      for (const one of preferencesIn(answer, group)) add(one, rows.filter((app) => broughtBy(app, group).includes(one)), 1);
    }
    return found;
  }

  find(app: CapturedApp, answer: Answer): App | undefined {
    const had = this.apps.filter((one) => one.ids.has(app.excludeId!));
    const byId = had.find((one) => one.last === app.excludeId);
    if (byId) return byId;
    // It is no app twice: when another one of the answer has an id that this app had too, the last id decides.
    if (had.length > 0) return had.length === 1 && !answer.appsIncluded.some((other) => other !== app && had[0].ids.has(other.excludeId!)) ? had[0] : undefined;
    const byName = this.apps.filter((one) => overlaps(one.names, app.names!));
    const isFree = byName.length === 1 && !answer.appsIncluded.some((other) => other !== app && (byName[0].ids.has(other.excludeId!) || overlaps(byName[0].names, other.names!)));
    return isFree ? byName[0] : undefined;
  }

  // ── A look ──

  sees(answer: Answer, computer: Computer) {
    // The last look had these as a part of a saved app, although the person left them out.
    const parts = this.apps.filter((app) => app.isOut && !app.isHere && this.look.appsIncluded.some((one) => !this.of(one).isOut && overlaps(app.ids, one.names!)));
    [this.look, this.computer] = [answer, computer];
    for (const one of this.saidGone) if (typeof one === 'string') this.told.add(one); else one.isTold = true;
    this.saidGone.clear();
    const expected = this.apps.filter((app) => app.isExpected);
    const found = answer.appsIncluded.map((app) => [app, this.find(app, answer)] as const);
    for (const app of this.apps) app.isHere = false;
    const now = found.map(([answered, known]) => {
      const app = known ?? { ids: new Set(), last: '', names: new Set(), words: new Set(), lastWords: new Set(), isOut: false, isHere: true, isExpected: true, isTold: false, brought: new Set() };
      if (!known) this.apps.push(app);
      app.last = answered.excludeId!;
      app.ids.add(app.last);
      answered.names!.forEach((name) => app.names.add(name));
      app.lastWords = new Set(wordsOf(answered));
      app.lastWords.forEach((name) => app.words.add(name));
      return Object.assign(app, { isHere: true, isTold: false, brought: new Set(answered.moduleIds!.filter((id) => filesOf(answer, id) > 0 || broughtBy(answered, id).length > 0)) });
    });

    // What the file would have had: each part as it was last seen, with the choices of now.
    const wasIn = new Map([...this.parts.values()].map((part) => [part.key, this.isIn(part)]));
    [this.replaced, this.inside] = [[], []];
    for (const app of this.apps.filter((one) => one.isHere)) this.became.delete(app);
    const wanted: Array<{ app: App; heirs: App[] }> = [];
    for (const app of [...expected.filter((one) => !one.isHere), ...this.became.keys()]) {
      const heirs = found.map(([one], index) => ({ one, app: now[index] })).filter((row) => !expected.includes(row.app) && overlaps(app.names, row.one.names!)).map((row) => row.app);
      if (heirs.length > 0) app.isExpected = false;
      // It is on the computer as a part of another app.
      if (!app.isOut && found.some(([one], index) => !now[index].isOut && overlaps(app.ids, one.names!))) app.isExpected = false;
      // The same of a left-out app. The person did not choose this for the other one.
      const others = now.filter((_, index) => overlaps(app.ids, found[index][0].names!));
      if (heirs.length === 0 && app.isOut && app.isExpected && others.length > 0) { app.isExpected = false; this.inside.push({ app, others }); }
      if (heirs.length > 0 && !app.isOut) wanted.push({ app, heirs });
      if (heirs.length > 0 && app.isOut) {
        heirs.forEach((heir) => { heir.isOut = true; });
        this.replaced.push({ app, heirs });
        this.became.set(app, new Set([...(this.became.get(app) ?? []), ...heirs]));
      }
    }
    // It is here, and something that it was before is here beside it.
    for (const app of this.apps.filter((one) => one.isHere && one.isOut && expected.includes(one))) {
      const heirs = found.filter(([one, known]) => !(known && (known === app || expected.includes(known))) && overlaps(app.names, one.names!)).map(([one]) => this.apps.find((other) => other.isHere && other.last === one.excludeId)!);
      if (heirs.length > 0) { heirs.forEach((heir) => { heir.isOut = true; }); this.replaced.push({ app, heirs }); }
    }
    // A choice that is older than the wish for the app does not leave it out without a word.
    for (const { app, heirs } of wanted) if (heirs.some((heir) => heir.isOut)) this.replaced.push({ app, heirs: heirs.filter((heir) => heir.isOut) });
    // Such a part stands alone again, so it is not in the save any more.
    for (const app of parts) if (app.isHere && app.isOut && !this.replaced.some(({ heirs }) => heirs.includes(app))) this.replaced.push({ app, heirs: [app] });
    for (const app of now) app.isExpected = true;

    [this.ins, this.outs] = [[], []];
    for (const [key, part] of this.partsOf(answer, this.of)) {
      this.told.delete(part.group);
      const old = this.parts.get(key);
      const [before, after] = [wasIn.get(key), this.isIn(part)];
      if (old && !before && after && part.had === 0) continue;
      if (old && before && after) part.had = Math.max(part.had, old.had);
      if (old && !before && after) this.ins.push({ part, from: old.by.filter((app) => app.isOut) });
      if (old && before && !after && old.had > 0) this.outs.push({ part, from: [] });
      this.parts.set(key, part);
    }
  }

  // ── What is not in the look ──

  /** Left-out apps that are not in the look, and that no other app stands for. */
  awayApps = () => this.apps.filter((app) => app.isOut && !app.isHere && app.isExpected);
  /** Switched-off groups that the look does not have. */
  awayGroups = () => unique([...this.parts.values()].map((part) => part.group)).filter((group) => this.off.has(group) && !isHere(this.look, group));
  private amountIn = ({ key, group }: Part, answer: Answer) => (key.endsWith(' files') ? filesOf(answer, group) : preferencesIn(answer, group).filter((one) => key === `${group} ${one}`).length);
  /** Wanted parts that an answer does not have, or has less of. The tile of a group that cannot be read says it. */
  private lacking = (answer: Answer) => [...this.parts.values()].filter((part) => {
    if (!this.isIn(part) || (cannotRead(answer, part.group) && this.hasTile(part.group, answer))) return false;
    // Files that could never be read can be gone while a preference of the group is still here.
    const isNoFile = part.key.endsWith(' files') && hasNoFile(answer, part.group);
    return this.amountIn(part, answer) < part.had || (part.had === 0 && (isNoFile || !isHere(answer, part.group)) && !this.isUnset(part, answer));
  });
  /** Of a saved app, or of settings without an app. */
  private hasTile = (group: string, answer: Answer) => { const apps = answer.appsIncluded.filter((app) => app.moduleIds!.includes(group)); return apps.length === 0 || apps.some((app) => !this.find(app, answer)?.isOut); };
  /** The same apps are here, and no answer says any more that a preference of theirs cannot be read. So nothing is set. */
  private isUnset = ({ group, by, isUnread }: Part, answer: Answer) => isUnread && !isHere(answer, group) && by.length > 0 && by.every((app) => answer.appsIncluded.some((one) => this.find(one, answer) === app));
  /** A wanted app that is in no saved app, also when it is a part of one that is left out. */
  private isMissing = (app: App, answer: Answer) => !app.isOut && !app.isHere && app.isExpected && !answer.appsIncluded.some((one) => {
    const known = this.find(one, answer);
    // An app that stood beside it before is this one only when it has its id.
    return known === app || (!known?.isOut && overlaps(known ? app.ids : app.names, one.names!));
  });

  private groupWords = (group: string): string[] => {
    const parts = [...this.parts.values()].filter((part) => part.group === group);
    return parts.flatMap((part) => (part.isAlone ? [`Settings of ${part.title}`] : part.by.flatMap((app) => [...app.words].map((word) => `Settings of ${word}`))));
  };
  /** What a list of losses has to name: each app, and each group, each time with the words that fit. */
  losses(answer: Answer): string[][] {
    const withSettings = (word: string) => [`${word} and its settings`, `${word} and some of its settings`];
    return [
      ...this.apps.filter((app) => this.isMissing(app, answer)).map((app) => [...app.words].flatMap((word) => [word, ...withSettings(word)])),
      ...unique(this.lacking(answer).filter((part) => part.had > 0).map((part) => part.group))
        .map((group) => this.groupWords(group).flatMap((words) => [words, words.replace('Settings', 'Some settings'), ...withSettings(words.replace('Settings of ', ''))])),
    ];
  }

  /** Settings that could never be read, and that are not there any more. */
  hasUnreadLoss = (answer: Answer) => this.lacking(answer).some((part) => part.had === 0);

  // ── What the person does ──

  toggleApp(app: App) { app.isOut = !app.isOut; if (!app.isOut) this.isWantedNow([app]); }
  /** The newest press wins: who saves all that an app became wants that app. */
  private isWantedNow(pressed: readonly App[]) {
    for (const [app, heirs] of this.became) {
      if (!app.isOut || !pressed.some((one) => heirs.has(one)) || [...heirs].some((one) => one.isOut)) continue;
      app.isOut = false;
      this.isWantedNow([app]);
    }
  }
  toggleGroups(groups: readonly string[], on: boolean) { for (const group of groups) if (on) this.off.delete(group); else this.off.add(group); }
  /** "That’s right" takes back what is expected of a thing that is not here. */
  accept() {
    for (const app of this.apps) if (this.isMissing(app, this.look)) app.isExpected = false;
    for (const part of this.lacking(this.look)) if (this.amountIn(part, this.look) > 0 || cannotRead(this.look, part.group)) part.had = this.amountIn(part, this.look); else this.parts.delete(part.key);
  }
  /** A press on the button of a line does what the line says, to the things that it names. */
  presses(text: string) {
    const said = readSave('line', text)!;
    if (said.kind === 'away') {
      // What the screen called gone before is not in a line about what can come back.
      const apps = this.awayApps().filter((app) => !app.isTold && !this.saidGone.has(app) && said.names.some((name) => app.words.has(name)));
      const groups = this.awayGroups().filter((group) => said.names.some((name) => this.groupWords(group).includes(name)));
      apps.forEach((app) => { app.isOut = false; });
      this.isWantedNow(apps);
      this.toggleGroups(groups, true);
    } else if (said.kind === 'out') {
      const apps = said.names.flatMap(this.hereAs);
      apps.forEach((app) => { app.isOut = false; });
      this.isWantedNow(apps);
    } else if (said.kind === 'inside') said.names.flatMap(this.hereAs).forEach((app) => { app.isOut = true; });
    else if (said.kind === 'in') this.toggleGroups(this.movesInto(said.names).map(({ part }) => part.group), false);
  }
  private movesInto = (names: readonly string[]) => this.ins.filter(({ part }) => names.some((name) => (part.isAlone ? name === part.title : part.by.some((app) => !app.isOut && app.words.has(name)))));

  // ── The judge ──

  /** Gives each false line, and each thing that no line says. After a press only the lines have to be true. */
  judge(lines: readonly string[], isNewLook: boolean, buttons: Readonly<Record<string, string>>): string[] {
    const wrong: string[] = [];
    const must = (is: boolean, what: string) => { if (!is) wrong.push(what); };
    const said = lines.map((text) => ({ text, ...readSave('line', text) }));
    const { look, computer } = this;
    const named = { gone: [] as string[], waiting: [] as string[], lost: [] as string[] };

    for (const { text, kind, names = [], isGone, isBack, hasSettings, isSome, from = [] } of said) {
      must(asLine(text) === text, `not one rule for the stops: ${text}`);
      if (kind) must(new Set(names).size === names.length && new Set(from).size === from.length, `a name twice: ${text}`);
      const isOne = names.length === 1 && !/ettings( of |$)/.test(names[0]);
      if (kind) must(this.isRightButton(buttons[text], kind, !!isGone, isOne, names), `the button "${buttons[text]}" on: ${text}`);
      const appsOf = (name: string, all = this.apps) => all.filter((app) => app.words.has(name));
      if (!kind) must(!/left out|Endstate found|in the save now/.test(text), `it is a line of no kind: ${text}`);
      if (kind === 'away') for (const name of names) {
        named[isGone ? 'gone' : 'waiting'].push(name);
        // One that the screen called gone at an earlier look has no line any more. Of two, it is the one that had this name last.
        const those = appsOf(name, this.awayApps());
        const untold = those.filter((one) => !one.isTold);
        const app = untold.find((one) => one.lastWords.has(name)) ?? untold[0] ?? those[0];
        // Two groups of one app have the same words.
        const groups = this.awayGroups().filter((one) => this.groupWords(one).includes(name));
        must(!said.some((other) => other.kind === 'away' && other.text !== text && other.names!.includes(name)), `another line about ${name}: ${text}`);
        must(!!app || groups.length > 0, `${name} is not left out and away: ${text}`);
        if (app && isGone) { must(!isOnComputer(computer, this.ownNames(app)), `${name} is on this computer: ${text}`); this.say(app); }
        if (app && !isGone) must(!isAllRead(look) || this.canHide(app) || isOnComputer(computer, app.names), `the look shows that ${name} is gone: ${text}`);
        if (!app && groups.length > 0 && !isGone) must(groups.some((group) => !this.isShownGone(group)), `the look shows that ${name} are gone: ${text}`);
        if (!app && groups.length > 0 && isGone) {
          const gone = groups.filter((group) => !this.hasSettings(group));
          must(gone.length === groups.length, `${name} are on this computer: ${text}`);
          gone.forEach((group) => this.saidGone.add(group));
        }
      }
      if (kind === 'lost') {
        const lacks = this.lacking(look);
        let isAllGone = true;
        for (const name of names) {
          named.lost.push(name);
          const [, word, some] = /^(.*?)(?: and (some of )?its settings)?$/.exec(name)!;
          const apps = appsOf(word).filter((app) => this.isMissing(app, look));
          const isSettings = /^(Some s|S)ettings of /.test(name);
          const groups = lacks.filter((part) => (isSettings ? this.groupWords(part.group).includes(name.replace(/^Some s/, 'S')) : part.by.some((app) => apps.includes(app)))).map((part) => part.group);
          must(isSettings ? groups.length > 0 : apps.length > 0, `${name} is no loss: ${text}`);
          must(!isSettings || lacks.some((part) => groups.includes(part.group) && (part.isAlone || part.by.some((app) => !app.isOut && [...app.words].some((one) => name.endsWith(` ${one}`))))), `the app that ${name} names is left out: ${text}`);
          if (word !== name) must(groups.length > 0, `the settings of ${word} are no loss: ${text}`);
          if (word !== name || isSettings) must((!!some || name.startsWith('Some')) === groups.some((group) => isHere(look, group)), `all or some: ${text}`);
          if (isGone) must(!apps.some((app) => isOnComputer(computer, this.ownNames(app))) && !groups.some((group) => this.hasSettings(group, lacks)), `${name} is on this computer: ${text}`);
          if (isGone) [...apps, ...groups].forEach(this.say);
          isAllGone &&= apps.every((app) => isAllRead(look) && !this.canHide(app) && !isOnComputer(computer, app.names)) && groups.every((group) => this.isShownGone(group, lacks));
        }
        must(isGone || !isAllGone, `the look shows that all of it is gone: ${text}`);
      }
      if (kind === 'out') {
        const apps = names.map((name) => this.hereAs(name)[0]);
        must(apps.every((app) => app?.isOut), `not all of them are here and left out: ${text}`);
        for (const name of from) must(this.replaced.some(({ app, heirs }) => app.words.has(name) && apps.every((one) => heirs.includes(one))), `${name} is not back as these: ${text}`);
        const left = this.outs.filter(({ part }) => !this.off.has(part.group) && !this.isIn(part) && apps.every((app) => part.by.includes(app)));
        must((hasSettings && !isBack) || this.replaced.some(({ heirs }) => apps.every((one) => heirs.includes(one))), `none of them is back: ${text}`);
        if (hasSettings) must(left.length > 0, `their settings did not leave the file: ${text}`);
        if (hasSettings && !isSome) must(![...this.parts.values()].some((part) => apps.some((app) => part.by.includes(app)) && this.isIn(part) && this.amountIn(part, look) > 0), `some of their settings are in the file: ${text}`);
      }
      if (kind === 'inside') must(this.inside.some(({ app, others }) => app.words.has(from[0]) && others.every((one) => !one.isOut && names.some((name) => this.hereAs(name).includes(one))) && others.length === names.length), `it is no part of a saved app: ${text}`);
      if (kind === 'in') {
        const moves = this.movesInto(names).filter(({ part }) => this.isIn(part));
        must(names.every((name) => this.movesInto([name]).some((move) => moves.includes(move))), `they did not come into the file: ${text}`);
        must(from.every((name) => moves.some((move) => appsOf(name, move.from).length > 0)), `they were not left out with these: ${text}`);
        if (!isSome) must([...this.parts.values()].every((part) => !this.isIn(part) || this.amountIn(part, look) === 0 || this.ins.some((move) => move.part === part) || !names.some((name) => part.by.some((app) => app.isHere && app.words.has(name)) || (part.isAlone && name === part.title))), `some of them were in the file before: ${text}`);
      }
    }

    for (const words of this.losses(look)) must(words.some((word) => named.lost.includes(word)), `no line says that ${words[0]} is lost`);
    const isNamed = (words: Iterable<string>) => [...words].some((word) => named.gone.includes(word) || named.waiting.includes(word));
    for (const app of this.awayApps()) must(app.isTold || isNamed(app.words), `no line says that ${[...app.words][0]} is left out and not here`);
    for (const group of this.awayGroups()) must(this.told.has(group) || isNamed(this.groupWords(group)) || [...this.parts.values()].some((part) => part.group === group && part.by.some((app) => this.awayApps().includes(app))), `no line says that ${group} is left out and not here`);
    if (isNewLook) {
      const outs = said.filter((one) => one.kind === 'out');
      for (const { part } of this.outs) must(this.off.has(part.group) || outs.some((one) => one.hasSettings && part.by.every((app) => one.names!.some((name) => this.hereAs(name).includes(app)))), `no line says that ${part.key} left the file`);
      for (const { heirs } of this.replaced) must(outs.some((one) => heirs.every((app) => one.names!.some((name) => this.hereAs(name).includes(app)))), 'no line says that an app is back as another');
      for (const { app, others } of this.inside) must(others.every((one) => one.isOut) || said.some((one) => one.kind === 'inside' && app.words.has(one.from![0])), `no line says that ${[...app.words][0]} is a part of a saved app`);
      for (const move of this.ins) must(said.some((one) => one.kind === 'in' && this.movesInto(one.names!).includes(move)), `no line says that ${move.part.key} came into the file`);
    }
    return wrong;
  }
  /** The button does what the line needs, and a line that needs nothing has none. */
  private isRightButton(label: string | undefined, kind: SaidOfSave['kind'], isGone: boolean, isOne: boolean, names: string[]): boolean {
    const it = isOne ? 'it' : 'them';
    if (kind === 'lost') return label === 'That’s right';
    if (kind === 'away') return label === (isGone ? '' : `Save ${it} if ${isOne ? 'it comes' : 'they come'} back`);
    if (kind === 'out') return label === `Save ${names.length === 1 ? 'it' : 'them'}`;
    if (kind === 'inside') return label === 'Leave both out';
    // There is one switch for a group, and some of it was in the save before.
    const groups = this.movesInto(names).map(({ part }) => part.group);
    const isPart = [...this.parts.values()].some((part) => groups.includes(part.group) && this.amountIn(part, this.look) > 0 && !this.ins.some((move) => move.part === part));
    return label === (isPart ? '' : 'Leave them out');
  }
  /** The engine looked for the files of the group and found none. It says nothing of the preferences that were there. */
  private isShownGone = (group: string, of?: Iterable<Part>) => hasNoFile(this.look, group) && !this.hasPreference(group, of);
  private hasPreference = (group: string, of: Iterable<Part> = this.parts.values()) => [...of].some((part) => part.group === group && !part.key.endsWith(' files'));
  /** Why a list of the receipt can say that the file lacks this: it was in the look, or only in an earlier one. */
  isRightReason(name: string, why: string, file: Answer): boolean {
    const word = name.replace(/ and (some of )?its settings$/, '');
    const isNamed = ({ group }: Part) => this.groupWords(group).includes(name.replace(/^Some s/, 'S')) || this.groupWords(group).includes(`Settings of ${word}`);
    const groups = [...this.lacking(file), ...[...this.parts.values()].filter((part) => this.isIn(part) && this.amountIn(part, file) < this.amountIn(part, this.look))].filter(isNamed);
    const isSome = / and some of its settings$|^Some settings of /.test(name);
    if (word !== name || /^(Some s|S)ettings of /.test(name)) if (isSome !== groups.some(({ group }) => holds(file, group) > 0 || isUnreadAlone(file, group))) return false;
    if (word !== name || !/^(Some s|S)ettings of /.test(name)) {
      const apps = this.apps.filter((app) => app.words.has(word));
      // Another app can have the same words, and be in the file.
      const lost = apps.filter((app) => !app.isOut && !(app.isHere && file.appsIncluded.some((one) => one.excludeId === app.last)));
      if (apps.length > 0) return lost.some((app) => why === (app.isHere ? 'It was there when Endstate looked for your apps' : 'Endstate found this before, and does not find it now'));
    }
    // An app that is back at the save, and the look had its settings only with another app.
    if (file.appsIncluded.some((app) => wordsOf(app).some((words) => name === `Settings of ${words}`) && this.lostWith(app, file).length > 0)) return why === 'They were there when Endstate looked for your apps';
    const those = [...this.parts.values()].filter((part) => this.groupWords(part.group).includes(name.replace(/^Some s/, 'S')));
    const less = those.filter((part) => this.amountIn(part, this.look) > this.amountIn(part, file));
    if (less.length === 0) return why === 'Endstate found this before, and does not find it now';
    const wereThere = 'They were there when Endstate looked for your apps';
    if (less.some((part) => isUnreadAlone(file, part.group))) return why === `${wereThere}. A preference could not be read.`;
    return less.some((part) => cannotRead(file, part.group)) ? /could not be read/.test(why) : why === wereThere;
  }
  /** The saved apps that keep settings of this left-out one in the file. For a saved app, those that bring the group. */
  keepers = (app: App, groups: readonly string[]) => unique([...this.parts.values()].filter((part) => (app.isOut ? part.by.includes(app) : groups.includes(part.group)) && this.isIn(part) && this.amountIn(part, this.look) > 0).flatMap((part) => part.by.filter((one) => !one.isOut)));
  /** The left-out apps that alone bring settings of these groups, so that the save has nothing of them. */
  takers = (groups: readonly string[]) => (groups.some((group) => this.isSaved(group)) ? [] : unique([...this.parts.values()].filter((part) => groups.includes(part.group) && !this.isIn(part) && this.amountIn(part, this.look) > 0).flatMap((part) => part.by.filter((one) => one.isOut))));
  /** The apps of the look that have this name now, and not in an earlier look. */
  private hereAs = (name: string) => this.look.appsIncluded.filter((one) => wordsOf(one).includes(name)).map(this.of);
  /** The screen said that it is gone. That is also its word about the settings that only this app had. */
  private say = (one: App | string) => {
    this.saidGone.add(one);
    if (typeof one !== 'string') for (const { group, by } of this.parts.values()) if (by.includes(one) && !this.hasSettings(group)) this.saidGone.add(group);
  };
  /** An entry of the list of installed programs has no name in the answer, when two packages have its name. */
  private canHide = (app: App) => [...app.ids].some((id) => id.startsWith('uninstall_list:')) && this.look.appsIncluded.filter((one) => app.words.has(one.name!)).length > 1;
  /** Without the entries that belong to another app of the look. */
  private ownNames = (app: App) => [...app.names].filter((name) => !this.look.appsIncluded.some((one) => this.of(one) !== app && one.names!.includes(name)));
  private hasSettings = (group: string, of: Iterable<Part> = this.parts.values()) => {
    const id = group.replace(/^apps\./, '');
    const now = this.computer.settings[id] ?? 'none';
    // A line speaks of what the looks found, and they can have found only the files.
    return now === 'preferences' || now === 'unread' ? this.hasPreference(group, of) : now !== 'none';
  };

  /** The groups that a saved app brought before. The last look had them without it, and the file does not have them. */
  lostWith(app: CapturedApp, file: Answer): string[] {
    const known = this.find(app, file);
    return known && !known.isOut && !known.isHere ? [...known.brought].filter((group) => !this.off.has(group) && holds(this.look, group) > 0 && holds(file, group) === 0) : [];
  }

  /** What the person left out, what the look did not have, and what an answer has now. */
  isBackIn = (answer: Answer) => answer.appsIncluded.some((one) => { const known = this.find(one, answer); return !!known?.isOut && !known.isHere; }) || this.awayApps().some((app) => answer.appsIncluded.some((one) => overlaps(app.names, one.names!) && !this.find(one, answer)?.isHere))
    || this.awayApps().some((app) => answer.appsIncluded.some((one) => overlaps(app.ids, one.names!) && !this.find(one, answer)?.isOut))
    || [...this.parts.values()].some((part) => !this.isIn(part) && !isHere(this.look, part.group) && holds(answer, part.group) > 0);

  /** What happened, so that a test can show that its walks reach it. */
  get reached(): string[] {
    const isShared = (part: Part) => part.by.length > 1;
    return [
      ...this.replaced.map(({ heirs }) => (heirs.length > 1 ? 'an app that is back as two' : 'an app that is back as another')),
      ...this.outs.flatMap(({ part }) => [part.key.endsWith(' files') ? 'settings that leave the file with a left-out app' : 'a preference that leaves the file with a left-out app']),
      ...this.ins.map(({ part }) => (part.key.endsWith(' files') ? 'settings that come into the file' : 'a preference that comes into the file')),
      ...[...this.parts.values()].flatMap((part) => (!isShared(part) ? [] : ['shared settings', ...(this.off.has(part.group) ? ['shared settings that are switched off'] : part.by.some((app) => app.isOut) && this.isIn(part) ? ['shared settings with an app that is left out'] : [])])),
      ...this.inside.filter(({ others }) => others.some((one) => !one.isOut)).map(() => 'a left-out app that is a part of a saved one'),
      ...this.awayApps().map(() => 'a left-out app that is away'), ...this.awayGroups().map(() => 'left-out settings that are away'),
      ...(this.losses(this.look).length > 0 ? ['a wanted thing that is gone'] : []),
    ];
  }
}
