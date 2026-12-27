import { PROGRAMS, type Computer, type Listed, type Lister, type Settings } from './stand-in';

/** A dice that falls the same way for the same seed. */
export class Dice {
  constructor(private state: number) { this.state = Math.imul(state, 0x9e3779b1) >>> 0; }
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
  is = (chance: number) => this.next() < chance;
  one = <T>(all: readonly T[]): T => all[Math.floor(this.next() * all.length)];
  some = <T>(all: readonly T[], chance: number): T[] => all.filter(() => this.is(chance));
}

// Labels are shared: two packages of one manager, a Flatpak and a distribution package, a package and an entry
// of the list of installed programs. What an app is called moves when one of them goes.
const FLATPAK: Listed[] = [['org.example.Editor', 'Example Editor'], ['org.example.Suite', 'Example Suite'], ['org.example.Notes', 'Example Notes'], ['org.example.Paint', 'Example Paint'], ['com.example.studio', 'Example Studio'], ['org.example.Mail', 'Example Mail'], ['org.sample.Mail', 'Example Mail']];
// nosemgrep: ep-word-set-hint-js -- invented packages of a test
const APT = ['example-editor', 'example-paint', 'example-studio', 'example-mail'];
const WINGET: Listed[] = [['Example.Editor', 'Example Editor'], ['Example.Suite', 'Example Suite', 'Suite_is1', 'Suite2_is1'], ['Example.Calendar', 'Example Calendar'], ['Example.Notes', 'Example Notes', 'Notes_is1', 'Notes2_is1'], ['Example.Paint', 'Example Paint'], ['Example.Mail', 'Example Mail', 'Mail_is1'], ['Sample.Mail', 'Example Mail'], ['Example.Browser', 'Example Browser']];
const MSSTORE: Listed[] = [['9EXAMPLEMAIL', 'Example Mail']];
const CHOCO: Listed[] = [['example-editor', 'Example Editor'], ['example-notes', 'Example Notes'], ['example-paint', 'Example Paint'], ['example-mail', 'Example Mail'], ['example-browser', 'Example Browser']];
const LIST: Listed[] = [['Mail_is1', 'Example Mail'], ['Notes_is1', 'Example Notes 2'], ['Radio_is1', 'Example Radio'], ['Suite_is1', 'Example Suite 2'], ['Suite2_is1', 'Example Suite 3']];
/** A second entry of the same package, which stands on its own when the package goes. */
const NOTES_ENTRY: Listed = ['Notes2_is1', 'Example Notes 3'];

/** One app as its package with two entries, as both entries, as one of them, or not at all. */
// nosemgrep: ep-word-set-hint-js -- the cases of a test
export const SHAPES = ['package', 'both', 'first', 'second', 'none'] as const;
export type Shape = typeof SHAPES[number];
export function shapedAs(about: 'notes' | 'suite', shape: Shape, now: Settings, isSure: boolean): Computer {
  const own = about === 'notes' ? WINGET[3] : WINGET[1];
  const entries = [...LIST, NOTES_ENTRY].filter(([key]) => own.includes(key));
  return {
    system: 'windows', winget: [WINGET[5], ...(shape === 'package' ? [own] : [])], choco: [CHOCO[2]],
    list: [LIST[2], ...(shape === 'first' ? entries.slice(0, 1) : shape === 'second' ? entries.slice(1) : shape === 'none' ? [] : entries)],
    fails: isSure ? [] : ['chocolatey'], settings: { ...Object.fromEntries(Object.keys(PROGRAMS).map((id) => [id, 'none' as const])), [`example-${about}`]: now, ...(about === 'suite' && { 'example-templates': now }) },
  };
}

const settingsOf = (dice: Dice) => Object.fromEntries(Object.keys(PROGRAMS).map((id) => [id, dice.one(['there', 'there', 'there', 'none', 'unreadable', 'preferences', 'unread'] as Settings[])]));

export function firstComputer(system: Computer['system'], dice: Dice): Computer {
  return system === 'linux'
    ? { system, flatpak: [...dice.some(FLATPAK, 0.5)], apt: dice.some(APT, 0.5), menu: dice.some(['Example Radio'], 0.15), fails: dice.some<Lister>(['flatpak', 'apt'], 0.25), settings: settingsOf(dice) }
    : { system, winget: [WINGET[1], ...dice.some(WINGET.filter((_, index) => index !== 1), 0.5)], msstore: dice.some(MSSTORE, 0.2), choco: dice.some(CHOCO, 0.5), list: dice.some(LIST, 0.5), fails: dice.some<Lister>(['chocolatey'], 0.2), settings: settingsOf(dice) };
}

/** The computer a little later: something came, something went, a list fails or can be read again, settings changed. */
export function nextComputer(before: Computer, dice: Dice): Computer {
  const other = firstComputer(before.system, dice);
  const mixed = <T>(now: readonly T[] = [], then: readonly T[] = [], all: readonly T[]) => all.filter((one) => (dice.is(0.6) ? now : then).includes(one));
  return {
    ...before,
    ...(before.system === 'linux'
      ? { flatpak: mixed(before.flatpak, other.flatpak, FLATPAK), apt: mixed(before.apt, other.apt, APT) }
      : { winget: mixed(before.winget, other.winget, WINGET), msstore: mixed(before.msstore, other.msstore, MSSTORE), choco: mixed(before.choco, other.choco, CHOCO), list: mixed(before.list, other.list, LIST) }),
    fails: dice.is(0.5) ? before.fails : other.fails,
    settings: Object.fromEntries(Object.entries(before.settings).map(([id, now]) => [id, dice.is(0.8) ? now : other.settings[id]])),
  };
}

