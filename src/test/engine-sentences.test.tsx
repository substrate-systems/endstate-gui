/**
 * A true sentence of the engine is never replaced by one that says less. Each place of the app that shows a reason or a
 * warning gets each code of the engine, and codes that no engine has, with an invented sentence. It has to show that
 * sentence, or words of this app that are about this code.
 */
import { describe, expect, it } from 'vitest';
import { CommandWarningList } from '@/components/app/command-warning-list';
import { ConfigResolutionList } from '@/components/app/intent/config-resolution-list';
import { SetupSettingResults } from '@/components/app/intent/destination-setup-details';
import { appRows, setupIn } from '@/components/app/setup/app-rows';
import { progressRows, resultRows, stayedOut, stayedOutList, stayedOutText } from '@/components/app/setup/run-rows';
import { itemEventToAppEvent, reconcileLiveActivity } from '@/lib/apply-utils';
import { homeManagerCheckText, homeManagerRow } from '@/lib/home-manager-item';
import { hasSeveralCauses } from '@/lib/engine-sentence';
import { restoreEventToAppEvent } from '@/lib/restore-activity';
import { NO_CHOICES } from '@/lib/setup-choices';
import { setupScreen } from '@/lib/setup-look';
import { settingsRows } from '@/lib/setup-settings';
import { parseInstallUpdates } from '@/lib/update-answer';
import { planQuestion, resultGroups } from '@/lib/update-words';
import type { ApplyAction, ConfigResolution } from '@/types';
import { fakeLook } from './fake-look';
import LIST from './engine-codes.json';
import { answerOf, app, known, module, written } from './save-answer';
import { checkSetup } from './setup-run';
import { cleanup, renderWithProviders, screen } from './test-utils';

const SENTENCE = 'The blue lamp of the tool is still warm';
const INVENTED = ['a_code_of_tomorrow', 'tomorrow', 'constructor', 'toString'];
const ALL = [...Object.keys(LIST.codes), ...INVENTED];

const textOf = (node: React.ReactNode): string => {
  const { container } = renderWithProviders(<>{node}</>);
  // The line itself, and not what stands behind "Details".
  container.querySelectorAll('details, [data-testid="details"]').forEach((one) => one.remove());
  const text = container.textContent ?? '';
  cleanup();
  return text;
};

const notes = (more: Partial<ApplyAction>): ApplyAction => ({ id: 'notes', ref: 'Example.Notes', driver: 'winget', name: 'Notes', status: 'to_install', ...more });
/** The row of one app before a run, with everything that a person can open on it. */
const rowsOf = (action: ApplyAction) => {
  const look = fakeLook({ apps: [action] });
  const board = setupScreen(look, NO_CHOICES);
  return appRows({ screen: board, setup: setupIn(board.backendSetup), answer: look.answer, matches: {}, system: 'Linux', restores: false });
};
const shown = ({ word, note, lines }: { word?: string; note?: string; lines: Array<{ label?: string; text: string }> }) => [word, note, ...lines.map(({ text }) => text)].filter(Boolean).join(' | ');
const resolution = (more: Partial<ConfigResolution>): ConfigResolution => ({
  captureId: 'one', moduleId: 'apps.notes', configSetId: 'preferences', targetCandidates: [], resolution: 'unknown', status: 'skipped', reason: null, label: 'Not restored', message: '', migrationPath: [], resolvedTargets: [], remediation: null, ...more,
} as ConfigResolution);
const settingsRow = (answer: object) => {
  const [row] = settingsRows({ dryRun: true, actions: [], ...answer } as never, NO_CHOICES);
  return row?.why ?? '';
};
const left = (run: object) => stayedOut({ settings: [{ id: 'apps.notes', displayName: 'Notes', owners: ['notes'], entries: 0, captures: [] }], boxes: [] } as never, run as never, ['apps.notes']).flatMap((one) => [stayedOutText(one, false), JSON.stringify(stayedOutList(one) ?? '')]).join(' | ');
const update = (status: string, reason: string, message: string | undefined, dryRun: boolean) => {
  const answer = parseInstallUpdates({ dryRun, permission: { asks: [] }, apps: [{ source: 'winget', ref: 'Example.Notes', name: 'Notes', status, reason, message, canRetry: false }] }, dryRun);
  if (dryRun) return planQuestion(answer, true).rows.map(({ says }) => says).join(' | ');
  const groups = resultGroups({ results: answer.apps, alsoChanged: [] } as never);
  return groups.map(({ title, apps }) => [title, ...apps.map(({ note }) => note)].join(' | ')).join(' | ');
};
const saveText = (save: ReturnType<typeof known>) => JSON.stringify([save.rows.map(({ word }) => word), save.missing.map(({ why }) => why), save.stays, save.notes, save.logins, save.unsure, save.unreadWords, save.gone]);

