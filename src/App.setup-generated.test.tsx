/**
 * The promise of Set up: what stands on the screen at the press is exactly what the run does.
 *
 * A person walks through ticks, settings, replacements and licences of an invented setup, while its file changes now
 * and then. At each press the screen is read, and what the stand-in engine does with the command of the run is
 * compared with it. The engine decides on its own, by the rules of its contract. The test knows only what is rendered.
 *
 * Every sentence and count on the way is also read, and held to what is true of the computer: `test/setup-sentences.ts`
 * says when each of them is. That model takes the ticks and the answers from the screen, as the person gave them, and
 * nothing else. A sentence that the table does not have, that is not true, or that is missing fails the walk.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moduleName } from './lib/module-names';
import { asLine } from './lib/setup-text';
import { answerOf, capabilitiesOf, type FakeEnd, type FakeModule, type FakeSetup, type FileEnd } from './test/fake-setup-engine';
import { countNamed, hasNoTick, isAsked, leftOut, lostIn, read, SENTENCES, stateAfter, stateBefore, type Claim, type End, type Home, type ModelApp, type ModelSet, type Place, type PlainFile, type Sentence, type World } from './test/setup-sentences';
import { engine, installSetup, isRun, removeSetup } from './test/setup-app';
import { atCounts, rowsBy } from './test/setup-flow';
import { act, cleanup, fireEvent, renderWithProviders } from './test/test-utils';
import type { ApplyAction, DestinationChoices, EndstateApplyData, MappingFacts, RestoreEntryRow } from './types';

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({ onDragDropEvent: vi.fn(async () => vi.fn()) }),
}));
vi.mock('./lib/engine-exec', async () => (await import('./test/setup-app')).mockEngineExec());

import App from './App';

type Mapping = NonNullable<ApplyAction['mapping']>;
interface Entry {
  row: ApplyAction;
  asks?: 'other' | 'part' | 'licence';
  /** The entry whose package it is too. */
  carrier?: string;
}