/** The same computer after somebody removed the packages with these names. */
export function without(computer: Computer, names: ReadonlySet<string>): Computer {
  const stays = (manager: string) => (listed: Listed) => !names.has(`${manager}:${listed[0]}`) && !listed.slice(2).some((entry) => names.has(`uninstall_list:${entry}`));
  return {
    ...computer,
    flatpak: computer.flatpak?.filter(stays('flatpak')), apt: computer.apt?.filter((name) => !names.has(`apt:${name}`)),
    winget: computer.winget?.filter(stays('winget')), msstore: computer.msstore?.filter(stays('msstore')),
    choco: computer.choco?.filter(stays('chocolatey')), list: computer.list?.filter(stays('uninstall_list')),
  };
}

/**
 * Looks at computers that differ in one app: its packages, its settings and the lists that name it. Two of the
 * packages can have the same settings, and one of them can be there under the name that another one had.
 */
export function storyOf(system: Computer['system'], dice: Dice, seed: number) {
  const all = system === 'linux' ? ['studio', 'paint', 'notes', 'editor', 'suite'] : ['suite', 'notes', 'mail', 'editor', 'paint'];
  const about = system === 'windows' && seed % 8 === 5 ? 'browser' : all[seed % all.length];
  const programs = about === 'suite' ? ['example-suite', 'example-templates'] : [`example-${about}`].filter((id) => id in PROGRAMS);
  const isIts = ([ref, name]: Listed) => name.toLowerCase().includes(about) || programs.some((id) => Object.values(PROGRAMS[id].has).some((refs) => refs.includes(ref)));
  const its = <T extends Listed>(all: readonly T[]) => all.filter(isIts);
  const list = [...its(LIST), ...(about === 'notes' ? [NOTES_ENTRY] : [])];
  // A list that cannot be read, or a name in the menu, keeps the button "Look again" on the board.
  const isSure = dice.is(0.5);
  const packages = (chance: number): Partial<Computer> => (system === 'linux'
    ? { flatpak: [FLATPAK[5], ...dice.some(its(FLATPAK), chance)], apt: dice.some(APT.filter((name) => name.includes(about)), chance), menu: isSure ? ['Example Radio'] : [] }
    : { winget: [WINGET[about === 'mail' ? 1 : 5], ...dice.some(its(WINGET), chance)], choco: [CHOCO[2], ...dice.some(its(CHOCO.filter((one) => one !== CHOCO[2])), chance)], list: [LIST[2], ...dice.some(list, chance)] });
  // Without its package one app is here as two entries. Two apps that had the same entry one after the other are here as this entry.
  const others: Record<string, Array<Partial<Computer>>> = {
    notes: [{ winget: [WINGET[5], WINGET[3]] }, { winget: [WINGET[5]] }],
    suite: [{ winget: [WINGET[5], WINGET[1]] }, { winget: [WINGET[5]] }],
    mail: [{ winget: [WINGET[1], WINGET[5]] }, { choco: [CHOCO[2], CHOCO[3]] }, { winget: [WINGET[1]] }, { choco: [CHOCO[2]] }],
  };
  const isAsOthers = system === 'windows' && about in others && dice.is(0.6);
  const settings = (chance: number): Record<string, Settings> => Object.fromEntries(programs.map((id) => [id, dice.is(chance) ? 'there' : dice.one(['none', 'unreadable', 'preferences', 'unread'])]));
  const fails = (): Lister[] => (system === 'linux' ? (isSure ? [] : dice.is(0.4) ? ['flatpak'] : ['apt']) : dice.is(0.35) ? ['chocolatey'] : []);
  return {
    /** An app beside the story. Leaving it out and removing it, or getting it back, makes a save refuse, and that gives the button "Look again". */
    beside: `${LIST[2][1]}`,
    withBeside: (computer: Computer, isThere: boolean): Computer => ({ ...computer, list: [...computer.list!.filter((one) => one !== LIST[2]), ...(isThere ? [LIST[2]] : [])] }),
    /** The steps after the first look to an app that is here as others. */
    asOthers: isAsOthers ? others[about].slice(1) : [],
    isAbout: (module: string) => programs.some((id) => module === `apps.${id}`),
    first: (): Computer => ({ system, ...packages(0.75), ...(isAsOthers ? { choco: [CHOCO[2]], list: [LIST[2], ...list], ...others[about][0] } : {}), fails: isAsOthers ? [] : fails(), settings: { ...Object.fromEntries(Object.keys(PROGRAMS).map((id) => [id, 'none' as const])), ...settings(0.9) } }),
    next(before: Computer): Computer {
      const other = packages(0.5);
      const mixed = Object.fromEntries(Object.entries(other).map(([place, now]) => [place, dice.is(0.5) ? now : before[place as 'winget']]));
      return { ...before, ...mixed, fails: dice.is(0.5) ? before.fails : fails(), settings: dice.is(0.75) ? before.settings : { ...before.settings, ...settings(0.6) } };
    },
  };
}
