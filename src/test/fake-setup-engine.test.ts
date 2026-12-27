import { describe, expect, it } from 'vitest';
import type { ApplyAction, EndstateApplyData, PortableSettingResult, RestoreEntryRow } from '../types';
import { brokenRules } from './answer-rules';
import recorded from './engine-answers/lists.json';
import { answerOf, type FakeModule, type FakeSetup } from './fake-setup-engine';

interface Decided {
  error?: string;
  actions?: Array<ApplyAction & { carriedBy?: string }>;
  restoreEntries?: RestoreEntryRow[];
  restoreModulesAvailable?: EndstateApplyData['restoreModulesAvailable'];
  configResolutions?: Array<{ moduleId: string; configSetId: string; resolution?: string; status: string; reason?: string | null; selected?: boolean }>;
  settings?: Array<Pick<PortableSettingResult, 'appId' | 'moduleId' | 'id' | 'status' | 'reason' | 'selected'>>;
  homeManager?: unknown;
  warnings?: Array<{ code: string; moduleId?: string }>;
}
/** What the engine answered to a pair of lists: a look at every row, and a dry run. */
interface Asked { only?: string[]; filter?: string[]; look: Decided; run: Decided }

/** The setup of a recording, from the look without lists. An app owns the module that has its id. */
function setupOf([{ look }]: Asked[]): FakeSetup {
  const { actions = [], restoreEntries = [], configResolutions = [], settings = [] } = look;
  const rows = restoreEntries.map(({ selected: _selected, ...row }) => row);
  const ids = new Set([...configResolutions, ...settings].map(({ moduleId }) => moduleId).filter((id) => !rows.some(({ type, claimedModule }) => type === 'config-set' && claimedModule === id)));
  const isClaimed = (id: string) => rows.some(({ claimedModule }) => claimedModule === id) && !rows.some(({ module }) => module === id);
  return {
    apps: actions.map(({ carriedBy, selected: _selected, ...row }) => ({ ...row, ...(carriedBy ? { mapping: { carriedBy } } : {}) }) as unknown as ApplyAction),
    modules: [...ids].filter((id) => !isClaimed(id)).map((id): FakeModule => {
      const ofModule = settings.filter(({ moduleId }) => moduleId === id);
      return {
        id, owners: actions.filter((app) => `apps.${app.id}` === id || app.standsFor === id || ofModule.some(({ appId }) => appId === app.id)).map((app) => app.id),
        asks: configResolutions.some(({ moduleId, reason }) => moduleId === id && reason === 'not_checked'), entries: rows.filter(({ module }) => module === id), ...(ofModule.length ? { settings: ofModule.map((preference) => ({ id: preference.id })) } : {}),
      };
    }),
    own: rows.filter(({ module }) => !module),
  };
}