const app = (id: string, more: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', name: `The ${id}`, status: 'to_install', ...more });
const asking = (id: string, asks: Entry['asks']): Entry => ({ asks, row: app(id) });
const FACTS: MappingFacts = { lose: 'The old files do not open.' };

const POOL: Entry[] = [
  { row: app('browser') }, { row: app('notes') }, { row: app('paint') },
  { row: app('player', { otherSource: 'https://packages.example/player' }) },
  { row: app('viewer', { status: 'present' }) },
  { row: app('printer', { ref: null, driver: 'catalog', status: 'skipped', reason: 'unsupported_on_linux', mapping: { sourceId: 'winget:Example.printer', class: 'unsupported', reason: 'unsupported_on_linux', outcome: 'no_match' } }) },
  { row: app('scanner', { ref: null, driver: 'manual', status: 'to_install', manual: { verifyPath: '~/scanner' } }) },
  { row: app('disk', { ref: null, driver: 'manual', status: 'skipped', reason: 'network_path_not_checked', manual: { verifyPath: '//server/disk' } }) },
  { row: app('relic', { ref: null, driver: 'catalog', status: 'skipped', reason: 'a_later_reason', mapping: { sourceId: 'winget:Example.relic', class: 'unsupported', reason: 'a_later_reason', outcome: 'unknown' } }) },
  { row: app('vault', { driver: 'nix', version: '2.1', status: 'skipped', reason: 'backend_unavailable' }) },
  { row: app('memo'), carrier: 'notes' }, { row: app('lens'), carrier: 'viewer' },
  asking('sketch', 'other'), asking('sheets', 'other'), asking('video', 'part'), asking('codec', 'licence'),
];
/** The engine has a name for a module with plain files. The others are named after their id. */
const named = (module: FakeModule): FakeModule => ({ ...module, name: module.entries ? module.name : moduleName(module.id) });
const MODULES: FakeModule[] = [
  { id: 'apps.browser', owners: ['browser'] }, { id: 'apps.notes', owners: ['notes'] },
  { id: 'apps.shared', owners: ['paint', 'viewer'] }, { id: 'apps.sketch', owners: ['sketch'] },
  { id: 'apps.paint', owners: ['paint'], fails: 'target_not_supported' }, { id: 'desktop.clock' },
  { id: 'apps.player', owners: ['player'], settings: [{ id: 'volume' }] },
  { id: 'apps.viewer', owners: ['viewer'] },
  { id: 'apps.mixed', name: 'Mixed things', owners: ['browser'], settings: [{ id: 'font' }], entries: ['font.ini', 'tabs.ini', 'keys.ini'].map((file) => ({ type: 'copy', source: `configs/mixed/${file}`, target: `/home/user/.mixed/${file}` })) },
  { id: 'apps.memo', name: 'Memo pad', owners: ['notes'], entries: ['memo.ini', 'list.ini'].map((file) => ({ type: 'copy', source: `configs/memo/${file}`, target: `/home/user/.memo/${file}` })) },
].map(named);
/** It writes to the place of the settings of the notes, so that a run with both brings neither. */
const TWIN: FakeModule = named({ id: 'apps.twin', collides: 'apps.notes' });
/** Files alone: they come without any app. */
const isPlainOnly = ({ entries, settings }: FakeModule): boolean => !!entries && !settings;
/** The settings of the app that waits for the one-time setup. */
const VAULT: FakeModule = named({ id: 'apps.vault', owners: ['vault'] });
const ALL_MODULES = [...MODULES, TWIN, VAULT];
const ENDS: Array<[End, FakeEnd]> = [
  ['restart', { rebootRequired: true }], ['failed', { status: 'failed', reason: 'install_failed', message: 'exit code 7' }], ['no', { status: 'failed', reason: 'cancelled_by_user' }],
  ['denied', { status: 'skipped', reason: 'user_denied' }], ['here-after-failure', { status: 'failed', reason: 'install_failed', addedOnFailure: true }], ['unsaid', { gone: true }],
];
/** What is rare in a random setup, so that a few walks reach every sentence. */
const BREAKS = ['no', 'error', 'stopped', 'unclear'] as const;
const SHAPES = ['usual', 'usual', 'usual', 'usual', 'usual', 'small', 'alone', 'here', 'files', 'alike', 'alike', 'setup', 'setup'] as const;
const OWN: RestoreEntryRow[] = [
  { type: 'copy', target: '/home/user/demo.conf', source: './demo.conf' },
  { type: 'copy', target: '/home/user/.easel/easel.conf', source: './configs/easel/easel.conf', claimedModule: 'apps.easel' },
  { type: 'copy', target: '/home/user/.easel/brushes.conf', source: './configs/easel/brushes.conf', claimedModule: 'apps.easel' },
];
/** How a file can end besides coming. A setup can go without some files, and never without all of a module: then a look has nothing to offer. */
const FILE_ENDS = ['failed', 'failed', 'skipped_up_to_date', 'skipped_missing_source'] as const;
const endsOf = (target: string) => FILE_ENDS.filter((end) => end !== 'skipped_missing_source' || /\/(tabs|list)\.ini$|\/demo\.conf$/.test(target));

const sourceOf = (id: string) => `winget:Example.${id}`;
/** The name on the screen. An app that another one replaces has the name of that one, once the engine looked. */
const nameOf = ({ row }: Entry, answer?: object): string => (answer && 'alternative' in answer ? `The ${(answer.alternative as string).replace('-', ' ')}` : row.name!);

interface Chosen {
  ticks: ReadonlyMap<string, boolean>; settings: readonly string[]; restores: boolean; own: boolean;
  /** The answer to the one-time setup that the run was started with. */
  setUp?: 'yes' | 'no';
}

/** The stand-in for the file of the setup and for what the engine knows about its apps here. */
class Computer {
  entries: Entry[]; modules: FakeModule[]; own: RestoreEntryRow[];
  /** A package that changed its name between two looks. */
  moved = new Set<string>();
  /** The person installed it by hand between two looks, and the engine sees that when it is asked again. */
  arriving: string[] = [];
  arrived = new Set<string>();
  /** Those that the run found, and no look before it. */
  late = new Set<string>();
  /** Apps that the engine cannot look at. */
  unseen: Set<string>;
  /** How many entries of the run have ended while the person looks at it. The next one is at work. */
  reached?: number;
  told = new Map<string, ModelApp['now']>();
  windows: boolean;
  locked: boolean;
  onNetwork: boolean;
  ends: Record<string, [End, FakeEnd]>;
  /** How each plain file ends that does not just come, by its place. */
  files: Record<string, FileEnd>;
  /** The run ends with an error, without an answer or with one, or with a word that says nothing of how it went. */
  breaks: (typeof BREAKS)[number];
  /** The error comes when so many apps have ended and the next one is at work. The engine tells nothing after it. */
  stopsAfter?: number;
  /** The one-time setup that the vault needs: the person does it in a terminal, or a run does it and that works or not. */
  readonly oneTime: NonNullable<FakeSetup['oneTime']>;
  readonly shape: (typeof SHAPES)[number];
  readonly round: number;
  constructor(seed: number, chance: (part: number) => boolean, pick: <T>(from: readonly T[]) => T) {
    const shape = this.shape = SHAPES[seed % SHAPES.length];
    const round = this.round = Math.floor(seed / SHAPES.length);
    const isSmall = shape !== 'usual';
    this.entries = POOL.filter(({ row }) => (shape === 'here' ? ['viewer', 'lens', 'printer'].includes(row.id) && chance(0.5) : chance(isSmall ? 0.15 : 0.7)));
    const leads: string[] = { here: ['viewer'], alike: ['browser', 'notes'], alone: ['browser'], usual: [], small: [], files: ['viewer'], setup: ['vault'] }[shape];
    this.entries.unshift(...POOL.filter((entry) => leads.includes(entry.row.id) && !this.entries.includes(entry)));
    this.modules = MODULES.filter(({ id }) => (shape === 'here' ? ['apps.viewer'] : shape === 'alone' ? ['apps.mixed', 'apps.browser'] : []).includes(id) || (shape !== 'files' && chance(isSmall ? 0.12 : 0.8))).map((module) => ({
      ...module,
      ...(module.id === 'apps.viewer' && chance(shape === 'here' ? 0.6 : 0.3) ? { open: true } : {}),
      ...(!module.fails && !isPlainOnly(module) && chance(0.1) ? { end: { status: module.settings ? 'failed' : pick(['failed', 'rolled_back', 'rollback_failed']), reason: module.settings ? 'setting_write_failed' : 'commit_failed' } } : {}),
    }));
    // Too rare by chance: settings that all cannot come, and nothing to do but to look at a place on a network.
    if (shape === 'small' && round % 4 === 0) this.modules = MODULES.filter(({ fails }) => fails);
    if (shape === 'here' && round % 4 === 1) this.entries = POOL.filter(({ row }) => ['viewer', 'disk'].includes(row.id));
    if (this.has('vault') && seed % 2 === 0) this.modules.push(VAULT);
    if (this.modules.some(({ id }) => id === TWIN.collides) && seed % 3 === 0) this.modules.push({ ...TWIN, owners: seed % 2 === 0 ? ['notes'] : ['paint'] });
    this.oneTime = shape === 'setup' ? (['works', 'fails', 'works', 'fails'] as const)[round % 4] : (['terminal', 'works', 'fails', 'terminal'] as const)[round % 4];
    this.own = shape === 'files' || (shape !== 'setup' && chance(shape === 'here' ? 0.3 : 0.7)) ? OWN : [];
    this.windows = chance(0.5);
    this.locked = chance(0.1);
    this.unseen = new Set(POOL.filter(({ asks, row }) => !asks && row.ref && row.status === 'to_install' && chance(shape === 'files' ? 0.5 : 0.08)).map(({ row }) => row.id));
    this.onNetwork = chance(0.5) || (shape === 'here' && round % 4 === 1);
    this.files = chance(0.5) ? {} : Object.fromEntries([...MODULES.flatMap(({ entries = [] }) => entries), ...OWN].filter(() => chance(0.4)).map(({ target }) => [target!, pick(endsOf(target!))]));
    // The setup names one app for two of its own files: none of them comes, or one of them. The third one stands alone.
    const [alone, first, second] = OWN.map(({ target }) => target!);
    const led: Array<Record<string, FileEnd>> = [{ [first]: 'failed', [second]: 'failed' }, {}, { [alone]: 'failed' }, {}, { [first]: 'failed', [second]: 'restored', [alone]: 'skipped_missing_source' }];
    if (shape === 'files') Object.assign(this.files, led[round]);
    // Files of two apps that nobody could write.
    if (shape === 'small' && round % 4 === 2) {
      this.modules = MODULES.filter(({ id }) => ['apps.mixed', 'apps.memo'].includes(id));
      Object.assign(this.files, { '/home/user/.mixed/font.ini': 'failed', '/home/user/.memo/memo.ini': 'failed' } satisfies Record<string, FileEnd>);
    }
    // Half of the runs go as asked, and in some every app ends in the same way.
    const same = shape === 'alike' ? ENDS[[0, 1, 2, 3, 4, 0, 4, 1][round % 8]] : shape === 'setup' && round % 4 !== 2 ? ENDS[1] : chance(0.5) ? pick(ENDS) : undefined;
    this.ends = shape !== 'alike' && !(shape === 'setup' && same) && chance(0.5) ? {} : Object.fromEntries(POOL.filter(() => same || chance(0.35)).map(({ row }) => [row.id, same ?? pick(ENDS)]));
    this.reached = chance(0.5) ? Math.floor(4 * this.entries.length / 10) : undefined;
    this.breaks = shape === 'files' ? BREAKS[round % BREAKS.length] : chance(0.75) ? 'no' : pick(BREAKS.slice(1));
  }

  private rowOf({ row, asks, carrier }: Entry, saved: DestinationChoices): ApplyAction {
    const ref = row.ref && this.moved.has(row.id) ? `${row.ref}.next` : row.ref;
    if (carrier && this.has(carrier)) {
      return { ...row, ref: null, status: 'skipped', reason: 'duplicate_package', mapping: { sourceId: sourceOf(row.id), class: 'exact', reason: 'duplicate_package', carriedBy: carrier } };
    }
    if (this.arrived.has(row.id)) return { ...row, ref, status: 'present' };
    if (this.unseen.has(row.id)) return { ...row, ref, status: 'failed', reason: 'install_failed', message: 'The package source gave no answer.' };
    if (!asks) return { ...row, ref };
    const sourceId = sourceOf(row.id);
    const choice = (saved[sourceId] ?? {}) as { skip?: true; alternative?: string; allowLossy?: true; allowUnfree?: true };
    const suggestions = asks === 'other' ? ['one', 'two'].map((id) => ({ id: `${row.id}-${id}`, name: `The ${row.id} ${id}`, note: '', facts: FACTS })) : undefined;
    const left = (reason: string, mapping: Partial<Mapping>): ApplyAction =>
      ({ ...row, ref: null, driver: 'catalog', status: 'skipped', reason, mapping: { sourceId, class: 'unsupported', reason, suggestions, ...mapping } });
    if (choice.skip) return left('excluded_by_profile', {});
    if (asks === 'part') return choice.allowLossy ? { ...row, ref, mapping: { sourceId, class: 'lossy', outcome: 'partial' } } : left('consent_required', { class: 'lossy', outcome: 'partial' });
    if (asks === 'licence') return choice.allowUnfree ? { ...row, ref, mapping: { sourceId, class: 'exact', requiresUnfree: true } } : left('unfree_consent_required', { class: 'exact', requiresUnfree: true });
    const other = suggestions!.find(({ id }) => id === choice.alternative);
    if (!other) return left(choice.alternative ? 'alternative_not_available' : 'unsupported_on_linux', { outcome: 'stand_in' });
    return { ...row, ref: `other.${other.id}`, name: other.name, mapping: { sourceId, class: 'lossy', outcome: 'stand_in', alternative: other.id, suggestions } };
  }

  /** A file, and how it ends in a run. */
  fileOf = ({ target = '', claimedModule }: RestoreEntryRow): PlainFile =>
    ({ name: target.split('/').pop()!, end: (this.files[target] ?? 'restored') as PlainFile['end'], ...(claimedModule ? { calls: claimedModule.replace('apps.', '') } : {}) });

  isUnseen = (id: string) => this.locked || this.unseen.has(id);
  has = (id: string) => this.entries.some(({ row }) => row.id === id);

  setup(args: readonly string[]): FakeSetup {
    const saved = (args.includes('--choices') ? engine.saved[engine.saved.length - 1] ?? {} : {}) as DestinationChoices;
    const { entries, modules, own, moved, locked, ends, onNetwork, files } = this;
    return {
      apps: entries.map((entry) => this.rowOf(entry, saved)), modules, own, files, file: JSON.stringify([entries, modules, own, [...moved]]),
      ...(this.has('vault') ? { oneTime: this.oneTime } : {}),
      ...(locked ? { locked: 'Another program uses the package manager.' } : {}), ...(onNetwork ? { onNetwork: ['disk'] } : {}),
      ends: Object.fromEntries(Object.entries(ends).map(([id, [, end]]) => [id, end])),
    };
  }

  /** While the person looks at the run, it can still be at work. What it does after that comes with the end of the wait. */
  tellOf(events: Array<Record<string, unknown>>, isHeld: boolean): Array<Record<string, unknown>> {
    const items = events.filter(({ event, name }) => event === 'item' && this.entries.length > 0 && name !== 'home-manager');
    const from = this.stopsAfter ?? (isHeld ? this.reached : undefined);
    const at = from !== undefined ? items.slice(from).find(({ status }) => status === 'installed' || status === 'failed') : undefined;
    const shown = at ? [...events.slice(0, events.indexOf(at)), { ...at, status: 'installing', reason: null }] : events;
    engine.later = at && this.stopsAfter === undefined ? events.slice(events.indexOf(at)) : [];
    this.told = new Map(shown.filter((event) => items.includes(event) || event.status === 'installing').map(({ name, status }) => [name as string, status === 'installing' ? 'busy' : status === 'present' ? 'here' : 'ended']));
    return shown;
  }

  private homeOf({ row, asks }: Entry, hasArrived: boolean): Home {
    if (row.status === 'present' || hasArrived) return 'here';
    if (asks) return asks === 'licence' ? 'licence' : 'replace';
    if (row.reason === 'network_path_not_checked' || row.otherSource) return 'look';
    if (row.reason === 'backend_unavailable') return this.oneTime === 'terminal' ? 'setup' : 'ready';
    if (row.driver === 'manual') return 'self';
    if (row.driver === 'catalog') return row.id === 'relic' ? 'unknown' : 'behind';
    return this.isUnseen(row.id) ? 'unchecked' : 'ready';
  }

  during = (world: World, setUp?: Chosen['setUp']): World => ({
    ...world, when: 'during', apps: world.apps.map((app) => ({
      ...app, now: this.told.get(app.name),
      // Without the setup the run has nothing of it. When the setup did not work, the run passes it.
      ...(app.oneTime && setUp === 'no' ? { home: 'setup' as const } : app.oneTime && this.oneTime === 'fails' ? { end: 'denied' as const } : {}),
    })),
  });

  /** What is true, from this computer and from what the person did on the screen. */
  world(when: World['when'], seen: Chosen): World {
    const saved = (engine.saved[engine.saved.length - 1] ?? {}) as Record<string, object | undefined>;
    const apps = this.entries.filter(({ carrier }) => !carrier || !this.has(carrier)).map((entry): ModelApp => {
      const { row, asks } = entry;
      const answer = asks && saved[sourceOf(row.id)];
      // When only the run could find it, the app knows it from the answer. A run names no app that is not in its lists.
      const isTold = this.ends[row.id]?.[0] !== 'unsaid';
      const isSeen = when === 'before' || !this.late.has(row.id) || (seen.ticks.get(nameOf(entry, answer)) !== false && isTold);
      const also = this.entries.filter(({ carrier }) => carrier === row.id).map((other) => other.row.name!);
      const oneTime = row.reason === 'backend_unavailable' && this.oneTime !== 'terminal';
      // After a no, and when the setup did not work, it still needs it.
      const isStill = when === 'after' && oneTime && (seen.setUp === 'no' || this.oneTime === 'fails');
      if (isStill || (oneTime && this.arrived.has(row.id))) return { name: row.name!, also, home: isStill ? 'setup' : 'here', ticked: seen.ticks.get(row.name!), offers: false, unseen: false, network: false, found: false, end: 'installed' };
      const app: ModelApp = {
        ...(oneTime ? { oneTime } : {}),
        name: nameOf(entry, answer), also, home: this.homeOf(entry, isSeen && this.arrived.has(row.id)), ticked: seen.ticks.get(nameOf(entry, answer)), ...(answer ? { answer: 'skip' in answer ? 'left' : 'taken' } : {}),
        offers: asks === 'other', unseen: !oneTime && this.isUnseen(row.id), network: row.reason === 'network_path_not_checked', found: this.onNetwork && isTold, end: this.ends[row.id]?.[0] === 'unsaid' ? 'unsaid' : this.isUnseen(row.id) ? 'failed' : this.ends[row.id]?.[0] ?? 'installed',
      };
      const state = when === 'before' ? stateBefore(app) : stateAfter(app);
      if (answer && (when === 'before' ? state === 'ready' : ['installed', 'restart', 'flawed'].includes(state))) {
        if ('alternative' in answer) app.replacement = {};
        app.less = !!app.replacement || 'allowLossy' in answer;
      }
      return app;
    });
    const modelOf = (id: string) => apps[this.entries.filter(({ carrier }) => !carrier || !this.has(carrier)).findIndex(({ row }) => row.id === id)];
    const isHere = (id: string) => stateBefore(modelOf(id)) === 'here';
    /** It is here or comes, and the lists of the run have it, so the run can write its settings. */
    const isIn = (id: string) => stateBefore(modelOf(id)) === 'ready' || (isHere(id) && modelOf(id).ticked !== false);
    /** Only a tick is missing. */
    const canCome = (id: string) => {
      const { home, answer, unseen, network } = modelOf(id);
      return isIn(id) || isHere(id) || (!unseen && (home === 'ready' || (home === 'look' && !network) || answer === 'taken'));
    };
    const sets = this.modules.map((module): ModelSet => {
      const owners = (module.owners ?? []).filter(this.has);
      const hasApp = owners.length === 0 || owners.some(isIn);
      const files = !!module.entries;
      const itsFiles = module.entries?.map(this.fileOf);
      const [isAnyThere, isAnyLost] = [(['restored', 'skipped_up_to_date'] as const).some((end) => itsFiles?.some((file) => file.end === end)), !!itsFiles?.some(({ end }) => end === 'failed')];
      const works = !module.fails && (hasApp || files || owners.some(canCome));
      const ticked = seen.restores && works && seen.settings.includes(module.name!);
      const comes = !works || module.open ? 'none' : hasApp || isPlainOnly(module) ? 'all' : !files ? 'none' : owners.some((id) => isAsked(modelOf(id))) ? 'some' : 'part';
      const isThere = owners.length === 0 || !!module.folder || owners.some((id) => isHere(id) || (isAsked(modelOf(id)) && !['failed', 'no', 'denied', ...(modelOf(id).unseen ? ['unsaid'] : [])].includes(modelOf(id).end)));
      const isOfVault = module.id === VAULT.id && this.has('vault');
      const isPassed = when === 'after' && isOfVault && stateBefore(modelOf('vault')) === 'setup';
      const withoutSetup = !isOfVault || isHere('vault') || this.oneTime === 'terminal';
      if (isPassed && this.oneTime !== 'terminal') {
        // After a no they stay behind with their app, as asked. When the setup did not work, they are lost.
        const isTicked = seen.restores && seen.settings.includes(module.name!);
        return { name: module.name!, kind: 'app', works: true, ticked: isTicked, comes: seen.setUp === 'yes' ? 'all' : 'none', open: false, passed: true, clashes: false, withoutSetup, lost: isTicked && seen.setUp === 'yes' };
      }
      const lossOf = (): Pick<ModelSet, 'lost' | 'lostPart' | 'missesApp' | 'installFailed' | 'files'> => {
        const inRun = ['all', 'some'].includes(comes) && !isPlainOnly(module);
        const isRestLost = (!!module.open && hasApp) || (inRun && (!!module.end || !isThere));
        const installFailed = inRun && !isThere && when === 'after' && owners.some((id) => stateAfter(modelOf(id)) === 'failed');
        return { lost: ticked && (isRestLost || isAnyLost), lostPart: isAnyThere || (inRun && !isRestLost) || comes === 'part', missesApp: inRun && !isThere, installFailed, ...(itsFiles ? { files: itsFiles } : {}) };
      };
      // The engine names the owner of a preference, and the settings of a Winget package.
      const noTick = owners.some((id) => (!!module.settings || this.entries.some(({ row }) => row.id === id && row.driver === 'winget')) && hasNoTick(modelOf(id)));
      return { clashes: false, withoutSetup, noTick, ...(module.settings ? { hasRows: true } : {}), passed: !files && !isThere, name: module.name!, kind: module.id.startsWith('desktop.') ? 'desktop' : 'app', works, ticked, comes, ...(files ? { unchecked: true } : {}), open: !!module.open && works && hasApp, ...lossOf() };
    });
    const twin = this.modules.findIndex(({ id }) => id === TWIN.id);
    const pair = [sets[twin], sets[this.modules.findIndex(({ id }) => id === TWIN.collides)]];
    if (twin >= 0 && pair.every((set) => set?.ticked && set.comes !== 'none')) for (const set of pair) Object.assign(set, { comes: 'none', clashes: true, lost: true, lostPart: false } satisfies Partial<ModelSet>);
    const setUp = when === 'after' && seen.setUp === 'yes' ? { setUp: this.oneTime === 'works' } : {};
    return { ...setUp, when, from: 'fresh-pc', system: this.windows ? 'Windows' : 'Linux', windows: this.windows, apps, sets, restores: seen.restores, own: this.own.map(this.fileOf), ownTicked: seen.own, saidYes: seen.setUp === 'yes', unclear: this.breaks === 'unclear', stopped: this.breaks === 'stopped' };
  }
}

const all = (selector: string, from: ParentNode = document) => Array.from(from.querySelectorAll<HTMLButtonElement>(selector));
const isOn = (box: Element | undefined) => box?.getAttribute('aria-checked') === 'true';
// A walk presses hundreds of controls, and the search by role reads the whole page for each of them.
const button = (name: string | RegExp, from: ParentNode = document) =>
  all('button', from).find((one) => { const its = one.getAttribute('aria-label') ?? one.textContent!; return typeof name === 'string' ? its === name : name.test(its); });
/** The name of a control for a screen reader. */
const spoken = (one: HTMLElement): string => one.getAttribute('aria-label')
  ?? (one.getAttribute('aria-labelledby') ? one.getAttribute('aria-labelledby')!.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : (one as HTMLButtonElement).labels?.[0]?.textContent ?? one.textContent!);
const switchOf = (label: RegExp) => all('[role=switch]').find((one) => label.test(spoken(one)));
const settingsSwitch = () => switchOf(/^Bring back /);
const ownSwitch = () => switchOf(/^Write the files of the setup$/);
/** The page asks whether the run may do the one-time setup. */
const asksOneTime = () => !!document.querySelector('[data-row=one-time]');
/** The other pages of the app stay in the document, so this is the title of this one. */
const heading = () => document.querySelector<HTMLElement>('[data-testid=setup-flow] h1')!;
const dialog = () => document.querySelector<HTMLElement>('[role=dialog]');
const ready = () => all('[role=status]').some((one) => one.textContent === 'The setup is ready to look at');
const result = () => document.querySelector('[data-testid=setup-result]');
/** The page of a run that ended with an error. */
const stopped = () => document.querySelector('[data-testid=setup-stopped]');
const goBack = () => button(/^(Try again|Back to your choices)$/);
const start = () => document.querySelector<HTMLButtonElement>('[data-testid=setup-flow-apply]');

/** Lets the promises of the page go on until this is there. */
async function until<T>(what: () => T | null | undefined | false): Promise<T> {
  for (let turn = 0; turn < 200; turn++) {
    const found = what();
    if (found) return found;
    await act(async () => { await (turn < 100 ? Promise.resolve() : new Promise((next) => { setTimeout(next, 5); })); });
  }
  throw new Error(`never there: ${what}\n${document.body.textContent}`);
}

const GAPS: Partial<Record<Place, RegExp>> = { line: /^\. /, differences: /^, /, app: /^, /, settings: /^\.? /, own: /^\.? /, left: /^\. /, way: /^\. / };
const readSentences = new Set<Sentence>();

/** Whether a line is about the files that the setup writes itself. */
const placeOf = (text: string): Claim['where'] => (/^(Some are|To get) | (writes|checks) | of this setup (was|were) left out$/.test(text) ? 'own' : 'settings');

/** The lines in the list that a "See them" opens, each with the smaller line below it. */
function behind(see: Element): string[] {
  fireEvent.click(see);
  const lines = Array.from(dialog()!.querySelectorAll(':scope > div > section > h3, :scope > div > section > p'), (line) => line.textContent!);
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(dialog()).toBeNull();
  return lines;
}

/** A line below a title or beside a switch has no stop at its end. In the table several sentences have one. */
const withStop = (text: string): string => (/(?:\p{Ll}{2}|[\d”’)])[.!?] (?=[\p{Lu}“\d])/u.test(text) && !/[.!?…]$/.test(text) ? `${text}.` : text);
/** The line below the title, without the differences, which are a place of their own. */
function lineBelow(title: Element): string {
  const line = title.nextElementSibling?.cloneNode(true) as Element | undefined;
  line?.querySelector('[data-app-differences]')?.remove();
  return withStop(line?.textContent!.replace(/\. $/, '') ?? '');
}

