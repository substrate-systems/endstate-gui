import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { BackendSetupNotice } from '@/components/app/backend-setup-notice';
import { CommandWarningList, warningTexts } from '@/components/app/command-warning-list';
import type { EngineExecResult } from '@/lib/engine-exec';
import type { CommandWarning, ConfigResolution, EndstateEnvelope, EndstateVerifyData, RestoreEntryRow, StayingItem } from '@/types';
import { cameIn, groupsOf, nameOrCount, stayedOff as groupsOff } from '@/lib/additions';
import { type AppEvent, isUnknownApplyOutcome } from '@/lib/apply-utils';
import { isAppEvent } from '@/lib/app-event-kind';
import { readBackendSetup, withoutBackendSetup, type BackendSetupState } from '@/lib/backend-setup';
import { DetailsDisclosure } from '@/components/ui/details-disclosure';
import { homeManagerOutcome } from '@/lib/home-manager-item';
import { allEntries, entriesOf } from '@/lib/join-apps';
import { countRestoreOutcomes } from '@/lib/restore-activity';
import { claimedApps, claimedPhrase, countOfEntries, entryText } from '@/lib/restore-entries';
import type { StaysFacts } from '@/lib/settings-folder';
import { NOT_IN_ANY_SAVE } from '@/lib/save-known';
import { NOT_IN_THE_SAVE, SAVE_AGAIN, unreadInSave } from '@/lib/save-unread';
import { STAYS_SAVED } from '@/lib/saved-versions';
import { isLeftToDo, staysList } from '@/lib/settings-staying';
import { openExternal } from '@/lib/tauri-bridge';
import { UNDO_LABEL } from '@/lib/undo-copy';
import { asLine } from '@/lib/setup-text';
import { useShowDetails } from '@/lib/use-show-details';
import { ConfigResolutionList } from '../intent/config-resolution-list';
import { SetupSettingResults } from '../intent/destination-setup-details';
import { SetupOwnFiles } from '../intent/setup-own-files';
import type { ApplyResult } from '../intent/setup-flow';
import type { AppRow } from './app-rows';
import { cameBack, cameBackText, hasPlainEnd, sameTogether } from './came-back';
import { isLost, isToldAsLoss, lostSettings, MANY, OWN_FILES, settingsNews, stayedAfter, type NewsLine, type StayedOut, type VersionNews } from './run-rows';
import { countRows, LEFT } from './rows';
import { NewsList } from './news-list';
import { useSetupCheck } from './setup-check';
import { AdditionNames, LeftGroups } from './setup-additions';
import { LowParts, noteButton, PartLists, SetupParts, type SetupPartInfo } from './setup-part';
import { settingsLeft, type SettingsRowLeft } from './settings-left';
import { appModuleKey } from '@/lib/settings-kind';
import type { TryAgain, TryState } from './left-for-you';
import { lookFirst, needsALook } from './look-first';
import { SetupResult } from './setup-result';
import { SetupSteps } from './setup-steps';
import { staysPart, type SettingsFolder } from './setup-stays';
import { wayBack, type Undoes } from './way-back';

/** The outcomes of a one-time setup after which the same consent can simply be given again. */
// nosemgrep: ep-word-set-hint-js -- states of the one-time setup, not free text
const CAN_RETRY: ReadonlySet<BackendSetupState | 'none'> = new Set(['cancelled', 'not-authorized', 'failed']);

/** The warnings with which the engine calls a run done in part. An engine with `staying` says there what is left to do, and never with `config_not_carried`. */
const IN_PART: ReadonlySet<string> = new Set(['config_not_carried', 'source_inventory_unmapped', 'profile_path_unavailable', 'profile_path_conflict', 'recovery_required', 'restore_entry_beside_module']);
const isInPart = ({ code }: CommandWarning, hasStaying: boolean): boolean => IN_PART.has(code) && !(hasStaying && code === 'config_not_carried');

/**
 * The engine passed only apps that came with another one, or that stay behind or are not known yet, or saved versions
 * of settings beside the one that came, as the screen says. That is why it calls the run done in part.
 */
