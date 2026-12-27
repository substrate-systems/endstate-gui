import { NO_CHOICES, appBoxes, tickBoxes, tickOwn, type SetupChoices } from '../lib/setup-choices';
import { answerOf as readAnswer, type Look } from '../lib/setup-look';
import { runScope, scopeArgs } from '../lib/setup-scope';
import { appModuleKey } from '../lib/settings-kind';
import { moduleNamesOf } from '../lib/setup-settings';
import { isAppEvent } from '../lib/app-event-kind';
import { EngineEnvelopeError } from '../lib/engine-envelope-error';
import type { AppEvent } from '../lib/apply-utils';
import type { ApplyAction, EndstateApplyData, RestoreEntryRow, RunScope } from '../types';
import type { SetupFlowProps } from '../components/app/intent';
import { brokenRules } from './answer-rules';
import { OWN_WORD, answerOf, hashOf, type FakeSetup } from './fake-setup-engine';

type OnPreview = SetupFlowProps['onPreview'];

const STATUS: Record<string, ApplyAction['status']> = { 'To install': 'to_install', OK: 'present', Skipped: 'skipped', Failed: 'failed' };

/** The rows of apps that a test wrote as events, and the names that only its events have. */
const actionsOf = ({ actions, appEvents = [] }: { actions?: ApplyAction[]; appEvents?: AppEvent[] }): ApplyAction[] =>
  actions?.map((row) => ({ ...row, name: row.name ?? appEvents.find(({ app }) => app === row.ref || app === row.id)?.name }))
  ?? appEvents.filter(isAppEvent).map(({ app, name, driver = 'winget', action, statusKey = STATUS[action], reason }) =>
    ({ id: app, ref: driver === 'manual' ? null : app, name, driver, status: statusKey, reason }) as ApplyAction);

/**
 * `onPreview` for a test of the screen alone, which gives only the rows that it is about. The lists say which of them are in
 * the run. `isOdd`: the test wants an answer that no engine gives, because the screen has to bear that too.
 */
export const looks = (rowsFor: (...args: Parameters<OnPreview>) => unknown, { isOdd = false }: { isOdd?: boolean } = {}): OnPreview => async (profile, options) => {
  const data = await rowsFor(profile, options) as Awaited<ReturnType<OnPreview>> & EndstateApplyData;
  if (data.success === false && !data.configResolutions?.length) throw new EngineEnvelopeError(data.error!);
  const { onlyAppIds, selectedModules = [], ownWord } = options.scope ?? {};
  const chosen = new Set(selectedModules.map(appModuleKey));
  const marked = <T extends object>(rows: T[] | undefined, isIn: (row: T) => boolean) => rows?.map((row) => ({ selected: isIn(row), ...row }));
  const named = new Set([...(data.configResolutions ?? []).filter(({ configSetId }) => configSetId !== 'legacy').map(({ moduleId }) => moduleId), ...(data.restoreEntries ?? []).flatMap(({ module, claimedModule }) => module ?? claimedModule ?? [])].map(appModuleKey));
  // The engine has a row for each file that its list of modules counts. A module that is there with a saved set alone is a mistake of the test.
  const listed = (data.restoreModulesAvailable ?? []).filter(({ id }) => !named.has(appModuleKey(id)))
    .flatMap(({ id, entryCount = 1 }) => Array.from({ length: entryCount }, (_, index): RestoreEntryRow => ({ type: 'copy', module: id, target: `/home/user/.${id}-${index}` })));
  // And one for each saved set that it speaks of.
  const saved = (data.configResolutions ?? []).filter(({ captureId, configSetId }) => configSetId !== 'legacy' && !data.restoreEntries?.some((row) => row.captureId === captureId))
    .map(({ moduleId, captureId, configSetId }): RestoreEntryRow => ({ type: 'config-set', module: moduleId, source: `configs/${captureId}`, captureId, configSetId }));
  const rows = [...data.restoreEntries ?? [], ...listed, ...saved];
  const restoreModulesAvailable = data.restoreModulesAvailable?.map((one) => ({ ...one, entryCount: one.entryCount ?? rows.filter(({ type, module }) => type !== 'config-set' && module === one.id).length }));
  const file = { manifestHash: 'the-file', networkPaths: [], ownWord: OWN_WORD, moduleNames: moduleNamesOf(data), runningOnUnix: false };
  const answer = {
    ...data, restoreModulesAvailable,
    actions: marked(actionsOf(data), ({ id }) => !onlyAppIds || onlyAppIds.includes(id)),
    settings: marked(data.settings, ({ moduleId }) => chosen.has(appModuleKey(moduleId))),
    configResolutions: marked(data.configResolutions, ({ moduleId }) => chosen.has(appModuleKey(moduleId))),
    restoreEntries: marked(data.restoreEntries || rows.length ? rows : undefined, ({ module, type }) => (module ? chosen.has(appModuleKey(module)) : type !== 'config-set' && !!ownWord)),
  };
  const broken = isOdd ? [] : brokenRules(answer, { isLook: true });
  if (broken.length > 0) throw new Error(`No engine gives this answer: ${broken.join('; ')}`);
  return { ...data, ...readAnswer(answer, { ...file, ...data }) };
};

/** A look at an invented setup, as the app makes it from the answers of the engine. */
export function fakeLook(setup: FakeSetup, scope?: RunScope): Look {
  const ask = (args: string[]) => {
    const { data, error } = answerOf(setup, 'apply', ['--dry-run', '--show-left-out', '--expect-manifest-hash', hashOf(setup), ...args]);
    if (error) throw new Error(error.message);
    const broken = brokenRules(data, { isLook: true, isWhole: !args.includes('--only') });
    if (broken.length > 0) throw new Error(`No engine gives this answer: ${broken.join('; ')}`);
    return data as unknown as EndstateApplyData;
  };
  const whole = ask([]);
  const file = {
    manifestHash: hashOf(setup), networkPaths: setup.networkPaths ?? [], ownWord: OWN_WORD, moduleNames: moduleNamesOf(whole),
    configModuleMap: whole.configModuleMap, packageModuleMap: whole.packageModuleMap, runningOnUnix: false,
  };
  return { answer: readAnswer(scope ? ask(scopeArgs(scope, 'apply')) : whole, file), scope };
}

/** What a person did on the screen of this look. */
export function choose({ answer }: Look, { tick = [], untick = [], restores = false, own, from = NO_CHOICES, settings = {} }: {
  tick?: string[]; untick?: string[]; restores?: boolean; own?: boolean; from?: SetupChoices; settings?: Record<string, boolean>;
}): SetupChoices {
  const boxes = appBoxes(answer);
  const boxesOf = (ids: string[]) => ids.map((id) => boxes.find((box) => box.ids.has(id))!);
  const choices = tickBoxes(tickBoxes({ ...from, restores, settings: { ...from.settings, ...settings } }, boxesOf(tick), true), boxesOf(untick), false);
  return own === undefined ? choices : tickOwn(choices, answer, own);
}

/** The look before a run, at this setup or at what it is now. */
export const lookAgain = (look: Look, choices: SetupChoices, now: FakeSetup): Look => fakeLook(now, runScope(look.answer, choices));