/** The rows that are left for the person, all of them. */
function leftRows(): Claim[] {
  const more = button(/more for you$/);
  const said = /^(\d+) things? (?:is|are) left for you$/.exec(lineBelow(heading()));
  const inSight = all('section[aria-label="Left for you"] li');
  if (more) fireEvent.click(more);
  const others = more ? all('li', dialog()!) : [];
  if (more) expect(others).toHaveLength(Number(/\d+/.exec(more.textContent!)![0]));
  if (said) expect(inSight.length + others.length).toBe(Number(said[1]));
  const claims = [...inSight, ...others].flatMap((row): Claim[] => {
    // A row that only tells something has no button.
    const press = row.querySelector('button')?.textContent;
    const module = /^settings (.*)$/.exec(row.dataset.row!)?.[1];
    const name = ALL_MODULES.find(({ id }) => id === module)?.name;
    const says = row.querySelector('.break-words > span')!.textContent!;
    return [...(!press || press === 'Open' ? [] : [{ where: 'left' as const, text: press }]), ...(name ? [{ where: 'left' as const, text: withStop(`${name}: ${says}`) }] : [])];
  });
  if (more) {
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(dialog()).toBeNull();
  }
  return claims;
}

/** Every sentence and count that is on the screen now. */
function claimsOf(world: World, why: (what: string) => string): Claim[] {
  const { apps } = world;
  const texts = (where: Place, selector: string): Claim[] => all(selector).map((one) => ({ where, text: one.textContent! }));
  const title = heading();
  const partsNow = () => {
  // The notice of the one-time setup has the words of the engine, and a list as well. The quiet buttons are with the buttons.
  const parts = all('[aria-label^="See them: "]').filter((see) => !see.closest('[aria-label="One-time setup"], [data-low]')).flatMap((see): Claim[] => {
    const text = see.getAttribute('aria-label')!.slice('See them: '.length);
    const where = placeOf(text);
    const note = see.parentElement!.querySelector(':scope > span > span.block')?.textContent ?? '';
    // The line for all the others says what they are about, and its list has them.
    return see.closest('[data-part=rest]') ? [{ where, text }, ...behind(see).map((one): Claim => ({ where: placeOf(one), text: one }))] : [{ where, text }, { where, text: withStop(note) }];
  });
  // What has no room on the page is in the list behind its line, with the same sentences.
  const seeAll = document.querySelector<HTMLElement>('[data-part=left-all] button');
  if (seeAll) {
    fireEvent.click(seeAll);
    // Below the words are the files, and what the engine says of them.
    parts.push(...Array.from(dialog()!.querySelectorAll('li')).flatMap((row): Claim[] => [row.firstChild!.textContent!, ...Array.from(row.querySelectorAll('span'), (line) => line.textContent!).filter((line) => /^(Endstate could not write|The save does not have) /.test(line))].map((text) => ({ where: 'settings', text }))));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(dialog()).toBeNull();
  }
  const notes = button(/\d+ notes? about this setup$/);
  if (notes) {
    fireEvent.click(notes);
    // The list says for a screen reader which button opened it.
    const lines = Array.from(dialog()!.querySelectorAll('p'), (line) => line.textContent!).filter((line) => line !== notes.textContent);
    parts.push(...lines.map((text): Claim => ({ where: 'settings', text })));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(dialog()).toBeNull();
  }
  // A box has its title and what it says. The button for its list stands with the others below.
  const boxes = all('[data-part]:has([role=switch])').flatMap((box): Claim[] => {
    const [title, says] = Array.from(box.querySelectorAll('label > span > span'), (line) => line.textContent!);
    const where = box.dataset.part === 'own' ? 'own' as const : 'settings' as const;
    return [{ where, text: title }, ...(says ? [{ where, text: withStop(says) }] : [])];
  });
  return [
    ...parts, ...boxes,
    ...all('[data-part=settings]:not(:has(button)) > span, [data-part^=left-]:not([data-part=left-all]) > span').flatMap((part): Claim[] => [part.firstChild!.textContent!, withStop(part.querySelector('span')?.textContent ?? '')].map((text) => ({ where: 'settings', text }))),
  ];
  };
  const states = all('[data-tray] [data-app], [data-tray] li[data-state]').flatMap((tile): Claim[] => {
    const spokenAs = tile.getAttribute('aria-label')!;
    const its = apps.find(({ name }) => spokenAs.startsWith(`${name}, `));
    if (!its) throw new Error(why(`not in the setup: "${spokenAs}"\n${JSON.stringify(world)}`));
    // While a run works, a tile has the name alone.
    const names = `${[its.name, ...(its.also.length > 0 && !tile.dataset.state ? [`with ${its.also.map((name) => `“${name}”`).join(', ')}`] : [])].join(', ')}, `;
    if (!spokenAs.startsWith(names)) throw new Error(why(`not all the apps of one tile: "${spokenAs}"\n${JSON.stringify(world)}\n${lastLook()}`));
    const note = tile.querySelector('[data-icon-note]')?.textContent;
    return [{ where: 'app', app: its, text: spokenAs.slice(names.length) }, ...(note ? [{ where: 'app' as const, app: its, text: note }] : [])];
  });
  const isBoard = world.when === 'before' || world.when === 'after';
  return [
    { where: 'heading', text: title.textContent! }, { where: 'line', text: lineBelow(title) },
    // The counts and what only the icons have. Then the list opens again.
    ...(!isBoard || apps.length === 0 ? partsNow() : atCounts((): Claim[] => [
      { where: 'line', text: lineBelow(heading()) },
      ...texts('differences', '[data-app-differences]'),
      ...texts('count', '[role=group][aria-label="In this setup"] button, [role=group][aria-label="The result"] button'),
      ...partsNow(), ...(world.when === 'after' ? leftRows() : []),
    ])),
    ...texts('group', '[data-tray] h2'), ...states,
    ...all('[data-tick]').map((tick): Claim => { const label = tick.getAttribute('aria-label')!; return { where: 'tick', text: label, app: apps.find(({ name }) => label.includes(name)) }; }),
    ...texts('button', '[data-testid=step-buttons] :is([data-row], [data-low]) button'),
    ...texts('way', '[data-testid=way-back]'),
  ];
}