function isWhyInPart(rows: AppRow[], { actions, warnings = [], staying: all }: ApplyResult, hasVersions: boolean, staying: readonly StayingItem[]): boolean {
  const behind = new Set(rows.filter(({ group }) => group === 'behind' || group === 'unknown').map(({ action }) => action.id));
  const passed = (allEntries(actions) ?? []).filter(({ status, reason }) => status === 'skipped' && reason !== 'excluded_by_profile');
  const hasStaying = all !== undefined;
  return (hasVersions || passed.length > 0) && passed.every(({ id, reason }) => reason === 'duplicate_package' || behind.has(id)) && !warnings.some((warning) => isInPart(warning, hasStaying)) && !staying.some(isLeftToDo);
}

/** What a run says at the top when the count of apps does not say it. */
function verdictOf(rows: AppRow[], result: ApplyResult, ranModules: readonly string[], left: readonly StayedOut[] = [], versions: readonly VersionNews[] = [], /** The rows below the apps say what is not in. */ isTold = false): { heading?: string; trouble?: string } {
  const { outcome, dryRun, error, success, appEvents } = result;
  const { installed, restart, flawed, failed, noyes, unclear, unchecked } = countRows(rows);
  // What waits for a first start or for a press is no loss, and its row says so.
  const isLossTold = isTold && left.length === 0;
  const settingsFailed = left.length > 0 || (!isLossTold && (countRestoreOutcomes(appEvents).failed > 0 || lostSettings(result, ranModules)));
  const stopped = success === false || !!error || outcome === 'failed';
  if (isUnknownApplyOutcome(outcome)) return { heading: 'Endstate did not say how this ended', trouble: 'A part of it may be done' };
  if (dryRun) return { heading: stopped || settingsFailed || failed + unchecked > 0 ? 'This was only a try, and it found problems' : 'This was only a try, so nothing was installed', trouble: '' };
  // The apps below say themselves what is left of a setup that is done in part.
  const untold = outcome === 'partial' && !isLossTold && !rows.some(({ group }) => LEFT.has(group)) && !isWhyInPart(rows, result, versions.some(({ left: others }) => others.length > 0), stayedAfter(result, ranModules));
  const trouble = settingsFailed ? left.length > 0 && left.every(({ isUnsure }) => isUnsure) ? 'Endstate did not say how some settings ended' : 'Some settings did not come back' : stopped || untold ? 'Not all of it is done' : undefined;
  return { heading: installed + restart + flawed + failed + noyes + unclear === 0 && stopped ? 'The setup did not finish' : undefined, trouble };
}

const newsPart = ({ id, title, text, note, list }: NewsLine): SetupPartInfo => ({ id, label: title, text, note, details: list && { title, content: <NewsList list={list} /> } });

/** Everything after the most important line in one line, with all of it in its list. */
function theRest(parts: readonly SetupPartInfo[]): SetupPartInfo {
  const names = parts.map(({ label }, at) => (at === 0 || label === 'Home Manager' ? label : `${label.charAt(0).toLowerCase()}${label.slice(1)}`)).join(', ');
  return {
    id: 'rest', label: 'More to know', text: `${parts.length} more things to know`, note: names,
    details: {
      title: 'More about this setup',
      content: (
        <div className="space-y-5">
          {parts.map(({ id, label, text, note, details }) => (
            <section key={id} aria-label={label} className="space-y-1.5">
              {/* The list of the notes says each of them in full. */}
              <h3 className="text-[14px] font-medium [overflow-wrap:anywhere]">{id === 'notes' ? label : text}</h3>
              {note && <p className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{note}</p>}
              {details?.content}
            </section>
          ))}
        </div>
      ),
    },
  };
}