type Place = (code: string, message: string | undefined) => string;
const PLACES: Record<string, Place> = {
  'an app before the run': (reason, message) => shown(rowsOf(notes({ status: 'skipped', reason, message }))[0]),
  'an app from another system before the run': (reason, message) => shown(rowsOf(notes({ status: 'skipped', driver: 'catalog', ref: null, reason, message, mapping: { sourceId: 'winget:Example.Notes', class: 'unsupported', reason } } as never))[0]),
  'an app of the run while it runs': (reason, message) => {
    const event = itemEventToAppEvent({ id: 'Example.Notes', driver: 'winget', name: 'Notes', status: 'failed', reason, message } as never, 'apply');
    return progressRows(rowsOf(notes({})), [event])[0].word ?? '';
  },
  'an app in the list of what happened': (reason, message) => reconcileLiveActivity([], [notes({ status: 'failed', reason, message })])[0].secondary ?? '',
  'an app after the run': (reason, message) => {
    const before = rowsOf(notes({}));
    return shown(resultRows(before, { dryRun: true, actions: [notes({})] } as never, { actions: [notes({ status: 'failed', reason, message })] }, 'Linux')[0]);
  },
  'an app that the run left out': (reason, message) => {
    const before = rowsOf(notes({}));
    return shown(resultRows(before, { dryRun: true, actions: [notes({})] } as never, { actions: [notes({ status: 'skipped', reason, message })] }, 'Linux')[0]);
  },
  'the settings of an app before the run': (reason, message) => settingsRow({ configResolutions: [resolution({ reason, message })] }),
  'a preference before the run': (reason, message) => settingsRow({ settings: [{ id: 'one', moduleId: 'apps.notes', status: 'skipped', reason }], warnings: message ? [{ code: reason, moduleId: 'apps.notes', message }] : [] }),
  'the saved versions': (reason, message) => textOf(<ConfigResolutionList resolutions={[resolution({ reason, message })]} />),
  'the values of a setup': (reason, message) => textOf(<SetupSettingResults items={[{ id: 'one', status: 'skipped', reason, message, moduleId: 'apps.notes', name: 'Notes' }]} />),
  'the values of an undo': (reason, message) => textOf(<SetupSettingResults undo items={[{ id: 'one', status: 'skipped', reason, message, moduleId: 'apps.notes', name: 'Notes' }]} />),
  'settings that did not come back': (reason, message) => left({ configResolutions: [resolution({ status: 'failed', reason, message })] }),
  'settings that the run left out': (reason, message) => left({ configResolutions: [resolution({ reason, message })] }),
  'a file of the setup': (reason, message) => {
    const event = restoreEventToAppEvent({ version: 1, runId: 'run', timestamp: '2031-05-04T09:00:00Z', event: 'restore-item', id: 'file', status: 'failed', reason, message, target: '~/notes.ini', source: './notes.ini' } as never, {} as never);
    const [one] = stayedOut({ settings: [], boxes: [] } as never, { appEvents: [event] } as never, []);
    return [event.secondary, one && stayedOutText(one, false)].join(' | ');
  },
  'a warning': (code, message) => textOf(<CommandWarningList warnings={[{ code, message: message ?? '' }]} />),
  'a warning about settings': (code, message) => textOf(<CommandWarningList warnings={[{ code, message: message ?? '', moduleId: 'apps.notes' }]} moduleNames={{ 'apps.notes': 'Notes' }} />),
  'Home Manager in a run': (reason, message) => homeManagerRow({ status: 'failed', reason, message }).secondary ?? '',
  'Home Manager in the check': (reason, message) => homeManagerCheckText({ status: 'fail', reason, message }),
  'settings that are not in a save': (reason, message) => saveText(known(answerOf([app('Notes')], [module('Notes', { status: 'error', reason, filesCaptured: 0, errors: message ? [message] : [] })]))),
  'a warning of a save about settings': (code, message) => { const look = answerOf([app('Notes')], [module('Notes')], { warnings: [{ code, message: message ?? '', moduleId: 'apps.notes' }] }); return saveText(written(look, look)); },
  'a warning of a save': (code, message) => { const look = answerOf([app('Notes')], [module('Notes')], { warnings: [{ code, message: message ?? '' }] }); return saveText(written(look, look)); },
  'an update before the run': (reason, message) => update('skipped', reason, message, true),
  'an update after the run': (reason, message) => update('failed', reason, message, false),
};

