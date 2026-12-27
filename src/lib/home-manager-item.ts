/**
 * The Home Manager configuration of a setup, in plain words. The engine reports it in the phase `config` as an
 * item with the name `home-manager`. It is no app and no restored setting, and no undo of a setup takes it back.
 */
import type { EndstateApplyData } from '../types';
import type { AppEvent, SemanticColor } from './apply-utils';
import { SAYS_ONLY_THE_CODE, causeSaid, engineSentence } from './engine-sentence';
import { asLine } from './setup-text';
import { HOME_MANAGER_ITEM, isEngineItemStatus, type EnginePhase, type ItemEvent } from './streaming-events';

export const HOME_MANAGER_CONFIGURATION = 'Home Manager configuration';

interface Outcome {
  shortLabel: string;
  color: SemanticColor;
  /** The person has to do something, so the row leads the list. */
  needsAction?: boolean;
  text: string;
}

/** What each status of the engine means. `present` and `skipped` come from a check, the others from a run. */
const OUTCOMES = new Map<unknown, Outcome>([
  ['would_configure', { shortLabel: 'TO ACTIVATE', color: 'action', text: 'The setup will activate it' }],
  ['configuring', { shortLabel: 'ACTIVATING', color: 'info', text: 'Endstate is activating it' }],
  ['configured', { shortLabel: 'ACTIVATED', color: 'success', text: 'It is active now' }],
  ['action_required', {
    shortLabel: 'MANUAL', color: 'warn', needsAction: true,
    text: 'Not activated, because you have one of your own. Import the module that Endstate made into it.',
  }],
  ['failed', { shortLabel: 'FAILED', color: 'error', text: 'Couldn\'t activate this configuration' }],
  ['present', { shortLabel: 'CONFIRMED', color: 'success', text: 'It is active' }],
  ['skipped', { shortLabel: 'SKIPPED', color: 'muted', text: 'Endstate left it out' }],
]);

/** A status that this version does not know. The row says so, because to leave it out would look like "nothing happened". */
const UNKNOWN: Outcome = { shortLabel: 'UNKNOWN', color: 'warn', text: 'What happened to it is not known' };

/** Why it failed or was not checked, for each reason that the engine gives. */
const REASONS = new Map<unknown, string>([
  ['target_collision', 'Another part of this setup writes the same files'],
  ['target_detection_failed', 'Endstate could not check which files it writes'],
  ['home_files_would_be_removed', 'It would remove files of your current Home Manager configuration'],
  ['recovery_required', 'An interrupted restore has to be finished first'],
  ['setting_conflict', 'It would write a setting that changed after an earlier restore'],
  ['unreadable', 'Endstate could not read its state'],
  ['missing', 'It is not active, or one of its files is missing'],
  ['config_drift', 'It is not as the setup should have left it'],
  ['restore_not_enabled', 'The setup ran without its settings'],
  ['file_expectations_unavailable', 'Endstate has no record of its files'],
]);

/** Whether this app has words for a reason of the configuration. */
export const knowsHomeManagerReason = (reason: string): boolean => REASONS.has(reason);

/** The numbers of two generations say nothing to a person. The words of this app for the reason do. */
const OF_GENERATIONS = /^home-manager generation \d+ is active, want \d+/i;

/** Why, in the words of this app or in those of the engine. Undefined when neither has more than the status says. */
function whyOf(reason: string | null | undefined, sent: string | null | undefined): string | undefined {
  if (!reason) return undefined;
  const message = OF_GENERATIONS.test(sent ?? '') ? undefined : sent;
  const why = causeSaid(reason, message) ?? REASONS.get(reason) ?? (message && !SAYS_ONLY_THE_CODE.includes(message) ? engineSentence(message) : undefined);
  return why && asLine(why);
}

/** The status word and colour of the row. */
export function homeManagerOutcome(status: unknown): Outcome {
  return OUTCOMES.get(status) ?? UNKNOWN;
}

/** An app can have the name `home-manager` too, but never this phase, and never a status that no app has. */
export function isHomeManagerItem(event: ItemEvent, phase: EnginePhase | undefined): boolean {
  return event.name === HOME_MANAGER_ITEM && (phase === 'config' || !isEngineItemStatus(event.status));
}

/** The row of the configuration. The engine's own words, and a place on the disk, are only in the hover title. */
export function homeManagerRow({ status, reason, message, detail }: {
  status: unknown;
  reason?: string | null;
  message?: string | null;
  detail?: string;
}): AppEvent {
  const text = (status === 'failed' || status === 'skipped' ? whyOf(reason, message) : undefined) ?? homeManagerOutcome(status).text;
  const known = OUTCOMES.has(status);
  return {
    // One key for the start and the end of the activation, so that the end takes the place of the start.
    app: 'home-manager configuration',
    kind: 'home-manager',
    configStatus: String(status),
    action: text,
    timestamp: Date.now(),
    name: HOME_MANAGER_CONFIGURATION,
    secondary: text,
    title: [`${HOME_MANAGER_CONFIGURATION} · ${text}`, message?.trim(), detail, !known && status ? `Status: ${String(status)}` : '']
      .filter(Boolean).join('\n'),
  };
}

/**
 * The rows of a run that is over. The result of the run says whether the configuration is active, also when an event
 * did not arrive. What neither of them says is not known: a row never stays at work, and is never called done.
 */
export function settleHomeManager(events: AppEvent[], stage: EndstateApplyData['homeManager']): AppEvent[] {
  const row = events.find((event) => event.kind === 'home-manager');
  if (!row && !stage) return events;
  const own = stage?.ownershipAction;
  const settled = stage?.activated ? 'configured' : own ? 'action_required' : row && row.configStatus !== 'configuring' ? undefined : 'unknown';
  if (!settled || (settled === 'configured' && row?.configStatus === settled)) return events;
  const end = homeManagerRow({ status: settled, message: own?.message, detail: own?.modulePath });
  return row ? events.map((event) => (event === row ? end : event)) : [...events, end];
}

/** What the check after a setup found. The engine writes `skip` and `skipped` for a check that it left out. */
export function homeManagerCheckText({ status, reason, message }: { status: string; reason?: string; message?: string }): string {
  const why = whyOf(reason, message);
  if (status === 'fail') return why ?? 'Check failed';
  if (status === 'skip' || status === 'skipped') return why ? `Not checked · ${why}` : 'Not checked';
  return 'The result of its check is not known';
}