/** What happened to the settings, and to what Home Manager placed. A person reads two lines of it at once. */
function partsOf({ result, ranModules, ownModules = [], ownLeft = [], moduleNames, fileModuleNames, isNews, stays: inSave, settingsFolder, left = [], rest = left, versions = [], isKeptTold }: { /** Those of `left` without a row of their own. */ rest?: readonly StayedOut[]; /** A row below the apps says what stays in the save. */ isKeptTold?: boolean } & Pick<SetupFinishedProps, 'result' | 'ranModules' | 'ownModules' | 'ownLeft' | 'moduleNames' | 'fileModuleNames' | 'isNews' | 'left' | 'versions' | 'stays' | 'settingsFolder'>, showDetails: boolean): SetupPartInfo[] {
  const { appEvents, dryRun, configResolutions = [], warnings, actions } = result;
  /** What did not work as asked, and what there is to know besides. */
  const [troubles, facts, counted]: SetupPartInfo[][] = [[], [], []];
  const events = appEvents.filter((event) => !isAppEvent(event) && event.kind === 'restore');
  // What the lists of the run left out is no result of it.
  const wasAsked = ({ reason }: { reason?: string | null }) => reason !== 'restore_filtered';
  const resolutions = ranModules.length + ownModules.length > 0 ? configResolutions.filter(wasAsked) : [];
  // The name of an app that only the setup names never stands without saying so.
  const names = new Map([...ownModules.map((id) => [id, `Files for ${claimedPhrase(claimedApps([{ type: 'copy', claimedModule: id }]))}`] as const), ...moduleNames]);
  // What did not come back stands in the first line, with its reason, and nowhere else.
  const isLossTold = left.length > 0;
  const settings = (result.settings ?? []).filter((row) => wasAsked(row) && !(isLossTold && isLost(row, dryRun)));
  const list = cameBack({ events, sets: resolutions, names, isTry: !!dryRun, isLossTold });
  const isTold = (row: ConfigResolution) => hasPlainEnd(row, !!dryRun) || (isLossTold && isLost(row, dryRun)) || (STAYS_SAVED.has(row.reason) && versions.length > 0);
  const hasSettingsDetails = list.length + settings.length > 0 || resolutions.some((row) => !isTold(row)) || (showDetails && events.length + resolutions.length > 0);
  // A run that brought no settings, as asked, says nothing of them.
  if (hasSettingsDetails && ranModules.length + ownModules.length + events.length > 0) {
    // The names of apps say more than a count, as long as the list has nothing but these.
    const isAll = ownModules.length === 0 && settings.length === 0 && events.every(({ module }) => module) && resolutions.every(isTold);
    counted.push({
      id: 'settings', label: 'Settings',
      text: isLossTold ? 'What happened to the other settings'
        : (isAll && cameBackText(list, !!dryRun)) || 'What happened to the settings',
      details: {
        title: 'Settings after this setup',
        content: (
          <div className="space-y-3 text-[13.5px]">
            {list.length > 0 && <NewsList list={sameTogether(list)} />}
            <SetupSettingResults isLook={dryRun} items={settings} actions={actions} />
            <ConfigResolutionList isLook={dryRun} resolutions={resolutions} moduleDisplayNames={names} isTold={isTold} />
            {events.length > 0 && <DetailsDisclosure title="Every file"><SetupSteps events={sortFailedFirst(events)} /></DetailsDisclosure>}
          </div>
        ),
      },
    });
  }
  const staying = stayedAfter(result, ranModules);
  const whole = inSave && staysPart({ facts: inSave, names: moduleNames, folder: settingsFolder });
  if (staying.length > 0 && !isKeptTold) {
    const stays = staysList(staying, names);
    (staying.some(isLeftToDo) ? troubles : facts).push({
      id: 'stays', label: 'What stays in the save',
      text: staying.every(({ reason }) => reason === 'kept_only') ? `Keep this save: it has files of ${stays.length > 1 ? 'some apps' : stays[0].name} that a setup does not bring back`
        : stays.length > 1 ? 'Some settings stay in the save' : staying[0].moduleId ? `Some settings of ${stays[0].name} stay in the save` : 'A part of this setup stays in the save',
      // The list has what this run was not about too.
      details: whole?.details ?? { title: 'What stays in the save', content: <NewsList list={stays} /> },
    });
  } else if (whole) facts.push({ ...whole, isLow: true });
  // The old computer can still have it, so this comes before what the setup did.
  const missing = unreadInSave(result.unread);
  if (missing) facts.push({ id: 'unread', label: NOT_IN_THE_SAVE, text: missing.text, details: { title: NOT_IN_THE_SAVE, content: <div className="space-y-3 text-[13.5px]"><p>{SAVE_AGAIN}</p><NewsList list={missing.list.map(({ name, says }) => ({ name, says: [says] }))} /></div> } });
  if (ownLeft.length > 0 && !dryRun) {
    const [apps, them] = [claimedApps(ownLeft), ownLeft.length === 1 ? 'it' : 'them'];
    facts.push({
      id: 'own-left', label: OWN_FILES,
      text: `${countOfEntries(ownLeft)} of this setup ${ownLeft.length === 1 ? 'was' : 'were'} left out`,
      note: asLine(`${apps.length > 0 ? `${ownLeft.some(({ claimedModule }) => !claimedModule) ? 'Some are' : ownLeft.length === 1 ? 'It is' : 'They are'} for ${claimedPhrase(apps)}. ` : ''}To get ${them}, set up again and choose ${them}`),
      details: { title: OWN_FILES, content: <SetupOwnFiles rows={ownLeft.map(entryText)} networkPaths={[]} /> },
    });
  }
  const came = cameIn(result.additions);
  if (came.length > 0) {
    counted.push({ id: 'additions', label: 'Extensions and tools', text: `${nameOrCount(came)} installed`, details: { title: 'Extensions and tools', isOne: came.length === 1, content: <AdditionNames rows={came} /> } });
  }
  const off = dryRun ? [] : groupsOff(result.additions ?? []);
  if (off.length > 0) {
    const rows = off.flatMap((group) => group.rows);
    const text = `${nameOrCount(rows)} stayed off`;
    facts.push({ id: 'additions-off', label: text, text, isLow: true, details: { title: 'Extensions and tools', isOne: rows.length === 1, content: <LeftGroups groups={off} /> } });
  }
  for (const event of appEvents.filter(({ kind }) => kind === 'home-manager')) {
    const text = event.name ?? 'Home Manager configuration';
    // What the engine says itself, for example which file the person has to import.
    const said = event.configStatus === 'configured' ? [] : (event.title ?? '').split('\n').slice(1);
    (event.configStatus === 'configured' ? facts : troubles).push({
      id: `home-${event.app}`, label: 'Home Manager', text,
      note: asLine([...new Set([homeManagerOutcome(event.configStatus).text, event.secondary])].filter(Boolean).map((text) => text!.replace(/\.$/, '')).join('. ')),
      details: said.length > 0 ? { title: text, content: <div className="space-y-2 text-[13.5px]">{said.map((line) => <p key={line} className="[overflow-wrap:anywhere]">{line}</p>)}</div> } : undefined,
    });
  }
  // The line about these settings has the words of the engine already.
  const notes = withoutBackendSetup(warnings).filter((warning) => !needsALook(warning) && isNews(warning) && !isToldAsLoss(warning, left, [...ranModules, ...ownModules]));
  const stayedOff = result.settingsStayedOff ? 1 : 0;
  if (notes.length + stayedOff > 0) {
    const [first] = warningTexts({ warnings: notes, actions, moduleNames: fileModuleNames });
    (notes.some((warning) => isInPart(warning, result.staying !== undefined)) ? troubles : facts).push({
      id: 'notes', label: 'Notes', ...noteButton(notes, first, stayedOff),
      details: {
        title: 'Notes about this setup',
        content: (
          <>
            {stayedOff > 0 && <p className="text-[13.5px]">The settings stayed off. To bring them back, set up again and turn on their switch.</p>}
            <CommandWarningList warnings={notes} actions={actions} moduleNames={fileModuleNames} />
          </>
        ),
      },
    });
  }
  const others = troubles.length + facts.length + counted.length;
  const news = settingsNews(rest, versions, !!dryRun, others);
  const isLoss = ({ id }: NewsLine) => id.startsWith('left-');
  // A list of notes is a quiet button below, as it was before the run.
  const isQuiet = ({ isLow }: SetupPartInfo) => !!isLow;
  const all = [...news.filter(isLoss).map(newsPart), ...troubles, ...news.filter((line) => !isLoss(line)).map(newsPart), ...facts, ...counted];
  const parts = all.filter((part) => !isQuiet(part));
  return parts.length > MANY ? [parts[0], theRest([...parts.slice(1), ...all.filter(isQuiet)])] : all;
}