/** What the page of a run that stopped says of its own, with the card behind its button. The states of the apps are those of the run. */
function claimsOfStop(): Claim[] {
  // Where no app waits, the line ends with the words of the engine for the reason.
  const far = lineBelow(heading()).replace(new RegExp(`(^|\\. )${RUN_STOPPED}\\.?$`), '');
  fireEvent.click(button('See what happened')!);
  const way = document.querySelector('[data-testid=way-back]')!.textContent!;
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(dialog()).toBeNull();
  return [
    { where: 'heading', text: heading().textContent! },
    ...(far ? [{ where: 'line' as const, text: withStop(far) }] : []),
    ...all('[data-testid=step-buttons] :is([data-row], [data-low]) button').map((one): Claim => ({ where: 'button', text: one.textContent! })),
    { where: 'way', text: way },
  ];
}

/** What the engine said last of the settings, for a walk that fails. */
function lastLook(): string {
  const [command, ...args] = engine.runs[engine.runs.length - 1];
  const { data } = answerOf(engine.setup, command, args) as { data?: EndstateApplyData };
  const rows = [...data?.configResolutions ?? [], ...data?.settings ?? []].map(({ moduleId, status, reason }) => `${moduleId} ${status} ${reason ?? ''}`);
  return `${JSON.stringify(engine.saved[engine.saved.length - 1] ?? {})}\n${args.join(' ')}\n${rows.join('; ')}`;
}