const sorted = <T>(rows: T[]): T[] => [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

/** What both engines have to agree on. A run lists its apps by package manager, a look in the order of the file. */
const decided = ({ actions = [], restoreEntries = [], configResolutions = [], settings = [], restoreModulesAvailable = [], homeManager, warnings = [] }: Decided, isLook: boolean) => ({
  actions: (isLook ? <T>(rows: T[]) => rows : sorted)(actions.map(({ id, status, reason, selected }) => [id, status ?? null, reason ?? null, selected ?? null])),
  restoreEntries: sorted(restoreEntries.map(({ module, claimedModule, configSetId, type, target, selected }) => [module ?? null, claimedModule ?? null, configSetId ?? null, type, target ?? null, selected ?? null])),
  restoreModulesAvailable: sorted(restoreModulesAvailable.map(({ id, entryCount }) => [id, entryCount])),
  configResolutions: sorted(configResolutions.map(({ moduleId, configSetId, status, reason, selected }) => [moduleId, configSetId, status, reason ?? null, selected ?? null])),
  settings: sorted(settings.map(({ moduleId, id, status, reason, selected }) => [moduleId, id, status, reason ?? null, selected ?? null])),
  homeManager: !!homeManager,
  warnings: sorted(warnings.map(({ code, moduleId }) => [code, moduleId ?? null])),
});

describe('the fake engine decides what the real one decided', () => {
  for (const [name, asked] of Object.entries(recorded as unknown as Record<string, Asked[]>)) {
    const setup = setupOf(asked);
    for (const { only, filter, ...answers } of asked) {
      const lists = [...(filter ? ['--enable-restore', '--restore-filter', filter.join(',')] : []), ...(only ? ['--only', only.join(',')] : [])];
      it.each(['look', 'run'] as const)(`${name}, ${lists.join(' ') || 'no lists'}: %s`, (kind) => {
        const { data, error } = answerOf(setup, 'apply', ['--dry-run', ...(kind === 'look' ? ['--show-left-out'] : []), ...lists]);
        if (answers[kind].error) return expect(error?.code).toBe(answers[kind].error);
        // The rules hold for the real engine, so the stand-in has to keep them too.
        for (const answer of [answers[kind], data]) expect(brokenRules(answer, { isLook: kind === 'look', isWhole: !only })).toEqual([]);
        expect(decided(data as Decided, kind === 'look')).toEqual(decided(answers[kind], kind === 'look'));
      });
    }
  }
});

/** What `docs/contracts/cli-json-contract.md` says of rows and lists, and no recording has. */
describe('the fake engine follows the contract', () => {
  const app = (id: string, more: Partial<ApplyAction> = {}): ApplyAction => ({ id, ref: `Example.${id}`, driver: 'winget', name: id, status: 'to_install', ...more });
  const file = (id: string): RestoreEntryRow => ({ type: 'copy', source: `configs/${id}`, target: `/home/user/.${id}` });
  const data = (setup: FakeSetup, ...args: string[]) => answerOf(setup, 'apply', args).data as unknown as Decided & { outcome: string };

  it('takes settings by the lists, and never by what is installed', () => {
    for (const status of ['present', 'to_install']) {
      const setup: FakeSetup = {
        apps: [app('notes', { status }), app('paint')],
        modules: [{ id: 'apps.notes', owners: ['notes'], settings: [{ id: 'theme' }], entries: [file('notes')] }, { id: 'apps.radio', owners: ['notes'] }, { id: 'apps.folder', owners: ['notes'], folder: true }],
      };
      const look = data(setup, '--dry-run', '--show-left-out', '--enable-restore', '--restore-filter', 'apps.notes,apps.radio,apps.folder', '--only', 'paint,apps.notes,apps.radio,apps.folder');
      expect(look.settings).toMatchObject([{ id: 'theme', selected: false }]);
      expect(look.restoreEntries!.filter(({ type }) => type === 'copy')).toMatchObject([{ module: 'apps.notes', selected: true }]);
      expect(look.configResolutions).toMatchObject([{ moduleId: 'apps.radio', selected: false }, { moduleId: 'apps.folder', selected: true, ...(status === 'present' ? { status: 'planned' } : { status: 'skipped', reason: 'target_not_detected' }) },
        // The engine makes one set of the plain files of a module, also beside its preferences.
        { moduleId: 'apps.notes', resolution: 'legacy_unverified', selected: true }]);
      const off = data(setup, '--dry-run', '--show-left-out');
      expect([...off.settings!, ...off.configResolutions!, ...off.restoreEntries!].map(({ selected }) => selected)).not.toContain(true);
    }
  });

  it('installs nothing that the person gets themselves, and looks at a place on a network only in a run', () => {
    const manual = (id: string, more: object) => app(id, { ref: null, driver: 'manual', manual: { verifyPath: '//server/x' }, ...more });
    const setup: FakeSetup = { apps: [manual('scan', { reason: 'manual_required' }), manual('disk', { status: 'skipped', reason: 'network_path_not_checked' }), manual('tape', { status: 'skipped', reason: 'network_path_not_checked' })], onNetwork: ['disk'] };
    expect(data(setup, '--dry-run').actions!.map(({ status, reason }) => [status, reason])).toEqual([['to_install', 'manual_required'], ['skipped', 'network_path_not_checked'], ['skipped', 'network_path_not_checked']]);
    expect(data(setup).actions!.map(({ status, reason }) => [status, reason])).toEqual([['skipped', 'manual_required'], ['present', undefined], ['skipped', 'manual_required']]);
  });

  it('ends a run in every way that the engine has', () => {
    const setup: FakeSetup = {
      apps: [app('notes'), app('mail'), app('paint'), app('radio')], modules: [{ id: 'apps.notes', owners: ['notes'], end: { status: 'rolled_back', reason: 'commit_failed' } }],
      ends: { mail: { rebootRequired: true }, paint: { status: 'failed', reason: 'cancelled_by_user' }, radio: { gone: true } },
    };
    expect(data(setup, '--dry-run')).toMatchObject({ outcome: 'preview', actions: [{}, {}, {}, {}] });
    expect(data(setup, '--enable-restore')).toMatchObject({
      outcome: 'partial', configResolutions: [{ status: 'rolled_back' }],
      actions: [{ id: 'notes', status: 'installed' }, { id: 'mail', status: 'installed', rebootRequired: true }, { id: 'paint', status: 'failed', reason: 'cancelled_by_user' }],
    });
    expect(data({ apps: [app('notes'), app('mail', { status: 'present' })], locked: 'winget is busy.' }, '--dry-run').actions).toMatchObject([{ status: 'failed', message: 'winget is busy.' }, { status: 'present' }]);
    // Plain files end one by one, and the engine has one word for them. A look finds out only what the save does not have.
    const files = ['a', 'b'].map((name) => ({ type: 'copy', source: `configs/pad/${name}`, target: `/home/user/${name}` }));
    const plain = (ends: FakeSetup['files'], ...args: string[]) => answerOf({ apps: [], modules: [{ id: 'apps.pad', entries: files }], own: [{ type: 'copy', source: './c', target: '/home/user/c' }], files: ends }, 'apply', ['--enable-restore', ...args]);
    const endsOf = ({ data: said, events }: ReturnType<typeof answerOf>) => [
      ...(said as unknown as Decided).configResolutions!.map(({ status, reason }) => `${status} ${reason ?? '-'}`), ...events.filter(({ event, status }) => event === 'restore-item' && status !== 'restoring').map(({ status, module }) => `${status}${module ? '' : ' (own)'}`),
    ];
    expect(endsOf(plain({}))).toEqual(['restored -', 'restored', 'restored', 'restored (own)']);
    expect(endsOf(plain({ '/home/user/b': 'failed', '/home/user/c': 'failed' }))).toEqual(['rollback_failed -', 'restored', 'failed', 'failed (own)']);
    expect(endsOf(plain({ '/home/user/b': 'failed' }, '--dry-run'))).toEqual(['planned -', 'restored', 'restored', 'restored (own)']);
    expect(endsOf(plain({ '/home/user/b': 'not_in_save' }, '--dry-run'))).toEqual(['failed -', 'restored', 'failed', 'restored (own)']);
    expect(endsOf(plain({ '/home/user/a': 'skipped_up_to_date', '/home/user/b': 'failed' }))).toEqual(['failed -', 'skipped_up_to_date', 'failed', 'restored (own)']);
    expect(endsOf(plain({ '/home/user/a': 'skipped_missing_source', '/home/user/b': 'skipped_missing_source' }))).toEqual(['skipped -', 'skipped_missing_source', 'skipped_missing_source', 'restored (own)']);
    const open: FakeSetup = { apps: [app('notes', { status: 'present' })], modules: [{ id: 'apps.notes', owners: ['notes'], settings: [{ id: 'theme' }], open: true }] };
    expect(data(open, '--dry-run', '--enable-restore')).toMatchObject({ outcome: 'partial', settings: [{ status: 'skipped', reason: 'app_running' }], warnings: [{ code: 'app_running', moduleId: 'apps.notes' }] });
  });
});

describe('the rules for an answer', () => {
  const answer = (more: object) => ({
    restoreEntries: [{ type: 'copy', module: 'apps.pad', source: 'configs/pad', target: '/home/user/pad' }],
    restoreModulesAvailable: [{ id: 'apps.pad', displayName: 'Pad', entryCount: 1 }],
    configResolutions: [{ moduleId: 'apps.pad', captureId: 'c', configSetId: 'legacy', resolution: 'legacy_unverified', reason: null, ...more }],
  });

  it('let plain files end only as the engine ends them', () => {
    for (const end of [{ status: 'restored' }, { status: 'failed' }, { status: 'rollback_failed' }, { status: 'skipped' }, { status: 'skipped', reason: 'already_up_to_date' }, { status: 'failed', reason: 'target_collision' }]) {
      expect(brokenRules(answer(end)), JSON.stringify(end)).toEqual([]);
    }
    for (const end of [
      { status: 'rolled_back' }, { status: 'rolled_back', reason: 'commit_failed' }, { status: 'rollback_failed', reason: 'commit_failed' }, { status: 'failed', reason: 'commit_failed' },
      { status: 'restored', reason: 'target_collision' }, { status: 'restored', resolution: 'direct' },
    ]) expect(brokenRules(answer(end)), JSON.stringify(end)).not.toEqual([]);
  });

  it('let a set name versions and folders only where it goes', () => {
    const versionsOf = (more: object) => brokenRules({ configResolutions: [{ moduleId: 'apps.pad', captureId: 'c', configSetId: 'default', resolution: 'direct', status: 'planned', sourceInstance: { rawVersion: '5.1' }, ...more }] } as never)
      .filter((broken) => /folderVersion|another saved version|several/.test(broken));
    for (const good of [{}, { folderVersion: '6.0' }, { status: 'skipped', reason: 'other_version_chosen', savedVersions: ['5.1', '4.2'] }]) expect(versionsOf(good), JSON.stringify(good)).toEqual([]);
    for (const bad of [
      { folderVersion: '5.1' }, { status: 'skipped', reason: 'ambiguous_target_instance', folderVersion: '6.0' },
      { status: 'skipped', reason: 'other_version_chosen' }, { savedVersions: ['5.1'] },
    ]) expect(versionsOf(bad), JSON.stringify(bad)).toHaveLength(1);
  });
});