const sortFailedFirst = (events: AppEvent[]) => [...events].sort((a, b) => Number(b.restoreStatus === 'failed') - Number(a.restoreStatus === 'failed'));

interface SetupFinishedProps {
  rows: AppRow[];
  system: string;
  result: ApplyResult;
  /** The settings that the run was about. */
  ranModules: string[];
  /** The apps that the setup names for the files that it writes itself, when the run was about those. */
  ownModules?: readonly string[];
  /** The files that the setup writes itself, when the run wrote settings and the person left the box of these without a tick. */
  ownLeft?: readonly RestoreEntryRow[];
  /** Those of them that did not come back, and why. */
  left?: readonly StayedOut[];
  /** What there is to say of the versions of settings that came. */
  versions?: readonly VersionNews[];
  moduleNames: ReadonlyMap<string, string>;
  /** The settings of the setup, with the apps that they belong to. */
  settings?: ReadonlyArray<{ id: string; owners?: readonly string[] }>;
  /** All that stays in the save, also of what this run was not about. */
  stays?: StaysFacts;
  /** The way to get it as ordinary files, with an engine that has one. */
  settingsFolder?: SettingsFolder;
  fileModuleNames?: Readonly<Record<string, string>>;
  /** Whether a warning of the run says something that the screen does not say in its own place. */
  isNews: (warning: CommandWarning) => boolean;
  /** The person said no to the one-time setup, and something waits for it. */
  declinedSetup: boolean;
  /** The run passed settings that needed an app left out by that choice. */
  declinedSettings?: boolean;
  /** The person said yes to it, and an app waited for it. */
  askedSetup?: boolean;
  blocked: boolean;
  /** Endstate still ends a look that nobody waits for any more. */
  finishing?: boolean;
  onVerify?: () => Promise<EngineExecResult<EndstateEnvelope<EndstateVerifyData>>>;
  onApply: (setup: 'consent') => void;
  /** What the setup would do now. */
  onLookAgain: () => void;
  tries?: TryState;
  /** A part of the run once more. The result stays in sight. */
  onTryAgain: (what: TryAgain) => void;
  /** To the choices that are left. */
  onChooseMore: (what: 'replace' | 'licence' | 'list') => void;
  onTopic?: (leave: (() => void) | null) => void;
  /** Undoes the run, or leads to the page that can. `undoes` says which. */
  onUndo?: () => void;
  undoes: Undoes;
  /** What happened after this result, so that it can be out of date: an undo started, whatever came of it, or a run gave no answer. */
  since?: 'undone' | 'lost' | null;
  onWindows: boolean;
  /** The engine here can take apps back, when it knows their run. */
  canRemoveApps: boolean;
  onDone: () => void;
  onLater?: () => void;
  /** The readable copy of a save with a password, which stays. */
  copy?: ReactNode;
}