/** Here the engine means one thing with the code, or the place gives no reason for it, so words of the place stand. */
const OWN_WORDS: Record<string, readonly string[]> = {
  'a warning': ['network_path_not_checked'],
  'a warning about settings': ['network_path_not_checked', 'setting_conflict'],
  // Nobody looked at them, and the box stays.
  'the settings of an app before the run': ['not_checked'],
  'a preference before the run': ['not_checked'],
};

describe('what the engine says', () => {
  it.each(Object.entries(PLACES))('is never replaced by less: %s', (name, place) => {
    // What the place says of a code that it does not know, without a sentence.
    const less = new Set(INVENTED.map((code) => place(code, undefined)));
    const wrong = ALL.flatMap((code) => {
      const text = place(code, `${SENTENCE}.`);
      if (text.includes(SENTENCE) || OWN_WORDS[name]?.includes(code)) return [];
      return hasSeveralCauses(code) || INVENTED.includes(code) || less.has(text) || /cannot explain|gave no reason/.test(text) ? [`${code}: ${text}`] : [];
    });
    expect(wrong).toEqual([]);
  });
});

describe('the check after a setup', () => {
  it.each([['app', 'fail'], ['app', 'skipped'], ['file-exists', 'fail'], ['registry-value-equals', 'skipped'], ['setting', 'skipped']])('says why, for each %s that is %s, and never names a kind of check', async (type, status) => {
    const results = ALL.map((reason, i) => ({ type, ...(type === 'app' ? { id: `one-${i}`, name: `Tool ${i}` } : type === 'setting' ? { id: `one-${i}` } : {}), status, reason, message: `${SENTENCE}, number ${i}.` }));
    const data = { summary: { total: results.length, pass: 0, fail: status === 'fail' ? results.length : 0, skipped: status === 'fail' ? 0 : results.length }, results };
    await checkSetup({ onVerify: async () => ({ success: status !== 'fail', envelope: { success: status !== 'fail', command: 'verify', data } }) as never });
    const section = await screen.findByRole('region', { name: 'Check of this setup' });
    const lines = [...section.querySelectorAll(type === 'setting' ? 'li' : 'p')].map((line) => line.textContent ?? '');
    // The saved values that no check looks at have one line together.
    const passed = type === 'registry-value-equals' ? ['not_restored'] : [];
    const told = lines.filter((line) => !/^Something is missing|^The check is not complete$|checks passed$|does not check it here/.test(line));
    expect(told).toHaveLength(ALL.length - passed.length);
    ALL.filter((code) => !passed.includes(code)).forEach((code, i) => {
      if (hasSeveralCauses(code) || INVENTED.includes(code)) expect(told[i], code).toContain(SENTENCE);
      expect(told[i], code).not.toMatch(/cannot explain|gave no reason|registry-value|file-exists/);
    });
    expect(lines.filter((line) => line.includes('does not check'))).toEqual(passed.length > 0 ? ['1 saved value · Endstate does not check it here'] : []);
  });
});