/** Each sentence on the screen is in the table and true, and none is missing. */
function holdTrue(world: World, why: (what: string) => string) {
  const claims = world.when === 'broken' ? claimsOfStop() : claimsOf(world, why);
  const said = new Set<Sentence>();
  /** What the result names of the settings that did not come back: left out by the lists of the run, or lost in it. */
  const named = { none: new Set<string>(), part: new Set<string>(), lost: new Set<string>() };
  for (const claim of claims) {
    // Several sentences end with a stop each, and one alone has none.
    if (!['app', 'button', 'tick'].includes(claim.where) && asLine(claim.text) !== claim.text) throw new Error(why(`not one rule for the stops: "${claim.text}"`));
    const readings = read(claim, GAPS[claim.where] ?? /^$/);
    if (!readings) throw new Error(why(`not in the table, ${claim.where}: "${claim.text}"\n${lastLook()}`));
    for (const { sentence, said: words } of readings) {
      said.add(sentence);
      readSentences.add(sentence);
      if (/ettings of \{names\} did not come back/.test(sentence.says)) {
        const kind = !/because (you left|\{its app was)/.test(sentence.says) ? 'lost' : sentence.says.startsWith('Some') ? 'part' : 'none';
        words.names.forEach((name) => named[kind].add(name));
      }
      if (/^\{name\}: (?:It was open|Its settings are|Some of its)/.test(sentence.says)) {
        const set = world.sets.find(({ name }) => name === words.name)!;
        named[leftOut(world, 'none').includes(set) ? 'none' : leftOut(world, 'part').includes(set) ? 'part' : 'lost'].add(words.name);
      }
      if (!sentence.holds(world, words, claim.app)) throw new Error(why(`not true, ${claim.where}: "${claim.text}" (${sentence.says})\n${JSON.stringify(world)}\n${lastLook()}`));
    }
  }
  // The row of an app that did not install says the same of its settings, so nothing has to name them.
  const lost = lostIn(world);
  if (![lost.length, lost.filter(({ installFailed }) => !installFailed).length].includes(countNamed([...named.lost]))) throw new Error(why(`not all named that did not come back: ${JSON.stringify([...named.lost])}\n${JSON.stringify(world)}\n${lastLook()}`));
  for (const comes of ['none', 'part'] as const) if (countNamed([...named[comes]]) !== leftOut(world, comes).length) throw new Error(why(`not all named that the run left out: ${JSON.stringify([...named[comes]])}\n${JSON.stringify(world)}\n${lastLook()}`));
  for (const sentence of SENTENCES) if (sentence.must?.(world) && !said.has(sentence)) throw new Error(why(`missing, ${sentence.where}: "${sentence.says}"\n${JSON.stringify(world)}\n${claims.filter(({ where }) => where === sentence.where).map(({ text }) => text).join(' | ')}`));
}

/** The name of the settings in what their box says. */
const moduleIn = (says: string) => ALL_MODULES.find(({ name }) => says.startsWith(name!))!.name!;

/** What the person sees at the press. */
interface Seen {
  label: string;
  /** Each app that the screen calls ready, with everything that its row says. */
  comes: Array<{ name: string; says: string }>;
  /** Apps that the person gets themselves, and that stay in the setup. */
  kept: string[];
  settings: string[];
  own: boolean;
  /** The answer to the one-time setup that the press gives. */
  setUp?: 'yes' | 'no';
}

const THE_VAULT = POOL.find(({ row }) => row.id === 'vault')!.row.name!;

const RUN_STOPPED = 'The run stopped';

const counted = { runs: 0, setups: 0, partial: 0, settings: 0, own: 0, others: 0, stopped: 0, broken: 0, watched: 0 };

class Walk {
  story: string[] = [];
  /** The file changed after the look that is on screen. */
  isOld = false;
  constructor(readonly computer: Computer, readonly chance: (part: number) => boolean, readonly pick: <T>(from: readonly T[]) => T) {}
  tell = (step: string) => { this.story.push(step); };
  why = (what: string) => `${what}\n  ${this.story.join('\n  ')}`;

  async open() {
    const { windows, breaks } = this.computer;
    installSetup(this.computer.setup([]), {
      choicesPath: '/test/choices.json', capabilities: capabilitiesOf({ os: windows ? 'windows' : 'linux' }),
      fail: (command, args) => ((breaks === 'error' || breaks === 'stopped') && isRun([command, ...args]) ? { code: 'RUN_STOPPED', message: `${RUN_STOPPED}.` } : null),
      alter: (command, args, data) => (!data || !isRun([command, ...args]) ? data : breaks === 'unclear' ? { ...data, outcome: 'a_later_word' } : breaks === 'error' ? undefined! : data),
    });
    engine.before = (command, args) => {
      const come = this.computer.arriving.splice(0).filter((id) => !this.computer.arrived.has(id));
      for (const id of come) this.computer.arrived.add(id);
      this.computer.late = new Set(isRun([command, ...args]) ? come : []);
      engine.setup = this.computer.setup(args);
    };
    engine.alterEvents = (command, args, events) => (isRun([command, ...args]) ? this.computer.tellOf(events, !!engine.hold) : events);
    renderWithProviders(<App />);
    fireEvent.click(await until(() => document.querySelector('[data-testid=intent-setup]')));
    fireEvent.click(await until(() => button(/^fresh-pc/)));
    await this.arrive();
  }

  /** The look ended, on the apps or on a page that says why not. */
  async arrive() {
    for (let turn = 0; turn < 4; turn++) {
      await until(() => ready() || goBack());
      if (ready()) { const list = button('List'); if (list && list.getAttribute('aria-pressed') !== 'true') fireEvent.click(list); return; }
      this.tell('goes on after a look or a run that did not go through');
      fireEvent.click(goBack()!);
    }
    throw new Error(this.why('no look goes through'));
  }

  async inDialog<T>(opener: HTMLElement, does: (box: HTMLElement) => T): Promise<T> {
    fireEvent.click(opener);
    const value = does(await until(dialog));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await until(() => !dialog());
    return value;
  }

  settingsLine = () => button(/^See the settings: /);
  boxesIn = (box: HTMLElement) => all('[data-testid^=config-module-selector] [role=checkbox]', box);

  /** What the person ticked and turned on, when somebody last looked. */
  chose?: Chosen;
  /** The person said yes to the one-time setup. */
  saidYes = false;

  /** What is true now. The boxes of the settings are in a dialog. */
  async world(): Promise<World> {
    const restores = isOn(settingsSwitch());
    const line = this.settingsLine();
    const settings = restores && line ? await this.inDialog(line, (box) => this.boxesIn(box).filter(isOn).map(spoken)) : [];
    const ticks = new Map(all('[data-tick]').map((tick) => [tick.getAttribute('aria-label')!.replace(/^(?:Install|Look for|Keep) “(.*?)”(?: in this setup)?$/, '$1'), isOn(tick)]));
    this.chose = { ticks, settings: settings.map(moduleIn), restores, own: isOn(ownSwitch()), ...(this.saidYes ? { setUp: 'yes' } : {}) };
    return this.computer.world('before', this.chose);
  }

  async see(): Promise<Seen> {
    const ticks = all('[data-tick]').filter(isOn).map((tick) => tick.getAttribute('aria-label')!);
    const comes = all('[data-app]').length === 0 ? [] : rowsBy((count) => / (ready|not checked)$/.test(count)).map((row) => ({ name: row.querySelector('[data-app]')!.textContent!, says: row.textContent! }));
    // A tick never promises an app that the screen does not call ready.
    for (const tick of ticks) if (tick.startsWith('Install ')) expect(comes.map(({ name }) => `Install “${name}”`), this.why('a tick')).toContain(tick);
    const line = this.settingsLine();
    const settings = line && isOn(settingsSwitch()) ? await this.inDialog(line, (box) => this.boxesIn(box).filter((one) => isOn(one) && !/Not in this run|Close .* first|writes to the same place|Waits for the one-time setup/.test(spoken(one))).map((one) => moduleIn(spoken(one)))) : [];
    // An app that waits for a yes to the one-time setup is none that the person gets themselves.
    const kept = ticks.filter((tick) => /^(Keep|Look for) /.test(tick)).map((tick) => tick.replace(/^(?:Keep|Look for) “(.*?)”(?: in this setup)?$/, '$1')).filter((name) => !(asksOneTime() && name === THE_VAULT)).sort();
    const setUp = asksOneTime() ? 'no' : document.querySelector('[data-part=password]') ? 'yes' : undefined;
    return { label: start()?.textContent ?? '', comes, kept, settings: settings.sort(), own: isOn(ownSwitch()), ...(setUp ? { setUp } : {}) };
  }

  /** Some setups start with a choice that chance makes too rarely: files alone, settings of an app that is here and not in the run, and only a place on a network. */
  async lead() {
    const does = async (says: string, click: () => unknown) => { this.tell(says); await click(); await this.arrive(); };
    const { shape, round } = this.computer;
    if (shape === 'files' || shape === 'alone' || (shape === 'small' && round % 4 === 2)) await does('turns the settings on', () => fireEvent.click(settingsSwitch() ?? document.body));
    if (shape === 'files') await does('turns the files of the setup on', () => fireEvent.click(ownSwitch()!));
    const place = shape === 'here' && all('[data-tick]').find((one) => /The disk”$/.test(one.getAttribute('aria-label')!));
    if (place && !isOn(place)) await does('wants a look at the disk', () => fireEvent.click(place));
    const tick = shape === 'alone' && all('[data-tick]').find((one) => /The browser”$/.test(one.getAttribute('aria-label')!));
    if (!tick || !isOn(tick)) return;
    this.tell('the person installs browser');
    this.computer.arriving.push('browser');
    await does('leaves the browser out', () => fireEvent.click(tick));
    await does('ticks its settings', () => this.inDialog(this.settingsLine()!, (box) => { for (const one of this.boxesIn(box)) if (!isOn(one)) fireEvent.click(one); }));
  }

  async change() {
    const { chance, pick, computer } = this;
    const ticks = all('[data-tick]');
    const cards = all('[data-app]').filter((one) => computer.entries.some(({ asks, row }) => asks && one.getAttribute('aria-label')!.startsWith(row.name!)));
    const own = ownSwitch();
    const settings = settingsSwitch();
    if (cards.length > 0 && chance(0.35)) {
      const card = pick(cards);
      const name = card.getAttribute('aria-label')!.split(', ')[0];
      const option = await this.inDialog(card, (box) => {
        const options = [...all('[role=radio]', box).filter((one) => !isOn(one)), ...all('button', box).filter((one) => one.textContent === 'Take this choice back')];
        if (options.length === 0) return '';
        const one = pick(options);
        const says = spoken(one);
        fireEvent.click(one);
        return says;
      });
      this.tell(`chooses "${option}" for ${name}`);
    } else if (settings && chance(isOn(settings) ? 0.1 : 0.4)) { this.tell(`turns the settings ${isOn(settings) ? 'off' : 'on'}`); fireEvent.click(settings); }
    else if (own && !own.disabled && chance(isOn(own) ? 0.1 : 0.4)) { this.tell(`turns the files of the setup ${isOn(own) ? 'off' : 'on'}`); fireEvent.click(own); }
    else if (this.settingsLine() && isOn(settings) && chance(0.5)) {
      const what = await this.inDialog(this.settingsLine()!, (box) => {
        const boxes = this.boxesIn(box);
        if (boxes.length === 0) return 'nothing';
        const one = pick(boxes);
        const says = `${spoken(one)} ${isOn(one) ? 'off' : 'on'}`;
        fireEvent.click(one);
        return says;
      });
      this.tell(`ticks the settings ${what}`);
    } else if (ticks.length > 0) { const tick = pick(ticks); this.tell(`${tick.getAttribute('aria-label')}: ${isOn(tick) ? 'no' : 'yes'}`); fireEvent.click(tick); }
    await this.arrive();
  }

  install() {
    const id = this.pick(['browser', 'notes', 'paint']);
    this.computer.arriving.push(id);
    this.tell(`the person installs ${id}`);
  }

  /** The file of the setup changes while the person looks at the screen, or an app arrives. */
  edit() {
    const { pick, computer } = this;
    const flip = <T,>(list: T[], one: T) => (list.includes(one) ? list.filter((other) => other !== one) : [...list, one]);
    const what = pick(['app', 'app', 'package', 'settings', 'own', 'arrives', 'arrives'] as const);
    if (what === 'app') computer.entries = flip(computer.entries, pick(POOL));
    if (what === 'settings') {
      const { id } = pick(MODULES);
      computer.modules = flip(computer.modules, computer.modules.find((module) => module.id === id) ?? MODULES.find((module) => module.id === id)!);
    }
    if (what === 'own') computer.own = computer.own.length ? [] : OWN;
    if (what === 'package') { const { row } = pick(POOL); if (!computer.moved.delete(row.id)) computer.moved.add(row.id); }
    if (what === 'arrives') return this.install();
    this.isOld = true;
    this.tell(`the file changes: ${what}`);
  }

  /** The box on the page counts the settings that the list of it has in the run. */
  counts(seen: Seen) {
    if (!isOn(settingsSwitch())) return;
    const apps = seen.settings.filter((name) => name !== 'Clock').length;
    const [title, says] = Array.from(settingsSwitch()!.closest('[data-part]')!.querySelectorAll('label > span > span'), (line) => line.textContent!);
    if (seen.settings.length === 0) expect(says, this.why('no settings')).toMatch(/^No settings /);
    else if (apps > 0) expect(title, this.why('the count of settings')).toMatch(new RegExp(`^Bring back the settings of ${apps} apps?( and |$)`));
  }

  /** Presses the button until a run starts, or until there is none. Compares the screen with what the run did. */
  async press(): Promise<boolean> {
    for (let press = 0; press < 5; press++) {
      if (asksOneTime() && this.chance(0.5)) {
        this.tell('says yes to the one-time setup');
        fireEvent.click(button('Set it up')!);
        this.saidYes = true;
        expect(asksOneTime(), this.why('the question after its yes')).toBe(false);
      }
      const seen = await this.see();
      this.counts(seen);
      const world = await this.world();
      if (!this.isOld) holdTrue(world, this.why);
      if (!start()) {
        expect([...seen.comes, ...seen.settings], this.why('something is ready, and no button starts it')).toEqual([]);
        expect(seen.own, this.why('files without a button that writes them')).toBe(false);
        return false;
      }
      if (start()!.disabled) {
        // The app still looks at the last choice.
        const why = await until(() => start()?.disabled !== true || document.querySelector('[role=alert]'));
        if (why === true) continue;
        // A button that cannot be pressed has its reason beside it.
        return false;
      }
      this.tell(`presses "${seen.label}" with ${[...seen.comes.map(({ name }) => name), ...seen.settings, seen.own ? 'the files of the setup' : ''].filter(Boolean).join(', ')}`);
      let end = () => {};
      if (this.chance(0.4)) engine.hold = new Promise((resolve) => { end = resolve; });
      fireEvent.click(start()!);
      await act(async () => { await Promise.resolve(); });
      const isBusy = () => engine.runs.some(isRun) && /^(Installing|Setting up) /.test(heading().textContent!);
      const ended = () => result() || goBack() || (!engine.runs.some(isRun) && ready());
      await until(() => ended() || (engine.hold && isBusy()));
      // The engine refuses a file that changed after the look, and then nothing works.
      if (engine.hold && isBusy() && !this.isOld) {
        // The app shows the events of a run in groups, a fifth of a second apart.
        await act(async () => { await new Promise((next) => { setTimeout(next, 220); }); });
        holdTrue(this.computer.during(world, seen.setUp), this.why);
        counted.watched++;
      }
      end();
      await until(ended);
      engine.hold = undefined;
      const run = engine.runs.find(isRun);
      if (run && result()) {
        this.compare(seen, run);
        const list = button('List');
        if (list && list.getAttribute('aria-pressed') !== 'true') fireEvent.click(list);
        holdTrue(this.computer.world('after', { ...this.chose!, setUp: seen.setUp }), this.why);
        return true;
      }
      if (run && this.computer.breaks === 'error' && stopped()) {
        holdTrue({ ...this.computer.during(world, seen.setUp), when: 'broken' }, this.why);
        counted.runs++;
        counted.broken++;
        return true;
      }
      expect(result(), this.why('a result without a run')).toBeNull();
      // The engine refuses a file that changed after the look, before it does anything.
      if (run) expect([this.isOld, stopped()], this.why('a run that never began')).toEqual([true, null]);
      this.isOld = false;
      counted.stopped++;
      engine.runs = engine.runs.filter((one) => !isRun(one));
      await this.arrive();
    }
    throw new Error(this.why('the button never starts the run'));
  }

  compare(seen: Seen, [command, ...args]: string[]) {
    // What the run was asked to do. How each part of it ends is in the sentences of the result.
    const { computer } = this;
    const asked = Object.assign(Object.create(Computer.prototype) as Computer, computer, { locked: false, unseen: new Set<string>(), arrived: new Set([...computer.arrived].filter((id) => !computer.late.has(id))) });
    const setup = asked.setup(args);
    const { data, error } = answerOf({ ...setup, ...(setup.oneTime === 'fails' ? { oneTime: 'works' as const } : {}), ends: {}, files: {}, modules: setup.modules!.map((module) => ({ ...module, end: undefined })) }, command, args) as unknown as { data: EndstateApplyData; error: unknown };
    expect(error, this.why('the run again')).toBeNull();
    // What the person gets themselves, or first has to make a place for, is in the setup, and no run installs it.
    const isTheirs = ({ driver, reason }: ApplyAction) => driver === 'manual' || reason === 'backend_unavailable';
    const waits = ({ reason }: ApplyAction) => reason === 'backend_unavailable' && computer.oneTime !== 'terminal';
    const did = data.actions!.filter((action) => action.status === 'installed' && !isTheirs(action));
    expect([args.includes('--bootstrap-backends'), args.includes('--no-bootstrap')], this.why('the answer to the one-time setup')).toEqual([seen.setUp === 'yes', seen.setUp === 'no']);
    if (seen.setUp) counted.setups++;
    for (const { ref, otherSource } of did) {
      const rows = seen.comes.filter(({ says }) => says.includes(`${ref!}`) && (!otherSource || says.includes(otherSource)));
      expect(rows, this.why(`one row with the package ${ref} and its source`)).toHaveLength(1);
    }
    expect(seen.comes.map(({ name }) => name), this.why('the apps of the run')).toHaveLength(did.length);
    expect(Number(/install (\d+) /i.exec(seen.label)?.[1] ?? 0), this.why('the number on the button')).toBe(did.length);
    expect(data.actions!.filter((action) => isTheirs(action) && !waits(action)).map(({ name }) => name).sort(), this.why('the apps that no run installs')).toEqual(seen.kept);

    const nameOfModule = (id: string) => ALL_MODULES.find((module) => module.id === id)!.name!;
    const files = args.includes('--enable-restore') ? (data.restoreEntries ?? []).flatMap((entry) => (entry.module && entry.type !== 'config-set' && (entry as { selected?: boolean }).selected ? [entry.module] : [])) : [];
    const written = [...data.configResolutions ?? [], ...data.settings ?? []].filter(({ status }) => status === 'restored' || status === 'applied').map(({ moduleId }) => moduleId!).filter((id) => ALL_MODULES.some((module) => module.id === id));
    const back = [...new Set([...written, ...files].map(nameOfModule))].sort();
    expect(back, this.why('the settings of the run')).toEqual(seen.settings);
    const own = args.includes('--enable-restore') && (data.restoreEntries ?? []).some((entry) => !entry.module && (entry as { selected?: boolean }).selected);
    expect(own, this.why('the files of the setup itself')).toBe(seen.own);

    counted.runs++;
    if (did.length < data.actions!.length || args.includes('--only')) counted.partial++;
    if (back.length > 0) counted.settings++;
    if (own) counted.own++;
    if (did.some(({ mapping }) => mapping)) counted.others++;
  }
}

/** The same numbers for the same seed. */
function numbers(seed: number) {
  let state = seed * 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { chance: (part: number) => next() < part, pick: <T,>(from: readonly T[]): T => from[Math.floor(next() * from.length)] };
}

/** More walks, for a longer look: `WALKS=200 FIRST_WALK=1000`. */
const WALKS = Number(process.env.WALKS ?? 8 * SHAPES.length);
const FIRST = Number(process.env.FIRST_WALK ?? 0);
const BATCH = 8;

describe('a run does what the screen shows at the press', () => {
  afterEach(removeSetup);

  it.each(Array.from({ length: Math.ceil(WALKS / BATCH) }, (_, batch) => FIRST + batch * BATCH))('over random walks, from walk %i', async (first) => {
    const before = { ...counted };
    for (let seed = first; seed < first + BATCH; seed++) {
      const { chance, pick } = numbers(seed + 1);
      const walk = new Walk(new Computer(seed, chance, pick), chance, pick);
      const { entries, modules, own, windows, locked, breaks, ends } = walk.computer;
      walk.tell(`seed ${seed}: ${entries.map(({ row }) => row.id).join(', ')}; ${modules.map(({ id, open, end }) => `${id}${open ? ' open' : ''}${end ? ` ${end.status}` : ''}`).join(', ')}; own ${own.length}; ${windows ? 'Windows' : 'Linux'}${locked ? '; locked' : ''}; breaks ${breaks}; ${Object.entries(ends).map(([id, [end]]) => `${id} ${end}`).join(', ')}`);
      await walk.open();
      await walk.lead();
      holdTrue(await walk.world(), walk.why);
      // Some of the choices that a walk starts with go to the run as they are.
      const { shape, round } = walk.computer;
      const isLed = (shape === 'files' && round === 0) || (shape === 'alone' && round % 2 === 0) || (shape === 'small' && round % 4 === 2);
      for (let step = isLed ? 6 : 0; step < 6; step++) {
        if (chance(0.1)) walk.install();
        await walk.change();
        if (chance(0.5)) holdTrue(await walk.world(), walk.why);
      }
      if (!isLed && chance(0.4)) walk.edit();
      await walk.press();
      cleanup();
      removeSetup();
    }
    // Walks that never start a run would prove nothing.
    expect(counted.runs - before.runs).toBeGreaterThan(2);
  }, 120_000);

  // Chance makes it too rarely that an error comes while apps still wait.
  it.each([1, 2])('and says what waits when the run stops after %i of 3 apps', async (stopsAfter) => {
    const never = () => false;
    const { pick } = numbers(stopsAfter);
    const walk = new Walk(new Computer(0, never, pick), never, pick);
    walk.computer.entries = POOL.filter(({ row }) => ['browser', 'notes', 'paint'].includes(row.id));
    walk.computer.breaks = 'error';
    walk.computer.stopsAfter = stopsAfter;
    walk.tell(`3 apps, and the run stops after ${stopsAfter}`);
    const before = counted.broken;
    await walk.open();
    await walk.press();
    expect(counted.broken - before).toBe(1);
    cleanup();
  });

  it('and the walks reached each part of a setup, and each sentence', () => {
    // Other walks reach other parts and other sentences.
    if (process.env.FIRST_WALK) return;
    for (const [part, times] of Object.entries(counted)) expect(times, part).toBeGreaterThan(1);
    // Two apps that write to the same place are in `App.setup-clash.test.tsx`: in a walk, more is to know beside it, and
    // one line stands for all of that.
    // Settings that were all here before are in `components/app/setup/came-back.test.ts`.
    // Settings that the engine names no app for, although an app has them, are in `App.setup-lists.test.tsx`.
    // The two about an app that is not found, or not yet in full, are in `components/app/setup/run-rows.test.ts`, with
    // those about an answer that no engine of today gives, the two about files of an app that the save does not have, and
    // the two about settings that go first or that cannot be put back here. Those about a file that the engine holds back
    // are in `App.setup-own-files.test.tsx` too, and those about a first start in `App.setup-versions.test.tsx`. That all
    // apps can be ticked at once when only the files of the setup are is rare by chance: walk 70049 has it. The setups
    // of these walks have too few apps for the two headings about most of them: they are in `components/app/setup/rows.test.ts`.
    // What the row of an app says about its settings is in `components/app/setup/settings-left.test.ts` and
    // `App.setup-try-again.test.tsx`. The reasons that a row has now stand in the list of all settings only when more is to
    // read about one app. The saves of these walks have no day: the two sentences with one are in
    // `components/app/intent/setup-flow-save-contents.test.tsx`.
    // A setup of these walks that has places on a network always has files too: those without are in `App.setup-restore.test.tsx`.
    // The one-time setup as the only work is in `components/app/setup/setup-board.test.tsx`. An app that got no yes always
    // has the longer word of its row. A save with files that no setup brings back, and an end without an undo beside it,
    // are in `components/app/setup/setup-finished.test.tsx`. Each run here can be undone, so the two about a run without an
    // undo are in `components/app/setup/setup-run.test.tsx`, with the one that counts what is left when nothing went wrong.
    // Only one app of these walks is here from the start, so the line about all of several is in
    // `App.setup-states.test.tsx`. Only one needs the one-time setup, so the button for several is in
    // `components/app/intent/setup-flow-backend-setup.test.tsx`. A run that did that setup and brought no app is in
    // `App.backend-setup.test.tsx`. The engine of these walks has no command for the settings that stay: their lines are
    // in `App.settings-stay.test.tsx` and `components/app/setup/setup-stays.test.tsx`.
    expect(SENTENCES.filter((sentence) => !readSentences.has(sentence)).map(({ where, says }) => `${where}: ${says}`)).toEqual([
      'app: In place of “{name}”',
      'app: Comes without something the original had',
      'heading: Some settings of {name} are ready',
      'heading: Most apps are already here',
      'heading: Almost every app is already here',
      'line: This computer has all {n} {app|apps} from {name}',
      'line: Endstate did not say how some settings ended',
      'line: {n} {thing is|things are} left for you',
      'count: {n} licences',
      'app: did not get your yes',
      'settings: The ones from {day}',
      'settings: From the save of {day}',
      'settings: Some settings of {name} come along',
      'settings: The settings of {name} wait for a start of {the app|these apps}',
      'settings: Some settings of {name} wait for a start of {the app|these apps}',
      'settings: Start {it|them} once, then set up again',
      'own: Files for the app{|s} that the setup calls {name} wait for a start of {the app|these apps}',
      'settings: The others come along now',
      'settings: Close {name} first, or some of {its|their} settings stay as they are',
      'settings: Endstate could not check whether {name} {is|are} open',
      'settings: Restart the computer and leave {name} closed, then try again',
      'settings: {name} write to the same place, so neither comes along. Leave one out.',
      'own: Check the places of the setup',
      'own: It stays out, because the settings of an app go to the same place and come first',
      'own: One of them stays out, because the settings of an app go to the same place and come first',
      'own: {name} stays out, because the settings of an app go to the same place and come first',
      'own: {n} of them stay out, because the settings of an app go to the same place and come first',
      'settings: The settings were already here',
      'settings: Endstate did not say whether everything came back: {names}',
      'settings: Settings of {names} did not come back, because {its app was|their apps were} not in this run',
      'settings: To bring them back, set up again with every app',
      'settings: Settings of {names} did not come back, because Endstate did not find where they go. Set up again to try once more.',
      'settings: Settings of {names} did not come back, because {its app|their apps} could not be installed. Try installing {it|them} again.',
      'settings: Some settings of {names} did not come back, because {its app|their apps} could not be installed. Try installing {it|them} again.',
      'settings: The save does not have {files}',
      'settings: Use another save, or make a new one',
      'settings: The save does not have these files. Use another save, or make a new one.',
      'settings: Endstate did not say whether the settings of {names} came back. Look at them in the app.',
      'settings: Close the app, then try again',
      'settings: The settings of an app of this setup go to the same place, and they come first',
      'settings: Another part of this setup writes to the same place, and Endstate writes neither',
      'settings: Its settings can come back only after a start of the app. Start it once, then set up again.',
      'settings: Their settings can come back only after a start of these apps. Start them once, then set up again.',
      'settings: This version of Endstate cannot put these settings back here',
      'settings: Another part of this setup writes the same files. Set up again and leave one of them out.',
      'settings: Endstate could not write all the files',
      'settings: Endstate could not apply or verify this setting',
      'settings: Endstate put back what was there before',
      'settings: Endstate could not put back what was there before, so look at them in the app',
      'button: Select all apps',
      'button: Leave these apps out',
      'button: Do the one-time setup',
      'button: See the places',
      'button: Bring back some settings',
      'left: Check again',
      'left: Put settings in',
      'left: {name}: It was open, so some of its settings did not come back. Close it first',
      'left: {name}: Open it once and close it. Then put its settings in',
      'left: {name}: Open it once and close it. Then put some of its settings in',
      'left: {name}: Some of its settings are not in',
      'left: Close the app',
      'left: {name}: Keep this save: it has files of this app that a setup does not bring back',
      'settings: Settings of {n} {app|apps} stay in the save',
      'settings: Keep this save: settings of {n} {app|apps} stay in it',
      'settings: Some settings stay in the save',
      'settings: Keep this save: some settings stay in it',
      'settings: Keep this save: some settings of {name} stay in it',
      'settings: Endstate could not check whether settings stay in the save',
      'settings: Keep this save: Endstate could not check whether settings stay in it',
      'way: No app was installed, so there is none to undo. The one-time setup stays on this computer.',
      'way: “Undo changes”, on the page with your saves, shows what can go back',
    ]);
  });
});