/** The save of one app has files that no setup brings back, so the save is still of use. That is one row, and for more apps a line with their list. */
function keptRow({ rows, result, ranModules, moduleNames, settings = [] }: SetupFinishedProps, own: readonly SettingsRowLeft[]): SettingsRowLeft | null {
  const staying = stayedAfter(result, ranModules);
  const names = staysList(staying, moduleNames);
  const module = staying[0]?.moduleId;
  if (names.length !== 1 || !module || staying.some(({ reason }) => reason !== 'kept_only') || own.some((row) => appModuleKey(row.module) === appModuleKey(module))) return null;
  const owners = settings.find(({ id }) => appModuleKey(id) === appModuleKey(module))?.owners ?? [];
  const app = rows.find(({ action }) => entriesOf(action).some(({ id }) => owners.includes(id)));
  return { module, name: app?.name ?? names[0].name, app, says: 'Keep this save: it has files of this app that a setup does not bring back', warns: false, isFact: true };
}

/** What a run did, app by app, with what the engine says besides. */
export function SetupFinished(props: SetupFinishedProps) {
  const { rows, system, result, declinedSetup, blocked, onVerify, onApply, onLookAgain, onUndo, undoes, onWindows, canRemoveApps, onDone } = props;
  const showDetails = useShowDetails();
  const setup = readBackendSetup(result.warnings);
  const left = result.dryRun ? { own: [], rest: props.left ?? [] } : settingsLeft(props.left ?? [], rows);
  const kept = result.dryRun ? null : keptRow(props, left.own);
  const check = useSetupCheck({ onVerify: onVerify ?? (async () => { throw new Error(); }), actions: result.actions, settings: result.settings, disabled: blocked });
  const parts = partsOf({ ...props, rest: left.rest, isKeptTold: !!kept }, showDetails);
  // The person said no, so the box says what came of it, with the way to a yes in the same row.
  const isDeclined = !!declinedSetup && setup.state === 'can-set-up';
  const again = <Button variant="secondary" size="sm" className="rounded-full" disabled={blocked} onClick={() => onApply('consent')}>Set up and install</Button>;
  const notRun = <>The one-time setup was not run. Everything that needs it was left out.{props.declinedSettings && <> Some settings stayed in the save.</>}</>;
  const notice = setup.state !== 'none' && (
    <BackendSetupNotice setup={setup} says={isDeclined ? notRun : undefined} brief={CAN_RETRY.has(setup.state)} shown={rows.filter(({ group }) => group === 'setup').map(({ action, name }) => ({ id: action.id, name }))}>
      {CAN_RETRY.has(setup.state) && <Button variant="secondary" size="sm" className="rounded-full" disabled={blocked} onClick={() => onApply('consent')}>Try again</Button>}
      {isDeclined && again}
      {(setup.state === 'needs-terminal' || setup.state === 'blocked') && <Button variant="secondary" size="sm" className="rounded-full" disabled={blocked} onClick={onLookAgain}>Check again</Button>}
    </BackendSetupNotice>
  );
  const page = (
    <SetupResult
      rows={rows}
      system={system}
      settings={kept ? [...left.own, kept] : left.own}
      // A try asked for none of them, so it has nothing to say of them.
      additions={result.dryRun ? undefined : groupsOf(result.additions ?? [])}
      looks={lookFirst(result.warnings, { rows, moduleNames: props.moduleNames, settings: props.settings })}
      {...verdictOf(rows, result, props.ranModules, left.rest, props.versions, left.own.length > 0 || left.rest.length < (props.left?.length ?? 0))}
      tries={props.tries}
      onTryAgain={props.onTryAgain}
      onChooseMore={props.onChooseMore}
      onTopic={props.onTopic}
      onUndo={onUndo}
      wayBack={wayBack({
        rows, added: cameIn(result.additions).length, dryRun: result.dryRun, oneTime: !props.askedSetup ? undefined : setup.state === 'none' ? 'done' : setup.state === 'failed' ? 'unknown' : undefined, isUnclear: isUnknownApplyOutcome(result.outcome), onWindows, canRemoveApps, undoes,
      })}
      onOpenLink={(link) => void openExternal(link)}
      onDone={onDone}
      onLater={props.onLater}
      blocked={blocked}
      extra={<><LowParts parts={parts} />{onVerify && check.button}</>}
      checked={check.result}
      crowded={(setup.state !== 'none' && !CAN_RETRY.has(setup.state)) || declinedSetup}
      copy={props.copy}
      lead={CAN_RETRY.has(setup.state) && notice}
      reminder={result.showMoveReminder && NOT_IN_ANY_SAVE}
      above={<>
        {props.finishing && <p role="status" className="text-center text-[14px] font-medium">Endstate still ends the last look. Then you can go on.</p>}
        {props.since && <p data-testid="since" className="text-center text-[14px] font-medium">{props.since === 'lost' ? 'One run of this setup ended without an answer, so this may no longer be true'
          : `You started an undo since, so this may no longer be true${undoes ? `. “${UNDO_LABEL}” shows what can still go back.` : ''}`}</p>}
        {!CAN_RETRY.has(setup.state) && notice}
        {declinedSetup && !isDeclined && (
          <div className="mx-auto flex max-w-[680px] flex-wrap items-center justify-center gap-3 text-[14px]">
            <p>{notRun}</p>
            {/* The same choices again with a yes: what this run installed is then here. */}
            {again}
          </div>
        )}
      </>}
    >
      {result.error && (
        <div role="alert" className="mx-auto mt-2 max-w-[680px] break-words text-center text-[14px] text-status-danger">
          <p>{result.error.message}</p>
          {result.error.remediation && <p className="text-muted-foreground">{result.error.remediation}</p>}
        </div>
      )}
      <SetupParts parts={parts} />
    </SetupResult>
  );
  return <PartLists parts={parts}>{page}</PartLists>;
}
